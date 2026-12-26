"""Small Lake Island: gemuetlicher Spaziergang mit Ukulele und Pfeifen, in der Mitte ein kleiner Reggae. D-Dur, 112, leichter Swing, 2 Takte Vorlauf + 48 Takte."""

from fertig import *

s = Song('insel', 112, vor=2, n=48, swing=(24, 14.8), ton='D major')
W = 7  # Melodien in G notiert, klingen in D
A = 'D | Bm7 | G | A7 | D/F# | B7 | Em7 A7 | D A7'
A_ = 'D | Bm7 | G | A7 | D/F# | B7 | Em7 A7 | D D7'
B = 'G | A/G | F#m7 | Bm7 | Em7 | A7 | Am7 | D7'
R = 'G | D/F# | Em7 | D | G | D/F# | E7 | A7'
D = 'D | G | D | A7 | D | G | Em7 A7 | D A7'
TA = 'd5q. b4e e5q d5q~ | re g4e b4e d5e e5q d5q | e5q. c5e a5q g5q~ | re f#5e a5e g5e f#5e e5e d5q | d5q. b4e e5q d5q~ | re e5e g#5e b5e a5q g#5q | c6q. b5e a5e g5e f#5e a5e | g5h~ rh'
TB = 'e5h g5q. e5e | f#5q. e5e d5h~ | d5h f#5q. d5e | e5q. d5e b4h~ | c5q e5q g5q. e5e | f#5q a5q c6q. a5e | a5q. g5e f5q d5q | b4q d5q f5q re d5e'
TR = 're e5e g5e a5e g5q e5q | re d5e g5e a5e b5q g5q | re c5e e5e g5e a5q. g5e | b5q a5e g5e d5h~ | re e5e g5e a5e c6q a5q | re b5e a5e g5e d5q g5q | re c#5e e5e g5e a5q b5q | a5h~ rq d5q'
f = folge
P = dict(A1=2, A2=10, B=18, R=26, A3=34, D=42)
pf = pfeifspur(s, 'pfeifen')
klr = s.spur('klarinette', 0, 71)
flo = s.spur('floete', 0, 73)
mel = s.spur('melodica', 0, 22)
mel2 = s.spur('melodica2', 0, 21)
mar = s.spur('marimba', 0, 12)
kal = s.spur('kalimba', 0, 108)
vib = s.spur('vibra', 0, 11)


def stimme(txt, F, tr, ton, takt=96, ab=2, lang=24, stark=None):  # zweite Stimme unter der Melodie, Akkordton auf langen Toenen
    leiter = {(x + ton) % 12 for x in (0, 2, 4, 5, 7, 9, 11)}
    o = []
    for t, d, Q, z in noten(txt, takt, tr):
        p = Q[0]
        ch = next(x for a, l, x in F if a - 0.1 <= t < a + l - 0.1)
        g, I, _ = akkord(ch)
        pc = {(g + i) % 12 for i in I}
        k = [x for x in range(p - 9, p - ab) if x % 12 in pc]
        st = stark or (36 if takt == 72 else 24)
        o.append((t, d, [max(k) if (k and (d >= lang or (t % st < 0.5 and d >= 12))) else max(x for x in range(p - 5, p - 2) if x % 12 in leiter | pc)], z))
    return o


s.melo(pf, P['A1'], TA, 92, tr=W, leg=1.0, jit=0.6)
s.melo(pf, P['A2'], TA, 96, tr=W, leg=1.0, jit=0.6)
s.melo(klr, P['A2'], stimme(TA, f(A_), W, 2), 84, leg=0.97)
s.melo(klr, P['B'], TB, 98, tr=W - 12 + 0, leg=0.98)
s.melo(flo, P['B'], TB, 82, tr=W, leg=0.98)
s.melo(pf, P['B'], 'rw | rh rq a5e f#5e | rw | rh rq f#5e d5e | rw | rw | rw | rw', 70, tr=12 - 12, jit=0.6)
s.melo(mel, P['R'], TR, 100, tr=W - 12 + 0, leg=0.95)
s.melo(mel2, P['R'], TR, 70, tr=W - 12, leg=0.95)
s.melo(pf, P['R'], 'rw | rw | rw | rh rq f#5q | g5q. e5e rh | rw | rw | rh rq e5q', 74, tr=0, jit=0.6)
s.melo(pf, P['A3'], TA, 100, tr=W, leg=1.0, jit=0.6)
s.melo(klr, P['A3'], stimme(TA, f(A), W, 2), 88, leg=0.97)
s.melo(flo, P['A3'], TA, 74, tr=W, leg=0.96)
s.melo(vib, P['A3'], TA, 62, tr=W, leg=1.3)
RUFD = 'd5q. b4e e5q d5q~ | rw | d5q. b4e e5q d5q~ | rw | d5q. b4e e5q d5q~ | rw | c5e d5e e5e g5e f#5q a5q | g5h~ rh'
ANT = 'rw | re c5e e5e g5e a5q. g5e | rw | re d5e f#5e a5e c6q. a5e | rw | re e5e g5e a5e c6q b5q | rw | rh rq d5q'
s.melo(pf, P['D'], RUFD, 92, tr=W, leg=1.0, jit=0.6)
s.melo(kal, P['D'], ANT, 100, tr=W, leg=1.5)
s.melo(klr, P['D'], ANT, 84, tr=W - 12, leg=0.95)
s.melo(mar, P['D'], ANT, 78, tr=W, leg=1.4)
s.melo(vib, P['A2'], 'rw | rw | rh rq d5e g5e | rw | rw | rw | rw | rq a5e f#5e d5e a4e f#4e d4e', 60, tr=0, leg=1.8)
# ---- Begleitung ----
uk = s.spur('uke', 8, 24)
uk2 = s.spur('ukezupf', 8, 24, FR)
git = s.spur('git', 0, 24)
piz = s.spur('pizz', 0, 45)
org = s.spur('orgel', 0, 16)
gsk = s.spur('gitskank', 0, 27, FR)
st = s.spur('streicher', 0, 49)
akz = s.spur('akkordeon', 0, 21)
STR = 'x.xv.vxv'
s.akk(uk, 0, f('D | A7'), STR, 86, mitte=67, n=4, strum=1.1, d=22, raster=12)
for k, F in (('A1', A), ('A2', A_), ('A3', A), ('D', D)):
    s.akk(uk, P[k], f(F), STR, 84 if k != 'D' else 78, mitte=67, n=4, strum=1.1, d=22, raster=12)
s.akk(uk, P['B'], f(B), 'x.xvxvxv', 80, mitte=67, n=4, strum=1.1, d=20, raster=12)
for k, F in (('A2', A_), ('A3', A)):
    s.akk(piz, P[k], f(F), '..x...x.', 74, mitte=66, d=12, raster=12)
    s.akk(git, P[k], f(F), 'x..xx.x.', 62, mitte=60, d=26, raster=12, strum=0.6)
s.akk(git, P['B'], f(B), 'x.x.x.x.', 64, mitte=60, d=22, raster=12, strum=0.6)
s.akk(st, P['B'], f(B), 'x.......', 62, mitte=66, raster=12)
s.akk(st, P['A3'], f(A), 'x.......', 58, mitte=69, raster=12)
s.akk(gsk, P['R'], f(R), '..x...x.', 92, mitte=64, d=7, raster=12)
s.akk(org, P['R'], f(R), '.xxx.xxx', 60, mitte=62, d=9, raster=12)
s.akk(uk2, P['R'], f(R), '..x...x.', 80, mitte=69, d=8, raster=12, strum=0.5)
s.akk(akz, P['A3'], f(A), '..x...x.', 60, mitte=62, d=9, raster=12)
s.akk(mar, P['A1'] + 4, f('D/F# | B7 | Em7 A7 | D A7'), '..x...x.', 62, mitte=62, d=10, raster=12)
# ---- Bass ----
ba = s.spur('bass', 0, 32)
bz = s.spur('bass2', 0, 33)
s.melo(ba, 0, 'd3q rq a2q rq | a2q rq a2q c#3q', 92)
for k, F, m in (('A1', A, '1...5...'), ('A2', A_, '1..15.3.'), ('B', B, '1..15..<'), ('A3', A, '1..15.3.'), ('D', D, '1...5...')):
    s.bass(ba, P[k], f(F), m, 100, tief=33, raster=12)
    s.bass(bz, P[k], f(F), m, 64, tief=33, raster=12)
s.melo(
    bz,
    P['R'],
    'rq g2e g2e b2q d3e b2e | rq f#2e f#2e a2q d3e a2e | rq e2e e2e g2q b2e g2e | rq d3e d3e a2q f#2e a2e | rq g2e g2e b2q d3e b2e | rq f#2e f#2e a2q d3e f#3e | rq e2e e2e g#2q b2e g#2e | rq a2e a2e c#3q e3e a2e',
    104,
    leg=0.92,
)
s.melo(
    ba,
    P['R'],
    'rq g2e g2e b2q d3e b2e | rq f#2e f#2e a2q d3e a2e | rq e2e e2e g2q b2e g2e | rq d3e d3e a2q f#2e a2e | rq g2e g2e b2q d3e b2e | rq f#2e f#2e a2q d3e f#3e | rq e2e e2e g#2q b2e g#2e | rq a2e a2e c#3q e3e a2e',
    70,
    leg=0.92,
)
# ---- Schlagzeug ----
kd = s.spur('kick', 128, 0, MS)
bs = s.spur('besen', 128, 40, FR)
rim = s.spur('rim', 128, 0, MS)
hh = s.spur('hat', 128, 0, FR)
sh = s.spur('shaker', 128, 0, MS)
con = s.spur('conga', 128, 0, FR)
cl = s.spur('klatsch', 128, 0, FR)
hol = s.spur('holz', 128, 0, FR)
tim = s.spur('timb', 128, 0, MS)
bk = s.spur('becken', 128, 40, FR)
tri = s.spur('triangel', 128, 0, FR)


def g(L, b, n, m, no, v, d=6):
    s.trom(L, b, n, m, no, v, 12, 0.5, d)


g(sh, 0, 2, 'x-X-x-X-', 82, 78)
g(sh, P['A1'], 8, 'x-X-x-X-', 82, 76)
g(kd, P['A1'], 8, 'x...x...', 36, 72)
g(hol, P['A1'], 8, '....x..o', 77, 56)
g(rim, P['A1'] + 4, 4, '..x...x.', 37, 60)
for k, n in (('A2', 8), ('B', 8), ('A3', 8)):
    g(kd, P[k], n, 'x..xx...', 36, 84)
    g(bs, P[k], n, '..x...x.', 38, 82)
    g(bs, P[k], n, 'x.xox.xo', 42, 60)
    g(sh, P[k], n, 'xoXoxoXo', 82, 74)
    g(con, P[k], n, 'o..o....', 63, 70)
    g(con, P[k], n, '......x.', 62, 70)
    g(con, P[k], n, '.......x', 64, 74)
g(cl, P['A3'], 8, '..x...x.', 39, 80)
g(tri, P['A2'], 8, 'x...o...', 81, 44, 20)
g(tri, P['A3'], 8, 'x...o...', 81, 48, 20)
g(kd, P['R'], 8, '....X...', 36, 104)
g(rim, P['R'], 8, '....X...', 37, 104)
g(hh, P['R'], 8, 'xoxoxoxo', 42, 62)
g(hh, P['R'], 8, '.......x', 46, 54)
g(sh, P['R'], 8, 'x-X-x-X-', 82, 66)
g(con, P['R'], 8, '...o..xo', 63, 66)
g(kd, P['D'], 8, 'x...x...', 36, 74)
g(sh, P['D'], 8, 'x-X-x-X-', 82, 76)
g(hol, P['D'], 8, '....x..o', 77, 60)
g(cl, P['D'], 8, '......x.', 39, 66)
s.trom(tim, P['R'] - 1, 1, '........x.xxx.X.', 65, 84)
s.trom(tim, P['R'] + 7, 1, '..........x.xxX.', 65, 84)
s.trom(tim, P['A3'] - 1, 1, '............x...', 66, 86)
s.trom(bs, P['A2'] - 1, 1, '........x.x.x.xx', 38, 76)
s.trom(bs, P['B'] - 1, 1, '..........x.x.xx', 38, 76)
s.trom(bs, P['D'] + 7, 1, '............x.x.', 38, 64)
for b in (P['A2'], P['B'], P['A3']):
    s.trom(bk, b, 1, 'x...............', 49, 70, d=80)
s.trom(bk, P['R'], 1, 'x...............', 51, 60, d=60)
SP = {
    'pfeifen': ('me', 0, -0.05, 0.30, 0.14, [HP(400), HS(5000, 1)]),
    'klarinette': ('me', -3.5, -0.32, 0.25, 0.05, [HP(150), Pk(1600, 1.5, 1)]),
    'floete': ('me', -6, 0.35, 0.3, 0.08, [HP(280)]),
    'melodica': ('me', -2, 0.12, 0.22, 0.22, [HP(250), Pk(1500, 2, 1), LP(6500)]),
    'melodica2': ('me', -7, 0.2, 0.22, 0.15, [HP(250), LP(5500)]),
    'vibra': ('me', -9, 0.45, 0.3, 0.1, [HP(250)]),
    'kalimba': ('me', -2.5, 0.35, 0.3, 0.12, [HP(200)]),
    'marimba': ('me', -5, -0.45, 0.25, 0.08, [HP(180)]),
    'uke': ('ha', 1.5, 0.35, 0.14, 0, [HP(200), Pk(500, -1.5, 1), HS(5000, 2)]),
    'ukezupf': ('ha', -4, -0.4, 0.12, 0, [HP(260)]),
    'git': ('ha', -3, -0.42, 0.12, 0, [HP(130), HS(5000, 1.5)]),
    'pizz': ('ha', -4, 0.1, 0.28, 0, [HP(200)]),
    'orgel': ('ha', -8, -0.25, 0.12, 0, [HP(200), LP(4500)]),
    'gitskank': ('ha', -2, 0.45, 0.12, 0.05, [HP(280), Pk(2600, 2.5, 1)]),
    'streicher': ('ha', -6, 0, 0.35, 0, [HP(280), HS(6000, 2)]),
    'akkordeon': ('ha', -8, -0.55, 0.15, 0, [HP(260)]),
    'bass': ('bs', 0, 0, 0.05, 0, [HP(36), Pk(110, 1, 0.9), Pk(900, 2.5, 1)]),
    'bass2': ('bs', -3, 0, 0, 0, [HP(36), LP(1800)]),
    'kick': ('rh', 0, 0, 0.03, 0, [LS(75, 2), Pk(320, -3, 1)]),
    'besen': ('rh', -4, 0.12, 0.14, 0, [HP(150), HS(8000, 1.5)]),
    'rim': ('rh', -6, 0.05, 0.18, 0.08, [HP(250)]),
    'hat': ('rh', -13, 0.3, 0.05, 0, [HP(500)]),
    'shaker': ('rh', -13, -0.4, 0.06, 0, [HP(1500)]),
    'conga': ('rh', -6, -0.3, 0.16, 0, [HP(110)]),
    'klatsch': ('rh', -9, 0.1, 0.2, 0, [HP(500)]),
    'holz': ('rh', -10, 0.4, 0.22, 0.05, [HP(400)]),
    'timb': ('rh', -6, -0.3, 0.2, 0.08, [HP(200)]),
    'becken': ('rh', -12, -0.15, 0.2, 0, [HP(400)]),
    'triangel': ('rh', -16, 0.4, 0.25, 0, [HP(1500)]),
}
PEG = {'rh': -23, 'bs': -21, 'ha': -22.5, 'me': -17.5, 'raum': -28, 'echo': -31}
MIX = dict(raumgr=0.42)
TITEL = 'Small Lake Island'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=())
    B_ = mischung(s, SP, PEG, **MIX)
    bericht(B_)
    ende(s, sum(B_.values()), 'Small Lake Island')
