"""Konfetti-Inseln: Calypso/Soca aus der "Inselsonne"-Melodie. F-Dur, 116, 2 Takte Vorlauf + 48 Takte Schleife."""

from fertig import *

s = Song('konfetti', 116, vor=2, n=48, ton='F major')
A = 'F | Bb | C | F | F | Bb | C | F'
B = 'Dm | Bb | F | C | Dm | Bb | Gm | C'
C = 'F | F | Bb | C7 | F | F | Bb C7 | F'
D = 'Gm7 | C9 | Fmaj7 | D7 | Gm7 | C7 | F6 | C7'
TA = 'e4e. d4e. c4e g3q c4q | f4e. e4e. c4e a3q c4q | d4e. b3e. g3e b3e d4e g4q | e4e. c4e. g3e c4q. re | e4e. d4e. c4e g3q c4q | a4e. g4e. f4e c4q a3q | b3e c4e d4e f4e e4e d4e b3e g3e | c4q. re g3e c4e e4e re'
TB = 'c4q e4q a4q. g4e | f4q e4e d4e c4q. re | e4q g4q a4q. g4e | g4e. f4e. d4e b3q. re | c4q e4q a4q. g4e | f4e. a4e. f4e c4q. re | d4e. f4e. a4e f4q d4q | b3e. d4e. g4e f4e d4e b3e g3e'
# Karneval: Ruf "Star-ty Par-ty" (so-mi-la-so) der Blaeser, Antwort der Steeldrums
RUF = 'g4e. e4e. a4e g4q! rq | rw | a4e. f4e. c5e a4q! rq | rw | g4e. e4e. a4e g4q! rq | rw | a4e. f4e. a4e b4e. g4e. b4e | c5q! re c5e,! rh'
ANT = 'rh. rq | re g4e c5e e5e d5e. c5e. a4e | rh. rq | re a4s b4s d5e b4e g4e. f4e. d4e | rh. rq | re g4e c5e e5e d5e. c5e. a4e | rw | rh g3e a3e b3e d4e'
TD = 'f4q. a4e c5q. a4e | b4q. a4e g4q e4q | g4q. e4e b4q. g4e | a4h c#5q a4q | d5q. c5e a4q f4q | b4q. g4e f4q d4q | e4q. g4e c5h | rq g4e a4e b4e c5e d5e b4e'
SO = 'g4s a4s c5s d5s e5e c5e d5e. c5e. a4e | c5e a4e f4e a4e c5q f5q | d5e. b4e. g4e d5s e5s f5s d5s b4e g4e | e5e. c5e. g4e e4s g4s c5s e5s g5q | g5e e5e c5e g4e a4s c5s e5s c5s a4e g4e | a4e c5e f5e a5e g5e. f5e. c5e | b4s d5s g5s d5s b4s d5s f5s d5s e5e d5e b4e g4e | c5q. re g4e c5e e5e re'


def rolle(L, b, txt, v, tr, ab=30):  # Steeldrum: lange Toene als Wirbel
    for t, d, P, z in noten(txt, 96, tr):
        w = v + (12 if '!' in z else 0)
        T = s.t(b) + t
        if d < ab:
            s.rein(L, T, d * 1.6, P[0], w)
            continue
        k = int(d // 4)
        for i in range(k):
            s.rein(L, T + i * d / k, d / k * 1.9, P[0], w - (0 if i == 0 else 20 - 9 * min(1, i / k) - 5 * np.sin(np.pi * i / k)), jit=0.5)


a1, b1, c1, a2, d1, e1 = 2, 10, 18, 26, 34, 42
T5 = 5
# ---- Melodie ----
pan1 = s.spur('pan', 0, 114, MS)
pan2 = s.spur('pan2', 0, 114, FR)
fl = s.spur('floete', 0, 73)
mar = s.spur('marimba', 0, 12)
alt = s.spur('alt', 0, 65)
trp = s.spur('trp', 0, 56)
trp2 = s.spur('trp2', 0, 56, FR)
pos = s.spur('pos', 0, 57)
ten = s.spur('ten', 0, 66)
rolle(pan1, 1, 'rh. g3s a3s b3s d4s', 96, T5 + 12)
rolle(pan1, a1, TA, 98, T5 + 12)
rolle(pan1, b1, TB, 96, T5 + 12)
rolle(pan1, c1, ANT, 100, T5)
rolle(pan1, a2, TA, 104, T5 + 12)
rolle(pan1, e1, SO, 102, T5)


def terz(txt, F, tr, unten=True):  # zweite Stimme: naechster Akkord-/Leiterton darunter
    leiter = {0, 2, 4, 5, 7, 9, 11}
    o = []
    for t, d, P, z in noten(txt, 96, 0):
        p = P[0]
        ch = next(x for a, l, x in F if a <= t < a + l)
        g, I, _ = akkord(ch)
        g = (g - T5) % 12
        pc = {(g + i) % 12 for i in I}
        q = p - 3
        kand = [x for x in range(p - 9, p - 2) if x % 12 in pc]
        stark = t % 48 < 1 or d >= 24
        q = max(kand) if stark and kand else max(x for x in range(p - 5, p - 2) if x % 12 in leiter)
        o.append((t, d, [q + tr], z))
    return o


FA, FB, FC, FD = [folge(x) for x in (A, B, C, D)]
s.melo(pan2, a2, terz(TA, FA, T5 + 12), 82, leg=1.3)
s.melo(pan2, b1, terz(TB, FB, T5 + 12), 76, leg=1.3)
s.melo(fl, a1 + 4, TA.split('|', 4)[4], 72, tr=T5 + 12)
s.melo(fl, b1, 'rw | rh rq e5s f5s g5e | rw | rh rq d5s e5s f5e | rw | rh rq c5s d5s f5e | rw | rh g5s f5s d5s b4s g4s b4s d5s f5s', 80, tr=T5)
s.melo(fl, d1, TD, 96, tr=T5, leg=0.97)
s.melo(alt, d1, terz(TD, FD, T5), 70, leg=0.97)
s.melo(alt, b1, 'c4w | a3h. c4q | e4h c4h | d4w | e4h c4h | c4h a3h | d4h f4h | d4h b3h', 66, tr=T5)
s.melo(ten, b1, 'e3h. a3q | f3h a3h | g3h. g3q | g3h. b3q | a3h. g3q | f3h a3h | f3h a3h | g3h f3h', 66, tr=T5)
s.melo(alt, a2, 'g4h e4h | f4h. a4q | g4h f4h | e4w | g4h c5h | a4h f4h | g4h d4h | e4h. rq', 72, tr=T5)
s.melo(pos, a2, 'e4e. c4e. g3e rh | rw | rh g3e. a3e. b3e | c4q. re rh | rw | f3e. a3e. c4e rh | rh g3e a3e b3e d4e | c4q. re rh', 86, tr=T5 - 0)
for L, h, v in ((trp, 0, 108), (trp2, -3, 92), (ten, -12, 96), (pos, -12, 100)):  # Ruf im Karneval, zweite Stimme eine Terz tiefer im Akkord
    q = noten(RUF, 96, T5) if h in (0, -12) else terz(RUF, FC, T5)
    q = [(t, d, [p + (h if h == -12 else 0) for p in P], z) for t, d, P, z in q]
    s.melo(L, c1, q, v, leg=0.9)
for L, k, v in ((trp, -1, 98), (trp2, 1, 88), (ten, 0, 88)):  # Blaeserstiche: A2 und Solo
    for b, Fx, mu in ((a2, FA, '............x..x'), (e1, FA, '......x..x......')):
        for t, d, q, n in lagen(Fx, 68, 3):
            for i, c in enumerate(mu):
                if c == 'x' and (int(t // 96) % 2 == 1):
                    s.rein(L, s.t(b) + t + i * 6, 8 if mu[i + 1 : i + 2] != '' else 6, q[k], v)
# ---- Begleitung ----
uk = s.spur('uke', 8, 24)
git = s.spur('git', 0, 25)
mo = s.spur('marimbachor', 0, 12, FR)
org = s.spur('orgel', 0, 16)
stre = s.spur('streicher', 0, 49)
ep = s.spur('epiano', 0, 4)
for b, F in ((a1, FA), (b1, FB), (a2, FA), (e1, FA)):
    s.akk(uk, b, F, '..x.o.x...x.o.x.', 84, mitte=69, strum=0.8, d=9)
    s.akk(mo, b, F, '..x...x...x...x.', 70, mitte=62, d=8)
s.akk(git, a2, FA, '..x...x...x.x.x.', 74, mitte=62, strum=0.7, d=7)
s.akk(git, b1, FB, '..x...x...x.x.x.', 70, mitte=62, strum=0.7, d=7)
s.akk(git, e1, FA, '..x...x...x.x.x.', 74, mitte=62, strum=0.7, d=7)
s.akk(uk, c1, FC, '..x...x...x...x.', 84, mitte=69, strum=0.8, d=8)
s.akk(org, c1, FC, '..x...x...x...x.', 74, mitte=64, d=7)
s.akk(ep, d1, FD, 'x..x..x...x..x..', 70, mitte=62, n=4, d=14)
s.akk(uk, d1, FD, 'x...x.x.x...x.xv', 66, mitte=67, strum=1.0, d=20)
s.akk(stre, d1, FD, 'x...............', 62, mitte=65, n=3)
s.akk(stre, b1, FB, 'x...............', 60, mitte=67, n=3)
s.akk(stre, a2 + 4, folge(A.split('|', 4)[4]), 'x...............', 64, mitte=70, n=3)
s.melo(
    mar,
    c1,
    'c4s e4s g4s e4s c4e g3e rh | rw | f4s a4s c5s a4s f4e c4e rh | rw | c4s e4s g4s e4s c4e g3e rh | rw | rw | c4s e4s g4s c5s e5e g5e rh',
    84,
    tr=T5 + 12 - 12,
    leg=1.4,
)
s.melo(mar, a1 + 4, 'rw | rw | rw | rh c4s d4s e4s g4s c5e re', 78, tr=T5 + 12)
# ---- Bass ----
ba = s.spur('bass', 0, 33)
ba2 = s.spur('basszupf', 0, 32)
for b, F in ((a1, FA), (b1, FB), (a2, FA), (e1, FA)):
    for L, v in ((ba, 98), (ba2, 80)):
        s.bass(L, b, F, '1..1..5.8..1..5.', v, tief=34, raster=6)
for L, v in ((ba, 100), (ba2, 82)):
    s.bass(L, c1, FC, '1.....5.8.8.5.3.', v, tief=34, raster=6)
    s.bass(L, d1, FD, '1.....5.1...5.<.', v - 8, tief=34, raster=6)
s.melo(ba, 0, 'rw | rh c2e d2e e2e f2e', 92, tr=T5 + 0)
# ---- Schlagzeug ----
kd = s.spur('kick', 128, 0, FR)
sn = s.spur('snare', 128, 0, FR)
hh = s.spur('hat', 128, 0, FR)
con = s.spur('conga', 128, 0, FR)
sh = s.spur('shaker', 128, 0, MS)
eis = s.spur('eisen', 128, 0, FR)
tim = s.spur('timbales', 128, 0, MS)
bk = s.spur('becken', 128, 0, FR)
pf = s.spur('pfeife', 128, 0, FR)
sur = s.spur('surdo', 128, 0, FR)
cl = s.spur('klatsch', 128, 0, FR)
CON = ((62, 'o..x..o...o.....'), (63, '......x.......x.'), (64, '............x...'))


def groove(b, n, voll):
    s.trom(sh, b, n, 'x-o-X-o-x-o-X-o-', 82, 82)
    for no, m in CON:
        s.trom(con, b, n, m, no, 88)
    s.trom(kd, b, n, 'x...x...x...x...' if voll else 'x.......x.......', 36, 100)
    if voll:
        s.trom(sn, b, n, '...x..x....x..x.', 37 if voll == 1 else 38, 88 if voll == 1 else 76)
        s.trom(hh, b, n, '..x...x...x...x.', 46, 64)
        s.trom(hh, b, n, 'x.o.x.o.x.o.x.o.', 42, 56)
    if voll == 2:
        s.trom(eis, b, n, 'x.xxx.x.xx.xx.x.', 56, 62)


s.trom(sh, 0, 2, 'x-o-X-o-x-o-X-o-', 82, 86)
[s.trom(con, 0, 2, m, no, 92) for no, m in CON]
s.trom(tim, 1, 1, '........x.xxxxXX', 65, 92)
s.trom(kd, 0, 2, 'x...x...x...x...', 36, 96)
groove(a1, 4, 0)
groove(a1 + 4, 4, 1)
groove(b1, 8, 1)
groove(c1, 8, 2)
groove(a2, 8, 2)
groove(d1, 8, 0)
groove(e1, 8, 1)
s.trom(sur, c1, 8, '....X.......X.x.', 87, 96)
s.trom(cl, c1, 8, '....x.......x...', 39, 84)
s.trom(cl, a2, 8, '....x.......x...', 39, 76)
s.trom(eis, a1, 8, 'x...x.x...x.x...', 67, 46)
s.trom(eis, d1, 8, 'x..x..x...x.x...', 75, 56)
s.trom(eis, b1, 8, 'x...x.x...x.x...', 67, 44)
for b in (c1 - 1, a2 - 1, d1 - 1, e1 - 1, e1 + 7):
    s.trom(tim, b, 1, '........x.xxx.XX', 65, 92)
    s.trom(tim, b, 1, '..........-.-x..', 66, 92)
s.trom(tim, b1 - 1, 1, '............x.xX', 65, 86)
s.trom(tim, c1 + 3, 1, '........xxx.x.X.', 66, 84)
for b in (a1, c1, a2, e1):
    s.trom(bk, b, 1, 'X...............', 49, 84, d=90)
s.trom(bk, d1, 1, 'x...............', 55, 70, d=60)
for b in (c1, c1 + 4):
    s.rein(pf, s.t(b), 10, 72, 84)
    s.rein(pf, s.t(b) + 18, 5, 71, 80)
    s.rein(pf, s.t(b) + 30, 5, 71, 78)
    s.rein(pf, s.t(b) + 36, 16, 72, 84)
#        Gruppe dB  Pan  Raum Echo EQ
SP = {
    'pan': ('me', -5, 0.34, 0.30, 0, [HP(220), Pk(420, -2.5, 1), Pk(2600, -2, 1), HS(6500, 1.5)]),
    'pan2': ('me', 1.5, -0.08, 0.30, 0.10, [HP(200), Pk(2600, -1, 1), HS(6500, 1.5)]),
    'floete': ('me', -5, 0.22, 0.35, 0.15, [HP(300), HS(7000, 1)]),
    'marimba': ('me', -3.5, -0.45, 0.28, 0.10, [HP(200)]),
    'alt': ('zu', -3, -0.35, 0.25, 0, [HP(200), Pk(1200, 1.5, 1)]),
    'ten': ('zu', -2, 0.3, 0.22, 0, [HP(120)]),
    'trp': ('zu', 2.5, 0.12, 0.25, 0.08, [HP(200), HS(5000, 1.5)]),
    'trp2': ('zu', -1, -0.2, 0.25, 0, [HP(220), HS(5000, 1)]),
    'pos': ('zu', 1.5, 0.28, 0.22, 0, [HP(100), Pk(900, 1.5, 1)]),
    'uke': ('ha', 0, 0.42, 0.15, 0, [HP(240), HS(5000, 2)]),
    'git': ('ha', -3, -0.5, 0.12, 0, [HP(220), Pk(2800, 2, 1)]),
    'marimbachor': ('ha', -5, -0.3, 0.18, 0, [HP(200)]),
    'orgel': ('ha', -6, -0.2, 0.15, 0, [HP(250), LP(5500)]),
    'streicher': ('ha', -5, 0, 0.35, 0, [HP(280), HS(6000, 2)]),
    'epiano': ('ha', -1, -0.25, 0.2, 0, [HP(150)]),
    'bass': ('bs', 0, 0, 0, 0, [HP(36), Pk(110, 1.5, 0.9), Pk(800, 2, 1)]),
    'basszupf': ('bs', -6, 0, 0.04, 0, [HP(60), Pk(1200, 3, 1)]),
    'kick': ('rh', 0, 0, 0, 0, [LS(75, 2.5), Pk(320, -4, 1), Pk(3200, 2.5, 1)]),
    'snare': ('rh', -7, 0.08, 0.14, 0, [HP(150), HS(7000, 1)]),
    'hat': ('rh', -15, 0.25, 0.05, 0, [HP(500)]),
    'conga': ('rh', -5, -0.3, 0.16, 0, [HP(110)]),
    'shaker': ('rh', -15, 0.45, 0.06, 0, [HP(1500)]),
    'eisen': ('rh', -15, -0.5, 0.12, 0, [HP(500), LP(9000)]),
    'timbales': ('rh', -7, 0.35, 0.2, 0, [HP(200)]),
    'becken': ('rh', -13, -0.2, 0.2, 0, [HP(400)]),
    'pfeife': ('rh', -15, 0.3, 0.2, 0.2, [HP(800), LP(7000)]),
    'surdo': ('rh', -5, 0, 0.08, 0, [HP(45)]),
    'klatsch': ('rh', -10, 0.12, 0.18, 0, [HP(500)]),
}
PEG = {'me': -16.5, 'rh': -22}
MIX = dict()
TITEL = 'Konfetti-Inseln'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=('pfeife',))
    B = mischung(s, SP, PEG, **MIX)
    bericht(B)
    ende(s, sum(B.values()), 'Konfetti-Inseln')
