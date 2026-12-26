"""werk.py: gemeinsames Werkzeug fuer die neun Spielsongs.
Zeit in Ticks (24 = Viertel). Ein Song besteht aus Vorlauf (vor Takte) + Schleife (n Takte); die ersten Takte der Schleife
werden automatisch hinten angehaengt, damit der Nachhall vom Schluss in den Anfang klingt (wie music/export.mjs)."""

import mido, random, subprocess, os, re, sys, hashlib, json, warnings

warnings.filterwarnings('ignore')
import numpy as np, soundfile as sf
from concurrent.futures import ThreadPoolExecutor

# Hier landen Zwischenspuren und fertige WAVs (nicht im Git)
ARBEIT = os.environ.get('ARBEIT', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'arbeit'))
# Freie Klaenge aus den Debian-Paketen musescore-general-soundfont und fluid-soundfont-gm
MS = os.environ.get('MS', '/usr/share/sounds/sf3/MuseScore_General_Full.sf3')
FR = os.environ.get('FR', '/usr/share/sounds/sf2/FluidR3_GM.sf2')
SR = 48000
TPB = 480
K = TPB / 24
NN = 'C C# D D# E F F# G G# A A# B'.split()
PC = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
nm = lambda p: NN[p % 12] + str(p // 12 - 1)
DAU = {'w': 96, 'h': 48, 'q': 24, 'e': 12, 's': 6, 'z': 3}


def dauer(x):  # 'q.' 'h+e' 'et' (Triole) oder ':18'
    if x.startswith(':'):
        return float(x[1:])
    s = 0
    for y in x.split('+'):
        d = DAU[y[0]]
        r = y[1:]
        if r.startswith('t'):
            d = d * 2 / 3
            r = r[1:]
        if r.startswith('.'):
            d *= 1.5
        s += d
    return s


def noten(txt, takt=96, tr=0, frei=False):
    """'g4q e4e. a4q~ | c4/e4/g4h r4q' -> [(t,d,[Toene],Zeichen)]; prueft an jedem | die Taktlaenge.
    Zeichen: ! betont  , kurz  _ gebunden  < Anschleifer  > Abfaller  ~ Vibrato  ( leise"""
    t = 0
    L = []
    bar = 0
    for w in txt.split():
        if w == '|':
            if not frei and abs(t - round(t / takt) * takt) > 0.01:
                raise ValueError(f'Takt {bar+1}: {t-bar*takt} statt {takt} Ticks in "{txt[:60]}..."')
            bar = round(t / takt)
            continue
        m = re.fullmatch(r'(r|(?:[a-g][#b]?-?\d/?)+)((?::[\d.]+)|(?:[whqesz]t?\.?(?:\+[whqesz]t?\.?)*))([!,_<>~(]*)', w)
        if not m:
            raise ValueError('nicht lesbar: ' + w)
        d = dauer(m[2])
        if m[1] != 'r':
            P = []
            for q in m[1].split('/'):
                if q:
                    a = re.fullmatch(r'([a-g])([#b]?)(-?\d)', q)
                    P.append(12 * (int(a[3]) + 1) + PC[a[1]] + {'#': 1, 'b': -1, '': 0}[a[2]] + tr)
            L.append((t, d, P, m[3]))
        t += d
    if not frei and abs(t - round(t / takt) * takt) > 0.01:
        raise ValueError(f'letzter Takt unvollstaendig: {t%takt} von {takt} in "{txt[:70]}"')
    return L


ART = {
    '': (0, 4, 7),
    'm': (0, 3, 7),
    '7': (0, 4, 7, 10),
    'maj7': (0, 4, 7, 11),
    'm7': (0, 3, 7, 10),
    '6': (0, 4, 7, 9),
    'm6': (0, 3, 7, 9),
    'dim': (0, 3, 6),
    'dim7': (0, 3, 6, 9),
    'aug': (0, 4, 8),
    'sus4': (0, 5, 7),
    'sus2': (0, 2, 7),
    'add9': (0, 4, 7, 14),
    '9': (0, 4, 10, 14),
    'm9': (0, 3, 10, 14),
    'maj9': (0, 4, 11, 14),
    '7b9': (0, 4, 10, 13),
    '13': (0, 4, 10, 21),
    'm7b5': (0, 3, 6, 10),
    'mmaj7': (0, 3, 7, 11),
    '5': (0, 7),
    '69': (0, 4, 9, 14),
    '7sus4': (0, 5, 7, 10),
    '9sus4': (0, 5, 10, 14),
}


def akkord(a):  # 'F#m7/C#' -> (Grundton, Intervalle, Basston)
    a, _, b = a.partition('/')
    m = re.fullmatch(r'([A-G])([#b]?)(.*)', a)
    f = lambda x, y: (PC[x.lower()] + {'#': 1, 'b': -1, '': 0}[y]) % 12
    g = f(m[1], m[2])
    return g, ART[m[3]], (f(b[0], b[1:]) if b else g)


def folge(txt, takt=96, t0=0):  # 'G | C Am | D7' -> [(t,d,Name)]; % = wie vorher
    L = []
    v = None
    for i, b in enumerate(x for x in txt.split('|')):
        c = b.split()
        n = len(c)
        for k, x in enumerate(c):
            x = v if x == '%' else x
            v = x
            L.append((t0 + i * takt + k * takt / n, takt / n, x))
    return L


OHNEG = {
    'maj7': (4, 7, 11),
    'maj9': (4, 7, 11, 14),
    'm9': (3, 7, 10, 14),
    '9': (4, 7, 10, 14),
    '7b9': (4, 7, 10, 13),
    '13': (4, 10, 14, 21),
    '69': (4, 7, 9, 14),
    '9sus4': (5, 7, 10, 14),
    'mmaj7': (3, 7, 11),
}  # Klaenge ohne Grundton (den spielt der Bass)


def lagen(F, mitte=62, n=3, grund=False):  # Lagen mit moeglichst kleinen Wegen, ohne Halbtonreibung; Vierklaenge ohne Quinte, wenn n=3
    o = []
    v = None
    for t, d, a in F:
        g, I, _ = akkord(a)
        I = list(I)
        art = re.fullmatch(r'[A-G][#b]?(.*)', a.partition('/')[0])[1]
        if art in OHNEG and not grund:
            I = list(OHNEG[art])
        if len(I) > n:
            I = [i for i in I if i % 12 != 7][:n] if len([i for i in I if i % 12 != 7]) >= n else I[:n]
        pc = sorted({(g + i) % 12 for i in I})
        K_ = []
        for tief in range(mitte - 11, mitte + 6):
            if tief % 12 not in pc:
                continue
            q = [tief]
            k = pc.index(tief % 12)
            for j in range(1, len(pc)):
                x = pc[(k + j) % len(pc)]
                y = q[-1] + 1
                y += (x - y) % 12
                q.append(y)
            W = [q]
            if len(q) >= 3:
                W.append(sorted([q[0], q[1] + 12, *q[2:]]))  # weite Lage: zweiter Ton eine Oktave hoeher
            for q in W:
                eng = sum(1 for x, y in zip(q, q[1:]) if y - x == 1)
                c = (
                    abs(np.mean(q) - mitte) * 0.6
                    + eng * 12
                    + (q[-1] - q[0] > 12) * 2.5
                    + (sum(abs(a_ - b_) for a_, b_ in zip(q, v)) * 0.5 if v and len(v) == len(q) else 0)
                )
                K_.append((c, q))
        v = min(K_)[1]
        o.append((t, d, v, a))
    return o


class Song:
    def __init__(s, name, bpm, vor=2, n=32, takt=96, swing=None, ton='C major', zeit='4', ueber=2):

        import math

        q = n * takt / 24
        st = int(4000 / math.gcd(int(q), 4000))
        s.us = int(round(60e6 / bpm / st)) * st
        bpm = 60e6 / s.us  # Viertel in Mikrosekunden: Schleife ist ein Vielfaches von 4 ms, damit jede Runde gleich gespielt wird
        s.name, s.bpm, s.vor, s.n, s.takt, s.swing, s.ton, s.zeit, s.ueber = name, bpm, vor, n, takt, swing, ton, zeit, ueber
        s.tk = 60 / bpm / 24
        s.bar = takt * s.tk
        s.S = {}
        s.dir = f'{ARBEIT}/{name}'
        os.makedirs(s.dir, exist_ok=True)
        s._z = {}
        s.ende = vor + n + ueber
        s.laenge = s.ende + 2
        s.N = int(s.laenge * s.bar * SR)

    def t(s, b, t=0):
        return b * s.takt + t

    def spur(s, n, bank=0, prog=0, font=MS):
        s.S[n] = dict(sf=font, bank=bank, prog=prog, n=[])
        return s.S[n]['n']

    def rein(s, L, t, d, p, v, jit=1.0, bg=None, vib=False):
        r = s._z.setdefault(id(L), random.Random(len(s._z) * 31 + 7))
        L.append((t + r.gauss(0, 0.10) * jit, max(1.2, d), int(p), max(1, min(127, int(v + r.gauss(0, 3.5)))), bg, vib))

    def melo(s, L, b, txt, v=100, tr=0, leg=0.93, jit=1.0, takt=None, nur=None):  # Melodie ab Takt b
        for t, d, P, z in (noten(txt, takt or s.takt, tr) if isinstance(txt, str) else txt):
            t += s.t(b)
            x = v + (14 if '!' in z else 0) - (18 if '(' in z else 0)
            e = d * (0.45 if ',' in z else 1.02 if '_' in z else leg)
            bg = []
            if '<' in z:
                bg = [(0, -1.3), (min(5, d * 0.3), 0)]
            if '>' in z:
                bg = (bg or [(0, 0)]) + [(e * 0.62, 0), (e, -3.5)]
            for p in (P if nur is None else [P[nur]] if len(P) > abs(nur + (nur < 0)) else P[-1:]):
                s.rein(L, t, e, p, x, jit, bg or None, '~' in z)

    def akk(
        s, L, b, F, muster, v=80, d=None, mitte=62, n=3, strum=0, jit=1.0, raster=6, oben=None
    ):  # Akkorde nach Muster ('x..x' je Raster-Tick); X betont, o leise, v Aufschlag
        V = lagen(F, mitte, n)
        lang = len(muster) * raster
        ges = max(t + dd for t, dd, *_ in V)
        k = 0
        while k * raster < ges - 0.01:
            c = muster[k % len(muster)]
            if c in 'xXov-':
                t = k * raster
                q, bisd = next((q, t0 + dd - t) for t0, dd, q, _ in V if t0 - 0.01 <= t < t0 + dd - 0.01)
                w = v + {'X': 14, 'x': 0, 'o': -16, 'v': -8, '-': -34}[c]
                bis = 1
                while k + bis < ges / raster and muster[(k + bis) % len(muster)] == '.':
                    bis += 1
                dd = min(d if d else bis * raster * 0.95, max(5, bisd - 1))
                reihe = q if c != 'v' else q[::-1]
                for i, p in enumerate(reihe):
                    s.rein(L, s.t(b) + t + i * strum, dd, p, w - (i * 2 if strum else 0), jit)
            k += 1

    def bass(
        s, L, b, F, muster, v=96, tief=36, raster=12, jit=0.7, leg=0.9
    ):  # Muster: 1 Grundton 5 Quinte 3 Terz 8 Oktave 6 7 9 chrom: < Halbton unter naechstem, . halten, - Pause
        ges = max(t + d for t, d, _ in F)
        n = int(round(ges / raster))
        lage = lambda pc: tief + (pc - tief) % 12
        for k in range(n):
            c = muster[k % len(muster)]
            if c in '.-':
                continue
            t = k * raster
            i = next(i for i, (t0, dd, _) in enumerate(F) if t0 - 0.01 <= t < t0 + dd - 0.01)
            g, I, bs = akkord(F[i][2])
            nx = akkord(F[(i + 1) % len(F)][2])[2]
            x = {
                '1': bs,
                '5': (g + (I[2] if len(I) > 2 and I[2] in (6, 7, 8) else 7)) % 12,
                '3': (g + I[1]) % 12,
                '8': bs,
                '6': (g + 9) % 12,
                '7': (g + 10) % 12,
                '9': (g + 2) % 12,
                '<': (nx - 1) % 12,
                '>': (nx + 1) % 12,
            }[c]
            p = lage(x)
            if c == '8':
                p = lage(bs) + 12
            if c == '5' and p > lage(bs) + 7:
                p -= 12
            if c in '<>':
                z = lage(nx)
                p = z - 1 if c == '<' else z + 1
            bis = 1
            while k + bis < n and muster[(k + bis) % len(muster)] == '.':
                bis += 1
            s.rein(L, s.t(b) + t, bis * raster * leg, p, v + (6 if k % len(muster) == 0 else 0), jit)

    def trom(s, L, b, n, muster, note, v=100, raster=6, jit=0.5, d=6):  # Schlagzeug: X stark x normal o leise - Geist, Muster laeuft ueber n Takte
        for k in range(int(round(n * s.takt / raster))):
            c = muster[k % len(muster)]
            if c in 'Xxo-':
                s.rein(L, s.t(b) + k * raster, d, note, v + {'X': 16, 'x': 0, 'o': -22, '-': -46}[c], jit)

    def warp(s, t):
        if not s.swing:
            return t
        u, p = s.swing
        q, r = divmod(t, u)
        h = u / 2
        return q * u + (r * p / h if r < h else p + (r - h) * (u - p) / h)

    def schliessen(s):  # Anfang der Schleife hinten anhaengen
        a, b = s.t(s.vor) - 1.5, s.t(s.vor + s.ueber + 1)
        for q in s.S.values():
            if q.get('zu'):
                continue
            q['n'] = [x for x in q['n'] if x[0] < s.t(s.vor + s.n) - 1.5]
            q['n'] += [(x[0] + s.t(s.n), *x[1:]) for x in q['n'] if a <= x[0] < b]
            q['zu'] = True

    def schreib(s, n):
        q = s.S[n]
        f = f'{s.dir}/{n}'
        if q.get('synth'):  # eigene Klangerzeugung: Funktion(noten in Sekunden) -> Stereo
            E = [
                (s.warp(max(0, t)) * s.tk, max(0.03, (s.warp(max(0, t) + d) - s.warp(max(0, t))) * s.tk), p, v, bg, vib)
                for t, d, p, v, bg, vib in sorted(q['n'], key=lambda e: e[0])
            ]
            h = hashlib.md5((repr(E) + q['synth'][1] + str(s.N)).encode()).hexdigest()
            if os.path.exists(f + '.md5') and open(f + '.md5').read() == h and os.path.exists(f + '.flac'):
                return n, len(E), '='
            y = q['synth'][0](E, s.N, s)
            sf.write(f + '.flac', (y / (abs(y).max() + 1e-9) * 0.7).astype(np.float32), SR, subtype='PCM_24')
            open(f + '.md5', 'w').write(h)
            return n, len(E), 0
        m = mido.MidiFile(ticks_per_beat=TPB)
        tr = mido.MidiTrack()
        m.tracks.append(tr)
        tr.append(mido.MetaMessage('set_tempo', tempo=s.us, time=0))
        drum = q['bank'] == 128
        CH = [9] if drum else [0, 1, 2, 3]
        ev = []
        cc = lambda t, c, k, v, o=1: ev.append((t, o, mido.Message('control_change', channel=c, control=k, value=int(v))))
        for c in CH:
            if not drum:
                cc(0, c, 0, q['bank'], 0)
            ev.append((0, 0.5, mido.Message('program_change', channel=c, program=q['prog'])))
            for k, v in ((91, 0), (93, 0), (101, 0), (100, 0), (6, 12), (38, 0)):
                cc(0, c, k, v)
        bend = lambda t, c, h: ev.append((t, 2.5, mido.Message('pitchwheel', channel=c, pitch=max(-8192, min(8191, int(round(h / 12 * 8192)))))))
        i = -1
        lt = -99
        for t, d, p, v, bg, vib in sorted(q['n'], key=lambda e: e[0]):
            if t - lt > 1.5:
                i += 1
            lt = t if t - lt > 1.5 else lt
            c = CH[i % len(CH)]
            t = max(0, t)
            a = int(round(s.warp(t) * K))
            b = max(a + 20, int(round(s.warp(t + d) * K)))
            if not drum:
                bend(max(0, a - 1), c, bg[0][1] if bg else 0)
                cc(max(0, a - 1), c, 1, 0, 2.5)
                if bg:
                    for (x0, h0), (x1, h1) in zip(bg, bg[1:]):
                        if h0 != h1:
                            for k in range(1, 9):
                                bend(a + int(round((x0 + (x1 - x0) * k / 8) * K)), c, h0 + (h1 - h0) * k / 8)
                if vib:
                    for k in range(1, 7):
                        cc(a + int((8 + 3 * k) * K), c, 1, 12 * k, 2.6)
            ev.append((a, 3, mido.Message('note_on', channel=c, note=p, velocity=v)))
            ev.append((b, 2, mido.Message('note_off', channel=c, note=p, velocity=0)))
        ev.append((int(s.laenge * s.takt * K), 4, mido.MetaMessage('end_of_track')))
        ev.sort(key=lambda e: (e[0], e[1]))
        t0 = 0
        for t, _, msg in ev:
            tr.append(msg.copy(time=t - t0))
            t0 = t
        m.save(f + '.mid')
        h = hashlib.md5(open(f + '.mid', 'rb').read() + q['sf'].encode()).hexdigest()
        if os.path.exists(f + '.md5') and open(f + '.md5').read() == h and os.path.exists(f + '.flac'):
            return n, len(q['n']), '='
        r = subprocess.run(
            [
                'fluidsynth',
                '-ni',
                '-q',
                '-r',
                str(SR),
                '-g',
                '0.5',
                '-R',
                '0',
                '-C',
                '0',
                '-o',
                'synth.midi-bank-select=gs',
                '-o',
                'synth.polyphony=512',
                '-F',
                f + '.wav',
                '-O',
                'float',
                '-T',
                'wav',
                q['sf'],
                f + '.mid',
            ],
            capture_output=True,
            text=True,
        )
        if r.returncode == 0 and os.path.exists(f + '.wav'):
            y, _ = sf.read(f + '.wav', dtype='float32', always_2d=True)
            y = y[: s.N]
            sf.write(f + '.flac', y / max(1e-9, abs(y).max()) * 0.7, SR, subtype='PCM_24')
            os.remove(f + '.wav')
        open(f + '.md5', 'w').write(h)
        return n, len(q['n']), r.returncode or (r.stderr or '')[:120]

    def rendern(s):
        s.schliessen()
        leer = [k for k, q in s.S.items() if not q['n']]
        for k in leer:
            del s.S[k]
        with ThreadPoolExecutor(4) as ex:
            R = list(ex.map(s.schreib, s.S))
        print(f'{s.name}: {len(R)} Spuren, {sum(r[2]=="=" for r in R)} unveraendert, Fehler {[r for r in R if r[2] not in(0,"=","")]}, leer {leer}')


# ---------- Mischen ----------
from pedalboard import (
    Pedalboard,
    Compressor,
    Reverb,
    HighpassFilter as HP,
    LowpassFilter as LP,
    PeakFilter as Pk,
    HighShelfFilter as HS,
    LowShelfFilter as LS,
    Chorus,
    Distortion,
    Gain,
)
from scipy.ndimage import uniform_filter1d, maximum_filter1d
from numba import njit
import pyloudnorm as pl

M = pl.Meter(SR)


def fx(x, *k):
    return Pedalboard(list(k))(x.T.astype(np.float32), SR).T


def laut(x):
    m = (x**2).mean(1)
    w = int(0.4 * SR)
    k = len(m) // w
    r = m[: k * w].reshape(k, w).mean(1)
    r = r[r > 1e-9]
    return 10 * np.log10(np.sort(r)[int(len(r) * 0.5) :].mean()) if len(r) else -99


def pan(x, p):
    m = x.mean(1)
    d = (x[:, 0] - x[:, 1]) / 2
    l, r = np.cos((p + 1) * np.pi / 4) * 2**0.5, np.sin((p + 1) * np.pi / 4) * 2**0.5
    return np.stack([(m + d) * l, (m - d) * r], 1)


def echo(x, s, ticks=36, fb=0.45, lo=350, hi=3500, mal=6):  # weiches Pendelecho
    d = int(ticks * s.tk * SR)
    y = np.zeros_like(x)
    e = x.mean(1, keepdims=True).astype(np.float32)
    g = 1.0
    for k in range(1, mal + 1):
        e = fx(np.repeat(e, 2, 1), HP(lo), LP(hi))[:, :1]
        z = np.zeros_like(e)
        z[d:] = e[:-d]
        e = z
        q = 0.7 if k % 2 else -0.7
        y += np.concatenate([e * g * np.cos((q + 1) * np.pi / 4) * 2**0.5, e * g * np.sin((q + 1) * np.pi / 4) * 2**0.5], 1)
        g *= fb
    return y


def gruppen(s, SP, X={}):
    """SP: Spur -> (Gruppe, dB, Pan, Raum, Echo, [EQ]). Rueckgabe Gruppen + 'raum' + 'echo'. X: Pegelaenderungen je Spur/Gruppe, 'ohne': [..]"""

    def f(k):
        gr, db, p, ra, ec, eq = SP[k]
        x, _ = sf.read(f'{s.dir}/{k}.flac', dtype='float32', always_2d=True)
        x = np.pad(x, ((0, max(0, s.N - len(x))), (0, 0)))[: s.N]
        x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x
        return k, pan(fx(x * 10 ** ((-20 - laut(x)) / 20), *eq), p) * 10 ** ((db + X.get(k, 0)) / 20)

    with ThreadPoolExecutor(4) as ex:
        R = list(ex.map(f, [k for k in s.S if k in SP and k not in X.get('ohne', ())]))
    fehlt = [k for k in s.S if k not in SP]
    if fehlt:
        print('ohne Mischung:', fehlt)
    G = {}
    ra = np.zeros((s.N, 2), np.float32)
    ec = ra.copy()
    for k, x in R:
        gr, _, _, a, e, _ = SP[k]
        G[gr] = G.get(gr, 0) + x
        ra += x * a
        ec += x * e
    return G, ra, ec


KOMP = {'rh': (-20, 2.4, 8, 90), 'bs': (-23, 3.2, 10, 120), 'ha': (-22, 2, 10, 100), 'me': (-21, 2, 12, 140), 'zu': (-22, 2, 10, 120)}


def raum(ra, gr=0.45, daempf=0.5, db=0):
    return fx(ra, HP(220), Reverb(room_size=gr, damping=daempf, wet_level=1, dry_level=0, width=1), HS(7000, -3)) * 10 ** (db / 20)


def bus(G, pegel):  # Gruppen verdichten und auf Zielpegel (LUFS) setzen
    o = {}
    for k, x in G.items():
        x = fx(x, Compressor(*KOMP.get(k, (-22, 2, 10, 120))))
        o[k] = x * 10 ** ((pegel[k] - M.integrated_loudness(x)) / 20) if k in pegel else x
    return o


# Klangbild des Themensongs (26 Baender von 45 Hz bis 14 kHz, dB): Alle Songs ruecken ein Stueck dorthin
ZIEL = np.array(
    [10.5, 16.7, 14.0, 14.4, 10.8, 12.1, 11.0, 8.0, 8.0, 7.0, 4.7, 2.5, 4.5, -0.0, -0.3, 0.6, -3.2, -5.0, -7.3, -11.5, -15.4, -17.7, -19.5, -24.7, -26.4, -32.3]
)


def klangbild(y, n=8192):
    m = y.mean(1)
    w = np.hanning(n)
    P = np.mean([np.abs(np.fft.rfft(m[i : i + n] * w)) ** 2 for i in range(0, len(m) - n, n)], 0)
    f = np.fft.rfftfreq(n, 1 / SR)
    F = np.geomspace(45, 14000, 26)
    e = np.array([P[(f >= a / 1.12) & (f < a * 1.12)].mean() for a in F])
    d = 10 * np.log10(e + 1e-12)
    return F, d - d[8:20].mean()


def angleich(y, k=0.35, grenze=5):  # Klangbild ein Stueck in Richtung des Themensongs
    from scipy.signal import firwin2, fftconvolve

    F, d = klangbild(y)
    e = np.convolve(np.pad(ZIEL - d, 2, 'edge'), [0.1, 0.2, 0.4, 0.2, 0.1], 'valid')
    g = 10 ** (np.clip(k * e, -grenze, grenze) / 20)
    h = firwin2(4095, np.r_[0, F, SR / 2] / (SR / 2), np.r_[g[0], g, g[-1]])
    return np.stack([fftconvolve(y[:, c], h, mode='same') for c in (0, 1)], 1).astype(np.float32)


@njit(cache=True)
def _lim(p, thr, att, rel):
    n = len(p)
    g = np.ones(n)
    cur = 1.0
    for i in range(n):  # Zielverstaerkung mit Vorausschau
        j = min(n, i + att)
        m = 0.0
        for k in range(i, j, 4):
            if p[k] > m:
                m = p[k]
        z = thr / m if m > thr else 1.0
        cur = z if z < cur else cur + (z - cur) * rel
        g[i] = cur
    return g


def begrenze(y, db=-1.2):
    p = maximum_filter1d(abs(y).max(1), 5).astype(np.float64)
    g = _lim(p, 10 ** (db / 20), 240, 1 - np.exp(-1 / (SR * 0.09)))
    g = uniform_filter1d(g, 180)
    g = np.minimum(g, np.where(p > 10 ** (db / 20), 10 ** (db / 20) / np.maximum(p, 1e-9), 1))
    return (y * g[:, None]).astype(np.float32)


def master(y, ziel=-14.0, decke=-1.0):
    y = fx(y, HP(28), Compressor(-19, 1.6, 25, 220))
    y = y * 10 ** ((ziel - M.integrated_loudness(y)) / 20)
    z = begrenze(y, decke)
    return begrenze(z * 10 ** ((ziel - M.integrated_loudness(z)) / 20), decke)


def schleife(s, y):  # Datei fuers Spiel: bis Schleifenende + ueber Takte + 0,55 s, ab dort exakt wie eine Schleife vorher
    a = lambda b: int(round(b * s.bar * SR))
    e = a(s.vor + s.n + s.ueber)
    p = a(s.n)
    L = e + int(0.55 * SR)
    y = y[:L].copy()
    m = int(0.05 * SR)
    k = np.linspace(0, 1, m, dtype=np.float32)[:, None]
    q = y[e - m - p : e - p]
    u = y[e - m : e]
    r = float((u * q).sum() / np.sqrt((u**2).sum() * (q**2).sum() + 1e-12))
    c = max(0, min(1, r))
    y[e - m : e] = (u * (1 - k) + q * k) / np.sqrt((1 - k) ** 2 + k**2 + 2 * c * k * (1 - k))
    y[e:L] = y[e - p : L - p]
    return y, r


def hoerfassung(s, y, mal=1, aus=3.5):  # zum Anhoeren: Vorlauf + Schleife (mal-fach), dann sanft ausblenden
    aus = min(aus, len(y) / SR - (s.vor + s.n) * s.bar - 0.01)
    a = lambda b: int(round(b * s.bar * SR))
    T = [y[: a(s.vor + s.n)]] + [y[a(s.vor + s.ueber) : a(s.vor + s.n + s.ueber)]] * (mal - 1)
    h = np.concatenate(T + [y[a(s.vor + s.n) : a(s.vor + s.n) + int(aus * SR)] * np.linspace(1, 0, int(aus * SR), dtype=np.float32)[:, None] ** 1.5])
    return h


def pfeifen(
    E, N, s, seed=3, stimmen=((-3, 0, 5.6, 0.22, -0.15, 1.0), (7, 0.012, 5.1, 0.16, 0.45, 0.45), (-10, 0.019, 6.1, 0.2, -0.55, 0.4))
):  # gepfiffene Melodie (aus dem Themensong)
    from scipy.signal import lfilter, butter, sosfilt

    out = np.zeros((N, 2))
    for q, (cent, vers, vibhz, tiefe, pn, g) in enumerate(stimmen):
        r = np.random.default_rng(seed + q)
        cr = 100
        T = N // (SR // cr) + 2
        f = np.zeros(T)
        a = np.zeros(T)
        vt = np.zeros(T)
        last = None
        for t, d, p, v, bg, vib in E:
            s0 = t + vers + r.normal(0, 0.006)
            e = s0 + d
            i, j = int(s0 * cr), max(int(s0 * cr) + 3, int(e * cr))
            i = max(0, i)
            j = min(j, T)
            if i >= T:
                continue
            k = np.arange(j - i) / cr
            pit = np.full(j - i, float(p))
            gl = last is not None and s0 - last[1] < 0.09
            von = last[0] if gl else p - 1.1
            du = 0.055 if gl else 0.06
            pit += (von - p) * np.exp(-k / du * 2.6)
            en = np.minimum(1, (k + 0.004) / 0.035) * np.minimum(1, np.maximum(0, (len(k) / cr - k)) / 0.045) ** 0.7
            en *= 0.82 + 0.18 * np.exp(-k / 0.25)
            lv = (v / 100) * (1 + r.normal(0, 0.06))
            f[i:j] = pit
            a[i:j] = np.maximum(a[i:j], en * lv)
            vt[i:j] = np.clip((k - 0.17) / 0.25, 0, 1)
            last = (p, e)
        idx = np.maximum.accumulate(np.where(f > 0, np.arange(T), 0))
        f = f[idx]
        f[f == 0] = 79
        w = lfilter([0.06], [1, -0.94], r.normal(0, 1, T))
        w = w / np.std(w)
        vh = vibhz * (1 + 0.04 * lfilter([0.02], [1, -0.98], r.normal(0, 1, T)) * 7)
        ph = 2 * np.pi * np.cumsum(vh) / cr
        f = f + cent / 100 + 0.05 * w + vt * tiefe * np.sin(ph)
        a = a * (1 + vt * 0.10 * np.sin(ph + 0.6)) * (1 + 0.05 * lfilter([0.1], [1, -0.9], r.normal(0, 1, T)))
        x = np.arange(N) / SR * cr
        F = np.interp(x, np.arange(T), f)
        A = np.interp(x, np.arange(T), a)
        phi = 2 * np.pi * np.cumsum(440 * 2 ** ((F - 69) / 12)) / SR
        ton = np.sin(phi) + 0.035 * np.sin(2 * phi + 0.4) + 0.012 * np.sin(3 * phi)
        lp = butter(2, 90, fs=SR, output='sos')
        n1, n2 = sosfilt(lp, r.normal(0, 1, N)), sosfilt(lp, r.normal(0, 1, N))
        sch = n1 * np.cos(phi) + n2 * np.sin(phi)
        sch /= np.std(sch)
        br = sosfilt(butter(2, [1200, 7000], 'band', fs=SR, output='sos'), r.normal(0, 1, N))
        br /= np.std(br)
        y = (A * (ton + 0.055 * sch) + np.maximum(A, 0) ** 0.5 * 0.012 * br) * g
        out += np.stack([y * np.cos((pn + 1) * np.pi / 4), y * np.sin((pn + 1) * np.pi / 4)], 1)
    return out


def pfeifspur(s, n):
    s.S[n] = dict(sf='', bank=0, prog=0, n=[], synth=(pfeifen, 'pfeifen1'))
    return s.S[n]['n']


# ---------- Pruefen ----------
def reibung(s, schlag=(), ohne=(), ab=5):  # kleine Sekunden/Nonen zwischen gleichzeitig klingenden Toenen
    E = sorted(
        (t, t + d, p, k) for k, q in s.S.items() if q['bank'] != 128 and k not in schlag and k not in ohne for t, d, p, *_ in q['n'] if t < s.t(s.vor + s.n)
    )
    F = {}
    for i, a in enumerate(E):
        for b in E[i + 1 :]:
            if b[0] >= a[1] - 3:
                break
            u = min(a[1], b[1]) - b[0]
            if abs(a[2] - b[2]) in (1, 13) and u > ab:
                F.setdefault((a[3], nm(a[2]), b[3], nm(b[2])), []).append((int((b[0] + 1) // s.takt), round(b[0] % s.takt), round(u)))
    for k, v in sorted(F.items(), key=lambda q: -sum(x[2] for x in q[1]))[:14]:
        print(f'   Reibung {k[0]} {k[1]} / {k[2]} {k[3]}: {len(v)}x, {sum(x[2] for x in v)} Ticks, (Takt,Tick,Dauer) {v[:3]}')
    if not F:
        print('   keine Reibungen')
