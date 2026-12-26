class_name PassSim
extends Rt
## Rüber damit!: Eigene Form nach vorn herausziehen, den Rest in die Kisten der Nachbarn werfen.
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

## Dasselbe für alle Teile einer Kiste auf einmal
static func covers(all: Array) -> PackedByteArray:
	var n := all.size()
	var xs := PackedFloat64Array()
	var ys := PackedFloat64Array()
	var zs := PackedFloat64Array()
	xs.resize(n)
	ys.resize(n)
	zs.resize(n)
	for i in n:
		var o: Dictionary = all[i]
		xs[i] = o.x
		# Was draußen liegt, verdeckt nichts
		ys[i] = o.y if not o.out else -INF
		zs[i] = o.z
	var out := PackedByteArray()
	out.resize(n)
	for i in n:
		var x := xs[i]
		var y: float = all[i].y
		var z := zs[i]
		for j in n:
			var dy := ys[j] - y
			if dy > R * 0.7 and dy < R * 3 and hyp(xs[j] - x, zs[j] - z) < R * 1.3:
				out[i] = 1
				break
	return out

func neighbor(i: int, dir: int) -> int:
	return (i + (1 if dir else ids.size() - 1)) % ids.size()

## Teile fallen und stapeln sich. Läuft je Kiste 30-mal in der Sekunde, deshalb liegen die Zahlen hier in flachen Listen
static func slide(items: Array, dt: float) -> void:
	const SUB := 2
	const TOUCH := 4 * R * R
	const NEAR := 2 * R + 0.3
	var h := dt / SUB
	var n := items.size()
	# Lage, Schwung und neue Lage
	var px := PackedFloat64Array()
	px.resize(n)
	var py := px.duplicate()
	var pz := px.duplicate()
	var vx := px.duplicate()
	var vy := px.duplicate()
	var vz := px.duplicate()
	var xs := px.duplicate()
	var ys := px.duplicate()
	var zs := px.duplicate()
	var gone := PackedByteArray()
	gone.resize(n)
	for i in n:
		var b: Dictionary = items[i]
		px[i] = b.x
		py[i] = b.y
		pz[i] = b.z
		vx[i] = b.vx
		vy[i] = b.vy
		vz[i] = b.vz
		gone[i] = 1 if b.out else 0
	for s in SUB:
		var on := PackedByteArray()
		on.resize(n)
		var inside := PackedInt32Array()
		for i in n:
			vy[i] -= G * h
			xs[i] = px[i] + vx[i] * h
			ys[i] = py[i] + vy[i] * h
			zs[i] = pz[i] + vz[i] * h
			if not gone[i]:
				inside.append(i)
		# Nur Paare, die sich gleich berühren könnten
		var left := PackedInt32Array()
		var right := PackedInt32Array()
		for p in inside.size():
			var i := inside[p]
			var x := xs[i]
			var y := ys[i]
			var z := zs[i]
			for q in range(p + 1, inside.size()):
				var j := inside[q]
				if absf(ys[j] - y) < NEAR and absf(xs[j] - x) < NEAR and absf(zs[j] - z) < NEAR:
					left.append(i)
					right.append(j)
		var pairs := left.size()
		for it in 6:
			for p in pairs:
				var i := left[p]
				var j := right[p]
				var dx := xs[j] - xs[i]
				var dy := ys[j] - ys[i]
				var dz := zs[j] - zs[i]
				var d2 := dx * dx + dy * dy + dz * dz
				if d2 >= TOUCH:
					continue
				var d := sqrt(d2)
				d = d if d else 0.001
				var k := (2 * R - d) / d / 2
				dx *= k
				dy *= k
				dz *= k
				xs[i] -= dx
				ys[i] -= dy
				zs[i] -= dz
				xs[j] += dx
				ys[j] += dy
				zs[j] += dz
				on[i] = 1
				on[j] = 1
			for i in inside:
				# Unterhalb des Rands halten die Wände, darüber kann ein Teil hinausrollen
				var y := ys[i]
				if y < H:
					var x := xs[i]
					if absf(x) > W - R:
						xs[i] = x + (signf(x) * (W - R) - x) * 0.5
					var z := zs[i]
					if absf(z) > D - R:
						zs[i] = z + (signf(z) * (D - R) - z) * 0.5
				if y < R:
					ys[i] = R
					on[i] = 1
		for i in n:
			var dx := xs[i] - px[i]
			var dy := ys[i] - py[i]
			var dz := zs[i] - pz[i]
			if on[i] and sqrt(dx * dx + dy * dy + dz * dz) < REST:
				# Fast in Ruhe: liegen lassen, sonst zittert der Stapel
				vx[i] = 0.0
				vy[i] = 0.0
				vz[i] = 0.0
				continue
			var x := xs[i]
			var z := zs[i]
			px[i] = x
			py[i] = ys[i]
			pz[i] = z
			var f := GRIP if on[i] else 1.0
			# Beim Auseinanderdrücken darf kein Schwung nach oben entstehen
			vx[i] = clampf(dx / h, -4, 4) * f
			vy[i] = minf(0.4 if on[i] else 3.0, dy / h)
			vz[i] = clampf(dz / h, -4, 4) * f
			if not gone[i] and ys[i] > H * 0.8 and (absf(x) > W or absf(z) > D):
				# Über den Rand: verloren
				gone[i] = 1
				vx[i] += signf(x) * 1.6 if absf(x) > W else 0.0
				vz[i] += signf(z) * 1.6 if absf(z) > D else 0.0
	for i in n:
		var b: Dictionary = items[i]
		b.x = px[i]
		b.y = py[i]
		b.z = pz[i]
		b.vx = vx[i]
		b.vy = vy[i]
		b.vz = vz[i]
		b.out = gone[i] == 1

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
		var under := covers(p.items)
		for k in under.size():
			var b: Dictionary = p.items[k]
			b.cov = b.cov + dt if under[k] else 0.0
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
