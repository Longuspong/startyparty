class_name VolleySim
extends Rt
## Strandball: hin und her laufen, geköpft wird von allein. Wer im Sprung trifft, schmettert. Spieler 0 steht links.

const W := 3.3
const NET := 2.35
const BALL_R := 0.46
const HEAD_R := 0.6
const HEAD_Y := 1.25
const SPEED := 5.6
const G := 10.0
const UP := 9.4
const FWD := 0.95
const EDGE := 3.1
const RUN := 0.34
## Sprung: gut einen Meter hoch, nach sechs Zehnteln wieder unten. In der Luft läuft man langsamer
const JUMP := 7.6
const PULL := 25.0
const AIR := 0.6
## Ab dieser Höhe wird aus dem Kopfball ein Schmetterball: flach, schnell und knapp über das Netz
const HIGH := 0.4
const SMASH := 7.2
## Best of 3: Wer zuerst zwei Punkte hat, gewinnt
const WIN := 2
const GOLDEN := 20000.0
const PAUSE := 1.1
const HANG := 0.75
const SERVE_Y := 4.6
enum {HANGS, PLAYS, POINT, OVER}

var s := {}
var pts := [0, 0]
var want := [0.0, 0.0]
var bot: Array = []
var who := -1
## Knopf im letzten Schritt gedrückt?
var held := [false, false]

## Bereich einer Figur auf ihrer Seite
static func zone(i: int) -> Array:
	return [0.62, W - 0.4] if i else [-W + 0.4, -0.62]
static func mid(i: int) -> float:
	return (zone(i)[0] + zone(i)[1]) / 2
## Eingabe -0.9 (hinten) bis 0.9 (am Netz) → Ort
static func target(i: int, inp: float) -> float:
	var z := zone(i)
	var k := inp / 1.8 + 0.5
	return z[1] + (z[0] - z[1]) * k if i else z[0] + (z[1] - z[0]) * k
## Mit jedem Kopfball wird das Spiel schneller, so endet jeder Ballwechsel. Ein Schmetterball zählt doppelt
static func tempo(touches: int) -> float:
	return minf(2.7, 1.25 + touches * 0.13)

func start() -> void:
	# Die Spielzeit aus spiele.json enthält die Verlängerung
	duration -= GOLDEN
	var serve := rng.whole(0, 1)
	s = {bx = mid(serve), by = SERVE_Y, vx = 0.0, vy = 0.0, x = [mid(0), mid(1)], v = [0.0, 0.0], y = [0.0, 0.0], u = [0.0, 0.0], lock = 0.0, smash = 0, phase = HANGS, pt = 0.0, touches = 0, serve = serve}
	want = [mid(0), mid(1)]
	for i in 2:
		bot.append({at = 0.0, err = 0.0, aim = 0.0, tx = 0.0, touches = -1, up = false, early = 0.0})

## Stand zum Vorausrechnen: nur der Ball, die Figuren sind weit weg
func ahead() -> Dictionary:
	var q := s.duplicate()
	q.x = [-99.0, 99.0]
	for k: String in ["v", "y", "u"]:
		q[k] = [0.0, 0.0]
	return q

## Ein Schritt für Figuren und Ball. Rückgabe: "head", "smash", "net" oder "sand"
static func move(q: Dictionary, to: Array, dt: float) -> String:
	for i in 2:
		var most := SPEED * dt * (AIR if q.y[i] > 0 else 1.0)
		var d := clampf(to[i] - q.x[i], -most, most)
		q.x[i] += d
		q.v[i] = d / dt
		if q.y[i] > 0 or q.u[i] > 0:
			q.u[i] -= PULL * dt
			q.y[i] += q.u[i] * dt
			if q.y[i] <= 0:
				q.y[i] = 0.0
				q.u[i] = 0.0
	if q.phase != PLAYS:
		return ""
	var ev := ""
	var h := dt * tempo(q.touches) / 2
	q.lock -= dt
	for n in 2:
		q.vy -= G * h
		q.bx += q.vx * h
		q.by += q.vy * h
		if absf(q.bx) > W - BALL_R + 0.25:
			q.bx = signf(q.bx) * (W - BALL_R + 0.25)
			q.vx = -signf(q.bx) * absf(q.vx) * 0.85
		# Netz: Kante oben ist rund, sonst eine Wand
		var ny := minf(q.by, NET)
		var dd := hyp(q.bx, q.by - ny)
		if dd < BALL_R + 0.06 and dd > 1e-6:
			var nx: float = q.bx / dd
			var nn: float = (q.by - ny) / dd
			var vn: float = q.vx * nx + q.vy * nn
			if vn < 0:
				q.vx -= 1.65 * vn * nx
				q.vy -= 1.65 * vn * nn
				if ev == "":
					ev = "net"
			q.bx = nx * (BALL_R + 0.06)
			q.by = ny + nn * (BALL_R + 0.06)
		for i in 2:
			var hx: float = q.bx - q.x[i]
			var top: float = HEAD_Y + q.y[i]
			var hy: float = q.by - top
			var d := hyp(hx, hy)
			if d >= BALL_R + HEAD_R or q.vy > 0.5 or hy < -0.1 or q.lock > 0:
				continue
			q.by = maxf(q.by, top + sqrt(maxf(0.01, pow(BALL_R + HEAD_R, 2) - hx * hx)))
			if q.y[i] > HIGH:
				# Gerade so über das Netz, von weit hinten im flachen Bogen, von vorn steil nach unten
				var way := -1 if i else 1
				q.vx = way * (SMASH + clampf(hx * way, -0.5, 0.5) * 1.6)
				var far: float = maxf(0.05, (q.bx * -way) / absf(q.vx))
				q.vy = clampf((NET + BALL_R + 0.2 - q.by) / far + G / 2 * far, -4.0, 3.6)
				q.touches += 2
				q.smash += 1
				q.lock = 0.25
				ev = "smash"
				continue
			var run: float = q.v[i] / tempo(q.touches)
			q.vx = clampf((-1 if i else 1) * FWD + hx / (d if d else 1.0) * EDGE + run * RUN, -5.2, 5.2)
			q.vy = UP - minf(2.2, absf(run) * 0.24)
			q.touches += 1
			ev = "head"
		if q.by <= BALL_R:
			q.by = BALL_R
			return "sand"
	return ev

func _bot(i: int, dt: float) -> void:
	var id: int = ids[i]
	var b: Dictionary = bot[i]
	var way := -1 if i else 1
	if s.phase != PLAYS:
		b.tx = s.bx - way * 0.15 if s.phase == HANGS and s.serve == i else mid(i)
		b.touches = -1
		b.up = false
	elif b.touches != s.touches:
		# Neuer Ballflug: kurz schauen, dann hinlaufen. Je schneller das Spiel, desto öfter liegt er daneben
		b.touches = s.touches
		b.at = by(id, 0.46, 0.34, 0.24) * (0.7 + rng.next() * 0.6)
		b.err = rng.gauss(0, by(id, 0.56, 0.47, 0.36) * (tempo(s.touches) if s.touches else 0.4))
		b.aim = 0.12 + rng.next() * by(id, 0.4, 0.5, 0.55)
		# Den Aufschlag spielt er ruhig, danach schmettert er manchmal
		b.up = s.touches > 0 and rng.chance(by(id, 0.15, 0.35, 0.6))
		b.early = rng.gauss(0, by(id, 0.1, 0.07, 0.04))
	if s.phase == PLAYS:
		b.at -= dt
		if b.at <= 0:
			# Wo kommt der Ball auf Kopfhöhe an?
			var q := ahead()
			for k in 120:
				move(q, [-99.0, 99.0], 1 / 30.0)
				if q.vy < 0 and q.by < HEAD_Y + BALL_R + HEAD_R * 0.8:
					break
			# Etwas hinter dem Ball stehen, damit er nach vorn fliegt
			b.tx = q.bx + b.err - way * b.aim if (q.bx > 0 if i else q.bx < 0) else mid(i)
	# Abspringen, kurz bevor der Ball auf Sprunghöhe ist
	if b.up and s.vy < 0 and absf(s.bx - s.x[i]) < 0.6:
		var sec: float = (0.22 + b.early) * tempo(s.touches)
		if s.by + s.vy * sec - G / 2 * sec * sec < HEAD_Y + BALL_R + HEAD_R + 0.85:
			b.up = false
			_jump(i)
	var v: float = SPEED * by(id, 0.62, 0.78, 0.92) * dt
	want[i] = s.x[i] + clampf(clampf(b.tx, zone(i)[0], zone(i)[1]) - s.x[i], -v, v)

func _jump(i: int) -> void:
	if s.y[i] <= 0 and s.phase != OVER:
		s.u[i] = JUMP

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if s.phase == OVER:
		return
	ms += dt * 1000
	s.pt += dt
	for i in 2:
		if bots.has(ids[i]):
			_bot(i, dt)
		else:
			want[i] = target(i, clampf(inp[ids[i]][0], -0.9, 0.9))
			if inp[ids[i]][2] and not held[i]:
				_jump(i)
			held[i] = inp[ids[i]][2]
	var ev := move(s, want, dt)
	if s.phase == HANGS and s.pt >= HANG:
		s.phase = PLAYS
		s.pt = 0.0
	elif ev == "sand":
		who = 1 if s.bx < 0 else 0
		pts[who] += 1
		s.phase = POINT
		s.pt = 0.0
		s.vx = 0.0
		s.vy = 0.0
	elif s.phase == POINT and s.pt >= PAUSE:
		if pts[who] >= WIN or (ms >= duration and pts[0] != pts[1]):
			s.phase = OVER
			return
		# Wer den Punkt verloren hat, bekommt den Ball
		s.serve = 1 - who
		s.bx = mid(s.serve)
		s.by = SERVE_Y
		s.phase = HANGS
		s.pt = 0.0
		s.touches = 0
		s.lock = 0.0

## p: Ort, Höhe, –, Ziel, Punkte. w: Ball (x, y, vx, vy), Zustand, Zeit darin, Ballberührungen, wer den Ball bekommt, wer zuletzt punktete, Schmetterbälle
func snap() -> Dictionary:
	var p := {}
	for i in 2:
		p[ids[i]] = [r2(s.x[i]), r2(s.y[i]), 0, r2(want[i]), pts[i]]
	return {p = p, w = [r2(s.bx), r2(s.by), r2(s.vx), r2(s.vy), s.phase, r2(s.pt), s.touches, s.serve, who, s.smash]}

## Ist die Zeit um, zählt noch der laufende Ballwechsel. Bei Gleichstand geht es bis zum nächsten Punkt weiter
func done() -> bool:
	return s.phase == OVER or (ms >= duration and pts[0] != pts[1] and s.phase == HANGS) or ms >= duration + GOLDEN

func scores() -> Dictionary:
	return {ids[0]: pts[0], ids[1]: pts[1]}
