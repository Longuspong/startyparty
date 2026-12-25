class_name PassSim
extends Rt
## Rüber damit!, Regeln wie src/minigames/rt/passSim.ts: Eigene Form nach vorn herausziehen, den Rest in die Kisten der Nachbarn werfen.
## Jedes Teil ist eine Kugel, die Form ist nur Optik.

const W := 1.7
const D := 1.15
const H := 1.3
const R := 0.45
const COVER := 0.5
const G := 16.0
const MOST := 34
const IDS := 64
const REST := 0.008
const GRIP := 0.7

## Je Spieler {items, bag, next, uid, count, seq, think}.
## Teil: {id, shape, from (0 = von oben, 1 = vom linken Nachbarn, 2 = vom rechten), out, x, y, z, vx, vy, vz, cov}
var ps: Array = []

func rate() -> int:
	return 30

## 1/256 genau, darin stecken Teil und Richtung
func grain() -> float:
	return 1 / 256.0

func start() -> void:
	for id: int in ids:
		ps.append({items = [], bag = [], next = 0.2, uid = 0, count = 0, seq = 0, think = 1 + rng.next()})

## Liegt etwas auf diesem Teil? Dann kommt man nicht heran
static func covered(i: Dictionary, all: Array) -> bool:
	for o: Dictionary in all:
		var dy: float = o.y - i.y
		if dy > R * 0.7 and dy < R * 3 and not o.out and hyp(o.x - i.x, o.z - i.z) < R * 1.3:
			return true
	return false

func neighbor(i: int, dir: int) -> int:
	return (i + (1 if dir else ids.size() - 1)) % ids.size()

static func slide(items: Array, dt: float) -> void:
	const SUB := 2
	var h := dt / SUB
	var n := items.size()
	for s in SUB:
		var xs := PackedFloat64Array()
		var ys := PackedFloat64Array()
		var zs := PackedFloat64Array()
		var on := PackedByteArray()
		on.resize(n)
		var inside := PackedInt32Array()
		for i in n:
			var b: Dictionary = items[i]
			b.vy -= G * h
			xs.append(b.x + b.vx * h)
			ys.append(b.y + b.vy * h)
			zs.append(b.z + b.vz * h)
			if not b.out:
				inside.append(i)
		# Nur Paare, die sich gleich berühren könnten
		var pairs := PackedInt32Array()
		for p in inside.size():
			var i := inside[p]
			for q in range(p + 1, inside.size()):
				var j := inside[q]
				if absf(ys[j] - ys[i]) < 1.5 and absf(xs[j] - xs[i]) < 1.5:
					pairs.append(i)
					pairs.append(j)
		for it in 6:
			for p in range(0, pairs.size(), 2):
				var i := pairs[p]
				var j := pairs[p + 1]
				var dx := xs[j] - xs[i]
				var dy := ys[j] - ys[i]
				var dz := zs[j] - zs[i]
				var d2 := dx * dx + dy * dy + dz * dz
				if d2 >= 4 * R * R:
					continue
				var d := sqrt(d2)
				d = d if d else 0.001
				var k := (2 * R - d) / d / 2
				xs[i] -= dx * k
				ys[i] -= dy * k
				zs[i] -= dz * k
				xs[j] += dx * k
				ys[j] += dy * k
				zs[j] += dz * k
				on[i] = 1
				on[j] = 1
			for i in inside:
				# Unterhalb des Rands halten die Wände, darüber kann ein Teil hinausrollen
				if ys[i] < H:
					if absf(xs[i]) > W - R:
						xs[i] += (signf(xs[i]) * (W - R) - xs[i]) * 0.5
					if absf(zs[i]) > D - R:
						zs[i] += (signf(zs[i]) * (D - R) - zs[i]) * 0.5
				if ys[i] < R:
					ys[i] = R
					on[i] = 1
		for i in n:
			var b: Dictionary = items[i]
			var dx: float = xs[i] - b.x
			var dy: float = ys[i] - b.y
			var dz: float = zs[i] - b.z
			if on[i] and sqrt(dx * dx + dy * dy + dz * dz) < REST:
				# Fast in Ruhe: liegen lassen, sonst zittert der Stapel
				b.vx = 0.0
				b.vy = 0.0
				b.vz = 0.0
				continue
			b.x = xs[i]
			b.y = ys[i]
			b.z = zs[i]
			var f := GRIP if on[i] else 1.0
			# Beim Auseinanderdrücken darf kein Schwung nach oben entstehen
			b.vx = clampf(dx / h, -4, 4) * f
			b.vy = minf(0.4 if on[i] else 3.0, dy / h)
			b.vz = clampf(dz / h, -4, 4) * f
			if not b.out and b.y > H * 0.8 and (absf(b.x) > W or absf(b.z) > D):
				# Über den Rand: verloren
				b.out = true
				b.vx += signf(b.x) * 1.6 if absf(b.x) > W else 0.0
				b.vz += signf(b.z) * 1.6 if absf(b.z) > D else 0.0

func _add(i: int, shape: int, from: int) -> void:
	var p: Dictionary = ps[i]
	if p.items.size() >= MOST:
		return
	p.uid = (p.uid + 1) % IDS
	while p.items.any(func(o: Dictionary) -> bool: return o.id == p.uid):
		p.uid = (p.uid + 1) % IDS
	var side := -1.0 if from == 1 else 1.0
	var b := {id = p.uid, shape = shape, from = from, out = false, x = 0.0, y = 3.0 if from else 4.4, z = 0.0, vx = 0.0, vy = 0.0, vz = 0.0, cov = 0.0}
	b.x = side * (W - R) if from else (rng.next() - 0.5) * 2 * (W - R - 0.1)
	b.z = (rng.next() - 0.5) * 2 * (D - R - 0.1)
	if from:
		b.vx = -side * (1 + rng.next() * 2)
	p.items.append(b)

## Beutel statt reinem Zufall: Alle bekommen gleich oft die eigene Form
func _draw(i: int) -> int:
	var p: Dictionary = ps[i]
	if p.bag.is_empty():
		var others := range(ids.size()).filter(func(k: int) -> bool: return k != i)
		p.bag = rng.shuffle([i, i, i] + range(6).map(func(k: int) -> int: return others[k % others.size()]))
	return p.bag.pop_back()

## dir: 0 = links, 1 = rechts, 2 = einsammeln
func _act(i: int, id: int, dir: int) -> void:
	var p: Dictionary = ps[i]
	for k in p.items.size():
		var b: Dictionary = p.items[k]
		if b.id != id:
			continue
		if b.out or b.cov > COVER or (dir == 2 and b.shape != i):
			return
		if dir == 2:
			p.count += 1
		else:
			_add(neighbor(i, dir), b.shape, 1 if dir == 1 else 2)
		p.items.remove_at(k)
		return

func _bot(i: int) -> void:
	var p: Dictionary = ps[i]
	var id: int = ids[i]
	p.think = by(id, 1.7, 1.15, 0.8) * (0.6 + rng.next() * 0.8)
	var free: Array = p.items.filter(func(o: Dictionary) -> bool: return not o.out and o.y < H + 0.8 and not covered(o, p.items))
	if free.is_empty():
		return
	for o: Dictionary in free:
		if o.shape == i:
			_act(i, o.id, 2)
			return
	var o: Dictionary = rng.pick(free)
	var safe := [0, 1].filter(func(d: int) -> bool: return neighbor(i, d) != o.shape)
	_act(i, o.id, rng.pick(safe) if safe.size() and rng.chance(by(id, 0.5, 0.8, 0.97)) else rng.pick([0, 1]))

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	var every := 1.3 - 0.5 * minf(1, ms / duration)
	for i in ps.size():
		var p: Dictionary = ps[i]
		p.next -= dt
		if p.next <= 0:
			p.next += every
			_add(i, _draw(i), 0)
		slide(p.items, dt)
		p.items = p.items.filter(func(b: Dictionary) -> bool: return b.y > -3)
		for b: Dictionary in p.items:
			b.cov = b.cov + dt if covered(b, p.items) else 0.0
	# Reihenfolge wechselt, damit bei gleichzeitigen Aktionen niemand immer zuerst drankommt
	var n := ids.size()
	var first := int(ms / 33) % n
	for k in n:
		var i := (first + k) % n
		var p: Dictionary = ps[i]
		if bots.has(ids[i]):
			p.think -= dt
			if p.think <= 0:
				_bot(i)
			continue
		var q: Array = inp[ids[i]]
		var seq := int(r(q[1] * 32)) if q[2] else 0
		if seq < 1 or seq > 15 or seq == p.seq:
			continue
		p.seq = seq
		var code := int(r(q[0] * 256)) - 1
		if code >= 0 and code < IDS * 3:
			_act(i, code / 3, code % 3)

## w je Spieler: Zahl der Teile, dann je Teil: Nummer, Form, Herkunft, draußen, x, y, z
func snap() -> Dictionary:
	var p := {}
	var w := []
	for i in ps.size():
		p[ids[i]] = [ps[i].count, ps[i].seq, 0, 0, 0]
		w.append(ps[i].items.size())
		for b: Dictionary in ps[i].items:
			w.append_array([b.id, b.shape, b.from, 1 if b.out else 0, b.x, b.y, b.z])
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration

func scores() -> Dictionary:
	var out := {}
	for i in ps.size():
		out[ids[i]] = ps[i].count
	return out
