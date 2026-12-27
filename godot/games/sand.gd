extends RtGame
## Sandburg-Schlacht, schräg von oben: die eigene Burg unten, die andere oben. Gerechnet wird in sand_sim.gd.

const TEAM: Array[Color] = [Color("ff4f9a"), Color("27a5ff")]
const HIGH := 2.0
const GX := SandSim.GX
const GZ := SandSim.GZ
var mine := 0
var am_throw := false
var am_hold := false
var finger := -1
var spot := Vector2(INF, 0)
var sides: Array[Dictionary] = []
var pool: Array[Dictionary] = []
var target: MeshInstance3D

func make() -> Rt:
	return SandSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "dig", "hafen")
	for k in sim.ts.size():
		if me in Net.teams[k]:
			mine = k
	am_throw = plays and sim.ts[mine].thrower == me
	am_hold = plays and sim.ts[mine].holder == me and not am_throw
	# Ein flacher Priel trennt die beiden Strände
	var b := Bau.new()
	for q: Array in [[1.75, "f6e3b4", 0.0], [1.3, "62c6ea", 0.012], [0.75, "8adcf5", 0.024]]:
		var edge := []
		for i in 41:
			edge.append([-9 + i * 0.45, q[0] / 2 + sin(i * 0.7) * 0.12 + sin(i * 1.9) * 0.05])
		for i in 41:
			edge.append([9 - i * 0.45, -q[0] / 2 + sin(i * 0.8 + 2) * 0.12 + sin(i * 1.7) * 0.05])
		b.m(Bau.shape(edge, 0.02), q[1], 0, q[2], 0, {rx = -PI / 2, lit = 0.25})
	b.node(self, 0, 0, 0, false)
	for k in sim.ts.size():
		sides.append(_side(k))
	for i in 10:
		var g := Node3D.new()
		add_child(g)
		for c in TEAM:
			Bau.new().m(Bau.ball(0.27, 18), c, 0, 0, 0, {lit = 0.35}).m(Bau.cone(0.1, 0.16, 10), c, 0, 0.32, 0, {rx = PI}).m(Bau.ball(0.07, 8), "ffffff", -0.1, 0.12, 0.2, {lit = 0.7}).node(g)
		var shade := blot(0.26, 0.3)
		var ring := Kit.ring(0.5, 0.045, Kit.glow(Color(1, 1, 1, 0.85)))
		add_child(ring)
		pool.append({g = g, shade = shade, ring = ring})
	target = Kit.ring(0.42, 0.06, Kit.glow(Kit.SUN, false, true))
	add_child(target)
	target.visible = false

func _side(k: int) -> Dictionary:
	var o: Dictionary = sim.ts[k]
	var sg := SandSim.side(k)
	var c := TEAM[k]
	var root := Node3D.new()
	add_child(root)
	root.position = Vector3(0, 0.01, sg * SandSim.HOME)
	root.rotation.y = 0.0 if k == 0 else PI
	var mat := Kit.shader("burg")
	var p := PlaneMesh.new()
	p.size = Vector2(SandSim.UX, SandSim.VZ) * 2
	p.subdivide_width = GX * 2 - 1
	p.subdivide_depth = GZ * 2 - 1
	p.custom_aabb = AABB(Vector3(-SandSim.UX, 0, -SandSim.VZ), Vector3(SandSim.UX * 2, HIGH, SandSim.VZ * 2))
	var m := Kit.add(root, p, mat)
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	var flags: Array[Dictionary] = []
	for q: Array in [[-2.3, 0.62, 0.8], [2.3, 0.62, 0.8], [0.0, -0.2, 1.15]]:
		var g := Bau.new().m(Bau.cyl(0.03, 0.03, q[2], 8), "ffffff", 0, q[2] / 2, 0).m(Bau.ball(0.06, 8), Bau.SUN, 0, q[2], 0, {lit = 0.4}).m(Bau.shape([[0, 0], [0.55, -0.18], [0, -0.38]], 0.04), c, 0.02, q[2] - 0.05, 0, {lit = 0.45}).node(root, q[0], 0, -q[1])
		flags.append({g = g, u = q[0], v = q[1], down = 0.0})
	# Der Werfer steht hinter seiner Burg auf einer Kiste mit Wasserbomben
	Bau.new().m(Bau.rbox(1.5, 0.3, 0.9, 0.05), "c98f4e", 0, 0.15, sg * SandSim.THROW).m(Bau.cyl(0.32, 0.25, 0.4, 18), c, 0.95, 0.2, sg * SandSim.THROW, {lit = 0.2}).m(Bau.ball(0.17, 10), c.lightened(0.2), 0.88, 0.45, sg * SandSim.THROW, {lit = 0.3}).m(Bau.ball(0.17, 10), c.lightened(0.1), 1.05, 0.45, sg * SandSim.THROW + 0.08, {lit = 0.3}).node(self)
	var th := fig(o.thrower, 0.86)
	th.position = Vector3(0, 0.3, sg * SandSim.THROW)
	th.rotation.y = PI if k == 0 else 0.0
	var held := Bau.new().m(Bau.ball(0.27, 18), c, 0, 0, 0, {lit = 0.35}).m(Bau.cone(0.1, 0.16, 10), c, 0, 0.32, 0, {rx = PI}).node(self)
	var ho := fig(o.holder, 0.86) if o.holder != o.thrower else null
	# Sonnenschirm: Die Kuppel zeigt nach vorn oben zum Gegner
	var shield := Node3D.new()
	add_child(shield)
	var u := Bau.new()
	for i in 8:
		u.m(_wedge(i), c if i % 2 else Color.WHITE, 0, 0, 0, {lit = 0.25})
	u.m(Bau.ball(0.08, 10), Bau.SUN, 0, SandSim.HALF * 0.52, 0, {lit = 0.4}).m(Bau.cyl(0.035, 0.035, 1.0, 8), "ffffff", 0, -0.1, 0)
	u.node(shield)
	var line := Kit.ring(SandSim.HALF, 0.05, Kit.glow(Color.WHITE if o.holder == me else c.lightened(0.5)))
	add_child(line)
	for id: int in [o.thrower, o.holder]:
		if not signs.has(id):
			tag(id, 0.0085)
	var shown: PackedFloat32Array = o.h.duplicate()
	var wet := PackedByteArray()
	wet.resize(GX * GZ)
	var pic := ImageTexture.create_from_image(_pic(shown, wet))
	mat.set_shader_parameter("hoehe", pic)
	mat.set_shader_parameter("mass", p.size)
	mat.set_shader_parameter("hoch", HIGH)
	return {root = root, pic = pic, shown = shown, wet = wet, dry = 0.0, busy = 0.0, flags = flags, th = th, ho = ho, held = held, shield = shield, line = line, bang = 0.0, x = 0.0, c = c}

## Ein Achtel der Schirmkuppel
static func _wedge(i: int) -> Array:
	var d := Bau.dome(SandSim.HALF, 48)
	var v: PackedVector3Array = d[0]
	var idx: PackedInt32Array = d[2]
	var out := PackedInt32Array()
	for k in range(0, idx.size(), 3):
		var m := (v[idx[k]] + v[idx[k + 1]] + v[idx[k + 2]]) / 3
		if int(fposmod(atan2(m.z, m.x), TAU) / TAU * 8) == i:
			out.append_array([idx[k], idx[k + 1], idx[k + 2]])
	var flat := v.duplicate()
	for k in flat.size():
		flat[k].y *= 0.55
	return [flat, d[1], out]

static func _pic(h: PackedFloat32Array, wet: PackedByteArray) -> Image:
	var d := PackedByteArray()
	d.resize(GX * GZ * 2)
	for i in h.size():
		d[i * 2] = clampi(int(h[i] / HIGH * 255), 0, 255)
		d[i * 2 + 1] = wet[i]
	return Image.create_from_data(GX, GZ, false, Image.FORMAT_RG8, d)

func begin() -> void:
	if am_throw:
		main.say("Tipp auf die andere Burg: Du wirfst!", 2.8)
	elif am_hold:
		main.say("Schütz eure Burg mit dem Schirm!", 2.8)

func look(snap: bool) -> void:
	var tall: bool = main.upright()
	var sg := SandSim.side(mine)
	var yaw := 0.0 if mine == 0 else PI
	const X := SandSim.W + 0.15
	const Z := SandSim.THROW + 0.35
	main.aim(Vector3.ZERO, 58, yaw if tall else yaw + PI / 2, [Vector3(-X, 0, -Z), Vector3(X, 0, -Z), Vector3(-X, 0, Z), Vector3(X, 0, Z), Vector3(0, 1.7, -sg * (Z - 0.3))], 0.09, 0.03, snap)

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if down and finger < 0:
		finger = i
		_aim(at)
	elif not down and i == finger:
		finger = -1
		if am_throw:
			steer(ix, iy, false)

func drag(i: int, at: Vector2, _t: float) -> void:
	if i == finger:
		_aim(at)

func _aim(at: Vector2) -> void:
	var p: Vector3 = main.under(at, 0.5 if am_throw else 0.2)
	if am_throw:
		# In das Maß der anderen Burg
		var foe := 1 - mine
		var sg := SandSim.side(foe)
		spot = Vector2(clampf(p.x * sg, -2.9, 2.9), clampf(SandSim.HOME - p.z * sg, -1.0, 1.0))
		steer(spot.x / SandSim.UX, spot.y / SandSim.VZ, true)
	elif am_hold:
		steer(clampf(p.x / SandSim.W, -1, 1), 0, true)

func draw(dt: float, t: float) -> void:
	for k in sides.size():
		_castle(k, sides[k], dt)
		_team(k, sides[k], dt, t)
	_bombs()
	if rose("throws", raw.w[0]):
		Sfx.play("whoosh", 0.55)
	if rose("saves", raw.w[2]):
		_saved()
	if rose("hits", raw.w[1]):
		_splash()
	target.visible = am_throw and finger >= 0 and t > 0
	if target.visible:
		var w := SandSim.world(1 - mine, spot.x, spot.y)
		target.position = Vector3(w[0], sim.height(1 - mine, spot.x, spot.y) + 0.1, w[1])
		target.scale = Vector3.ONE * (1 + 0.08 * sin(time * 12))

## Der Sand gleitet auf den neuen Stand, und Nasses trocknet langsam
func _castle(k: int, q: Dictionary, dt: float) -> void:
	var to: PackedFloat32Array = sim.ts[k].h
	if not q.has("seen") or q.seen != sim.ts[k].left:
		q.seen = sim.ts[k].left
		q.busy = 1.2
	q.dry -= dt
	if q.busy <= 0 and q.dry > 0:
		return
	var shown: PackedFloat32Array = q.shown
	var soft := minf(1, dt * 7)
	var wet: PackedByteArray = q.wet
	if q.busy > 0:
		q.busy -= dt
		var last: bool = q.busy <= 0
		for i in shown.size():
			if shown[i] != to[i]:
				shown[i] = to[i] if last else lerpf(shown[i], to[i], soft)
	if q.dry <= 0:
		q.dry = 0.25
		for i in wet.size():
			if wet[i]:
				wet[i] = maxi(0, wet[i] - 5)
	q.shown = shown
	q.wet = wet
	q.pic.update(_pic(shown, wet))

func _team(k: int, q: Dictionary, dt: float, t: float) -> void:
	var o: Dictionary = sim.ts[k]
	var sg := SandSim.side(k)
	for f: Dictionary in q.flags:
		var i := clampi(int((f.v + SandSim.VZ) / SandSim.A), 0, GZ - 1) * GX + clampi(int((f.u + SandSim.UX) / SandSim.A), 0, GX - 1)
		var h: float = q.shown[i]
		f.g.position.y = h - 0.05
		var fall := 1.0 if h < 0.5 else 0.0
		f.down = move_toward(f.down, fall, dt * 2.5)
		f.g.rotation = Vector3(sin(time * 2 + f.u) * 0.04, sin(time * 1.6 + f.u) * 0.25, f.down * 1.45)
	var ready: float = 1 - o.load / SandSim.LOAD
	q.th.position.y = 0.3 + breathe(q.th, dt)
	q.held.visible = t > 0 and ready > 0.25
	q.held.position = Vector3(0.42 * sg, 1.45 + 0.05 * sin(time * 5), sg * (SandSim.THROW - 0.35))
	q.held.scale = Vector3.ONE * clampf(ready, 0.1, 1)
	signs[o.thrower].position = Vector3(-1.2 * sg, 0.5, sg * SandSim.THROW)
	var x: float = s.p[o.holder][0]
	if o.holder == me and am_hold and finger >= 0 and t > 0:
		# Der eigene Schirm folgt dem Finger ohne Umweg übers Netz
		x = o.x
	q.bang = maxf(0, q.bang - dt * 4)
	q.shield.position = Vector3(x, 0.72, sg * (SandSim.FRONT + 0.1 + q.bang * 0.25))
	q.shield.rotation = Vector3(-sg * 0.85, 0, 0)
	q.shield.scale = Vector3(1 + q.bang * 0.12, 1 - q.bang * 0.35, 1 + q.bang * 0.12)
	q.line.position = Vector3(x, 0.03, sg * SandSim.FRONT)
	q.line.scale = Vector3(1, 0.4, 0.42)
	if q.ho:
		q.ho.position = Vector3(x, trot(q.ho, absf(x - q.x), 3.4, 0.1) + breathe(q.ho, dt), sg * (SandSim.FRONT + 0.55))
		q.ho.rotation = Vector3(0, PI if k == 0 else 0.0, 0)
		signs[o.holder].position = Vector3(x, 0.25, sg * (SandSim.FRONT + 0.75)) if k == mine else Vector3(x, 1.9, sg * (SandSim.FRONT + 0.5))
	q.x = x

func _bombs() -> void:
	for i in pool.size():
		var q := pool[i]
		var on: bool = i < sim.bombs.size()
		for n: Node3D in [q.g, q.shade, q.ring]:
			n.visible = on
		if not on:
			continue
		var b: Array = sim.bombs[i]
		var p := SandSim.at(b)
		var foe := 1 - b[0] as int
		q.g.get_child(0).visible = b[0] == 0
		q.g.get_child(1).visible = b[0] == 1
		q.g.position = Vector3(p[0], p[2], p[1])
		q.g.rotation = Vector3(b[5] * 5 * -SandSim.side(b[0]), 0, sin(b[5] * 9) * 0.3)
		# Wabbelt wie ein Ballon voll Wasser
		q.g.scale = Vector3(1 + 0.1 * sin(b[5] * 22), 1 - 0.1 * sin(b[5] * 22), 1)
		q.shade.position = Vector3(p[0], 0.05, p[1])
		var u: float = b[5] / b[6]
		var hu: float = b[3] * SandSim.side(foe)
		var hv: float = SandSim.HOME - b[4] * SandSim.side(foe)
		q.ring.position = Vector3(b[3], sim.height(foe, hu, hv) + 0.08, b[4])
		q.ring.scale = Vector3.ONE * lerpf(1.5, 0.6, u)
		(q.ring.material_override as StandardMaterial3D).albedo_color = Color(TEAM[b[0]].lightened(0.45), 0.35 + 0.55 * u)

func _saved() -> void:
	var k: int = sim.save[0]
	if k < 0:
		return
	var at := Vector3(sim.save[1], sim.save[3], sim.save[2])
	sides[k].bang = 1.0
	puff(at, ["d6f4ff", "ffffff", TEAM[k]], 10, 2.6, 6)
	pulse(at, Color.WHITE, 0.9, 0.25)
	Sfx.play("bump", 0.8 if k == mine else 0.5)
	if am_hold and k == mine:
		Sfx.buzz(25)
	# Ab drei Schlägen hintereinander zählt es mit
	if sim.save[4] >= 3:
		pop(at + Vector3(0, 0.7, 0), "%d-mal!" % sim.save[4], Kit.SUN, 0.009)

func _splash() -> void:
	var k: int = sim.hit[0]
	if k < 0:
		return
	var q := sides[k]
	var w := SandSim.world(k, sim.hit[1], sim.hit[2])
	var at := Vector3(w[0], 0.7, w[1])
	puff(at, ["f0cf8d", "d9a860", "f8e6b6"], 26, 3.4, 8, 1.2)
	puff(at + Vector3(0, 0.2, 0), ["8adcf5", "d6f4ff", "ffffff"], 18, 3.0, 9)
	pulse(at, Color("bdefff"), 1.3)
	var wet: PackedByteArray = q.wet
	for i in wet.size():
		var d := Rt.hyp((i % GX + 0.5) * SandSim.A - SandSim.UX - sim.hit[1], (i / GX + 0.5) * SandSim.A - SandSim.VZ - sim.hit[2])
		if d < 1.05:
			wet[i] = maxi(wet[i], int(255 * minf(1, (1.05 - d) * 1.8)))
	q.wet = wet
	Sfx.play("splash", 0.8)
	Sfx.play("thud" if k == mine else "crack", 0.6)
	if k == mine and plays:
		main.shake = maxf(main.shake, 0.16)
		Sfx.buzz(40)

func points() -> Dictionary:
	var out := {}
	for k in sim.ts.size():
		for id: int in Net.teams[k]:
			out[id] = "%d %%" % roundi(raw.w[3 + k])
	return out

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
