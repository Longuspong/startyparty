"""Showzelt: Zirkusgalopp mit Blaskapelle, Xylophon und Dampforgel. C-Dur, 140, 2 Takte Vorlauf + 40 Takte Schleife."""

from fertig import *

s = Song('zelt', 140, vor=2, n=40, ton='C major')
A = 'C | C | G7 | G7 | C | A7 | D7 G7 | C C C G7'
A2 = 'C | C | G7 | G7 | C | A7 | D7 G7 | C'
B = 'Am | Am | E7 | Am | Dm | Am | B7 | E7 G7'
TRI = 'F | Dm | Gm7 | C7 | F | F7 | Bb Bdim7 | G7'
TA = 'g5e f#5s g5s e5e d#5s e5s a5e g#5s a5s g5q! | g5e f#5s g5s c6e b5s c6s d6e c#6s d6s c6q! | b5e a#5s b5s g5e f#5s g5s f5e e5s f5s d5q! | g4s a4s b4s c5s d5s e5s f5s f#5s g5q! g5q, | g5e f#5s g5s e5e d#5s e5s a5e g#5s a5s g5q! | a5e g#5s a5s c#6e b5s c#6s e6e d#6s e6s c#6q! | d6e c#6s d6s c6e b5s c6s b5e a#5s b5s a5e g5e | c6q! g5e, e5e, c5q! rq'
EINF = 'g5q e5q a5q g5q | g5q c6q d6q c6q | b5q g5q f5q d5q | g4e b4e d5e f5e g5q! g5q, | g5q e5q a5q g5q | a5q c#6q e6q c#6q | d6q c6q b5q a5e g5e | c6q! g5e, e5e, c5q! rq'
TB = 'a3q. c4e e4q e4q | f4e e4e d#4e e4e c4h | b3q. d4e g#3q b3q | c4e b3e a3e g#3e a3h | d4q. f4e a4q a4q | g#4e a4e b4e a4e e4h | d#4q. f#4e a4q f#4q | e4q! e4q! g4q! rq'
AB = 'rw | rh a5s c6s e6s c6s a5q | rw | rh rq e5s g#5s b5s e6s | rw | rh a5s c6s e6s c6s a5q | rw | rq e6s d#6s e6s d#6s rq g5s a5s b5s d6s'
TT = 'c5q. a4e d5q c5q | f5q. e5e d5q a4q | bb4q. a4e bb4q d5q | g5h e5h | c5q. a4e d5q c5q | f5q. g5e a5q f5q | d5q f5q ab5q f5q | g4s g#4s a4s a#4s b4s c5s c#5s d5s d#5s e5s f5s f#5s g5q!'
P = dict(A1=2, A2=10, B=18, T=26, A3=34)
f = folge
from insel import stimme
import types


def rutsche(E, N, s):  # Lotosfloete
    o = np.zeros((N, 2))
    r = np.random.default_rng(5)
    for t, d, p, v, bg, vib in E:
        n = int(d * SR)
        i = int(t * SR)
        u = np.arange(n) / n
        h = bg[-1][1] if bg else -12
        k = p + h * (u**1.25)
        ph = 2 * np.pi * np.cumsum(440 * 2 ** ((k - 69 + 0.25 * np.sin(2 * np.pi * 6.5 * np.arange(n) / SR) * u) / 12)) / SR
        e = np.minimum(1, u * n / SR / 0.03) * np.minimum(1, (1 - u) * n / SR / 0.05)
        y = (np.sin(ph) + 0.12 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph) + 0.02 * r.normal(0, 1, n)) * e * v / 100
        m = min(n, N - i)
        o[i : i + m] += y[:m, None]
    return o


klr = s.spur('klarinette', 0, 71)
klr2 = s.spur('klarinette2', 0, 71, FR)
pic = s.spur('piccolo', 0, 72)
flo = s.spur('floete', 0, 73)
xy = s.spur('xylophon', 0, 13)
trp = s.spur('trp', 0, 56)
trp2 = s.spur('trp2', 0, 56, FR)
pos = s.spur('pos', 0, 57)
pos2 = s.spur('pos2', 0, 57, FR)
fag = s.spur('fagott', 0, 70)
tub = s.spur('tuba', 0, 58)
hrn = s.spur('horn', 0, 60)
glk = s.spur('glocken', 0, 9)
akk = s.spur('akkordeon', 0, 21)
sou = s.spur('sousa', 0, 43)
alt = s.spur('alt', 0, 65)
from dampforgel import dampforgel

for _n in ('dampforgel', 'dampforgel2'):
    s.S[_n] = dict(sf='', bank=0, prog=0, n=[], synth=(dampforgel(), 'calliope1'))
cal, cal2 = s.S['dampforgel']['n'], s.S['dampforgel2']['n']
s.S['rutsche'] = dict(sf='', bank=0, prog=0, n=[], synth=(rutsche, 'r2'))
ru = s.S['rutsche']['n']
# ---- Vorlauf: Tusch ----
for L, tr, v in ((trp, 0, 108), (trp2, -5, 96), (pos, -12, 102)):
    (
        s.melo(L, 0, 'g4e. g4s g4e g4e c5q! e5q! | d5e. d5s d5e d5e g5h!~', v, tr=tr if tr != -5 else 0, leg=0.85)
        if tr != -5
        else s.melo(L, 0, 'e4e. e4s e4e e4e g4q! c5q! | b4e. b4s b4e b4e d5h!', v, leg=0.85)
    )
s.melo(tub, 0, 'c2q rq c2q c2q | g1q rq g1h', 100)


# ---- A ----
def galopp(b, F, v=0, lage=60):
    s.akk(hrn, b, f(F), '.x.x.x.x', 84 + v, mitte=lage, d=6, raster=12)
    s.akk(akk, b, f(F), '.x.x.x.x', 62 + v, mitte=lage + 3, d=6, raster=12)
    s.bass(tub, b, f(F), '1.5.1.5.', 104 + v, tief=31, raster=12, leg=0.55)
    s.bass(sou, b, f(F), '1.5.1.5.', 80 + v, tief=31, raster=12, leg=0.6)


for L, v, tr in ((cal, 96, 0), (klr, 84, 0), (xy, 84, 0)):
    s.melo(L, P['A1'], TA, v, tr=tr, leg=0.8)
s.melo(trp, P['A1'], EINF, 88, leg=0.6)
s.melo(klr2, P['A1'], stimme(TA, f(A), 0, 0, lang=12), 74, leg=0.8)
galopp(P['A1'], A)
for L, v, tr in ((klr, 96, 0), (flo, 84, 0), (pic, 82, 12), (xy, 96, 0)):
    s.melo(L, P['A2'], TA, v, tr=tr, leg=0.8)
s.melo(trp, P['A2'], EINF, 104, leg=0.6)
s.melo(trp2, P['A2'], stimme(EINF, f(A2), 0, 0), 90, leg=0.6)
s.melo(alt, P['A2'], stimme(TA, f(A2), 0, 0, lang=12), 80, leg=0.8)
galopp(P['A2'], A2, 8)
GEG = 'g3h> c4q g3q | c4h. a3q | g3h d4q b3q | b3e a3e g3e f3e d3q rq | c4h> g3q c4q | e4h c#4q a3q | f#3q a3q g3q b3q | c4q! g3q, c3q! rq'
s.melo(pos, P['A2'], GEG, 100, leg=0.92)
s.melo(fag, P['A2'], GEG, 74, leg=0.9)
# ---- B: die Loewennummer ----
for L, v, tr in ((pos, 112, 0), (pos2, 96, 0), (fag, 84, 0), (tub, 96, -12)):
    s.melo(L, P['B'], TB, v, tr=tr, leg=0.88)
for L, v, tr in ((klr, 96, 0), (xy, 98, 0), (pic, 74, 12), (flo, 84, 0)):
    s.melo(L, P['B'], AB, v, tr=tr, leg=0.8)
s.akk(hrn, P['B'], f(B), '.x.x.x.x', 80, mitte=60, d=6, raster=12)
s.akk(akk, P['B'], f(B), '.x.x.x.x', 66, mitte=63, d=6, raster=12)
s.akk(trp, P['B'], f(B), '...x...x', 74, mitte=69, d=6, raster=12)
s.bass(sou, P['B'], f(B), '1.5.1.5.', 84, tief=31, raster=12, leg=0.6)
# ---- Trio: Trapez, Dampforgel ----
for L, v, tr in ((cal, 96, 0), (cal2, 70, 12), (glk, 64, 12)):
    s.melo(L, P['T'], TT, v, tr=tr, leg=0.96 if L is not glk else 1.4)
s.melo(klr, P['T'], stimme(TT, f(TRI), 0, 5), 76, leg=0.95)
s.melo(trp, P['T'], 'rw | rw | rw | rh rq c5s c5s c5s c5s | f5h. rq | a5h. rq | rw | rh d5s d#5s e5s f5s g5q!', 84, leg=0.9)
s.melo(hrn, P['T'], 'a3w | d4h f4h | d4h bb3h | c4h bb3h | a3w | eb4w | f4h f4h | f4h rh', 66)
s.bass(tub, P['T'], f(TRI), '1...5...', 90, tief=31, raster=12, leg=0.45)
s.bass(sou, P['T'], f(TRI), '1...5...', 86, tief=31, raster=12, leg=0.55)
s.akk(akk, P['T'], f(TRI), '..x...x.', 70, mitte=62, d=9, raster=12)
s.akk(alt, P['T'], f(TRI), '..x...x.', 60, mitte=62, d=8, raster=12)
# ---- A3: alle, mit Piccolo-Lauf ----
for L, v, tr in ((klr, 100, 0), (flo, 88, 0), (pic, 88, 12), (xy, 100, 0), (cal, 84, 0)):
    s.melo(L, P['A3'], TA, v, tr=tr, leg=0.8)
s.melo(trp, P['A3'], EINF, 110, leg=0.62)
s.melo(trp2, P['A3'], stimme(EINF, f(A), 0, 0), 96, leg=0.62)
s.melo(alt, P['A3'], stimme(TA, f(A), 0, 0, lang=12), 82, leg=0.8)
galopp(P['A3'], A, 12)
s.melo(pos, P['A3'], GEG, 106, leg=0.92)
s.melo(pos2, P['A3'], GEG, 90, leg=0.92)
s.melo(fag, P['A3'], GEG, 76, leg=0.9)
for b, t, d, p, h, v in (
    (P['A1'] + 7, 72, 20, 74, 14, 84),
    (P['A2'] + 3, 48, 22, 91, -15, 84),
    (P['B'] + 7, 72, 22, 72, 17, 92),
    (P['A3'] + 7, 72, 20, 74, 14, 84),
    (P['T'] + 3, 0, 0, 0, 0, 0),
):
    if d:
        s.rein(ru, s.t(b) + t, d, p, v, jit=0, bg=[(0, 0), (d, h)])
# ---- Schlagwerk ----
gt = s.spur('gross', 128, 48, FR)
kt = s.spur('klein', 128, 0, FR)
bk = s.spur('becken', 128, 48, FR)
hh = s.spur('hat', 128, 0, FR)
hol = s.spur('holz', 128, 0, FR)
tam = s.spur('tamburin', 128, 0, FR)
pk = s.spur('pauke', 0, 47)
kuh = s.spur('glocke', 128, 0, FR)


def wirbel(L, b, t, d, v0, v1):  # Trommelwirbel mit Anschwellen
    k = int(d / 2)
    for i in range(k):
        s.rein(L, s.t(b) + t + i * 2, 2.4, 38, v0 + (v1 - v0) * (i / k) ** 1.3 + (4 if i % 2 else 0), jit=0.3)


wirbel(kt, 0, 0, 96, 40, 64)
wirbel(kt, 1, 0, 46, 56, 88)
s.trom(bk, 1, 1, '........X.......', 49, 96, d=60)
s.trom(gt, 1, 1, 'X.......X.......', 36, 100, d=20)
for k, v in (('A1', 0), ('A2', 8), ('B', 6), ('A3', 14)):
    b = P[k]
    s.trom(gt, b, 8, 'x...x...x...x...', 36, 84 + v, d=14)
    s.trom(kt, b, 8, '..x...x...x...x.', 38, 72 + v)
    s.trom(kt, b, 8, '...-...-...-..--', 38, 72 + v)
    s.trom(hh, b, 8, '..x...x...x...x.', 42, 50 + v)
    s.trom(bk, b, 1, 'X...............', 49, 84 + v, d=70)
for k in ('A2', 'A3'):
    s.trom(tam, P[k], 8, 'x.xxx.xxx.xxx.xx', 54, 46)
    s.trom(bk, P[k] + 4, 1, 'x...............', 57, 78, d=60)
b = P['B']
s.trom(kuh, b, 8, '........x.......', 56, 40)
[s.melo(pk, b + i, x, 96) for i, x in ((0, 'a2q rq e2q rq'), (2, 'e2q rq b2q rq'), (4, 'd3q rq a2q rq'), (6, 'b2q rq f#2q rq'), (7, 'e2q! e2q! g2q! rq'))]
[s.trom(bk, b + i, 1, 'x...............', 49, 74, d=50) for i in (2, 4, 6)]
b = P['T']
s.trom(gt, b, 7, 'x.......x.......', 36, 66, d=14)
s.trom(kt, b, 7, '....x.......x...', 37, 56)
s.trom(hh, b, 7, '....x.......x...', 44, 58)
s.trom(hol, b, 7, 'x.x.x...x.x.x...', 76, 46)
wirbel(kt, b + 7, 0, 72, 34, 96)
s.trom(bk, b + 7, 1, '............X...', 49, 92, d=50)
s.trom(gt, b + 7, 1, '............X...', 36, 96)
for k in ('A1', 'A2', 'A3'):
    s.trom(kt, P[k] + 3, 1, '........xxxxx.x.', 38, 72)
    s.trom(kt, P[k] + 7, 1, 'x...x.x.x...xxxx', 38, 76)
    s.trom(hol, P[k] + 7, 1, '....x.x.........', 76, 84)
SP = {
    'klarinette': ('me', -2, -0.2, 0.24, 0, [HP(150), Pk(1800, 1.5, 1)]),
    'klarinette2': ('me', -8, 0.35, 0.24, 0, [HP(150)]),
    'piccolo': ('me', -9, 0.3, 0.3, 0, [HP(500)]),
    'floete': ('me', -7, 0.4, 0.28, 0, [HP(300)]),
    'xylophon': ('me', -4, 0.15, 0.26, 0.05, [HP(350), HS(6000, 1)]),
    'trp': ('me', -3, 0.05, 0.24, 0, [HP(200), HS(5000, 1)]),
    'trp2': ('me', -7, -0.35, 0.24, 0, [HP(200)]),
    'dampforgel': ('me', -1, -0.08, 0.34, 0.1, [HP(250), LP(9000)]),
    'dampforgel2': ('me', -10, 0.25, 0.34, 0.1, [HP(400), LP(7000)]),
    'glocken': ('me', -13, 0.4, 0.3, 0.08, [HP(500)]),
    'rutsche': ('me', -9, 0.1, 0.3, 0.12, [HP(300)]),
    'pos': ('zu', 0, 0.3, 0.22, 0, [HP(80), Pk(1000, 2, 1)]),
    'pos2': ('zu', -4, -0.4, 0.22, 0, [HP(80), Pk(1000, 1.5, 1)]),
    'fagott': ('zu', -7, -0.15, 0.2, 0, [HP(80)]),
    'alt': ('zu', -5, -0.5, 0.2, 0, [HP(180)]),
    'horn': ('ha', 0, -0.28, 0.24, 0, [HP(160), Pk(1200, 1.5, 1)]),
    'akkordeon': ('ha', -4, 0.45, 0.15, 0, [HP(260)]),
    'tuba': ('bs', 0, 0, 0.1, 0, [HP(38), Pk(110, 1.5, 1), Pk(800, 2.5, 1)]),
    'sousa': ('bs', -6, 0, 0.04, 0, [HP(40), LP(3000)]),
    'gross': ('rh', -1, 0, 0.12, 0, [HP(34), Pk(300, -3, 1), Pk(2500, 2, 1)]),
    'klein': ('rh', -3, 0.08, 0.18, 0, [HP(150), HS(6000, 1)]),
    'becken': ('rh', -8, -0.15, 0.28, 0, [HP(300)]),
    'hat': ('rh', -14, 0.25, 0.06, 0, [HP(500)]),
    'holz': ('rh', -8, 0.4, 0.2, 0.05, [HP(400)]),
    'tamburin': ('rh', -14, -0.35, 0.1, 0, [HP(1200)]),
    'pauke': ('rh', -4, -0.1, 0.25, 0, [HP(50)]),
    'glocke': ('rh', -16, 0.3, 0.15, 0, [HP(400)]),
}
PEG = {'rh': -22, 'bs': -22, 'ha': -23, 'me': -17.5, 'zu': -21.5, 'raum': -26}
MIX = dict(raumgr=0.55)
TITEL = 'Showzelt'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=('rutsche',))
    B_ = mischung(s, SP, PEG, **MIX)
    bericht(B_)
    ende(s, sum(B_.values()), 'Showzelt')
