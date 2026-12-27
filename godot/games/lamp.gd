extends RtGame
## Licht an!: Einer hält die Lampe, der andere läuft. Gerechnet wird in lamp_sim.gd.

const W := LampSim.W
const D := LampSim.D
const TINT: Array[Color] = [Color("ffd166"), Color("3a86ff")]
var mine := -1
var am_lamp := false
var am_run := false
var teams: Array = []
var stars: Array = []
## Stern -> seit wann er da ist: So lange funkelt er, auch im Dunkeln
var born := {}
const GLINT := 1.0
var night: ShaderMaterial
var lights := [Vector4(0, 0, 1, 0), Vector4(0, 0, 1, 0), Vector4(0, 0, 1, 0), Vector4(0, 0, 1, 0)]
var spot := Vector2(INF, 0)
var finger := -1

func make() -> Rt:
	return LampSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	main.world("keller")
	var o := {lit = 0.15}
	var b := Bau.new().m(Bau.box(W * 2 + 0.8, 0.3, D * 2 + 0.8), "8f83a6", 0, -0.16, 0, o)
	var r := Rng.new(5)
	var x := -W + 0.5
	while x < W:
		var z := -D + 0.5
		while z < D:
			b.m(Bau.rbox(0.98, 0.06, 0.98, 0.03), ["a497bd", "998cb2", "aea2c6"][int(r.next() * 3)], x, 0, z, o)
			z += 1.05
		x += 1.05
	for q: int in [-1, 1]:
		b.m(Bau.rbox(0.4, 0.9, D * 2 + 1.2, 0.08), "6d5f86", q * (W + 0.2), 0.35).m(Bau.rbox(W * 2 + 0.8, 0.9, 0.4, 0.08), "6d5f86", 0, 0.35, q * (D + 0.2))
	for i in sim.boxes.size():
		var q: Array = sim.boxes[i]
		if i % 4 == 3:
			b.m(Bau.cyl(0.42, 0.42, 0.8, 18), "b0743f", q[0], 0.4, q[1], o)
			for y: float in [0.18, 0.62]:
				b.m(Bau.cyl(0.45, 0.45, 0.08, 18), "6d6880", q[0], y, q[1])
		else:
			b.m(Bau.box(0.96, 0.86, 0.96), "d0914f", q[0], 0.43, q[1], o).m(Bau.rbox(1, 0.12, 1, 0.03), "a86c34", q[0], 0.84, q[1]).m(Bau.rbox(1, 0.12, 1, 0.03), "a86c34", q[0], 0.08, q[1])
	b.node(self)
	night = Kit.shader("dunkel")
	night.render_priority = 5
	var p := PlaneMesh.new()
	p.size = Vector2(90, 90)
	Kit.add(self, p, night, Vector3(0, 0.0, 0)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for i in LampSim.STARS:
		var h := halo(Bau.SUN, 1.5, 0.5)
		var shine := Kit.glow(Color(Bau.SUN, 0.0), false, true)
		shine.render_priority = 9
		var gl := Bau.one(Bau.star(0.5, 0.36, 0.02), "ffffff").node(self, 0, 0, 0, false, shine)
		var hl := halo(Bau.SUN, 1.5, 0.0)
		hl.material_override.render_priority = 8
		hl.material_override.no_depth_test = true
		stars.append({gl = gl, hl = hl, g = Bau.one(Bau.star(0.34, 0.5, 0.12), "ffc928", {lit = 0.5}).node(self), h = h, id = -1, k = 0.0})
	for k in sim.ts.size():
		var q: Dictionary = sim.ts[k]
		if me in Net.teams[k]:
			mine = k
	am_lamp = plays and sim.ts[mine].lamp == me and sim.ts[mine].run != me
	am_run = plays and sim.ts[mine].run == me
	for k in sim.ts.size():
		var run: int = sim.ts[k].run
		var lamp: int = sim.ts[k].lamp
		var f := fig(run, 0.85)
		var t := tag(run, 0.008)
		t.render_priority = 12
		t.outline_render_priority = 11
		var m := Kit.glow(Color(TINT[k], 0.95 if k == mine else 0.6), false, true)
		m.render_priority = 6
		var ring := Kit.ring(LampSim.LIGHT, 0.12 if k == mine else 0.07, m)
		add_child(ring)
		var who := name_tag("Du leuchtest" if lamp == me else "%s leuchtet" % Net.animal(lamp)[1], 0.0062)
		who.modulate = Kit.SUN if lamp == me else Color.WHITE
		who.render_priority = 12
		who.outline_render_priority = 11
		who.visible = lamp != run and (mine < 0 or k == mine)
		teams.append({run = run, lamp = lamp, f = f, tag = t, ring = ring, who = who})
	if am_run:
		main.pad.setup()

func begin() -> void:
	if am_lamp:
		main.say("Du hältst die Lampe!", 2.5)
	elif am_run:
		main.say("Lauf ins Licht und sammle Sterne!", 2.5)

func look(snap: bool) -> void:
	var tall: bool = main.upright()
	main.aim(Vector3.ZERO, 70, 0.0 if tall else PI / 2, [Vector3(-W - 0.4, 0, -D - 0.4), Vector3(W + 0.4, 0, -D - 0.4), Vector3(-W - 0.4, 0, D + 0.4), Vector3(W + 0.4, 0, D + 0.4)], 0.08, 0.04, snap)

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if not am_lamp:
		return
	if down:
		finger = i
		_aim(at)
	elif i == finger:
		finger = -1

func drag(i: int, at: Vector2, _t: float) -> void:
	if i == finger:
		_aim(at)

func _aim(at: Vector2) -> void:
	# Das Licht liegt etwas über dem Finger, sonst verdeckt er es. Am unteren Rand rückt es heran
	var up := 130 * clampf((main.size().y - at.y) / 400, 0, 1)
	var p: Vector3 = main.under(at - Vector2(0, up), 0)
	spot = Vector2(clampf(p.x, -W, W), clampf(p.z, -D, D))
	steer(clampf(spot.x / W, -1, 1) * 0.7, clampf(spot.y / D, -1, 1) * 0.7, true)

func frame(dt: float, t: float) -> void:
	super(dt, t)
	if main.pad.auto and not main.upright():
		steer(main.pad.stick.y, main.pad.stick.x, false)

func draw(dt: float, t: float) -> void:
	var tall: bool = main.upright()
	for i in teams.size():
		var k: Dictionary = teams[i]
		var l := Vector2(s.w[i * 3], s.w[i * 3 + 1])
		if k.lamp == me and am_lamp and spot.x != INF and t > 0:
			# Der eigene Lichtkreis folgt dem Finger ohne Umweg
			l = Vector2(k.ring.position.x, k.ring.position.z).move_toward(spot, LampSim.LIGHT_SPEED * dt)
		k.ring.position = Vector3(l.x, 0.04, l.y)
		k.ring.scale = Vector3.ONE * (1 + sin(time * 3 + i) * 0.012)
		lights[i] = Vector4(l.x, l.y, LampSim.LIGHT, 0.98)
		var r := LampSim.LIGHT + 0.35
		k.who.position = Vector3(l.x, 0.1, l.y - r if l.y + r > D else l.y + r) if tall else Vector3(l.x - r if l.x + r > W else l.x + r, 0.1, l.y)
		var e: Array = s.p[k.run]
		var st: int = raw.p[k.run][3]
		var at := Vector3(e[0], 0.02, e[1])
		var y := breathe(k.f, dt)
		if t > -8:
			y += trot(k.f, minf(0.4, Vector2(at.x - k.f.position.x, at.z - k.f.position.z).length()), 4.0, 0.11)
		k.f.position = at + Vector3(0, y, 0)
		k.f.rotation.y = e[2]
		k.f.rotation.z = sin(k.f.get_meta("trot", 0.0)) * 0.08 if st == 1 else 0.0
		k.tag.position = at + (Vector3(0, 2.0, 0) if tall else Vector3(0, 2.0, 0))
		# Kommen sich die beiden Schilder in die Quere, tritt „… leuchtet“ zurück
		var gap: Vector2 = (main.cam.unproject_position(k.who.position) - main.cam.unproject_position(k.tag.position)).abs() / minf(main.size().x, main.size().y)
		var clear := 0.0 if gap.x < 0.3 and gap.y < 0.08 else 1.0
		k.who.modulate.a = lerpf(k.who.modulate.a, clear, minf(1, dt * 10))
		k.who.outline_modulate.a = k.who.modulate.a
		lights[2 + i] = Vector4(e[0], e[1] - 0.2, 0.95, 0.8 if k.run == me else 0.45)
		if rose([i, "stars"], raw.w[i * 3 + 2]):
			puff(at + Vector3(0, 0.8, 0), ["ffd166", "ffffff"], 16, 3.2, 7)
			Sfx.play("item" if i == mine else "step")
			if am_run and i == mine:
				Sfx.buzz(25)
	night.set_shader_parameter("lampen", PackedVector4Array(lights))
	for i in stars.size():
		var q: Dictionary = stars[i]
		var o := 6 + i * 3
		if o >= raw.w.size():
			q.g.visible = false
			q.h.visible = false
			q.gl.visible = false
			q.hl.visible = false
			continue
		var x: float = raw.w[o + 1]
		var z: float = raw.w[o + 2]
		if raw.w[o] != q.id:
			q.id = raw.w[o]
			q.k = 0.0
		# Nur im Licht zu sehen, egal wem die Lampe gehört
		var seen := false
		for j in teams.size():
			seen = seen or Vector2(lights[j].x - x, lights[j].y - z).length() < LampSim.LIGHT
		q.k = lerpf(q.k, 1.0 if seen else 0.0, minf(1, dt * 14))
		q.g.visible = q.k > 0.04
		q.h.visible = q.k > 0.04
		q.g.position = Vector3(x, 0.5 + sin(time * 3 + i) * 0.08, z)
		q.g.rotation = Vector3(-1.1, 0.0 if tall else PI / 2, sin(time * 2 + i) * 0.2)
		q.g.scale = Vector3.ONE * maxf(0.01, q.k)
		q.h.position = Vector3(x, 0.6, z)
		q.h.material_override.albedo_color.a = 0.5 * q.k
		# Neu: funkelt einmal für alle sichtbar auf. Danach heißt es suchen oder gemerkt haben
		if t > 0.5 and not born.has(q.id):
			born[q.id] = time
		var u: float = (time - born.get(q.id, INF)) / GLINT
		# Vor dem Start einmal winzig, sonst lädt das Handy das Funkeln erst mitten im Spiel
		var early := t < 0
		q.gl.visible = early or (u >= 0 and u < 1)
		q.hl.visible = q.gl.visible
		if early:
			for g: Node3D in [q.gl, q.hl]:
				g.position = Vector3(x, 0.6, z)
				g.scale = Vector3.ONE * 0.002
				g.material_override.albedo_color.a = 0.02
		elif q.gl.visible:
			q.hl.scale = Vector3.ONE
			q.gl.position = Vector3(x, 0.6, z)
			q.gl.rotation = Vector3(-PI / 2 + 0.35, 0.0 if tall else PI / 2, u * 1.6)
			q.gl.scale = Vector3.ONE * (0.4 + 0.6 * sin(u * PI) + 0.12 * sin(u * 40))
			q.gl.material_override.albedo_color.a = sin(u * PI)
			q.hl.position = q.gl.position
			q.hl.material_override.albedo_color.a = 0.45 * sin(u * PI)

func points() -> Dictionary:
	var out := {}
	for k in teams.size():
		for id: int in Net.teams[k]:
			out[id] = "%d ★" % raw.w[k * 3 + 2]
	return out

func ending() -> void:
	for k in teams.size():
		if raw.w[k * 3 + 2] == maxi(raw.w[2], raw.w[5] if teams.size() > 1 else 0):
			teams[k].f.set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
