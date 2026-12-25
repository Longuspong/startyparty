class_name RowSim
extends Rt
## Ruder-Rennen, Regeln wie src/minigames/rt/rowSim.ts: Links rudern dreht nach rechts und umgekehrt, zu hastige Schläge ziehen kaum.
## Eingabe: x = Zahl der Schläge links, y = rechts (je geteilt durch 100, bei 64 wieder von vorn). Zu zweit im Boot zählt nur x

const LEN := 140.0
const WIDTH := 5.2
const PUSH := 1.05
const TURN := 1.05
const RECOVER := 0.42
const DRAG := 0.55
const TURN_DRAG := 2.6
const TOP := 6.0
const BOAT_R := 0.42
const STEP := 0.5
const CURRENT := 0.7

## Mittellinie in Schritten von STEP: [x, z]
var pts: Array = []
## Felsen: [x, z, Radius]
var rocks: Array = []
var boats: Array = []
## Spielzeit in Sekunden
var t := 0.0

func fixed() -> Array:
	return ["pts", "rocks"]

static func tangent(p: Array, i: int) -> Array:
	var a: Array = p[maxi(0, i - 1)]
	var b: Array = p[mini(p.size() - 1, i + 1)]
	var l := hyp(b[0] - a[0], b[1] - a[1])
	l = l if l else 1.0
	return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]

func _course() -> void:
	var a1 := 3 + rng.next() * 3
	var a2 := 1.5 + rng.next() * 2
	var f1 := 0.035 + rng.next() * 0.02
	var f2 := 0.08 + rng.next() * 0.04
	var p1 := rng.next() * 6
	var p2 := rng.next() * 6
	for i in int(LEN / STEP) + 1:
		var s := i * STEP
		# Erst ein Stück geradeaus, dann Kurven
		pts.append([minf(1, s / 18) * (a1 * sin(s * f1 + p1) + a2 * sin(s * f2 + p2)), -s])
	var s := 26.0
	while s < LEN - 12:
		var i := int(r(s / STEP))
		var side := -1 if rng.chance(0.5) else 1
		var off := side * (0.3 + rng.next() * 0.6)
		var u := tangent(pts, i)
		rocks.append([r2(pts[i][0] - u[1] * off), r2(pts[i][1] + u[0] * off), 0.35 + rng.next() * 0.2])
		s += 9 + rng.next() * 8

func start() -> void:
	_course()
	for i in teams.size():
		var m: Array = teams[i]
		var next := [0.3 + rng.next() * 0.2, 0.3 + rng.next() * 0.2]
		boats.append({x = (i - (teams.size() - 1) / 2.0) * 1.6, z = -1.0, h = PI, vx = 0.0, vz = 0.0, w = 0.0, idx = 2, bump = 0.0, fin = 0,
			oar = [m[0], m[1] if m.size() > 1 else m[0]], last = [-9.0, -9.0], seen = [0, 0], next = next})

func _stroke(b: Dictionary, side: int) -> void:
	var since: float = t - b.last[side]
	# Zu hastig = Ruder noch nicht wieder im Wasser. Takt halten lohnt sich
	var k := 0.1 + 0.9 * pow(since / RECOVER, 2) if since < RECOVER else 1.0
	b.last[side] = t
	b.vx += sin(b.h) * PUSH * k
	b.vz += cos(b.h) * PUSH * k
	b.w += (1 if side else -1) * TURN * k

func _bot(b: Dictionary, side: int, id: int) -> void:
	if t < b.next[side]:
		return
	var to: Array = pts[mini(pts.size() - 1, b.idx + 12)]
	var tx: float = to[0]
	var tz: float = to[1]
	# Felsen in der Nähe umfahren
	for q: Array in rocks:
		if hyp(q[0] - b.x, q[1] - b.z) < 5 and (q[0] - b.x) * sin(b.h) + (q[1] - b.z) * cos(b.h) > 0:
			var u := tangent(pts, b.idx)
			var off: float = signf((q[0] - pts[b.idx][0]) * -u[1] + (q[1] - pts[b.idx][1]) * u[0])
			tx += u[1] * off * 1.6
			tz -= u[0] * off * 1.6
	var err: float = atan2(tx - b.x, tz - b.z) - b.h - b.w * 0.35
	err = atan2(sin(err), cos(err)) + (rng.next() - 0.5) * by(id, 0.22, 0.14, 0.07) * 2
	var skip := err < -0.1 if side else err > 0.1
	b.next[side] = t + by(id, 0.78, 0.62, 0.5) * (1 + (rng.next() - 0.5) * 2 * by(id, 0.25, 0.16, 0.1)) * (0.5 if skip else 1.0)
	if not skip:
		_stroke(b, side)

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	t += dt
	for b: Dictionary in boats:
		if b.fin:
			b.vx *= exp(-2 * dt)
			b.vz *= exp(-2 * dt)
			b.w *= exp(-4 * dt)
			b.x += b.vx * dt
			b.z += b.vz * dt
			continue
		for side in 2:
			var id: int = b.oar[side]
			if bots.has(id):
				_bot(b, side, id)
				continue
			var v := int(r(inp[id][side if b.oar[0] == b.oar[1] else 0] * 100))
			var d: int = (v - b.seen[side] + 64) % 64
			b.seen[side] = v
			for k in d if d <= 3 else 0:
				_stroke(b, side)
		_float(b, dt)
	for i in boats.size():
		for j in range(i + 1, boats.size()):
			_crash(boats[i], boats[j])

func _float(b: Dictionary, dt: float) -> void:
	b.bump = maxf(0, b.bump - dt)
	# Kiel: Querbewegung wird stark gebremst
	var fx := sin(b.h)
	var fz := cos(b.h)
	var fwd: float = clampf((b.vx * fx + b.vz * fz) * exp(-DRAG * dt), -1, TOP)
	var side: float = (b.vx * fz - b.vz * fx) * exp(-4 * dt)
	b.vx = fx * fwd + fz * side
	b.vz = fz * fwd - fx * side
	b.w *= exp(-TURN_DRAG * dt)
	b.h += b.w * dt
	var u := tangent(pts, b.idx)
	b.x += b.vx * dt + u[0] * CURRENT * dt
	b.z += b.vz * dt + u[1] * CURRENT * dt
	# Ufer
	var best: int = b.idx
	var bd := INF
	for i in range(maxi(0, b.idx - 30), mini(pts.size() - 1, b.idx + 30) + 1):
		var dx: float = pts[i][0] - b.x
		var dz: float = pts[i][1] - b.z
		if dx * dx + dz * dz < bd:
			bd = dx * dx + dz * dz
			best = i
	b.idx = best
	u = tangent(pts, best)
	var off: float = (b.x - pts[best][0]) * -u[1] + (b.z - pts[best][1]) * u[0]
	var lim := WIDTH / 2 - BOAT_R
	if absf(off) > lim:
		var nx: float = -u[1] * signf(off)
		var nz: float = u[0] * signf(off)
		b.x -= nx * (absf(off) - lim)
		b.z -= nz * (absf(off) - lim)
		var vn: float = b.vx * nx + b.vz * nz
		if vn > 0:
			b.vx -= vn * nx * 1.5
			b.vz -= vn * nz * 1.5
		if vn > 1.2:
			b.bump = 0.4
		b.vx *= 0.97
		b.vz *= 0.97
		# Vom Ufer wegdrehen
		var da: float = atan2(u[0], u[1]) - b.h
		b.w += atan2(sin(da), cos(da)) * 2 * dt
	for q: Array in rocks:
		var d := hyp(b.x - q[0], b.z - q[1])
		var least: float = q[2] + BOAT_R
		if d >= least or d == 0:
			continue
		var nx: float = (b.x - q[0]) / d
		var nz: float = (b.z - q[1]) / d
		b.x = q[0] + nx * least
		b.z = q[1] + nz * least
		var vn: float = b.vx * nx + b.vz * nz
		if vn < 0:
			b.vx -= vn * nx * 1.6
			b.vz -= vn * nz * 1.6
			if vn < -1.2:
				b.bump = 0.6
		b.vx *= 0.6
		b.vz *= 0.6
	if b.idx >= pts.size() - 2 or b.z < pts[-1][1]:
		b.fin = int(r(t * 1000))

func _crash(a: Dictionary, c: Dictionary) -> void:
	var d := hyp(c.x - a.x, c.z - a.z)
	var least := BOAT_R * 2 + 0.25
	if d >= least or d == 0:
		return
	var nx: float = (c.x - a.x) / d
	var nz: float = (c.z - a.z) / d
	var o := (least - d) / 2
	a.x -= nx * o
	a.z -= nz * o
	c.x += nx * o
	c.z += nz * o
	var vr: float = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz
	if vr < 0:
		var q := -vr * 0.8
		a.vx -= nx * q
		a.vz -= nz * q
		c.vx += nx * q
		c.vz += nz * q
		a.w += (rng.next() - 0.5) * 0.6
		c.w += (rng.next() - 0.5) * 0.6

## w je Boot: Zeit seit dem letzten Schlag links und rechts, Fortschritt (0 bis 1), Zielzeit
func snap() -> Dictionary:
	var p := {}
	var w := []
	for b: Dictionary in boats:
		for id: int in b.oar:
			p[id] = [r2(b.x), r2(b.z), r2(b.h), 1 if b.bump > 0 else 0, r2(hyp(b.vx, b.vz))]
		w.append_array([r2(minf(9, t - b.last[0])), r2(minf(9, t - b.last[1])), r2(b.idx / float(pts.size() - 1)), b.fin])
	return {p = p, w = w}

func done() -> bool:
	return t * 1000 >= duration or boats.all(func(b: Dictionary) -> bool: return b.fin > 0)

func scores() -> Dictionary:
	var out := {}
	for i in teams.size():
		var b: Dictionary = boats[i]
		for id: int in teams[i]:
			out[id] = 1000 + r((duration - b.fin) / 100) if b.fin else r(b.idx * STEP)
	return out
