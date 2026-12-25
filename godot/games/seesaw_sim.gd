class_name SeesawSim
extends Rt
## Wippenflug, Regeln wie src/minigames/rt/seesawSim.ts: Bei jeder Landung tippen beide im selben Moment. Je genauer, desto höher der nächste Flug.

const G := 11.0
const FIRST := 2.6
const LOW := 1.8
const HIGH := 13.0
const GAIN := 1.9
const WIN := [0.09, 0.18, 0.3]
const PRESS := 0.42
const GRACE := 0.3
const STAR0 := 3.0
const STAR := 1.8
const BEAT := 0.34
const OPEN := 0.45
## Noch kein Tipp
const NONE := 9.0
## Länge des Blocks je Team in w
const BLOCK := 10

var ts: Array = []

static func flight(h: float) -> float:
	return 2 * sqrt(2 * h / G)
static func y_at(h: float, s: float) -> float:
	return maxf(0, sqrt(2 * G * h) * s - G * s * s / 2)
static func stars_in(h: float) -> int:
	return 0 if h < STAR0 else 1 + int((h - STAR0) / STAR)
## 1 = perfekt, 0.6 = gut, 0.25 = gerade noch, 0 = verpatzt
static func quality(off: float) -> float:
	var a := absf(off)
	return 1.0 if a <= WIN[0] else 0.6 if a <= WIN[1] else 0.25 if a <= WIN[2] else 0.0

func start() -> void:
	for t: Array in teams:
		var k := {ids = t.duplicate(), air = 0, h = FIRST, t0 = 0.0, land = flight(FIRST), n = 0, off = [NONE, NONE], bots = [], press = 0.0, q = -1.0, stars = 0}
		_aim(k)
		ts.append(k)

func _aim(k: Dictionary) -> void:
	# Je länger der Flug, desto schwerer der Moment
	k.bots = k.ids.map(func(id: int) -> float: return rng.gauss(0, by(id, 0.15, 0.115, 0.085) * (0.75 + flight(k.h) * 0.22)))

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	var s := ms / 1000
	for k: Dictionary in ts:
		for i in k.ids.size():
			var id: int = k.ids[i]
			if k.off[i] != NONE:
				continue
			if bots.has(id):
				if s >= k.land + k.bots[i]:
					k.off[i] = k.bots[i]
			elif inp[id][2] and int(r(inp[id][1] * 100)) == k.n % 50:
				k.off[i] = inp[id][0]
		if s < k.land:
			continue
		k.press += dt
		var off: Array = k.off.slice(0, k.ids.size())
		if k.press < PRESS + (GRACE if NONE in off else 0.0):
			continue
		k.press = 0.0
		# Abheben: Der andere fliegt, so hoch wie beide zusammen getroffen haben
		var sum := 0.0
		for v: float in off:
			sum += quality(v)
		k.q = sum / off.size()
		k.h = maxf(LOW, k.h / 2) if k.q < 0.13 else clampf(k.h - 0.6 + (GAIN + 0.6) * k.q, LOW, HIGH)
		k.air = 1 - k.air
		k.t0 = s
		k.land = s + flight(k.h)
		k.n += 1
		k.off = [NONE, NONE]
		_aim(k)
		if ms < duration:
			k.stars += stars_in(k.h)

## w je Team: wer fliegt, Höhe, Start, Landung (ms), Nummer, gedrückt, Güte des letzten Sprungs, Sterne, Tipp links, Tipp rechts
func snap() -> Dictionary:
	var p := {}
	var w := []
	for k: Dictionary in ts:
		for i in k.ids.size():
			p[k.ids[i]] = [i, 1 if k.air == i else 0, 0, 0 if k.off[i] == NONE else 1, k.stars]
		w.append_array([k.air, r2(k.h), r(k.t0 * 1000), r(k.land * 1000), k.n, 1 if k.press > 0 else 0, r2(k.q), k.stars, r2(k.off[0]), r2(k.off[1])])
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration

func scores() -> Dictionary:
	var out := {}
	for k: Dictionary in ts:
		for id: int in k.ids:
			out[id] = k.stars
	return out
