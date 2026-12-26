"""Festwiese: froehlicher Folk-Stampfer mit Banjo, Akkordeon, Geige und Klatschen. G-Dur, 124, 2 Takte Vorlauf + 40 Takte Schleife."""

from fertig import *
from insel import stimme
from werk import pfeifspur

s = Song('wiese', 124, vor=2, n=40, ton='G major')
f = folge
P = dict(A1=2, A2=10, B=18, C=26, A3=34)
A = 'G | C | G | D | Em | C | G D | G G G D'
A2 = 'G | C | G/B | D | Em | C | G D | G'
B = 'Em | C | G | D | Em | C | Am7 | D7'
C = 'G | C | G | D | G | C | D | D7'
TA = 'b4e d5e g5e f#5e g5q d5q | e5e d5e c5e d5e e5q g5q | d5e b4e g4e a4e b4q d5q | a4q. b4e a4h | b4e d5e g5e f#5e g5q b5q | a5e g5e e5e g5e a5q g5q | b5e a5e g5e d5e f#5e e5e d5e a4e | g4q. d4e g4e a4e b4e c5e'
TA2 = TA.replace('g4q. d4e g4e a4e b4e c5e', 'g5q. d5e g5q! rq')
TB = 'e5q. f#5e g5q b5q | a5q. g5e e5h~ | d5q. e5e g5q b4q | a4h. rq | e5q. f#5e g5q b5q | c6q. b5e a5q g5q | e5e g5e a5e c6e b5q a5q | a5q f#5q d5q rq'
RUF = 'd5e. b4e. e5e d5q! rq | rw | d5e. b4e. e5e d5q! rq | rw | d5e. b4e. e5e d5q! rq | e5e. c5e. g5e e5q! rq | f#5e. d5e. a5e f#5q! rq | rh a4e b4e c5e d5e'
AR = 'rh rq rs d5s e5s g5s | a5e g5s e5s c5e e5s g5s e5q rq | rh rq rs g5s a5s b5s | a5e f#5s d5s a4e d5s f#5s d5q rq | rh rq rs d5s e5s g5s | rh rq rs e5s g5s a5s | rh rq rs f#5s a5s b5s | c6e a5s f#5s d5e a5s f#5s d5q rq'
banj = s.spur('banjo', 0, 105)
banj2 = s.spur('banjo2', 0, 105, FR)
akk = s.spur('akkordeon', 0, 21)
akk2 = s.spur('akkordeon2', 8, 21)
gei = s.spur('geige', 0, 110)
gei2 = s.spur('geige2', 0, 40)
klr = s.spur('klarinette', 0, 71)
flt = s.spur('blockfloete', 0, 78)
man = s.spur('mandoline', 16, 25)
git = s.spur('gitarre', 0, 25)
git2 = s.spur('gitarre2', 8, 25)
tub = s.spur('tuba', 0, 58)
kb = s.spur('kontrabass', 0, 32)
mh = s.spur('mundharmonika', 0, 22)


def roll(L, b, F, v, mitte=67, mus=(0, 1, 2, 3, 1, 2, 3, 1)):  # Banjo-Rolle in Sechzehnteln: tief-mitte-hoch und die hohe G-Saite als Bordun
    V = lagen(F, mitte - 5, 3)
    ges = int(max(t + d for t, d, *_ in V) / 6)
    for k in range(ges):
        t = k * 6
        q = next(q for t0, dd, q, _ in V if t0 - 0.1 <= t < t0 + dd - 0.1)
        hoch = 79 if 79 % 12 in {x % 12 for x in q} else q[0] + 12
        T = (q[0], q[1], q[2], hoch)
        j = mus[k % len(mus)]
        s.rein(L, s.t(b) + t, 11, T[j], v + (12 if k % 8 == 0 else 5 if k % 8 in (3, 6) else -4), jit=0.5)


pf = pfeifspur(s, 'pfeifen')
# ---- Vorlauf ----
roll(banj, 0, f('G | D7'), 92)
s.melo(akk, 1, 'rh a4e b4e c5e d5e:12'.replace('d5e:12', 'd5e'), 84)
s.melo(kb, 0, 'g2q rq d2q rq | d2q rq d2q f#2q', 94)
# ---- A ----
s.melo(akk, P['A1'], TA, 102, leg=0.96)
roll(banj, P['A1'], f(A), 78)
s.melo(gei, P['A2'], TA2, 100, leg=0.97)
s.melo(akk, P['A2'], stimme(TA2, f(A2), 0, 7), 82, leg=0.95)
s.akk(banj, P['A2'], f(A2), '..x...x...x...x.', 86, mitte=67, n=3, d=8, strum=0.7)
s.melo(klr, P['A2'], 'rw | rh g5e e5e c5q | rw | rh a5e f#5e d5q | rw | rh e5e g5e c6q | rw | rh rq d5e e5e', 84, leg=0.9)
# ---- B ----
s.melo(klr, P['B'], TB, 100, leg=0.98)
s.melo(gei, P['B'], 'g4w | g4h c5h | b4w | a4h f#4h | g4w | g4h c5h | e5h c5h | c5h a4h', 78, leg=1.0)
s.melo(akk2, P['B'], 'b4w | c5w | b4w | a4h f#4h | b4w | c5h e5h | c5h a4h | a4h f#4h', 60)
s.melo(flt, P['B'], 'rw | rh b5e a5e g5e e5e | rw | rq d5e e5e f#5e a5e d6q | rw | rw | rw | rh d5s e5s f#5s g5s a5s b5s c6s d6s', 78, leg=0.9)
roll(banj2, P['B'] + 4, f('Em | C | Am7 | D7'), 68, mus=(0, 2, 1, 3, 0, 2, 1, 3))
# ---- C: Stampfen und Klatschen, Ruf aus dem Themensong ----
for L, v, tr in ((akk, 100, 0), (gei, 92, 0), (klr, 84, 0), (akk2, 74, -12)):
    s.melo(L, P['C'], RUF, v, tr=tr, leg=0.85)
s.melo(mh, P['C'], stimme(RUF, f(C), 0, 7), 82, leg=0.85)
s.melo(banj, P['C'], AR, 112, leg=1.5)
s.melo(man, P['C'], AR, 92, leg=1.1)
# ---- A3 ----
s.melo(gei, P['A3'], TA, 106, leg=0.97)
s.melo(akk, P['A3'], TA, 94, leg=0.95)
s.melo(akk2, P['A3'], stimme(TA, f(A), 0, 7), 84, leg=0.95)
s.melo(klr, P['A3'], stimme(TA, f(A), 0, 7), 78, leg=0.95)
s.melo(pf, P['A3'], TA, 100, leg=0.97)
roll(banj, P['A3'], f(A), 88)
s.melo(mh, P['A3'], 'd4h g4h | g4h e4h | d4h g4h | f#4w | g4h e4h | e4h g4h | g4h f#4h | g4h rh', 66)
# ---- Begleitung ----
for k, F in (('A1', A), ('A2', A2), ('B', B), ('A3', A)):
    s.akk(man, P[k], f(F), '..x...x...x...xo', 86, mitte=69, n=3, d=5, strum=0.5)
    s.akk(
        git,
        P[k],
        f(F),
        {'A1': '....x.......x...', 'A2': '....x.xo....x.xo', 'B': 'x.......x...o...', 'A3': 'x...x.xxx...x.xo'}[k],
        78 if k != 'B' else 66,
        mitte=60,
        n=4,
        d=14 if k != 'B' else 40,
        strum=0.6,
    )
s.akk(git, P['C'] + 4, f('G | C | D | D7'), 'x..x..x.x.......', 84, mitte=60, n=4, d=16, strum=0.6)
s.akk(git2, P['A2'], f(A2), 'x.......x.......', 64, mitte=64, n=4, d=40, strum=0.8)
# ---- Bass ----
for k, F in (('A1', A), ('A2', A2), ('B', B), ('A3', A)):
    s.bass(kb, P[k], f(F), '1.....5.....' if 0 else '1.5.', 102, tief=31, raster=24, leg=0.7)
for k, F in (('A2', A2), ('B', B), ('A3', A)):
    s.bass(tub, P[k], f(F), '1.5.', 84, tief=31, raster=24, leg=0.55)
for L, v in ((kb, 106), (tub, 90)):
    s.bass(L, P['C'], f(C), '1..1..5.1.......', v, tief=31, raster=6, leg=0.7)
# ---- Schlagzeug ----
kd = s.spur('kick', 128, 0, FR)
st = s.spur('stampf', 8, 116)
bs = s.spur('besen', 128, 40, FR)
cl = s.spur('klatsch', 128, 0, FR)
cl2 = s.spur('klatsch2', 128, 0, MS)
tam = s.spur('tamburin', 128, 0, MS)
bk = s.spur('becken', 128, 0, FR)
wb = s.spur('waschbrett', 128, 0, FR)
loe = s.spur('loeffel', 128, 0, FR)
s.trom(kd, 0, 2, 'x...x...x...x...', 36, 96)
s.trom(loe, 0, 2, '..x...x...x...xx', 76, 56)
for k, v in (('A1', -6), ('A2', 2), ('B', -2), ('A3', 6)):
    s.trom(kd, P[k], 8, 'x...x...x...x...', 36, 96 + v)
    s.trom(bs, P[k], 8, '-oXo-oXo-oXo-oXx', 38, 82 + v)
    s.trom(loe, P[k], 8, {'A1': '..x...x...x.x.x.', 'A2': '................', 'B': '..x...x...x...xx', 'A3': 'x.x.x.xxx.x.x.xx'}[k], 76, 44)
for k in ('A2', 'A3'):
    s.trom(cl, P[k], 8, '....x.......x...', 39, 90)
    s.trom(cl2, P[k], 8, '....x.......x...', 39, 84)
    s.trom(tam, P[k], 8, 'x.x.X.x.x.x.X.x.', 54, 64)
s.trom(cl, P['B'], 8, '....x.......x...', 39, 70)
s.trom(tam, P['B'], 8, '..x...x...x...x.', 54, 54)
s.trom(kd, P['C'], 8, 'X..x..x.X.......', 36, 104)
s.trom(cl, P['C'], 8, '............x.x.', 39, 96)
s.trom(cl2, P['C'], 8, '............x.x.', 39, 92)
s.trom(cl, P['C'], 8, '....x...........', 39, 70)
s.trom(tam, P['C'], 8, 'x.x.X.x.x.x.X.x.', 54, 56)
s.trom(bs, P['C'] + 4, 4, '-o-o-o-oxoxoXoXo', 38, 60)
for i in range(8):
    for t in (0, 48):
        s.rein(st, s.t(P['C'] + i, t), 20, 43, 104)
for k in ('A2', 'B', 'C', 'A3'):
    s.trom(bk, P[k], 1, 'X...............', 49, 78, d=80)
    s.trom(bs, P[k] - 1, 1, '........x.x.xxxx', 38, 84)
s.trom(bs, P['A3'] + 7, 1, '........x.x.xxxx', 38, 84)
SP = {
    'akkordeon': ('me', -1, -0.12, 0.18, 0, [HP(200), Pk(2500, -1.5, 1)]),
    'akkordeon2': ('me', -7, 0.4, 0.18, 0, [HP(200)]),
    'geige': ('me', -1.5, 0.18, 0.26, 0.05, [HP(220), Pk(3000, -2, 1)]),
    'geige2': ('me', -8, -0.35, 0.28, 0, [HP(220)]),
    'pfeifen': ('me', -4, 0.05, 0.35, 0.12, [HP(400)]),
    'klarinette': ('me', -2.5, -0.25, 0.22, 0, [HP(150), Pk(1600, 1.5, 1)]),
    'blockfloete': ('me', -10, 0.35, 0.3, 0.05, [HP(400)]),
    'mundharmonika': ('me', -6, -0.45, 0.2, 0, [HP(250), LP(7000)]),
    'banjo': ('ha', 1.5, 0.32, 0.12, 0, [HP(200), Pk(700, -1.5, 1), HS(5000, 1.5)]),
    'banjo2': ('ha', -1, -0.35, 0.12, 0, [HP(200)]),
    'mandoline': ('ha', -2, -0.5, 0.12, 0, [HP(280), HS(5000, 1)]),
    'gitarre': ('ha', -1.5, 0.55, 0.08, 0, [HP(160), Pk(400, -2, 1), HS(6000, 1.5)]),
    'gitarre2': ('ha', -5, -0.6, 0.1, 0, [HP(200)]),
    'kontrabass': ('bs', 0, 0, 0.05, 0, [HP(36), Pk(110, 1.5, 0.9), Pk(900, 2.5, 1)]),
    'tuba': ('bs', -5, 0, 0.08, 0, [HP(40), Pk(800, 2, 1)]),
    'kick': ('rh', 0, 0, 0.04, 0, [LS(70, 2), Pk(320, -4, 1), Pk(3200, 2, 1)]),
    'stampf': ('rh', -1, 0, 0.2, 0, [HP(40), LP(2500)]),
    'besen': ('rh', -7, 0.1, 0.1, 0, [HP(200), HS(8000, 1)]),
    'klatsch': ('rh', -5, -0.25, 0.22, 0, [HP(400)]),
    'klatsch2': ('rh', -7, 0.3, 0.22, 0, [HP(400)]),
    'tamburin': ('rh', -12, 0.35, 0.12, 0, [HP(1200)]),
    'becken': ('rh', -12, -0.2, 0.2, 0, [HP(400)]),
    'waschbrett': ('rh', -14, 0.4, 0.1, 0, [HP(500)]),
    'loeffel': ('rh', -14, 0.45, 0.12, 0, [HP(500)]),
}
PEG = {'rh': -21.5, 'bs': -21.5, 'ha': -22, 'me': -17.5, 'raum': -28}
MIX = dict(raumgr=0.4)
TITEL = 'Festwiese'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=())
    B_ = mischung(s, SP, PEG, **MIX)
    bericht(B_)
    ende(s, sum(B_.values()), 'Festwiese')
