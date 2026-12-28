class_name PinballSim
extends Rt
## Flipper-Trio: Drei teilen sich die Arme und zünden Sterne an, der Einzelne kippt den Tisch.

const W := 3.05
const TOP := -6.0
const BOTTOM := 6.2
const R := 0.27
const G := 3.5
const FAST := 9.0
## Arme: Drehpunkt x, z, Richtung (1 = zeigt nach rechts), Länge
const ARMS := [[-1.75, 4.45, 1.0, 1.42], [1.75, 4.45, -1.0, 1.42], [2.15, 0.95, -1.0, 1.3]]
const DOWN := 0.45
const UP := -0.5
const SPIN := 15.0
const FALL := 8.0
## So lange (s) bleibt ein gedrückter Arm höchstens oben: Festhalten kann die Kugel niemand
const HOLD := 0.6
const BUMPS := [[-1.3, -1.9, 0.52], [1.2, -2.4, 0.52], [-0.1, -0.5, 0.45]]
const STARS := [[-2.1, -4.0], [-1.1, -4.75], [0.0, -5.05], [1.1, -4.75], [2.1, -4.0]]
const STAR_R := 0.5
const BALLS := 3
const TILT := 3.2
const HEAT := 1.5
const LOCK := 2.5
const DROP := 1.0
const REVEAL := 0.7
## Banden als Strecken x1, z1, x2, z2
const WALLS := [[-W, TOP, -W, 7.0], [W, TOP, W, 7.0], [-W, TOP, W, TOP], [-W, -4.9, -1.9, TOP], [W, -4.9, 1.9, TOP], [-W, 3.2, -1.75, 4.45], [W, 3.2, 1.75, 4.45], [W, 0.05, 2.15, 0.95]]

var solo := 0
var crew: Array = []
var arms: Array = []
var ball := {x = 0.0, z = 0.0, vx = 0.0, vz = 0.0, wait = DROP, slow = 0.0, by = -1, at = -1, row = 0, x0 = 0.0, z0 = 0.0, near = 0.0}
## Je Stern: wer ihn angezündet hat (Arm), -1 = aus
var lit: Array = [-1, -1, -1, -1, -1]
var lost := 0
var dir := 0.0
var heat := 0.0
var lock := 0.0
var bump := 0
## 0 = läuft, 1 = der Einzelne gewinnt, 2 = das Trio gewinnt
var over := 0
var end := 0.0
var think := 0.0
var bot_dir := 0.0

func fixed() -> Array:
	return ["solo", "crew"]

func start() -> void:
	solo = teams[0][0]
	crew = ids.slice(1)
	for i in 3:
		arms.append({a = DOWN, w = 0.0, on = false, bot = 0.0, cool = 0.0, hits = 0, up = 0.0, row = 0})
	_launch()

## Welcher Mitspieler hat welchen Arm? Zu zweit übernimmt der Erste auch den Seitenarm
func owner(arm: int) -> int:
	return crew[arm % crew.size()]

func stars_of(k: int) -> int:
	return lit.filter(func(o: int) -> bool: return o >= 0 and o % crew.size() == k).size()

func _launch() -> void:
	ball.x = (rng.next() - 0.5) * 2.4
	ball.z = -3.2
	ball.vx = (1 if rng.chance(0.5) else -1) * (0.8 + rng.next() * 1.4)
	ball.vz = 0.0
	ball.by = -1
	ball.at = -1
	ball.row = 0
	ball.near = 0.0
	for s: Dictionary in arms:
		s.row = 0

## Kugel an einer Strecke mit Dicke thick abprallen lassen. spin: Drehtempo eines Arms um den Anfang der Strecke
func _wall(x1: float, z1: float, x2: float, z2: float, thick: float, rest: float, spin := 0.0) -> bool:
	var dx := x2 - x1
	var dz := z2 - z1
	var k: float = clampf(((ball.x - x1) * dx + (ball.z - z1) * dz) / (dx * dx + dz * dz), 0, 1)
	var px := x1 + dx * k
	var pz := z1 + dz * k
	var nx: float = ball.x - px
	var nz: float = ball.z - pz
	var l := hyp(nx, nz)
	if l >= R + thick or l < 1e-6:
		return false
	nx /= l
	nz /= l
	ball.x = px + nx * (R + thick)
	ball.z = pz + nz * (R + thick)
	var vn: float = (ball.vx + spin * (pz - z1)) * nx + (ball.vz - spin * (px - x1)) * nz
	if vn < 0:
		ball.vx -= (1 + rest) * vn * nx
		ball.vz -= (1 + rest) * vn * nz
	return true

func _bot(i: int, dt: float) -> void:
	var a: Array = ARMS[i]
	var s: Dictionary = arms[i]
	var id := owner(i)
	s.cool -= dt
	if s.bot > 0:
		s.bot -= dt
		s.on = s.bot > 0
		return
	s.on = false
	if ball.wait > 0 or s.cool > 0:
		return
	# Wo ist die Kugel gleich? Liegt sie dann auf dem Arm, drücken
	var ahead := 0.07 + rng.gauss(0, by(id, 0.06, 0.04, 0.022))
	var x: float = ball.x + ball.vx * ahead
	var z: float = ball.z + ball.vz * ahead + 0.5 * G * ahead * ahead
	var u: float = (x - a[0]) * a[2] / a[3]
	var line: float = a[1] + tan(DOWN) * u * a[3]
	# Der Seitenarm schlägt höchstens zweimal nacheinander, dann lässt er die Kugel zu den anderen hinunter
	if i == 2 and s.row >= 2:
		return
	if u > 0.3 and u < 1.08 and z > line - 0.55 and z < line + 0.25 and ball.vz > -1:
		s.cool = 0.35
		if rng.chance(by(id, 0.8, 0.88, 0.96)):
			s.bot = 0.2
			s.row += 1

func _sub(dt: float) -> void:
	for s: Dictionary in arms:
		s.up = s.up + dt if s.on else 0.0
		var on: bool = s.on and s.up < HOLD
		var v: float = (SPIN if on else FALL) * dt
		var d := clampf((UP if on else DOWN) - s.a, -v, v)
		s.a += d
		s.w = d / dt
	if ball.wait > 0:
		return
	ball.vz += G * dt
	ball.vx += dir * TILT * dt
	var sp := hyp(ball.vx, ball.vz)
	if sp > FAST:
		ball.vx *= FAST / sp
		ball.vz *= FAST / sp
	ball.x += ball.vx * dt
	ball.z += ball.vz * dt
	ball.near += dt
	if hyp(ball.x - ball.x0, ball.z - ball.z0) > 1.3:
		ball.x0 = ball.x
		ball.z0 = ball.z
		ball.near = 0.0
	for q: Array in WALLS:
		_wall(q[0], q[1], q[2], q[3], 0.12, 0.45)
	for i in 3:
		var a: Array = ARMS[i]
		var s: Dictionary = arms[i]
		if _wall(a[0], a[1], a[0] + a[2] * cos(s.a) * a[3], a[1] + sin(s.a) * a[3], 0.17, 0.12, s.w * a[2]) and s.w < -2:
			s.hits += 1
			ball.by = i
			ball.row = 0
			if i < 2:
				arms[2].row = 0
	for i in 3:
		var b: Array = BUMPS[i]
		var dx: float = ball.x - b[0]
		var dz: float = ball.z - b[1]
		var l := hyp(dx, dz)
		l = l if l else 0.01
		if l >= b[2] + R:
			continue
		ball.x = b[0] + dx / l * (b[2] + R)
		ball.z = b[1] + dz / l * (b[2] + R)
		var v := maxf(3.6, hyp(ball.vx, ball.vz) * 0.85)
		# Nie zweimal genau gleich, sonst pendelt die Kugel ewig zwischen Puffer und Bande.
		# Immer wieder derselbe Puffer oder schon lange an einer Stelle: Er schleudert sie zur Mitte hinunter
		ball.row = ball.row + 1 if ball.at == i else 1
		ball.at = i
		var way := atan2(dz, dx) + rng.gauss(0, 0.12)
		if ball.row > 3 or ball.near > 3:
			ball.row = 0
			ball.near = 0.0
			way = atan2(2.0 - ball.z, -ball.x)
			v = 5.0
			ball.x = b[0] + cos(way) * (b[2] + R)
			ball.z = b[1] + sin(way) * (b[2] + R)
		ball.vx = cos(way) * v
		ball.vz = sin(way) * v
		bump = i + 1 + (bump / 10 + 1) * 10
	for i in 5:
		if lit[i] < 0 and hyp(ball.x - STARS[i][0], ball.z - STARS[i][1]) < STAR_R:
			lit[i] = maxi(0, ball.by)
	if ball.z > BOTTOM:
		lost += 1
		ball.wait = DROP
		_launch()

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	if over:
		end -= dt
		return
	if ball.wait > 0:
		ball.wait -= dt
	var want := 0.0
	if bots.has(solo):
		think -= dt
		if think <= 0:
			think = by(solo, 0.4, 0.26, 0.15) * (0.7 + rng.next() * 0.6)
			# Unten in die Lücke zur Mitte drücken, sonst den Tisch schonen
			var press: bool = ball.wait <= 0 and ball.z > 1.4 and ball.vz > 0 and heat < HEAT * 0.85 and absf(ball.x) > 0.15
			bot_dir = -signf(ball.x) if press else 0.0
		want = bot_dir
	else:
		want = signf(r(inp[solo][0] * 2))
	if lock > 0:
		lock -= dt
		dir = 0.0
		if lock <= 0:
			heat = 0.0
	else:
		dir = want
		heat = heat + dt if want else maxf(0, heat - dt * 0.6)
		if heat >= HEAT:
			lock = LOCK
			dir = 0.0
	for i in 3:
		if bots.has(owner(i)):
			_bot(i, dt)
		else:
			arms[i].on = inp[owner(i)][2]
	for k in 8:
		_sub(dt / 8)
	# Liegen geblieben? Kleiner Schubs
	ball.slow = ball.slow + dt if ball.wait <= 0 and hyp(ball.vx, ball.vz) < 0.5 else 0.0
	if ball.slow > 2.5:
		ball.vx += rng.next() - 0.5
		ball.vz -= 2
		ball.slow = 0.0
	if lit.min() >= 0:
		over = 2
	elif lost >= BALLS or ms >= duration:
		over = 1
	if over:
		end = REVEAL

## w: Kugel x, z, wartet, verlorene Kugeln, Ausgang, letzter Puffer, Kippen, dann je Arm der Winkel, je Arm die Treffer, je Stern an oder aus
func snap() -> Dictionary:
	var p := {solo: [dir, r2(1.0 if lock > 0 else heat / HEAT), 0, 1 if lock > 0 else 0, lost]}
	for k in crew.size():
		p[crew[k]] = [0, 0, 0, 0, stars_of(k)]
	var w := [r2(ball.x), r2(ball.z), 1 if ball.wait > 0 else 0, lost, over, bump, r2(dir)]
	for s: Dictionary in arms:
		w.append(r2(s.a))
	for s: Dictionary in arms:
		w.append(s.hits)
	for k: int in lit:
		w.append(1 if k >= 0 else 0)
	return {p = p, w = w}

func done() -> bool:
	return over > 0 and end <= 0

func scores() -> Dictionary:
	var out := {solo: (1000 if over == 2 else 2000) + lost}
	for k in crew.size():
		out[crew[k]] = (3000 if over == 2 else 0) + stars_of(k)
	return out
