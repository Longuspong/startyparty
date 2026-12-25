extends SoloGame
## Wackelturm: Der Block pendelt, Tippen lässt ihn fallen. Was übersteht, bricht ab. Gemessen in einem Feld, das 400 breit ist.

const LONG := 30000.0
const U := 1 / 40.0
const H := 28 * U
const DEEP := 2.2
const PAL := ["3a86ff", "ef476f", "ffd166", "2bd46f", "9b5de5", "ff8a1f"]
var dir0 := 1
var jitter: Array = []
var below := {x = 100.0, w = 200.0}
var cur := {x = 0.0, w = 200.0, dir = 1}
var level := 0
var moving: Node3D
var falls: Array = []
## Gesetzte Blöcke: [x, Breite, wo der pendelnde Block beim Tippen war]
var placed: Array = []
var fell := false
var cam_y := 0.0
var hop := 1.0
var last_t := 0.0

static func setup(sd: int) -> Array:
	var rng := Rng.new(sd)
	var d := 1 if rng.chance(0.5) else -1
	var j := []
	for i in 60:
		j.append(0.9 + rng.next() * 0.25)
	return [d, j]
static func speed(n: int, j: Array) -> float:
	return (0.17 + n * 0.012) * j[n % j.size()]

## Ein Bot stapelt wirklich: Er tippt, wenn er den Block über dem Turm sieht, mit einem Zeitfehler je nach Stufe
static func trace(diff_: String, sd: int, id: String) -> Dictionary:
	var su := setup(sd)
	var rng := sim_rng(sd, "tower:" + id)
	var err: float = skill(diff_, 160, 100, 60)
	var late: float = skill(diff_, 40, 20, 8)
	const DT := 1000.0 / 60
	var bx := 100.0
	var bw := 200.0
	var n := 0
	var cx := 0.0 if su[0] > 0 else 200.0
	var cd: int = su[0]
	var tap := -1.0
	var steps := []
	var t := 0.0
	while t < LONG:
		var v := speed(n, su[1])
		if tap < 0:
			var d := (bx - cx) * cd
			if d > 0 and d / v < 700:
				tap = t + d / v + late + rng.gauss(0, err)
		if tap >= 0 and t >= tap:
			tap = -1.0
			var l := maxf(cx, bx)
			var q := minf(cx + bw, bx + bw)
			if q - l <= 2:
				return {score = float(n), fin = r(t), steps = steps}
			if absf(cx - bx) >= 5:
				bx = l
				bw = q - l
			n += 1
			steps.append([r(t), n])
			cd = -su[0] if n % 2 else su[0]
			cx = -bw if cd > 0 else 400.0
			t += DT
			continue
		cx += cd * v * DT
		if cx > 400 - bw + 40:
			cd = -1
		if cx < -40:
			cd = 1
		t += DT
	return {score = float(n), fin = LONG, steps = steps}

func scene() -> void:
	var su := setup(Net.game_seed)
	dir0 = su[0]
	jitter = su[1]
	cur = {x = 0.0 if dir0 > 0 else 200.0, w = 200.0, dir = dir0}
	Kulisse.side(self, "wiese", {back = 1})
	Bau.one(Bau.cyl(3.1, 3.3, 0.3, 32), "e9c58c").node(self, 0, -0.17)
	fig(who, 0.75)
	_block(below.x, below.w, 0)
	moving = _block(cur.x, cur.w, 1)

func _block(x: float, w: float, n: int) -> Node3D:
	return Bau.one(Bau.rbox(w * U, H, DEEP, minf(0.07, w * U * 0.3)), PAL[n % 6], {lit = 0.12}).node(self, (x + w / 2 - 200) * U, (n + 0.5) * H)

func look(_snap: bool) -> void:
	var v: Vector2 = main.size()
	# 11,5 breit und 10 hoch müssen ins Bild
	var d: float = maxf(10.0, 11.5 / (v.x / v.y)) / 2 / tan(deg_to_rad(17))
	main.eye(Vector3(0, cam_y + 4.5, d), Vector3(0, cam_y + 3, 0), 34)

func my_score() -> float:
	return level

func touch(_i: int, _at: Vector2, down: bool, _t: float) -> void:
	if down:
		drop()
func _unhandled_key_input(e: InputEvent) -> void:
	if e.pressed and not e.is_echo() and e.physical_keycode in [KEY_SPACE, KEY_ENTER]:
		drop()

func drop() -> void:
	if fell or not plays or over.has(me) or clock() <= 0:
		return
	_swing(clock() * 1000)
	var l := maxf(cur.x, below.x)
	var q := minf(cur.x + cur.w, below.x + below.w)
	Sfx.buzz(15)
	if q - l <= 2:
		_fall()
		Sfx.play("bad")
		Sfx.buzz(160)
		main.say("Runtergefallen!", 2.0)
		_tell(true)
		done(level)
		return
	# Fast genau getroffen zählt als perfekt
	var snug := absf(cur.x - below.x) < 5
	if _land(below.x if snug else l, below.w if snug else q - l):
		Sfx.play("good")
		main.say("Perfekt!", 0.8)
	else:
		Sfx.play("tap")
	_tell(true)

func _fall() -> void:
	fell = true
	falls.append({n = moving, v = Vector3(cur.dir * 2, 0, 0), spin = cur.dir * 2.0, life = 3.0})

## Der Block landet, Überstand bricht ab
func _land(nx: float, nw: float) -> bool:
	var perfect: bool = nx == below.x and nw == below.w
	if perfect:
		puff(Vector3((nx + nw / 2 - 200) * U, (level + 1.6) * H, DEEP / 2), ["ffd166", "ffffff", "2bd46f"], 20, 3, 6)
	else:
		for c: Array in [[cur.x, nx - cur.x, -1], [nx + nw, cur.x + cur.w - nx - nw, 1]]:
			if c[1] >= 1:
				falls.append({n = _block(c[0], c[1], level + 1), v = Vector3(c[2] * 1.2, 0.5, 0), spin = c[2] * -1.5, life = 2.5})
	placed.append([nx, nw, cur.x])
	level += 1
	moving.queue_free()
	_block(nx, nw, level)
	below = {x = nx, w = nw}
	var d := -dir0 if level % 2 else dir0
	cur = {x = -nw if d > 0 else 400.0, w = nw, dir = d}
	moving = _block(cur.x, nw, level + 1)
	hop = 0.0
	return perfect

func _swing(t: float) -> void:
	if t > last_t:
		cur.x += cur.dir * speed(level, jitter) * (t - last_t)
		if cur.x > 400 - cur.w + 40:
			cur.dir = -1
		if cur.x < -40:
			cur.dir = 1
	last_t = maxf(t, last_t)

func _tell(at_once := false) -> void:
	tally(level)
	mirror([placed.slice(-3), level, cur.x, cur.dir, fell], at_once)

func draw(dt: float, t_: float) -> void:
	var t := t_ * 1000
	if plays and t > 0 and not over.has(me):
		_swing(minf(t, LONG))
		_tell()
		if t >= LONG:
			main.say("Zeit um!", 1.6)
			done(level)
	elif not plays and seen.has(who):
		_follow(t_)
	if not fell:
		moving.position.x = (cur.x + cur.w / 2 - 200) * U
	for f: Dictionary in falls.duplicate():
		f.life -= dt
		f.v.y -= 14 * dt
		f.n.position += f.v * dt
		f.n.rotation.z += f.spin * dt
		if f.life <= 0:
			f.n.queue_free()
			falls.erase(f)
	# Die Figur steht oben auf dem Turm und hüpft mit jedem Block hoch
	hop = minf(1, hop + dt / 0.35)
	var top := (level + 1) * H
	var f: Node3D = figs[who]
	f.position = Vector3((below.x + below.w / 2 - 200) * U, top - (1 - hop) * H + sin(hop * PI) * 0.5 + breathe(f, dt), 0.2)
	f.rotation.y = sin(time * 1.5) * 0.3
	cam_y += (maxf(0, top - 3) - cam_y) * minf(1, dt * 3)

func _follow(t: float) -> void:
	var s: Array = seen[who][1]
	var from: int = s[1] - s[0].size()
	while level < s[1]:
		var q: Array = s[0][maxi(0, level - from)]
		cur.x = q[2]
		_land(q[0], q[1])
	if s[4]:
		if not fell:
			cur.x = s[2]
			_fall()
	else:
		cur.x = clampf(s[2] + s[3] * speed(level, jitter) * (t - seen[who][0]) * 1000, -40, 440 - cur.w)
