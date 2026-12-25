class_name TrailSim
extends Rt
## Lichtspur, Regeln wie src/minigames/rt/trailSim.ts: Alle fahren ständig, wer eine Spur oder den Rand berührt, ist raus.

const W := 8.0
const D := 11.0
const SPEED := 3.0
const SPEED_UP := 0.04
const TURN := 3.4
const GAP := 0.2
const HIT := 0.24
const OWN_SKIP := 6
## So viele der neuesten Punkte gehören zum Stand. Weiter zurück reicht keine Korrektur
const TAIL := 200

var riders: Array = []
## Spielzeit in Sekunden
var t := 0.0
## Alle Spurpunkte in der Reihenfolge, in der sie entstanden: x, z und (wer, wievielter). Dazu je Feld der letzte Punkt und je Punkt der davor
var px := PackedFloat32Array()
var pz := PackedFloat32Array()
var po := PackedInt32Array()
var _head := PackedInt32Array()
var _prev := PackedInt32Array()
var count := 0
var tail: Array = []

func fixed() -> Array:
	return ["px", "pz", "po", "_head", "_prev"]

func start() -> void:
	_head.resize(18 * 24)
	_head.fill(-1)
	for i in ids.size():
		var a: float = [0.0, PI, PI / 2, -PI / 2][i % 4]
		riders.append({id = ids[i], x = sin(a) * 4.6, z = cos(a) * 7, h = a + PI / 2, alive = true, out = 0.0, acc = 0.0, pts = 0, think = 0.0, steer = 0.0})

static func _cell(x: float, z: float) -> int:
	return clampi(int(floorf(x + 9)), 0, 17) * 24 + clampi(int(floorf(z + 12)), 0, 23)

func _add(x: float, z: float, o: int) -> void:
	var c := _cell(x, z)
	_prev.append(_head[c])
	_head[c] = px.size()
	px.append(x)
	pz.append(z)
	po.append(o)

func pack() -> PackedByteArray:
	count = px.size()
	var from := maxi(0, count - TAIL)
	tail = [px.slice(from), pz.slice(from), po.slice(from)]
	var b := super()
	tail = []
	return b

func unpack(b: PackedByteArray) -> void:
	super(b)
	var from: int = count - tail[0].size()
	for i in range(px.size() - 1, from - 1, -1):
		_head[_cell(px[i], pz[i])] = _prev[i]
	for a: String in ["px", "pz", "po", "_prev"]:
		var v: Variant = get(a)
		v.resize(mini(v.size(), from))
		set(a, v)
	for i in tail[0].size():
		_add(tail[0][i], tail[1][i], tail[2][i])
	tail = []

func _hit(x: float, z: float, own: int, n: int, rad: float) -> bool:
	if absf(x) > W - 0.15 or absf(z) > D - 0.15:
		return true
	var cx := int(floorf(x + 9))
	var cz := int(floorf(z + 12))
	var sq := rad * rad
	# Nur Felder, die der Umkreis berührt
	for a in range(cx - (1 if x + 9 - cx < rad else 0), cx + (2 if cx + 1 - x - 9 < rad else 1)):
		for b in range(cz - (1 if z + 12 - cz < rad else 0), cz + (2 if cz + 1 - z - 12 < rad else 1)):
			var i := _head[a * 24 + b]
			while i >= 0:
				var dx := px[i] - x
				var dz := pz[i] - z
				if dx * dx + dz * dz < sq and not ((po[i] >> 16) == own and (po[i] & 0xFFFF) > n - OWN_SKIP):
					return true
				i = _prev[i]
	return false

func _speed() -> float:
	return SPEED + SPEED_UP * t

## Wie weit kommt man auf einem Bogen (Lenkung s), bevor es kracht? Danach geradeaus weiter
func _arc(q: Dictionary, own: int, s: float, len_: float, most: float) -> float:
	var x: float = q.x
	var z: float = q.z
	var h: float = q.h
	var v := _speed()
	var dh := s * TURN * 0.25 / v
	var d := 0.25
	while d <= most:
		if d <= len_:
			h += dh
		x += sin(h) * 0.25
		z += cos(h) * 0.25
		if _hit(x, z, own, q.pts + 2, HIT + 0.08):
			return d
		if d / v < 1.2:
			for o: Dictionary in riders:
				if o.id != q.id and o.alive and pow(o.x + sin(o.h) * d - x, 2) + pow(o.z + cos(o.h) * d - z, 2) < 0.5:
					return d
		d += 0.25
	return most + 1

func _bot(q: Dictionary, own: int, dt: float) -> void:
	q.think -= dt
	if q.think > 0:
		return
	q.think = by(q.id, 0.38, 0.32, 0.07) * (0.7 + rng.next() * 0.6)
	var look: float = by(q.id, 2.2, 2.8, 6.0)
	var best := 0.0
	var most := -INF
	for s: float in [-1.0, -0.6, -0.3, 0.0, 0.3, 0.6, 1.0]:
		# Kurzer Bogen und dann geradeaus, oder dauerhaft im Kreis: Das Bessere zählt
		var a1 := _arc(q, own, s, 1.2, look)
		var a2 := a1 if s == 0 else _arc(q, own, s, 3, look)
		var a3 := a2 if s == 0 or look <= 3 else _arc(q, own, s, look, look)
		var v: float = maxf(a1, maxf(a2, a3)) + (a1 + a2 + a3) * 0.1 - absf(s) * 0.3 + (rng.next() - 0.5) * by(q.id, 0.9, 0.65, 0.05) * 2
		if v > most:
			most = v
			best = s
	q.steer = best

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	t += dt
	for i in riders.size():
		var q: Dictionary = riders[i]
		if not q.alive:
			continue
		if bots.has(q.id):
			_bot(q, i, dt)
			q.h += q.steer * TURN * dt
		else:
			q.h -= inp[q.id][0] * TURN * dt
		# In kleinen Schritten, damit man nicht durch eine Spur springt
		var move := _speed() * dt
		while move > 0 and q.alive:
			var s := minf(move, GAP)
			move -= s
			q.x += sin(q.h) * s
			q.z += cos(q.h) * s
			q.acc += s
			if _hit(q.x, q.z, i, q.pts, HIT):
				q.alive = false
				q.out = t
			elif q.acc >= GAP:
				q.acc = 0.0
				_add(q.x, q.z, i << 16 | q.pts)
				q.pts += 1

func snap() -> Dictionary:
	var p := {}
	for q: Dictionary in riders:
		p[q.id] = [r2(q.x), r2(q.z), r2(q.h), 0 if q.alive else 2, 0]
	return {p = p, w = []}

func done() -> bool:
	return t * 1000 >= duration or riders.filter(func(q: Dictionary) -> bool: return q.alive).size() <= 1

func scores() -> Dictionary:
	var out := {}
	var last := 0.0
	for q: Dictionary in riders:
		if not q.alive:
			out[q.id] = r(q.out, 10)
			last = maxf(last, out[q.id])
	# Wer noch fährt, bekommt die echte Fahrzeit, aber immer etwas mehr als der zuletzt Ausgeschiedene
	for q: Dictionary in riders:
		if q.alive:
			out[q.id] = maxf(r(minf(t, duration / 1000), 10), r(last + 0.1, 10))
	return out
