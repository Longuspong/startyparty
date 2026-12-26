"""Winterbucht: flotte Schlittenpartie mit Celesta, Zupfgeigen, Schellen und Holzblock-Hufen. F-Dur, 132, leichter Swing, 2 Takte Vorlauf + 40 Takte."""

from fertig import *
from insel import stimme

s = Song('winter', 132, vor=2, n=40, swing=(24, 14.5), ton='F major')
f = folge
P = dict(A1=2, A2=10, B=18, C=26, A3=34)
A = 'F | Dm | Gm7 | C7 | F | D7/F# | Gm7 C7 | F C7'
A2 = 'F | Dm | Gm7 | C7 | F/A | D7/F# | Gm7 C7 | F'
B = 'Bb | F/A | Gm7 | F | Bb | Bdim7 | F/C Dm | G7 C7'
C = 'Dm | A7/C# | Dm/C | G/B | Bb | F/A | Gm7 | C7'
TA = 'c5q. a4e d5q c5q | f5e e5e d5e c5e a4q c5q | bb4q. g4e c5q bb4q | e5e d5e c5e bb4e g4q c5q | c5q. a4e d5q c5q | f#4e a4e c5e d5e f#5q a5q | g5e f5e d5e bb4e e5e d5e c5e bb4e | a4q. c5e f5q rq'
TB = 'f5h. d5q | c5q. d5e a4h | bb4q. c5e d5q f5q | a5h g5q f5q | f5h. d5q | ab5q. g5e f5q d5q | c5q f5q a5q. f5e | b4q d5q c5q e5q'
TC = 'a4q. f4e bb4q a4q~ | a4h e4h | a4q. f4e bb4q a4q~ | b4h d5h | d5q. bb4e f5q d5q~ | c5h a4h | bb4q. g4e d5q bb4q | c5h. rq'
ARP = 'd5s f5s a5s d6s a5s f5s d5s a4s d5s f5s a5s d6s a5q | c#5s e5s a5s c#6s a5s e5s c#5s a4s c#5s e5s a5s c#6s a5q | c5s d5s f5s a5s f5s d5s c5s a4s c5s d5s f5s a5s f5q | b4s d5s g5s b5s g5s d5s b4s g4s b4s d5s g5s b5s g5q | d5s f5s bb5s d6s bb5s f5s d5s bb4s d5s f5s bb5s d6s bb5q | c5s f5s a5s c6s a5s f5s c5s a4s c5s f5s a5s c6s a5q | bb4s d5s g5s bb5s g5s d5s bb4s g4s bb4s d5s g5s bb5s g5q | c5e e5e g5e bb5e c6e bb5e g5e e5e'
cel = s.spur('celesta', 0, 8)
cel2 = s.spur('celesta2', 0, 8, FR)
glk = s.spur('glocken', 0, 9)
xy = s.spur('xylophon', 0, 13)
flo = s.spur('floete', 0, 73)
pic = s.spur('piccolo', 0, 72)
klr = s.spur('klarinette', 0, 71)
obo = s.spur('oboe', 0, 68)
fag = s.spur('fagott', 0, 70)
hrn = s.spur('horn', 0, 60)
trp = s.spur('trompete', 0, 59)
piz = s.spur('pizz', 0, 45)
piz2 = s.spur('pizz2', 25, 45)
pzb = s.spur('pizzbass', 50, 45)
kb = s.spur('kontrabass', 0, 32)
vl = s.spur('violinen', 0, 49)
vl2 = s.spur('violinen2', 25, 49)
vls = s.spur('violinkurz', 0, 48)
vc = s.spur('celli', 40, 49)
hf = s.spur('harfe', 0, 46)
# ---- Vorlauf ----
s.melo(hf, 0, 'c4s e4s g4s bb4s c5s e5s g5s bb5s c6q rq | c4s e4s g4s bb4s c5s e5s g5s bb5s c6e rs rs g5e e5e'.replace('rs rs g5e e5e', 'c6e rq'), 80, leg=2.4)
s.melo(cel, 1, 'rh. g4e bb4e', 84)
s.melo(pzb, 0, 'c3q rq g2q rq | c3q g2q c3q e3q', 84)


def beg(b, F, v=0, horn=0):
    s.akk(piz, b, f(F), '..x...x.', 82 + v, mitte=65, d=10, raster=12)
    s.bass(pzb, b, f(F), '1...5...', 98 + v, tief=36, raster=12, leg=0.7)
    s.bass(kb, b, f(F), '1...5...', 86 + v, tief=36, raster=12, leg=0.7)
    if horn:
        s.akk(hrn, b, f(F), '..x...x.', 62 + v, mitte=60, d=8, raster=12)


# ---- A ----
s.melo(cel, P['A1'], TA, 100, tr=12, leg=1.2)
s.melo(flo, P['A1'], TA, 66, tr=12, leg=0.8)
beg(P['A1'], A)
s.melo(flo, P['A2'], TA, 94, tr=12, leg=0.85)
s.melo(cel, P['A2'], TA, 86, tr=12, leg=1.2)
s.melo(xy, P['A2'], TA, 76, tr=12, leg=0.8)
s.melo(klr, P['A2'], stimme(TA, f(A2), 12, 5), 84, leg=0.85)
beg(P['A2'], A2, 4, 1)
s.melo(vl, P['A2'], 'a4h f4h | f4h a4h | d5h bb4h | bb4h e4h | c5h a4h | a4h c5h | bb4h bb4h | a4h rh', 62)
s.melo(fag, P['A2'], 'rw | rh rq a3q | rw | rh rq c4q | rw | rh rq d4q | rw | f3q! c3q, f3q! rq', 80, leg=0.7)
# ---- B: Eislauf, weite Streicher ----
s.melo(vl, P['B'], TB, 98, leg=1.0)
s.melo(vl2, P['B'], TB, 80, tr=12, leg=1.0)
s.melo(vc, P['B'], TB, 76, tr=-12, leg=1.0)
s.melo(hrn, P['B'], 'd4w | c4w | d4h f4h | c4w | d4w | d4w | c4h d4h | d4h e4h', 70)
s.akk(hf, P['B'], f(B), 'x.x.x.x.', 66, mitte=60, d=20, raster=12)
beg(P['B'], B, -4)
s.melo(cel, P['B'], 'rw | rh c5e f5e a5e c6e | rw | rh c5e f5e a5e c6e | rw | rh d5e f5e ab5e b5e | rw | rw', 78, tr=12, leg=1.3)
s.melo(flo, P['B'], 'rw | rh c5e f5e a5e c6e | rw | rh c5e f5e a5e c6e | rw | rh d5e f5e ab5e b5e | rw | rh g5s a5s bb5s c6s d6s e6s f6s g6s', 74, leg=0.9)
# ---- C: Eiszapfen, Horn ruft ----
s.melo(cel, P['C'], ARP, 86, tr=0, leg=1.5)
s.melo(cel2, P['C'], ARP, 60, tr=12, leg=1.5)
s.melo(hrn, P['C'], TC, 100, leg=0.97)
s.melo(klr, P['C'], TC, 76, leg=0.97)
s.melo(trp, P['C'], TC, 74, tr=12, leg=0.95)
s.akk(piz2, P['C'], f(C), 'x.x.x.x.', 74, mitte=62, d=9, raster=12)
s.bass(pzb, P['C'], f(C), '1.1.1.1.', 92, tief=36, raster=12, leg=0.6)
s.bass(kb, P['C'], f(C), '1.......', 90, tief=36, raster=12)
s.akk(vc, P['C'], f(C), 'x.......', 58, mitte=53, raster=12)
# ---- A3 ----
s.melo(vls, P['A3'], TA, 98, tr=12, leg=0.9)
s.melo(flo, P['A3'], TA, 94, tr=12, leg=0.85)
s.melo(cel, P['A3'], TA, 92, tr=12, leg=1.2)
s.melo(xy, P['A3'], TA, 84, tr=12, leg=0.8)
s.melo(klr, P['A3'], stimme(TA, f(A), 12, 5), 90, leg=0.85)
s.melo(trp, P['A3'], TA, 82, leg=0.8)
beg(P['A3'], A, 8, 1)
s.melo(vc, P['A3'], 'f3h a3h | a3h f3h | g3h bb3h | bb3h g3h | f3h a3h | a3h c4h | bb3h bb3h | a3h rh', 70)
s.melo(
    pic,
    P['A3'],
    'rw | rh rq f6s e6s d6s c6s | rw | rh rq g6s e6s c6s bb5s | rw | rh rq d6s f#6s a6q'.replace('d6s f#6s a6q', 'd6s c6s a5s f#5s') + ' | rw | rh c6q! rq',
    74,
    leg=0.85,
)
s.melo(hrn, P['A3'], 'rw | rw | rw | rw | rw | rw | rw | rh f4q! rq', 88)
s.melo(glk, P['A3'], 'c6h rh | f6h rh | bb5h rh | e6h rh | c6h rh | f#6h rh | g6h e6h | f6h rh', 56, leg=1.2)
# ---- Schlagwerk ----
sch = s.spur('schellen', 128, 0, FR)
sch2 = s.spur('schellen2', 128, 0, MS)
huf = s.spur('hufe', 1, 115, MS)
huf2 = s.spur('hufe2', 128, 0, FR)
bes = s.spur('besen', 128, 40, FR)
gt = s.spur('gross', 128, 48, FR)
tri = s.spur('triangel', 128, 48, FR)
bk = s.spur('becken', 128, 48, FR)
pei = s.spur('peitsche', 128, 0, FR)
kt = s.spur('klein', 128, 48, FR)
wb = s.spur('windspiel', 128, 0, FR)
kd = s.spur('kick', 128, 0, FR)
g = lambda L, b, n, m, no, v, d=6: s.trom(L, b, n, m, no, v, 12, 0.5, d)
g(sch, 0, 40 + 2, 'XoxoXoxo', 83, 78, 10)
g(sch2, P['A2'], 8, 'XoxoXoxo', 83, 70, 10)
g(sch2, P['A3'], 8, 'XoxoXoxo', 83, 74, 10)
for k in ('A1', 'A2', 'A3'):
    b = P[k]
    [s.melo(huf, b + i, 'c5e, g4e, c5e, c5e, g4e, c5e, g4q,' if i % 2 == 0 else 'c5e, g4e, c5e, g4e, c5q, g4q,', 84) for i in range(8)]
    g(kd, b, 8, 'x...x...', 36, 78 if k == 'A1' else 90)
    g(bes, b, 8, '..x...x.' if k == 'A1' else '-.X.-.Xo', 38, 58 if k == 'A1' else 78)
g(huf2, 0, 2, 'x.oxx.o.', 77, 70)
g(kd, P['B'], 8, 'x...x...', 36, 72)
g(bes, P['B'], 8, '..x...x.', 38, 60)
g(tri, P['B'], 8, 'x...o...', 81, 52, 24)
g(kd, P['C'], 8, 'x.x.x.x.', 36, 62)
g(huf2, P['C'], 8, 'x.oxx.ox', 76, 66)
g(bes, P['C'] + 4, 4, '..x...xx', 38, 60)
for b in (P['A2'], P['B'], P['A3']):
    s.trom(bk, b, 1, 'x...............', 49, 74, d=70)
for b, t in ((P['A2'] + 7, 48), (P['A3'] + 7, 48)):
    s.rein(pei, s.t(b) + t, 10, 28, 96)
s.trom(kt, P['A3'] - 1, 1, 'o-o-oooooxoxxxxX', 38, 72)
s.trom(wb, P['B'], 1, 'x...............', 84, 60, d=60)
s.trom(wb, P['C'], 1, 'x...............', 84, 64, d=60)
SP = {
    'celesta': ('me', -1, -0.12, 0.34, 0.08, [HP(300), HS(6000, 1)]),
    'celesta2': ('me', -10, 0.4, 0.36, 0.1, [HP(400)]),
    'glocken': ('me', -11, 0.35, 0.36, 0.06, [HP(500), HS(8000, -2)]),
    'xylophon': ('me', -7, 0.25, 0.26, 0.04, [HP(350)]),
    'floete': ('me', -4, 0.22, 0.34, 0.05, [HP(300)]),
    'piccolo': ('me', -12, 0.4, 0.34, 0, [HP(500)]),
    'klarinette': ('me', -6, -0.35, 0.28, 0, [HP(150)]),
    'trompete': ('me', -7, 0.1, 0.28, 0.05, [HP(250)]),
    'violinen': ('me', -3, -0.3, 0.36, 0, [HP(200), HS(6500, 1.5)]),
    'violinen2': ('me', -8, 0.35, 0.36, 0, [HP(300), HS(6500, 1)]),
    'violinkurz': ('me', -4, -0.1, 0.34, 0, [HP(200), HS(6000, 1.5)]),
    'celli': ('zu', 0, 0.3, 0.3, 0, [HP(80), Pk(300, -2, 1)]),
    'horn': ('me', -3.5, -0.25, 0.34, 0, [HP(120)]),
    'fagott': ('zu', -3, 0.2, 0.22, 0, [HP(80)]),
    'pizz': ('ha', 0, 0.25, 0.3, 0, [HP(180), HS(5000, 1.5)]),
    'pizz2': ('ha', -1, -0.25, 0.3, 0, [HP(180)]),
    'harfe': ('ha', -2, -0.4, 0.3, 0, [HP(120)]),
    'pizzbass': ('bs', 0, 0.05, 0.12, 0, [HP(38), Pk(900, 2.5, 1)]),
    'kontrabass': ('bs', -2, 0, 0.05, 0, [HP(38), Pk(110, 1.5, 0.9), Pk(900, 2, 1)]),
    'schellen': ('rh', -9, 0.3, 0.16, 0, [HP(1800), HS(9000, -1.5)]),
    'schellen2': ('rh', -13, -0.4, 0.16, 0, [HP(1800)]),
    'hufe': ('rh', -5, -0.2, 0.24, 0.04, [HP(300)]),
    'hufe2': ('rh', -9, 0.3, 0.22, 0.04, [HP(300)]),
    'besen': ('rh', -5, 0.1, 0.14, 0, [HP(180)]),
    'gross': ('rh', 0, 0, 0.2, 0, [HP(35), LP(3000)]),
    'kick': ('rh', -1, 0, 0.06, 0, [LS(75, 2), Pk(320, -3, 1)]),
    'triangel': ('rh', -14, 0.4, 0.26, 0, [HP(1500)]),
    'becken': ('rh', -10, -0.15, 0.3, 0, [HP(300)]),
    'peitsche': ('rh', -8, 0, 0.3, 0.1, [HP(500)]),
    'klein': ('rh', -7, 0.1, 0.24, 0, [HP(150)]),
    'windspiel': ('rh', -14, 0.2, 0.35, 0, [HP(1500)]),
}
PEG = {'rh': -22.5, 'bs': -22, 'ha': -22.5, 'me': -17.5, 'zu': -25, 'raum': -25.5}
MIX = dict(raumgr=0.6)
TITEL = 'Winterbucht'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=())
    B_ = mischung(s, SP, PEG, **MIX)
    bericht(B_)
    ende(s, sum(B_.values()), 'Winterbucht')
