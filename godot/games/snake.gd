extends RtGame
## Nimmersatt: Streusel fressen, mit dem Kopf gegen keine andere Schlange stoßen. Gerechnet wird in snake_sim.gd.

const W := SnakeSim.W
const D := SnakeSim.D
## Abstand der Kugeln im Körper
const BEAD := 0.27
const MOST := 150
## Breite des Rands um eine Schlange
const RIM := 0.07
## Seite eines Karos auf der Tischdecke
const CHECK := 1.015
const CRUMBS := ["ef476f", "ffc928", "3a86ff", "2bb673", "9b5de5", "ff8c42"]
## Der Tisch wächst: Rand und Umgebung werden größer, die Karos bleiben gleich groß, es kommen also neue dazu
var table: Node3D
var around: Node3D
var cloth: StandardMaterial3D
var crumbs: MultiMesh
var food: Array = []
var star: Node3D
var shine: Node3D
var worms := {}
var crash := Node3D.new()
var boom: Node3D
var zack: Label3D
var crash_t := 0.0

func make() -> Rt:
	return SnakeSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	around = Kulisse.around(self, "snake", "back")
	# Tischdecke mit Karos
	table = Bau.new().m(Bau.rbox(W * 2 + 0.5, 0.1, D * 2 + 0.5, 0.04), Bau.PINK, 0, 0, 0, {lit = 0.15}).node(self)
	var top := PlaneMesh.new()
	top.size = Vector2(W, D) * 2
	cloth = StandardMaterial3D.new()
	cloth.roughness = 1.0
	cloth.metallic_specular = 0.0
	cloth.albedo_texture = _checks()
	Kit.add(table, top, cloth, Vector3(0, 0.072, 0))
	# Streusel: ein Platz je Futterstück, Platz 0 ist der Stern
	var cap := CapsuleMesh.new()
	cap.radius = 0.14
	cap.height = 0.48
	cap.radial_segments = 8
	cap.rings = 3
	crumbs = _many(cap, SnakeSim.SLOTS, Kit.toy(Color.WHITE, 0.6, 0.0, true))
	for i in SnakeSim.SLOTS:
		crumbs.set_instance_color(i, Color(CRUMBS[i % 6]))
		food.append({v = -1, x = 0.0, z = 0.0, s = 0.0})
	star = Bau.one(Bau.star(0.5, 0.5, 0.16), "ffc928", {lit = 0.5}).node(self)
	shine = halo(Bau.SUN, 2.4, 0.6)
	var bead := Bau.one(Bau.ball(1, 14), Color.WHITE).mesh()
	var ball := Kit.ball(1, 14)
	for i in ids.size():
		var id: int = ids[i]
		var c := tint(id)
		var skin := Bau.own()
		var body := _many(bead, MOST, skin)
		# Rand um die ganze Schlange: So weit reicht sie, genau da stößt man an. Die eigene hat einen weißen
		var edge := Kit.glow(Color.WHITE if id == me else Kit.INK)
		edge.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
		edge.cull_mode = BaseMaterial3D.CULL_FRONT
		var rim := _many(ball, MOST, edge)
		for k in MOST:
			body.set_instance_color(k, c.lerp(Color.WHITE, 0.55) if k % 4 == 3 else c)
		var head := Node3D.new()
		add_child(head)
		var h := Bau.new().m(Bau.ball(1, 18), c, 0, 0, 0, {sy = 0.85, sz = 1.12, lit = 0.1})
		for q: int in [-1, 1]:
			h.m(Bau.ball(0.34, 12), "ffffff", q * 0.52, 0.5, 0.52).m(Bau.ball(0.19, 10), "1d1b26", q * 0.58, 0.68, 0.72)
		h.node(head)
		Kit.add(head, ball, edge).scale = Vector3(1, 0.85, 1.12) * 1.13
		# Die eigene Figur reitet vorn mit
		worms[id] = {i = i, c = c, skin = skin, body = body, rim = rim, head = head, f = fig(id, 0.62), tag = tag(id, 0.0105), px = 0.0, st = -1, len = SnakeSim.START, pop = 0.0, flash = 0.0}
	add_child(crash)
	boom = Kit.ring(0.8, 0.16, Kit.glow(Bau.PINK))
	crash.add_child(boom)
	zack = name_tag("Zack!", 0.016)
	zack.modulate = Kit.SUN
	hang(crash, zack)
	crash.visible = false
	if plays:
		main.pad.setup("Flitzen")

## Zwei mal zwei Karos, der Rest wiederholt sich
static func _checks() -> ImageTexture:
	var q := Image.create_empty(64, 64, false, Image.FORMAT_RGB8)
	for x in 64:
		for y in 64:
			q.set_pixel(x, y, Color("fff6e4" if (x < 32) == (y < 32) else "fdebcb"))
	q.generate_mipmaps()
	return ImageTexture.create_from_image(q)

func _many(mesh: Mesh, n: int, m: Material) -> MultiMesh:
	var q := MultiMesh.new()
	q.transform_format = MultiMesh.TRANSFORM_3D
	q.use_colors = true
	q.mesh = mesh
	q.instance_count = n
	var g := MultiMeshInstance3D.new()
	g.multimesh = q
	g.material_override = m
	g.custom_aabb = AABB(Vector3(-W, 0, -D) * SnakeSim.WIDEST, Vector3(W * 2, 2, D * 2) * SnakeSim.WIDEST)
	add_child(g)
	for k in n:
		q.set_instance_color(k, Color.WHITE)
	return q

func look(snap: bool) -> void:
	var w: float = (W + 0.35) * sim.big
	var d: float = (D + 0.35) * sim.big
	main.aim(Vector3.ZERO, 72, 0.0 if main.upright() else -PI / 2, [Vector3(-w, 0, -d), Vector3(w, 0, -d), Vector3(-w, 0, d), Vector3(w, 0, d)], 0.08, 0.12 if main.upright() and plays else 0.02, snap)

func frame(dt: float, t: float) -> void:
	super(dt, t)
	if main.pad.auto and not main.upright():
		steer(-main.pad.stick.y, -main.pad.stick.x, main.pad.held)

func draw(dt: float, t: float) -> void:
	var big: float = sim.big
	table.scale = Vector3(big, 1, big)
	around.scale = Vector3.ONE * big
	# Die Karos bleiben liegen, wo sie sind
	cloth.uv1_scale = Vector3(W, D, 1) * big / CHECK
	cloth.uv1_offset = Vector3(-W, -D, 0) * big / CHECK / 2 + Vector3(0.25, 0.25, 0)
	var first: bool = food[0].v < 0
	for i in food.size():
		var f: Dictionary = food[i]
		var q: Array = sim.food[i]
		if q[2] != f.v or q[0] != f.x or q[1] != f.z:
			if f.v > 0 and i == 0 and t > 0:
				puff(Vector3(f.x, 0.6, f.z), ["ffd166", "ffffff", "ef476f"], 20, 4, 7)
			f.v = q[2]
			f.x = q[0]
			f.z = q[1]
			f.s = 1.0 if first else 0.0
			if i:
				crumbs.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ONE * 0.0001), Vector3(0, -2, 0)))
		if not f.v:
			continue
		if i and f.s < 1.01:
			f.s = minf(1, f.s + dt * 5)
			crumbs.set_instance_transform(i, Transform3D(Basis.from_euler(Vector3(PI / 2, i * 1.7, 0)).scaled(Vector3.ONE * maxf(0.001, f.s)), Vector3(f.x, 0.2, f.z)))
			if f.s >= 1:
				f.s = 2.0
	var st_: Dictionary = food[0]
	star.visible = st_.v > 0
	shine.visible = star.visible
	if star.visible:
		st_.s = minf(1, st_.s + dt * 5)
		star.position = Vector3(st_.x, 0.55 + sin(time * 4) * 0.1, st_.z)
		star.rotation = Vector3(-1.1, 0.0 if main.upright() else -PI / 2, sin(time * 2) * 0.3)
		star.scale = Vector3.ONE * maxf(0.01, st_.s * 1.1)
		shine.position = Vector3(st_.x, 0.5, st_.z)
	for w: Dictionary in sim.worms:
		_worm(worms[w.id], w, dt)
	if rose("bursts", raw.w[0]):
		var who: int = raw.w[1]
		var by_: int = raw.w[2]
		crash.position = Vector3(sim.at[0], 0.15, sim.at[1])
		crash_t = 1.1
		if by_ >= 0:
			worms[ids[by_]].flash = 1.0
		if plays and ids[who] == me:
			main.say("Dein Kopf ist gegen %s gestoßen!" % Net.animal(ids[by_])[1] if by_ >= 0 else "Geplatzt!", 1.7)
		elif plays and by_ >= 0 and ids[by_] == me:
			Sfx.play("good")
			main.say("%s ist an dir geplatzt!" % Net.animal(ids[who])[1], 1.5)
	crash_t -= dt
	crash.visible = crash_t > 0
	if crash.visible:
		boom.scale = Vector3.ONE * (0.6 + (1.1 - crash_t) * 1.3)
		zack.position.y = 1.7 + (1.1 - crash_t) * 0.7
	if plays:
		main.pad.load_ = 1.0 if raw.p[me][4] > SnakeSim.START + 0.5 else 0.0

func _worm(v: Dictionary, w: Dictionary, dt: float) -> void:
	var e: Array = s.p[w.id]
	var at := Vector3(e[0], 0, e[1])
	var h: float = e[2]
	var st: int = raw.p[w.id][3]
	var len_: float = raw.p[w.id][4]
	var alive := st != SnakeSim.OUT
	if st != v.st:
		if not alive and v.st >= 0:
			# Geplatzt: Konfetti am ganzen Körper entlang
			for k in range(0, w.xs.size(), 9):
				puff(Vector3(w.xs[k], 0.4, w.zs[k]), [v.c, Color.WHITE, Kit.SUN], 4, 2.6, 7)
			Sfx.play("bad" if w.id == me else "thud")
			if w.id == me:
				Sfx.buzz(180)
		v.st = st
	if len_ > v.len + 0.4 and w.id == me:
		Sfx.play("item" if len_ > v.len + 3 else "tap")
		v.pop = 1.0
	v.len = len_
	v.pop = maxf(0, v.pop - dt * 5)
	var big := SnakeSim.thick(len_)
	var seen: bool = alive and (st != SnakeSim.SAFES or sin(time * 22) > -0.35)
	v.flash = maxf(0, v.flash - dt * 1.6)
	v.skin.set_shader_parameter("faerben", Color.WHITE * (1 + v.flash * (0.5 + 0.4 * sin(time * 26))))
	v.head.visible = seen
	v.f.visible = seen
	v.tag.visible = alive
	var n := 0
	var tail_end := at
	if seen:
		# Kugeln am Weg entlang, hinten dünner
		var total := SnakeSim.body(len_)
		var acc := 0.0
		var want := BEAD
		var p := Vector2(at.x, at.z)
		var xs: PackedFloat64Array = w.xs
		var zs: PackedFloat64Array = w.zs
		var k := xs.size() - 1
		while k >= 0 and n < MOST and want < total:
			var q := Vector2(xs[k], zs[k])
			var seg := p.distance_to(q)
			while acc + seg >= want and n < MOST and want < total:
				var u := (want - acc) / seg if seg > 0 else 0.0
				var part := SnakeSim.taper(total - want)
				var fat := part + (maxf(0, 1 - absf(want - (1 - v.pop) * 5) * 1.2) * 0.22 if v.pop > 0 else 0.0)
				var c := p.lerp(q, u)
				var o := Vector3(c.x, 0.08 + big * part * 0.8, c.y)
				v.body.set_instance_transform(n, Transform3D(Basis.from_scale(Vector3.ONE * big * fat), o))
				v.rim.set_instance_transform(n, Transform3D(Basis.from_scale(Vector3.ONE * (big * fat + RIM)), o))
				tail_end = o
				n += 1
				want += BEAD
			acc += seg
			p = q
			k -= 1
	v.body.visible_instance_count = n
	v.rim.visible_instance_count = n
	v.head.position = Vector3(at.x, 0.1 + big, at.z)
	v.head.rotation.y = h
	v.head.scale = Vector3.ONE * big * SnakeSim.HEAD * (1 + v.pop * 0.12)
	v.f.position = Vector3(at.x - sin(h) * 0.32, 0.1 + big * 1.75 + breathe(v.f, dt) + absf(sin(time * (18 if st == SnakeSim.DASHES else 9) + v.i)) * 0.08, at.z - cos(h) * 0.32)
	v.f.rotation.y = h
	# Das Schild bleibt auf dem Schirm gleich groß, auch wenn die Kamera weiter weg geht
	if not v.px:
		v.px = v.tag.pixel_size
	v.tag.pixel_size = v.px * sim.big
	v.tag.position = at + Vector3(0, 2.2, 0) + (Vector3(0, 0, -1.0) if main.upright() else Vector3(1.0, 0, 0)) * sim.big
	if st == SnakeSim.DASHES and randf() < dt * 14:
		puff(tail_end + Vector3(0, 0.3, 0), [v.c, Color.WHITE], 2, 1.2, 5, 0.8)

func points() -> Dictionary:
	var out := {}
	for id: int in ids:
		out[id] = str(roundi(raw.p[id][4]))
	return out

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
