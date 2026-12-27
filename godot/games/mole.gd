extends RtGame
## Maulwurf-Jagd: Loch antippen. Gerechnet wird in mole_sim.gd.

const G := MoleSim.GAP
var boss := 0
var holes: Array[Node3D] = []
var hammer := Node3D.new()
var shade: MeshInstance3D
var hat: Label3D
## Maulwurf -> {g, y, st, mound, stars, tag}
var pals := {}
var want := -1
var seq := 0
var slam := 0.0

func make() -> Rt:
	return MoleSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "mole", "wiese", -0.3)
	var e := (G * 3 + 1.6) / 2
	var lawn := Bau.new().m(Bau.rbox(e * 2, 0.6, e * 2, 0.12), "7cc464", 0, -0.3)
	for i in 4:
		for k in range(-4, 5):
			var a := k / 4.0 * (e - 0.1)
			var p: Vector2 = [Vector2(a, -e), Vector2(a, e), Vector2(-e, a), Vector2(e, a)][i]
			lawn.m(Bau.rbox(0.18, 0.62, 0.18, 0.05), "fff3dc", p.x, 0.3, p.y)
	for i in 4:
		var w := i < 2
		lawn.m(Bau.box(e * 2 if w else 0.07, 0.09, 0.07 if w else e * 2), "fff3dc", [0, 0, -e, e][i], 0.36, [-e, e, 0, 0][i])
	lawn.node(self)
	var pit := Bau.new().m(Bau.torus(0.62, 0.17, 8, 26), "8a5a33", 0, 0.02, 0, {rx = PI / 2}).m(Bau.plate(0.6), "2b1d12", 0, 0.012, 0, {rx = -PI / 2}).mesh()
	for i in 9:
		var at := MoleSim.hole(i)
		var h := Node3D.new()
		h.position = Vector3(at.x, 0, at.y)
		add_child(h)
		gather(Kit.add(h, pit, Bau.mat()))
		holes.append(h)
	boss = Net.teams[0][0]
	add_child(hammer)
	var k := Bau.new().m(Bau.cyl(0.55, 0.55, 1.2, 20), "c98b4f", 0, 0, 0, {rz = PI / 2})
	for x: float in [-0.45, 0.45]:
		k.m(Bau.cyl(0.57, 0.57, 0.12, 20), Bau.PINK, x, 0, 0, {rz = PI / 2})
	k.m(Bau.cyl(0.1, 0.1, 2.2, 9), "7a5234", 0, 1.1, 0.4, {rx = -0.35}).node(hammer)
	shade = blot(0.75, 0.35)
	hat = tag(boss)
	var hats := Bau.new().m(Bau.dome(0.42), Bau.SUN).m(Bau.cyl(0.47, 0.47, 0.05, 20), Bau.SUN)
	var cap := hats.m(Bau.cyl(0.08, 0.08, 0.08, 10), "fff6d0", 0, 0.17, 0.4, {rx = PI / 2, lit = 1.0}).mesh()
	var star := Bau.one(Bau.star(0.16), Bau.SUN, {lit = 0.6}).mesh()
	for id: int in ids:
		if id == boss:
			continue
		var g := fig(id, 0.85)
		gather(Kit.add(g, cap, Bau.mat(), Vector3(0, 1.15, 0)))
		var stars := Node3D.new()
		stars.position.y = 1.5
		g.add_child(stars)
		for q in 3:
			var a := q / 3.0 * TAU
			gather(Kit.add(stars, star, Bau.mat(), Vector3(sin(a) * 0.5, 0, cos(a) * 0.5)))
		var mound := Bau.one(Bau.dome(0.35, 12), "8a5a33").node(self)
		mound.visible = false
		g.position.y = -1.4
		pals[id] = {g = g, y = -1.4, st = 0, mound = mound, stars = stars, tag = tag(id)}

func role() -> String:
	return "" if not plays else "Du bist der Hammer!" if me == boss else "Du bist ein Maulwurf!"

func look(snap: bool) -> void:
	var e := G * 1.5 + 0.7
	var tall: bool = main.upright()
	main.aim(Vector3.ZERO, 66 if tall else 56, 0, [Vector3(-e, 0, -e), Vector3(e, 0, -e), Vector3(-e, 0, e), Vector3(e, 0, e), Vector3(-G, 1.9, -G), Vector3(G, 1.9, -G)], 0.12, 0.04, snap)

func touch(_i: int, at: Vector2, down: bool, _t: float) -> void:
	if not down or not plays:
		return
	var p: Vector3 = main.under(at, 0.0)
	var best := -1
	var near := G * 0.75
	for i in 9:
		var d := MoleSim.hole(i).distance_to(Vector2(p.x, p.z))
		if d < near:
			near = d
			best = i
	if best >= 0:
		_pick(best)

func _pick(h: int) -> void:
	if me == boss:
		seq += 1
		Sfx.play("tap")
	else:
		# Nur andere Löcher: im eigenen Loch abtauchen gibt es nicht
		var m: Array = raw.p[me]
		if h == want or (m[3] != 3 and h == int(m[2])):
			return
		Sfx.play("step")
		Sfx.buzz(15)
	want = h
	holes[h].scale = Vector3.ONE * 1.15
	steer((h + 1) / 10.0, (seq % 50) / 100.0 if me == boss else 0.3, me == boss)

func draw(dt: float, _t: float) -> void:
	for h in holes:
		h.scale = h.scale.lerp(Vector3.ONE, minf(1, dt * 10))
	var h: Array = raw.p[boss]
	var hit: bool = raw.w[4] > 0
	var k: float = s.p[boss][4]
	var high := 3.2 - k * 0.6 if h[3] == 1 else 0.55 if h[3] == 2 and hit else 2.4
	hammer.position.x = lerpf(hammer.position.x, h[0], minf(1, dt * 18))
	hammer.position.z = lerpf(hammer.position.z, h[1], minf(1, dt * 18))
	hammer.position.y = lerpf(hammer.position.y, high, minf(1, dt * (40 if hit else 10)))
	Bau.turn(hammer, -0.5 * k if h[3] == 1 else 0.0)
	shade.visible = h[3] == 1
	shade.position = Vector3(hammer.position.x, 0.04, hammer.position.z)
	shade.scale = Vector3(0.5 + k * 0.6, 1, 0.5 + k * 0.6)
	(shade.material_override as StandardMaterial3D).albedo_color.a = 0.2 + k * 0.4
	# Bleibt beim Schlag oben, sonst liegt es auf dem Namen des Maulwurfs
	hat.position = Vector3(hammer.position.x, maxf(2.4, hammer.position.y) + 2.6, hammer.position.z + 0.6)
	if hit and slam <= 0:
		puff(Vector3(h[0], 0.2, h[1]), ["8a5a33", "7cc464", "ffffff"], 14, 3, 7)
		Sfx.play("bonk")
		if me == boss:
			Sfx.buzz(30)
			main.shake = maxf(main.shake, 0.25)
	slam = raw.w[4]
	if rose("hits", raw.w[2]):
		Sfx.play("bad")
		puff(Vector3(h[0], 0.8, h[1]), ["ffd166", "ffffff"], 20, 4, 6)
	for id: int in pals:
		var m: Dictionary = pals[id]
		var e: Array = raw.p[id]
		var st: int = e[3]
		if id == me and st == 2 and m.st != 2:
			Sfx.buzz(160, 0.8)
		if id == me and m.st == 3 and st != 3:
			want = -1
		m.st = st
		m.y = lerpf(m.y, 0.15 if st == 1 else -0.55 if st == 2 else -1.4, minf(1, dt * (18 if st == 1 else 12)))
		if st != 3:
			var at := MoleSim.hole(int(e[2]))
			m.g.position = Vector3(at.x, 0, at.y)
		var hop := breathe(m.g, dt)
		m.g.position.y = m.y + hop
		m.g.visible = m.y > -1.3
		m.g.rotation.y = sin(time * 3 + e[0]) * 0.4 if st == 1 else 0.0
		m.stars.visible = st == 2
		m.stars.rotation.y = time * 4
		m.mound.visible = st == 3
		m.mound.position = Vector3(s.p[id][0], 0, s.p[id][1])
		m.tag.visible = m.g.visible
		m.tag.position = m.g.position + Vector3(0, 2.0 - hop, 0)
	var goal: float = maxf(1, raw.w[1])
	main.info("Konfetti %d / %d" % [int(raw.w[0]), int(goal)], raw.w[0] / goal)

func ending() -> void:
	Sfx.play("win", 0.8)
	var sc := sim.scores()
	for id: int in pals:
		if sc[id] > sc[boss]:
			pals[id].g.set_meta("joy", 9.0)
