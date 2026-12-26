extends RtGame
## Lichtspur: Alle fahren ständig und ziehen eine leuchtende Spur. Gerechnet wird in trail_sim.gd.

const COLORS: Array[Color] = [Color("ffd166"), Color("4cc9f0"), Color("f72585"), Color("80ed99")]
const MOST := 2600
var riders := {}
var drawn := 0
var fixes := 0
var last: Array = []
var out := false

func make() -> Rt:
	return TrailSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "trail", "neon", -0.2)
	var w := TrailSim.W
	var d := TrailSim.D
	var b := Bau.new().m(Bau.box(w * 2, 0.2, d * 2), "232b5c", 0, -0.1)
	for i in range(-6, 7, 2):
		b.m(Bau.box(0.05, 0.01, d * 2), "33407f", i, 0.005)
	for i in range(-9, 10, 2):
		b.m(Bau.box(w * 2, 0.01, 0.05), "33407f", 0, 0.005, i)
	b.node(self)
	var rim := Bau.new()
	for q: Array in [[0, -d - 0.15, w * 2 + 0.6, 0.3], [0, d + 0.15, w * 2 + 0.6, 0.3], [-w - 0.15, 0, 0.3, d * 2], [w + 0.15, 0, 0.3, d * 2]]:
		rim.m(Bau.box(q[2], 0.5, q[3]), "ff9f1c", q[0], 0.15, q[1])
	rim.node(self, 0, 0, 0, true, Kit.glow(Color("ff9f1c")))
	for i in ids.size():
		var id: int = ids[i]
		var c := COLORS[i % 4]
		var g := Node3D.new()
		g.scale = Vector3.ONE * 1.35
		add_child(g)
		Bau.new().m(Bau.cyl(0.42, 0.5, 0.18, 7), c, 0, 0.16, 0, {sx = 0.8, sz = 1.25}).node(g)
		Kit.add(g, Bau.one(Bau.plate(0.62), Color.WHITE, {rx = -PI / 2}).mesh(), Kit.glow(Color(c, 0.35)), Vector3(0, 0.02, 0))
		var f := fig(id, 0.5)
		f.reparent(g, false)
		f.position.y = 0.25
		var line := MultiMesh.new()
		line.transform_format = MultiMesh.TRANSFORM_3D
		# Leuchtet ohne Schatten: Runde Kanten sähe man nicht, sie kosten nur
		var bar := BoxMesh.new()
		bar.size = Vector3(1, 0.42, 0.16)
		line.mesh = bar
		line.instance_count = MOST
		line.visible_instance_count = 0
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = line
		mi.material_override = Kit.glow(c)
		mi.custom_aabb = AABB(Vector3(-9, 0, -12), Vector3(18, 1, 24))
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)
		var t: Label3D = null
		if id == me:
			t = tag(id, 0.012)
		riders[id] = {g = g, line = line, c = c, st = 0, fall = 0.0, tag = t}
		last.append(null)
	if plays:
		main.tasten.setup([{label = "Links", icon = "links", look = "blue"}, {label = "Rechts", icon = "rechts"}])

func look(snap: bool) -> void:
	var w := TrailSim.W + 0.3
	var d := TrailSim.D + 0.3
	main.aim(Vector3.ZERO, 82, 0.0 if main.upright() else -PI / 2, [Vector3(-w, 0, -d), Vector3(w, 0, -d), Vector3(-w, 0, d), Vector3(w, 0, d)], 0.08, main.foot() if main.upright() else 0.02, snap)

func frame(dt: float, t: float) -> void:
	if plays and main.tasten.list.size():
		steer((1.0 if main.tasten.down(1) else 0.0) - (1.0 if main.tasten.down(0) else 0.0), 0, false)
	super(dt, t)

## Spur aus den Punkten des Rechenteils. Nach einer Korrektur werden die letzten Punkte noch einmal gelegt
func _lines() -> void:
	var n: int = sim.px.size()
	var from := mini(drawn, n)
	if lauf.fixes != fixes:
		fixes = lauf.fixes
		from = maxi(0, from - TrailSim.TAIL)
	for i in range(from, n):
		var o: int = sim.po[i]
		var r: Dictionary = riders[ids[o >> 16]]
		var k := o & 0xFFFF
		var p := Vector3(sim.px[i], 0.21, sim.pz[i])
		r.pts = r.get("pts", {})
		r.pts[k] = p
		if r.pts.has(k - 1) and k <= MOST:
			_piece(r.line, k - 1, r.pts[k - 1], p)
			r.line.visible_instance_count = k
	drawn = n

func _piece(line: MultiMesh, i: int, a: Vector3, b: Vector3) -> void:
	var d := b - a
	line.set_instance_transform(i, Transform3D(Basis(Vector3.UP, atan2(d.x, d.z) + PI / 2).scaled_local(Vector3(d.length() + 0.06, 1, 1)), (a + b) / 2))

func draw(dt: float, _t: float) -> void:
	_lines()
	var alive := 0
	for id: int in riders:
		var r: Dictionary = riders[id]
		var e: Array = s.p[id]
		var st: int = raw.p[id][3]
		if st != 2:
			alive += 1
			r.g.position = Vector3(e[0], sin(time * 6 + e[0]) * 0.03, e[1])
			r.g.rotation.y = e[2]
			r.g.scale = Vector3.ONE * 1.35
			r.fall = 0.0
			figs[id].rotation.z = sin(time * 5 + e[1]) * 0.05
			figs[id].position.y = 0.25 + breathe(figs[id], dt)
			# Kurzes Stück vom letzten Punkt bis zum Gleiter
			var k: int = r.get("pts", {}).size() - 1
			if k >= 0 and k < MOST - 1 and r.pts.has(k):
				_piece(r.line, k, r.pts[k], Vector3(e[0], 0.21, e[1]))
				r.line.visible_instance_count = k + 1
		else:
			if r.st != 2 and now > 0:
				puff(r.g.position + Vector3(0, 0.4, 0), [r.c, Color.WHITE, Color("ff9f1c")], 30, 5, 6)
				Sfx.play("bad")
				if id == me:
					Sfx.buzz(200)
					main.say("Crash! Du bist raus.", 2.5)
					main.tasten.clear()
			r.fall += dt
			r.g.scale = Vector3.ONE * maxf(0.01, 1.35 * (1 - r.fall * 1.5))
			r.g.rotation.y += dt * 12
		r.st = st
		if r.tag:
			r.tag.position = r.g.position + Vector3(0, 2.0, 0)
			r.tag.visible = st != 2
	main.info("Noch %d unterwegs" % alive)

func ending() -> void:
	for id: int in ids:
		if raw.p[id][3] != 2:
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
