class_name DiscoSim
extends Rt
## Rollschuh-Disco: Draußen zieht man eine Leuchtlinie. Zurück auf eigenem Boden gehört einem alles, was sie einrahmt.
## Wer über eine fremde Linie rollt, reißt sie durch. Gefahren wird ganz frei. Der Boden ist innen ein feines Raster aus
## NX mal NZ Punkten, viel feiner als eine Figur, damit die Flächen genau die gefahrene Kurve bekommen.

const NX := 110
const NZ := 196
const A := 0.12
const W := NX * A / 2
const D := NZ * A / 2
const SPEED := 3.7
const TURN := 7.5
const DEAD := 0.15
## So nah kommen sich zwei Gegner, dann prallen sie ab. Zusammenstoßen reißt nie eine Linie
const BUMP := 0.95
const EDGE := 0.17
const BACK := 1.5
## Podest zu Hause: Diesen runden Fleck kann einem niemand nehmen, dort geht es nach einem Riss weiter
const STAGE := 0.95
const FIRST := 1.7
## Podeste je nach Zahl der Spieler. Im Team liegen die beiden nebeneinander
const SPOT := {1: [[0.3, 8.1]], 2: [[0.0, 8.4], [0.0, -8.4]], 3: [[-3.9, 9.3], [3.9, 0.0], [-3.9, -9.3]], 4: [[-3.9, 8.4], [3.9, -8.4], [3.9, 8.4], [-3.9, -8.4]]}
## Die Bots denken gröber: Felder aus GROB mal GROB Punkten
const GROB := 5
const BX := NX / GROB
const BZ := NZ / GROB
enum {GO, OUT}

var t := 0.0
## Läufer: x, z, h (Blick), want, st, t, cell, und für Bots goal, think, plan
var f: Array = []
## Je Punkt: wem er gehört (Seite + 1) und wessen Linie darauf liegt (Spieler + 1)
var land := PackedByteArray()
var line := PackedByteArray()
## Dasselbe noch einmal je Seite: 255, wo sie den Boden hat. So lassen sich ganze Zeilen auf einmal absuchen, und das Bild nimmt es direkt
var masks: Array = []
## Linie jedes Spielers der Reihe nach
var trails: Array = []
var area: Array = []
## Zum Zeichnen: wie oft gerissen und gefüllt, und das letzte Mal [wer, durch wen, x, z] und [wer, x, z, Gewinn, mit wem]
var cuts := 0
var cut := [-1, -1, 0.0, 0.0]
var fills := 0
var fill := [-1, 0.0, 0.0, 0, -1]
var bumps := 0
var bump_t := -9.0
## Steht fest: Podest (Seite + 1), zu welcher Seite ein Spieler gehört, und wo er zu Hause ist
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
		var m := PackedByteArray()
		m.resize(NX * NZ)
		masks.append(m)
	for i in ids.size():
		side.append(0)
		for k in teams.size():
			if ids[i] in teams[k]:
				side[i] = k
	# Im Team steht jedes Team auf einer Seite. ids geht Team für Team durch, also: erst die beiden unten, dann die beiden oben
	var from := rng.whole(0, 3)
	for i in ids.size():
		var q: Array = SPOT[ids.size()][[0, 2, 1, 3][i] if teams.size() == 2 and ids.size() == 4 else (i + from) % ids.size()]
		spots.append(q)
		# Zu dritt liegt einer zwischen den beiden anderen: Er beginnt mit mehr Boden
		var first := FIRST + (1.4 if ids.size() == 3 and q[1] == 0.0 else 0.0)
		for c in NX * NZ:
			var d := hyp(cx(c) - q[0], cz(c) - q[1])
			if d < STAGE:
				stage[c] = side[i] + 1
			if d < first:
				_own(c, c + 1, side[i])
		trails.append(PackedInt32Array())
		f.append({x = 0.0, z = 0.0, h = 0.0, want = 0.0, st = GO, t = 0.0, cell = 0, think = 0.3 + rng.next() * 0.6, plan = [], goal = []})
		_home(i)

func _home(i: int) -> void:
	var q: Dictionary = f[i]
	q.x = spots[i][0]
	q.z = spots[i][1]
	q.h = atan2(-q.x * 0.4, -q.z)
	q.want = q.h
	q.st = GO
	q.t = 0.0
	q.cell = cell_of(q.x, q.z)
	q.plan = []
	q.goal = []

## Punkte a bis b (ohne b) gehören jetzt Seite k, außer fremde Podeste
func _own(a: int, b: int, k: int) -> void:
	for c in range(a, b):
		var was := land[c]
		if was == k + 1 or (stage[c] and stage[c] != k + 1):
			continue
		if was:
			area[was - 1] -= 1
			masks[was - 1][c] = 0
		land[c] = k + 1
		masks[k][c] = 255
		area[k] += 1

## Die Linie ist drei Punkte breit
func _draw_line(i: int, c: int) -> void:
	var x := c % NX
	for zz in range(maxi(0, c / NX - 1), mini(NZ - 1, c / NX + 1) + 1):
		for n in range(zz * NX + maxi(0, x - 1), zz * NX + mini(NX - 1, x + 1) + 1):
			if not line[n]:
				line[n] = i + 1

## Eine Linie ist zu Ende: gerissen (keep < 0) oder geschlossen. Dann gehört auch der Boden darunter Seite keep
func _wipe(i: int, keep := -1) -> void:
	for c in (trails[i] as PackedInt32Array):
		var x := c % NX
		for zz in range(maxi(0, c / NX - 1), mini(NZ - 1, c / NX + 1) + 1):
			var a := zz * NX + maxi(0, x - 1)
			var b := zz * NX + mini(NX - 1, x + 1) + 1
			for n in range(a, b):
				if line[n] == i + 1:
					line[n] = 0
			if keep >= 0:
				_own(a, b, keep)
	trails[i] = PackedInt32Array()

## Linie geschlossen. Alles, was von außen nicht mehr zu erreichen ist, gehört dem Team
func _close(i: int, mate := -1) -> void:
	var k: int = side[i]
	var had: int = area[k]
	var lines: Array = [trails[i]]
	var rest := PackedInt32Array()
	if mate >= 0:
		# Vom Partner zählt nur das Stück bis zum Treffpunkt. Was dahinter liegt, ist weiter seine offene Linie
		var all: PackedInt32Array = trails[mate]
		var n := all.size() - 1
		while n > 0 and not _by(all[n], f[i].cell, 1):
			n -= 1
		rest = all.slice(n + 1)
		trails[mate] = all.slice(0, n + 1)
		lines.append(trails[mate])
	# Hat jemand inzwischen den Boden genommen, auf dem eine Linie begann, hängt ihr Anfang in der Luft
	var was := PackedByteArray()
	if lines.any(func(l: PackedInt32Array) -> bool: return _loose(l, k, PackedByteArray()) > 0):
		was = land.duplicate()
	var long: int = lines.reduce(func(sum: int, l: PackedInt32Array) -> int: return sum + l.size(), 0)
	_wipe(i, k)
	if mate >= 0:
		_wipe(mate, k)
	# Wer nur an seiner Kante entlangstreift, rahmt nichts ein
	if long > 4:
		_fill(k)
		fills += 1
	if was.size():
		_trim(lines, k, was)
	if long > 4:
		fill = [i, r2(f[i].x), r2(f[i].z), area[k] - had, mate]
	if mate >= 0:
		# Was davon schon auf eigenem Boden liegt, ist keine Linie mehr
		var from := 0
		while from < rest.size() and land[rest[from]] == k + 1:
			from += 1
		trails[mate] = rest.slice(from)
		for c in trails[mate]:
			_draw_line(mate, c)

## Liegen zwei Punkte höchstens so weit auseinander?
static func _by(a: int, b: int, far: int) -> bool:
	return absi(a % NX - b % NX) <= far and absi(a / NX - b / NX) <= far

## Wie viele Punkte vom Anfang einer Linie weder an eigenen Boden noch an etwas Eingerahmtes grenzen. on: Boden, der selbst nur Linie ist
func _loose(l: PackedInt32Array, k: int, on: PackedByteArray) -> int:
	for n in l.size():
		var x := l[n] % NX
		var z := l[n] / NX
		for zz in range(maxi(0, z - 2), mini(NZ - 1, z + 2) + 1):
			for c in range(zz * NX + maxi(0, x - 2), zz * NX + mini(NX - 1, x + 2) + 1):
				if land[c] == k + 1 and (on.is_empty() or not on[c]):
					return n
	return l.size()

## Linien, die im Nichts beginnen, rahmen dort nichts ein: Dieses Stück bekommt der Boden zurück, dem es vorher gehörte
func _trim(lines: Array, k: int, was: PackedByteArray) -> void:
	var on := PackedByteArray()
	on.resize(NX * NZ)
	for l: PackedInt32Array in lines:
		_mark(l, on, 1)
	# Vorher schon eigener Boden ist keine bloße Linie
	var o := on.find(1)
	while o >= 0:
		if was[o] == k + 1:
			on[o] = 0
		o = on.find(1, o + 1)
	# Von jeder Linie bleibt das Stück von a bis b
	var a: Array = lines.map(func(l: PackedInt32Array) -> int: return _loose(l, k, on))
	var b: Array = lines.map(func(l: PackedInt32Array) -> int: return l.size())
	for n in lines.size():
		# Hängt die Linie des einen ganz in der Luft, endet auch die des anderen am Treffpunkt im Nichts
		if lines.size() == 2 and a[1 - n] == b[1 - n] and a[n] < b[n]:
			var back: PackedInt32Array = lines[n].duplicate()
			back.reverse()
			b[n] -= _loose(back, k, on)
	var keep := PackedByteArray()
	keep.resize(NX * NZ)
	for n in lines.size():
		_mark(lines[n].slice(a[n], b[n]), keep, 1)
	for n in lines.size():
		on.fill(0)
		_mark(lines[n].slice(0, a[n]), on, 1)
		_mark(lines[n].slice(b[n]), on, 1)
		var c := on.find(1)
		while c >= 0:
			if not keep[c] and land[c] == k + 1 and was[c] != k + 1:
				land[c] = was[c]
				masks[k][c] = 0
				area[k] -= 1
				if was[c]:
					masks[was[c] - 1][c] = 255
					area[was[c] - 1] += 1
			c = on.find(1, c + 1)

## Alle Punkte unter einer Linie
func _mark(l: PackedInt32Array, on: PackedByteArray, v: int) -> void:
	for c in l:
		var x := c % NX
		for zz in range(maxi(0, c / NX - 1), mini(NZ - 1, c / NX + 1) + 1):
			for n in range(zz * NX + maxi(0, x - 1), zz * NX + mini(NX - 1, x + 1) + 1):
				on[n] = v

## Zeile für Zeile die Lücken im Boden von Seite k suchen. Lücken, die über Nachbarzeilen bis zum Rand reichen, sind außen, alle anderen innen
func _fill(k: int) -> void:
	var m: PackedByteArray = masks[k]
	var from := PackedInt32Array()
	var to := PackedInt32Array()
	var root := PackedInt32Array()
	# Lücke 0 ist der Rand
	from.append(0)
	to.append(0)
	root.append(0)
	var up := 1
	for z in NZ:
		var end := (z + 1) * NX
		var c := z * NX
		var row := from.size()
		var u := up
		while c < end:
			var a := m.find(0, c)
			if a < 0 or a >= end:
				break
			var b := m.find(255, a)
			if b < 0 or b > end:
				b = end
			var n := from.size()
			from.append(a)
			to.append(b)
			root.append(0 if z == 0 or z == NZ - 1 or a == z * NX or b == end else n)
			# Mit den Lücken darüber verbinden
			while u < row and to[u] + NX <= a:
				u += 1
			var w := u
			while w < row and from[w] + NX < b:
				var p := n
				while root[p] != p:
					p = root[p]
				var q := w
				while root[q] != q:
					q = root[q]
				if p < q:
					root[q] = p
				else:
					root[p] = q
				w += 1
			c = b
		up = row
	for n in range(1, from.size()):
		var p := n
		while root[p] != p:
			p = root[p]
		root[n] = p
		if p:
			_own(from[n], to[n], k)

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
		var o := line[f[i].cell] - 1
		if f[i].st == GO and o >= 0 and side[o] != side[i] and hyp(f[o].x - f[i].x, f[o].z - f[i].z) > BUMP * 0.6 and land[f[o].cell] != side[o] + 1:
			hit.append([o, i])
	for q: Array in hit:
		if f[q[0]].st == OUT:
			continue
		f[q[0]].st = OUT
		f[q[0]].t = 0.0
		cuts += 1
		cut = [q[0], q[1], r2(f[q[1]].x), r2(f[q[1]].z)]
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
		if not trails[i].size() or trails[i][-1] != c:
			trails[i].append(c)
			_draw_line(i, c)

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

## Gehört das grobe Feld dieser Seite?
func _mine(x: int, z: int, k: int) -> bool:
	return land[(z * GROB + GROB / 2) * NX + x * GROB + GROB / 2] == k + 1

## Nächster eigener Boden von hier aus: [x, z, wie weit]
func _near(i: int, px: float, pz: float) -> Array:
	var k: int = side[i]
	if land[cell_of(px, pz)] == k + 1:
		return [px, pz, 0.0]
	var x := clampi(int((px + W) / A / GROB), 0, BX - 1)
	var z := clampi(int((pz + D) / A / GROB), 0, BZ - 1)
	# In Ringen nach außen suchen
	for r_ in BZ:
		var best := []
		for zz in range(maxi(0, z - r_), mini(BZ - 1, z + r_) + 1):
			var edge := absi(zz - z) == r_
			var xx := maxi(0, x - r_) if edge or x - r_ >= 0 else x + r_
			while xx <= mini(BX - 1, x + r_):
				if _mine(xx, zz, k):
					var ax := (xx + 0.5) * GROB * A - W
					var az := (zz + 0.5) * GROB * A - D
					var d := hyp(ax - px, az - pz)
					if best.is_empty() or d < best[2]:
						best = [ax, az, d]
				xx += 1 if edge or xx == x + r_ else 2 * r_
		if best.size():
			return best
	return [spots[i][0], spots[i][1], hyp(spots[i][0] - px, spots[i][1] - pz)]

func _bot(i: int, dt: float) -> void:
	var q: Dictionary = f[i]
	var id: int = ids[i]
	q.think -= dt
	if q.think <= 0:
		q.think = by(id, 0.34, 0.2, 0.12) * (0.8 + rng.next() * 0.4)
		_decide(i)
	# Der nächste Punkt des Plans, danach auf dem kürzesten Weg nach Hause
	while q.plan.size() and hyp(q.x - q.plan[0][0], q.z - q.plan[0][1]) < 0.65:
		q.plan.pop_front()
	var to: Array = q.goal
	if to.is_empty():
		to = q.plan[0] if q.plan.size() else _near(i, q.x, q.z) if trails[i].size() else spots[i]
	var dx: float = to[0] - q.x
	var dz: float = to[1] - q.z
	if hyp(dx, dz) > 0.2:
		q.want = atan2(dx, dz)

func _decide(i: int) -> void:
	var q: Dictionary = f[i]
	var id: int = ids[i]
	q.goal = []
	var home: float = _near(i, q.x, q.z)[2]
	var out: bool = trails[i].size() > 0
	# Kommt jemand der eigenen Linie zu nahe, geht es heim
	if out:
		var close := INF
		for j in f.size():
			if side[j] == side[i] or f[j].st == OUT:
				continue
			for n in range(0, trails[i].size(), 9):
				var c: int = trails[i][n]
				close = minf(close, hyp(f[j].x - cx(c), f[j].z - cz(c)))
		if close < home * by(id, 0.5, 0.9, 1.0) + by(id, 0.0, 0.6, 1.2):
			q.plan = []
	# Liegt eine fremde Linie nah genug, und der andere ist weiter von zu Hause weg: durchreißen
	var best := INF
	for j in f.size():
		if side[j] == side[i] or f[j].st == OUT or trails[j].size() < 14:
			continue
		var safe: float = _near(j, f[j].x, f[j].z)[2]
		for n in range(0, trails[j].size() - 6, 4):
			var c: int = trails[j][n]
			var d := hyp(q.x - cx(c), q.z - cz(c))
			if d < best and d < safe * by(id, 0.8, 0.95, 1.05) and d < by(id, 1.8, 3.6, 5.4):
				best = d
				q.goal = [cx(c), cz(c)]
	if q.goal.size():
		if not rng.chance(by(id, 0.35, 0.7, 0.95)):
			q.goal = []
		return
	if not out and not q.plan.size() and rng.chance(by(id, 0.45, 0.7, 0.95)):
		_plan(i)

## Eine Schleife planen: in irgendeine Richtung hinaus, im Bogen zur Seite, zurück. Von mehreren die mit dem meisten Gewinn je Schritt
func _plan(i: int) -> void:
	var q: Dictionary = f[i]
	var id: int = ids[i]
	var most := 0.0
	var k: int = side[i]
	for n in by(id, 5, 8, 12) as int:
		var h := rng.next() * TAU
		var dx := sin(h)
		var dz := cos(h)
		# Von hier aus geradeaus bis zum Rand des eigenen Bodens
		var x: float = q.x
		var z: float = q.z
		var walk := 0.0
		while absf(x) < W and absf(z) < D and land[cell_of(x, z)] == k + 1:
			x += dx * 0.5
			z += dz * 0.5
			walk += 0.5
		if absf(x) > W - 0.4 or absf(z) > D - 0.4:
			continue
		var deep: float = 1.2 + rng.next() * by(id, 1.4, 2.6, 3.8)
		var wide: float = (1.2 + rng.next() * by(id, 2.0, 3.2, 4.4)) * (1 if rng.chance(0.5) else -1)
		var ax := clampf(x + dx * deep, 0.5 - W, W - 0.5)
		var az := clampf(z + dz * deep, 0.5 - D, D - 0.5)
		var bx := clampf(ax + dz * wide, 0.5 - W, W - 0.5)
		var bz := clampf(az - dx * wide, 0.5 - D, D - 0.5)
		var back := _near(i, bx, bz)
		# Was brächte es? An Stichproben zwischen den vier Ecken
		var gain := 0.0
		for u: float in [0.1, 0.3, 0.5, 0.7, 0.9]:
			for v: float in [0.1, 0.3, 0.5, 0.7, 0.9]:
				var l := land[cell_of(lerpf(lerpf(x, ax, u), lerpf(back[0], bx, u), v), lerpf(lerpf(z, az, u), lerpf(back[1], bz, u), v))]
				gain += 0.0 if l == k + 1 else 1.0 if l == 0 else 1.25
		var one := hyp(ax - x, az - z)
		var two := hyp(bx - ax, bz - az)
		gain *= (one + back[2]) / 2 * (two + hyp(back[0] - x, back[1] - z)) / 2 / 25
		var long: float = walk * 0.6 + one + two + back[2]
		var risk := 0.0
		for j in f.size():
			if j == i or f[j].st == OUT:
				continue
			var d := minf(hyp(f[j].x - ax, f[j].z - az), hyp(f[j].x - bx, f[j].z - bz))
			if side[j] == side[i]:
				risk += 0.15 if d < 3 else 0.0
			elif d < long * 0.6:
				risk += by(id, 0.1, 0.25, 0.4)
		var v: float = gain / (long + 1.2) * (1 - minf(0.9, risk)) * (0.8 + rng.next() * by(id, 0.8, 0.4, 0.2))
		if v > most:
			most = v
			# Die Ecken rund fahren
			q.plan = [[x, z], [lerpf(x, ax, 0.75), lerpf(z, az, 0.75)], [lerpf(ax, bx, 0.3), lerpf(az, bz, 0.3)], [lerpf(ax, bx, 0.8), lerpf(az, bz, 0.8)], [lerpf(bx, back[0], 0.3), lerpf(bz, back[1], 0.3)]]

# ---------- Stand ----------

## Anteil des Bodens in Prozent
func percent(k: int) -> float:
	return r(area[k] * 1000.0 / (NX * NZ)) / 10

## p: x, z, Blick, Zustand, Länge der Linie. w: gerissen, gefüllt, geprallt, danach die Fläche je Seite in Prozent. Den Boden liest das Spiel direkt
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
