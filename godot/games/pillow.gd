extends RtGame
## Kissen-Kanone, von der Seite: hohe und tiefe Kissen. Gerechnet wird in pillow_sim.gd.

const LOW := 0.3
const HIGH := 1.0
var boss := 0
var gun: MeshInstance3D
var gunner: Node3D
var pals := {}
var pool: Array[Node3D] = []
var seq := 0
var ducks := 0
var high := false

func make() -> Rt:
	return PillowSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.side(self, "zelt", {back = -1.4, tall = 13 if main.upright() else 9, front = 1.7})
	var spots := Bau.new()
	for x: float in PillowSim.SLOTS + [0.8]:
		spots.m(Bau.cyl(0.72, 0.72, 0.02, 28), "ffe9b0", x, 0.02, 0, {lit = 0.7})
	spots.node(self, 0, 0, 0, false)
	boss = Net.teams[0][0]
	var b := Bau.new().m(Bau.cyl(0.42, 0.5, 1.5, 22), Bau.BLUE, 0, 0.75, 0, {rz = PI / 2}).m(Bau.ball(0.5, 20), Bau.BLUE, 0.75, 0.75, 0, {sx = 0.6})
	b.m(Bau.torus(0.42, 0.1, 8, 26), Bau.SUN, -0.76, 0.75, 0, {ry = PI / 2}).m(Bau.cyl(0.38, 0.38, 0.03, 20), Bau.INK, -0.76, 0.75, 0, {rz = PI / 2})
	for z: float in [-0.55, 0.55]:
		b.m(Bau.cyl(0.38, 0.38, 0.2, 18), "7a5234", 0.1, 0.38, z, {rx = PI / 2}).m(Bau.cyl(0.13, 0.13, 0.24, 12), Bau.SUN, 0.1, 0.38, z, {rx = PI / 2})
	gun = b.node(self, PillowSim.CANNON_X)
	gunner = fig(boss, 0.85)
	gunner.position = Vector3(PillowSim.CANNON_X + 0.3, 1.1, 0)
	gunner.rotation.y = -PI / 2 + 0.7
	tag(boss).position = Vector3(PillowSim.CANNON_X + 0.3, 2.75, 0)
	for id: int in ids:
		if id == boss:
			continue
		var f := fig(id, 0.9)
		var x: float = raw.p[id][0]
		f.position.x = x
		f.rotation.y = PI / 2 - 0.7
		var hearts: Array[Node3D] = []
		for k in PillowSim.HEARTS:
			hearts.append(Bau.one(Bau.heart(0.15), Bau.PINK, {lit = 0.5}).node(self, x + (k - (PillowSim.HEARTS - 1) / 2.0) * 0.36, 2.15, 0, false))
		var t := tag(id)
		t.position = Vector3(x, 1.85, 0)
		pals[id] = {g = f, hearts = hearts, hp = PillowSim.HEARTS, squash = 1.0, tag = t}
	for i in 8:
		_pillow()
	if plays:
		main.tasten.setup([{label = "tief" if me == boss else "ducken", icon = "ab", look = "blue"}, {label = "hoch" if me == boss else "springen", icon = "auf"}])
		main.tasten.pressed.connect(_press)

func _pillow() -> Node3D:
	var g := Bau.new().m(Bau.rbox(0.72, 0.42, 0.72, 0.2), "ffffff", 0, 0, 0, {lit = 0.15}).m(Bau.rbox(0.75, 0.12, 0.75, 0.05), "ff8fb7").node(self)
	g.visible = false
	pool.append(g)
	return g

func begin() -> void:
	if plays:
		main.say("Du bist die Kanone!" if me == boss else "Weich den Kissen aus!", 2.5)

func look(snap: bool) -> void:
	main.aim(Vector3(0, 0.6, 0), 3, 0, [Vector3(-4.7, 0, 0.3), Vector3(5.0, 0, 0.3), Vector3(-4.7, 2.9, 0), Vector3(5.0, 2.9, 0)], 0.34 if main.upright() else 0.1, main.foot() if main.upright() else 0.2, snap)

func _press(i: int) -> void:
	if me == boss:
		high = i == 1
		seq += 1
		Sfx.play("tap")
	elif i == 1:
		seq += 1
		Sfx.play("step")
	else:
		ducks += 1
		Sfx.play("tap")
	_tell()

func _tell() -> void:
	if me == boss:
		steer(0.5 if high else -0.5, (seq % 50) / 100.0, true)
	else:
		steer((seq % 50) / 100.0, (ducks % 50) / 100.0, false)

func draw(dt: float, _t: float) -> void:
	var sec := maxf(0, now)
	var n := int(raw.w[3])
	# Das Rohr zielt erst sichtbar hoch oder tief, dann knallt es
	var tilt := 0.0
	var out: int = raw.p[boss][2]
	for i in n:
		if raw.w[4 + i * 3] / 1000 > sec:
			tilt = -0.3 if raw.w[5 + i * 3] == 1 else 0.26
			out -= 1
	gun.rotation.z = lerpf(gun.rotation.z, tilt, minf(1, dt * 16))
	if rose("shots", out):
		gun.position.x = PillowSim.CANNON_X + 0.35
		puff(Vector3(PillowSim.CANNON_X - 0.8, 0.75, 0), ["ffffff", "ffd1e3"], 8, 2, 3)
		Sfx.play("thud")
	gun.position.x = lerpf(gun.position.x, PillowSim.CANNON_X, minf(1, dt * 8))
	gunner.position = Vector3(gun.position.x + 0.3, 1.1 + breathe(gunner, dt), 0)
	while pool.size() < n:
		_pillow()
	for i in pool.size():
		var g := pool[i]
		g.visible = false
		if i >= n:
			continue
		var t0: float = raw.w[4 + i * 3] / 1000
		var x: float = PillowSim.SPAWN_X - raw.w[6 + i * 3] * maxf(0, sec - t0)
		g.visible = sec >= t0 and x > PillowSim.END_X
		g.position = Vector3(x, HIGH if raw.w[5 + i * 3] == 1 else LOW, 0)
		g.rotation.z = sin((sec - t0) * 14) * 0.15
	for id: int in pals:
		var f: Dictionary = pals[id]
		var e: Array = s.p[id]
		var st: int = raw.p[id][3]
		var hp: int = raw.p[id][2]
		if rose([id, "hits"], PillowSim.HEARTS - hp):
			puff(Vector3(e[0], 0.8, 0), ["ffffff", "ffd1e3", "ffd166"], 22, 3, 5)
			Sfx.play("bad")
			if id == me or me == boss:
				Sfx.buzz(120 if id == me else 30)
		for k in f.hearts.size():
			f.hearts[k].visible = k < hp
		f.tag.position.y = 1.85 + e[1]
		f.squash = lerpf(f.squash, 0.5 if raw.p[id][4] == 1 and st != 2 else 1.0, minf(1, dt * 25))
		var y := breathe(f.g, dt)
		for h: Node3D in f.hearts:
			h.position.y = 2.15 + e[1] + y
		f.g.scale.y *= f.squash
		f.g.position.y = e[1] + y
		f.g.rotation.z = 1.35 if st == 2 else 0.0
		f.g.visible = st != 3 or sin(time * 25) > 0
	main.info("Noch dabei: %d/%d" % [raw.w[0], raw.w[1]])

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] >= (3 if id == boss else 2):
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
