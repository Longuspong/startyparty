class_name DiscoSim
extends Rt
## Rollschuh-Disco: Draußen zieht man eine Leuchtlinie. Zurück auf eigenem Boden gehört einem alles, was sie einrahmt.
## Wer über eine fremde Linie rollt, reißt sie durch. Der Boden ist ein Raster aus NX mal NZ Platten.

const NX := 22
const NZ := 39
const A := 0.6
const W := NX * A / 2
const D := NZ * A / 2
const SPEED := 3.7
const TURN := 7.5
const DEAD := 0.15
## So nah kommen sich zwei Gegner, dann prallen sie ab. Zusammenstoßen reißt nie eine Linie
const BUMP := 0.95
const EDGE := 0.35
const BACK := 1.5
## Podest zu Hause: Diese Platten kann einem niemand nehmen, dort geht es nach einem Riss weiter
const STAGE := 1
const FIRST := 2
## Podeste (Spalte, Zeile) je nach Zahl der Spieler. Im Team liegen die beiden nebeneinander
const SPOT := {1: [[11, 33]], 2: [[11, 33], [10, 5]], 3: [[4, 35], [13, 19], [4, 3]], 4: [[4, 33], [17, 5], [17, 33], [4, 5]]}
enum {GO, OUT}

var t := 0.0
## Läufer: x, z, h (Blick), want, st, t, cell, und für Bots goal, think, plan
var f: Array = []
## Je Platte: wem sie gehört (Seite + 1) und wessen Linie darauf liegt (Spieler + 1)
var land := PackedByteArray()
var line := PackedByteArray()
## Linie jedes Spielers der Reihe nach
var trails: Array = []
var area: Array = []
## Zum Zeichnen: wie oft gerissen und gefüllt, und das letzte Mal [wer, durch wen, Platte] und [wer, Platte, Gewinn, mit wem]
var cuts := 0
var cut := [-1, -1, 0]
var fills := 0
var fill := [-1, 0, 0, -1]
var bumps := 0
var bump_t := -9.0
## Steht fest: Podest (Seite + 1) und zu welcher Seite ein Spieler gehört
var stage := PackedByteArray()
var side: Array = []
var spots: Array = []

func rate() -> int:
	return 30
func fixed() -> Array:
	return ["stage", "side", "spots"]

static func cell_of(x: float, z: float) -> int:
	return clampi(int(floorf((z + D) / A)), 0, NZ - 1) * NX + clampi(int(floorf((x + W) / A)), 0, NX - 1)
static func cx(c: int) -> float:
	return (c % NX + 0.5) * A - W
static func cz(c: int) -> float:
	return (c / NX + 0.5) * A - D

func start() -> void:
	land.resize(NX * NZ)
	line.resize(NX * NZ)
	stage.resize(NX * NZ)
	for k in teams.size():
		area.append(0)
	for i in ids.size():
		side.append(0)
		for k in teams.size():
			if ids[i] in teams[k]:
				side[i] = k
	# Im Team steht jedes Team auf einer Seite. ids geht Team für Team durch, also: erst die beiden unten, dann die beiden oben
	var from := rng.whole(0, 3)
	for i in ids.size():
		var q: Array = SPOT[ids.size()][[0, 2, 1, 3][i] if teams.size() == 2 and ids.size() == 4 else (i + from) % ids.size()]
		spots.append(q[1] * NX + q[0])
		# Zu dritt liegt einer zwischen den beiden anderen: Er beginnt mit mehr Boden
		var first := FIRST + (1 if ids.size() == 3 and q[1] == 19 else 0)
		for x in range(-first, first + 1):
			for z in range(-first, first + 1):
				var c: int = (q[1] + z) * NX + q[0] + x
				_own(c, side[i])
				if absi(x) <= STAGE and absi(z) <= STAGE:
					stage[c] = side[i] + 1
		trails.append(PackedInt32Array())
		f.append({x = 0.0, z = 0.0, h = 0.0, want = 0.0, st = GO, t = 0.0, cell = 0, think = 0.3 + rng.next() * 0.6, plan = [], goal = -1})
		_home(i)

func _home(i: int) -> void:
	var q: Dictionary = f[i]
	q.x = cx(spots[i])
	q.z = cz(spots[i])
	q.h = atan2(-q.x * 0.4, -q.z)
	q.want = q.h
	q.st = GO
	q.t = 0.0
	q.cell = spots[i]
	q.plan = []
	q.goal = -1

func _own(c: int, k: int) -> void:
	if land[c] == k + 1 or (stage[c] and stage[c] != k + 1):
		return
	if land[c]:
		area[land[c] - 1] -= 1
	land[c] = k + 1
	area[k] += 1

## Eine Linie ist zu Ende: gerissen oder geschlossen
func _wipe(i: int) -> void:
	for c in (trails[i] as PackedInt32Array):
		if line[c] == i + 1:
			line[c] = 0
	trails[i] = PackedInt32Array()

## Linie geschlossen. Alles, was von außen nicht mehr zu erreichen ist, gehört dem Team
func _close(i: int, mate := -1) -> void:
	var k: int = side[i]
	var had: int = area[k]
	for j: int in ([i] if mate < 0 else [i, mate]):
		for c in (trails[j] as PackedInt32Array):
			_own(c, k)
		_wipe(j)
	var out := PackedByteArray()
	out.resize(NX * NZ)
	var todo := PackedInt32Array()
	for x in NX:
		todo.append(x)
		todo.append((NZ - 1) * NX + x)
	for z in NZ:
		todo.append(z * NX)
		todo.append(z * NX + NX - 1)
	var n := todo.size()
	while n:
		n -= 1
		var c := todo[n]
		todo.resize(n)
		if out[c] or land[c] == k + 1:
			continue
		out[c] = 1
		var x := c % NX
		if x > 0 and not out[c - 1]:
			todo.append(c - 1)
		if x < NX - 1 and not out[c + 1]:
			todo.append(c + 1)
		if c >= NX and not out[c - NX]:
			todo.append(c - NX)
		if c < NX * (NZ - 1) and not out[c + NX]:
			todo.append(c + NX)
		n = todo.size()
	for c in out.size():
		if not out[c]:
			_own(c, k)
	fills += 1
	fill = [i, f[i].cell, area[k] - had, mate]

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if t * 1000 >= duration:
		return
	t += dt
	for i in f.size():
		var q: Dictionary = f[i]
		q.t += dt
		if q.st == OUT:
			if q.t >= BACK:
				_home(i)
			continue
		if bots.has(ids[i]):
			_bot(i, dt)
		else:
			var p: Array = inp[ids[i]]
			if hyp(p[0], p[1]) > DEAD:
				q.want = atan2(p[0], -p[1])
		q.h += clampf(bend(q.want - q.h), -TURN * dt, TURN * dt)
		q.x += sin(q.h) * SPEED * dt
		q.z += cos(q.h) * SPEED * dt
	for i in f.size():
		for j in range(i + 1, f.size()):
			_bounce(f[i], f[j], side[i] == side[j])
	var hit := []
	for i in f.size():
		var q: Dictionary = f[i]
		if q.st == OUT:
			continue
		q.x = clampf(q.x, EDGE - W, W - EDGE)
		q.z = clampf(q.z, EDGE - D, D - EDGE)
		q.cell = cell_of(q.x, q.z)
	# Erst schauen, wer wessen Linie trifft, dann alles auf einmal: So ist niemand im Vorteil, weil er zuerst gerechnet wird
	for i in f.size():
		var c: int = f[i].cell
		var o := line[c] - 1
		if f[i].st == GO and o >= 0 and side[o] != side[i] and f[o].cell != c and land[f[o].cell] != side[o] + 1:
			hit.append([o, i])
	for q: Array in hit:
		if f[q[0]].st == OUT:
			continue
		f[q[0]].st = OUT
		f[q[0]].t = 0.0
		cuts += 1
		cut = [q[0], q[1], f[q[1]].cell]
		_wipe(q[0])
	for i in f.size():
		var q: Dictionary = f[i]
		if q.st == OUT:
			continue
		var c: int = q.cell
		if land[c] == side[i] + 1:
			if trails[i].size():
				_close(i)
			continue
		var o := line[c] - 1
		if o >= 0 and o != i and side[o] == side[i]:
			# Die beiden eines Teams treffen sich draußen: Ihre Linien gehören zusammen
			trails[i].append(c)
			_close(i, o)
			continue
		if o != i and (not trails[i].size() or trails[i][-1] != c):
			trails[i].append(c)
			if o < 0:
				line[c] = i + 1

func _bounce(a: Dictionary, b: Dictionary, mates: bool) -> void:
	if a.st == OUT or b.st == OUT or mates:
		return
	var dx: float = b.x - a.x
	var dz: float = b.z - a.z
	var d := hyp(dx, dz)
	if d >= BUMP:
		return
	if d < 0.01:
		dx = 1.0
		d = 1.0
	var k := (BUMP - minf(d, BUMP)) / 2 / d
	a.x -= dx * k
	a.z -= dz * k
	b.x += dx * k
	b.z += dz * k
	if t - bump_t > 0.5:
		bumps += 1
	bump_t = t

# ---------- Bots ----------

static func _far(a: int, b: int) -> float:
	return hyp(a % NX - b % NX, a / NX - b / NX)

## Nächste eigene Platte
func _near(i: int, c: int) -> int:
	var k: int = side[i] + 1
	if land[c] == k:
		return c
	var x := c % NX
	var z := c / NX
	# In Ringen nach außen suchen
	for r_ in range(1, NZ):
		var best := -1
		var most := INF
		for zz in range(maxi(0, z - r_), mini(NZ - 1, z + r_) + 1):
			var edge := absi(zz - z) == r_
			var xx := maxi(0, x - r_) if edge or x - r_ >= 0 else x + r_
			while xx <= mini(NX - 1, x + r_):
				if land[zz * NX + xx] == k:
					var d := hyp(xx - x, zz - z)
					if d < most:
						most = d
						best = zz * NX + xx
				xx += 1 if edge or xx == x + r_ else 2 * r_
		if best >= 0:
			return best
	return spots[i]

func _bot(i: int, dt: float) -> void:
	var q: Dictionary = f[i]
	var id: int = ids[i]
	q.think -= dt
	if q.think <= 0:
		q.think = by(id, 0.34, 0.2, 0.12) * (0.8 + rng.next() * 0.4)
		_decide(i)
	# Der nächste Punkt des Plans, danach auf dem kürzesten Weg nach Hause
	while q.plan.size() and _far(q.cell, q.plan[0]) < 1.1:
		q.plan.pop_front()
	var to: int = q.goal
	if to < 0:
		to = q.plan[0] if q.plan.size() else _near(i, q.cell) if trails[i].size() else spots[i]
	var dx := cx(to) - q.x as float
	var dz := cz(to) - q.z as float
	if hyp(dx, dz) > 0.2:
		q.want = atan2(dx, dz)

func _decide(i: int) -> void:
	var q: Dictionary = f[i]
	var id: int = ids[i]
	q.goal = -1
	var home := _far(q.cell, _near(i, q.cell))
	var out: bool = trails[i].size() > 0
	# Kommt jemand der eigenen Linie zu nahe, geht es heim
	if out:
		var close := INF
		for j in f.size():
			if side[j] == side[i] or f[j].st == OUT:
				continue
			for n in range(0, trails[i].size(), 2):
				close = minf(close, _far(f[j].cell, trails[i][n]))
		if close < home * by(id, 0.5, 0.9, 1.0) + by(id, 0.0, 1.0, 2.0):
			q.plan = []
	# Liegt eine fremde Linie nah genug, und der andere ist weiter von zu Hause weg: durchreißen
	var best := INF
	for j in f.size():
		if side[j] == side[i] or f[j].st == OUT or trails[j].size() < 3:
			continue
		var safe := _far(f[j].cell, _near(j, f[j].cell))
		for n in range(0, trails[j].size() - 1):
			var d := _far(q.cell, trails[j][n])
			if d < best and d < safe * by(id, 0.8, 0.95, 1.05) and d < by(id, 3.0, 6.0, 9.0):
				best = d
				q.goal = trails[j][n]
	if q.goal >= 0:
		if not rng.chance(by(id, 0.35, 0.7, 0.95)):
			q.goal = -1
		return
	if not out and not q.plan.size() and rng.chance(by(id, 0.45, 0.7, 0.95)):
		_plan(i)

## Eine Schleife planen: hinaus, zur Seite, zurück. Von mehreren die mit dem meisten Gewinn je Schritt
func _plan(i: int) -> void:
	var q: Dictionary = f[i]
	var id: int = ids[i]
	var most := 0.0
	var k: int = side[i] + 1
	for n in by(id, 5, 8, 12) as int:
		var way: Array = [[1, 0], [-1, 0], [0, 1], [0, -1]][rng.whole(0, 3)]
		# Von hier aus geradeaus bis zum Rand des eigenen Bodens
		var x: int = q.cell % NX
		var z: int = q.cell / NX
		var off := rng.whole(-3, 3)
		x = clampi(x + way[1] * off, 0, NX - 1)
		z = clampi(z + way[0] * off, 0, NZ - 1)
		var walk := absi(off)
		while x >= 0 and x < NX and z >= 0 and z < NZ and land[z * NX + x] == k:
			x += way[0]
			z += way[1]
			walk += 1
		var deep := rng.whole(2, by(id, 4, 6, 8))
		var wide := rng.whole(2, by(id, 5, 7, 9)) * (1 if rng.chance(0.5) else -1)
		var ax := clampi(x + way[0] * deep, 0, NX - 1)
		var az := clampi(z + way[1] * deep, 0, NZ - 1)
		var bx := clampi(ax + way[1] * wide, 0, NX - 1)
		var bz := clampi(az + way[0] * wide, 0, NZ - 1)
		if x < 0 or x >= NX or z < 0 or z >= NZ:
			continue
		var gain := 0.0
		for zz in range(mini(z, bz), maxi(z, bz) + 1):
			for xx in range(mini(x, bx), maxi(x, bx) + 1):
				var l := land[zz * NX + xx]
				gain += 0.0 if l == k else 1.0 if l == 0 else 1.25
		var end := bz * NX + bx
		var long := walk * 0.6 + absi(ax - x) + absi(az - z) + absi(bx - ax) + absi(bz - az) + _far(end, _near(i, end))
		var risk := 0.0
		for j in f.size():
			if j == i or f[j].st == OUT:
				continue
			var d := minf(_far(f[j].cell, az * NX + ax), _far(f[j].cell, end))
			if side[j] == side[i]:
				risk += 0.15 if d < 5 else 0.0
			elif d < long * 0.6:
				risk += by(id, 0.1, 0.25, 0.4)
		var v: float = gain / (long + 2) * (1 - minf(0.9, risk)) * (0.8 + rng.next() * by(id, 0.8, 0.4, 0.2))
		if v > most:
			most = v
			q.plan = [z * NX + x, az * NX + ax, end]

# ---------- Stand ----------

## Anteil des Bodens in Prozent
func percent(k: int) -> float:
	return r(area[k] * 1000.0 / (NX * NZ)) / 10

## p: x, z, Blick, Zustand, Länge der Linie. w: gerissen, gefüllt, geprallt, danach die Fläche je Seite in Prozent. Boden und Linien liest das Spiel direkt
func snap() -> Dictionary:
	var p := {}
	for i in ids.size():
		p[ids[i]] = [r2(f[i].x), r2(f[i].z), r2(f[i].h), f[i].st, trails[i].size()]
	var w := [cuts, fills, bumps]
	for k in area.size():
		w.append(percent(k))
	return {p = p, w = w}

func done() -> bool:
	return t * 1000 >= duration

func scores() -> Dictionary:
	var out := {}
	for i in ids.size():
		out[ids[i]] = percent(side[i])
	return out
