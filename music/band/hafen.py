"""Hafen: Seemanns-Jig mit Akkordeon, Geige und Handtrommel, dazwischen ein ruhiger Abend am Strand. d-Moll/F-Dur, 6/8, punktierte Viertel = 116, 4 Takte Vorlauf + 64 Takte."""

from fertig import *
from insel import stimme

s = Song('hafen', 174, vor=4, n=64, takt=72, ton='D minor', zeit='6', ueber=4)
f = lambda x: folge(x, 72)
P = dict(A1=4, A2=12, B1=20, B2=28, C=36, A3=52, B3=60)
A = 'Dm | Dm | C | C | Dm | Bb | A7 | Dm'
B = 'F | C | Dm | Bb | F | C | Gm A7 | Dm'
C = 'F | C/E | Dm | Am | Bb | F/A | Gm7 | C7 | F | C/E | Dm | Am | Bb | F/A | Gm7 | A7'
TA = 'd5q a4e d5e e5e f5e | a5q. f5q d5e | c5q g4e c5e d5e e5e | g5q. e5q c5e | d5q a4e d5e e5e f5e | bb5q a5e g5q f5e | e5e f5e g5e a5q c#5e | d5q. d5q a4e'
TAE = TA.replace('d5q. d5q a4e', 'd5q. d5q e5e')
TB = 'a5q. c6q a5e | g5q. g5q e5e | f5q. a5q f5e | d5q e5e f5q g5e | a5q. c6q a5e | g5e a5e g5e e5q c5e | bb5e a5e g5e a5e g5e e5e | d5q. d5q e5e'
TBE = TB.replace('d5q. d5q e5e', 'd5q. d5q re')
TC = 'c5q a4e d5q c5e~ | c5h.~ | f5q d5e a5q f5e | e5h.~ | d5q f5e bb5q a5e | a5q. f5q. | g5q f5e d5q bb4e | c5h.~ | c5q a4e d5q c5e~ | c5q. e5q g5e | a5q f5e d5q f5e | e5q. c5q. | d5q f5e bb5q a5e | a5q. c6q a5e | g5q bb5e a5q g5e | a5q. a4q.'
gei = s.spur('geige', 0, 110)
gei2 = s.spur('geige2', 0, 40, FR)
akk = s.spur('akkordeon', 0, 21)
akk2 = s.spur('akkordeon2', 8, 21)
flt = s.spur('blechfloete', 0, 78)
flt2 = s.spur('blechfloete2', 0, 72)
mh = s.spur('mundharmonika', 0, 22)
man = s.spur('mandoline', 16, 25)
git = s.spur('gitarre', 0, 25)
kb = s.spur('kontrabass', 0, 32)
vc = s.spur('celli', 40, 48)
hrn = s.spur('horn', 0, 60)
pos = s.spur('posaune', 0, 57)
st = s.spur('streicher', 0, 49)
hf = s.spur('harfe', 0, 46)
klr = s.spur('klarinette', 0, 71)
s.S['pfeifen'] = dict(sf='', bank=0, prog=0, n=[], synth=(pfeifen, 'pfeifen1'))
pf = s.S['pfeifen']['n']
# ---- Vorlauf: Schiffsglocke, Bordun ----
s.melo(akk, 0, 'd3/a3/d4h. | d3/a3/d4h. | d3/a3/d4h. | a2/a3/e4q. a4q a4e'.replace('a2/', ''), 76, leg=1.0)
s.melo(vc, 0, 'd2h. | d2h. | d2h. | a2h.', 80)
s.melo(man, 2, 'd5e a4e d5e e5e d5e e5e | f5e e5e f5e g5e a5e c#5e', 86)
# ---- A ----
s.melo(akk, P['A1'], TA, 100, leg=0.95)
s.melo(gei, P['A1'], TA, 72, leg=0.95)
s.melo(gei, P['A2'], TAE, 102, leg=0.96)
s.melo(akk, P['A2'], TAE, 84, leg=0.95)
s.melo(akk2, P['A2'], stimme(TAE, f(A), 0, 5, takt=72), 78, leg=0.95)
s.melo(flt, P['A2'], TAE, 84, tr=12, leg=0.95)
# ---- B ----
s.melo(gei, P['B1'], TB, 104, leg=0.97)
s.melo(akk, P['B1'], TB, 86, leg=0.95)
s.melo(klr, P['B1'], stimme(TB, f(B), 0, 5, takt=72), 80, leg=0.95)
s.melo(gei, P['B2'], TBE, 104, leg=0.97)
s.melo(flt, P['B2'], TBE, 92, tr=12, leg=0.95)
s.melo(akk, P['B2'], TBE, 92, leg=0.95)
s.melo(akk2, P['B2'], stimme(TBE, f(B), 0, 5, takt=72), 84, leg=0.95)
s.melo(hrn, P['B2'], 'a4h. | g4h. | a4h. | bb4h. | a4h. | g4h. | bb4q. a4q. | a4h.', 76)
s.melo(pos, P['B2'], 'f3h. | e3h. | f3h. | f3h. | f3h. | e3h. | g3q. e3q. | f3h.', 72)
# ---- C: Abend am Strand ----
s.melo(mh, P['C'], '|'.join(TC.split('|')[:8]), 100, leg=0.98)
s.melo(pf, P['C'] + 8, '|'.join(TC.split('|')[8:]), 88, tr=12, leg=1.0, jit=0.6)
s.melo(mh, P['C'] + 8, stimme('|'.join(TC.split('|')[8:]), f(' | '.join(C.split(' | ')[8:])), 0, 5, takt=72), 72, leg=0.98)
s.melo(gei2, P['C'] + 8, 'a4h. | g4h. | f4h. | e4h. | d5h. | c5h. | bb4h. | c#5h.', 62)
s.melo(vc, P['C'], 'f2h. | e2h. | d2h. | a2h. | bb2h. | a2h. | g2h. | c3h. | f2h. | e2h. | d2h. | a2h. | bb2h. | a2h. | g2h. | a2h.', 70)
for i, (t, d, a) in enumerate(f(C)):
    q = lagen([(0, 72, a)], 62, 3)[0][2]
    s.melo(git, P['C'] + i, [(12 * j, 26, [x], '') for j, x in enumerate((q[0] - 12, q[0], q[1], q[2], q[1], q[0]))], 78)
s.akk(akk, P['C'], f(C), 'x.....', 58, mitte=62, raster=12)
s.akk(st, P['C'] + 4, f(' | '.join(C.split(' | ')[4:])), 'x.....', 56, mitte=69, raster=12)
# ---- A3/B3: grosse Fahrt ----
s.melo(gei, P['A3'], TAE, 106, leg=0.96)
s.melo(gei2, P['A3'], TAE, 92, leg=1.0)
s.melo(akk, P['A3'], TAE, 92, leg=0.95)
s.melo(flt, P['A3'], TAE, 92, tr=12, leg=0.95)
s.melo(akk2, P['A3'], stimme(TAE, f(A), 0, 5, takt=72), 84, leg=0.95)
s.melo(hrn, P['A3'], 'd4q. a4q. | f4h. | e4q. g4q. | e4h. | f4q. a4q. | bb4q. d4q. | e4q. g4q. | f4h.', 88)
s.melo(pos, P['A3'], 'd3q. a3q. | a3h. | c3q. g3q. | g3h. | d3q. a3q. | bb3h. | a3h. | d3h.', 84)
s.melo(gei, P['B3'], TBE, 108, leg=0.97)
s.melo(gei2, P['B3'], stimme(TBE, f(B), 0, 5, takt=72), 92, leg=1.0)
s.melo(akk, P['B3'], TBE, 96, leg=0.95)
s.melo(flt, P['B3'], TBE, 96, tr=12, leg=0.95)
s.melo(akk2, P['B3'], stimme(TBE, f(B), 0, 5, takt=72), 84, leg=0.95)
s.melo(hrn, P['B3'], 'c5h. | c5h. | a4h. | bb4h. | c5h. | c5h. | bb4q. a4q. | a4q. a4q.', 90)
s.melo(pos, P['B3'], 'f3h. | e3h. | f3h. | f3h. | f3h. | e3h. | g3q. e3q. | f3q. a3q.', 88)
# ---- Begleitung ----
for k, F in (('A1', A), ('A2', A), ('B1', B), ('B2', B), ('A3', A), ('B3', B)):
    s.akk(git, P[k], f(F), 'x.xx.x', 84, mitte=60, n=4, d=20, raster=12, strum=0.6)
    s.akk(man, P[k], f(F), '..x..x', 84 if k != 'A1' else 74, mitte=69, d=7, raster=12, strum=0.5)
    s.bass(kb, P[k], f(F), '1..5..', 104, tief=33, raster=12, leg=0.75)
    if k in ('A2', 'B2', 'A3', 'B3'):
        s.akk(vc, P[k], f(F), 'x..x..', 80 if k[1] == '3' else 66, mitte=50, d=22, raster=12)
s.bass(kb, P['C'], f(C), '1.....', 92, tief=33, raster=12, leg=0.9)
s.bass(kb, 0, f('Dm | Dm | Dm | A7'), '1.....', 88, tief=33, raster=12)
s.akk(st, P['B3'], f(B), 'x.....', 72, mitte=69, raster=12)
s.akk(st, P['A3'], f(A), 'x.xx.x', 70, mitte=67, d=9, raster=12)
# ---- Schlagzeug ----
bo = s.spur('rahmentrommel', 8, 116)
bo2 = s.spur('trommelhoch', 0, 117)
kd = s.spur('kick', 128, 0, FR)
tam = s.spur('tamburin', 128, 0, MS)
cl = s.spur('klatsch', 128, 0, FR)
rim = s.spur('rand', 128, 0, FR)
bk = s.spur('becken', 128, 48, FR)
gl = s.spur('schiffsglocke', 8, 14)
sh = s.spur('shaker', 128, 0, MS)
pk = s.spur('pauke', 0, 47)
bs = s.spur('besen', 128, 40, FR)


def bod(b, n, v, voll=1):
    for t, note, w in ((0, 45, 12), (24, 50, -14), (36, 45, 2), (60, 50, -8)) + (((12, 50, -26), (48, 50, -24)) if voll else ()):
        for i in range(n):
            s.rein(bo, s.t(b + i) + t, 14, note, v + w, jit=0.7)
    if voll > 1:
        for i in range(n):
            [s.rein(bo2, s.t(b + i) + t, 8, 62, v + w - 10, jit=0.6) for t, w in ((12, -10), (24, 4), (48, -10), (60, 6))]


bod(2, 2, 88, 0)
bod(P['A1'], 8, 92)
bod(P['A2'], 8, 98, 2)
bod(P['B1'], 8, 96)
bod(P['B2'], 8, 102, 2)
bod(P['A3'], 8, 108, 2)
bod(P['B3'], 8, 108, 2)
g = lambda L, b, n, m, no, v, d=6: s.trom(L, b, n, m, no, v, 12, 0.5, d)
for k, v in (('A1', 0), ('A2', 0), ('B1', 0), ('B2', 4), ('A3', 8), ('B3', 8)):
    g(kd, P[k], 8, 'x..x..', 36, 88 + v)
    g(tam, P[k], 8, 'x.xX.x', 54, 62 + v) if k != 'A1' else g(rim, P[k], 8, 'x.xx.x', 37, 54)
    g(bs, P[k], 8, '-.oX.o', 38, 64 + v)
    if k in ('B2', 'B3', 'A3'):
        g(cl, P[k], 8, '...x..', 39, 86)
g(sh, P['C'], 16, 'x-oX-o', 82, 64)
g(kd, P['C'], 16, 'x.....', 36, 62)
g(rim, P['C'], 16, '...x..', 37, 60)
for b in (0, 2, P['C'], P['C'] + 8):
    s.rein(gl, s.t(b), 60, 86, 82)
    s.rein(gl, s.t(b) + 18, 60, 86, 70)
for k in ('A2', 'B1', 'B2', 'A3', 'B3'):
    s.trom(bk, P[k], 1, 'x...........', 49, 74 if k != 'A3' else 92, d=60)
for i in range(18):
    s.rein(pk, s.t(P['A3'] - 2) + i * 8, 7, 45, 40 + 3.4 * i, jit=0.4)
for i in range(12):
    s.rein(bo2, s.t(P['A3'] - 1) + i * 6, 6, (57, 62, 64)[i % 3], 60 + 4 * i, jit=0.4)
for k in ('A3', 'B3'):
    s.melo(
        pk,
        P[k],
        (
            'd2q. rq. | d2q. a2q. | c3q. rq. | c3q. g2q. | d2q. rq. | bb2q. rq. | a2q. a2q. | d2q. d2q.'
            if k == 'A3'
            else 'f2q. rq. | c3q. rq. | d2q. rq. | bb2q. rq. | f2q. rq. | c3q. rq. | g2q. a2q. | d2q. d2q.'
        ),
        92,
    )
SP = {
    'geige': ('me', -1.5, 0.15, 0.26, 0.04, [HP(220), Pk(3000, -2.5, 1)]),
    'geige2': ('me', -7, -0.35, 0.3, 0, [HP(220), Pk(3000, -1.5, 1)]),
    'akkordeon': ('me', -2.5, -0.18, 0.2, 0, [HP(120), Pk(2500, -1.5, 1)]),
    'akkordeon2': ('me', -7.5, 0.42, 0.2, 0, [HP(180)]),
    'blechfloete': ('me', -9, 0.35, 0.32, 0.06, [HP(400)]),
    'mundharmonika': ('me', -1.5, -0.05, 0.28, 0.14, [HP(250), LP(7500)]),
    'pfeifen': ('me', -1.5, 0.08, 0.34, 0.14, [HP(400)]),
    'klarinette': ('me', -6, -0.4, 0.22, 0, [HP(150)]),
    'celli': ('zu', 0, 0.25, 0.28, 0, [HP(60), Pk(300, -2, 1)]),
    'horn': ('zu', 0, -0.3, 0.34, 0, [HP(110)]),
    'posaune': ('zu', -2, 0.35, 0.28, 0, [HP(80)]),
    'streicher': ('zu', -3, 0, 0.35, 0, [HP(260), HS(6000, 1.5)]),
    'mandoline': ('ha', -1, -0.5, 0.14, 0, [HP(280), HS(5000, 1)]),
    'gitarre': ('ha', 0, 0.48, 0.12, 0, [HP(110), Pk(400, -2, 1), HS(6000, 1.5)]),
    'kontrabass': ('bs', 0, 0, 0.05, 0, [HP(36), Pk(110, 1.5, 0.9), Pk(900, 2.5, 1)]),
    'rahmentrommel': ('rh', 0, -0.08, 0.16, 0, [HP(45), Pk(400, -2, 1), Pk(3000, 2, 1)]),
    'trommelhoch': ('rh', -8, 0.3, 0.2, 0, [HP(120)]),
    'kick': ('rh', -4, 0, 0.04, 0, [LS(70, 2), Pk(320, -4, 1)]),
    'tamburin': ('rh', -12, 0.38, 0.12, 0, [HP(1200)]),
    'klatsch': ('rh', -8, -0.25, 0.22, 0, [HP(400)]),
    'rand': ('rh', -12, -0.3, 0.15, 0, [HP(300)]),
    'becken': ('rh', -9, -0.2, 0.3, 0, [HP(300)]),
    'schiffsglocke': ('rh', -10, 0.3, 0.35, 0.1, [HP(300)]),
    'shaker': ('rh', -15, 0.4, 0.08, 0, [HP(1500)]),
    'pauke': ('rh', -3, 0, 0.25, 0, [HP(45)]),
    'besen': ('rh', -10, 0.1, 0.12, 0, [HP(200)]),
}
PEG = {'rh': -21.5, 'bs': -22, 'ha': -23, 'me': -17.5, 'zu': -23, 'raum': -26.5}
MIX = dict(raumgr=0.5)
TITEL = 'Hafen'
if __name__ == '__main__':
    s.rendern()
    reibung(s, ohne=('schiffsglocke', 'rahmentrommel', 'trommelhoch', 'pauke'))
    B_ = mischung(s, SP, PEG, **MIX)
    bericht(B_)
    ende(s, sum(B_.values()), 'Hafen')
