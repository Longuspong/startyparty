extends SoloGame
## Sternen-Echo: Planet, Mond, Stern und Ufo leuchten auf. Reihenfolge merken und nachtippen.

const LONG := 45000.0
const FIELDS := [["ff4f7b", -1, -1], ["3f9bff", 1, -1], ["ffc93d", -1, 1], ["2fd08a", 1, 1]]
var order: Array = []
var fields: Array = []
var sky: Node3D
var level := 1
var best := 0
var pos := 0
var mode := "wait"
var word := ""
## Was wann passiert: [Sekunde, Aufgabe]
var plan: Array = []
var flashes := 0
var wins := 0
var last := [0, 0]

static func show_ms(level_: int) -> float:
	return 500 + level_ * maxf(260, 560 - level_ * 25)

static func trace(d: String, sd: int, id: String) -> Dictionary:
	var rng := sim_rng(sd, "simon:" + id)
	var span: float = skill(d, 4.6, 7, 9.2) + rng.gauss(0, 0.8)
	var tap: float = skill(d, 640, 470, 360)
	var steps := []
	var t := 0.0
	var top := 0
	var n := 1
	while true:
		t += show_ms(n)
		var fail := 0.02 + 0.96 / (1 + exp(-(n - span) / 0.7))
		var at := rng.whole(0, n - 1) if rng.next() < fail else -1
		for k in n:
			t += tap * (0.7 + rng.next() * 0.6) + (250 if k == 0 else 0)
			if t >= LONG:
				return {score = float(top), fin = LONG, steps = steps}
			if k == at:
				return {score = float(top), fin = r(t), steps = steps}
		top = n
		steps.append([r(t), top])
		t += 700
		n += 1
	return {}

## Umriss eines Viertels: außen herum, innen zurück
static func _quarter(a: float) -> Array:
	var p := []
	const W := 0.05
	for i in 21:
		var u := a - PI / 4 + W + (PI / 2 - 2 * W) * i / 20.0
		p.append(Vector2(cos(u), sin(u)) * 3.85)
	for i in 13:
		var u := a + PI / 4 - W * 2.2 - (PI / 2 - 4.4 * W) * i / 12.0
		p.append(Vector2(cos(u), sin(u)) * 1.2)
	return p

static func _motif(i: int) -> Bau:
	var b := Bau.new()
	match i:
		0: b.m(Bau.ball(0.58, 20), "ff6f91", 0, 0.2).m(Bau.torus(0.86, 0.1, 8, 36), "ffd9a8", 0, 0.2, 0, {rx = PI / 2 - 1.05, ry = 0.32})
		1:
			var p := []
			for k in 25:
				var a := 0.62 + (TAU - 1.24) * k / 24.0
				p.append(Vector2(cos(a), sin(a)) * 0.78)
			for k in 13:
				var a := -1.33 - (TAU - 2.66) * k / 12.0
				p.append(Vector2(0.47, 0) + Vector2(cos(a), sin(a)) * 0.45)
			b.m(Bau.shape(p, 0.26), "eaf4ff", 0, 0, 0, {rx = -PI / 2, rz = 0.55})
		2: b.m(Bau.star(0.88, 0.52, 0.26), "ffe27a", 0, 0, 0, {rx = -PI / 2})
		3:
			b.m(Bau.ball(0.4, 16), "d8fff0", 0, 0.2, -0.2).m(Bau.ball(0.88, 20), "4fe3a6", 0, 0.2, 0.12, {sz = 0.42, sy = 0.6}).m(Bau.ball(0.62, 16), "1f9d6a", 0, 0.16, 0.3, {sz = 0.34, sy = 0.6})
			for x: float in [-0.52, 0.0, 0.52]:
				b.m(Bau.ball(0.09, 10), "fff6cf", x, 0.72 - absf(x) * 0.28, 0.16)
	return b

func scene() -> void:
	var rng := Rng.new(Net.game_seed)
	for i in 40:
		order.append(rng.whole(0, 3))
	sky = Kulisse.around(self, "simon", "neon", -0.1)
	var cyan := {rx = PI / 2, lit = 0.85}
	Bau.new().m(Bau.cyl(4.42, 4.6, 0.55, 56), "4a3192", 0, -0.24).m(Bau.torus(4.4, 0.08, 8, 72), "7fe3ff", 0, 0.06, 0, cyan).m(Bau.cyl(0.92, 1.0, 0.4, 28), "2b1a5e", 0, 0.2).m(Bau.torus(0.9, 0.06, 8, 32), "7fe3ff", 0, 0.42, 0, cyan).m(Bau.ball(0.42, 18), "fff3c9", 0, 0.55, 0, {lit = 0.55}).node(self)
	var rays := Bau.new()
	for k in 12:
		var b := k / 12.0 * TAU
		rays.m(Bau.box(0.1, 0.03, 0.24), "ffffff", cos(b) * 1.3, 0, sin(b) * 1.3, {ry = PI / 2 - b, lit = 0.9})
	var ray := rays.mesh()
	for i in 4:
		var f: Array = FIELDS[i]
		var a := atan2(f[2], f[1])
		var mid := Vector3(cos(a) * 2.62, 0, sin(a) * 2.62)
		var g := Node3D.new()
		g.position = Vector3(cos(a), 0, sin(a)) * 0.1
		add_child(g)
		var mats := [Bau.own(), Bau.own(), Bau.own()]
		Bau.one(Bau.shape(_quarter(a), 0.32), f[0], {rx = PI / 2}).node(g, 0, 0.4, 0, true, mats[0])
		Bau.one(Bau.cyl(1.08, 1.14, 0.12, 36), "2b1a5e").node(g, mid.x, 0.46, mid.z, true, mats[1])
		var pic := _motif(i).node(g, mid.x, 0.56, mid.z, true, mats[2])
		pic.rotation.x = 0.12
		var on := Kit.add(g, ray, Bau.mat(), mid + Vector3(0, 0.56, 0))
		fields.append({g = g, mats = mats, pic = pic, ray = on, lit = 0.0, glow = 0.0})
	# Alle Mitspieler schauen vom Rand zu
	for id: int in ids:
		var f := fig(id, 0.95)
		var mine := id == who
		var at := Node3D.new()
		add_child(at)
		hang(at, f)
		f.rotation.x = -0.95
		Bau.one(Bau.cyl(0.78, 0.84, 0.08, 28), Bau.SUN if mine else Color("4a3192"), {lit = 0.3 if mine else 0.0}).node(at, 0, -0.3, -0.42)
	if plays:
		plan.append([0.0, _show])

func look(snap: bool) -> void:
	var tall: bool = main.upright()
	# Fast senkrecht von oben: Man tippt immer das Feld, das man meint
	var pts := [Vector3(-4.7, 0, 0), Vector3(4.7, 0, 0), Vector3(0, 0, -4.8), Vector3(0, 0, 7.2 if tall else 4.8)]
	if not tall:
		pts.append_array([Vector3(-7.2, 0, 0), Vector3(7.2, 0, 0)])
	main.aim(Vector3(0, 0, 1.2 if tall else 0.0), 79, 0, pts, 0.12, 0.04, snap)
	for i in ids.size():
		var f: Node3D = figs[ids[i]].get_parent()
		f.position = Vector3((i - (ids.size() - 1) / 2.0) * 2.1, 0.1, 6.3) if tall else Vector3(6.1 if i % 2 else -6.1, 0.1, -1.4 + i / 2 * 3.2)

func my_score() -> float:
	return best

func _later(sec: float, do: Callable) -> void:
	plan.append([maxf(now, 0) + sec, do])

func _show() -> void:
	mode = "show"
	pos = 0
	word = "Merken!"
	var speed := maxf(260, 560 - level * 25) / 1000
	for k in level:
		_later(0.5 + k * speed, func() -> void:
			pos = k + 1
			_flash(order[k], speed * 0.7)
			Sfx.play("count"))
	_later(0.5 + level * speed, func() -> void:
		mode = "input"
		pos = 0
		word = "Du bist dran!"
		_tell())

func _flash(i: int, sec: float) -> void:
	fields[i].lit = sec
	flashes += 1
	last = [i, sec]
	_tell()

func _tell() -> void:
	tally(best)
	mirror([flashes, last[0], last[1], level, pos, wins, word], true)

func touch(_i: int, at: Vector2, down: bool, _t: float) -> void:
	if not down or mode != "input" or over.has(me):
		return
	var p: Vector3 = main.under(at, 0.4)
	# Das ganze Viertel zählt, auch etwas über den Rand hinaus; die Mitte gehört niemandem
	var far := Vector2(p.x, p.z).length()
	if far < 0.95 or far > 5.4:
		return
	var i := (2 if p.z > 0 else 0) + (1 if p.x > 0 else 0)
	if i == order[pos]:
		pos += 1
		Sfx.play("tap")
		if pos >= level:
			best = level
			level += 1
			wins += 1
			word = "Richtig!"
			mode = "show"
			_win()
			_later(0.7, _show)
		_flash(i, 0.2)
	else:
		_flash(i, 0.2)
		Sfx.play("bad")
		Sfx.buzz(150)
		word = "Daneben!"
		_finish()

func _win() -> void:
	Sfx.play("good")
	puff(Vector3(0, 1.2, 0), FIELDS.map(func(f: Array) -> String: return f[0]), 30, 4, 6)
	figs[who].set_meta("joy", 0.7)

func _finish() -> void:
	mode = "done"
	main.say("%d geschafft" % best, 2.0)
	_tell()
	done(best)

func draw(dt: float, t: float) -> void:
	if plays and t >= 0:
		for q: Array in plan.filter(func(q: Array) -> bool: return q[0] <= t):
			plan.erase(q)
			if mode != "done":
				q[1].call()
		if t * 1000 >= LONG and mode != "done":
			_finish()
	elif seen.has(who):
		var s: Array = seen[who][1]
		if s[0] != flashes:
			flashes = s[0]
			fields[s[1]].lit = s[2]
		if s[5] != wins:
			wins = s[5]
			_win()
		level = s[3]
		pos = s[4]
		word = s[6]
	sky.rotation.y = sin(time * 0.06) * 0.03
	if t > 0 and word != "":
		main.info(word, pos / float(level))
	for f: Dictionary in fields:
		f.lit = maxf(0, f.lit - dt)
		f.glow = lerpf(f.glow, 1.0 if f.lit > 0 else 0.0, minf(1, dt * 22))
		# Feld, dunkle Scheibe, Motiv: Beim Leuchten wird das Motiv am hellsten
		f.mats[0].set_shader_parameter("glimmen", 0.02 + f.glow * 0.75)
		f.mats[1].set_shader_parameter("glimmen", f.glow * 0.6)
		f.mats[2].set_shader_parameter("glimmen", 0.14 + f.glow * 0.8)
		f.ray.visible = f.glow > 0.3
		f.ray.scale = Vector3.ONE * (0.85 + f.glow * 0.15)
		f.g.position.y = f.glow * 0.12
		f.pic.scale = Vector3.ONE * (1.06 + f.glow * 0.16)
	for id: int in figs:
		figs[id].position.y = breathe(figs[id], dt)
