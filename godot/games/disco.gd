extends RtGame
## Rollschuh-Disco: Linie ziehen, zurück auf die eigene Farbe, und alles darin gehört einem. Gerechnet wird in disco_sim.gd.

const W := DiscoSim.W
const D := DiscoSim.D
const NX := DiscoSim.NX
const NZ := DiscoSim.NZ
const TEAM: Array[Color] = [Color("ff4f9a"), Color("27b8ff")]
## So hoch ist das Podest
const HIGH := 0.12
## So schnell läuft die Welle beim Füllen (Sekunden je Platte)
const WAVE := 0.028
const MOST := 420
var floor_: ShaderMaterial
var sheet: Image
var since: Image
var tex: ImageTexture
var times: ImageTexture
var land := PackedByteArray()
var line := PackedByteArray()
var teams := false
var skaters := {}
var crash := Node3D.new()
var crash_t := 0.0
var last_call := false

func make() -> Rt:
	return DiscoSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

## Farbe einer Seite: im Team die Teamfarbe, sonst die des Tiers, etwas leuchtender
func hue(k: int) -> Color:
	if teams:
		return TEAM[k]
	var c := tint(Net.teams[k][0])
	c.s = minf(1, c.s * 1.05)
	c.v = maxf(0.92, c.v)
	return c

func scene() -> void:
	main.world("neon")
	Kulisse.night(self, W + 0.9, D + 0.9, -0.5)
	teams = Net.teams.any(func(t: Array) -> bool: return t.size() > 1)
	var b := Bau.new().m(Bau.rbox(W * 2 + 0.9, 0.4, D * 2 + 0.9, 0.15), "2a1b5e", 0, -0.22, 0, {lit = 0.1})
	# Leuchtstreifen am Rand
	for q: int in [-1, 1]:
		b.m(Bau.rbox(0.16, 0.2, D * 2 + 0.5, 0.07), "ffd166", q * (W + 0.16), 0.03, 0, {lit = 1.0}).m(Bau.rbox(W * 2 + 0.5, 0.2, 0.16, 0.07), "ffd166", 0, 0.03, q * (D + 0.16), {lit = 1.0})
	b.node(self)
	floor_ = Kit.shader("disco")
	var p := PlaneMesh.new()
	p.size = Vector2(W, D) * 2
	Kit.add(self, p, floor_).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	land = sim.land.duplicate()
	line = sim.line.duplicate()
	sheet = Image.create_empty(NX, NZ, false, Image.FORMAT_RGBA8)
	since = Image.create_empty(NX, NZ, false, Image.FORMAT_RF)
	since.fill(Color(-9, 0, 0))
	for c in land.size():
		sheet.set_pixel(c % NX, c / NX, Color8(land[c], land[c], 0))
	tex = ImageTexture.create_from_image(sheet)
	times = ImageTexture.create_from_image(since)
	floor_.set_shader_parameter("blatt", tex)
	floor_.set_shader_parameter("seit", times)
	# Farben der Seiten. Ohne Teams sind Seite und Spieler dasselbe
	var cs := PackedVector3Array([Vector3.ZERO])
	for k in 4:
		var c: Color = hue(k) if k < Net.teams.size() else Color.WHITE
		cs.append(Vector3(c.r, c.g, c.b))
	floor_.set_shader_parameter("farbe", cs)
	for i in sim.ids.size():
		_skater(i)
	add_child(crash)
	crash.add_child(Kit.ring(0.8, 0.16, Kit.glow(Color.WHITE)))
	var zack := name_tag("Zack!", 0.016)
	zack.modulate = Kit.SUN
	hang(crash, zack)
	crash.visible = false
	if plays:
		main.pad.setup()

func _skater(i: int) -> void:
	var id: int = sim.ids[i]
	var c := hue(sim.side[i])
	var at := Vector3(DiscoSim.cx(sim.spots[i]), 0, DiscoSim.cz(sim.spots[i]))
	const S := DiscoSim.A * 3
	Bau.new().m(Bau.rbox(S - 0.06, HIGH * 2, S - 0.06, 0.09), c.darkened(0.12), 0, 0, 0, {lit = 0.55}).m(Bau.rbox(S * 0.8, 0.05, S * 0.8, 0.02), c.lightened(0.35), 0, HIGH, 0, {lit = 0.7}).m(Bau.star(0.55, 0.5, 0.03), Color.WHITE, 0, HIGH + 0.02, 0, {rx = -PI / 2, lit = 0.8}).node(self, at.x, 0, at.z)
	var g := Node3D.new()
	add_child(g)
	var f := fig(id, 0.88)
	hang(g, f, Vector3(0, 0.16, 0))
	# Rollschuhe
	var shoe := Bau.new()
	for q: int in [-1, 1]:
		shoe.m(Bau.rbox(0.2, 0.13, 0.36, 0.05), "ffffff", q * 0.17, 0.13, 0.06, {lit = 0.3}).m(Bau.rbox(0.21, 0.04, 0.38, 0.02), Bau.PINK, q * 0.17, 0.08, 0.06, {lit = 0.3})
		for z: float in [-0.06, 0.18]:
			shoe.m(Bau.cyl(0.05, 0.05, 0.22, 8), Bau.SUN, q * 0.17, 0.05, z, {rz = PI / 2, lit = 0.4})
	shoe.node(g)
	var ring := Kit.ring(0.52, 0.075 if id == me else 0.045, Kit.glow(Color.WHITE if id == me else c.lightened(0.45)))
	g.add_child(ring)
	ring.position.y = 0.04
	# Die Linie als glattes Band über den hellen Platten
	var band := MultiMesh.new()
	band.transform_format = MultiMesh.TRANSFORM_3D
	var bar := BoxMesh.new()
	bar.size = Vector3(1, 0.05, 0.2)
	band.mesh = bar
	band.instance_count = MOST
	band.visible_instance_count = 0
	var m := MultiMeshInstance3D.new()
	m.multimesh = band
	m.material_override = Kit.glow(Color.WHITE if id == me else c.lightened(0.6))
	m.custom_aabb = AABB(Vector3(-W, 0, -D), Vector3(W * 2, 1, D * 2))
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(m)
	skaters[id] = {i = i, c = c, g = g, f = f, ring = ring, band = band, pts = [], st = DiscoSim.GO, tag = tag(id, 0.0105), lean = 0.0, h = 0.0, out = 0.0}

func begin() -> void:
	if plays and teams:
		main.say("Ihr seid %s! Rahmt gemeinsam Boden ein." % ["Pink", "Blau"][sim.side[sim.ids.find(me)]], 2.8)
	elif plays:
		main.say("Linie ziehen, zurück auf deine Farbe!", 2.6)

func look(snap: bool) -> void:
	var w := W + 0.35
	var d := D + 0.35
	main.aim(Vector3.ZERO, 74, 0.0 if main.upright() else -PI / 2, [Vector3(-w, 0, -d), Vector3(w, 0, -d), Vector3(-w, 0, d), Vector3(w, 0, d)], 0.075, 0.13 if main.upright() and plays else 0.02, snap)

func frame(dt: float, t: float) -> void:
	super(dt, t)
	if main.pad.auto and not main.upright():
		steer(-main.pad.stick.y, -main.pad.stick.x, false)

func draw(dt: float, t: float) -> void:
	floor_.set_shader_parameter("zeit", time)
	_floor()
	for id: int in skaters:
		_move(id, skaters[id], dt)
	if rose("fills", raw.w[1]):
		_filled()
	if rose("cuts", raw.w[0]):
		_torn()
	if rose("bumps", raw.w[2]):
		Sfx.play("bonk", 0.5)
	crash_t -= dt
	crash.visible = crash_t > 0
	if crash.visible:
		crash.get_child(0).scale = Vector3.ONE * (0.5 + (1.0 - crash_t) * 1.3)
		crash.get_child(1).position.y = 1.6 + (1.0 - crash_t) * 0.6
	if not last_call and secs() - t < 10 and t > 0:
		last_call = true
		main.say("Noch 10 Sekunden!", 1.5)
		Sfx.play("count")

## Nur nachtragen, was sich geändert hat. Neuer Boden kippt in einer Welle um, die da beginnt, wo die Linie zuging
func _floor() -> void:
	if sim.land == land and sim.line == line:
		return
	var from: int = sim.fill[1]
	var wave := false
	for c in land.size():
		if sim.land[c] == land[c] and sim.line[c] == line[c]:
			continue
		var x := c % NX
		var z := c / NX
		var old := land[c]
		if sim.land[c] != old:
			since.set_pixel(x, z, Color(time + DiscoSim._far(c, from) * WAVE, 0, 0))
			wave = true
		else:
			old = sheet.get_pixel(x, z).g8
		sheet.set_pixel(x, z, Color8(sim.land[c], old, sim.side[sim.line[c] - 1] + 1 if sim.line[c] else 0))
	land = sim.land.duplicate()
	line = sim.line.duplicate()
	tex.update(sheet)
	if wave:
		times.update(since)

func _move(id: int, q: Dictionary, dt: float) -> void:
	var e: Array = s.p[id]
	var st: int = raw.p[id][3]
	var at := Vector3(e[0], 0, e[1])
	var c := DiscoSim.cell_of(at.x, at.z)
	if st != q.st:
		if st == DiscoSim.OUT and now > 0:
			q.out = 0.0
			for k in range(0, q.pts.size(), 5):
				puff(q.pts[k] + Vector3(0, 0.2, 0), [q.c, Color.WHITE, Kit.SUN], 4, 2.6, 7)
		elif now > 0:
			pulse(at + Vector3(0, 0.2, 0), q.c.lightened(0.5), 1.6)
			Sfx.play("plus" if id == me else "tap", 0.5)
		q.st = st
	# In die Kurve legen
	var bow := Rt.bend(e[2] - q.h) / maxf(dt, 0.001)
	q.h = e[2]
	q.lean = lerpf(q.lean, clampf(-bow * 0.09, -0.42, 0.42), minf(1, dt * 9))
	var up := breathe(q.f, dt)
	q.f.position.y = 0.16 + up
	q.g.rotation = Vector3(0, e[2], q.lean if st == DiscoSim.GO else 0.0)
	var high: float = HIGH if sim.stage[c] else 0.0
	at.y = lerpf(q.g.position.y, high, minf(1, dt * 14))
	if st == DiscoSim.OUT:
		# Dreht sich weg und kommt zu Hause wieder
		q.out += dt
		q.g.rotation.y += q.out * 14
		q.g.scale = Vector3.ONE * clampf(1.25 - q.out * 1.6, 0.001, 1)
	else:
		q.g.scale = Vector3.ONE
	q.g.position = at
	q.ring.scale = Vector3(1, 0.4, 1) * (1 + 0.06 * sin(time * 6))
	q.tag.visible = st == DiscoSim.GO
	q.tag.position = at + Vector3(0, 2.0, 0) + (Vector3(0, 0, -0.75) if main.upright() else Vector3(0.75, 0, 0))
	# Band: wächst, solange draußen eine Linie liegt
	if raw.p[id][4] == 0 or st == DiscoSim.OUT:
		if q.pts.size():
			q.pts.clear()
			q.band.visible_instance_count = 0
		return
	var tip := Vector3(at.x, 0.035, at.z)
	if q.pts.is_empty():
		q.pts.append(tip)
	var far: float = tip.distance_to(q.pts[-1])
	if far > 2.5:
		q.pts = [tip]
	var n: int = q.pts.size()
	if n <= MOST:
		_piece(q.band, n - 1, q.pts[-1], tip)
		q.band.visible_instance_count = n
	if far > 0.22 and n < MOST:
		q.pts.append(tip)

func _piece(band: MultiMesh, i: int, a: Vector3, b: Vector3) -> void:
	var d := b - a
	band.set_instance_transform(i, Transform3D(Basis(Vector3.UP, atan2(d.x, d.z) + PI / 2).scaled_local(Vector3(d.length() + 0.08, 1, 1)), (a + b) / 2))

func _filled() -> void:
	var i: int = sim.fill[0]
	var gain: int = sim.fill[2]
	var mate: int = sim.fill[3]
	if i < 0 or gain < 1:
		return
	var id: int = sim.ids[i]
	var k: int = sim.side[i]
	var ours: bool = plays and sim.side[sim.ids.find(me)] == k
	var part := gain * 100.0 / (NX * NZ)
	var at: Vector3 = skaters[id].g.position
	if gain > 5:
		puff(at + Vector3(0, 0.5, 0), [skaters[id].c, Color.WHITE, Kit.SUN], mini(8 + gain / 4, 30), 3.4, 7)
	if part >= 1:
		pop(at + Vector3(0, 1.9, 0), "+%d %%" % roundi(part), Kit.SUN if ours else Color.WHITE, 0.012 if ours else 0.009)
	if id == me or (mate >= 0 and sim.ids[mate] == me):
		Sfx.play("goal" if part >= 6 else "item")
		Sfx.buzz(40 if part >= 6 else 18)
		if mate >= 0:
			main.say("Gemeinsam eingerahmt!", 1.3)
	elif ours or part >= 6:
		Sfx.play("step")

func _torn() -> void:
	var who: int = sim.ids[sim.cut[0]]
	var by_: int = sim.ids[sim.cut[1]]
	crash.position = Vector3(DiscoSim.cx(sim.cut[2]), 0.15, DiscoSim.cz(sim.cut[2]))
	crash_t = 1.0
	Sfx.play("bad" if who == me else "thud")
	if who == me:
		Sfx.buzz(150)
		main.shake = maxf(main.shake, 0.3)
		main.say("%s hat deine Linie durchgerissen!" % Net.animal(by_)[1], 1.7)
	elif by_ == me:
		Sfx.play("good")
		Sfx.buzz(30)
		main.say("Linie von %s durchgerissen!" % Net.animal(who)[1], 1.5)

func points() -> Dictionary:
	var out := {}
	for i in sim.ids.size():
		out[sim.ids[i]] = "%d %%" % roundi(raw.w[3 + sim.side[i]])
	return out

func ending() -> void:
	var sc := sim.scores()
	for id: int in sim.ids:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
