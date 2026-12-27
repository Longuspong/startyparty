class_name LampSim
extends Rt
## Licht an!: Einer hält die Lampe, der andere läuft. Sterne sieht man nur im Licht.

## Halbe Breite und Tiefe des Kellers
const W := 3.1
const D := 5.6
const LIGHT := 1.75
const LIGHT_SPEED := 8.0
const SPEED := 3.1
const BODY := 0.36
const GRAB := 0.62
const STARS := 4
## So viele Plätze probiert ein neuer Stern aus, und so weit weg genügt es
const TRIES := 40
const NEAR := 4.5
## Halbe Kantenlänge der Kisten
const BOX := 0.5
## Kisten für die eine Hälfte des Kellers. Die andere ist gespiegelt, damit es für beide Teams gleich ist
const HALF := [
	[[-2.55, -3.9], [-1.55, -3.9], [2.3, -4.4], [0.7, -2.6], [2.55, -1.1], [-1.4, -1.1]],
	[[-0.5, -4.1], [0.5, -4.1], [-2.5, -2.4], [1.9, -2.3], [0.2, -1.0], [-2.6, -0.2]],
	[[2.5, -3.6], [1.5, -3.6], [-2.2, -4.3], [-0.6, -2.1], [-1.6, -2.1], [1.6, -0.6]],
]
## Wegekarte für die Bots
const CELL := 0.4
const NX := 16
const NZ := 28
const FAR := 1000000000

var boxes: Array = []
var open := PackedByteArray()
## Vom Feld aus: Entfernung zu allen anderen. Hängt nur vom Keller ab, darum gemerkt statt mitgeschickt
var ways := {}
var home := 0
## Je Team: lamp, run (wer), x, z, h, v (Läufer), lx, lz (Licht), tx, tz (Ziel des Lichts), stars, seen (Stern -> zuletzt gesehen) …
var ts: Array = []
## Sterne: x, z, id
var stars: Array = []
var next_id := 1

func rate() -> int:
	return 30
func fixed() -> Array:
	return ["boxes", "open", "ways", "home"]

static func _cx(i: int) -> float:
	return -W + (i % NX) * CELL
static func _cz(i: int) -> float:
	return -D + (i / NX) * CELL

func room(x: float, z: float, q: float) -> bool:
	if absf(x) > W - q or absf(z) > D - q:
		return false
	for b: Array in boxes:
		if hyp(maxf(0, absf(x - b[0]) - BOX), maxf(0, absf(z - b[1]) - BOX)) < q:
			return false
	return true

func _cell(x: float, z: float) -> int:
	var c := clampi(int(r((z + D) / CELL)), 0, NZ - 1) * NX + clampi(int(r((x + W) / CELL)), 0, NX - 1)
	if open[c]:
		return c
	# Dicht an einer Kiste: das nächste freie Feld
	var best := 0
	var bd := 1e9
	for i in open.size():
		if open[i]:
			var d := pow(_cx(i) - x, 2) + pow(_cz(i) - z, 2)
			if d < bd:
				bd = d
				best = i
	return best

## Entfernung aller Felder zu einem Feld (Breitensuche)
func _way(from: int) -> PackedInt32Array:
	if not ways.has(from):
		var d := PackedInt32Array()
		d.resize(open.size())
		d.fill(FAR)
		d[from] = 0
		var q := PackedInt32Array([from])
		var k := 0
		while k < q.size():
			var c := q[k]
			k += 1
			for n: int in _next(c):
				if open[n] and d[n] > d[c] + 1:
					d[n] = d[c] + 1
					q.append(n)
		ways[from] = d
	return ways[from]

static func _next(c: int) -> Array:
	var out := []
	if c % NX > 0:
		out.append(c - 1)
	if c % NX < NX - 1:
		out.append(c + 1)
	if c >= NX:
		out.append(c - NX)
	if c < NX * NZ - NX:
		out.append(c + NX)
	return out

func start() -> void:
	for q: Array in rng.pick(HALF):
		boxes.append(q)
		boxes.append([-q[0], -q[1]])
	var roles := teams.map(func(t: Array) -> Array:
		var k := rng.whole(0, 1) if t.size() > 1 else 0
		return [t[k], t[1 - k if t.size() > 1 else 0]])
	for i in NX * NZ:
		open.append(1 if room(_cx(i), _cz(i), BODY * 0.95) else 0)
	for i in teams.size():
		var x := 0.6 if i % 2 else -0.6
		var z := -D + 0.5 if i % 2 else D - 0.5
		ts.append({lamp = roles[i][0], run = roles[i][1], x = x, z = z, h = 0.0 if i else PI, v = 0.0, lx = x, lz = z, tx = 0.0, tz = 0.0, stars = 0, seen = {}, goal = false, think = 0.0, scan = rng.next() * 6, wx = 0.0, wz = 0.0, got = 0.0})
	for k: Dictionary in ts:
		if not room(k.x, k.z, BODY):
			var c := _cell(k.x, k.z)
			k.x = _cx(c)
			k.z = _cz(c)
	home = _cell(ts[0].x, ts[0].z)
	for k in STARS:
		_add()

## Beide Läufer haben es zu einem neuen Stern gleich weit, und er taucht nie direkt neben jemandem auf. Sonst gewinnt, wer zufällig da steht
func _add() -> void:
	var reach := _way(home)
	var to: Array = ts.map(func(k: Dictionary) -> PackedInt32Array: return _way(_cell(k.x, k.z)))
	var bx := 0.0
	var bz := 0.0
	var most := -INF
	for k in TRIES:
		var x := (rng.next() * 2 - 1) * (W - 0.5)
		var z := (rng.next() * 2 - 1) * (D - 0.5)
		if not room(x, z, 0.45) or reach[_cell(x, z)] >= FAR:
			continue
		var c := _cell(x, z)
		var far: Array = to.map(func(w: PackedInt32Array) -> float: return w[c] * CELL)
		var d: float = (minf(NEAR, far.min()) - NEAR) * 3 - (far.max() - far.min()) * 2
		# Abstand zu den anderen Sternen und nicht mitten in einen Lichtkreis
		for o: Dictionary in stars:
			d -= maxf(0, 2.0 - hyp(o.x - x, o.z - z))
		for o: Dictionary in ts:
			d -= maxf(0, LIGHT - hyp(o.lx - x, o.lz - z))
		if d > most:
			bx = x
			bz = z
			most = d
	stars.append({x = bx, z = bz, id = next_id})
	# Jeder Stern funkelt beim Erscheinen kurz auf, auch im Dunkeln: Beide Teams wissen gleich viel. Bots schauen nicht immer hin
	for k: Dictionary in ts:
		if rng.chance(by(k.run, 0.45, 0.65, 0.8)):
			k.seen[next_id] = ms
	next_id += 1

func _lamp(k: Dictionary, s: Dictionary, dt: float) -> void:
	var id: int = k.lamp
	k.think -= dt
	if k.think > 0:
		return
	k.think = by(id, 0.5, 0.35, 0.22) * (0.7 + rng.next() * 0.6)
	if s.size():
		# Zum Stern leuchten, solange der Läufer noch weit weg ist auch ein Stück Weg
		k.tx = s.x * 0.8 + k.x * 0.2 + rng.gauss(0, by(id, 0.4, 0.25, 0.1))
		k.tz = s.z * 0.8 + k.z * 0.2 + rng.gauss(0, by(id, 0.4, 0.25, 0.1))
	else:
		# Suchen: in Schlangenlinien durch den Keller
		k.scan += by(id, 0.3, 0.42, 0.55)
		k.tz = D * 0.85 * sin(k.scan * 0.61)
		k.tx = W * 0.7 * sin(k.scan * 1.7 + 1)

func _run(k: Dictionary, s: Dictionary, c: int, dt: float) -> Array:
	var dx := 0.0
	var dz := 0.0
	if s.size():
		dx = s.x - k.x
		dz = s.z - k.z
		if hyp(dx, dz) >= 0.7:
			# Bergab auf der Wegekarte, ein paar Felder voraus
			var way := _way(_cell(s.x, s.z))
			var n := c
			for i in 2:
				for o: int in _next(n):
					if way[o] < way[n]:
						n = o
			dx = _cx(n) - k.x
			dz = _cz(n) - k.z
	elif hyp(k.lx - k.x, k.lz - k.z) > 1.2:
		if rng.chance(dt * 3) or not k.goal:
			k.wx = k.lx + rng.gauss(0, 0.5)
			k.wz = k.lz + rng.gauss(0, 0.5)
		k.goal = true
		dx = k.wx - k.x
		dz = k.wz - k.z
	var l := hyp(dx, dz)
	l = l if l else 1.0
	var f: float = by(k.run, 0.74, 0.88, 1.0)
	return [dx / l * f, dz / l * f]

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	for k: Dictionary in ts:
		k.got = maxf(0, k.got - dt)
		# Was jemand im Licht gesehen hat, merkt er sich eine Weile (auch im Licht der anderen)
		for s: Dictionary in stars:
			if ts.any(func(o: Dictionary) -> bool: return hyp(o.lx - s.x, o.lz - s.z) < LIGHT * 0.92):
				k.seen[s.id] = ms
		var c := _cell(k.x, k.z)
		var best := {}
		for s: Dictionary in stars:
			if ms - k.seen.get(s.id, -1e9) < by(k.run, 2500, 5000, 9000) and (best.is_empty() or _way(_cell(s.x, s.z))[c] < _way(_cell(best.x, best.z))[c]):
				best = s
		if bots.has(k.lamp) or k.lamp == k.run:
			_lamp(k, best, dt)
		elif inp[k.lamp][2]:
			k.tx = inp[k.lamp][0] / 0.7 * W
			k.tz = inp[k.lamp][1] / 0.7 * D
		else:
			k.tx = k.lx
			k.tz = k.lz
		var a := clip(k.tx - k.lx, k.tz - k.lz, LIGHT_SPEED * dt)
		k.lx += a[0]
		k.lz += a[1]
		var d: Array = _run(k, best, c, dt) if bots.has(k.run) else clip(inp[k.run][0], -inp[k.run][1])
		k.v = hyp(d[0], d[1])
		if k.v > 0.1:
			k.h = atan2(d[0], d[1])
		k.x += d[0] * SPEED * dt
		k.z += d[1] * SPEED * dt
		# Kisten und Wände: herausschieben
		for b: Array in boxes:
			var qx := clampf(k.x, b[0] - BOX, b[0] + BOX)
			var qz := clampf(k.z, b[1] - BOX, b[1] + BOX)
			var l := hyp(k.x - qx, k.z - qz)
			if l >= BODY:
				continue
			if l < 1e-4:
				k.x += 0.1 if k.x > b[0] else -0.1
			else:
				k.x = qx + (k.x - qx) / l * BODY
				k.z = qz + (k.z - qz) / l * BODY
		k.x = clampf(k.x, -W + BODY, W - BODY)
		k.z = clampf(k.z, -D + BODY, D - BODY)
	# Erst wenn beide gelaufen sind. Kommen beide zugleich an, bekommt ihn der Nähere und nicht, wer hier zuerst dran ist
	for i in range(stars.size() - 1, -1, -1):
		var q: Dictionary = stars[i]
		var far: Array = ts.map(func(k: Dictionary) -> float: return hyp(q.x - k.x, q.z - k.z))
		if ms < duration and far.min() < GRAB:
			var k: Dictionary = ts[far.find(far.min())]
			stars.remove_at(i)
			k.stars += 1
			k.got = 0.3
			_add()

## p: Lampe [x, z, 0, 0, Sterne], Läufer [x, z, Blick, 0 steht / 1 läuft / 2 hat gerade einen Stern, Sterne]. w: je Team Licht x, z, Sterne, dann je Stern Nummer, x, z
func snap() -> Dictionary:
	var p := {}
	var w := []
	for k: Dictionary in ts:
		p[k.lamp] = [r2(k.lx), r2(k.lz), 0, 0, k.stars]
		p[k.run] = [r2(k.x), r2(k.z), r2(k.h), 2 if k.got > 0 else 1 if k.v > 0.1 else 0, k.stars]
		w.append_array([r2(k.lx), r2(k.lz), k.stars])
	for s: Dictionary in stars:
		w.append_array([s.id, r2(s.x), r2(s.z)])
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration

func scores() -> Dictionary:
	var out := {}
	for i in ts.size():
		for id: int in teams[i]:
			out[id] = ts[i].stars
	return out
