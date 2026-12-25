class_name PillowSim
extends Rt
## Kissen-Kanone, Regeln wie src/minigames/rt/pillowSim.ts: tiefes Kissen = springen, hohes = ducken, zwei Herzen je Kopf.

const CANNON_X := 3.9
const SPAWN_X := 3.2
const END_X := -7.0
const SLOTS := [-0.7, -2.2, -3.7]
const COOLDOWN := 0.7
const WAIT := 1.5
const JUMP := 0.62
const JUMP_H := 1.1
const CLEAR := 0.5
const HEARTS := 2
const IMMUNE := 1.0

var gun_id := 0
var ds: Array = []
## Kissen: {n, t0, high, v, done = [Spieler, an denen es schon vorbei ist]}
var pillows: Array = []
var cd := 0.0
var seq := -1
var shots := 0
var bot_next := WAIT + 0.3
var queue: Array = []
var hits := 0

static func height_at(p: float) -> float:
	return 0.0 if p <= 0 or p >= 1 else 4 * JUMP_H * p * (1 - p)

func fixed() -> Array:
	return ["gun_id"]

func start() -> void:
	gun_id = teams[0][0]
	for id: int in ids.slice(1):
		ds.append({id = id, x = SLOTS[ds.size() % 3], hearts = HEARTS, jump = -1.0, duck = false, want = false, immune = 0.0, seq = -1, plan = [], seen = []})

func speed() -> float:
	return 4 + 2.2 * minf(1, ms / 30000)

func _fire(high: bool) -> void:
	pillows.append({n = shots, t0 = ms / 1000, high = high, v = speed(), done = []})
	shots += 1
	cd = COOLDOWN

func _bot_gun() -> void:
	var sec := ms / 1000
	if sec < bot_next or cd > 0:
		return
	if queue.is_empty():
		# Mal einzeln, mal fiese Folgen (tief, dann gleich hoch)
		var combo: float = by(gun_id, 0.1, 0.25, 0.4)
		var q := rng.next()
		if q < combo:
			queue = [false, true] if rng.chance(0.5) else [true, false]
		elif q < combo + 0.15:
			queue = [false, false]
		else:
			queue = [rng.chance(0.5)]
	_fire(queue.pop_front())
	bot_next = sec + (COOLDOWN if queue.size() else by(gun_id, 1.3, 1.0, 0.8) * (0.7 + rng.next() * 0.8))

func _bot(d: Dictionary) -> void:
	var sec := ms / 1000
	for p: Dictionary in pillows:
		if p.n in d.seen or sec - p.t0 < by(d.id, 0.34, 0.26, 0.18) * (0.7 + rng.next() * 0.6):
			continue
		d.seen.append(p.n)
		var there: float = p.t0 + (SPAWN_X - d.x) / p.v
		var high: bool = p.high != rng.chance(by(d.id, 0.13, 0.1, 0.05))
		if high:
			d.plan.append([there - 0.28, "duck"])
			d.plan.append([there + 0.18, "stand"])
		else:
			d.plan.append([there - JUMP / 2 + (rng.next() - 0.5) * 0.12, "jump"])
	d.plan.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	while d.plan.size() and d.plan[0][0] <= sec:
		var a: String = d.plan.pop_front()[1]
		if a != "jump":
			d.want = a == "duck"
		elif d.jump < 0:
			d.jump = sec
			d.want = false
	d.duck = d.want and d.jump < 0

func _height(d: Dictionary, sec: float) -> float:
	return 0.0 if d.jump < 0 else height_at((sec - d.jump) / JUMP)

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	var sec := ms / 1000
	cd = maxf(0, cd - dt)
	if bots.has(gun_id):
		if sec >= WAIT:
			_bot_gun()
	elif inp[gun_id][2]:
		var q := int(r(inp[gun_id][1] * 100))
		# Vor dem Start zählt kein Schuss, während des Nachladens wartet er kurz
		if q != seq and (sec < WAIT or cd <= 0):
			seq = q
			if sec >= WAIT:
				_fire(inp[gun_id][0] > 0)
	for d: Dictionary in ds:
		d.immune = maxf(0, d.immune - dt)
		if d.jump >= 0 and sec - d.jump >= JUMP:
			d.jump = -1.0
		if d.hearts <= 0:
			continue
		if bots.has(d.id):
			_bot(d)
		else:
			var q := int(r(inp[d.id][0] * 100))
			if q != d.seq:
				if d.seq >= 0 and d.jump < 0:
					d.jump = sec
				d.seq = q
			d.duck = inp[d.id][2] and d.jump < 0
	for p: Dictionary in pillows:
		var x: float = SPAWN_X - p.v * (sec - p.t0)
		for d: Dictionary in ds:
			if d.hearts <= 0 or d.id in p.done or x > d.x + 0.3:
				continue
			p.done.append(d.id)
			var h := _height(d, sec)
			if not (d.duck and h == 0 if p.high else h > CLEAR) and d.immune <= 0:
				d.hearts -= 1
				d.immune = IMMUNE
				d.duck = false
				hits += 1
	pillows = pillows.filter(func(p: Dictionary) -> bool: return SPAWN_X - p.v * (sec - p.t0) >= END_X)

func snap() -> Dictionary:
	var sec := ms / 1000
	var p := {gun_id: [CANNON_X, 0, shots, 1 if cd > 0 else 0, r2(1 - cd / COOLDOWN)]}
	for d: Dictionary in ds:
		# 0 steht, 1 duckt, 2 raus, 3 gerade getroffen (blinkt)
		p[d.id] = [d.x, r2(_height(d, sec)), d.hearts, 2 if d.hearts <= 0 else 3 if d.immune > 0 else 1 if d.duck else 0, 1 if d.duck else 0]
	var w := [ds.filter(func(d: Dictionary) -> bool: return d.hearts > 0).size(), ds.size(), hits, pillows.size()]
	for q: Dictionary in pillows:
		w.append_array([r(q.t0 * 1000), 1 if q.high else 0, r2(q.v)])
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration or ds.all(func(d: Dictionary) -> bool: return d.hearts <= 0)

func scores() -> Dictionary:
	var out_ := ds.all(func(d: Dictionary) -> bool: return d.hearts <= 0)
	var out := {gun_id: 3 if out_ else 0}
	for d: Dictionary in ds:
		out[d.id] = 0 if out_ else 2 if d.hearts > 0 else 1
	return out
