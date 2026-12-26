"""Neon-Nacht: Synthwave im Weltall, alles eigene Synthesizer. a-Moll, 110, 2 Takte Vorlauf + 40 Takte Schleife."""

from fertig import *
from synth import *

s = Song('neon', 110, vor=2, n=40, ton='A minor')
f = folge
P = dict(A=2, B1=10, C=18, B2=26, A2=34)
A = 'Am | Am | F | F | C | C | G | G'
B = 'F | G | Am | C/E | F | G | C | E7'
C = 'Fmaj7 | G/F | Em7 | Am7 | Fmaj7 | G/F | E7sus4 | E7'.replace('E7sus4', 'E7sus4')
A2 = 'Am | Am | F | F | C | C | G | E7'
HOOK = 'c5e. a4e. d5e c5q. c5e | d5e. b4e. e5e d5q. e5e | e5e. c5e. f5e e5q. g5e | g5e. e5e. a5e g5h~ | a5q. g5e f5e g5e a5q | b5q. a5e g5e a5e b5q~ | c6q. b5e g5q e5q | g#5q. b5e e5h~'
HOOK2 = HOOK.replace('g#5q. b5e e5h~', 'g#5q. b5e e6h~')
AMEL = 'rq e5e a5e b5q. a5e | e5h. rq | rq c5e f5e a5q. g5e | c5h. rq | rq g4e c5e e5q. d5e | g5h. rq | rq b4e d5e g5q. a5e | b5h. rq'
UFO = 'e5h. c5q | d5h. b4q | b4q d5q g5h | e5w | a5h. e5q | g5h d5h | e5h a5h | g#5w'
CALL = 'g4e. e4e. a4e g4q rq | rw | g4e. e4e. a4e g4q rq | rw | g4e. e4e. a4e g4q rq | rw | g4e. e4e. a4e g4q rq | rh rq b4q'
saeg = klang
L = {}


def neu(n, fn, v):
    L[n] = dazu(s, n, fn, v)
    return L[n]


bas = neu('bass', saeg(a=0.003, d=0.16, su=0.45, r=0.04, cut=(170, 1500, 0.085), res=0.32, ver=(-0.06, 0.06), sub=0.55, anschlag=0.4), 'b2')
bas2 = neu('bassobertoene', saeg(a=0.003, d=0.10, su=0.25, r=0.03, cut=(500, 3200, 0.06), res=0.2, ver=(-0.09, 0.09), saw=0.6, puls=0.5, pw=0.3), 'b1')
arp = neu(
    'arp', saeg(a=0.002, d=0.11, su=0.12, r=0.05, cut=(500, 3600, 0.07), res=0.38, ver=(-0.05, 0.05), saw=0.5, puls=0.7, pw=0.28, lfo=(0.055, 0.45)), 'a2'
)
arp2 = neu('arpglocke', fm(ver=2.0, ind=1.6, ab=0.35, mab=0.12, zusatz=0.2), 'g1')
pad = neu(
    'flaeche',
    saeg(a=0.45, d=0.6, su=0.85, r=0.35, cut=(900, 500, 0.8), res=0.12, ver=(-0.13, -0.07, -0.02, 0.03, 0.08, 0.12), lfo=(0.11, 0.35), anschlag=0),
    'p2',
)
pad2 = neu('flaechehoch', saeg(a=0.7, d=0.6, su=0.9, r=0.5, cut=(2200, 0, 1), res=0.05, ver=(-0.10, 0.0, 0.10), saw=0.4, puls=0.4, pw=0.42, anschlag=0), 'p1')
led = neu(
    'lead',
    saeg(
        a=0.012,
        d=0.25,
        su=0.75,
        r=0.10,
        cut=(1500, 3400, 0.30),
        res=0.18,
        ver=(-0.09, -0.03, 0.04, 0.09),
        puls=0.25,
        pw=0.4,
        gleit=0.028,
        vib=(5.6, 0.22, 0.22),
    ),
    'l3',
)
led2 = neu(
    'leadzwei',
    saeg(a=0.012, d=0.25, su=0.7, r=0.10, cut=(1300, 2600, 0.30), res=0.15, ver=(-0.08, 0.08), puls=0.4, pw=0.3, gleit=0.028, vib=(5.2, 0.18, 0.25), seed=7),
    'l2',
)
led3 = neu(
    'leadoktave',
    saeg(a=0.012, d=0.2, su=0.7, r=0.08, cut=(2500, 3000, 0.3), res=0.1, ver=(-0.05, 0.05), saw=0.6, puls=0.4, gleit=0.02, vib=(5.6, 0.2, 0.2), seed=9),
    'l1',
)
pl = neu('zupfer', fm(ver=3.0, ind=1.4, ab=0.8, mab=0.18, zusatz=0.25), 'g2')
glo = neu('glocke', fm(ver=3.5, ind=2.4, ab=1.5, mab=0.5, zusatz=0.3), 'g1')
ufo = neu('ufo', theremin, 't3')
bra = neu('blech', saeg(a=0.012, d=0.22, su=0.55, r=0.09, cut=(700, 4200, 0.14), res=0.12, ver=(-0.11, -0.05, 0.0, 0.06, 0.11), anschlag=0.3), 'br1')
kd = neu('kick', kick, 'k2')
sn = neu('snare', snare, 's2')
cl = neu('clap', snare, 's2')
hh = neu('hat', hats, 'h1')
bk = neu('becken', becken, 'c1')
tm = neu('toms', toms, 't1')
ra = neu('rauschen', rauschen, 'r1')
la = neu('laser', laser, 'x1')


def arpeggio(
    L_, b, F, v, lage=57, mus=(0, 2, 3, 4, 5, 4, 3, 2), tr=0
):  # Sechzehntel durch den Akkord, 0 Grundton 1 Terz 2 Quinte 3 Oktave 4 Dezime 5 Duodezime
    ges = int(max(t + d for t, d, _ in F) / 6)
    for k in range(ges):
        t = k * 6
        a = next(x for t0, d, x in F if t0 - 0.1 <= t < t0 + d - 0.1)
        g, I, bs = akkord(a)
        I = [i for i in I if i < 12][:3]
        g = (g + I[1]) % 12 if a.endswith('maj7') else g
        I = [0, 4, 7] if a.endswith('maj7') and 0 else I
        r_ = lage + (g - lage) % 12
        T = [r_, r_ + I[1], r_ + I[-1] if len(I) > 2 else r_ + 7, r_ + 12, r_ + 12 + I[1], r_ + 12 + (I[2] if len(I) > 2 else 7)]
        s.rein(L_, s.t(b) + t, 5.4, T[mus[k % len(mus)]] + tr, v + (12 if k % 4 == 0 else 0) + (4 if k % 8 == 6 else 0), jit=0.15)


# ---- Vorlauf ----
arpeggio(arp, 0, f('Am | Am'), 84)
s.rein(ra, s.t(0) + 48, 144, 72, 80, jit=0)
s.akk(pad, 0, f('Am | Am'), 'x...............', 84, mitte=62)
s.trom(tm, 1, 1, '........x.xxx.x.', 52, 96)
s.rein(tm, s.t(1) + 84, 8, 47, 100)
# ---- Bass ----
for L_, v in ((bas, 100), (bas2, 84)):
    s.bass(L_, P['A'], f(A), '11111118', v, tief=33, raster=12, jit=0.15, leg=0.72)
    s.bass(L_, P['B1'], f(B), '18181818', v + 2, tief=33, raster=12, jit=0.15, leg=0.7)
    s.bass(L_, P['C'], f(C), '1.......', v - 8, tief=33, raster=12, jit=0.15, leg=0.95)
    s.bass(L_, P['B2'], f(B), '18181818', v + 4, tief=33, raster=12, jit=0.15, leg=0.7)
    s.bass(L_, P['A2'], f(A2), '11111118', v + 2, tief=33, raster=12, jit=0.15, leg=0.72)
# ---- Flaechen, Arpeggio ----
for k, F, v in (('A', A, 84), ('B1', B, 88), ('C', C, 92), ('B2', B, 92), ('A2', A2, 84)):
    s.akk(pad, P[k], f(F), 'x...............', v, mitte=62, jit=0.2)
for k, F in (('C', C), ('B2', B)):
    s.akk(pad2, P[k], f(F), 'x...............', 74, mitte=74, jit=0.2)
arpeggio(arp, P['A'], f(A), 86)
arpeggio(arp, P['B1'], f(B), 80, mus=(0, 2, 3, 5, 4, 3, 2, 3))
arpeggio(arp, P['C'], f(C), 66, mus=(0, 2, 3, 4, 5, 4, 3, 2))
arpeggio(arp, P['B2'], f(B), 84, mus=(0, 2, 3, 5, 4, 3, 2, 3))
arpeggio(arp, P['A2'], f(A2), 88)
arpeggio(arp2, P['C'], f(C), 80, mus=(5, 4, 3, 2, 4, 3, 2, 1), tr=12)
arpeggio(arp2, P['B2'], f(B), 58, mus=(3, 4, 5, 4, 3, 2, 3, 4), tr=12)
# ---- Melodie ----
s.melo(pl, P['A'], AMEL, 98, tr=12, leg=1.0, jit=0.4)
s.melo(led2, P['A'] + 4, 'rw | rh e5e d5e c5e d5e | rw | rh d5e e5e g5e b5e', 72, leg=0.95, jit=0.4)
s.melo(led, P['B1'], HOOK, 102, leg=0.97, jit=0.4)
s.melo(led2, P['B1'], 'a4w | b4w | c5w | c5h g4h | a4h c5h | b4h d5h | g4h c5h | b4h g#4h', 62, leg=1.0, jit=0.4)
s.melo(ufo, P['C'], UFO, 98, tr=0, leg=1.0, jit=0.4)
s.melo(led2, P['C'], UFO, 74, leg=1.0, jit=0.4)
s.melo(glo, P['C'], 'rw | rh rq d6q | rw | rh c6q g5q | rw | rh rq b5q | rw | rh e6q b5q', 84, leg=1.2, jit=0.4)
s.melo(led, P['B2'], HOOK2, 106, leg=0.97, jit=0.4)
s.melo(led3, P['B2'], HOOK, 70, tr=12, leg=0.97, jit=0.4)
from insel import stimme

s.melo(led2, P['B2'], stimme(HOOK2, f(B), 0, 0), 88, leg=0.97, jit=0.4)
s.melo(bra, P['A2'], CALL, 100, leg=0.9, jit=0.3)
s.melo(bra, P['A2'], stimme(CALL, f('C | C | F | F | C | C | G | E7'), 0, 0), 84, leg=0.9, jit=0.3)
s.melo(
    pl,
    P['A2'],
    'rw | re e5e a5e b5e c6q b5q | rw | re c5e f5e g5e a5q g5q | rw | re g5e c6e d6e e6q d6q | rw | re b5e e6e d6e b5q g#5q',
    92,
    tr=0,
    leg=1.0,
    jit=0.4,
)
for k, F, m in (('B1', B, 'x..x..x.........'), ('B2', B, 'x..x..x.....x.x.')):
    s.akk(bra, P[k], f(F), m, 64, mitte=64, d=10, jit=0.3)
# ---- Schlagzeug ----
s.trom(kd, P['A'], 8, 'x.......x.x.....', 36, 100, jit=0.15)
s.trom(sn, P['A'], 8, '....x.......x...', 38, 96, jit=0.15)
s.trom(hh, P['A'], 8, 'x-x-x-x-x-x-x-x-', 42, 72, jit=0.2)
for k, v in (('B1', 0), ('B2', 4), ('A2', 2)):
    s.trom(kd, P[k], 8, 'x...x...x...x...', 36, 102 + v, jit=0.15)
    s.trom(sn, P[k], 8, '....x.......x...', 38, 100 + v, jit=0.15)
    s.trom(cl, P[k], 8, '....x.......x...', 39, 72 + v, jit=0.2)
    s.trom(hh, P[k], 8, 'xoxoxoxoxoxoxoxo', 42, 74, jit=0.2)
    s.trom(hh, P[k], 8, '..x...x...x...x.', 46, 62, jit=0.2)
s.trom(kd, P['C'], 8, 'x...............', 36, 92, jit=0.15)
s.trom(sn, P['C'], 6, '........x.......', 38, 78, jit=0.15)
s.trom(hh, P['C'], 8, 'x...o...x...o...', 42, 64, jit=0.2)
s.trom(sn, P['C'] + 6, 1, '....x.......x...', 38, 80, jit=0.15)
s.trom(sn, P['C'] + 7, 1, 'x.x.x.x.xxxxxxxx', 38, 78, jit=0.15)
for k in P:
    s.rein(bk, s.t(P[k]), 90, 49, 86 if k != 'C' else 74, jit=0)


def fill(b, m='........x.x.x.x.', N_=(60, 57, 52, 47)):
    j = 0
    for i, c in enumerate(m):
        if c == 'x':
            s.rein(tm, s.t(b) + i * 6, 8, N_[min(j * len(N_) // m.count('x'), len(N_) - 1)], 100, jit=0.2)
            j += 1


fill(P['A'] + 3, '............x.x.', (57, 52))
fill(P['B1'] - 1)
fill(P['C'] - 1, '..........x.x.x.', (57, 52, 47))
fill(P['B2'] - 1, '........xxx.xxx.', (60, 60, 57, 52, 52, 47))
fill(P['A2'] - 1)
fill(P['A2'] + 7, '......x.x.xxx.x.', (60, 57, 57, 52, 47))
s.rein(ra, s.t(P['B1'] - 1), 94, 72, 74, jit=0)
s.rein(ra, s.t(P['B2'] - 2), 190, 72, 86, jit=0)
s.rein(ra, s.t(P['A2'] + 7), 94, 72, 74, jit=0)
s.rein(ra, s.t(P['C']), 150, 48, 70, jit=0)
for b, t, p in ((P['A'] + 1, 72, 81), (P['A'] + 5, 72, 84), (P['C'] + 3, 84, 86), (P['A2'] + 1, 0, 84), (P['A2'] + 5, 0, 86)):
    s.rein(la, s.t(b) + t, 9, p, 70, jit=0)
    s.rein(la, s.t(b) + t + 12, 9, p - 5, 56, jit=0)
SP = {
    'lead': ('me', 0, 0, 0.22, 0.30, [HP(200), Pk(2500, -1.5, 1), HS(7000, -1)]),
    'leadzwei': ('me', -6, 0.35, 0.24, 0.2, [HP(220)]),
    'leadoktave': ('me', -11, -0.3, 0.24, 0.2, [HP(400), HS(6000, -2)]),
    'zupfer': ('me', -1, 0.12, 0.30, 0.40, [HP(250)]),
    'glocke': ('me', -4, -0.35, 0.40, 0.35, [HP(400)]),
    'ufo': ('me', -6, 0.05, 0.40, 0.30, [HP(250), HS(3000, -3)]),
    'blech': ('zu', 0, -0.1, 0.22, 0.12, [HP(180)]),
    'arp': ('ha', 0, 0.18, 0.12, 0.22, [HP(180)]),
    'arpglocke': ('ha', -6, -0.45, 0.3, 0.25, [HP(500)]),
    'flaeche': ('ha', -1, 0, 0.35, 0, [HP(170), Pk(400, -2, 1)]),
    'flaechehoch': ('ha', -9, 0, 0.45, 0, [HP(500)]),
    'bass': ('bs', 0, 0, 0, 0, [HP(32), Pk(90, 1.5, 0.9)]),
    'bassobertoene': ('bs', -8, 0, 0, 0, [HP(280)]),
    'kick': ('rh', 0, 0, 0, 0, [HP(32)]),
    'snare': ('rh', -1, 0, 0.10, 0, [HP(120)]),
    'clap': ('rh', -8, 0.15, 0.12, 0, [HP(400)]),
    'hat': ('rh', -14, 0.25, 0.03, 0, [HP(5000)]),
    'becken': ('rh', -12, -0.15, 0.2, 0, [HP(2500)]),
    'toms': ('rh', -2, 0, 0.12, 0, [HP(60)]),
    'rauschen': ('zu', -6, 0, 0.2, 0, [HP(300)]),
    'laser': ('zu', -12, 0.4, 0.3, 0.4, [HP(500)]),
}
PEG = {'rh': -21.5, 'bs': -20.5, 'ha': -22, 'me': -18.8, 'zu': -23.5, 'raum': -24.5, 'echo': -28}


def pumpen(B_, tiefe={'ha': 0.32, 'bs': 0.22, 'zu': 0.2, 'raum': 0.3, 'echo': 0.2}, tau=0.11):  # Flaechen weichen der Bassdrum aus (Viertelpuls)
    t = np.arange(s.N) / SR / (24 * s.tk)
    u = (t % 1) * 24 * s.tk
    k = np.exp(-u / tau) * np.minimum(1, u / 0.004)
    ruhig = np.interp(t / 4, [P['C'] - 0.01, P['C'], P['B2'] - 0.01, P['B2']], [1, 0.35, 0.35, 1])
    for g, d in tiefe.items():
        if g in B_:
            B_[g] = B_[g] * (1 - d * k * ruhig).astype(np.float32)[:, None]
    return B_


def mix(X={}):
    B_ = mischung(s, SP, PEG, X=X, raumgr=0.7, echot=18, echodb=0, obdb=-14)
    B_['ha'] = fx(B_['ha'], Chorus(rate_hz=0.6, depth=0.18, centre_delay_ms=9, feedback=0, mix=0.3))
    return pumpen(B_)


if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=('rauschen', 'laser', 'hat', 'kick', 'snare', 'clap', 'toms', 'becken'))
    B_ = mix()
    bericht(B_)
    ende(s, sum(B_.values()), 'Neon-Nacht', klang=0.5)
