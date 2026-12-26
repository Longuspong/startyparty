class_name Kit
## Kleine Werkstatt: runde Kisten, Bäume, Materialien

const INK := Color("1d1b26")
const CREAM := Color("fffbf0")
const SUN := Color("ffd166")
const COLORS: Array[Color] = [Color("ff7a2f"), Color("3fae3a"), Color("3a86ff"), Color("f0609f"), Color("a56a38"), Color("ffb800")]

static var _noise: ImageTexture
static var _boxes := {}
static var _mats := {}
## Bleibt immer im Speicher. Sonst baut Godot die Grafikprogramme in jeder Partie neu, und das hakt mitten im Spiel
static var _shaders := {}
static var _glows := {}

static func code(file: String) -> Shader:
	if not _shaders.has(file):
		_shaders[file] = load("res://shader/%s.gdshader" % file)
	return _shaders[file]

static func noise() -> ImageTexture:
	if not _noise:
		var n := FastNoiseLite.new()
		n.seed = 7
		n.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
		n.frequency = 0.03
		n.fractal_octaves = 4
		var img := n.get_seamless_image(256, 256)
		img.generate_mipmaps()
		_noise = ImageTexture.create_from_image(img)
	return _noise

static func shader(file: String) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = code(file)
	m.set_shader_parameter("noise_tex", noise())
	return m

## Eigenes Material statt des eingebauten: Das verliert auf manchen Grafiktreibern das Sonnenlicht
static func mat(c: Color, rough := 0.75, metal := 0.0) -> ShaderMaterial:
	var key := [c, rough, metal]
	if not _mats.has(key):
		_mats[key] = toy(c, rough, metal)
	return _mats[key]

static func toy(c: Color, rough := 0.75, metal := 0.0, by_corner := false, open := false) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = code("toy_open" if open else "toy")
	m.set_shader_parameter("tint", c)
	m.set_shader_parameter("rough", rough)
	m.set_shader_parameter("metal", metal)
	m.set_shader_parameter("by_corner", by_corner)
	return m

static var _figs := {}
static var _fig_mat: ShaderMaterial

## Figur aus StartyParty. Ihre zehn Einzelteile werden zu einem Netz mit Farben je Ecke, sonst zeichnet das Handy jedes Teil einzeln
static func figure(file: String) -> MeshInstance3D:
	if not _fig_mat:
		_fig_mat = ShaderMaterial.new()
		_fig_mat.shader = code("fig")
	if not _figs.has(file):
		_figs[file] = _melt(load("res://art/%s.glb" % file).instantiate())
	var f := MeshInstance3D.new()
	f.mesh = _figs[file]
	f.material_override = _fig_mat
	return f

static func _melt(root: Node3D) -> ArrayMesh:
	var vs := PackedVector3Array()
	var ns := PackedVector3Array()
	var cs := PackedColorArray()
	var ix := PackedInt32Array()
	for i: MeshInstance3D in root.find_children("*", "MeshInstance3D", true, false):
		var xf := i.transform
		var up := i.get_parent()
		while up != root and up is Node3D:
			xf = (up as Node3D).transform * xf
			up = up.get_parent()
		var nb := xf.basis.inverse().transposed()
		var flip := xf.basis.determinant() < 0
		for k in i.mesh.get_surface_count():
			var arr := i.mesh.surface_get_arrays(k)
			var m := i.get_active_material(k) as BaseMaterial3D
			var c := m.albedo_color if m else Color.WHITE
			var own: Variant = arr[Mesh.ARRAY_COLOR] if m and m.vertex_color_use_as_albedo else null
			var from := vs.size()
			for q in arr[Mesh.ARRAY_VERTEX].size():
				vs.append(xf * arr[Mesh.ARRAY_VERTEX][q])
				ns.append((nb * arr[Mesh.ARRAY_NORMAL][q]).normalized())
				cs.append((c.srgb_to_linear() * own[q]).linear_to_srgb() if own else c)
			var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
			for t in range(0, idx.size(), 3):
				for q: int in ([0, 2, 1] if flip else [0, 1, 2]):
					ix.append(from + idx[t + q])
	root.free()
	var all := []
	all.resize(Mesh.ARRAY_MAX)
	all[Mesh.ARRAY_VERTEX] = vs
	all[Mesh.ARRAY_NORMAL] = ns
	all[Mesh.ARRAY_COLOR] = cs
	all[Mesh.ARRAY_INDEX] = ix
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, all)
	return mesh

## Kiste mit runden Kanten
static func rbox(size: Vector3, r := 0.06) -> ArrayMesh:
	var key := [size, r]
	if _boxes.has(key):
		return _boxes[key]
	r = minf(r, minf(size.x, minf(size.y, size.z)) * 0.499)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var inner := size * 0.5 - Vector3.ONE * r
	const N := 6
	var steps: Array[float] = [-1.0, -0.5, -0.01, 0.01, 0.5, 1.0]
	var base := 0
	for axis in 3:
		for side: float in [-1.0, 1.0]:
			for i in N:
				for j in N:
					var q := Vector3.ZERO
					q[axis] = side
					q[(axis + 1) % 3] = steps[i]
					q[(axis + 2) % 3] = steps[j]
					# Ecken liegen auf einer Kugel, die Flächen dazwischen bleiben eben
					var n := q.normalized()
					st.set_normal(n)
					st.set_uv(Vector2(i, j) / (N - 1.0))
					st.add_vertex(Vector3(signf(q.x) * inner.x, signf(q.y) * inner.y, signf(q.z) * inner.z) + n * r)
			for i in N - 1:
				for j in N - 1:
					var a := base + i * N + j
					# Godot zeichnet eine Fläche nur von der Seite, von der ihre Ecken im Uhrzeigersinn liegen
					var quad := [a, a + N, a + 1, a + 1, a + N, a + N + 1]
					if side > 0:
						quad = [a, a + 1, a + N, a + 1, a + N + 1, a + N]
					for v: int in quad:
						st.add_index(v)
			base += N * N
	var m := st.commit()
	_boxes[key] = m
	return m

static func add(to: Node3D, mesh: Mesh, m: Material, at := Vector3.ZERO, rot := Vector3.ZERO, sc := Vector3.ONE) -> MeshInstance3D:
	var i := MeshInstance3D.new()
	i.mesh = mesh
	i.material_override = m
	i.position = at
	i.rotation = rot
	i.scale = sc
	to.add_child(i)
	return i

static func ball(r: float, seg := 24, rings := 0) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2
	s.radial_segments = seg
	s.rings = rings if rings else maxi(4, seg >> 1)
	return s

static func cyl(top: float, bottom: float, h: float, seg := 24, rings := 0) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = top
	c.bottom_radius = bottom
	c.height = h
	c.radial_segments = seg
	c.rings = rings
	return c

## Mehrere Formen zu einem Netz mit Farben je Ecke (alpha = wie blättrig)
class Blob:
	var st := SurfaceTool.new()
	func _init() -> void:
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
	func put(mesh: PrimitiveMesh, xf: Transform3D, c: Color, lump := 0.0, sd := 0) -> void:
		var arr := mesh.get_mesh_arrays()
		var vs: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var ns: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
		var ix: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		var nb := xf.basis.inverse().transposed()
		var low := INF
		var high := -INF
		for v in vs:
			low = minf(low, v.y)
			high = maxf(high, v.y)
		for i in ix:
			var v := vs[i]
			var n := ns[i]
			if lump > 0:
				var f := sin(v.x * 7.0 + sd) * sin(v.y * 6.0 + sd * 1.7) * sin(v.z * 8.0 + sd * 0.6)
				v += n * f * lump
			var t := (v.y - low) / maxf(0.001, high - low)
			var cc := c.darkened(0.34 * (1.0 - t)).lightened(0.10 * t) if c.a > 0.5 else c.darkened(0.25 * (1.0 - t))
			cc.a = c.a
			st.set_color(cc)
			st.set_normal((nb * n).normalized())
			st.add_vertex(xf * v)
	func done() -> ArrayMesh:
		st.index()
		return st.commit()

static func at(p: Vector3, s := Vector3.ONE, rot := Vector3.ZERO) -> Transform3D:
	return Transform3D(Basis.from_euler(rot).scaled_local(s), p)

static func leafy(c: Color) -> Color:
	return Color(c, 1.0)

static func plain(c: Color) -> Color:
	return Color(c, 0.0)

static func tree(rng: RandomNumberGenerator) -> ArrayMesh:
	var b := Blob.new()
	b.put(cyl(0.11, 0.17, 0.95, 10), at(Vector3(0, 0.42, 0)), plain(Color("8a5a36")))
	var greens := [Color("3f9d56"), Color("4fb35f"), Color("67c265"), Color("2f8a52")]
	var g: Color = greens[rng.randi() % 4]
	b.put(ball(0.72, 15, 7), at(Vector3(0, 1.35, 0), Vector3(1.0, 0.92, 1.0)), leafy(g), 0.09, rng.randi() % 9)
	for i in 4:
		var a := i * TAU / 4.0 + rng.randf() * 0.8
		var r := rng.randf_range(0.36, 0.5)
		b.put(ball(r, 11, 5), at(Vector3(cos(a) * 0.5, 1.15 + rng.randf() * 0.55, sin(a) * 0.5)), leafy(g.lightened(rng.randf() * 0.14)), 0.06, i)
	return b.done()

static func pine(rng: RandomNumberGenerator) -> ArrayMesh:
	var b := Blob.new()
	b.put(cyl(0.09, 0.13, 0.6, 8), at(Vector3(0, 0.25, 0)), plain(Color("7a4f30")))
	var g := Color("2c8060").lightened(rng.randf() * 0.12)
	for i in 4:
		var r := 0.68 - i * 0.15
		b.put(cyl(r * 0.18, r, 0.62, 14, 2), at(Vector3(0, 0.72 + i * 0.36, 0)), leafy(g.lightened(i * 0.05)), 0.05, i + rng.randi() % 5)
	return b.done()

static func bush(rng: RandomNumberGenerator) -> ArrayMesh:
	var b := Blob.new()
	var g := Color("49a84f").lightened(rng.randf() * 0.12)
	for i in 4:
		var a := i * TAU / 4.0
		b.put(ball(rng.randf_range(0.2, 0.3), 10, 5), at(Vector3(cos(a) * 0.2, 0.16, sin(a) * 0.2)), leafy(g.lightened(rng.randf() * 0.1)), 0.035, i)
	if rng.randf() < 0.6:
		var c: Color = [Color("ff8fab"), Color("ffffff"), Color("ffd166")][rng.randi() % 3]
		for i in 7:
			var a := rng.randf() * TAU
			b.put(ball(0.045, 5, 2), at(Vector3(cos(a) * 0.3, 0.28 + rng.randf() * 0.1, sin(a) * 0.3)), plain(c))
	return b.done()

static func flower(c: Color) -> ArrayMesh:
	var b := Blob.new()
	b.put(cyl(0.012, 0.016, 0.24, 5), at(Vector3(0, 0.12, 0)), leafy(Color("3f9d56")))
	for i in 5:
		var a := i * TAU / 5.0
		b.put(ball(0.045, 6, 2), at(Vector3(cos(a) * 0.055, 0.25, sin(a) * 0.055), Vector3(1, 0.45, 1)), plain(c))
	b.put(ball(0.034, 6, 2), at(Vector3(0, 0.27, 0)), plain(Color("ffc928")))
	return b.done()

static func rock(rng: RandomNumberGenerator) -> ArrayMesh:
	var b := Blob.new()
	b.put(ball(0.34, 12), at(Vector3(0, 0.08, 0), Vector3(1.2, 0.75, 0.95), Vector3(0, rng.randf() * 6, 0)), plain(Color("a9aeb8")), 0.09, rng.randi() % 9)
	b.put(ball(0.2, 10), at(Vector3(0.32, 0.03, 0.1), Vector3(1, 0.8, 1)), plain(Color("969ca8")), 0.05, 3)
	return b.done()

static func tuft() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 4:
		var a := i * TAU / 4.0 + 0.4
		var d := Vector3(cos(a), 0, sin(a))
		var s := Vector3(-d.z, 0, d.x) * 0.018
		var o := d * 0.035
		var h := 0.16 + 0.05 * (i % 3)
		var mid := o + d * 0.02 + Vector3.UP * h * 0.55
		var tip := o + d * 0.07 + Vector3.UP * h
		for t in [[o - s, 0.0], [o + s, 0.0], [mid + s * 0.8, 0.55], [o - s, 0.0], [mid + s * 0.8, 0.55], [mid - s * 0.8, 0.55], [mid - s * 0.8, 0.55], [mid + s * 0.8, 0.55], [tip, 1.0]]:
			st.set_normal(Vector3.UP)
			st.set_uv(Vector2(0.5, t[1]))
			st.add_vertex(t[0])
	return st.commit()

## Band hinter etwas Schnellem her
class Ribbon extends MeshInstance3D:
	var pts: Array[Vector3] = []
	var tint := Color.WHITE
	var width := 0.12
	var keep := 14
	func _init(c: Color, w: float, n: int) -> void:
		tint = c
		width = w
		keep = n
		mesh = ImmediateMesh.new()
		material_override = Kit.glow(Color.WHITE, true)
		cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	func push(p: Vector3) -> void:
		pts.append(p)
		if pts.size() > keep:
			pts.pop_front()
		draw()
	func draw() -> void:
		var im: ImmediateMesh = mesh
		im.clear_surfaces()
		if pts.size() < 3 or pts[0].distance_to(pts[-1]) < 0.02:
			return
		im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
		for i in pts.size():
			var d := pts[mini(i + 1, pts.size() - 1)] - pts[maxi(0, i - 1)]
			d.y = 0
			var s := Vector3(-d.z, 0, d.x).normalized()
			var u := i / float(pts.size() - 1)
			for q: float in [-1.0, 1.0]:
				im.surface_set_color(Color(tint, tint.a * u * u))
				im.surface_add_vertex(pts[i] + s * q * width * (0.25 + 0.75 * u))
		im.surface_end()

## Leuchtende Farbe ohne Licht und Schatten
static func glow(c: Color, by_corner := false, on_top := false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = c
	m.vertex_color_use_as_albedo = by_corner
	m.vertex_color_is_srgb = by_corner
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.no_depth_test = on_top
	if not _glows.has([by_corner, on_top]):
		_glows[[by_corner, on_top]] = m
	return m

static func ring(r: float, thick: float, m: Material) -> MeshInstance3D:
	var i := MeshInstance3D.new()
	var t := TorusMesh.new()
	t.inner_radius = r - thick
	t.outer_radius = r + thick
	t.rings = 48
	t.ring_segments = 6
	i.mesh = t
	i.material_override = m
	i.scale.y = 0.4
	i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return i

static func multi(to: Node3D, mesh: Mesh, m: Material, list: Array, shadow := true) -> void:
	if list.is_empty():
		return
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = list.size()
	for k in list.size():
		mm.set_instance_transform(k, list[k])
	var i := MultiMeshInstance3D.new()
	i.multimesh = mm
	i.material_override = m
	i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	to.add_child(i)
