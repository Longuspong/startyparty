extends SceneTree
## Zweiter Teil von modelle.mjs: macht aus den Rohdaten fertige Szenen und Texturen in art/welt/.

const OUT := "res://art/welt/"
var solid: Material
var glass: Material

func _init() -> void:
	solid = load("res://shader/welt.tres")
	glass = load("res://shader/glas.tres")
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var dir := OS.get_cmdline_user_args()[0]
	for f in DirAccess.get_files_at(dir):
		if f == "teile.json":
			var d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(dir.path_join(f)))
			for n: String in d:
				_save(n, _node(d[n]))
		elif f.ends_with(".json"):
			_board(f.trim_prefix("brett_").trim_suffix(".json"), dir.path_join(f))
	quit()

func _mesh(m: ArrayMesh, net: Dictionary, mat: Material) -> void:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	var v := PackedVector3Array()
	var n := PackedVector3Array()
	var c := PackedColorArray()
	for k in range(0, net.pos.size(), 3):
		v.append(Vector3(net.pos[k], net.pos[k + 1], net.pos[k + 2]))
		n.append(Vector3(net.nrm[k], net.nrm[k + 1], net.nrm[k + 2]).normalized())
	for k in range(0, net.col.size(), 4):
		c.append(Color8(int(net.col[k]), int(net.col[k + 1]), int(net.col[k + 2]), int(net.col[k + 3])))
	var i := PackedInt32Array()
	# Godot zählt die Ecken andersherum
	for k in range(0, net.idx.size(), 3):
		i.append_array([int(net.idx[k]), int(net.idx[k + 2]), int(net.idx[k + 1])])
	a[Mesh.ARRAY_VERTEX] = v
	a[Mesh.ARRAY_NORMAL] = n
	a[Mesh.ARRAY_COLOR] = c
	a[Mesh.ARRAY_INDEX] = i
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a, [], {}, Mesh.ARRAY_FLAG_COMPRESS_ATTRIBUTES)
	m.surface_set_material(m.get_surface_count() - 1, mat)

func _node(d: Dictionary) -> Node3D:
	var o: Node3D
	if d.net or d.glas:
		var i := MeshInstance3D.new()
		var m := ArrayMesh.new()
		if d.net:
			_mesh(m, d.net, solid)
		if d.glas:
			_mesh(m, d.glas, glass)
		i.mesh = m
		o = i
	else:
		o = Node3D.new()
	o.name = d.name
	if d.t.size():
		var t: Array = d.t
		o.transform = Transform3D(Basis(Quaternion(t[3], t[4], t[5], t[6]).normalized()).scaled_local(Vector3(t[7], t[8], t[9])), Vector3(t[0], t[1], t[2]))
	for s: Dictionary in d.sub:
		o.add_child(_node(s))
	return o

func _own(o: Node, root: Node) -> void:
	for c in o.get_children():
		c.owner = root
		_own(c, root)

func _save(n: String, o: Node3D) -> void:
	_own(o, o)
	var p := PackedScene.new()
	p.pack(o)
	var path := OUT + n + ".scn"
	if ResourceSaver.save(p, path, ResourceSaver.FLAG_COMPRESS) != OK:
		print("FEHLER: ", path)
	var tris := 0
	for i in [o] + o.find_children("*", "MeshInstance3D", true, false):
		if i is MeshInstance3D:
			for s in i.mesh.get_surface_count():
				tris += i.mesh.surface_get_array_index_len(s) / 3
	print("%s: %d KB, %d Dreiecke" % [n, FileAccess.open(path, FileAccess.READ).get_length() / 1024, tris])
	o.free()

func _board(id: String, path: String) -> void:
	var d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	for n: String in ["deko", "weg"]:
		_save("%s_%s" % [id, n], _node(d[n]))
	_save(id + "_finale", _node(d.finale.land))
	for n: String in d.extra:
		_save("%s_%s" % [id, n], _node(d.extra[n]))
	var info: Dictionary = d.info
	info.glows = d.finale.glows
	info.swim = d.finale.swim
	# Boden: nur, was aus dem Wasser schaut, mit weichen Flächen
	var n := int(info.n)
	var step: float = info.step
	var h: Array = info.heights
	info.erase("heights")
	var v := PackedVector3Array()
	var nrm := PackedVector3Array()
	var idx := PackedInt32Array()
	var at := {}
	var y := func(x: int, z: int) -> float: return h[clampi(z, 0, n - 1) * n + clampi(x, 0, n - 1)]
	var put := func(x: int, z: int) -> int:
		var k := z * n + x
		if not at.has(k):
			at[k] = v.size()
			v.append(Vector3(x * step - info.wide / 2.0, y.call(x, z), z * step - info.wide / 2.0))
			nrm.append(Vector3(y.call(x - 1, z) - y.call(x + 1, z), 2 * step, y.call(x, z - 1) - y.call(x, z + 1)).normalized())
		return at[k]
	for z in n - 1:
		for x in n - 1:
			var q := [y.call(x, z), y.call(x + 1, z), y.call(x, z + 1), y.call(x + 1, z + 1)]
			if q.max() < -0.35:
				continue
			var a: int = put.call(x, z)
			var b: int = put.call(x + 1, z)
			var c: int = put.call(x, z + 1)
			var e: int = put.call(x + 1, z + 1)
			# Die Diagonale so, dass Kanten nicht zacken
			if absf(q[0] - q[3]) < absf(q[1] - q[2]):
				idx.append_array([a, b, e, a, e, c])
			else:
				idx.append_array([a, b, c, b, e, c])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_NORMAL] = nrm
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	ResourceSaver.save(m, OUT + id + "_boden.res", ResourceSaver.FLAG_COMPRESS)
	print("%s_boden: %d KB, %d Dreiecke" % [id, FileAccess.open(OUT + id + "_boden.res", FileAccess.READ).get_length() / 1024, idx.size() / 3])
	var raw := FileAccess.get_file_as_bytes(path.trim_suffix("json") + "rgba")
	var size := int(sqrt(raw.size() / 4.0))
	var img := Image.create_from_data(size, size, false, Image.FORMAT_RGBA8, raw)
	var far := Image.create_empty(size, size, false, Image.FORMAT_L8)
	for k in size * size:
		far.set_pixel(k % size, k / size, Color8(raw[k * 4 + 3], raw[k * 4 + 3], raw[k * 4 + 3]))
	far.resize(256, 256, Image.INTERPOLATE_BILINEAR)
	far.save_png(OUT + id + "_ufer.png")
	img.convert(Image.FORMAT_RGB8)
	img.save_webp(OUT + id + "_farbe.webp", true, 0.93)
	_import(id + "_farbe.webp", true)
	_import(id + "_ufer.png", false)
	var f := FileAccess.open(OUT + id + ".json", FileAccess.WRITE)
	f.store_string(JSON.stringify(info))

## Einstellungen fürs Einlesen: mit kleineren Stufen für die Ferne
func _import(file: String, lossy: bool) -> void:
	var path := OUT + file + ".import"
	if FileAccess.file_exists(path):
		return
	var f := FileAccess.open(path, FileAccess.WRITE)
	f.store_string("[remap]\n\nimporter=\"texture\"\ntype=\"CompressedTexture2D\"\n\n[params]\n\ncompress/mode=%d\ncompress/lossy_quality=0.88\nmipmaps/generate=%s\nprocess/fix_alpha_border=false\ndetect_3d/compress_to=0\n" % [1 if lossy else 0, "true" if lossy else "false"])
