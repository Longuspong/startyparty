extends RtGame
## Flipper-Trio: drei Arme gegen einen, der den Tisch kippt. Gerechnet wird in pinball_sim.gd.

const ARM_COL: Array[Color] = [Color("ffd166"), Color("2bd46f"), Color("3a86ff")]
const LOST := 3
const OVER := 4
const BUMP := 5
const DIR := 6
const ARM := 7
const HITS := 10
const STAR := 13
var solo := 0
var table := Node3D.new()
var arms: Array = []
var bumps: Array = []
var stars: Array = []
var ball: Node3D
var shine: Node3D
var tail: Array[Node3D] = []
var past: Array[Vector2] = []
var tilt := 0.0
var bump := 0
var over := 0
var locked := false

func make() -> Rt:
	return PinballSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "pinball", "neon", -0.6)
	add_child(table)
	solo = Net.teams[0][0]
	var b := Bau.new().m(Bau.rbox(6.7, 0.5, 12.8, 0.12), "6a3fd0", 0, -0.25, 0.1, {lit = 0.3}).m(Bau.box(6.2, 0.06, 12.4), "2f2173", 0, 0.02, 0.1, {lit = 0.5})
	for w: Array in PinballSim.WALLS:
		var e := minf(w[3], 6.4)
		var x: float = w[0] + signf(w[0]) * 0.14 if w[0] == w[2] else (w[0] + w[2]) / 2
		var z: float = w[1] - 0.14 if w[1] == w[3] else (w[1] + e) / 2
		b.m(Bau.rbox(Vector2(w[2] - w[0], e - w[1]).length() + 0.24, 0.5, 0.26, 0.08), "ff9ecb", x, 0.27, z, {ry = -atan2(e - w[1], w[2] - w[0]), lit = 0.35})
	b.node(table)
	for i in 3:
		var a: Array = PinballSim.ARMS[i]
		var c := ARM_COL[i]
		var o := {lit = 0.45}
		var g := Bau.new().m(Bau.rbox(a[3], 0.38, 0.32, 0.1), c, a[3] / 2 * a[2], 0.28, 0, o).m(Bau.cyl(0.26, 0.26, 0.46, 16), c, 0, 0.28, 0, o).m(Bau.cyl(0.17, 0.17, 0.42, 14), c, a[3] * a[2], 0.28, 0, o).node(table, a[0], 0, a[1])
		var id: int = sim.owner(i)
		var f := Node3D.new()
		if figs.has(id):
			# Zu zweit gehört dem Ersten auch der Seitenarm
			var m := Kit.figure("%s_idle" % Net.animal(id)[0])
			m.scale = Vector3.ONE * 0.75
			f.add_child(m)
			add_child(f)
		else:
			f = fig(id, 0.75 if i == 2 else 0.9)
		hang(table, f, Vector3(2.62, 0.05, 2.15) if i == 2 else Vector3(-2.35 if a[0] < 0 else 2.35, 0.05, 5.45))
		f.rotation.y = -0.7 if i == 2 else a[2] * 0.3
		var t := tag(id, 0.0075)
		hang(f, t, Vector3(0, 1.75, 0))
		var h := halo(c, 2.6, 0.55)
		hang(table, h, Vector3(a[0] + a[3] / 2 * a[2], 0.3, a[1]))
		h.visible = plays and id == me
		arms.append({d = a[2], g = g, f = f, y = f.position.y, id = id, mine = h.visible, up = 0.0, halo = h, a = PinballSim.DOWN})
	for i in 3:
		var q: Array = PinballSim.BUMPS[i]
		var c: Color = [Bau.PINK, Bau.BLUE, Bau.SUN][i]
		var g := Bau.new().m(Bau.cyl(q[2], q[2] * 1.1, 0.5, 20), "fffaf0", 0, 0.25, 0, {lit = 0.3}).m(Bau.cyl(q[2] * 0.78, q[2] * 0.78, 0.2, 20), c, 0, 0.56, 0, {lit = 0.6}).m(Bau.plate(q[2] * 1.25, q[2] * 1.12, 28), c, 0, 0.07, 0, {rx = -PI / 2, lit = 1.0}).node(table, q[0], 0, q[1])
		bumps.append({g = g, k = 0.0})
	for q: Array in PinballSim.STARS:
		var m := Bau.own(Color("6d62b8"))
		var g := Bau.one(Bau.star(0.42, 0.5, 0.12), Color.WHITE, {rx = -PI / 2, lit = 0.45}).node(table, q[0], 0.2, q[1], true, m)
		var h := halo(Color("ffd166"), 1.8, 0.5)
		hang(table, h, Vector3(q[0], 0.4, q[1]))
		h.visible = false
		stars.append({g = g, m = m, h = h, on = false})
	ball = Bau.one(Bau.ball(PinballSim.R, 20), Color.WHITE, {lit = 0.5}).node(table)
	shine = halo(Color.WHITE, 1.5, 0.5)
	hang(table, shine)
	for k in 6:
		var o := Kit.add(table, Kit.ball(0.22 - k * 0.03, 12), Kit.glow(Color("c9b8ff", 0.6 - k * 0.09)))
		tail.append(o)
	var s_ := fig(solo, 1.15)
	hang(table, s_, Vector3(0, 0.5, -6.5))
	hang(s_, tag(solo, 0.0085), Vector3(0, 2.2, 0))
	if plays and me == solo:
		main.tasten.setup([{label = "Kippen", icon = "links", look = "sun"}, {label = "Kippen", icon = "rechts", look = "blue"}])
	elif plays:
		main.tasten.setup([{label = "Flipp!", icon = "auf"}])
		main.tasten.pressed.connect(func(_i: int) -> void: Sfx.play("step"))

func role() -> String:
	return "" if not plays else "Du kippst den Tisch!" if me == solo else "Du hast den leuchtenden Arm!"

func look(snap: bool) -> void:
	main.aim(Vector3.ZERO, 64, 0, [Vector3(-3.45, 0, -6.4), Vector3(3.45, 0, -6.4), Vector3(-3.45, 0, 6.5), Vector3(3.45, 0, 6.5), Vector3(0, 2.6, -6.6)], 0.15, main.foot() if main.upright() else 0.02, snap)

func frame(dt: float, t: float) -> void:
	if plays and main.tasten.list.size():
		if me == solo:
			steer((1.0 if main.tasten.down(1) else 0.0) - (1.0 if main.tasten.down(0) else 0.0), 0, false)
		else:
			steer(0, 0, main.tasten.down(0))
	super(dt, t)

func draw(dt: float, t: float) -> void:
	tilt = lerpf(tilt, raw.w[DIR], minf(1, dt * 8))
	table.rotation.z = -tilt * 0.12
	# Kugel: Beim Neustart nicht vom Loch nach oben gleiten
	var gone: bool = raw.w[2] == 1
	var jump := absf(raw.w[0] - s.w[0]) + absf(raw.w[1] - s.w[1]) > 3
	var w: Array = raw.w if jump else s.w
	var at := Vector2(w[0], w[1])
	ball.position = Vector3(at.x, 0.36 + (absf(sin(time * 9)) * 0.3 if gone else 0.0), at.y)
	shine.position = Vector3(at.x, 0.5, at.y)
	if jump or gone:
		past.clear()
	past.push_front(at)
	if past.size() > 20:
		past.pop_back()
	for k in tail.size():
		tail[k].visible = past.size() > (k + 1) * 2
		if tail[k].visible:
			var q := past[(k + 1) * 2]
			tail[k].position = Vector3(q.x, 0.34, q.y)
	for i in 3:
		var a: Dictionary = arms[i]
		# Der eigene Arm schlägt sofort
		a.up = a.up + dt if ib else 0.0
		var on: bool = ib and a.up < PinballSim.HOLD
		var want: float = (PinballSim.UP if on else PinballSim.DOWN) if a.mine and not over else s.w[ARM + i]
		a.a = move_toward(a.a, want, (PinballSim.SPIN if on else PinballSim.FALL) * dt if a.mine and not over else 9.0)
		a.g.rotation.y = -a.d * a.a
		a.f.position.y = a.y + (0.18 if a.a < 0 else 0.0) + (breathe(a.f, dt) if figs.get(a.id) == a.f else 0.0)
		a.halo.material_override.albedo_color.a = 0.35 + sin(time * 4) * 0.15
		if rose([i, "hits"], raw.w[HITS + i]):
			Sfx.play("tap")
			if a.mine:
				Sfx.buzz(20)
	if raw.w[BUMP] != bump:
		bump = raw.w[BUMP]
		if bump % 10 > 0 and t > 0:
			bumps[bump % 10 - 1].k = 1.0
			Sfx.play("count")
	for b: Dictionary in bumps:
		b.k = maxf(0, b.k - dt * 5)
		b.g.scale = Vector3.ONE * (1 + b.k * 0.22)
	for i in stars.size():
		var q: Dictionary = stars[i]
		var on: bool = raw.w[STAR + i] == 1
		if on != q.on:
			q.on = on
			q.m.set_shader_parameter("faerben", Color("ffd84a") if on else Color("6d62b8"))
			q.h.visible = on
			if on:
				puff(q.g.global_position, ["ffd166", "ffffff"], 18, 3.5, 6)
				Sfx.play("item")
		q.g.scale = Vector3.ONE * (1.05 + sin(time * 5 + i) * 0.06 if on else 1.0)
	var lost: int = raw.w[LOST]
	if rose("lost", lost):
		Sfx.play("minus")
		Sfx.buzz(25 if me == solo else 120)
		puff(Vector3(0, 0.4, 6.2), ["c9b8ff", "ffffff"], 14, 3, 6)
	if raw.w[OVER] and not over:
		over = raw.w[OVER]
		puff(table.to_global(Vector3(0, 1, -4 if over == 2 else -6)), Bau.CONF, 44, 6, 6)
		for id: int in figs:
			if (id == solo) == (over == 1):
				figs[id].set_meta("joy", 9.0)
		main.say("Alle Sterne leuchten!" if over == 2 else "Die letzte Kugel ist weg!" if lost >= PinballSim.BALLS else "Zeit um!", 3.0)
		Sfx.play("win")
	figs[solo].rotation.z = -tilt * 0.35
	figs[solo].position.y = 0.5 + breathe(figs[solo], dt)
	var kugeln := "Kugeln %s%s" % ["●".repeat(maxi(0, PinballSim.BALLS - lost)), "○".repeat(mini(PinballSim.BALLS, lost))]
	if plays and me == solo and main.tasten.list.size():
		var lock: bool = raw.p[solo][3] == 1
		if lock and not locked:
			main.say("Zu lange gekippt! Der Tisch sperrt kurz.", 2.0)
		locked = lock
		for i in 2:
			main.tasten.off(i, lock)
			main.tasten.list[i].fill = 1.0 - raw.p[solo][1]
	main.info(kugeln)

func points() -> Dictionary:
	var out := {}
	for id: int in ids:
		if id != solo:
			out[id] = "%d ★" % raw.p[id][4]
	return out

func ending() -> void:
	pass
