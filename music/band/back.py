"""Backstube: Kuechen-Swing mit Klarinette, Geige, gestopfter Trompete, Schlaggitarre, Kontrabass, Holzloeffeln und Ofenglocke. d-Moll/F-Dur, 176, Swing, 2 + 48 Takte."""

from fertig import *
from insel import stimme

s = Song('back', 176, vor=2, n=48, swing=(24, 15.6), ton='D minor')
f = folge
P = dict(A1=2, A2=10, B=18, A3=26, S1=34, S2=42)
A = 'Dm6 | Dm6 | E7 | A7 | Dm6 | Gm6 | E7 A7 | Dm6 Dm6 Dm6 A7'
B = 'F6 | F6 | C7 | C7 | Gm7 | C7 | F6 | A7'
TA = 'a4e c#5e d5e f5e a5q f5q | e5e f5e e5e d5e a4h | g#4e b4e d5e e5e f5q. e5e | c#5e e5e g5e bb5e a5h | a5e g#5e a5e f5e d5q a4q | bb4e d5e g5e bb5e a5e g5e e5e d5e | e5e d5e b4e g#4e a4e bb4e c#5e e5e | d5q! a4q, d5q! rq'
TB = 'c5q. a4e d5q c5q | re a4e c5e d5e f5q d5q | e5q. d5e c5e bb4e g4q | re g4e bb4e c5e e5q c5q | bb4q. g4e c5q bb4q | re c5e d5e e5e g5e f#5e g5e bb5e | a5q f5q c5q d5q | e5e c#5e a4e g4e e4h'
S1 = 'd5et f5et a5et d6q c#6e d6e a5q | f5e e5e d5e a4e b4e a4e f4q | g#4et b4et d5et e5q g#5e b5e d6q | c#6e bb5e g5e e5e c#5e e5e a4q | a4e d5e f5e a5e g#5e a5e c6e a5e | bb5q g5e d5e e5e g5e bb5q | b5e g#5e e5e d5e c#5e e5e g5e bb5e | a5q f5e d5e a4q rq'
S2 = 'rq a5et g#5et a5et f5q d5q | rq b5et a#5et b5et a5q f5q | e5e g#5e b5e d6e c6e b5e g#5e e5e | a5q c#6q e6q rq | rq a5et g#5et a5et f5q d5q | bb5e a5e g5e d5e bb4e d5e g5q | g#5e f5e e5e d5e c#5e e5e a5e g5e | f5e a5e d6q! rh'
klr = s.spur('klarinette', 0, 71)
klr2 = s.spur('klarinette2', 0, 71, FR)
gei = s.spur('geige', 0, 40)
gei2 = s.spur('geige2', 0, 110)
trp = s.spur('stopftrompete', 0, 59)
trp2 = s.spur('stopftrompete2', 0, 59, FR)
xy = s.spur('xylophon', 0, 13)
xy2 = s.spur('marimba', 0, 12)
g1 = s.spur('gitarre', 0, 25)
g2 = s.spur('gitarre2', 0, 24)
g3 = s.spur('gitarre3', 0, 26)
kb = s.spur('kontrabass', 0, 32)
akk = s.spur('akkordeon', 0, 21)
pos = s.spur('posaune', 0, 57)
fag = s.spur('fagott', 0, 70)
# ---- Vorlauf ----
s.melo(g1, 0, 'rq a3/d4/f4e r:12 rq a3/d4/f4e r:12'.replace('r:12', 're') + ' | rq', 0) if 0 else None
s.melo(klr, 0, 'rw | rq a4et b4et c#5et d5e e5e f5e g#4e'.replace(' g#4e', ' e5e'), 92)
s.melo(kb, 0, 'd3q a2q d3q a2q | e2q a2q c#3q e3q'.replace('d3q a2q d3q a2q', 'd2q rq a2q rq'), 98)


def pompe(b, F, v=0):  # "La pompe": lang auf 1 und 3, kurz und hart auf 2 und 4
    for L, m, dv in ((g1, 58, 0), (g2, 60, -6), (g3, 56, -12)):
        s.akk(L, b, f(F), 'x.......x.......', 84 + v + dv, mitte=m, n=4, d=15, strum=0.8, raster=6)
        s.akk(L, b, f(F), '....X.......X...', 86 + v + dv, mitte=m, n=4, d=5, strum=0.4, raster=6)
        s.akk(L, b, f(F), '..............v.' if L is not g3 else '................', 70 + v + dv, mitte=m, n=4, d=4, strum=0.4, raster=6)


s.akk(g1, 0, f('Dm6 | E7 A7'), 'x...X...x...X...', 84, mitte=58, n=4, d=7, strum=0.5, raster=6)
for k, F, v in (('A1', A, -4), ('A2', A, 0), ('B', B, -2), ('A3', A, 4), ('S1', A, 0), ('S2', A, 0)):
    pompe(P[k], F, v)
for k, F, m in (('A1', A, '1.5.'), ('A2', A, '1.5.'), ('B', B, '1.5.'), ('A3', A, '135<'), ('S1', A, '1358'), ('S2', A, '1.5.')):
    s.bass(kb, P[k], f(F), m, 104, tief=33, raster=24, leg=0.8)
# ---- Melodien ----
s.melo(klr, P['A1'], TA, 100, leg=0.9)
s.melo(klr2, P['A1'], TA, 56, leg=0.9)
s.melo(klr, P['A2'], TA, 98, leg=0.9)
s.melo(gei, P['A2'], stimme(TA, f(A), 0, 5, lang=20), 88, leg=0.92)
s.melo(akk, P['A2'], 'rw | rh a4e f4e d4q | rw | rh c#5e a4e g4q | rw | rw | rw | rw', 72)
s.melo(fag, P['A2'], 'rw | rh a2e c#3e d3e f3e | rw | rh a2e b2e c#3e e3e | rw | rw | rw | rw', 78)
s.melo(trp, P['B'], TB, 104, leg=0.92)
s.melo(trp2, P['B'], TB, 66, leg=0.92)
s.melo(klr, P['B'], 'rw | rw | rh rq g5et a5et bb5et | c6h rh | rw | rw | rh rq f5e d5e | c#5h rh', 72)
s.melo(gei, P['B'], 'a4w | a4h d5h | e4w | e4w | f4w | e4h bb4h | a4w | g4h c#5h', 62, leg=1.0)
s.melo(xy, P['B'], 'rw | rw | rw | rw | rw | rw | rw | rh a5et b5et c#6et e6q,', 84)
s.melo(klr, P['A3'], TA, 102, leg=0.9)
s.melo(trp, P['A3'], TA, 84, leg=0.85)
s.melo(gei, P['A3'], TA, 84, tr=12, leg=0.92)
s.melo(gei2, P['A3'], stimme(TA, f(A), 0, 5, lang=20), 78, leg=0.92)
s.melo(xy, P['A3'], TA, 70, leg=0.7)
s.melo(pos, P['A3'], 'd3h f3h | a3h f3h | g#3h b3h | c#4h a3h | f3h a3h | g3h bb3h | g#3h a3h | d3q! a2q, d3q! rq', 82, leg=0.85)
s.melo(gei, P['S1'], S1, 102, leg=0.95)
s.melo(gei2, P['S1'], S1, 64, leg=0.95)
s.melo(klr, P['S1'], 'f4w | f4h d4h | e4w | e4h g4h | f4w | g4h d4h | g#4h g4h | f4h rh', 54, leg=1.0)
s.melo(xy, P['S2'], S2, 106, leg=0.8)
s.melo(xy2, P['S2'], S2, 82, tr=-12, leg=1.0)
s.melo(trp, P['S2'], 'f4q! rh. | d4q! rh. | rw | rq rq rq a4e, a4e,! | f4q! rh. | rw | rw | rq rq d5q! rq', 86, leg=0.6)
s.melo(klr, P['S2'] + 7, 'rh rq a4et b4et c#5et', 84)
# ---- Schlagzeug und Kueche ----
kd = s.spur('kick', 128, 40, FR)
bes = s.spur('besen', 128, 40, FR)
wisch = s.spur('besenwisch', 128, 40, FR)
hh = s.spur('hat', 128, 32, FR)
lof = s.spur('holzloeffel', 128, 0, FR)
wb = s.spur('holzblock', 128, 0, MS)
topf = s.spur('topf', 128, 0, FR)
rei = s.spur('reibe', 128, 0, FR)
ding = s.spur('ofenglocke', 128, 0, MS)
snap = s.spur('schnipsen', 128, 0, MS)
bk = s.spur('becken', 128, 40, FR)
kas = s.spur('kastagnette', 8, 115)
s.trom(hh, 0, 50, '....x.......x...', 44, 64)
s.trom(wisch, P['A1'], 48, 'x.......x.......', 40, 48, d=40)
for k, v in (('A1', -8), ('A2', 0), ('B', -4), ('A3', 8), ('S1', 0), ('S2', 0)):
    s.trom(kd, P[k], 8, 'x...x...x...x...', 36, 62 + v)
    s.trom(bes, P[k], 8, '....x..o....x.o.', 38, 78 + v)
    s.trom(bes, P[k], 8, 'x...x.x.x...x.x.', 51, 46 + v)
s.trom(lof, P['A2'], 8, 'x.x.x.xxx.x.x.xx', 76, 44)
s.trom(snap, P['B'], 8, '....x.......x...', 39, 58)
s.trom(lof, P['A3'], 8, 'x.x.x.xxx.x.x.xx', 76, 50)
s.trom(wb, P['S2'], 8, 'x...x.x...x.x...', 76, 70)
s.trom(wb, P['S2'], 8, '..x.....x.....x.', 77, 66)
s.trom(topf, P['S2'], 8, '......x.......x.', 56, 52)
s.trom(topf, P['S2'], 8, 'x.........x.....', 65, 58)
s.trom(rei, P['S2'], 8, '........x.......', 74, 50, d=20)
s.trom(rei, P['S1'], 8, 'x.......x.x.x.x.', 73, 40)
for b in (P['A2'] - 1, P['A3'] - 1, P['S2'] - 1, P['S2'] + 7):
    s.trom(wb, b, 1, '........x.x.x...', 76, 84)
for b in (P['B'], P['S1'], P['A1']):
    s.rein(ding, s.t(b), 60, 81, 84, jit=0)
for b in (P['B'], P['A3'], P['S1']):
    s.trom(bk, b, 1, 'x...............', 49, 66, d=60)
SP = {
    'klarinette': ('me', -1, -0.12, 0.2, 0.03, [HP(150), Pk(1700, 1.5, 1)]),
    'klarinette2': ('me', -9, 0.3, 0.2, 0, [HP(150)]),
    'geige': ('me', -2.5, 0.28, 0.24, 0.04, [HP(200), Pk(3000, -1.5, 1)]),
    'geige2': ('me', -9, -0.35, 0.24, 0, [HP(200), Pk(3000, -1.5, 1)]),
    'stopftrompete': ('me', -2, 0.08, 0.22, 0.06, [HP(250), Pk(1800, 1.5, 1)]),
    'stopftrompete2': ('me', -10, -0.3, 0.22, 0, [HP(250)]),
    'xylophon': ('me', -3, 0.2, 0.24, 0.05, [HP(350)]),
    'marimba': ('me', -6, -0.3, 0.22, 0, [HP(150)]),
    'akkordeon': ('zu', -4, 0.45, 0.15, 0, [HP(250)]),
    'fagott': ('zu', -2, 0.2, 0.15, 0, [HP(70)]),
    'posaune': ('zu', 0, -0.3, 0.2, 0, [HP(80)]),
    'gitarre': ('ha', 0, 0.38, 0.10, 0, [HP(140), Pk(400, -2, 1), Pk(2800, 2, 1)]),
    'gitarre2': ('ha', -2, -0.42, 0.10, 0, [HP(140), Pk(2500, 2, 1)]),
    'gitarre3': ('ha', -6, 0.1, 0.08, 0, [HP(160)]),
    'kontrabass': ('bs', 0, 0, 0.06, 0, [HP(38), Pk(110, 1.5, 0.9), Pk(900, 3, 1)]),
    'kick': ('rh', -4, 0, 0.05, 0, [LS(75, 2), Pk(320, -3, 1)]),
    'besen': ('rh', -2, 0.08, 0.12, 0, [HP(150), HS(8000, 1)]),
    'besenwisch': ('rh', -9, -0.2, 0.1, 0, [HP(400)]),
    'hat': ('rh', -9, 0.3, 0.06, 0, [HP(500)]),
    'holzloeffel': ('rh', -13, -0.4, 0.14, 0, [HP(500)]),
    'holzblock': ('rh', -8, 0.35, 0.2, 0.04, [HP(350)]),
    'topf': ('rh', -10, -0.45, 0.2, 0.05, [HP(400)]),
    'reibe': ('rh', -14, 0.5, 0.12, 0, [HP(700)]),
    'ofenglocke': ('rh', -7, 0.25, 0.4, 0.08, [HP(1500)]),
    'schnipsen': ('rh', -9, 0.1, 0.24, 0, [HP(500)]),
    'becken': ('rh', -12, -0.15, 0.24, 0, [HP(400)]),
}
PEG = {'rh': -23.5, 'bs': -21, 'ha': -21.5, 'me': -17.5, 'zu': -25, 'raum': -28.5, 'echo': -34}
MIX = dict(raumgr=0.35)
TITEL = 'Backstube'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=())
    B_ = mischung(s, SP, PEG, **MIX)
    bericht(B_)
    ende(s, sum(B_.values()), 'Backstube')
