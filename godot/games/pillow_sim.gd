class_name PillowSim
extends Rt
## Kissen-Kanone: tiefes Kissen = springen, hohes = ducken, zwei Herzen je Kopf.

const CANNON_X := 3.9
const SPAWN_X := 3.2
const END_X := -7.0
const SLOTS := [-1.7, -2.95, -4.2]
## Pause zwischen zwei Schüssen und Tempo der Kissen, am Anfang und am Schluss
const COOLDOWN := [0.7, 0.48]
const SPEED := [5.2, 10.0]
const WAIT := 1.5
## So lange zielt das Rohr sichtbar hoch oder tief, bevor das Kissen kommt. Die Vorwarnung ist für alle gleich lang,
## sonst hätte es der Vorderste viel schwerer als der Hinterste
const AIM := 0.3
const JUMP := 0.62
const JUMP_H := 1.1
const CLEAR := 0.6
## Ein Tipp duckt so lange, danach geht es kurz nicht. Dauernd geduckt bleiben hilft also nicht
const DUCK := 0.44
const REST := 0.2
## Wer etwas zu früh tippt (noch in der Luft oder in der Pause), dem geht der Tipp so lange nicht verloren
const EARLY := 0.2
const HEARTS := 2
const IMMUNE := 1.0

var gun_id := 0
var ds: Array = []
## Kissen: {n, t0 (verlässt das Rohr), high, v, done = [Spieler, an denen es schon vorbei ist]}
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
		ds.append({id = id, x = SLOTS[ds.size() % 3], hearts = HEARTS, jump = -1.0, down = 0.0, rest = 0.0, duck = false, immune = 0.0, seq = -1, dseq = -1, next = "", till = 0.0, plan = [], seen = []})

func speed() -> float:
	return lerpf(SPEED[0], SPEED[1], minf(1, ms / duration))
func cooldown() -> float:
	return lerpf(COOLDOWN[0], COOLDOWN[1], minf(1, ms / duration))

func _fire(high: bool) -> void:
	pillows.append({n = shots, t0 = ms / 1000 + AIM, high = high, v = speed(), done = []})
	shots += 1
	cd = cooldown()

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
	bot_next = sec + (cooldown() if queue.size() else by(gun_id, 1.3, 1.0, 0.8) * (0.7 + rng.next() * 0.8) * cooldown() / COOLDOWN[0])

func _bot(d: Dictionary) -> void:
	var sec := ms / 1000
	for p: Dictionary in pillows:
		if p.n in d.seen or sec - p.t0 + AIM < by(d.id, 0.34, 0.26, 0.18) * (0.7 + rng.next() * 0.6):
			continue
		d.seen.append(p.n)
		var there: float = p.t0 + (SPAWN_X - d.x) / p.v
		var high: bool = p.high != rng.chance(by(d.id, 0.11, 0.085, 0.04))
		if high:
			d.plan.append([there - 0.26 + (rng.next() - 0.5) * 0.12, "duck"])
		else:
			d.plan.append([there - JUMP / 2 + (rng.next() - 0.5) * 0.12, "jump"])
	d.plan.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	while d.plan.size() and d.plan[0][0] <= sec:
		_do(d, d.plan.pop_front()[1])

func _do(d: Dictionary, what: String) -> void:
	d.next = what
	d.till = ms / 1000 + EARLY

func _go(d: Dictionary) -> void:
	var sec := ms / 1000
	if d.next == "" or sec > d.till or d.jump >= 0 or (d.next == "duck" and (d.down > 0 or d.rest > 0)):
		return
	if d.next == "jump":
		d.jump = sec
		d.down = 0.0
	else:
		d.down = DUCK
	d.next = ""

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
		d.rest = maxf(0, d.rest - dt)
		if d.down > 0:
			d.down = maxf(0, d.down - dt)
			if d.down <= 0:
				d.rest = REST
		if d.jump >= 0 and sec - d.jump >= JUMP:
			d.jump = -1.0
		if d.hearts <= 0:
			continue
		if bots.has(d.id):
			_bot(d)
		else:
			var q := int(r(inp[d.id][0] * 100))
			var k := int(r(inp[d.id][1] * 100))
			if q != d.seq and d.seq >= 0:
				_do(d, "jump")
			if k != d.dseq and d.dseq >= 0:
				_do(d, "duck")
			d.seq = q
			d.dseq = k
		_go(d)
		d.duck = d.down > 0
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
				hits += 1
	pillows = pillows.filter(func(p: Dictionary) -> bool: return SPAWN_X - p.v * (sec - p.t0) >= END_X)

func snap() -> Dictionary:
	var sec := ms / 1000
	var p := {gun_id: [CANNON_X, 0, shots, 1 if cd > 0 else 0, r2(1 - cd / cooldown())]}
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
