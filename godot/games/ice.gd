extends Game
## Eisscholle: Der Rand bricht in echten Stücken ab. Gerechnet wird in ice_sim.gd.

const SEA := -0.5
var sim: IceSim
var stick := -1
var tap := -1
var rings: Array = []
## Solange ein Ring noch hält, ist er ein einziges Teil. Die Stücke erscheinen erst, wenn er knackt
var whole: Array[MeshInstance3D] = []
var gone := 0
var mats: Array[ShaderMaterial] = []
var marks := {}
var tags := {}
var sent := 0.0
var wet := {}
var chunks: Array = []
var rad := IceSim.START
var water: ShaderMaterial

func build() -> void:
	main.mood("eis")
	sim = IceSim.new(ids, me, host, Net.game_seed)
	var sea := PlaneMesh.new()
	sea.size = Vector2(80, 80)
	water = Kit.shader("sea")
	var w := Kit.add(self, sea, water, Vector3(0, SEA, 0))
	w.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var rng := RandomNumberGenerator.new()
	rng.seed = 12
	# Scholle: ein Kern und Ringe aus Bruchstücken
	var core := Kit.shader("ice")
	Kit.add(self, _chunk(0, IceSim.LEAST, 0, TAU, rng), core)
	mats.append(core)
	var r := IceSim.START
	while r > IceSim.LEAST + 0.01:
		var inner := maxf(IceSim.LEAST, r - IceSim.LESS)
		var m := Kit.shader("ice")
		mats.append(m)
		var parts := []
		var n := int(TAU * r / 2.0)
		var a := rng.randf() * TAU
		var cuts := []
		var one := SurfaceTool.new()
		for i in n:
			cuts.append(a + (i + rng.randf_range(-0.28, 0.28)) / n * TAU)
		for i in n:
			var to: float = cuts[(i + 1) % n] + (TAU if i == n - 1 else 0.0)
			var g := Kit.add(self, _chunk(inner, r, cuts[i], to, rng), m)
			g.set_meta("dir", (cuts[i] + to) / 2)
			g.visible = false
			parts.append(g)
			one.append_from(g.mesh, 0, Transform3D.IDENTITY)
		rings.append(parts)
		whole.append(Kit.add(self, one.commit(), m))
		r = inner
	# Eisberge und Schollen drumherum
	var white := Kit.shader("ice")
	for q: Array in [[-8.5, -7.0, 2.2], [7.5, -9.5, 3.0], [9.5, 1.0, 1.6], [-10.0, 3.5, 2.0], [-6.5, 8.5, 0.9], [7.0, 8.0, 1.1], [0.5, -13.5, 3.4]]:
		var b := Kit.Blob.new()
		for k in 4:
			var h: float = q[2] * rng.randf_range(0.5, 1.3)
			b.put(Kit.cyl(0.25 * q[2] * rng.randf(), q[2] * rng.randf_range(0.5, 0.8), h, 7), Kit.at(Vector3(rng.randf_range(-0.7, 0.7), h * 0.35, rng.randf_range(-0.7, 0.7)) * q[2] * 0.5, Vector3.ONE, Vector3(rng.randf_range(-0.2, 0.2), rng.randf() * 6, 0)), Color.WHITE)
		Kit.add(self, b.done(), white, Vector3(q[0], SEA, q[1]))
	# Leiser Schneefall
	var s := CPUParticles3D.new()
	var f := QuadMesh.new()
	f.size = Vector2(0.07, 0.07)
	var sm := Kit.glow(Color(1, 1, 1, 0.85))
	sm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	f.material = sm
	s.mesh = f
	s.amount = 90
	s.lifetime = 7
	s.preprocess = 7
	s.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	s.emission_box_extents = Vector3(7, 0.5, 9)
	s.position = Vector3(0, 7, 0)
	s.direction = Vector3(0.3, -1, 0.1)
	s.spread = 12
	s.gravity = Vector3.ZERO
	s.initial_velocity_min = 0.8
	s.initial_velocity_max = 1.5
	add_child(s)
	for b in sim.bodies:
		var g := fig(b.id, 1.02)
		var m := Kit.glow(Color(tint(b.id), 0.95 if b.id == me else 0.6))
		var c := Kit.ring(IceSim.R + 0.05, 0.05 if b.id == me else 0.03, m)
		add_child(c)
		marks[b.id] = c
		tags[b.id] = name_tag("Du" if b.id == me else Net.animal(b.id)[1], 0.0062)
		tags[b.id].modulate = Color("ffd166") if b.id == me else Color.WHITE
		g.position = Vector3(b.p.x, 0, b.p.y)
	main.pad.button = "Stoß"

## Bruchstück zwischen zwei Halbmessern und zwei Winkeln, der Kern ist eine ganze Scheibe
func _chunk(r0: float, r1: float, a0: float, a1: float, rng: RandomNumberGenerator) -> ArrayMesh:
	var line: Array[Vector2] = []
	var n := maxi(4, int((a1 - a0) * r1 / 0.35))
	var full := r0 <= 0
	for i in n + (0 if full else 1):
		var a := a0 + (a1 - a0) * i / n
		line.append(Vector2(sin(a), cos(a)) * (r1 + 0.05 * sin(a * 5) + 0.03 * sin(a * 13 + r1)))
	if not full:
		var k := maxi(2, int((a1 - a0) * r0 / 0.35))
		for i in k + 1:
			var a := a1 - (a1 - a0) * i / k
			line.append(Vector2(sin(a), cos(a)) * (r0 + 0.05 * sin(a * 5) + 0.03 * sin(a * 13 + r0)))
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var flat := PackedVector2Array(line)
	var tri := Geometry2D.triangulate_polygon(flat)
	var mid := Vector2.ZERO
	for q in line:
		mid += q / line.size()
	for i in range(0, tri.size(), 3):
		var t := [flat[tri[i]], flat[tri[i + 1]], flat[tri[i + 2]]]
		if (t[1] - t[0]).cross(t[2] - t[0]) < 0:
			t.reverse()
		for q: Vector2 in t:
			st.set_normal(Vector3.UP)
			st.add_vertex(Vector3(q.x, 0, q.y))
	var deep := 0.55 + rng.randf() * 0.25
	for i in line.size():
		var p := line[i]
		var q := line[(i + 1) % line.size()]
		var nrm := Vector3(p.y - q.y, 0, q.x - p.x).normalized()
		if nrm.dot(Vector3(p.x - mid.x, 0, p.y - mid.y)) < 0:
			nrm = -nrm
		var low := func(v: Vector2) -> Vector3: return Vector3(lerpf(mid.x, v.x, 0.86), -deep, lerpf(mid.y, v.y, 0.86))
		var up := func(v: Vector2) -> Vector3: return Vector3(v.x, 0, v.y)
		var quad: Array[Vector3] = [up.call(p), up.call(q), low.call(q), up.call(p), low.call(q), low.call(p)]
		if (quad[1] - quad[0]).cross(quad[2] - quad[0]).dot(nrm) > 0:
			quad.reverse()
		for v in quad:
			st.set_normal((nrm * 0.95 + Vector3.UP * 0.1).normalized())
			st.add_vertex(v)
	return st.commit()

func look(snap: bool) -> void:
	# Schrumpft die Scholle, kommt die Kamera näher
	var r := maxf(3.4, rad + 0.5)
	main.aim(Vector3(0, 0, 0), 57.0, 0.0, [Vector3(-r, 0, 0), Vector3(r, 0, 0), Vector3(0, 1.0, -r), Vector3(0, 0, r)], 0.16, 0.24, snap)

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if down:
		if main.pad.hits(at):
			tap = i
			_shove()
		elif stick < 0:
			stick = i
			main.pad.on = true
			main.pad.from = at
			main.pad.stick = Vector2.ZERO
	elif i == stick:
		stick = -1
		main.pad.on = false
		main.pad.stick = Vector2.ZERO

func drag(i: int, at: Vector2, _t: float) -> void:
	if i != stick:
		return
	var d: Vector2 = at - main.pad.from
	main.pad.stick = (d / Pad.R).limit_length(1.0)
	# Der Knüppel läuft mit, wenn der Finger weiter wandert
	if d.length() > Pad.R * 1.25:
		main.pad.from = at - d.normalized() * Pad.R * 1.25

func _shove() -> void:
	var b := sim.body(me)
	if not b or b.fell >= 0:
		return
	main.pad.down = 1.0
	if b.cool <= 0:
		b.want = true

func stated(_id: int, t: float, d: Array) -> void:
	sim.take(t - Net.start_at, d)

func heard(id: int, what: String, d: Array) -> void:
	if what == "left":
		if sim.body(id):
			sim.fall(sim.body(id), sim.time())
	else:
		sim.hear(what, d)

func points() -> Dictionary:
	var out := {}
	for b in sim.bodies:
		out[b.id] = "" if b.fell < 0 else "%d s" % int(b.fell)
	return out

func gone_out(id: int) -> bool:
	return sim.body(id) != null and sim.body(id).fell >= 0

func seconds_left(t: float) -> float:
	return maxf(0, IceSim.TIME - maxf(0, t))

func frame(dt: float, t: float) -> void:
	time += dt
	var mine := sim.body(me)
	if mine:
		var k: Vector2 = main.pad.stick
		var keys := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
		mine.push = keys if keys.length() > 0.1 else k
		if Input.is_action_just_pressed("ui_accept"):
			_shove()
		main.pad.load_ = 1.0 - mine.cool / IceSim.COOL
		main.pad.visible = mine.fell < 0 and Net.phase == "play" and closing < 0
	if t > 0 and closing < 0:
		sim.run_to(t)
		for m: Array in sim.mail:
			Net.tell(m[0], m[1])
		sim.mail.clear()
	for e: Array in sim.news:
		_show(e)
	sim.news.clear()
	sent -= dt
	if t > 0 and sent <= 0:
		sent = maxf(sent + 1 / 60.0, 0.0)
		Net.send(sim.pack())
	# Der Rand
	var at := maxf(t, 0.0)
	rad = IceSim.radius(at)
	water.set_shader_parameter("edge", rad)
	var step := mini(int(at / IceSim.EVERY), rings.size())
	var warn := IceSim.warn(at)
	for i in mats.size():
		mats[i].set_shader_parameter("warn", warn if i == step + 1 else 0.0)
	if step < rings.size() and warn > 0:
		_crack(step)
		for g: Node3D in rings[step]:
			g.position.y = 0.025 * sin(time * 38 + float(g.get_meta("dir")) * 7) * warn
	while gone < step:
		_break(gone)
		gone += 1
	for c: Dictionary in chunks:
		c.t += dt
		var g: Node3D = c.g
		c.v = c.v.lerp(c.d * 0.25, 1.0 - exp(-dt * 1.4))
		g.position += c.v * dt
		g.position.y = lerpf(g.position.y, SEA + 0.36 + 0.05 * sin(time * 1.7 + c.o) - smoothstep(3.0, 6.0, c.t) * 1.4, 1.0 - exp(-dt * 3.5))
		c.w = c.w.lerp(Vector3(sin(time * 1.3 + c.o), 0, cos(time * 1.1 + c.o)) * 0.07, 1.0 - exp(-dt * 1.6))
		g.transform.basis = Basis.from_euler(c.w)
	chunks = chunks.filter(func(c: Dictionary) -> bool:
		if c.t > 6.5:
			c.g.queue_free()
		return c.t <= 6.5)
	for b in sim.bodies:
		_place(b, dt, t)
	if t > 0 and sim.over():
		if closing < 0:
			for b in sim.alive():
				figs[b.id].set_meta("joy", 9.0)
			Sfx.fanfare(0.8)
			main.say("Aus!", 1.4)
			main.pad.visible = false
		close(dt, sim.scores())

func _place(b: IceSim.Body, dt: float, t: float) -> void:
	var g: Node3D = figs[b.id]
	b.slip *= exp(-dt * 12)
	var rest := clampf(t - sim.time(), 0.0, 0.05) if t > 0 else 0.0
	var p := b.p + b.slip + b.v * rest
	var hop := breathe(g, dt)
	marks[b.id].visible = b.fell < 0
	if b.fell < 0:
		g.position = Vector3(p.x, hop, p.y)
		# In die Bewegung lehnen, nach einem Treffer trudeln
		var lean := b.v * 0.055
		if b.hit > 0:
			g.rotation.y += dt * 13
		else:
			g.rotation.y = lerp_angle(g.rotation.y, b.face, 1.0 - exp(-dt * 14))
		g.rotation.x = 0
		g.rotation.z = 0
		g.transform.basis = Basis(Vector3(lean.y, 0, -lean.x).normalized() if lean.length() > 0.01 else Vector3.UP, minf(lean.length(), 0.42) if lean.length() > 0.01 else 0.0) * g.transform.basis
		if b.v.length() > 2.6 and randf() < dt * 14:
			burst(Vector3(p.x, 0.05, p.y), [Color.WHITE], 3, 1.3, 0.06, 5.0, 60.0, 0.4)
	else:
		# Ab ins Wasser, dort schaukelt er weiter und schaut zu
		var fallen: float = wet.get(b.id, 0.0) + dt
		wet[b.id] = fallen
		var out := p.normalized() if p.length() > 0.1 else Vector2.RIGHT
		var home := out * maxf(p.length(), rad + 0.75)
		b.p = b.p.lerp(home, 1.0 - exp(-dt * 2.5))
		if fallen > 0.22 and fallen - dt <= 0.22:
			Sfx.play("splash", 1.0)
			burst(Vector3(p.x, SEA, p.y), [Color("bfefff"), Color.WHITE, Color("7fd4ee")], 34, 5.0, 0.12, 10.0, 28.0, 1.2)
			pulse(Vector3(p.x, SEA + 0.06, p.y), Color(1, 1, 1, 0.8), 1.7, 0.9, 0.05)
			if b.id == me:
				Sfx.buzz(220, 0.8)
				main.shake = 0.3
		var deep := -0.95 + 0.07 * sin(time * 2.2 + b.id)
		var y := maxf(-5.0 * fallen * fallen, -1.6) if fallen < 0.55 else lerpf(g.position.y, deep, 1.0 - exp(-dt * 4))
		g.position = Vector3(b.p.x, y, b.p.y)
		g.rotation = Vector3(0.12 * sin(time * 1.6), lerp_angle(g.rotation.y, atan2(-b.p.x, -b.p.y), 1.0 - exp(-dt * 4)), 0.14 * cos(time * 1.9))
	marks[b.id].position = Vector3(p.x, 0.025, p.y)
	tags[b.id].position = g.position + Vector3(0, 1.7, 0)

func _crack(i: int) -> void:
	if whole[i].visible:
		whole[i].visible = false
		for g: Node3D in rings[i]:
			g.visible = true

func _break(i: int) -> void:
	_crack(i)
	Sfx.play("crack", 0.9)
	Sfx.buzz(110, 0.7)
	main.shake = maxf(main.shake, 0.22)
	for g: Node3D in rings[i]:
		var a: float = g.get_meta("dir")
		var d := Vector3(sin(a), 0, cos(a))
		# Um die eigene Mitte kippen
		var mesh := (g as MeshInstance3D).mesh
		var mid := mesh.get_aabb().get_center()
		var hold := Node3D.new()
		add_child(hold)
		hold.position = Vector3(mid.x, 0, mid.z)
		g.reparent(hold)
		chunks.append({ g = hold, d = d, v = d * randf_range(0.7, 1.7), w = Vector3(d.z, 0, -d.x) * randf_range(0.1, 0.4), o = a * 3, t = 0.0 })
	var r := IceSim.START - i * IceSim.LESS
	for k in 9:
		var a := k / 9.0 * TAU
		burst(Vector3(sin(a), 0, cos(a)) * (r - 0.4), [Color.WHITE, Color("bfefff")], 6, 3.0, 0.1, 8.0, 50.0, 0.8)

func _show(e: Array) -> void:
	match e[0]:
		"bump":
			Sfx.play("bump", clampf(e[2] / 7.0, 0.1, 0.9), randf_range(0.9, 1.1))
			if e[1].distance_to(sim.body(me).p if sim.body(me) else Vector2.INF) < 0.8:
				Sfx.buzz(24, 0.5)
		"shove":
			var c := tint(e[2])
			pulse(Vector3(e[1].x, 0.25, e[1].y), Color(c.lightened(0.4), 0.95), IceSim.REACH, 0.32, 0.09)
			pulse(Vector3(e[1].x, 0.12, e[1].y), Color(1, 1, 1, 0.7), IceSim.REACH * 0.85, 0.26, 0.05)
			burst(Vector3(e[1].x, 0.1, e[1].y), [Color.WHITE, Color("dff5ff")], 16, 3.4, 0.08, 7.0, 85.0, 0.5)
			Sfx.play("shove", 0.85, randf_range(0.95, 1.08))
			if e[2] == me:
				Sfx.buzz(45, 0.8)
				main.shake = maxf(main.shake, 0.09)
		"kick":
			Sfx.play("bump", 1.0, 0.8)
			main.shake = maxf(main.shake, 0.12)
			var b := sim.body(me)
			if b and e[1].distance_to(b.p) < 0.05:
				Sfx.buzz(90, 1.0)
		"fell":
			if closing < 0:
				main.say("Du bist baden gegangen!" if e[2] == me else "%s ist im Wasser" % Net.animal(e[2])[1], 1.6)
