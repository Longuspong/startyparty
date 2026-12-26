extends Game
## Luft-Hockey: Tisch, Puck und Schläger. Gerechnet wird in hockey_sim.gd.

var sim: HockeySim
var finger := -1
var puck: Node3D
var trail: Kit.Ribbon
var bats := {}
var neon: Array[ShaderMaterial] = []
var hits: Array[Vector4] = [Vector4(0, 0, 9, 0), Vector4(0, 0, 9, 0), Vector4(0, 0, 9, 0), Vector4(0, 0, 9, 0)]
var hit_at := 0
var flash := 0.0
var board: Array[Label3D] = []
var table: ShaderMaterial
var team := 0
var golden := false
var sent := 0.0
var hidden := 0.0
var rang := 0.0

func build() -> void:
	const W := HockeySim.W
	const L := HockeySim.L
	main.mood("halle")
	sim = HockeySim.new(ids, me, host, Net.game_seed)
	team = sim.mallet(me).team if sim.mallet(me) else 0
	var c0 := tint(ids[0])
	var c1 := tint(ids[1]) if ids.size() > 1 else Color("3a86ff")
	Kulisse.night(self, W + 0.9, L + 0.7, -2.4, [Vector2(-2.7, -7.6), Vector2(2.9, 6.6), Vector2(6, -3), Vector2(-6.4, 2.6)])
	# Tisch
	Kit.add(self, Kit.rbox(Vector3(W * 2 + 1.0, 0.7, L * 2 + 1.0), 0.3), Kit.mat(Color("5b3df0"), 0.35), Vector3(0, -0.42, 0))
	var leg := Kit.cyl(0.24, 0.16, 1.7, 16)
	var dark := Kit.mat(Color("2a2140"), 0.4)
	for x: float in [-1, 1]:
		for z: float in [-1, 1]:
			gather(Kit.add(self, leg, dark, Vector3(x * 1.8, -1.6, z * 3.0)))
	var top := PlaneMesh.new()
	top.size = Vector2(W * 2 + 0.2, L * 2)
	table = Kit.shader("table")
	table.set_shader_parameter("near", c0)
	table.set_shader_parameter("away", c1)
	Kit.add(self, top, table, Vector3(0, 0, 0))
	var wood := Kit.mat(Color("fffbf0"), 0.3)
	const T := 0.3
	const H := 0.26
	const C := HockeySim.CUT
	# Schräge Ecken: ein Keil bis in den Rahmen hinein
	var wedge := PrismMesh.new()
	wedge.size = Vector3(C * sqrt(2.0) + 0.3, C / sqrt(2.0) + 0.15, H)
	for s: float in [-1, 1]:
		var c := c0 if s > 0 else c1
		Kit.add(self, Kit.rbox(Vector3(T, H, L * 2 + T * 2), 0.09), wood, Vector3(s * (W + T / 2), H / 2 - 0.02, 0))
		var part := W - HockeySim.GOAL / 2
		for x: float in [-1, 1]:
			Kit.add(self, Kit.rbox(Vector3(part, H, T), 0.09), wood, Vector3(x * (W - part / 2), H / 2 - 0.02, s * (L + T / 2)))
			_neon(Vector3(part - C - 0.04, 0.05, 0.05), Vector3(x * (W - C - (part - C) / 2), H - 0.01, s * (L + 0.05)), c)
			var to := Vector3(x, 0, s).normalized()
			var mid := Vector3(x * (W - C / 2), 0, s * (L - C / 2))
			var slant := Kit.add(self, wedge, wood)
			slant.transform = Transform3D(Basis(to.cross(Vector3.UP), to, Vector3.UP), mid + to * wedge.size.y / 2 + Vector3(0, H / 2 - 0.025, 0))
			_neon(Vector3(C * sqrt(2.0), 0.05, 0.05), mid + to * 0.05 + Vector3(0, H - 0.01, 0), c, x * s * PI / 4)
		# Seiten: vorn und hinten in der Farbe des Teams
		for z: float in [-1, 1]:
			_neon(Vector3(0.05, 0.05, L - C - 0.02), Vector3(s * (W + 0.05), H - 0.01, z * (L - C) / 2), c0 if z > 0 else c1)
		# Tor
		Kit.add(self, Kit.rbox(Vector3(HockeySim.GOAL, 0.3, 0.6), 0.05), Kit.mat(Color("1d1b26"), 0.9), Vector3(0, -0.17, s * (L + 0.3)))
		var arch := Kit.ring(HockeySim.GOAL / 2 + 0.02, 0.07, Kit.mat(c, 0.35))
		arch.scale = Vector3(1, 0.8, 0.26)
		arch.rotation.x = PI / 2
		arch.position = Vector3(0, 0.02, s * (L + 0.2))
		arch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		add_child(arch)
		# Stand groß auf dem Tisch, jeder liest den eigenen richtig herum
		var l := Label3D.new()
		l.font = Ui.head
		l.font_size = 220
		l.outline_size = 0
		l.pixel_size = 0.0062
		l.modulate = Color(c.darkened(0.25), 0.34)
		l.position = Vector3(0, 0.012, s * 1.62)
		l.rotation = Vector3(-PI / 2, 0 if team == 0 else PI, 0)
		add_child(l)
		board.append(l)
	board.reverse()
	puck = Node3D.new()
	add_child(puck)
	Kit.add(puck, Kit.cyl(HockeySim.PUCK, HockeySim.PUCK, 0.1, 40), Kit.mat(Color("ef233c"), 0.22), Vector3(0, 0.06, 0))
	Kit.add(puck, Kit.cyl(HockeySim.PUCK * 0.62, HockeySim.PUCK * 0.62, 0.02, 32), Kit.mat(Color("ffd166"), 0.3), Vector3(0, 0.112, 0))
	trail = Kit.Ribbon.new(Color(1, 0.35, 0.4, 0.55), 0.17, 16)
	add_child(trail)
	for m in sim.mallets:
		bats[m.id] = _bat(m)
		var f := fig(m.id, 0.95)
		var s := 1.0 if m.team == 0 else -1.0
		var n := sim.mallets.filter(func(q: HockeySim.Mallet) -> bool: return q.team == m.team)
		f.position = Vector3((n.find(m) - (n.size() - 1) / 2.0) * 1.6, -0.55, s * (L + 1.25))
		f.rotation.y = PI if s > 0 else 0.0

func _neon(size: Vector3, at: Vector3, c: Color, turn := 0.0) -> void:
	var m := Kit.shader("neon")
	m.set_shader_parameter("tint", c)
	neon.append(m)
	var i := Kit.add(self, Kit.rbox(size, 0.024), m, at, Vector3(0, turn, 0))
	i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func _bat(m: HockeySim.Mallet) -> Node3D:
	var g := Node3D.new()
	add_child(g)
	var c := tint(m.id)
	const R := HockeySim.MALLET
	Kit.add(g, Kit.cyl(R * 0.92, R, 0.12, 40), Kit.mat(c, 0.25), Vector3(0, 0.07, 0))
	Kit.add(g, Kit.cyl(R * 0.7, R * 0.92, 0.05, 40), Kit.mat(c.lightened(0.18), 0.25), Vector3(0, 0.155, 0))
	Kit.add(g, Kit.cyl(0.11, 0.16, 0.2, 24), Kit.mat(c, 0.25), Vector3(0, 0.26, 0))
	Kit.add(g, Kit.ball(0.15, 24), Kit.mat(c.lightened(0.1), 0.2), Vector3(0, 0.4, 0), Vector3.ZERO, Vector3(1, 0.75, 1))
	if m.id == me:
		g.add_child(Kit.ring(R + 0.05, 0.022, Kit.glow(Color(1, 1, 1, 0.95))))
	return g

func look(snap: bool) -> void:
	const X := HockeySim.W + 0.36
	const Z := HockeySim.L + 0.5
	main.aim(Vector3.ZERO, 66.0, 0.0 if team == 0 else PI, [Vector3(-X, 0.3, Z), Vector3(X, 0.3, Z), Vector3(-X, 0.3, -Z), Vector3(X, 0.3, -Z)], 0.13, 0.05, snap)

## Etwas über dem Finger, sonst sieht man den Schläger nicht
func _to(at: Vector2) -> Vector2:
	var q: Vector3 = main.under(at, 0.1)
	return Vector2(q.x, q.z - (0.3 if team == 0 else -0.3))

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if down and finger < 0:
		finger = i
		drag(i, at, _t)
	elif not down and i == finger:
		finger = -1

func drag(i: int, at: Vector2, _t: float) -> void:
	if i == finger and sim.mallet(me):
		sim.mallet(me).to = _to(at)

func stated(_id: int, t: float, d: Array) -> void:
	sim.take(t - Net.start_at, d)

func heard(id: int, what: String, d: Array) -> void:
	if what == "goal" and sim.goals[d[0]] < d[1]:
		sim.score(d[0], d[1], d[2])
		_cheer(d[0])
	elif what == "again":
		sim.again(d[0], d[1])
		main.say("Neuer Anstoß!", 1.0)
	elif what == "left":
		for m in sim.mallets.filter(func(q: HockeySim.Mallet) -> bool: return q.id == id):
			sim.mallets.erase(m)
			bats[id].visible = false

func points() -> Dictionary:
	var out := {}
	for m in sim.mallets:
		out[m.id] = str(sim.goals[m.team])
	return out

## In der Verlängerung gibt es keine Uhr mehr
func seconds_left(t: float) -> float:
	return INF if sim.golden() else maxf(0, HockeySim.TIME - maxf(0, t))

func frame(dt: float, t: float) -> void:
	time += dt
	if t > 0 and closing < 0:
		sim.run_to(t)
	for e: Array in sim.news:
		_show(e)
	sim.news.clear()
	# Stand 60-mal je Sekunde an die anderen
	sent -= dt
	if t > 0 and sent <= 0:
		sent = maxf(sent + 1 / 60.0, 0.0)
		Net.send(sim.pack())
	# Zwischen den Rechenschritten weiterdenken, eine Korrektur gleitet hinein
	sim.slip *= exp(-dt * 16)
	var rest := clampf(t - sim.time(), 0.0, 0.05) if t > 0 else 0.0
	var p := sim.p + sim.slip + (sim.v * rest if t >= sim.live else Vector2.ZERO)
	hidden = maxf(0, hidden - dt)
	var y := 0.0
	if absf(p.y) > HockeySim.L:
		y = -(absf(p.y) - HockeySim.L) * 1.2
	puck.position = Vector3(p.x, y, p.y)
	puck.visible = hidden <= 0
	puck.rotation.y += dt * sim.v.length() * 0.9
	var wait := clampf((sim.live - t) / HockeySim.PAUSE, 0.0, 1.0) if t > 0 else 0.0
	puck.scale = Vector3.ONE * (1.0 - wait * wait * 0.7)
	table.set_shader_parameter("puck", p if hidden <= 0 else Vector2(0, 50))
	if hidden > 0:
		trail.pts.clear()
	trail.push(Vector3(p.x, 0.03, p.y))
	for m in sim.mallets:
		var g: Node3D = bats[m.id]
		var q := m.p
		if m.mine:
			# Der eigene Schläger klebt am Finger, ohne Umweg
			q += (sim.clampm(m, m.to) - m.p).limit_length(HockeySim.FAST * rest)
		else:
			m.to = sim.clampm(m, m.to + m.v * dt * 0.6)
			m.p = m.p.lerp(m.to, 1.0 - exp(-dt * 45))
			q = m.p
		g.position = Vector3(q.x, 0, q.y)
	flash = maxf(0, flash - dt * 1.1)
	for i in 4:
		hits[i].z += dt
	for n in neon:
		n.set_shader_parameter("hits", hits)
		n.set_shader_parameter("all", flash * (0.5 + 0.5 * sin(time * 30)))
	for id: int in figs:
		var f: Node3D = figs[id]
		f.position.y = -0.55 + breathe(f, dt)
	for i in 2:
		board[i].text = str(sim.goals[i])
		board[i].scale = board[i].scale.lerp(Vector3.ONE, 1.0 - exp(-dt * 6))
	if sim.golden() and Net.phase == "play":
		# Kam ein Tor aus der letzten Sekunde erst jetzt an, geht es doch noch weiter
		closing = -1.0
		if not golden:
			golden = true
			Sfx.play("go", 0.8)
			Sfx.buzz(60, 0.7)
		main.info("Gleichstand: Das nächste Tor gewinnt!")
	elif golden:
		main.info("")
	if t > 0 and sim.over():
		if closing < 0:
			var best: int = maxi(sim.goals[0], sim.goals[1])
			for m in sim.mallets:
				if sim.goals[m.team] == best:
					figs[m.id].set_meta("joy", 9.0)
			Sfx.fanfare(0.8)
			main.say("Aus!", 1.4)
		var sc := {}
		for m in sim.mallets:
			sc[m.id] = float(sim.goals[m.team])
		close(dt, sc)

func _show(e: Array) -> void:
	match e[0]:
		"wall":
			hits[hit_at] = Vector4(e[1].x, e[1].y, 0, clampf(e[2] * 0.45, 0.6, 3.6))
			hit_at = (hit_at + 1) % 4
			Sfx.play("rail", clampf(e[2] / 9.0, 0.08, 0.8), randf_range(0.94, 1.06))
			if e[2] > 5:
				burst(Vector3(e[1].x, 0.15, e[1].y), [Color("fff3c4"), Color.WHITE], 5, 2.4, 0.05, 7.0, 70.0, 0.35, Vector3(-e[1].x, 1, -e[1].y).normalized())
		"hit":
			Sfx.play("puck", clampf(e[2] / 12.0, 0.15, 1.0), randf_range(0.95, 1.08))
			Sfx.buzz(int(clampf(e[2] * 3.5, 8, 40)), clampf(e[2] / 14.0, 0.15, 1.0))
			if e[2] > 5:
				if time - rang > 0.15:
					pulse(Vector3(e[1].x, 0.05, e[1].y), Color(1, 1, 1, 0.8), 0.25 + e[2] * 0.03, 0.22, 0.05)
				rang = time
				main.shake = maxf(main.shake, e[2] * 0.006)
		"again":
			Net.tell("again", [e[1], e[2]])
			main.say("Neuer Anstoß!", 1.0)
		"goal":
			if Net.online:
				Net.tell("goal", [e[1], sim.goals[e[1]], e[2]])
			_cheer(e[1])

func _cheer(t: int) -> void:
	hidden = 0.7
	flash = 1.0
	Sfx.play("goal", 0.9)
	Sfx.buzz(160 if t != team else 90, 0.9)
	main.shake = 0.32
	board[t].scale = Vector3.ONE * 1.9
	var s := -1.0 if t == 0 else 1.0
	var cs := [Color("ffd166"), Color("ef476f"), Color("12a594"), Color("3a86ff"), Color.WHITE]
	burst(Vector3(0, 0.2, s * HockeySim.L), cs, 60, 7.0, 0.1, 7.0, 40.0, 2.0, Vector3(0, 1, -s * 0.6).normalized())
	for m in sim.mallets:
		if m.team == t:
			figs[m.id].set_meta("joy", 1.4)
	main.say("Tor für dich!" if t == team else "Gegentor!", 1.0)
