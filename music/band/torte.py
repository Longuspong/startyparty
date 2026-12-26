"""Riesentorte: der "Tortenwalzer" als Konditorei-Orchester. D-Dur (Trio G-Dur), 3/4, 170, 4 Takte Vorlauf + 96 Takte Schleife."""

from fertig import *

s = Song('torte', 170, vor=4, n=96, takt=72, ton='D major', zeit='3', ueber=4)
T = 2
TA = 'e4q g4q c5q | b4q. a4e g4q | d4q f4q b4q | c5h rq | e4q g4q e4q | f4q. a4e c5q | b4q a4q g4e f4e | e4q. re g3e b3e'
TA2 = 'e4q g4q c5q | b4q. a4e g4q | d4q f4q b4q | c5h c5e d5e | e5q c5q g4q | a4q. c5e f5q | e5q d5q b4q | c5q. re g3e b3e'
TB = 'c4q e4q a4q | a4q. g4e f4q | e4q g4q c5q | b4q. a4e g4q | a4q c5q a4q | f4q a4q c5q | d5q. c5e a4q | d5e b4e d5h'
TC = 'c5q a4q f4q | g4q. e4e c4q | d4q f4q a4q | b4q. a4e g4q | a4q c5q a4q | g4q e4q c4q | f4q e4q d4q | b3q d4q g4q'
TD = 'b4q. c5e d5q | g5h. | f#5q. g5e e5q | c5h. | e5q. f#5e d5q | a4h. | b4q d5q g5q | f5h. | e5q. f5e g5q | eb5h c5q | d5q. e5e b4q | g#4q b4q d5q | c5q. d5e e5q | f#5q e5q c5q | g4h. | a4q c#5q e5q'
TE = 'g4q. e4e a4q! | g4h rq | a4q. f4e c5q! | b4h rq | g4q. e4e a4q! | c5h a4q | f4e a4e d5q b4q | c5q! g4q, c5q,'
AE = 'rh. | rq c5e d5e e5e g5e | rh. | rq g4e a4e b4e d5e | rh. | rq e5e c5e a4e e4e | rh. | rh.'
A = 'D | A | A7 | D | D | G | A7 | D'
A2 = 'D | A/C# | A7 | D | Bm | G | Em7 Em7 A7 | D'
B = 'Bm | G | D | A | Bm | G | Em | A7'
C = 'G | D | Em | A | G | D/F# | Em | A7'
D = 'G | G | D7/F# | D7 | Am7 | D7 | G | G7 | C | Cm6 | G/B | E7 | Am7 | D7 | G | A7'
E = 'D | D | G | A7 | D | Bm | Em Em A7 | D'
f = lambda x: folge(x, 72)
P = {k: 4 + v for k, v in dict(A1=0, A2=8, B1=16, C1=24, A3=32, D1=40, D2=48, E1=56, B2=64, C2=72, A4=80, A5=88).items()}


def rutsche(E, N, s):  # Lotosfloete fuer die Zuckerrutsche: gleitet von p nach p+h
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


S_ = lambda *a: s.spur(*a)
sp = S_('spieluhr', 0, 10, FR)
cel = S_('celesta', 0, 8)
glk = S_('glocken', 0, 9)
klr = S_('klarinette', 0, 71)
flo = S_('floete', 0, 73)
pic = S_('piccolo', 0, 72)
obo = S_('oboe', 0, 68)
fag = S_('fagott', 0, 70)
vl = S_('violinen', 0, 49)
vl2 = S_('violinen2', 25, 49)
vls = S_('violinkurz', 0, 48)
vc = S_('celli', 40, 49)
hrn = S_('horn', 0, 60)
trp = S_('trompete', 0, 56)
tub = S_('tuba', 0, 58)
piz = S_('pizz', 0, 45)
pizb = S_('pizzbass', 50, 45)
hf = S_('harfe', 0, 46)
xy = S_('xylophon', 0, 13)
mandl = S_('akkordeon', 0, 21)
s.S['rutsche'] = dict(sf='', bank=0, prog=0, n=[], synth=(rutsche, 'r2'))
ru = s.S['rutsche']['n']


def um(L, b, F, v, mitte, n=3, d=13, frueh=1.5, wer=(24, 48)):  # "um-ta-ta": Akkorde auf 2 und 3, die 2 einen Hauch zu frueh (Wiener Art)
    V = lagen(F, mitte, n)
    ges = int(max(t + dd for t, dd, *_ in V))
    for bar in range(ges // 72):
        for k in wer:
            t = bar * 72 + k
            q = next(q for t0, dd, q, _ in V if t0 - 0.1 <= t < t0 + dd - 0.1)
            for p in q:
                s.rein(L, s.t(b) + t - (frueh if k == 24 else 0), d, p, v - (0 if k == 24 else 6), jit=0.6)


def eins(L, b, F, v, tief, d=20, mus='15'):
    for bar in range(int(round(max(t + dd for t, dd, _ in F) / 72))):
        a = next(x for t0, dd, x in F if t0 - 0.1 <= bar * 72 < t0 + dd - 0.1)
        g, I, bs = akkord(a)
        lage = lambda pc: tief + (pc - tief) % 12
        p = lage(bs)
        if mus == '15' and bar % 2 and '/' not in a and a == next(x for t0, dd, x in F if t0 - 0.1 <= (bar - 1) * 72 < t0 + dd - 0.1):
            p = lage((g + 7) % 12)
            p -= 12 if p - lage(bs) > 7 else 0
        s.rein(L, s.t(b) + bar * 72, d, p, v, jit=0.6)


def stimme2(txt, F, tr=0, tonart=2):  # zweite Stimme in Terzen/Sexten, auf betonten Zeiten Akkordton
    leiter = {(x + tonart) % 12 for x in (0, 2, 4, 5, 7, 9, 11)}
    o = []
    for t, d, Q, z in noten(txt, 72, tr):
        p = Q[0]
        ch = next(x for a, l, x in F if a - 0.1 <= t < a + l - 0.1)
        g, I, _ = akkord(ch)
        pc = {(g + i) % 12 for i in I}
        k = [x for x in range(p - 9, p - 2) if x % 12 in pc]
        o.append((t, d, [max(k) if (d >= 24 and k) else max(x for x in range(p - 5, p - 2) if x % 12 in leiter | pc)], z))
    return o


# ---- Vorlauf ----
s.melo(hf, 0, 'd3e a3e d4e f#4e a4e d5e | c#3e a3e c#4e e4e a4e c#5e | a2e e3e g3e c#4e e4e g4e | a4e c#5e e5e g5e a5q', 78, leg=2.2)
s.melo(sp, 3, 'rq rq re rs rs | '.split('|')[0].replace('rq rq re rs rs', 'rh g3e:12') if 0 else 'rh a3e c#4e', 88, tr=12)
s.melo(piz, 0, 'd4q rh | c#4q rh | c#4q rh | c#4q rh', 70)
# ---- A1/A2: Spieluhr, dann Klarinette dazu ----
s.melo(sp, P['A1'], TA, 98, tr=T + 12, leg=1.6)
s.melo(cel, P['A1'], TA, 62, tr=T + 12, leg=1.3)
um(piz, P['A1'], f(A), 72, 64)
eins(pizb, P['A1'], f(A), 84, 38)
s.melo(klr, P['A2'], TA2, 92, tr=T, leg=0.98)
s.melo(sp, P['A2'], TA2, 84, tr=T + 12, leg=1.6)
um(piz, P['A2'], f(A2), 76, 64)
eins(pizb, P['A2'], f(A2), 88, 38)
s.melo(fag, P['A2'], 'f#3q rh | e3q rh | g3q rh | f#3q rq a3q | b3q rh | b3q rh | g3q rq a3q | f#3q rh', 62)
s.melo(vl, P['A2'], 'a4h. | c#5h. | b4h. | a4h. | f#4h. | g4h. | b4h c#5q | d5h.', 54)
# ---- B: Zuckerrutsche: Floete + Oboe, Lotosfloete rutscht ----
for k, g in (('B1', 0), ('B2', 1)):
    b = P[k]
    s.melo(flo, b, TB, 96, tr=T + 12, leg=0.97)
    s.melo(obo if not g else klr, b, stimme2(TB, f(B), T), 76, leg=0.97)
    um(piz, b, f(B), 78, 64)
    um(hrn, b, f(B), 50, 57, d=11)
    eins(pizb, b, f(B), 90, 38)
    eins(tub, b, f(B), 62 if not g else 78, 33, d=18)
    s.melo(vl, b, 'f#5h. | d5h. | f#5h. | e5h. | f#5h. | d5h. | e5h. | c#5h.', 56 if not g else 66)
    s.melo(vc, b, 'b3h. | b3h. | a3h. | a3h. | b3h. | d4h. | b3h. | a3h.', 58)
    s.melo(xy, b, 'rh. | rq d6e, b5e, g5q, | rh. | rq e6e, c#6e, a5q, | rh. | rq g5e, b5e, d6q, | rh. | rh.', 74)
    s.rein(ru, s.t(b + 7) + 26, 40, 88, 84 if not g else 92, jit=0, bg=[(0, 0), (40, -14)])
    s.rein(ru, s.t(b + 3) + 50, 20, 81, 60, jit=0, bg=[(0, 0), (20, 7)])
# ---- C: Kerzen: Celesta und Harfe, leise Streicher ----
for k, g in (('C1', 0), ('C2', 1)):
    b = P[k]
    s.melo(cel, b, TC, 96, tr=T + 12, leg=1.5)
    s.melo(flo if g else klr, b, TC, 74, tr=T, leg=0.98)
    eins(pizb, b, f(C), 82, 38)
    s.melo(vc, b, 'b3h. | a3h. | g3h. | a3h. | b3h. | a3h. | g3h. | g3h.', 62)
    s.melo(vl2, b, 'd5h. | d5h. | e5h. | c#5h. | d5h. | f#5h. | e5h. | e5h.', 56)
    for i, (t, d, a) in enumerate(f(C)):  # Harfenbrechungen
        q = lagen([(0, 72, a)], 64, 3)[0][2]
        s.melo(
            hf,
            b + i,
            (
                [(12 * j, 20, [x], '') for j, x in enumerate([q[0] - 12, q[0], q[1], q[2], q[1] + 12, q[2]] if j else [q[0] - 12])]
                if 0
                else [(12 * j, 22, [x], '') for j, x in enumerate((q[0] - 12, q[0], q[1], q[2], q[0] + 12, q[2]))]
            ),
            66,
        )


# ---- A3: alle zusammen ----
def tutti(b, txt, F, v=0, pik=False):
    s.melo(vls, b, txt, 96 + v, tr=T + 12, leg=0.98)
    s.melo(vl, b, txt, 80 + v, tr=T + 12)
    s.melo(vl2, b, stimme2(txt, F, T + 12), 76 + v)
    s.melo(trp, b, txt, 84 + v, tr=T, leg=0.9)
    s.melo(klr, b, txt, 80 + v, tr=T, leg=0.95)
    s.melo(flo, b, txt, 80 + v, tr=T + 12)
    s.melo(sp, b, txt, 70, tr=T + 12, leg=1.4)
    um(hrn, b, F, 80 + v, 57)
    um(piz, b, F, 80, 64)
    um(mandl, b, F, 58, 62, d=11)
    eins(tub, b, F, 96 + v, 33)
    eins(pizb, b, F, 96, 38)
    s.melo(fag, b, [(t, 20, [36 + (akkord(a)[2] - 0) % 12 + 0], '') for t, d, a in F if t % 72 < 1], 70)


tutti(P['A3'], TA2, f(A2))
# ---- Trio: Sahnewalzer ----
b = P['D1']
s.melo(vl, b, TD, 100, leg=1.0)
s.melo(vl2, b, TD, 88, leg=1.0)
s.melo(vc, b, TD, 80, tr=-12, leg=1.0)
s.melo(hrn, b, 'g4h. | d4h. | c4h. | f#4h. | g4h. | f#4h. | d4h. | b3h. | c4h. | c4h. | d4h. | d4h. | e4h. | f#4h. | d4h. | e4h.', 64)
um(hf, b, f(D), 70, 66, d=24, frueh=3)
um(piz, b, f(D), 62, 62, frueh=3)
eins(pizb, b, f(D), 92, 35)
s.melo(
    flo,
    b,
    'rh. | rq d6e b5e g5e d5e | rh. | rq c6e a5e f#5e d5e | rh. | rq c6e a5e f#5e d5e | rh. | rq b5e g5e f5e d5e | rh. | rq g5e eb5e c5e g4e | rh. | rh. | rh. | rh. | rq b5e d6e g6q | rh.',
    70,
)
s.melo(cel, b + 8, 'rq c5e e5e g5e c6e | rh. | rq b4e d5e g5e b5e | rh. | rq a4e c5e e5e a5e | rh. | rh. | rh.', 62)
# ---- E: Kirsche: Ruf aus dem Themensong im Dreivierteltakt ----
b = P['E1']
s.melo(trp, b, TE, 100, tr=T, leg=0.9)
s.melo(klr, b, TE, 86, tr=T, leg=0.9)
s.melo(obo, b, stimme2(TE, f(E), T), 76, leg=0.9)
s.melo(xy, b, AE, 98, tr=T + 12, leg=0.8)
s.melo(pic, b, AE, 74, tr=T + 12, leg=0.8)
um(piz, b, f(E), 80, 64)
um(hrn, b, f(E), 66, 57)
eins(tub, b, f(E), 88, 33)
eins(pizb, b, f(E), 92, 38)
# ---- Schluss der Schleife: zweimal A mit Piccolo-Oberstimme ----
tutti(P['A4'], TA2, f(A2), 4)
tutti(P['A5'], TA2.replace('c5q. re g3e b3e', 'c5q. re rq'), f(A2), 8)
s.melo(sp, P['A5'] + 7, 'rh a3e c#4e', 88, tr=12)
s.melo(cel, P['A5'] + 7, 'rh a3e c#4e', 70, tr=12)
s.melo(pic, P['A5'], 'f#5e a5e d6q a5q | e5e a5e c#6q a5q | g5e a5e c#6e e6e c#6q | d6h rq | f#6q d6q b5q | b5e d6e g6q d6q | e6q g6q e6e c#6e | d6q rh', 84)
s.melo(pic, P['A4'], 'rh. | rh. | rh. | rq a5e b5e c#6e d6e | rh. | rh. | rh. | rq d6e a5e f#5q', 76)
s.melo(vc, P['A4'], 'a3h. | a3h. | g3h. | f#3h. | b3h. | g3h. | g3h a3q | f#3h.', 66)
s.melo(vc, P['A5'], 'a3h. | a3h. | g3h. | f#3h. | b3h. | g3h. | g3h a3q | d3h.', 72)
# ---- Schlagwerk ----
gt = S_('gross', 128, 48, FR)
kt = S_('klein', 128, 48, FR)
bk = S_('becken', 128, 48, FR)
tri = S_('triangel', 128, 48, FR)
bes = S_('besen', 128, 40, FR)
tam = S_('tamburin', 128, 48, FR)
hol = S_('holz', 1, 115, MS)
wb = S_('windspiel', 128, 0, FR)


def tr3(L, b, n, m, no, v, jit=0.6, d=8):
    s.trom(L, b, n, m, no, v, 6, jit, d)


for k, g in (('A2', 0), ('B1', 1), ('C1', 0), ('A3', 2), ('D1', 1), ('D2', 1), ('E1', 2), ('B2', 2), ('C2', 0), ('A4', 2), ('A5', 3)):
    b = P[k]
    tr3(gt, b, 8, 'x...........', 36, 58 + g * 10, d=30)
    tr3(tri if g < 2 else tri, b, 8, '....x...o...' if g else '....o.......', 81 if g < 2 else 80, 52 + g * 4, d=20)
    if g >= 1:
        tr3(bes, b, 8, '....x...x...', 38, 54 + g * 8)
    if g >= 2:
        tr3(kt, b, 8, '....x...x...', 38, 48 + g * 6)
        tr3(tam, b, 8, 'x...x.x.x...', 54, 48)
    if g >= 2:
        tr3(bk, b, 1, 'x...........', 49, 72 + 4 * g, d=70)
for b in (P['A3'] - 1, P['A4'] - 1, P['E1'] - 1):
    tr3(kt, b, 1, '--o-oooooxxX', 38, 84)
tr3(kt, P['A5'] - 1, 1, '....x.x.xxxx', 38, 78)
tr3(bk, P['A5'], 1, 'X...........', 57, 84, d=70)
for b, m in ((P['E1'], 'x...x...x...'),):
    for i in (1, 3, 5):
        s.melo(hol, b + i, 'rq ' + ('g5e, e5e, c5q,' if i != 3 else 'e5e, g5e, c6q,'), 84)
s.trom(wb, P['C1'], 1, 'x...........', 84, 64, d=60)
s.trom(wb, P['C2'], 1, 'x...........', 84, 64, d=60)
SP = {
    'spieluhr': ('me', -1.5, -0.12, 0.35, 0.10, [HP(300), Pk(3000, 1, 1)]),
    'celesta': ('me', -5, 0.2, 0.35, 0.08, [HP(250)]),
    'klarinette': ('me', -3, -0.2, 0.28, 0, [HP(150), Pk(1500, 1.5, 1)]),
    'floete': ('me', -3, 0.25, 0.35, 0.06, [HP(300)]),
    'piccolo': ('me', -9, 0.35, 0.35, 0, [HP(500), HS(6000, -1)]),
    'oboe': ('me', -7, -0.3, 0.28, 0, [HP(220), Pk(1300, -1.5, 1)]),
    'violinen': ('me', -4, -0.35, 0.35, 0, [HP(200), HS(6500, 1.5)]),
    'violinen2': ('me', -6, 0.35, 0.35, 0, [HP(200), HS(6500, 1.5)]),
    'violinkurz': ('me', -4, -0.1, 0.32, 0, [HP(200), HS(6000, 2)]),
    'trompete': ('me', -7, 0.12, 0.3, 0, [HP(200), HS(5000, 1)]),
    'xylophon': ('me', -7, 0.4, 0.28, 0.08, [HP(350)]),
    'rutsche': ('me', -9, 0.05, 0.35, 0.15, [HP(300)]),
    'celli': ('zu', 0, 0.3, 0.3, 0, [HP(80), Pk(300, -1.5, 1)]),
    'fagott': ('zu', -4, 0.2, 0.25, 0, [HP(80)]),
    'horn': ('ha', 0, -0.3, 0.32, 0, [HP(120)]),
    'pizz': ('ha', 0, 0.2, 0.28, 0, [HP(180), HS(5000, 1.5)]),
    'harfe': ('ha', 0, -0.45, 0.3, 0, [HP(120)]),
    'akkordeon': ('ha', -6, 0.45, 0.2, 0, [HP(250)]),
    'tuba': ('bs', 0, 0, 0.12, 0, [HP(38), Pk(120, 1.5, 1), Pk(700, 2, 1)]),
    'pizzbass': ('bs', 0, 0.05, 0.12, 0, [HP(38), Pk(900, 2.5, 1)]),
    'gross': ('rh', 0, 0, 0.2, 0, [HP(32), LP(3000)]),
    'klein': ('rh', -7, 0.1, 0.25, 0, [HP(150)]),
    'becken': ('rh', -8, -0.1, 0.3, 0, [HP(300)]),
    'triangel': ('rh', -14, 0.4, 0.25, 0, [HP(1500)]),
    'besen': ('rh', -6, -0.15, 0.15, 0, [HP(200)]),
    'tamburin': ('rh', -14, 0.3, 0.18, 0, [HP(1200)]),
    'holz': ('rh', -6, -0.35, 0.25, 0.1, [HP(300)]),
    'windspiel': ('rh', -14, 0.2, 0.35, 0, [HP(1500)]),
}
PEG = {'rh': -24.5, 'bs': -22, 'ha': -23, 'me': -17.5, 'zu': -25, 'raum': -26}
MIX = dict(raumgr=0.62)
TITEL = 'Riesentorte'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=('rutsche',))
    B = mischung(s, SP, PEG, **MIX)
    bericht(B)
    ende(s, sum(B.values()), 'Riesentorte')
