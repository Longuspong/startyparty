"""fertig.py: gemeinsamer Weg vom Notensatz zur fertigen Datei: Spuren spielen, Reibungen pruefen, mischen, Schleife schliessen, Lautheit, Pruefwerte."""

import sys, os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from werk import *

PEGEL = {'rh': -21.5, 'bs': -21.5, 'ha': -23.5, 'me': -17.5, 'zu': -22.5}


def obertoene(b, db=-10):  # Bass auch auf dem Handylautsprecher hoerbar machen
    q = b.mean(1, keepdims=True).astype(np.float64)
    h = np.sqrt(np.maximum(uniform_filter1d(q[:, 0] ** 2, int(0.02 * SR)), 0))[:, None]
    w = np.tanh(3 * q / (h * 1.4 + 1e-4) + 0.6) * h
    return fx(np.repeat(w, 2, 1).astype(np.float32), HP(260), HP(260), LP(1200), LP(2400)) * 10 ** (db / 20)


def mischung(s, SP, PEG={}, X={}, raumgr=0.45, raumdb=-3, echot=36, echodb=-8, obdb=-8, fahrt=None):
    """fahrt: {gruppe:[(takt,dB),...]} Lautstaerkefahrt."""
    G, ra, ec = gruppen(s, SP, X)
    B = bus(G, {**PEGEL, **PEG, **X.get('peg', {})})
    if 'bs' in B:
        B['bo'] = obertoene(B['bs'], obdb)
    B['raum'] = raum(ra, raumgr, db=0)
    B['raum'] *= 10 ** ((PEG.get('raum', -29) - M.integrated_loudness(B['raum'])) / 20) if abs(B['raum']).max() > 1e-6 else 1
    if abs(ec).max() > 1e-6:
        B['echo'] = echo(ec, s, echot)
        B['echo'] *= 10 ** ((PEG.get('echo', -32) - M.integrated_loudness(B['echo'])) / 20)
    if fahrt:
        t = np.arange(s.N) / SR / s.bar
        for k, p in fahrt.items():
            if k in B:
                q = list(p) + [(a + s.n, d) for a, d in p if s.vor <= a < s.vor + s.ueber + 1]
                q = sorted((x for x in q), key=lambda x: x[0])
                B[k] = B[k] * (10 ** (np.interp(t, [x[0] for x in q], [x[1] for x in q]) / 20)).astype(np.float32)[:, None]
    return B


def ende(s, y, titel, klang=0.35, ziel=-14.0):
    y = angleich(y, klang) if klang else y
    y = master(y, ziel)
    y, r = schleife(s, y)
    sf.write(f'{ARBEIT}/{s.name}.wav', y, SR, subtype='FLOAT')
    a = lambda b: int(round(b * s.bar * SR))
    i, j = a(s.vor + s.ueber), a(s.vor + s.n + s.ueber)
    naht = float(
        (y[i : i + int(0.4 * SR)] * y[j : j + int(0.4 * SR)]).sum() / np.sqrt((y[i : i + int(0.4 * SR)] ** 2).sum() * (y[j : j + int(0.4 * SR)] ** 2).sum())
    )
    P = 10 * np.log10((y**2).mean())
    m = y.mean(1)
    mono = 10 * np.log10((m**2).mean() + 1e-12) - P
    lt = [M.integrated_loudness(y[a(b) : a(b + 4)]) for b in range(s.vor, s.vor + s.n, 4)]
    print(
        f'{s.name}: Schleife {s.n*s.bar:.1f}s, Datei {len(y)/SR:.1f}s, {M.integrated_loudness(y):.1f} LUFS, Spitze {abs(y).max():.2f}, Dynamik {20*np.log10(abs(y).max())-P:.1f} dB, Mono {mono:+.1f} dB, Uebergang vorher {r:.2f} nachher {naht:.3f}'
    )
    print('   Lautheit je 4 Takte:', ' '.join(f'{x:.1f}' for x in lt))
    h = hoerfassung(s, y)
    f = f'{ARBEIT}/{s.name}_hoer.wav'
    sf.write(f, h, SR, subtype='PCM_16')
    subprocess.run(
        [
            'ffmpeg',
            '-y',
            '-loglevel',
            'error',
            '-i',
            f,
            '-c:a',
            'libmp3lame',
            '-q:a',
            '0',
            '-metadata',
            f'title={titel}',
            '-metadata',
            'album=StartyParty',
            f'{ARBEIT}/{s.name}.mp3',
        ],
        check=True,
    )
    json.dump(dict(name=s.name, titel=titel, bpm=s.bpm, takt=s.takt, vor=s.vor, n=s.n, ueber=s.ueber, bar=s.bar), open(f'{ARBEIT}/{s.name}.json', 'w'))
    return y


def bericht(B):
    print('   Gruppen:', ' '.join(f'{k} {M.integrated_loudness(v):.1f}' for k, v in B.items()))
