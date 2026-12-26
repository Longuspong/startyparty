class_name Kulisse
## Drumherum der Minispiele (art/welt/um_*.scn, vor_*.scn).
## side: Hintergrund für Spiele mit Blick von vorn. around: Boden und Deko rund um ein Feld, auf das man von oben schaut.

const FLOOR := {
	wiese = [Color("6cbf52"), Color("93d874"), 0.25],
	hafen = [Color("ecd193"), Color("f8e6b6"), 0.3],
	winter = [Color("d3e9f6"), Color("f6fcff"), 0.12],
	neon = [Color("2b1b66"), Color("44309a"), 0.2],
	back = [Color("c98550"), Color("dc9c66"), 0.2],
}

static func ground(to: Node3D, world: String, y := 0.0, size := 160.0) -> MeshInstance3D:
	var p := PlaneMesh.new()
	p.size = Vector2(size, size)
	var m := Kit.shader("grund")
	m.set_shader_parameter("dunkel", FLOOR[world][0])
	m.set_shader_parameter("hell", FLOOR[world][1])
	m.set_shader_parameter("korn", FLOOR[world][2])
	m.set_shader_parameter("sterne", 1.0 if world == "neon" else 0.0)
	var g := Kit.add(to, p, m, Vector3(0, y, 0))
	g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return g

static func model(name_: String) -> Node3D:
	var o: Node3D = (load("res://art/welt/%s.scn" % name_) as PackedScene).instantiate()
	for i: MeshInstance3D in ([o] if o is MeshInstance3D else []) + o.find_children("*", "MeshInstance3D", true, false):
		# Eigenes Material: Das vom Brett macht Verdecktes durchsichtig
		if i.mesh and (i.mesh.surface_get_material(0) as ShaderMaterial).shader.resource_path.ends_with("welt.gdshader"):
			i.set_surface_override_material(0, Bau.mat())
	return o

static func around(g: Game, id: String, world: String, y := 0.0, own_floor := false) -> Node3D:
	g.main.world(world)
	if world != "back" and not own_floor:
		ground(g, world, y)
	var o := model("um_" + id)
	o.position.y = y
	g.add_child(o)
	return o

## Nachthimmel rund um ein Feld (halbe Breite w, halbe Tiefe d): Boden mit Sternen, Planeten, Sternbilder und Funkeln.
## first: Dort steht auf jeden Fall ein Planet
static func night(to: Node3D, w: float, d: float, y: float, first: Array[Vector2] = [], reach := 9.0) -> void:
	ground(to, "neon", y)
	var r := RandomNumberGenerator.new()
	r.seed = 12
	var b := Bau.new()
	var used: Array[Vector3] = []
	for i in 180:
		var big := 1.25 if i < 7 else 1.6 if i < 16 else 0.3
		for t in 14:
			var p := Vector3(r.randf_range(-1, 1) * (w + reach), 0, r.randf_range(-1, 1) * (d + reach))
			if i < first.size():
				p = Vector3(first[i].x, 0, first[i].y)
			elif absf(p.x) < w + big and absf(p.z) < d + big or used.any(func(q: Vector3) -> bool: return Vector2(q.x - p.x, q.z - p.z).length() < q.y + big):
				continue
			used.append(Vector3(p.x, big, p.z))
			if i < 7:
				var c: Color = [Bau.PINK, Bau.BLUE, Bau.ORANGE, Bau.VIOLET][i % 4]
				b.m(Bau.ico(0.7, 2), c, p.x, 0.5, p.z, {lit = 0.3}).m(Bau.torus(1.05, 0.09, 6, 30), "ffd9a8", p.x, 0.5, p.z, {rx = 0.45, rz = 0.4, lit = 0.5})
			elif i < 16:
				var last := Vector3.INF
				for k in 4:
					var q := p + Vector3(-1.2 + k * 0.8, 0.05, r.randf_range(-0.7, 0.7))
					b.m(Bau.gem(0.14), "fff3c9", q.x, q.y, q.z, {lit = 1.0})
					if last != Vector3.INF:
						b.m(Bau.box(q.distance_to(last), 0.02, 0.05), "8f7bea", (q.x + last.x) / 2, 0.03, (q.z + last.z) / 2, {ry = -atan2(q.z - last.z, q.x - last.x), lit = 0.6})
					last = q
			else:
				b.m(Bau.gem(r.randf_range(0.06, 0.13)), Color("ffe08a") if i % 3 == 0 else Color.WHITE, p.x, 0.05, p.z, {lit = 1.0})
			break
	b.node(to, 0, y, 0, false)

## Gestreiftes Festzelt mit Wimpel
static func tent(a: Color, b := Color("fff3dc")) -> Bau:
	var g := Bau.new()
	const N := 10
	for i in N:
		var p := i * TAU / N
		var q := (i + 1) * TAU / N
		var u := Vector3(sin(p), 0, cos(p))
		var v := Vector3(sin(q), 0, cos(q))
		const UP := Vector3(0, 0.8, 0)
		g.m(Bau.flat([[u, v, v + UP], [u, v + UP, u + UP]]), a if i % 2 else b, 0, 0, 0, {lit = 0.1})
		g.m(Bau.flat([[u * 1.16 + UP, v * 1.16 + UP, Vector3(0, 1.7, 0)]], Vector3(0, 0.8, 0)), b if i % 2 else a, 0, 0, 0, {lit = 0.1})
	return g.m(Bau.cyl(0.025, 0.025, 0.5, 6), Bau.INK, 0, 1.85).m(Bau.shape([[0, 0], [0.42, 0.11], [0, 0.24]], 0.03), Bau.SUN, 0, 1.85)

## Blumen und Grasbüschel auf einem Rechteck
static func meadow(g: Bau, n: int, x0: float, x1: float, z0: float, z1: float, sd := 4, s := 1.3) -> void:
	var r := RandomNumberGenerator.new()
	r.seed = sd
	for i in n:
		var x := r.randf_range(x0, x1)
		var z := r.randf_range(z0, z1)
		if i % 2:
			for k in 3:
				g.m(Bau.cone(0.05 * s, 0.28 * s, 5), "5fb44d", x + (k - 1) * 0.06 * s, 0.12 * s, z, {rz = (1 - k) * 0.35, lit = 0.1})
		else:
			g.m(Bau.cyl(0.016 * s, 0.016 * s, 0.16 * s, 5), "3f9a45", x, 0.08 * s, z).m(Bau.ico(0.09 * s, 0), ["ffffff", "ffd166", "ff9ec4", "c9a6ff"][r.randi() % 4], x, 0.16 * s, z, {sy = 0.6, lit = 0.25})

## Wimpelkette zwischen zwei Punkten
static func bunting(g: Bau, a: Vector3, b: Vector3, sag := 0.6, n := 9, s := 1.0) -> void:
	var at := func(t: float) -> Vector3: return a.lerp(b, t) - Vector3(0, sag * 4 * t * (1 - t), 0)
	g.m(Bau.tube(range(17).map(func(i: int) -> Vector3: return at.call(i / 16.0)), 0.02 * s, 5), Color.WHITE, 0, 0, 0, {lit = 0.3})
	for i in n:
		var p: Vector3 = at.call((i + 0.5) / n)
		g.m(Bau.shape([[-0.17 * s, 0], [0, -0.36 * s], [0.17 * s, 0]], 0.03), Bau.CONF[i % 6], p.x, p.y, p.z, {lit = 0.22})

## o: y, back (so weit hinten steht sie), tall und front (Zelt: Höhe des Vorhangs, Vorderkante der Bühne), floor
static func side(g: Game, world: String, o := {}) -> Node3D:
	g.main.world(world)
	var root := Node3D.new()
	root.position.y = o.get("y", 0.0)
	g.add_child(root)
	var back: float = o.get("back", 0.0)
	if world == "zelt":
		_tent(root, back, o.get("tall", 12.0), o.get("front", 3.3), o.get("floor", true))
		return root
	var k := model("vor_" + world)
	k.position.z = -back
	root.add_child(k)
	if o.get("floor", true):
		if world == "wiese":
			ground(root, "wiese")
		else:
			var p := PlaneMesh.new()
			p.size = Vector2(140, 90)
			var w := Kit.add(root, p, Kit.shader("wasser"), Vector3(0, -1.2, -back - 20))
			w.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var live := Live.new()
	live.world = world
	live.kids = k.find_children("l*", "", true, false).filter(func(n: Node) -> bool: return n is Node3D)
	root.add_child(live)
	return root

## Kleine Bewegungen der Kulisse
class Live extends Node:
	var world := ""
	var kids: Array = []
	var home: Array = []
	var t := 0.0
	func _ready() -> void:
		home = kids.map(func(k: Node3D) -> Vector3: return k.position)
	func _process(dt: float) -> void:
		t += dt
		for i in kids.size():
			var k: Node3D = kids[i]
			var h: Vector3 = home[i]
			if world == "zelt":
				if i < 2:
					k.rotation.z = (1 if i else -1) * -(0.16 + sin(t * 0.5 + i) * 0.05)
				else:
					k.position.y = h.y + sin(t * 0.4) * 0.35
			elif i == 0:
				pass
			elif i == kids.size() - 1:
				k.position.x = h.x + sin(t * 0.03) * 2.5
			elif world == "wiese":
				k.position = Vector3(3.4 + sin(t * 0.13) * 0.8, 9.6 + sin(t * 0.5) * 0.25, h.z)
			elif i < 5:
				k.rotation = Vector3(0, 1.9 if i % 2 else 1.2, sin(t * 0.9 + i) * 0.05)
				k.position.x = h.x + sin(t * 0.08 + i) * 1.2
			else:
				k.position = Vector3(0.2 + sin(t * 0.3) * 0.5, h.y + sin(t * 1.7) * 0.03, h.z)
				k.rotation.y = 1.3 + sin(t * 0.3) * 0.4

static func _tent(root: Node3D, back: float, tall: float, front: float, floor_: bool) -> void:
	var b := Bau.new()
	var fold := Bau.cyl(0.42, 0.42, tall + 2, 9)
	for i in 90:
		b.m(fold, "b6284f" if i % 2 else "d23a63", -19 + i * 0.43, tall / 2 - 1, -4.2 - back + (i % 2) * 0.14, {lit = 0.08})
	var arc := Bau.torus(0.95, 0.36, 7, 12, PI)
	for i in range(-11, 12):
		b.m(arc, Bau.SUN if i % 2 else Color("8a1f47"), i * 1.7, tall - 1, -3.2 - back, {rz = PI, lit = 0.12})
	b.m(Bau.box(40, 1.6, 0.6), "8a1f47", 0, tall + 0.3, -3.3 - back)
	b.node(root, 0, 0, 0, false)
	if floor_:
		var f := Bau.new()
		var d := front + 4.4 + back
		var cz := front - d / 2
		f.m(Bau.box(40, 0.6, d), "d99a5b", 0, -0.3, cz)
		for i in range(-19, 20):
			f.m(Bau.box(0.04, 0.02, d), "b87a40", i, 0.005, cz)
		f.m(Bau.box(40, 14, 0.2), "5b2a85", 0, -7.4, front).m(Bau.box(40, 0.18, 0.34), Bau.SUN, 0, -0.24, front + 0.02, {lit = 0.12})
		for i in range(-18, 19):
			f.m(Bau.ico(0.1), "fff6cf", i * 1.05, -0.24, front + 0.2, {lit = 1.0})
		f.node(root, 0, 0, 0, false)
	var live := Live.new()
	live.world = "zelt"
	for k: float in [-1, 1]:
		var m := Kit.shader("kegel")
		m.set_shader_parameter("tall", tall + 1)
		var beam := Kit.add(root, Kit.cyl(0.12, 1.25, tall + 1, 32), m, Vector3(k * 2.4, tall / 2, -1.4 - back / 2))
		beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		live.kids.append(beam)
	var air := Bau.new()
	var r := RandomNumberGenerator.new()
	r.seed = 9
	for i in 46:
		air.m(Bau.box(0.16, 0.16, 0.03), Bau.CONF[i % 6], (r.randf() - 0.5) * 18, tall * (0.35 + r.randf() * 0.6), -2.6 - back - r.randf(), {rx = r.randf() * 6, ry = r.randf() * 6, rz = r.randf() * 6, lit = 0.25})
	live.kids.append(air.node(root, 0, 0, 0, false))
	root.add_child(live)
