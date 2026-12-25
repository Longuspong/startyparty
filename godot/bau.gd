class_name Bau
## Baukasten wie src/three/kit.ts in der Web-Version: ein Aufruf pro Teil, am Ende wird alles zusammen ein Netz.
## Jede Ecke trägt ihre Farbe und (alpha), wie stark sie von selbst leuchtet. Gezeichnet mit shader/bunt.gdshader.

const INK := Color("1d1b26")
const PINK := Color("ef476f")
const BLUE := Color("3a86ff")
const SUN := Color("ffd166")
const GREEN := Color("2bb673")
const VIOLET := Color("9b5de5")
const ORANGE := Color("ff8a3d")
const CONF: Array[Color] = [PINK, BLUE, SUN, GREEN, VIOLET, ORANGE]

var vs := PackedVector3Array()
var ns := PackedVector3Array()
var cs := PackedColorArray()
var ix := PackedInt32Array()

static var _geo := {}

## Teil dazu. o: rx, ry, rz (Drehung wie in three.js), sx, sy, sz, lit (eigenes Leuchten 0..1). geo kommt aus box(), cyl() …
func m(geo: Array, c: Variant, x := 0.0, y := 0.0, z := 0.0, o := {}) -> Bau:
	var b := Basis.from_euler(Vector3(o.get("rx", 0.0), o.get("ry", 0.0), o.get("rz", 0.0)), EULER_ORDER_XYZ).scaled_local(Vector3(o.get("sx", 1.0), o.get("sy", 1.0), o.get("sz", 1.0)))
	var col := Color(c) if c is String else c as Color
	return _in(geo[0], geo[1], PackedColorArray(), geo[2], Transform3D(b, Vector3(x, y, z)), Color(col, o.get("lit", 0.0)))

## Einen anderen Bau mit einsetzen
func put(b: Bau, x := 0.0, y := 0.0, z := 0.0, s := 1.0, ry := 0.0, rx := 0.0, rz := 0.0) -> Bau:
	return _in(b.vs, b.ns, b.cs, b.ix, Transform3D(Basis.from_euler(Vector3(rx, ry, rz), EULER_ORDER_XYZ).scaled_local(Vector3.ONE * s), Vector3(x, y, z)), Color.WHITE)

func _in(v: PackedVector3Array, n: PackedVector3Array, cc: PackedColorArray, i: PackedInt32Array, xf: Transform3D, c: Color) -> Bau:
	var from := vs.size()
	vs.append_array(xf * v)
	var nb := xf.basis.inverse().transposed()
	for q in n:
		ns.append((nb * q).normalized())
	if cc.size():
		cs.append_array(cc)
	else:
		var f := PackedColorArray()
		f.resize(v.size())
		f.fill(c)
		cs.append_array(f)
	var flip := xf.basis.determinant() < 0
	var out := PackedInt32Array()
	out.resize(i.size())
	for k in range(0, i.size(), 3):
		out[k] = from + i[k]
		out[k + 1] = from + i[k + (2 if flip else 1)]
		out[k + 2] = from + i[k + (1 if flip else 2)]
	ix.append_array(out)
	return self

func mesh() -> ArrayMesh:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = vs
	a[Mesh.ARRAY_NORMAL] = ns
	a[Mesh.ARRAY_COLOR] = cs
	a[Mesh.ARRAY_INDEX] = ix
	var out := ArrayMesh.new()
	if vs.size():
		out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return out

## Fertiges Teil in die Szene
func node(to: Node3D, x := 0.0, y := 0.0, z := 0.0, shadow := true, mat_: Material = null) -> MeshInstance3D:
	var i := MeshInstance3D.new()
	i.mesh = mesh()
	i.material_override = mat_ if mat_ else mat()
	i.position = Vector3(x, y, z)
	if not shadow:
		i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	if to:
		to.add_child(i)
	return i

static var _mat: ShaderMaterial
## Ein Material für alles. Nicht shader/welt.tres: Das Brett macht damit Verdecktes durchsichtig
static func mat() -> Material:
	if not _mat:
		_mat = own()
	return _mat

## Eigene Fassung des Materials: Farbe (faerben) und Leuchten (glimmen) lassen sich im Spiel ändern
static func own(c := Color.WHITE) -> ShaderMaterial:
	var q := ShaderMaterial.new()
	q.shader = Kit.code("bunt")
	q.set_shader_parameter("faerben", c)
	return q

static func one(geo: Array, c: Variant, o := {}) -> Bau:
	return Bau.new().m(geo, c, 0, 0, 0, o)

## Drehung wie in three.js (erst x, dann y, dann z)
static func turn(n: Node3D, rx: float, ry := 0.0, rz := 0.0) -> void:
	var s := n.scale
	n.basis = Basis.from_euler(Vector3(rx, ry, rz), EULER_ORDER_XYZ).scaled_local(s)

# ---------- Formen: [Ecken, Flächenrichtungen, Dreiecke] ----------

static func _keep(key: Array, make: Callable) -> Array:
	if not _geo.has(key):
		_geo[key] = _outside(make.call())
	return _geo[key]

## Dreiecke so herum, dass man sie von außen sieht
static func _outside(g: Array) -> Array:
	var v: PackedVector3Array = g[0]
	var n: PackedVector3Array = g[1]
	var i: PackedInt32Array = g[2]
	for k in range(0, i.size(), 3):
		var a := v[i[k]]
		if (v[i[k + 1]] - a).cross(v[i[k + 2]] - a).dot(n[i[k]] + n[i[k + 1]] + n[i[k + 2]]) > 0:
			var x := i[k + 1]
			i[k + 1] = i[k + 2]
			i[k + 2] = x
	return [v, n, i]

static func _of(p: Mesh) -> Array:
	var a := p.surface_get_arrays(0)
	return [a[Mesh.ARRAY_VERTEX], a[Mesh.ARRAY_NORMAL], a[Mesh.ARRAY_INDEX]]

static func box(a: float, b: float, c: float) -> Array:
	return _keep(["box", a, b, c], func() -> Array:
		var q := BoxMesh.new()
		q.size = Vector3(a, b, c)
		return _of(q))

## Kiste mit runden Kanten, für alles, was man aus der Nähe sieht
static func rbox(a: float, b: float, c: float, r := 0.06) -> Array:
	return _keep(["rbox", a, b, c, r], func() -> Array: return _of(Kit.rbox(Vector3(a, b, c), r)))

static func cyl(a: float, b: float, h: float, n := 14) -> Array:
	return _keep(["cyl", a, b, h, n], func() -> Array: return _of(Kit.cyl(a, b, h, maxi(n, 5))))

static func cone(r: float, h: float, n := 10) -> Array:
	return cyl(0.0, r, h, n)

static func ball(r: float, n := 16) -> Array:
	return _keep(["ball", r, n], func() -> Array: return _of(Kit.ball(r, n)))

## Wie IcosahedronGeometry, hier rund. d = 0: klein und kantig
static func ico(r: float, d := 1) -> Array:
	return ball(r, [7, 13, 22][mini(d, 2)])

static func dome(r: float, n := 18) -> Array:
	return _keep(["dome", r, n], func() -> Array:
		var s := SphereMesh.new()
		s.radius = r
		s.height = r
		s.is_hemisphere = true
		s.radial_segments = n
		s.rings = maxi(3, n / 4)
		return _of(s))

## Achtflächner, scharfkantig
static func gem(r: float) -> Array:
	return _keep(["gem", r], func() -> Array:
		var p := [Vector3.RIGHT, Vector3.LEFT, Vector3.UP, Vector3.DOWN, Vector3.BACK, Vector3.FORWARD]
		var tri := []
		for y in [2, 3]:
			for q: Array in [[0, 4], [4, 1], [1, 5], [5, 0]]:
				tri.append([p[y] * r, p[q[0]] * r, p[q[1]] * r])
		return flat(tri))

## Dreiecke mit harten Kanten. Die Seite nach außen findet sich vom Mittelpunkt aus
static func flat(tri: Array, mid := Vector3.ZERO) -> Array:
	var v := PackedVector3Array()
	var n := PackedVector3Array()
	var i := PackedInt32Array()
	for t: Array in tri:
		var a: Vector3 = t[0]
		var b: Vector3 = t[1]
		var c: Vector3 = t[2]
		var k := (b - a).cross(c - a).normalized()
		if k.dot((a + b + c) / 3 - mid) > 0:
			var x := b
			b = c
			c = x
		else:
			k = -k
		for q: Vector3 in [a, b, c]:
			i.append(v.size())
			v.append(q)
			n.append(k)
	return [v, n, i]

## Reifen in der xy-Ebene (wie TorusGeometry), auf Wunsch nur ein Bogen
static func torus(r: float, tube: float, seg := 8, n := 28, arc := TAU) -> Array:
	return _keep(["torus", r, tube, seg, n, arc], func() -> Array:
		var v := PackedVector3Array()
		var nn := PackedVector3Array()
		var i := PackedInt32Array()
		for a in n + 1:
			var u := a / float(n) * arc
			var d := Vector3(cos(u), sin(u), 0)
			for b in seg + 1:
				var w := b / float(seg) * TAU
				var k := d * cos(w) + Vector3(0, 0, sin(w))
				v.append(d * r + k * tube)
				nn.append(k)
		for a in n:
			for b in seg:
				var p := a * (seg + 1) + b
				var q := p + seg + 1
				i.append_array([p, p + 1, q, q, p + 1, q + 1])
		return [v, nn, i])

## Flache Scheibe oder flacher Ring in der xy-Ebene, Blick nach +z
static func plate(r1: float, r0 := 0.0, n := 36, arc := TAU, from := 0.0) -> Array:
	return _keep(["plate", r1, r0, n, arc, from], func() -> Array:
		var v := PackedVector3Array()
		var nn := PackedVector3Array()
		var i := PackedInt32Array()
		for a in n + 1:
			var u := from + a / float(n) * arc
			var d := Vector3(cos(u), sin(u), 0)
			v.append_array([d * r0, d * r1])
			nn.append_array([Vector3.BACK, Vector3.BACK])
		for a in n:
			var p := a * 2
			i.append_array([p, p + 3, p + 1, p, p + 2, p + 3])
		return [v, nn, i])

## Rechteck in der xy-Ebene, Blick nach +z
static func card(w: float, h: float) -> Array:
	return _keep(["card", w, h], func() -> Array:
		var q := QuadMesh.new()
		q.size = Vector2(w, h)
		return _of(q))

## Umriss mit etwas Dicke, von z = 0 bis depth
static func shape(pts: Array, depth := 0.04) -> Array:
	return _keep(["shape", pts, depth], func() -> Array:
		var p := PackedVector2Array()
		for q: Variant in pts:
			p.append(q if q is Vector2 else Vector2(q[0], q[1]))
		if Geometry2D.is_polygon_clockwise(p):
			p.reverse()
		var v := PackedVector3Array()
		var n := PackedVector3Array()
		var i := PackedInt32Array()
		var tri := Geometry2D.triangulate_polygon(p)
		for z: float in [depth, 0.0]:
			var from := v.size()
			for q in p:
				v.append(Vector3(q.x, q.y, z))
				n.append(Vector3.BACK if z > 0 else Vector3.FORWARD)
			for k in range(0, tri.size(), 3):
				var a := p[tri[k]]
				var ccw := (p[tri[k + 1]] - a).cross(p[tri[k + 2]] - a) > 0
				var turn_ := ccw == (z > 0)
				i.append_array([from + tri[k], from + tri[k + (2 if turn_ else 1)], from + tri[k + (1 if turn_ else 2)]])
		for k in p.size():
			var a := p[k]
			var b := p[(k + 1) % p.size()]
			var d := (b - a).normalized()
			var from := v.size()
			v.append_array([Vector3(a.x, a.y, 0), Vector3(b.x, b.y, 0), Vector3(b.x, b.y, depth), Vector3(a.x, a.y, depth)])
			for q in 4:
				n.append(Vector3(d.y, -d.x, 0))
			i.append_array([from, from + 2, from + 1, from, from + 3, from + 2])
		return [v, n, i])

static func star(r: float, inner := 0.46, depth := 0.05) -> Array:
	var p := []
	for i in 10:
		var a := PI / 2 + i * PI / 5
		var q := r * inner if i % 2 else r
		p.append(Vector2(cos(a), sin(a)) * q)
	return shape(p, depth)

static func heart(r: float, depth := 0.05) -> Array:
	var p := []
	for i in 28:
		var a := i / 28.0 * TAU
		p.append(Vector2(16 * pow(sin(a), 3), 13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a)) / 16.0 * r)
	return shape(p, depth)

## Rohr entlang von Punkten
static func tube(pts: Array, r: float, seg := 6, closed := false) -> Array:
	var v := PackedVector3Array()
	var nn := PackedVector3Array()
	var i := PackedInt32Array()
	var n := pts.size()
	var side := Vector3.ZERO
	for a in n + (1 if closed else 0):
		var p: Vector3 = pts[a % n]
		var d: Vector3 = ((pts[(a + 1) % n] if closed or a < n - 1 else p) - (pts[(a - 1 + n) % n] if closed or a > 0 else p)).normalized()
		if side == Vector3.ZERO:
			side = d.cross(Vector3.UP if absf(d.y) < 0.9 else Vector3.RIGHT).normalized()
		side = (side - d * side.dot(d)).normalized()
		var up := d.cross(side)
		for b in seg + 1:
			var w := b / float(seg) * TAU
			var k := side * cos(w) + up * sin(w)
			v.append(p + k * r)
			nn.append(k)
	for a in n - (0 if closed else 1):
		for b in seg:
			var p := a * (seg + 1) + b
			var q := p + seg + 1
			i.append_array([p, q, p + 1, q, q + 1, p + 1])
	return _outside([v, nn, i])

## Punkte auf einer weichen Linie durch p (geschlossen oder offen)
static func curve(p: Array, n: int, closed := false) -> Array:
	var out := []
	var c := p.size()
	var spans := c if closed else c - 1
	for k in n + (0 if closed else 1):
		var u := k / float(n) * spans
		var i := mini(int(u), spans - 1)
		var at := func(j: int) -> Vector3: return p[posmod(j, c)] if closed else p[clampi(j, 0, c - 1)]
		out.append((at.call(i) as Vector3).cubic_interpolate(at.call(i + 1), at.call(i - 1), at.call(i + 2), u - i))
	return out

# ---------- Fertige Kleinteile ----------

static func tree(c: Variant = Color("4fae4f")) -> Bau:
	return Bau.new().m(cyl(0.09, 0.14, 0.6, 8), "8a5a34", 0, 0.3).m(ico(0.52), c, 0, 0.95, 0, {sy = 1.05, lit = 0.1}).m(ico(0.36), c, 0.3, 0.72, 0.1, {lit = 0.1}).m(ico(0.32), c, -0.3, 0.78, 0.08, {lit = 0.1})

static func pine(snow := false, c: Variant = Color("2f7f63")) -> Bau:
	var g := Bau.new().m(cyl(0.08, 0.12, 0.35, 8), "7a4f31", 0, 0.17)
	for q: Array in [[0.55, 0.62, 0.55], [0.43, 0.56, 0.95], [0.3, 0.5, 1.32]]:
		g.m(cone(q[0], q[1], 11), c, 0, q[2])
		if snow:
			g.m(cone(q[0] * 0.72, q[1] * 0.62, 11), Color.WHITE, 0, q[2] + q[1] * 0.21, 0, {lit = 0.15})
	return g

static func duck(c: Variant = Color("fff3dc")) -> Bau:
	var g := Bau.new().m(ico(0.26), c, 0, 0.12, 0, {sz = 1.35, sy = 0.75, lit = 0.15}).m(cone(0.12, 0.26, 9), c, 0, 0.22, -0.36, {rx = -1.1}).m(ico(0.17), c, 0, 0.42, 0.26, {lit = 0.15})
	g.m(cone(0.07, 0.17, 8), ORANGE, 0, 0.4, 0.46, {rx = PI / 2})
	for k: float in [-1, 1]:
		g.m(ico(0.032, 0), INK, k * 0.1, 0.47, 0.37)
	return g

static func cloud(c: Variant = Color.WHITE) -> Bau:
	var g := Bau.new()
	for q: Array in [[-1.1, 0.0, 0.62], [-0.3, 0.3, 0.92], [0.62, 0.12, 0.76], [1.35, -0.08, 0.5]]:
		g.m(ico(q[2]), c, q[0], q[1], 0, {sy = 0.8, lit = 0.35})
	return g.m(box(2.9, 0.4, 0.7), c, 0.1, -0.34, 0, {lit = 0.35})
