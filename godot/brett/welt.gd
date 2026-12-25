class_name Welt
extends Node3D
## Ein Spielbrett als Landschaft: Boden, Meer, Deko, Felder, dazu Wolken, Boote und im Finale der Abend.
## Die Netze kommen aus der Web-Version (werkzeug/modelle.mjs), Bewegung und Licht entstehen hier.

const PLATEAU := 0.4
const DIR := "res://art/welt/"
## Himmel oben, Dunst am Rand, Umgebungslicht, Sonne, Sonnenfarbe, Wasser: flach, mitte, tief
const DAY := {
	konfetti = [Color("7cc4f2"), Color("cfeaf8"), 0.46, 1.0, Color("fff0d2"), Color("aef0e4"), Color("6fd3e4"), Color("4fb4da")],
	insel = [Color("93c0e4"), Color("f8e6c8"), 0.46, 1.06, Color("ffdfa6"), Color("bdf1da"), Color("68cbd9"), Color("49a9cf")],
	torte = [Color("eebdd4"), Color("fae6ee"), 0.38, 0.82, Color("fff0de"), Color("ffe3ea"), Color("fbbcd0"), Color("f29dbb")],
}
const NIGHT := {
	konfetti = [Color("43308f"), Color("9a78cf"), 0.62, 0.72, Color("ffab72"), Color("a9bcf4"), Color("7288dc"), Color("5a6cc8")],
	insel = [Color("16265c"), Color("5570b8"), 0.62, 0.52, Color("cfe0ff"), Color("8fbdec"), Color("4f7cc8"), Color("3c62b0")],
	torte = [Color("6a2468"), Color("c06bb0"), 0.62, 0.66, Color("ffd2a0"), Color("f0b0d8"), Color("cf74b6"), Color("b85aa0")],
}
const CONF: Array[Color] = [Color("ff5d8f"), Color("ffd166"), Color("3a86ff"), Color("2bd46f"), Color("9b5de5"), Color("ff9a3c")]

static var _scenes := {}

var id := ""
var b: Dictionary
var info: Dictionary
var env: Environment
var sun: DirectionalLight3D
## 0 = Tag, 1 = Finale
var k := 0.0
var _on := false
var _built := false
var _done := -1.0
var _sea: ShaderMaterial
var _lakes: ShaderMaterial
## Netze der Felder und ihrer Zeichen je Art: [Netz, Nummern der Felder]
var _pads := []
var _signs := []
var _pad_k := -1.0
var _sign_a := INF
var _movers: Array[Callable] = []
var _night: Node3D
var _lights: Array[ShaderMaterial] = []
var _rockets: Array[Dictionary] = []
var _next := 0.0
var _rng := RandomNumberGenerator.new()
var _shore: Image

static func piece(name_: String) -> Node3D:
	if not _scenes.has(name_):
		_scenes[name_] = load(DIR + name_ + ".scn")
	return _scenes[name_].instantiate()

static func has(name_: String) -> bool:
	return ResourceLoader.exists(DIR + name_ + ".scn")

## Mitte eines Feldes, auf Höhe der Füße
func spot(i: int) -> Vector3:
	return Vector3((b.spaces[i].x - 500.0) / 50.0, PLATEAU + 0.3 + Brett.space_level(b, i), (b.spaces[i].y - 500.0) / 50.0)

func ground(x: float, z: float) -> float:
	return PLATEAU + 0.3 + Brett.level_at(b, x, z)

## Abstand zum Ufer wie in der Web-Version: unter 1 Land, darüber Wasser
func shore(x: float, z: float) -> float:
	var u := Vector2(x, z) / float(info.wide) + Vector2(0.5, 0.5)
	if u.x < 0 or u.y < 0 or u.x >= 1 or u.y >= 1:
		return 1.6
	return 0.8 + 0.8 * _shore.get_pixelv(Vector2i(u * 256.0)).r

func build(which: String, env_: Environment, sun_: DirectionalLight3D) -> void:
	id = which
	b = Brett.by_id(which)
	env = env_
	sun = sun_
	_rng.seed = 12
	info = (load(DIR + which + ".json") as JSON).data
	var tex: Texture2D = load(DIR + which + "_ufer.png")
	_shore = tex.get_image()
	if _shore.is_compressed():
		_shore.decompress()
	(load("res://shader/welt.tres") as ShaderMaterial).set_shader_parameter("noise_tex", Kit.noise())
	# Boden und Wasser
	var soil := Kit.shader("boden")
	soil.set_shader_parameter("farbe", load(DIR + which + "_farbe.webp"))
	soil.set_shader_parameter("wide", info.wide)
	Kit.add(self, load(DIR + which + "_boden.res"), soil).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_sea = Kit.shader("meer")
	_sea.set_shader_parameter("ufer", tex)
	_sea.set_shader_parameter("wide", info.wide)
	var plane := PlaneMesh.new()
	plane.size = Vector2(170, 170)
	Kit.add(self, plane, _sea).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	if info.ponds.size():
		var box := Rect2(info.ponds[0][0], info.ponds[0][1], 0, 0)
		var list: Array[Vector4] = []
		for p: Array in info.ponds:
			list.append(Vector4(p[0], p[1], p[2], p[3]))
			box = box.merge(Rect2(p[0] - p[2] * 1.35, p[1] - p[3] * 1.35, p[2] * 2.7, p[3] * 2.7))
		_lakes = Kit.shader("meer")
		_lakes.set_shader_parameter("seen", list.size())
		while list.size() < 6:
			list.append(Vector4(0, 0, 1, 1))
		_lakes.set_shader_parameter("see", list)
		var q := PlaneMesh.new()
		q.size = box.size
		Kit.add(self, q, _lakes, Vector3(box.get_center().x, PLATEAU - 0.12, box.get_center().y)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Deko: wird vor der Figur durchsichtig und wiegt sich im Wind
	var airy: ShaderMaterial = load("res://shader/welt.tres").duplicate()
	airy.set_shader_parameter("weg", 1.0)
	airy.set_shader_parameter("wind", 0.05)
	var decor: MeshInstance3D = piece(which + "_deko")
	decor.set_surface_override_material(0, airy)
	add_child(decor)
	var road := piece(which + "_weg")
	add_child(road)
	if not b.has("cake"):
		road.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for m: Dictionary in info.moving:
		var o := piece("%s_%s" % [which, m.name])
		o.position = Vector3(m.at[0], m.at[1], m.at[2])
		o.rotation.y = m.rot
		o.scale = Vector3.ONE * m.scale
		add_child(o)
		_alive(m.name, o)
		if m.name != "torte" and o is MeshInstance3D:
			o.set_surface_override_material(0, airy)
	_fields()
	_life()
	_apply(0.0)

# ---------- Felder ----------

func _multi(mesh: Mesh, list: Array, mat: Material = null) -> MultiMeshInstance3D:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = list.size()
	var i := MultiMeshInstance3D.new()
	i.multimesh = mm
	i.material_override = mat
	i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	i.custom_aabb = AABB(Vector3(-30, -2, -30), Vector3(60, 12, 60))
	add_child(i)
	return i

## Zeichen auf dem Feld als echte Buchstaben, flach hingelegt
static func letters(text: String, size: float) -> ArrayMesh:
	var t := TextMesh.new()
	t.font = load("res://art/kopf.woff2")
	t.text = text
	t.font_size = 48
	t.pixel_size = size / 48.0
	t.depth = 0.05
	t.curve_step = 1.5
	var arr := t.get_mesh_arrays()
	var vs: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var ns: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
	var cs := PackedColorArray()
	var flat := Basis(Vector3.RIGHT, -PI / 2)
	for i in vs.size():
		vs[i] = flat * vs[i] + Vector3(0, 0.32, 0)
		ns[i] = flat * ns[i]
		cs.append(Color(1, 1, 1, 0.25))
	var out := []
	out.resize(Mesh.ARRAY_MAX)
	out[Mesh.ARRAY_VERTEX] = vs
	out[Mesh.ARRAY_NORMAL] = ns
	out[Mesh.ARRAY_COLOR] = cs
	out[Mesh.ARRAY_INDEX] = arr[Mesh.ARRAY_INDEX]
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, out)
	m.surface_set_material(0, load("res://shader/welt.tres"))
	return m

func _fields() -> void:
	var kinds := {}
	for sp: Dictionary in b.spaces:
		if not kinds.has(sp.type):
			kinds[sp.type] = []
		kinds[sp.type].append(sp.id)
	for t: String in kinds:
		var o := piece("feld_" + t) as MeshInstance3D
		_pads.append([_multi(o.mesh, kinds[t]), kinds[t]])
		o.free()
		var sign_: Mesh
		if t == "event":
			sign_ = letters("?", 0.72)
		elif t == "duel":
			sign_ = letters("VS", 0.5)
		else:
			var z := piece("zeichen_" + t) as MeshInstance3D
			sign_ = z.mesh
			z.free()
		_signs.append([_multi(sign_, kinds[t]), kinds[t]])
	fields(1.0, 0.0)

## Felder größer (in der Übersicht) und ihre Zeichen zur Kamera gedreht
func fields(size: float, az: float) -> void:
	if absf(size - _pad_k) > 0.002:
		for p: Array in _pads:
			for i in p[1].size():
				p[0].multimesh.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3(size, 1, size)), spot(p[1][i]) - Vector3(0, 0.35, 0)))
	if absf(size - _pad_k) > 0.002 or absf(az - _sign_a) > 0.004:
		var q := Basis(Vector3.UP, az).scaled_local(Vector3(size, 1, size))
		for p: Array in _signs:
			for i in p[1].size():
				p[0].multimesh.set_instance_transform(i, Transform3D(q, spot(p[1][i]) - Vector3(0, 0.35, 0)))
		_sign_a = az
	_pad_k = size

# ---------- Leben ----------

func _alive(what: String, o: Node3D) -> void:
	match what:
		"wasserfall":
			var fall := o.get_node_or_null("fall")
			_movers.append(func(t: float) -> void:
				if fall:
					fall.scale.x = 1 + sin(t * 9) * 0.04
				for c in o.get_children():
					if c.name.begins_with("gischt"):
						c.scale = Vector3.ONE * (0.8 + absf(sin(t * 5 + c.get_index() * 1.7)) * 0.5))
		"steg":
			var boat: Node3D = o.find_child("boot", true, false)
			if boat:
				_movers.append(func(t: float) -> void:
					boat.position.y = -0.36 + sin(t * 1.3) * 0.04
					boat.rotation.z = sin(t * 1.1) * 0.05)
		"torte":
			var fire := o.find_children("flamme*", "", true, false)
			_movers.append(func(t: float) -> void:
				for i in fire.size():
					var q := 1 + sin(t * 13 + i * 2.1) * 0.12 + sin(t * 7.3 + i) * 0.08
					fire[i].scale = Vector3(1 / q, q, 1 / q))

func _orbit(o: Node3D, rad: float, a0: float, speed: float, y: Callable, tilt := 0.0, turn := 0.0) -> void:
	add_child(o)
	if o is MeshInstance3D:
		o.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_movers.append(func(t: float) -> void:
		var a := a0 + t * speed / rad
		o.position = Vector3(cos(a) * rad, y.call(t), sin(a) * rad)
		o.rotation = Vector3(sin(t * 1.3 + a0) * tilt, atan2(-sin(a), cos(a)) + turn, sin(t * 1.7 + a0) * tilt))

## Wolken, Boote, Möwen, Ballons, Enten. Nichts davon kommt den Feldern in die Quere
func _life() -> void:
	var coast: float = info.coast
	for i in 6:
		var c := piece("wolke")
		var y := 1.6 + _rng.randf() * 1.4
		c.scale = Vector3.ONE
		_orbit(c, coast + 4.5 + _rng.randf() * 3.5, i / 6.0 * TAU + _rng.randf() * 0.5, 0.16 + _rng.randf() * 0.12, func(_t: float) -> float: return y, 0.0, PI / 2)
		c.scale = Vector3.ONE * (1.0 + _rng.randf() * 0.6)
	if id == "torte":
		_orbit(piece("ballon"), coast + 2.4, 0.6, 0.25, func(t: float) -> float: return 4.2 + sin(t * 0.5) * 0.3)
		_orbit(piece("ballon"), coast + 2.0, 3.6, 0.22, func(t: float) -> float: return 3.5 + sin(t * 0.6 + 2) * 0.3)
	else:
		for i in (2 if id == "insel" else 3):
			_orbit(piece("boot%d" % ((i + 3) % 4 if id == "insel" else i)), coast + 2.2 + (i % 2) * 0.8, 0.9 + i * 2.3, 0.32, func(t: float) -> float: return 0.02 + sin(t * 1.4 + i) * 0.05, 0.05)
		for i in 3:
			var g := piece("moewe")
			_orbit(g, coast + 0.6 + i * 0.9, i * 2.1, 1.1, func(t: float) -> float: return 5 + sin(t * 0.7 + i) * 0.4)
			_movers.append(func(t: float) -> void:
				# Dicht vor der Kamera sähe man nur weiße Zacken
				var eye := get_viewport().get_camera_3d() if is_inside_tree() else null
				var size := 0.62 * smoothstep(9.0, 12.0, g.position.distance_to(eye.position)) if eye else 0.62
				g.visible = size > 0.05
				g.scale = Vector3.ONE * maxf(size, 0.05)
				var a := 0.15 + sin(t * 5 + i * 2) * 0.4
				g.get_node("fluegel_l").rotation.z = -a
				g.get_node("fluegel_r").rotation.z = a)
	if id == "insel":
		var pond: Array = info.ponds[0]
		var sizes := [0.85, 0.5, 0.5, 0.45]
		for i in 4:
			var d := piece("ente")
			d.scale = Vector3.ONE * sizes[i]
			add_child(d)
			_movers.append(func(t: float) -> void:
				var a := t * 0.16 - i * 0.3
				var at := func(q: float) -> Vector2: return Vector2(pond[0] + cos(q) * pond[2] * 0.55, pond[1] + sin(q) * pond[3] * 0.5)
				var p: Vector2 = at.call(a)
				var n: Vector2 = at.call(a + 0.02)
				d.position = Vector3(p.x, PLATEAU - 0.12 + sin(t * 2 + i) * 0.015, p.y)
				d.rotation.y = atan2(n.x - p.x, n.y - p.y))

# ---------- Finale ----------

## Die letzten drei Runden: Es dämmert, Lichter gehen an. Wer mittendrin dazukommt, sieht es sofort
func finale(on: bool, now := false) -> void:
	_on = on
	if on and not _built:
		_evening()
	if now:
		k = 1.0 if on else 0.0
		_apply(k)

func _glows(list: Array, flat := false) -> void:
	if not list.size():
		return
	var m := ShaderMaterial.new()
	m.shader = Kit.code("schein")
	m.set_shader_parameter("flach", flat)
	var quad: Mesh
	if flat:
		quad = PlaneMesh.new()
		quad.size = Vector2.ONE * 2
	else:
		quad = QuadMesh.new()
	var i := MultiMeshInstance3D.new()
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.use_custom_data = true
	mm.mesh = quad
	mm.instance_count = list.size()
	for q in list.size():
		mm.set_instance_transform(q, Transform3D(Basis(), list[q][0]))
		mm.set_instance_color(q, list[q][1])
		mm.set_instance_custom_data(q, list[q][2])
	i.multimesh = mm
	i.material_override = m
	i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	i.custom_aabb = AABB(Vector3(-40, -2, -40), Vector3(80, 14, 80))
	_night.add_child(i)
	_lights.append(m)

func _evening() -> void:
	_built = true
	_night = Node3D.new()
	add_child(_night)
	_night.add_child(piece(id + "_finale"))
	var up := []
	var down := []
	var floats := {}
	for i in info.swim.size():
		var o := piece("%s_licht%d" % [id, i])
		var at := Vector3(info.swim[i].at[0], info.swim[i].at[1], info.swim[i].at[2])
		o.position = at
		_night.add_child(o)
		floats[i] = o
		_movers.append(func(t: float) -> void:
			if _night.visible:
				o.position.y = at.y + sin(t * 1.3 + i) * 0.04
				o.rotation = Vector3(sin(t * 1.1 + i) * 0.05, i + t * 0.05, cos(t * 0.9 + i) * 0.05))
	for i in info.glows.size():
		var g: Dictionary = info.glows[i]
		var at := Vector3(g.at[0], g.at[1], g.at[2])
		up.append([at, Color(g.color), Color(g.size, fmod(i * 0.37, 1.0), 1.0 if g.flicker else 0.0, 0.85)])
		if g.pool > 0:
			var y := 0.06 if g.swim >= 0 else ground(at.x, at.z) - 0.27
			down.append([Vector3(at.x, y, at.z), Color(g.color), Color(g.pool, 0, 0, 0.42)])
	# Blaue und rote Felder zählen doppelt: Ihr Rand leuchtet
	var rims := []
	for sp: Dictionary in b.spaces:
		if sp.type in ["plus", "minus"]:
			var c := Color("6fb0ff") if sp.type == "plus" else Color("ff6f8f")
			down.append([spot(sp.id) - Vector3(0, 0.2, 0), c, Color(1.7, 0, 4, 0.6)])
			rims.append([spot(sp.id) + Vector3(0, 0.015, 0), c])
	var ring := ShaderMaterial.new()
	ring.shader = Kit.code("ring")
	var pl := PlaneMesh.new()
	pl.size = Vector2.ONE * 1.66
	var mi := MultiMeshInstance3D.new()
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = pl
	mm.instance_count = rims.size()
	for i in rims.size():
		mm.set_instance_transform(i, Transform3D(Basis(), rims[i][0]))
		mm.set_instance_color(i, rims[i][1])
	mi.multimesh = mm
	mi.material_override = ring
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_night.add_child(mi)
	_lights.append(ring)
	var ext: float = b.get("extent", 10.0)
	if id == "insel":
		# Glühwürmchen über der Wiese, Sterne spiegeln sich im Wasser
		var n := 0
		while n < 60:
			var p := Vector2(_rng.randf() - 0.5, _rng.randf() - 0.5) * ext * 2
			if shore(p.x, p.y) < 0.9:
				up.append([Vector3(p.x, PLATEAU + 0.6 + _rng.randf() * 1.1, p.y), Color("e6ff7a"), Color(0.42, _rng.randf(), 2, 1)])
				n += 1
		n = 0
		while n < 200:
			var a := _rng.randf() * TAU
			var r := ext * (0.8 + _rng.randf() * 1.6)
			if shore(cos(a) * r, sin(a) * r) > 1.15:
				up.append([Vector3(cos(a) * r, 0.2, sin(a) * r), Color("ffe9b0") if n % 3 == 0 else Color.WHITE, Color(0.3 + n % 3 * 0.12, _rng.randf(), 3, 0.95)])
				n += 1
	else:
		_fireworks()
	if id == "torte":
		_balloons()
	_glows(up)
	_glows(down, true)

func _fireworks() -> void:
	for c in CONF:
		var m := ShaderMaterial.new()
		m.shader = Kit.code("feuerwerk")
		m.set_shader_parameter("farbe", c.lerp(Color.WHITE, 0.25))
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_custom_data = true
		mm.mesh = QuadMesh.new()
		mm.instance_count = 46
		for i in 46:
			var y := 1 - (2 * (i + 0.5)) / 46.0
			var r := sqrt(1 - y * y)
			var d := Vector3(cos(i * 2.399963) * r, y, sin(i * 2.399963) * r) * (0.86 + 0.14 * (i % 3))
			mm.set_instance_transform(i, Transform3D())
			mm.set_instance_custom_data(i, Color(d.x * 0.5 + 0.5, d.y * 0.5 + 0.5, d.z * 0.5 + 0.5, 1.0 if i == 0 else 0.0))
		var o := MultiMeshInstance3D.new()
		o.multimesh = mm
		o.material_override = m
		o.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		o.custom_aabb = AABB(Vector3(-60, -2, -60), Vector3(120, 20, 120))
		o.visible = false
		_night.add_child(o)
		_lights.append(m)
		_rockets.append({o = o, m = m, at = -9.0})

## Feuerwerk über dem Meer, dort, wo die Kamera hinschaut. Hinter der Explosion liegt nur Wasser, nie ein Feld
func _shoot(t: float, cam: Camera3D) -> void:
	for r in _rockets:
		var since: float = t - r.at
		r.o.visible = since < 2.6
		r.m.set_shader_parameter("seit", since)
	if k < 0.7 or t < _next or not cam:
		return
	_next = t + 0.75 + _rng.randf() * 0.9
	var dir := -cam.global_basis.z
	dir.y = 0
	dir = dir.normalized()
	var o := cam.global_position
	for r in _rockets:
		if t - r.at < 2.6:
			continue
		for i in 24:
			var far := 15 + _rng.randf() * 16
			var side := (_rng.randf() - 0.5) * 22
			var x := o.x + dir.x * far - dir.z * side
			var z := o.z + dir.z * far + dir.x * side
			var q := o.y / maxf(1, o.y - 3.4)
			var bad := shore(x, z) < 1.25
			for a in 7:
				var e := 0.0 if a == 6 else 2.8
				bad = bad or shore(o.x + (x - o.x) * q + cos(a / 6.0 * TAU) * e, o.z + (z - o.z) * q + sin(a / 6.0 * TAU) * e) < 1.1
			if not bad:
				r.at = t
				r.m.set_shader_parameter("ort", Vector3(x, 0, z))
				r.m.set_shader_parameter("seit", 0.0)
				r.o.visible = true
				return
		return

## Luftballons steigen rund um die Torte auf und platzen
func _balloons() -> void:
	var ext: float = b.get("extent", 10.0)
	for i in 14:
		var a := i / 14.0 * TAU + _rng.randf() * 0.3
		var r := ext * 1.5
		while r > ext * 0.8 and shore(cos(a) * r, sin(a) * r) > 1.12:
			r -= 0.2
		var o := Node3D.new()
		Kit.add(o, Kit.ball(0.32, 14), Kit.mat(CONF[i % 6], 0.35), Vector3.ZERO, Vector3.ZERO, Vector3(1, 1.18, 1)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		Kit.add(o, Kit.cyl(0.008, 0.008, 0.7, 3), Kit.mat(Color("fffaf0")), Vector3(0, -0.72, 0)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_night.add_child(o)
		var off := _rng.randf() * 9
		_movers.append(func(t: float) -> void:
			var u := fmod(t + off, 9.0) / 9.0
			var cam := get_viewport().get_camera_3d()
			# Auf der Kameraseite keine: Sie flögen vor den Feldern vorbei
			var near := (cos(a) * cam.global_position.x + sin(a) * cam.global_position.z) / maxf(0.1, Vector2(cam.global_position.x, cam.global_position.z).length()) if cam else 0.0
			o.position = Vector3(cos(a) * r + sin(t * 0.8 + i) * 0.25, -0.6 + u * 5.6, sin(a) * r + cos(t * 0.7 + i) * 0.25)
			o.scale = Vector3.ONE * maxf(0.001, (1 + (u - 0.97) * 14 if u > 0.97 else minf(1, u * 8)) * clampf((0.45 - near) * 4, 0, 1))
			o.visible = u < 0.985 and _night.visible)

## Licht zwischen Tag (0) und Abend (1)
## Nach einem Minispiel: Himmel und Sonne gehören wieder dem Brett
func relight() -> void:
	_apply(maxf(0, _done))

func _apply(e: float) -> void:
	_done = e
	var q := smoothstep(0.0, 1.0, e)
	var d: Array = DAY[id]
	var n: Array = NIGHT[id]
	# Wie in buehne3d.gd: Der Browser zählt Sonne und Umgebung anders zusammen
	var simple := RenderingServer.get_current_rendering_method() == "gl_compatibility"
	var s: ProceduralSkyMaterial = env.sky.sky_material
	s.sky_top_color = d[0].lerp(n[0], q)
	s.sky_horizon_color = d[1].lerp(n[1], q)
	s.ground_horizon_color = d[1].lerp(n[1], q)
	s.ground_bottom_color = d[0].lerp(n[0], q)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR if simple else Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED if simple else Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR if simple else Environment.TONE_MAPPER_FILMIC
	env.ambient_light_color = d[1].lerp(Color.WHITE, 0.6).lerp(n[1], q)
	env.ambient_light_energy = lerpf(0.36, 0.34, q) if simple else lerpf(d[2], n[2], q)
	env.adjustment_saturation = 1.06
	env.adjustment_contrast = 1.0 if simple else 1.04
	env.fog_light_color = s.sky_horizon_color
	sun.light_energy = lerpf(d[3], n[3], q) * (lerpf(0.42, 0.18, q) if simple else 1.0)
	sun.light_color = d[4].lerp(n[4], q)
	sun.rotation_degrees = Vector3(lerpf(-54, -40, q), -42, 0)
	for m: ShaderMaterial in ([_sea, _lakes] if _lakes else [_sea]):
		for i in 3:
			m.set_shader_parameter(["flach", "mitte", "tief"][i], d[5 + i].lerp(n[5 + i], q))
	for m in _lights:
		m.set_shader_parameter("an", q)
	RenderingServer.global_shader_parameter_set("glut", 0.75 * q)
	if _night:
		_night.visible = e > 0.01

func frame(dt: float, t: float, cam: Camera3D) -> void:
	for f in _movers:
		f.call(t)
	var want := 1.0 if _on else 0.0
	if k != want:
		k = move_toward(k, want, dt / 3.2)
		# Der Himmel wird bei jeder Änderung neu gerechnet: in Stufen reicht
		if k == want or absf(k - _done) > 0.045:
			_apply(k)
	if _rockets.size() and k > 0.01:
		_shoot(t, cam)
