class_name LiftSim
extends Rt
## Kullerlift, Regeln wie src/minigames/rt/liftSim.ts: Jeder hebt ein Ende der Stange, obendrauf rollt die Kugel an den Löchern vorbei zum Stern.

const W := 2.3
const BALL := 0.26
const HOLE := 0.33
const GOAL_R := 0.46
const GOAL_Y := 9.3
const START := 0.7
const TOP := 10.0
const RISE := 0.95
const SINK := 0.55
const TILT := 1.15
const G := 7.5
const ROLL := 0.55
const RESET := 1.1
const REVEAL := 0.6

## Löcher [x, y], für beide Teams gleich
var holes: Array = []
var goal_x := 0.0
var ls: Array = []
var end := -1.0

func fixed() -> Array:
	return ["holes", "goal_x"]

func start() -> void:
	var k := rng.whole(0, 1)
	var y := 1.95
	while y < GOAL_Y - 0.75:
		var row: Array = [-1.75, 0.0, 1.75] if k % 2 else [-0.9, 0.9]
		# Mal fehlt eins: Lücken, durch die man schneller kommt
		var skip := rng.whole(0, row.size() + 1)
		for i in row.size():
			if i != skip:
				var x: float = row[i] + (rng.next() - 0.5) * 0.55
				holes.append([x, y + (rng.next() - 0.5) * 0.24])
		y += 0.86
		k += 1
	goal_x = (rng.next() - 0.5) * 1.6
	for t: Array in teams:
		ls.append({ids = t.duplicate(), y = [START, START], x = 0.0, v = 0.0, best = 0.0, falls = 0, reset = 0.0, hole = -1, fin = 0.0, hold = [false, false], think = [rng.next() * 0.2, rng.next() * 0.2]})

static func y_at(l: Dictionary, x: float) -> float:
	return (l.y[0] + l.y[1]) / 2 + (l.y[1] - l.y[0]) / (2 * W) * x

static func _prog(l: Dictionary) -> float:
	return clampf((y_at(l, l.x) - START) / (GOAL_Y - START), 0, 1)

## Wohin soll die Kugel? Die Stelle mit dem meisten Platz zu den Löchern gleich darüber
func _plan(l: Dictionary) -> float:
	var y := y_at(l, l.x)
	if y > GOAL_Y - 1.25:
		return goal_x
	var near := holes.filter(func(h: Array) -> bool: return h[1] > y - 0.15 and h[1] < y + 1.15)
	var best: float = l.x
	var most := -1e9
	var x := -W + 0.35
	while x <= W - 0.35:
		var free := 1.1
		for h: Array in near:
			free = minf(free, absf(h[0] - x) + maxf(0, h[1] - y - 0.5) * 0.4)
		var v := minf(free, 0.75) * 3 - absf(x - l.x) * 0.55
		if v > most:
			most = v
			best = x
		x += 0.15
	return best

func _bot(l: Dictionary, side: int, id: int, dt: float) -> void:
	l.think[side] -= dt
	if l.think[side] > 0:
		return
	l.think[side] = by(id, 0.17, 0.12, 0.08) * (0.7 + rng.next() * 0.6)
	var y := y_at(l, l.x)
	var want: float = clampf((_plan(l) - l.x) * 0.55 - l.v * 0.85, -0.75, 0.75) + rng.gauss(0, by(id, 0.17, 0.11, 0.05))
	# Erst ausrichten, dann weiter hoch
	var block := 9.0
	for h: Array in holes:
		if h[1] > y - 0.1 and absf(h[0] - l.x) < 0.55:
			block = minf(block, h[1] - y)
	var climb := -0.3 if y > GOAL_Y - 0.05 else 0.3 if block > 0.55 else 0.0 if block > 0.38 else -0.25
	# Rechts höher rollt nach links: positiver Wunsch = linke Seite höher
	l.hold[side] = l.y[side] < l.y[1 - side] + (-1 if side else 1) * want + climb

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	if end >= 0:
		end -= dt
		return
	for l: Dictionary in ls:
		if l.fin:
			continue
		if l.reset > 0:
			l.reset -= dt
			for s in 2:
				l.y[s] = maxf(START, l.y[s] - 9 * dt)
			if l.reset <= 0:
				l.y = [START, START]
				l.x = (rng.next() - 0.5) * 0.4
				l.v = 0.0
			continue
		for s in 2:
			var id: int = l.ids[s] if s < l.ids.size() else l.ids[0]
			if bots.has(id):
				_bot(l, s, id, dt)
			else:
				l.hold[s] = inp[id][2]
		for s in 2:
			var o: float = l.y[1 - s]
			l.y[s] = maxf(START, minf(TOP, minf(o + TILT, maxf(o - TILT, l.y[s] + (RISE if l.hold[s] else -SINK) * dt))))
		l.v += (-G * sin(atan((l.y[1] - l.y[0]) / (2 * W))) - ROLL * l.v) * dt
		l.x += l.v * dt
		if absf(l.x) > W - 0.2:
			l.x = signf(l.x) * (W - 0.2)
			l.v *= -0.25
		var y := y_at(l, l.x)
		l.best = maxf(l.best, _prog(l))
		if hyp(l.x - goal_x, y - GOAL_Y) < GOAL_R:
			l.fin = ms
			l.best = 1.0
			continue
		for i in holes.size():
			if hyp(l.x - holes[i][0], y - holes[i][1]) < HOLE:
				l.hole = i
				l.falls += 1
				l.reset = RESET
				break
	if ms >= duration or ls.any(func(l: Dictionary) -> bool: return l.fin > 0):
		end = REVEAL

## w je Team: Ende links, Ende rechts, Kugel, Zustand (0 rollt, 1 im Loch, 2 im Ziel), Loch, beste Höhe in %, Abstürze
func snap() -> Dictionary:
	var p := {}
	var w := []
	for l: Dictionary in ls:
		for s in l.ids.size():
			p[l.ids[s]] = [r2(l.x), r2(l.y[s]), 0, 1 if l.hold[s] else 0, r(_prog(l) * 100)]
		w.append_array([r2(l.y[0]), r2(l.y[1]), r2(l.x), 2 if l.fin else 1 if l.reset > 0 else 0, l.hole, r(l.best * 100), l.falls])
	return {p = p, w = w}

func done() -> bool:
	return end > -1 and end <= 0.001

func scores() -> Dictionary:
	var out := {}
	for l: Dictionary in ls:
		for id: int in l.ids:
			out[id] = 1000 + r((duration - l.fin) / 100) if l.fin else minf(99, r(l.best * 100))
	return out
