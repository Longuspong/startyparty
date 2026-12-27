class_name SandSim
extends Rt
## Sandburg-Schlacht: Je Team wirft einer Wasserbomben auf die Burg der anderen, einer schützt die eigene mit dem Schirm.
## Was der Schirm trifft, fliegt zurück. Die Burgen sind Sand: Treffer reißen Krater, und steile Kanten rutschen nach.
## Beide Burgen stehen sich gegenüber, Team 0 bei z > 0. Jede rechnet in ihrem eigenen Maß: u nach rechts, v nach vorn zum Gegner

const W := 3.2
## Mitte der Burg, Linie des Schirms und Platz des Werfers
const HOME := 5.35
const FRONT := 3.45
const THROW := 7.25
## Raster der Burg
const GX := 54
const GZ := 22
const A := 0.12
const UX := GX * A / 2
const VZ := GZ * A / 2
## Halbe Breite des Schirms und wie schnell er läuft
const HALF := 0.88
const SPEED := 5.4
const PULL := 14.0
const LOAD := 1.3
## Flugzeit eines Wurfs. Jeder Schlag mit dem Schirm macht die Bombe schneller
const FLY := 1.35
const FAST := 0.72
const FASTER := 0.88
const ARC := 1.7
const CRATER := 0.66
## So viel steiler als das hält nasser Sand nicht (Höhe je Feld)
const STEEP := 0.17
## Unter so viel Prozent ist die Burg weg
const GONE := 6.0

## Je Team: thrower, holder, x (Schirm), load, h (Höhen), full (Sand am Anfang), left (Prozent), hits, saves und die Gedanken der Bots
var ts: Array = []
## Bomben: [Team, x, z von wo, x, z wohin, seit, Flugzeit, Höhe am Anfang, wie oft zurückgeschlagen, Nummer]
var bombs: Array = []
var count := 0
## Zum Zeichnen: Treffer [Team der Burg, u, v] und Abwehr [Team des Schirms, x, z, Höhe, wievielter Schlag]
var hits := 0
var hit := [-1, 0.0, 0.0]
var saves := 0
var save := [-1, 0.0, 0.0, 0.0, 0]
var throws := 0

func rate() -> int:
	return 30

static func side(k: int) -> float:
	return 1.0 if k == 0 else -1.0

## Aus dem Maß der Burg k in die Welt
static func world(k: int, u: float, v: float) -> Array:
	return [u * side(k), side(k) * (HOME - v)]

## So hoch steht der Sand am Anfang
static func shape(u: float, v: float) -> float:
	var h := 0.26 * smoothstep(0.0, 1.0, minf((UX - 0.05 - absf(u)) / 0.6, (VZ - 0.04 - absf(v)) / 0.5))
	var wall := maxf(absf(u) - 2.35, absf(v) - 0.72)
	if absf(wall) < 0.15:
		# Zinnen oben, vorn in der Mitte ein niedriges Tor
		h = maxf(h, (0.8 + (0.15 if fposmod(u + v + 0.12, 0.48) < 0.24 else 0.0)) if v < 0 or absf(u) > 0.42 else 0.5)
	for q: Array in [[-2.3, 0.62, 0.52, 1.2], [2.3, 0.62, 0.52, 1.2], [-2.3, -0.72, 0.42, 1.05], [2.3, -0.72, 0.42, 1.05], [0.0, -0.2, 0.74, 1.7]]:
		var d: float = hyp(u - q[0], v - q[1]) / q[2]
		if d < 1:
			# Oben ein Rand, in der Mitte etwas tiefer
			h = maxf(h, q[3] - (0.14 if d < 0.55 else 0.0) - d * 0.05)
	return h

func start() -> void:
	var first := PackedFloat32Array()
	for r_ in GZ:
		for c in GX:
			first.append(shape((c + 0.5) * A - UX, (r_ + 0.5) * A - VZ))
	var all := 0.0
	for v in first:
		all += maxf(0, v - 0.08)
	for t: Array in teams:
		var k := rng.whole(0, 1) if t.size() > 1 else 0
		ts.append({thrower = t[k], holder = t[1 - k if t.size() > 1 else 0], x = 0.0, load = 0.6, h = first.duplicate(), full = all, left = 100.0,
			wait = 0.5 + rng.next(), seen = -1, off = 0.0, go = 0.0})

static func at(b: Array) -> Array:
	var u: float = b[5] / b[6]
	return [lerpf(b[1], b[3], u), lerpf(b[2], b[4], u), lerpf(b[7], 0.55, u) + 4 * ARC * u * (1 - u)]

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	for k in ts.size():
		var o: Dictionary = ts[k]
		o.load = maxf(0, o.load - dt)
		var goal := []
		if bots.has(o.thrower):
			goal = _bot_throw(o, k, dt)
		elif inp.has(o.thrower) and inp[o.thrower][2]:
			goal = [inp[o.thrower][0] * UX, inp[o.thrower][1] * VZ]
		if goal.size() and o.load <= 0:
			var to := world(1 - k, clampf(goal[0], -2.9, 2.9), clampf(goal[1], -1.0, 1.0))
			o.load = LOAD
			throws += 1
			count += 1
			bombs.append([k, 0.0, side(k) * THROW, to[0], to[1], 0.0, FLY, 1.3, 0, count])
		var x: float = o.x
		if bots.has(o.holder):
			x = _bot_hold(o, k)
		elif inp.has(o.holder) and inp[o.holder][2]:
			x = inp[o.holder][0] * W
		o.x += clampf((clampf(x, HALF * 0.6 - W, W - HALF * 0.6) - o.x) * PULL, -SPEED, SPEED) * dt
	for b: Array in bombs:
		var foe := 1 - b[0] as int
		var line := side(foe) * FRONT
		var was: float = at(b)[1]
		b[5] = minf(b[5] + dt, b[6])
		var p := at(b)
		if (was - line) * side(foe) < 0 and (p[1] - line) * side(foe) >= 0 and absf(p[0] - ts[foe].x) < HALF:
			# Zurück! Je weiter außen getroffen, desto schräger
			var off: float = (p[0] - ts[foe].x) / HALF
			var to := world(b[0], 0, rng.next() * 1.3 - 0.6)
			count += 1
			saves += 1
			save = [foe, r2(p[0]), r2(line), r2(p[2]), b[8] + 1]
			var new := [foe, p[0], line, clampf(p[0] + off * 3.4, -2.9, 2.9), to[1], 0.0, maxf(FAST, b[6] * FASTER * (0.86 if b[8] == 0 else 1.0)), p[2], b[8] + 1, count]
			for i in b.size():
				b[i] = new[i]
		elif b[5] >= b[6]:
			hits += 1
			# In das Maß der getroffenen Burg umrechnen
			hit = [foe, r2(b[3] * side(foe)), r2(HOME - b[4] * side(foe))]
			_smash(ts[foe], hit[1], hit[2])
			b[8] = -1
	bombs = bombs.filter(func(b: Array) -> bool: return b[8] >= 0)

## Krater, danach rutscht nach, was zu steil steht
func _smash(o: Dictionary, u: float, v: float) -> void:
	var h: PackedFloat32Array = o.h
	var c0 := int((u + UX) / A)
	var r0 := int((v + VZ) / A)
	const N := 8
	var ca := maxi(0, c0 - N)
	var cb := mini(GX - 1, c0 + N)
	var ra := maxi(0, r0 - N)
	var rb := mini(GZ - 1, r0 + N)
	for r_ in range(ra, rb + 1):
		for c in range(ca, cb + 1):
			var d := hyp((c + 0.5) * A - UX - u, (r_ + 0.5) * A - VZ - v) / CRATER
			if d < 1:
				h[r_ * GX + c] *= 1 - 0.62 * (1 - d * d)
	for q in 7:
		for r_ in range(ra, rb + 1):
			for c in range(ca, cb + 1):
				var i := r_ * GX + c
				if c < cb:
					_slide(h, i, i + 1)
				if r_ < rb:
					_slide(h, i, i + GX)
	o.h = h
	var all := 0.0
	for q in h:
		all += maxf(0, q - 0.08)
	o.left = r(all / o.full * 1000) / 10

func _slide(h: PackedFloat32Array, a: int, b: int) -> void:
	var d := h[a] - h[b]
	if d > STEEP:
		d = (d - STEEP) * 0.3
	elif d < -STEEP:
		d = (d + STEEP) * 0.3
	else:
		return
	h[a] -= d
	h[b] += d

func height(k: int, u: float, v: float) -> float:
	return ts[k].h[clampi(int((v + VZ) / A), 0, GZ - 1) * GX + clampi(int((u + UX) / A), 0, GX - 1)]

# ---------- Bots ----------

## Dorthin, wo noch viel Sand steht und der Schirm gerade nicht ist
func _bot_throw(o: Dictionary, k: int, dt: float) -> Array:
	if o.load > 0:
		return []
	o.wait -= dt
	if o.wait > 0:
		return []
	var id: int = o.thrower
	o.wait = by(id, 0.75, 0.4, 0.12) * (0.6 + rng.next() * 0.8)
	var best := []
	var most := -INF
	for n in by(id, 2, 5, 9) as int:
		var u := (rng.next() * 2 - 1) * 2.7
		var v := (rng.next() * 2 - 1) * 0.9
		var good: float = height(1 - k, u, v) + minf(3, absf(u * side(1 - k) - ts[1 - k].x)) * by(id, 0.0, 0.3, 0.5)
		if good > most:
			most = good
			best = [u, v]
	return best

## Immer zur Bombe, die als Nächste ankommt
func _bot_hold(o: Dictionary, k: int) -> float:
	var id: int = o.holder
	var best := []
	var soon := INF
	for b: Array in bombs:
		if b[0] == k:
			continue
		var u: float = (side(k) * FRONT - b[2]) / (b[4] - b[2])
		var left: float = u * b[6] - b[5]
		if left > 0 and left < soon and b[5] > by(id, 0.42, 0.28, 0.16):
			soon = left
			best = [lerpf(b[1], b[3], u), b[9]]
	if best.is_empty():
		return lerpf(o.x, 0, 0.1)
	if best[1] != o.seen:
		o.seen = best[1]
		o.off = (rng.next() + rng.next() - 1) * by(id, 1.9, 1.35, 0.95)
	return best[0] + o.off

# ---------- Stand ----------

func snap() -> Dictionary:
	var p := {}
	var w := [throws, hits, saves]
	for k in ts.size():
		var o: Dictionary = ts[k]
		p[o.holder] = [r(o.x, 1000), side(k) * FRONT, 0, 1, 0]
		if o.thrower != o.holder:
			p[o.thrower] = [0, side(k) * THROW, 0, 0, r2(o.load)]
		w.append(o.left)
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration or ts.any(func(o: Dictionary) -> bool: return o.left < GONE)

func scores() -> Dictionary:
	var out := {}
	for k in ts.size():
		for id: int in teams[k]:
			out[id] = ts[k].left
	return out
