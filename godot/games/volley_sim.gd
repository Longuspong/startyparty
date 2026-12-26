class_name VolleySim
extends Rt
## Strandball: Man läuft nur hin und her, geköpft wird von allein. Spieler 0 steht links.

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
## Best of 3: Wer zuerst zwei Punkte hat, gewinnt
const WIN := 2
const GOLDEN := 20000.0
const PAUSE := 1.2
const HANG := 0.9
const SERVE_Y := 4.6
enum {HANGS, PLAYS, POINT, OVER}

var s := {}
var pts := [0, 0]
var want := [0.0, 0.0]
var bot: Array = []
var who := -1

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
## Mit jedem Kopfball wird das Spiel etwas schneller, so endet jeder Ballwechsel
static func tempo(touches: int) -> float:
	return minf(2.4, 1.08 + touches * 0.095)

func start() -> void:
	# Die Spielzeit aus spiele.json enthält die Verlängerung
	duration -= GOLDEN
	var serve := rng.whole(0, 1)
	s = {bx = mid(serve), by = SERVE_Y, vx = 0.0, vy = 0.0, x = [mid(0), mid(1)], v = [0.0, 0.0], phase = HANGS, pt = 0.0, touches = 0, serve = serve}
	want = [mid(0), mid(1)]
	for i in 2:
		bot.append({at = 0.0, err = 0.0, aim = 0.0, tx = 0.0, touches = -1})

## Ein Schritt für Figuren und Ball. Rückgabe: "head", "net" oder "sand"
static func move(q: Dictionary, to: Array, dt: float) -> String:
	for i in 2:
		var d := clampf(to[i] - q.x[i], -SPEED * dt, SPEED * dt)
		q.x[i] += d
		q.v[i] = d / dt
	if q.phase != PLAYS:
		return ""
	var ev := ""
	var h := dt * tempo(q.touches) / 2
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
			var hy: float = q.by - HEAD_Y
			var d := hyp(hx, hy)
			if d >= BALL_R + HEAD_R or q.vy > 0.5 or hy < -0.1:
				continue
			var run: float = q.v[i] / tempo(q.touches)
			q.vx = clampf((-1 if i else 1) * FWD + hx / (d if d else 1.0) * EDGE + run * RUN, -5.2, 5.2)
			q.vy = UP - minf(2.2, absf(run) * 0.24)
			q.by = maxf(q.by, HEAD_Y + sqrt(maxf(0.01, pow(BALL_R + HEAD_R, 2) - hx * hx)))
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
	elif b.touches != s.touches:
		# Neuer Ballflug: kurz schauen, dann hinlaufen. Je schneller das Spiel, desto öfter liegt er daneben
		b.touches = s.touches
		b.at = by(id, 0.46, 0.34, 0.24) * (0.7 + rng.next() * 0.6)
		b.err = rng.gauss(0, by(id, 0.56, 0.47, 0.36) * tempo(s.touches))
		b.aim = 0.12 + rng.next() * by(id, 0.4, 0.5, 0.55)
	if s.phase == PLAYS:
		b.at -= dt
		if b.at <= 0:
			# Wo kommt der Ball auf Kopfhöhe an?
			var q := s.duplicate()
			q.x = [-99.0, 99.0]
			q.v = [0.0, 0.0]
			for k in 120:
				move(q, [-99.0, 99.0], 1 / 30.0)
				if q.vy < 0 and q.by < HEAD_Y + BALL_R + HEAD_R * 0.8:
					break
			# Etwas hinter dem Ball stehen, damit er nach vorn fliegt
			b.tx = q.bx + b.err - way * b.aim if (q.bx > 0 if i else q.bx < 0) else mid(i)
	var v: float = SPEED * by(id, 0.62, 0.78, 0.92) * dt
	want[i] = s.x[i] + clampf(clampf(b.tx, zone(i)[0], zone(i)[1]) - s.x[i], -v, v)

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if s.phase == OVER:
		return
	ms += dt * 1000
	s.pt += dt
	for i in 2:
		if bots.has(ids[i]):
			_bot(i, dt)
		elif inp[ids[i]][2]:
			want[i] = target(i, inp[ids[i]][0])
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

## w: Ball (x, y, vx, vy), Zustand, Zeit darin, Ballberührungen, wer den Ball bekommt, wer zuletzt punktete
func snap() -> Dictionary:
	var p := {}
	for i in 2:
		p[ids[i]] = [r2(s.x[i]), r2(s.v[i]), 0, r2(want[i]), pts[i]]
	return {p = p, w = [r2(s.bx), r2(s.by), r2(s.vx), r2(s.vy), s.phase, r2(s.pt), s.touches, s.serve, who]}

## Ist die Zeit um, zählt noch der laufende Ballwechsel. Bei Gleichstand geht es bis zum nächsten Punkt weiter
func done() -> bool:
	return s.phase == OVER or (ms >= duration and pts[0] != pts[1] and s.phase == HANGS) or ms >= duration + GOLDEN

func scores() -> Dictionary:
	return {ids[0]: pts[0], ids[1]: pts[1]}
