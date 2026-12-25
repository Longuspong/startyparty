class_name FrostSim
extends Rt
## Frostjagd, Regeln wie src/minigames/rt/frostSim.ts: Einer friert ein, die anderen tauen sich gegenseitig wieder auf.

const ARENA := 7.5
const R := 0.42
const SPEED := 4.5
const TAG := 0.82
const THAW_DIST := 1.25
const THAW_TIME := 0.8
const IMMUNE := 1.6
const HUNTER_WAIT := 2.0
## Schub: Tempo, Dauer, Pause (Fänger, Läufer)
const DASH := {true: [1.6, 0.6, 5.5], false: [1.6, 0.5, 2.6]}

var bodies: Array = []
## Bäume: [x, z, Radius]
var trees: Array = []
var all_frozen := false

func fixed() -> Array:
	return ["trees"]

static func grow_trees(g: Rng) -> Array:
	var out := []
	for tries in 200:
		if out.size() >= 6:
			break
		var a := g.next() * TAU
		var d := 2.2 + g.next() * 3.6
		var x := sin(a) * d
		var z := cos(a) * d
		if not out.any(func(o: Array) -> bool: return hyp(o[0] - x, o[1] - z) < 2.4):
			out.append([r2(x), r2(z), 0.55])
	return out

func start() -> void:
	trees = grow_trees(rng)
	var n: int = teams[0].size()
	var m := ids.size() - n
	for i in ids.size():
		var a := (i - n) / float(m) * TAU + 0.4
		var x := (i - (n - 1) / 2.0) * 1.2 if i < n else sin(a) * 5.6
		var z := 0.0 if i < n else cos(a) * 5.6
		bodies.append({id = ids[i], hunter = i < n, x = x, z = z, vx = 0.0, vz = 0.0, face = atan2(-x, -z), cd = 0.0, dash = 0.0, frozen = false, thaw = 0.0, immune = 0.0, was = false, think = 0.0, wx = 0.0, wz = 0.0, wd = false})

static func _far(a: Dictionary, b: Dictionary) -> float:
	return hyp(a.x - b.x, a.z - b.z)

## Weicht Bäumen aus, die im Weg stehen
func _avoid(b: Dictionary, wx: float, wz: float) -> Array:
	for t: Array in trees:
		var dx: float = t[0] - b.x
		var dz: float = t[1] - b.z
		var d := hyp(dx, dz)
		if d > 2.2 or (dx * wx + dz * wz) / (d if d else 1.0) < 0.3:
			continue
		# Seitlich vorbei, auf der vom Baum abgewandten Seite
		var sd := -1.0 if wz * dx - wx * dz > 0 else 1.0
		var k := (2.2 - d) * 1.2
		var px := wz * sd
		var pz := -wx * sd
		wx += px * k
		wz += pz * k
	return clip(wx, wz)

func _bot(b: Dictionary, dt: float) -> void:
	var sk := skill(b.id)
	b.think -= dt
	if b.think > 0:
		return
	b.think = sk.react * (0.6 + rng.next() * 0.8)
	var wx := 0.0
	var wz := 0.0
	var dash := false
	if b.hunter:
		var best := {}
		var free := bodies.filter(func(q: Dictionary) -> bool: return not q.hunter and not q.frozen)
		var prey := free.filter(func(q: Dictionary) -> bool: return q.immune <= 0)
		for q: Dictionary in prey if prey.size() else free:
			if best.is_empty() or _far(q, b) < _far(best, b):
				best = q
		if best.size():
			var px: float = best.x + best.vx * 0.35 - b.x
			var pz: float = best.z + best.vz * 0.35 - b.z
			var d := hyp(px, pz)
			d = d if d else 1.0
			wx = px / d
			wz = pz / d
			dash = d < 3.2 and rng.chance(1 - sk.noise)
	else:
		# Weg vom Fänger
		for h: Dictionary in bodies:
			if not h.hunter:
				continue
			var dx: float = b.x - h.x
			var dz: float = b.z - h.z
			var d := maxf(0.3, hyp(dx, dz))
			var k := 6 / (d * d)
			# Seitlich wegdrehen, statt geradeaus in die Wand zu laufen
			var sd := 1.0 if b.x * dz - b.z * dx > 0 else -1.0
			wx += dx / d * k - dz / d * sd * k * 0.6
			wz += dz / d * k + dx / d * sd * k * 0.6
			if d < 1.9:
				dash = rng.chance(1 - sk.noise)
		# Eingefrorene Freunde retten, wenn der Fänger weit genug weg ist
		var pal := {}
		for q: Dictionary in bodies:
			if q.frozen and q.id != b.id and (pal.is_empty() or _far(q, b) < _far(pal, b)):
				pal = q
		if pal.size():
			var hd := INF
			for h: Dictionary in bodies:
				if h.hunter:
					hd = minf(hd, _far(h, pal))
			var d := _far(pal, b)
			if hd > 3 and d > 0.6:
				wx += (pal.x - b.x) / d * 2.2
				wz += (pal.z - b.z) / d * 2.2
		# Nicht in die Ecke drängen lassen, seitlich ausweichen, statt in der Wand zu kleben
		var dc := hyp(b.x, b.z)
		if dc > ARENA - 2:
			wx -= b.x / dc * (dc - (ARENA - 2)) * 1.5 + b.z / dc * 0.6
			wz -= b.z / dc * (dc - (ARENA - 2)) * 1.5 - b.x / dc * 0.6
	var w := clip(wx, wz)
	var l := hyp(w[0], w[1])
	if l > 0.05:
		w = _avoid(b, w[0] / l, w[1] / l)
	var ang: float = (rng.next() - 0.5) * sk.noise * 1.6
	b.wx = (w[0] * cos(ang) - w[1] * sin(ang)) * sk.speed
	b.wz = (w[0] * sin(ang) + w[1] * cos(ang)) * sk.speed
	b.wd = dash

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	for b: Dictionary in bodies:
		b.cd = maxf(0, b.cd - dt)
		b.dash = maxf(0, b.dash - dt)
		b.immune = maxf(0, b.immune - dt)
		if b.frozen:
			b.vx = 0.0
			b.vz = 0.0
			continue
		if b.hunter and ms / 1000 < HUNTER_WAIT:
			continue
		var x: float
		var z: float
		var press: bool
		if bots.has(b.id):
			_bot(b, dt)
			x = b.wx
			z = b.wz
			press = b.wd
			b.wd = false
		else:
			var i: Array = inp[b.id]
			x = i[0]
			z = -i[1]
			press = i[2] and not b.was
			b.was = i[2]
		var ds: Array = DASH[b.hunter]
		if press and b.cd <= 0:
			b.cd = ds[2]
			b.dash = ds[1]
		if hyp(x, z) > 0.15:
			b.face = atan2(x, z)
		var most: float = SPEED * (ds[0] if b.dash > 0 else 1.0)
		var k := 1 - exp(-10 * dt)
		b.vx += (x * most - b.vx) * k
		b.vz += (z * most - b.vz) * k
		b.x += b.vx * dt
		b.z += b.vz * dt
		for t: Array in trees:
			var d := hyp(b.x - t[0], b.z - t[1])
			if d < t[2] + R and d > 0:
				b.x = t[0] + (b.x - t[0]) / d * (t[2] + R)
				b.z = t[1] + (b.z - t[1]) / d * (t[2] + R)
		var dc := hyp(b.x, b.z)
		if dc > ARENA - R:
			b.x *= (ARENA - R) / dc
			b.z *= (ARENA - R) / dc
	# Mitspieler (auch eingefrorene) sind im Weg
	for i in bodies.size():
		for j in range(i + 1, bodies.size()):
			var p: Dictionary = bodies[i]
			var q: Dictionary = bodies[j]
			var d := _far(p, q)
			if p.hunter != q.hunter or d >= R * 2 or d == 0 or (p.frozen and q.frozen):
				continue
			var dx: float = (q.x - p.x) / d * (R * 2 - d)
			var dz: float = (q.z - p.z) / d * (R * 2 - d)
			var wp := 0.0 if p.frozen else 1.0 if q.frozen else 0.5
			p.x -= dx * wp
			p.z -= dz * wp
			q.x += dx * (1 - wp)
			q.z += dz * (1 - wp)
	for h: Dictionary in bodies:
		for q: Dictionary in bodies:
			if h.hunter and not q.hunter and not q.frozen and q.immune <= 0 and _far(h, q) < TAG:
				q.frozen = true
				q.thaw = 0.0
				q.dash = 0.0
	all_frozen = true
	for q: Dictionary in bodies:
		if q.hunter:
			continue
		if q.frozen:
			var help := bodies.any(func(o: Dictionary) -> bool: return not o.hunter and o.id != q.id and not o.frozen and _far(o, q) < THAW_DIST)
			q.thaw = q.thaw + dt / THAW_TIME if help else maxf(0, q.thaw - dt * 0.4)
			if q.thaw >= 1:
				q.frozen = false
				q.thaw = 0.0
				q.immune = IMMUNE
		all_frozen = all_frozen and q.frozen

func snap() -> Dictionary:
	var p := {}
	var n := 0
	for b: Dictionary in bodies:
		n += 1 if b.frozen else 0
		p[b.id] = [r2(b.x), r2(b.z), r2(b.face), 2 if b.frozen else 3 if b.immune > 0 else 1 if b.dash > 0 else 0, r2(b.thaw if b.frozen else 1 - b.cd / DASH[b.hunter][2])]
	return {p = p, w = [n, ids.size() - teams[0].size()]}

func done() -> bool:
	return all_frozen or ms >= duration

func scores() -> Dictionary:
	var out := {}
	for b: Dictionary in bodies:
		out[b.id] = (3 if all_frozen else 0) if b.hunter else 0 if all_frozen else 1 if b.frozen else 2
	return out
