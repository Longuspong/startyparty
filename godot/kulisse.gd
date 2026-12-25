class_name Kulisse
## Drumherum der Minispiele, geholt aus der Web-Version (werkzeug/modelle.mjs --kulissen).
## side: Hintergrund für Spiele mit Blick von vorn. around: Boden und Deko rund um ein Feld, auf das man von oben schaut.

const FLOOR := {
	wiese = [Color("6cbf52"), Color("93d874"), 0.25],
	hafen = [Color("ecd193"), Color("f8e6b6"), 0.3],
	winter = [Color("d3e9f6"), Color("f6fcff"), 0.12],
	neon = [Color("2b1b66"), Color("44309a"), 0.2],
	back = [Color("c98550"), Color("dc9c66"), 0.2],
}
const MOOD := {wiese = "wiese", hafen = "hafen", winter = "eis", neon = "neon", back = "back", zelt = "zelt"}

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
	g.main.mood(MOOD[world])
	if world != "back" and not own_floor:
		ground(g, world, y)
	var o := model("um_" + id)
	o.position.y = y
	g.add_child(o)
	return o

## o: y, back (so weit hinten steht sie), tall und front (Zelt: Höhe des Vorhangs, Vorderkante der Bühne), floor
static func side(g: Game, world: String, o := {}) -> Node3D:
	g.main.mood(MOOD[world])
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
			f.m(Bau.ico(0.13), "fff6cf", i * 1.05, -0.78, front + 0.15, {lit = 1.0})
		f.node(root, 0, 0, 0, false)
	var live := Live.new()
	live.world = "zelt"
	for k: float in [-1, 1]:
		var m := Kit.glow(Color(1.0, 0.94, 0.72, 0.1))
		var beam := Kit.add(root, Kit.cyl(0.0, 1.7, tall + 1, 24), m, Vector3(k * 2.4, tall / 2, -1.4 - back / 2))
		beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		live.kids.append(beam)
	var air := Bau.new()
	var r := RandomNumberGenerator.new()
	r.seed = 9
	for i in 46:
		air.m(Bau.box(0.16, 0.16, 0.03), Bau.CONF[i % 6], (r.randf() - 0.5) * 18, tall * (0.35 + r.randf() * 0.6), -2.6 - back - r.randf(), {rx = r.randf() * 6, ry = r.randf() * 6, rz = r.randf() * 6, lit = 0.25})
	live.kids.append(air.node(root, 0, 0, 0, false))
	root.add_child(live)
