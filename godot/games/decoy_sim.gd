class_name DecoySim
extends Rt
## Falsche Ente, Regeln wie src/minigames/rt/decoySim.ts: Eine Ente ist unecht und futtert heimlich Krümel, die anderen werfen Kescher.

const RX := 3.4
const RZ := 6.0
const DUCKS := 14
const CRUMBS := 7
const GOAL := 6
const CRUISE := 0.95
const FAST := 1.5
const TURN := 2.6
const EAT := 0.5
const NET := 0.7
const DIVE := 2.4
const REVEAL := 1.4

var duck_id := 0
## Welche Ente die falsche ist
var me := 0
var ducks: Array = []
var crumbs: Array = []
var hs: Array = []
var eaten := 0
## 0 = läuft, 1 = Ente gewinnt, 2 = Fänger gewinnen
var over := 0
var end := 0.0
var think := 0.0

func fixed() -> Array:
	return ["duck_id", "me"]

## Kescher pro Fänger
static func nets_for(n: int) -> int:
	return 2 if n >= 3 else 3 if n == 2 else 5

func _spot(k: float) -> Array:
	while true:
		var x := (rng.next() * 2 - 1) * RX
		var z := (rng.next() * 2 - 1) * RZ
		if pow(x / (RX * k), 2) + pow(z / (RZ * k), 2) <= 1:
			return [x, z]
	return []

func start() -> void:
	duck_id = teams[0][0]
	while ducks.size() < DUCKS:
		var q := _spot(0.86)
		for k in 40:
			if not ducks.any(func(d: Dictionary) -> bool: return hyp(d.x - q[0], d.z - q[1]) < 1.15):
				break
			q = _spot(0.86)
		ducks.append({x = q[0], z = q[1], h = rng.next() * 6.28, v = 0.0, tx = q[0], tz = q[1], crumb = -1, pause = rng.next(), dive = 0.0, scare = 0.0})
	me = rng.whole(0, DUCKS - 1)
	for i in CRUMBS:
		crumbs.append({x = 0.0, z = 0.0, wait = 0.0})
	for i in CRUMBS:
		_drop(i)
	for id: int in ids.slice(1):
		var susp := []
		for i in DUCKS:
			susp.append(rng.next() * 0.6)
		hs.append({id = id, mark = -1, seq = 0, nets = nets_for(ids.size() - 1), fly = 0.0, on = -1, hit = false, susp = susp, think = 1 + hs.size() * 0.4})

func _drop(i: int) -> void:
	var c: Dictionary = crumbs[i]
	for k in 30:
		var q := _spot(0.84)
		c.x = q[0]
		c.z = q[1]
		var free := not ducks.any(func(d: Dictionary) -> bool: return hyp(d.x - c.x, d.z - c.z) < 1.1)
		for j in CRUMBS:
			if j != i and crumbs[j].wait <= 0 and hyp(crumbs[j].x - c.x, crumbs[j].z - c.z) < 1.4:
				free = false
		if free:
			break

func _aim(n: int, chance: float) -> void:
	var d: Dictionary = ducks[n]
	d.crumb = -1
	if rng.chance(chance):
		var free := []
		for i in CRUMBS:
			if crumbs[i].wait <= 0 and not range(DUCKS).any(func(o: int) -> bool: return o != n and ducks[o].crumb == i):
				free.append([hyp(crumbs[i].x - d.x, crumbs[i].z - d.z), i])
		free.sort()
		if free.size():
			d.crumb = free[mini(free.size() - 1, rng.whole(0, 1))][1]
			d.tx = crumbs[d.crumb].x
			d.tz = crumbs[d.crumb].z
			return
	# Dorthin, wo gerade Platz ist, sonst drängeln sich alle in der Mitte
	var far := -1.0
	for k in 4:
		var q := _spot(0.9)
		var f := 9.0
		for i in DUCKS:
			if i != n:
				f = minf(f, minf(hyp(ducks[i].x - q[0], ducks[i].z - q[1]), hyp(ducks[i].tx - q[0], ducks[i].tz - q[1])))
		f -= hyp(d.x - q[0], d.z - q[1]) * 0.12
		if k and f <= far:
			continue
		far = f
		d.tx = q[0]
		d.tz = q[1]

## Gleiche Trägheit für echte und falsche Enten, sonst fiele man sofort auf
func _swim(d: Dictionary, dx: float, dz: float, speed: float, dt: float) -> void:
	if speed > 0.02:
		var a: float = atan2(dx, dz) - d.h
		a = atan2(sin(a), cos(a))
		d.h += clampf(a, -TURN * dt, TURN * dt)
		# Erst drehen, dann losschwimmen
		speed *= maxf(0.25, cos(a))
	d.v += clampf(speed - d.v, -1.6 * dt, 1.4 * dt)
	d.x += sin(d.h) * d.v * dt
	d.z += cos(d.h) * d.v * dt
	var q := hyp(d.x / RX, d.z / RZ) / 0.93
	if q > 1:
		d.x /= q
		d.z /= q

func _wander(n: int, dt: float, chance: float, speed: float) -> void:
	var d: Dictionary = ducks[n]
	d.pause -= dt
	d.scare = maxf(0, d.scare - dt)
	if d.crumb >= 0 and crumbs[d.crumb].wait > 0:
		_aim(n, chance)
	var dx: float = d.tx - d.x
	var dz: float = d.tz - d.z
	if hyp(dx, dz) < 0.35:
		if rng.chance(0.25 if n == me else 0.55):
			d.pause = 0.4 + rng.next() * 1.6
		_aim(n, chance)
	_swim(d, dx, dz, FAST if d.scare > 0 else 0.0 if d.pause > 0 else speed, dt)

func _eat(n: int) -> void:
	var d: Dictionary = ducks[n]
	for k in CRUMBS:
		var c: Dictionary = crumbs[k]
		if c.wait > 0 or (n != me and d.crumb != k) or hyp(c.x - d.x, c.z - d.z) > EAT:
			continue
		c.wait = 1.2 + rng.next() * 1.6
		if n == me:
			eaten += 1
		# Wer hinschaut, merkt sich, welche Ente gefuttert hat
		for h: Dictionary in hs:
			if rng.chance(by(h.id, 0.5, 0.6, 0.72)):
				h.susp[n] += 0.7 + rng.next() * 0.6

func _bot(h: Dictionary, dt: float) -> bool:
	for i in DUCKS:
		h.susp[i] *= 1 - 0.02 * dt
		if ducks[i].scare <= 0 and ducks[i].v > CRUISE * 1.25:
			h.susp[i] += dt * by(h.id, 0.35, 0.6, 0.9)
	h.think -= dt
	if h.think > 0 or h.fly > 0 or h.nets <= 0:
		return false
	h.think = by(h.id, 1.1, 0.8, 0.55) * (0.7 + rng.next() * 0.6)
	var best := -1
	for i in DUCKS:
		if ducks[i].dive <= 0 and not hs.any(func(o: Dictionary) -> bool: return o.id != h.id and o.fly > 0 and o.on == i) and (best < 0 or h.susp[i] > h.susp[best]):
			best = i
	if best < 0:
		return false
	if h.susp[best] > 1.3:
		h.mark = best
	var late := 0.8 if eaten >= GOAL - 2 or ms > duration * 0.7 else 0.0
	return h.mark == best and ms > 5000 and h.susp[best] > by(h.id, 4.3, 4.45, 4.7) - late

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	if over:
		end -= dt
		for i in DUCKS:
			if i != me:
				_wander(i, dt, 0, CRUISE * 0.6)
		return
	for i in CRUMBS:
		if crumbs[i].wait > 0:
			crumbs[i].wait -= dt
			if crumbs[i].wait <= 0:
				_drop(i)
	for i in DUCKS:
		var d: Dictionary = ducks[i]
		if d.dive > 0:
			d.dive -= dt
			if d.dive <= 0:
				var q := _spot(0.8)
				d.x = q[0]
				d.z = q[1]
			continue
		if i != me:
			_wander(i, dt, 0.2, CRUISE)
		elif bots.has(duck_id):
			think -= dt
			# Wird sie gerade verdächtigt, stellt sie sich harmlos
			if think <= 0:
				think = 0.8
				if hs.any(func(h: Dictionary) -> bool: return h.mark == me) and rng.chance(by(duck_id, 0.2, 0.4, 0.4)):
					_aim(i, 0)
			_wander(i, dt, 0.92, CRUISE * by(duck_id, 1.14, 1.2, 1.24))
		else:
			var q: Array = inp[duck_id]
			var l := hyp(q[0], q[1])
			_swim(d, q[0], -q[1], l * FAST if l > 0.12 else 0.0, dt)
		_eat(i)
	# Enten schieben sich sanft auseinander
	for i in DUCKS:
		var a: Dictionary = ducks[i]
		for k in range(i + 1, DUCKS):
			var b: Dictionary = ducks[k]
			var dx: float = b.x - a.x
			var dz: float = b.z - a.z
			if a.dive > 0 or b.dive > 0 or dx * dx + dz * dz > 0.7225:
				continue
			var l := hyp(dx, dz)
			l = l if l else 0.01
			var p := (0.85 - l) / l * 0.5 * minf(1, dt * 6)
			a.x -= dx * p
			a.z -= dz * p
			b.x += dx * p
			b.z += dz * p
	for h: Dictionary in hs:
		var shoot := false
		if bots.has(h.id):
			shoot = _bot(h, dt)
			if shoot:
				h.seq = 1 + absi(h.seq)
		elif inp[h.id][2]:
			var i := int(r(inp[h.id][0] * 20)) - 1
			var seq := int(r(inp[h.id][1] * 100))
			if i >= 0 and i < DUCKS:
				h.mark = i
			if seq != h.seq % 40:
				h.seq = seq
				shoot = true
		if h.mark >= 0 and ducks[h.mark].dive > 0:
			h.mark = -1
		if shoot and h.mark >= 0 and h.nets > 0 and h.fly <= 0:
			h.nets -= 1
			h.on = h.mark
			h.fly = NET
		if h.fly > 0:
			h.fly -= dt
			if h.fly > 0:
				continue
			var d: Dictionary = ducks[h.on]
			if h.on == me:
				h.hit = true
				over = 2
			elif d.dive <= 0:
				# Quak! Eine echte Ente: taucht ab, die Nachbarn erschrecken
				d.dive = DIVE
				d.crumb = -1
				for i in DUCKS:
					if i != h.on and hyp(ducks[i].x - d.x, ducks[i].z - d.z) < 1.7:
						ducks[i].scare = 0.7
				for o: Dictionary in hs:
					o.susp[h.on] = 0.0
			h.mark = -1
			h.think = 1.5
	if not over and (eaten >= GOAL or hs.all(func(h: Dictionary) -> bool: return h.nets <= 0 and h.fly <= 0)):
		over = 1
	if not over and ms >= duration:
		over = 2
	if over:
		end = REVEAL

## w: Krümel gefuttert, Ausgang, erwischt, 0, dann je Ente x, z, Blick, abgetaucht, dann je Krümel x, z (99 = gerade keiner)
func snap() -> Dictionary:
	var p := {duck_id: [r2(ducks[me].x), r2(ducks[me].z), me, 0, eaten]}
	for h: Dictionary in hs:
		p[h.id] = [h.mark, h.nets, h.on, 1 if h.fly > 0 else 0, r2(1 - h.fly / NET if h.fly > 0 else 0.0)]
	var w := [eaten, over, 1 if hs.any(func(h: Dictionary) -> bool: return h.hit) else 0, 0]
	for d: Dictionary in ducks:
		w.append_array([r2(d.x), r2(d.z), r2(d.h), 1 if d.dive > 0 else 0])
	for c: Dictionary in crumbs:
		w.append_array([99, 0] if c.wait > 0 else [r2(c.x), r2(c.z)])
	return {p = p, w = w}

func done() -> bool:
	return over > 0 and end <= 0

func scores() -> Dictionary:
	var out := {duck_id: (2000 if over == 1 else 1000) + eaten}
	for h: Dictionary in hs:
		out[h.id] = 0 if over == 1 else 3001 if h.hit else 3000
	return out
