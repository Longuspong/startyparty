extends SoloGame
## Minigolf: Alle spielen gleichzeitig dieselben drei Bahnen, schräg von oben gesehen.
## Zurückziehen wie eine Schleuder, loslassen = Schlag. Die Bälle der anderen rollen mit, ohne zu stören.

const GAP := 14.0
## Blickwinkel: flach genug, dass man Hindernisse von vorn sieht
const PITCH := 50.0
const SHOW := 2.3
const DOTS := 16
var holes: Array = []
var golfers := {}
# Eigenes Spiel
var h := 0
var s := 0
var strokes: Array = []
var ball: Bahnen.Ball
var last: Array = [0.0, 0.0]
## Pause nach Loch oder Wasser: bis dahin keine Eingabe
var wait := 0.0
var after := Callable()
var sink := -1.0
## So lange steckt der Ball noch im Rohr
var tube := 0.0
var lip := false
var hidden_ := false
var ready_ := false
var sim_t := 0.0
# Zielen
var grip := -1
var from := Vector2.ZERO
var to := Vector2.ZERO
var pw := 0.0
var ang := 0.0
# Szene
var balls := {}
var ring: MeshInstance3D
var hero: Node3D
var dots: Array = []
var dot_mat: StandardMaterial3D
var spinners: Array = []
var mills: Array = []
var belts: Array = []
var pipes := {}
var ponds := {}
var ducks: Array = []
var flags: Array = []
var view: Array = [null, null, null]
var pull: Pull
var card: Control
var hello := false

## Das Gummi vom Finger zurück zum Ansatzpunkt
class Pull extends Control:
	var g: Game
	func _draw() -> void:
		if g.grip < 0:
			return
		draw_line(g.from, g.to, Color(1, 1, 1, 0.55), 8, true)
		draw_circle(g.from, 34, Color(1, 1, 1, 0.3))
		draw_arc(g.from, 34, 0, TAU, 40, Color(1, 1, 1, 0.9), 5, true)
		draw_circle(g.to, 24, Color("ff8f5a") if g.pw > 0.8 else Kit.SUN)

static func trace(d: String, sd: int, id: String) -> Dictionary:
	var g := Bahnen.Spieler.new(d, sd, id, Bahnen.course(sd))
	while g.more():
		pass
	return g.tr

## Hier planen die Bots nebenbei weiter, statt vor dem Start alles auf einmal
func bot(id: int) -> Dictionary:
	if not golfers.has(id):
		golfers[id] = Bahnen.Spieler.new(diff(id), Net.game_seed, str(id), holes if holes.size() else Bahnen.course(Net.game_seed))
	return golfers[id].tr

func _plan(t: float) -> void:
	var until := Time.get_ticks_usec() + 5000
	var busy := golfers.values().filter(func(g: Bahnen.Spieler) -> bool: return g.tr.fin == INF)
	while busy.size():
		busy.sort_custom(func(a: Bahnen.Spieler, b: Bahnen.Spieler) -> bool: return a.t < b.t)
		var g: Bahnen.Spieler = busy[0]
		# Wer schon hinter der Uhr liegt, darf länger rechnen
		if Time.get_ticks_usec() > until + (30000 if g.t < t + 0.2 else 0) and t < dur():
			return
		if not g.more():
			busy.erase(g)

func _at(k: int, x: float, y: float, z: float) -> Vector3:
	return Vector3(k * GAP + x, y, z)
## Auf der Bahn, egal auf welcher Ebene
func _on(k: int, x: float, up: float, z: float) -> Vector3:
	return _at(k, x, holes[k].level(x, z) + up, z)

# ---------- Szene ----------

func build() -> void:
	holes = Bahnen.course(Net.game_seed)
	ball = holes[0].put(holes[0].d.tee)
	last = holes[0].d.tee
	super()

func scene() -> void:
	main.world("wiese")
	Kulisse.ground(self, "wiese", -0.12)
	for k in holes.size():
		_hole(k)
	var me_ := plays
	for id: int in ids:
		var b := Node3D.new()
		add_child(b)
		var mine := me_ and id == me
		Bau.one(Bau.ball(Bahnen.BALL * (1.0 if mine else 1.3), 18), Color.WHITE if mine else tint(id), {lit = 0.2}).node(b)
		if not mine:
			hang(b, tag(id, 0.0045), Vector3(0, 0.5, 0))
		balls[id] = {g = b, h = 0, at = Vector2.ZERO, y = 0.0}
	ring = mark(me if plays else ids[0], 0.21, 0.016)
	ring.visible = plays
	if plays:
		hero = Node3D.new()
		add_child(hero)
		hang(hero, fig(me, 0.46))
		Bau.new().m(Bau.cyl(0.012, 0.012, 0.5, 6), "9aa0b5", 0, 0.25).m(Bau.rbox(0.12, 0.04, 0.05, 0.015), "5b5f73").node(hero.get_child(0), 0.12, 0, 0.18).rotation.x = 0.4
		pull = Pull.new()
		pull.g = self
		overlay(pull)
		main.say("Zieh zurück wie eine Schleuder und lass los!", 5.0)
	dot_mat = StandardMaterial3D.new()
	dot_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	dot_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	dot_mat.no_depth_test = true
	var one := SphereMesh.new()
	one.radius = 0.05
	one.height = 0.1
	one.radial_segments = 12
	one.rings = 6
	for i in DOTS:
		var d := Kit.add(self, one, dot_mat)
		d.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		d.visible = false
		dots.append(d)

## Fläche ohne die Wasserbecken, in Rechtecke zerlegt (alle Kanten liegen gerade)
static func around(wet: Array, xs: Array, zs: Array, keep: Callable) -> Array:
	var cut := func(v: Array) -> Array:
		var o := []
		for q: float in v:
			if not o.has(q):
				o.append(q)
		o.sort()
		return o
	var xx: Array = cut.call(xs + wet.map(func(r_: Array) -> float: return r_[0]) + wet.map(func(r_: Array) -> float: return r_[2]))
	var zz: Array = cut.call(zs + wet.map(func(r_: Array) -> float: return r_[1]) + wet.map(func(r_: Array) -> float: return r_[3]))
	var out := []
	for j in zz.size() - 1:
		var row := []
		for i in xx.size() - 1:
			var x: float = (xx[i] + xx[i + 1]) / 2
			var z: float = (zz[j] + zz[j + 1]) / 2
			if not keep.call(x, z) or wet.any(func(r_: Array) -> bool: return Bahnen.Hole.in_rect(r_, x, z)):
				row = []
			elif row.size():
				row[2] = xx[i + 1]
			else:
				row = [xx[i], zz[j], xx[i + 1], zz[j + 1]]
				out.append(row)
	return out

func _hole(k: int) -> void:
	var o: Bahnen.Hole = holes[k]
	var g := Node3D.new()
	g.position.x = k * GAP
	add_child(g)
	var b := Bau.new()
	var felt := "3fae5b" if k % 2 else "37a352"
	for q: Array in around(o.water, o.poly.map(func(p: Array) -> float: return p[0]), o.poly.map(func(p: Array) -> float: return p[1]), o.inside):
		b.m(Bau.box(q[2] - q[0], 0.2, q[3] - q[1]), felt, (q[0] + q[2]) / 2, -0.1, (q[1] + q[3]) / 2)
	_hills(o, b)
	for w: Array in o.walls:
		if o.hills.size() and w[0] == w[2]:
			_slanted(o, b, w)
			continue
		var a := Vector2(w[0], w[1])
		var e := Vector2(w[2], w[3])
		var l := a.distance_to(e)
		var m := (a + e) / 2
		# Bande direkt vor einem Teich: niedriger, sonst verdeckt sie das Wasser
		var low: bool = w[1] == w[3] and o.water.any(func(q: Array) -> bool: return q[3] == w[1] and q[2] > minf(w[0], w[2]) and q[0] < maxf(w[0], w[2]))
		var top := 0.08 if low else 0.22
		var up := maxf(o.level(m.x, clampf(m.y - 0.05, -8.39, 8.39)), o.level(m.x, m.y + 0.05)) if o.hills.size() else 0.0
		var ry := -(e - a).angle()
		b.m(Bau.box(l + 0.12, top, 0.12), "a8743f", m.x, up + top / 2, m.y, {ry = ry}).m(Bau.rbox(l + 0.14, 0.045, 0.16, 0.02), "d9a066", m.x, up + top + 0.01, m.y, {ry = ry, lit = 0.1})
	var ground := b
	for p: Array in o.bumpers:
		var q: float = p[2]
		b = Bau.new()
		b.m(Bau.cyl(q * 0.95, q, 0.2, 22), "f3eee2", p[0], 0.1, p[1]).m(Bau.dome(q * 1.05, 24), "ef476f", p[0], 0.18, p[1], {sy = 0.7, lit = 0.12})
		for i in 5:
			var a := i * TAU / 5
			b.m(Bau.ball(q * 0.17, 10), "ffffff", p[0] + cos(a) * q * 0.6, 0.18 + q * 0.58, p[1] + sin(a) * q * 0.6, {sy = 0.6, lit = 0.2})
		b.m(Bau.ball(q * 0.2, 10), "ffffff", p[0], 0.18 + q * 0.72, p[1], {sy = 0.5, lit = 0.2})
		ground.put(b, 0, o.level(p[0], p[1]))
	b = ground
	var rs := Rng.new(k * 77 + 5)
	for q: Array in o.sand:
		var w: float = q[2] - q[0]
		var d: float = q[3] - q[1]
		var up := o.level((q[0] + q[2]) / 2, (q[1] + q[3]) / 2)
		b.m(Bau.box(w, 0.03, d), "c9a24e", (q[0] + q[2]) / 2, up, (q[1] + q[3]) / 2).m(Bau.box(maxf(0.05, w - 0.08), 0.03, maxf(0.05, d - 0.08)), "f9e09a", (q[0] + q[2]) / 2, up + 0.008, (q[1] + q[3]) / 2, {lit = 0.1})
		for i in roundi(w * d * 26):
			b.m(Bau.box(0.035, 0.01, 0.035), "e0bd62" if i % 3 else "fff3c4", q[0] + 0.06 + rs.next() * (w - 0.12), up + 0.025, q[1] + 0.06 + rs.next() * (d - 0.12))
	# Abschlag, Loch und Nummer
	var tee: Array = o.d.tee
	var high := o.level(o.cup[0], o.cup[1])
	b.m(Bau.rbox(0.5, 0.02, 0.3, 0.01), "e8f6ff", tee[0], 0.0, tee[1]).m(Bau.cyl(Bahnen.CUP + 0.035, Bahnen.CUP + 0.035, 0.01, 28), "d8f0dc", o.cup[0], high + 0.012, o.cup[1]).m(Bau.cyl(Bahnen.CUP, Bahnen.CUP, 0.012, 28), "1d1b26", o.cup[0], high + 0.014, o.cup[1])
	var sign_ := maxf(tee[0] - 0.95, o.box().position.x + 0.32)
	b.m(Bau.cyl(0.03, 0.03, 0.42, 8), "8a5a33", sign_, 0.2, tee[1] + 0.62).m(Bau.cyl(0.21, 0.21, 0.06, 22), "ffd166", sign_, 0.45, tee[1] + 0.66, {rx = PI / 2 - 0.5, lit = 0.2})
	var n := Label3D.new()
	n.text = str(k + 1)
	n.font = Ui.head
	n.font_size = 64
	n.outline_size = 0
	n.modulate = Kit.INK
	n.pixel_size = 0.0046
	n.position = Vector3(sign_, 0.48, tee[1] + 0.7)
	n.rotation.x = -0.5
	g.add_child(n)
	# Bäume, Zelte und Blumen nur neben der Bahn
	var box := o.box()
	for i in 16:
		var side := 1 if i % 2 else -1
		var tent := i % 5 == 2
		var x := (box.end.x if side > 0 else box.position.x) + side * (2.3 if tent else 1.05 + rs.next() * 2.2)
		var z := box.position.y - 1.5 + ((i + rs.next() * 0.6) / 16) * (box.size.y + 3)
		if tent:
			b.m(Bau.cyl(0.76, 0.82, 0.85, 12), "fff6e6", x, 0.3, z).m(Bau.cone(1.0, 0.85, 12), [Bau.PINK, Bau.BLUE, Bau.SUN][i % 3], x, 1.15, z, {lit = 0.1}).m(Bau.ball(0.08, 8), "ffd166", x, 1.62, z)
		else:
			b.put(Bau.tree(Color("3f9d56") if i % 3 else Color("5bb75b")), x, -0.12, z, 0.8 + rs.next() * 0.35)
	for i in 40:
		var at := Vector2(box.position.x - 3.5 + rs.next() * (box.size.x + 7), box.position.y - 3 + rs.next() * (box.size.y + 6.5))
		if not box.grow(0.4).has_point(at):
			b.m(Bau.cone(0.02, 0.16, 5), "4fae4f", at.x, -0.06, at.y).m(Bau.ico(0.05), ["ffffff", "ffd166", "ff8fb1", "9b5de5"][i % 4], at.x, 0.04, at.y, {lit = 0.3})
	b.node(g)
	var flag := Bau.new().m(Bau.cyl(0.02, 0.02, 1.1, 8), "ffffff", 0, 0.55).m(Bau.rbox(0.36, 0.22, 0.03, 0.012), "ef476f", 0.19, 0.98, 0, {lit = 0.3}).node(g, o.cup[0], high, o.cup[1])
	flags.append(flag)
	if o.water.size():
		_pond(k, o, g)
	if o.mill.size():
		_mill(k, o.mill, g)
	if o.spinner.size():
		var q: Array = o.spinner
		Bau.new().m(Bau.cyl(0.09, 0.12, 0.5, 14), "5b4a8a", 0, 0.25).m(Bau.ball(0.11, 14), "ffd166", 0, 0.52, 0, {lit = 0.2}).node(g, q[0], 0, q[1])
		spinners.append([Bau.one(Bau.rbox(q[2] * 2, 0.15, 0.13, 0.05), "9b5de5", {lit = 0.15}).node(g, q[0], 0.12, q[1]), q])
	if o.belt.size():
		_belt(o.belt, g)
	if o.pipe.size():
		_pipe(k, o.pipe, g)

## Ebenen, Rampen und der Vulkan. Je höher, desto heller der Filz; eine Schanze ist orange
func _hills(o: Bahnen.Hole, b: Bau) -> void:
	for q: Array in o.hills:
		var w: float = q[2] - q[0]
		var l: float = q[3] - q[1]
		var x: float = (q[0] + q[2]) / 2
		var z: float = (q[1] + q[3]) / 2
		var ramp: bool = q[4] != q[5]
		var jump: bool = ramp and o.level(x, q[1] - 0.05) < q[4] - 0.1
		b.m(Bau.shape([[q[1], -0.1], [q[1], q[4] - 0.012], [q[3], q[5] - 0.012], [q[3], -0.1]], w), "b5763c" if jump else "a9794a", q[2], 0, 0, {ry = -PI / 2})
		var tilt := atan2(q[4] - q[5], l)
		var felt := Color("ff9a4d") if jump else Color("37a352").lerp(Color("a4e07c"), minf(1, (q[4] + q[5]) * 0.75))
		b.m(Bau.box(w, 0.024, l / cos(tilt)), felt, x, (q[4] + q[5]) / 2 - 0.012, z, {rx = tilt, lit = 0.05})
		if ramp:
			for k: int in [-1, 1]:
				b.m(Bau.box(0.05, 0.03, l / cos(tilt)), "fff3c4" if jump else "e4ffc9", x + k * (w / 2 - 0.025), (q[4] + q[5]) / 2 - 0.008, z, {rx = tilt, lit = 0.2})
			# Pfeile zeigen bergauf
			var n := maxi(2, roundi(l / 0.42))
			for i in n:
				var u := (i + 0.5) / n
				for k: int in [-1, 1]:
					b.m(Bau.box(minf(w * 0.4, 0.42), 0.012, 0.09), "fff3c4" if jump else "e4ffc9", x + k * minf(w * 0.4, 0.42) * 0.34, lerpf(q[4], q[5], u) + 0.006, q[1] + l * u, {ry = k * -0.7, rx = tilt, lit = 0.25})
		else:
			b.m(Bau.box(w, 0.012, 0.05), "e4ffc9", x, q[5] + 0.003, q[3] - 0.025, {lit = 0.2})
	if o.cone.size():
		var q: Array = o.cone
		b.m(Bau.cyl(q[2], q[3], q[4], 48), "8f6a4c", q[0], q[4] / 2, q[1]).m(Bau.cyl(q[2] + 0.015, q[2] + 0.05, 0.03, 40), "ff8a3c", q[0], q[4] - 0.012, q[1], {lit = 0.35}).m(Bau.cyl(q[2] - 0.05, q[2] - 0.05, 0.014, 40), "6b4b38", q[0], q[4] + 0.002, q[1])
		# Lava läuft herunter
		var fall := atan2(q[4], q[3] - q[2])
		for i in 7:
			var a := i * TAU / 7 + 0.35
			var long: float = (q[3] - q[2]) * [0.55, 0.9, 0.4, 0.7, 0.85, 0.5, 0.75][i]
			var far: float = q[2] + long / 2
			var s_ := Bau.new().m(Bau.rbox(0.15 + 0.05 * (i % 3), 0.03, long / cos(fall), 0.014), "ff7a2f", 0, 0, 0, {rx = fall, lit = 0.4})
			b.put(s_, q[0] + sin(a) * far, q[4] * (1 - (far - q[2]) / (q[3] - q[2])) + 0.002, q[1] + cos(a) * far, 1.0, a)

## Bande entlang der Bahn, die mit den Rampen steigt
func _slanted(o: Bahnen.Hole, b: Bau, w: Array) -> void:
	var from := minf(w[1], w[3])
	var to_ := maxf(w[1], w[3])
	var x: float = w[0]
	var in_ := x - signf(x) * 0.05
	var cut := [from, to_]
	for q: Array in o.hills:
		for z: float in [q[1], q[3]]:
			if z > from and z < to_ and not z in cut:
				cut.append(z)
	cut.sort()
	for i in cut.size() - 1:
		var l: float = cut[i + 1] - cut[i]
		var y0 := o.level(in_, cut[i] + 0.01)
		var y1 := o.level(in_, cut[i + 1] - 0.01)
		var tilt := atan2(y0 - y1, l)
		var z: float = (cut[i] + cut[i + 1]) / 2
		b.m(Bau.shape([[cut[i] - 0.06, -0.1], [cut[i] - 0.06, y0 + 0.22], [cut[i + 1] + 0.06, y1 + 0.22], [cut[i + 1] + 0.06, -0.1]], 0.12), "a8743f", x + 0.06, 0, 0, {ry = -PI / 2})
		b.m(Bau.rbox(0.16, 0.045, l / cos(tilt) + 0.14, 0.02), "d9a066", x, (y0 + y1) / 2 + 0.23, z, {rx = tilt, lit = 0.1})

func _pond(k: int, o: Bahnen.Hole, g: Node3D) -> void:
	# Uferstücke: Beckenränder, hinter denen kein Wasser mehr kommt
	var edge := []
	var wet := func(x: float, z: float) -> bool: return o.water.any(func(q: Array) -> bool: return x > q[0] and x < q[2] and z > q[1] and z < q[3])
	for q: Array in o.water:
		for x: float in [q[0], q[2]]:
			if not wet.call(x + (-0.01 if x == q[0] else 0.01), (q[1] + q[3]) / 2):
				edge.append([x, q[1], x, q[3]])
		for z: float in [q[1], q[3]]:
			if not wet.call((q[0] + q[2]) / 2, z + (-0.01 if z == q[1] else 0.01)):
				edge.append([q[0], z, q[2], z])
	var bank := Bau.new()
	for q: Array in edge:
		bank.m(Bau.box(q[2] - q[0] + 0.05, 0.2, q[3] - q[1] + 0.05), "a5713f", (q[0] + q[2]) / 2, -0.115, (q[1] + q[3]) / 2)
	bank.node(g)
	var v := PackedVector3Array()
	var uv := PackedVector2Array()
	var ix := PackedInt32Array()
	for q: Array in o.water:
		var nx := ceili((q[2] - q[0]) / 0.1)
		var nz := ceili((q[3] - q[1]) / 0.1)
		var first := v.size()
		for j in nz + 1:
			for i in nx + 1:
				var p := Vector2(lerpf(q[0], q[2], i / float(nx)), lerpf(q[1], q[3], j / float(nz)))
				var shore := INF
				for e: Array in edge:
					shore = minf(shore, p.distance_to(p.clamp(Vector2(e[0], e[1]), Vector2(e[2], e[3]))))
				v.append(Vector3(p.x, 0, p.y))
				uv.append(Vector2(shore - 0.025, 0))
				if i < nx and j < nz:
					var c := first + j * (nx + 1) + i
					ix.append_array([c, c + 1, c + nx + 1, c + 1, c + nx + 2, c + nx + 1])
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = v
	a[Mesh.ARRAY_TEX_UV] = uv
	a[Mesh.ARRAY_INDEX] = ix
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	var look_ := Kit.shader("teich")
	Kit.add(g, m, look_, Vector3(0, -0.07, 0)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ponds[k] = [look_, -1.0]
	for q: Array in o.water:
		if minf(q[2] - q[0], q[3] - q[1]) >= 0.5:
			var d := Bau.duck(Color("ffd166")).node(g, (q[0] + q[2]) / 2, -0.07, (q[1] + q[3]) / 2)
			d.scale = Vector3.ONE * 0.55
			ducks.append(d)

const LOW := 0.3
func _mill(k: int, m: Array, g: Node3D) -> void:
	var front: float = m[1] + m[3] / 2
	var side: float = (m[2] - m[4]) / 2
	# Unten die Mauern, oben alles, was die Sicht versperrt: Das klappt weg, solange der Ball darin oder dahinter ist
	var b := Bau.new()
	var top := Bau.new()
	for q: int in [-1, 1]:
		var x: float = m[0] + q * (m[4] / 2 + side / 2)
		b.m(Bau.box(side, LOW, m[3]), "f4ead8", x, LOW / 2, m[1]).m(Bau.box(0.08, LOW, 0.06), "8a5a33", m[0] + q * (m[4] / 2 + 0.04), LOW / 2, front + 0.02).m(Bau.box(side - 0.02, 0.012, m[3] - 0.02), "e3d3b4", x, LOW, m[1])
		top.m(Bau.box(side, 1 - LOW, m[3]), "f4ead8", x, (1 - LOW) / 2, m[1]).m(Bau.box(0.08, 0.66 - LOW, 0.06), "8a5a33", m[0] + q * (m[4] / 2 + 0.04), (0.66 - LOW) / 2, front + 0.02)
		top.m(Bau.rbox(0.34, 0.3, 0.04, 0.015), "8a5a33", m[0] + q * (m[4] / 2 + side * 0.62), 0.52 - LOW, front).m(Bau.box(0.26, 0.22, 0.05), "6fb7dc", m[0] + q * (m[4] / 2 + side * 0.62), 0.52 - LOW, front + 0.003, {lit = 0.2})
	b.m(Bau.box(m[4], 0.01, m[3]), "1d4a2b", m[0], 0.003, m[1])
	top.m(Bau.box(m[4] + 0.02, 0.34, m[3]), "f4ead8", m[0], 0.83 - LOW, m[1]).m(Bau.box(m[4] + 0.24, 0.08, 0.08), "8a5a33", m[0], 0.7 - LOW, front + 0.02)
	var slope: float = (m[3] / 2 + 0.12) / cos(0.6)
	for q: int in [-1, 1]:
		top.m(Bau.rbox(m[2] + 0.12, 0.07, slope, 0.02), "c8553d", m[0], 1 - LOW + sin(0.6) * slope * 0.5, m[1] + q * cos(0.6) * slope * 0.5, {rx = q * 0.6})
	b.node(g)
	var house := top.node(g, 0, LOW, 0)
	var hub := Node3D.new()
	hub.position = Vector3(m[0], 1.08, front + 0.16)
	var tilt := Node3D.new()
	tilt.rotation.x = -0.15
	g.add_child(hub)
	hub.add_child(tilt)
	var w := Bau.new().m(Bau.ball(0.09, 12), "8a5a33")
	for q in 4:
		var a := q * PI / 2
		var p := Vector2(0.05, 0.5).rotated(a)
		w.m(Bau.rbox(0.2, 0.62, 0.03, 0.012), "ffffff" if q % 2 else "ffd166", p.x, p.y, 0, {rz = a, lit = 0.15})
		p = Vector2(0, 0.41).rotated(a)
		w.m(Bau.box(0.04, 0.82, 0.05), "8a5a33", p.x, p.y, 0, {rz = a})
	mills.append([w.node(tilt), m, house, k])

func _belt(q: Array, g: Node3D) -> void:
	var r_: Array = q[0]
	var w: float = r_[2] - r_[0]
	var l: float = r_[3] - r_[1]
	var x: float = (r_[0] + r_[2]) / 2
	var z: float = (r_[1] + r_[3]) / 2
	Bau.new().m(Bau.box(w, 0.03, l), "2f3a63", 0, 0.005).m(Bau.box(0.06, 0.05, l), "ffd166", -w / 2, 0.02, 0, {lit = 0.2}).m(Bau.box(0.06, 0.05, l), "ffd166", w / 2, 0.02, 0, {lit = 0.2}).node(g, x, 0, z)
	# Pfeile laufen in Fahrtrichtung (alle Bänder zeigen zum Loch hin)
	var arrow := Bau.new().m(Bau.box(0.4, 0.012, 0.11), "ffd166", -0.13, 0, 0, {ry = 0.75, lit = 0.4}).m(Bau.box(0.4, 0.012, 0.11), "ffd166", 0.13, 0, 0, {ry = -0.75, lit = 0.4}).mesh()
	for i in 4:
		belts.append([Kit.add(g, arrow, Bau.mat(), Vector3(x, 0.028, z)), i / 4.0 * l, l, z])

func _pipe(k: int, q: Array, g: Node3D) -> void:
	var a := Vector3(q[0][0], 0.02, q[0][1])
	var e := Vector3(q[1][0], 0.16, q[1][1])
	var way := Bau.curve([a, Vector3(a.x, 0.5, a.z - 0.12), Vector3((a.x + e.x) / 2, 0.86, (a.z + e.z) / 2), Vector3(e.x - q[2][0] * 0.7, 0.5, e.z - q[2][1] * 0.7), e], 36)
	var skin := StandardMaterial3D.new()
	skin.albedo_color = Color("ff8fb1", 0.72)
	skin.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	skin.emission_enabled = true
	skin.emission = Color("ff5d8f")
	skin.emission_energy_multiplier = 0.2
	Bau.one(Bau.tube(way, 0.17, 14), Color.WHITE).node(g, 0, 0, 0, true, skin)
	Bau.new().m(Bau.cyl(Bahnen.PIPE, Bahnen.PIPE, 0.012, 26), "1d1b26", a.x, 0.008, a.z).m(Bau.torus(Bahnen.PIPE + 0.03, 0.05, 10, 28), "ffffff", a.x, 0.02, a.z, {rx = PI / 2, lit = 0.2}).m(Bau.torus(0.2, 0.05, 10, 26), "ffffff", e.x, e.y, e.z, {ry = atan2(q[2][0], q[2][1]), lit = 0.2}).node(g)
	var lump := Kit.add(g, SphereMesh.new(), Kit.glow(Color(1, 1, 1, 0.85)))
	lump.scale = Vector3.ONE * 0.5
	lump.visible = false
	pipes[k] = [way, lump, skin]

## Teich und Rohr der hinteren Bahnen schon vor dem Start einmal winzig zeigen, sonst hängt das Handy beim ersten Blick darauf
func warm(at: Vector3) -> void:
	super(at)
	var bits := (ponds.values().map(func(q: Array) -> Material: return q[0]) + pipes.values().map(func(q: Array) -> Material: return q[2])).map(func(m: Material) -> Node3D: return Kit.add(self, Kit.ball(0.002, 8), m, at))
	await get_tree().create_timer(1.0).timeout
	for b: Node3D in bits:
		b.queue_free()

# ---------- Eingabe ----------

func _can() -> bool:
	return plays and not ready_ and not over.has(me) and not ball.rolls() and wait <= 0 and sink < 0 and tube <= 0 and now > 0 and now < dur()

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if down:
		if grip >= 0 or not _can():
			return
		grip = i
		from = at
		to = at
		pw = 0.0
	elif i == grip:
		grip = -1
		if not _can():
			return
		if pw < 0.06:
			main.say("Weiter ziehen für einen Schlag", 1.2)
			return
		s += 1
		lip = false
		last = [ball.x, ball.z]
		ball.vx = cos(ang) * pw * Bahnen.V_MAX
		ball.vz = sin(ang) * pw * Bahnen.V_MAX
		sim_t = now
		Sfx.play("puck")
		Sfx.buzz(15)
		_tell(true)
func drag(i: int, at: Vector2, _t: float) -> void:
	if i != grip:
		return
	to = at
	var d := from - to
	var v: Vector2 = main.size()
	pw = clampf(d.length() / (0.4 * minf(v.x, v.y)), 0, 1)
	# Der flache Blick staucht die Bahn nach hinten: ausgleichen, damit der Ball dorthin geht, wohin man zieht
	if d.length() > 12:
		ang = atan2(d.y / sin(deg_to_rad(PITCH)), d.x)

# ---------- Ablauf ----------

func my_score() -> float:
	return Bahnen.score(strokes)
func _so_far() -> float:
	return float(strokes.reduce(func(a: int, b: int) -> int: return a + b, 0) + (0 if strokes.size() > h else s))
func fmt(v: float) -> String:
	return str(roundi(v))

func _tell(at_once := false) -> void:
	tally(_so_far())
	mirror([h, r(ball.x, 100), r(ball.z, 100), not hidden_ and sink < 0 and not ready_, strokes, s, r(ball.y, 100)], at_once)

static func praise(n: int, par: int) -> String:
	if n == 1:
		return "Ass! Mit einem Schlag!"
	return "Super! Zwei unter Par!" if n - par <= -2 else "Birdie! Einer unter Par" if n < par else "Par, sauber!" if n == par else "Bogey, einer über Par" if n == par + 1 else "%d Schläge" % n

func _start_hole() -> void:
	var o: Bahnen.Hole = holes[h]
	s = 0
	ball = o.put(o.d.tee)
	last = o.d.tee
	sink = -1.0
	_tour = 0.0
	main.say("%s  ·  Par %d" % [o.d.name, o.d.par], 2.2)
	_tell(true)

func _end_hole(n: int) -> void:
	strokes.append(n)
	wait = SHOW
	_card()
	after = func() -> void:
		if card:
			card.queue_free()
			card = null
		if h + 1 < holes.size():
			h += 1
			_start_hole()
			return
		ready_ = true
		Sfx.play("win")
		main.say("Geschafft! %d Schläge (Par %d)" % [int(my_score()), holes.reduce(func(a: int, o: Bahnen.Hole) -> int: return a + o.d.par, 0)], 3.0)
		_tell(true)
		done(my_score())
	_tell(true)

func _me(dt: float, t: float) -> void:
	if wait > 0:
		wait -= dt
		if wait <= 0 and after.is_valid():
			var f := after
			after = Callable()
			f.call()
		return
	if tube > 0:
		# Unterwegs im Rohr: Die Beule wandert mit
		tube = maxf(0, tube - dt)
		var way: Array = pipes[h][0]
		pipes[h][1].visible = tube > 0
		pipes[h][1].position = way[clampi(roundi((1 - tube / 0.55) * (way.size() - 1)), 0, way.size() - 1)]
		if tube <= 0:
			hidden_ = false
			sim_t = t
			Sfx.play("good")
			puff(_on(h, ball.x, 0.25, ball.z), ["ff8fb1", "ffffff"], 12, 2.4, 6)
		return
	if not ball.rolls() or sink >= 0:
		return
	var flew := ball.air
	var ev: int = holes[h].roll(ball, minf(0.1, t - sim_t), sim_t)
	sim_t = t
	if ball.air and not flew and ball.vy > 0.8:
		Sfx.play("whoosh")
		Sfx.buzz(20)
	elif flew and not ball.air and ev == Bahnen.NIX:
		Sfx.play("thud", 0.5)
		puff(_at(h, ball.x, ball.y + 0.05, ball.z), ["a4e07c", "ffffff"], 8, 1.6, 5)
	match ev:
		Bahnen.WAND: Sfx.play("rail")
		Bahnen.PILZ:
			Sfx.play("shroom")
			Sfx.buzz(10)
		Bahnen.KANTE:
			if not lip:
				lip = true
				Sfx.play("tick")
				Sfx.buzz(20)
				main.say("Zu schnell, drüber gerollt!", 1.3)
		Bahnen.ROHR:
			tube = 0.55
			hidden_ = true
			Sfx.play("item")
			Sfx.buzz(25)
		Bahnen.WASSER: _wet()
		Bahnen.DRIN: _in()
	if not ball.rolls() and sink < 0 and wait <= 0 and s >= Bahnen.MOST:
		Sfx.play("minus")
		main.say("Aufgehoben, zählt 7", 1.6)
		_end_hole(Bahnen.GIVE_UP)
	_tell()

func _wet() -> void:
	s += 1
	hidden_ = true
	wait = 0.9
	puff(_at(h, ball.x, 0, ball.z), ["bfe6ff", "ffffff", "3f8fd0"], 16, 2.5, 6)
	ponds[h][0].set_shader_parameter("tropfen", Vector3(ball.x, ball.z, 0))
	ponds[h][1] = 0.0
	Sfx.play("splash")
	Sfx.buzz(60)
	main.say("Platsch! +1 Strafschlag", 1.4)
	after = func() -> void:
		ball = holes[h].put(last)
		hidden_ = false
		if s >= Bahnen.MOST:
			main.say("Aufgehoben, zählt 7", 1.6)
			_end_hole(Bahnen.GIVE_UP)
	_tell(true)

func _in() -> void:
	var o: Bahnen.Hole = holes[h]
	sink = 0.0
	if s == 1:
		Sfx.play("win")
		for i in 4:
			puff(_on(h, o.cup[0] + (i - 1.5) * 0.5, 0.4 + i * 0.2, o.cup[1]), Bau.CONF, 26, 4.5, 5)
	else:
		Sfx.play("cup")
		puff(_on(h, o.cup[0], 0.3, o.cup[1]), Bau.CONF, 30, 3.5, 6)
	Sfx.buzz(90)
	main.say(praise(s, o.d.par), 1.7)
	_end_hole(s)

## Beendete Löcher eines Mitspielers
func _done_by(id: int) -> Array:
	if id == me and plays:
		return strokes
	if traces.has(id):
		return traces[id].done.filter(func(d: Array) -> bool: return d[0] <= now * 1000).map(func(d: Array) -> int: return d[1])
	return seen[id][1][4] if seen.has(id) else []

## Schlagzettel nach jedem Loch
func _card() -> void:
	var sum := func(l: Array) -> int: return l.reduce(func(a: int, b: int) -> int: return a + b, 0)
	var rows := ids.map(func(id: int) -> Array: return [id, _done_by(id)])
	rows.sort_custom(func(a: Array, b: Array) -> bool: return a[1].size() > b[1].size() or (a[1].size() == b[1].size() and sum.call(a[1]) < sum.call(b[1])))
	var p := Ui.panel(Kit.CREAM, 28, 26)
	var g := GridContainer.new()
	g.columns = holes.size() + 2
	g.add_theme_constant_override("h_separation", 26)
	g.add_theme_constant_override("v_separation", 10)
	p.add_child(g)
	var cell := func(text: String, size: int, c := Kit.INK, mid := true) -> Label:
		var l := Ui.label(text, size, true, c)
		l.autowrap_mode = TextServer.AUTOWRAP_OFF
		l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER if mid else HORIZONTAL_ALIGNMENT_LEFT
		l.custom_minimum_size.x = 78 if mid else 170
		g.add_child(l)
		return l
	cell.call("Par", 28, Ui.SOFT, false)
	for o: Bahnen.Hole in holes:
		cell.call(str(o.d.par), 28, Ui.SOFT)
	cell.call("Summe", 28, Ui.SOFT)
	for q: Array in rows:
		var id: int = q[0]
		cell.call("Du" if id == me else Net.animal(id)[1], 36, tint(id).darkened(0.15), false)
		for k in holes.size():
			var n: int = q[1][k] if k < q[1].size() else 0
			var par: int = holes[k].d.par
			cell.call(str(n) if n else "·", 38, Ui.SOFT if not n else Color("d99100") if n == 1 else Color("1f9d55") if n < par else Color("d63355") if n > par else Kit.INK)
		cell.call(str(sum.call(q[1])) if q[1].size() else "·", 40)
	card = CenterContainer.new()
	card.add_child(p)
	overlay(card)

## Wo der Ball eines anderen liegt: [Bahn, x, z, sichtbar, Höhe]
func _other(id: int, t: float) -> Array:
	if traces.has(id):
		return Bahnen.Spieler.at(traces[id], maxf(0, t) * 1000)
	return seen[id][1].slice(0, 4) + [seen[id][1][6]] if seen.has(id) else [0, holes[0].d.tee[0], holes[0].d.tee[1], true, 0.0]

func _main_id() -> int:
	return me if plays else who if ids.has(who) else ids[0]

func draw(dt: float, t: float) -> void:
	var tw := maxf(0, t)
	_plan(tw)
	if plays and not hello and t > 0.5:
		hello = true
		main.say("%s  ·  Par %d" % [holes[0].d.name, holes[0].d.par], 2.0)
	if plays and t > 0 and not over.has(me) and not ready_:
		_me(dt, minf(t, dur()))
	_scenery(dt, tw)
	for id: int in balls:
		var b: Dictionary = balls[id]
		if id == me and plays:
			var y := Bahnen.BALL
			if sink >= 0:
				sink += dt
				y -= minf(1, sink * 4) * Bahnen.BALL * 2.2
			b.g.visible = not ready_ and not hidden_ and not (sink > 0.4)
			b.g.position = _at(h, ball.x, ball.y + y, ball.z)
			continue
		var o := _other(id, t)
		var at := Vector2(o[1], o[2])
		b.at = at if o[0] != b.h or traces.has(id) else b.at.lerp(at, minf(1, dt * 12))
		b.h = o[0]
		# Liegt ein anderer genau auf dem eigenen Ball (am Abschlag alle), sieht man nur den eigenen
		var near: float = b.at.distance_to(Vector2(ball.x, ball.z)) if plays and b.h == h and not ready_ else 99.0
		b.g.visible = o[3] and near > 0.2
		b.g.get_child(1).visible = not plays or (b.h == h and near > 1.1 and grip < 0)
		b.y = o[4] if traces.has(id) else lerpf(b.y, o[4], minf(1, dt * 12))
		b.g.position = _at(b.h, b.at.x, b.y + Bahnen.BALL * 1.3, b.at.y)
	if plays:
		_hero(dt)
	var n: int = h if plays else balls[_main_id()].h
	if t > 0:
		if grip >= 0:
			main.info("Kraft", pw, Color("ff8f5a") if pw > 0.8 else Kit.SUN)
		else:
			main.info("Loch %d von %d  ·  Par %d" % [n + 1, holes.size(), holes[n].d.par] + ("  ·  %d %s" % [s, "Schlag" if s == 1 else "Schläge"] if plays and s and not ready_ else ""))

func _hero(dt: float) -> void:
	var still := not ball.rolls() and sink < 0 and not ready_ and not hidden_ and tube <= 0
	ring.visible = still
	ring.position = _at(h, ball.x, ball.y + 0.012, ball.z)
	hero.visible = still
	var o: Bahnen.Hole = holes[h]
	# Die Figur steht hinter dem Ball und schaut in Schlagrichtung
	var a := ang if grip >= 0 and pw > 0.03 else atan2(o.cup[1] - ball.z, o.cup[0] - ball.x)
	var want := _on(h, ball.x - cos(a) * 0.34 + sin(a) * 0.2, 0, ball.z - sin(a) * 0.34 - cos(a) * 0.2)
	hero.position = want if hero.position.distance_to(want) > 3 else hero.position.lerp(want, minf(1, dt * 10))
	hero.rotation.y = lerp_angle(hero.rotation.y, PI / 2 - a, minf(1, dt * 12))
	hero.get_child(0).position.y = breathe(hero.get_child(0), dt)
	var path := PackedVector3Array()
	if grip >= 0 and pw > 0.03 and still:
		path = o.preview(ball.x, ball.z, ang, pw, DOTS * 0.3)
	for i in DOTS:
		dots[i].visible = i < path.size()
		if i < path.size():
			dots[i].position = _at(h, path[i].x, path[i].y + 0.08, path[i].z)
			dots[i].scale = Vector3.ONE * (1.25 - i / float(DOTS) * 0.65)
	dot_mat.albedo_color = Color("ff8f5a", 0.95) if pw > 0.8 else Color(1, 1, 1, 0.92)
	pull.queue_redraw()
	# Liegt der Ball näher am Loch, rückt die Kamera heran. Rollt er aus dem Ausschnitt, zeigt sie die ganze Bahn
	if o.box().size.y > LONG and not main.upright():
		_follow(o, dt)
	elif sink < 0 and tube <= 0 and not hidden_ and not ready_:
		if still and wait <= 0 and grip < 0:
			view[h] = _close(o) if s else null
		elif view[h] and not view[h].grow(0.1).has_point(Vector2(ball.x, ball.z)):
			view[h] = null

## Quer passt die lange Bahn nicht gut ins Bild: erst kurz im Ganzen, dann fährt der Ausschnitt mit dem Ball mit
const LONG := 12.0
const PART := 8.6
var _tour := 0.0
func _follow(o: Bahnen.Hole, dt: float) -> void:
	if now > 0:
		_tour += dt
	if _tour < 2.0 and s == 0 and grip < 0:
		view[h] = null
		return
	var b := o.box()
	var top := clampf(ball.z - PART * 0.76, b.position.y, b.end.y - PART)
	view[h] = Rect2(b.position.x, top if not view[h] else lerpf(view[h].position.y, top, minf(1, dt * 5)), b.size.x, PART)

func _close(o: Bahnen.Hole) -> Variant:
	var b := o.box()
	var x := [ball.x, o.cup[0]]
	var z := [ball.z, o.cup[1]]
	var a := Vector2(maxf(b.position.x, x.min() - 1.5), maxf(b.position.y, z.min() - 1.1))
	var e := Vector2(minf(b.end.x, x.max() + 1.5), minf(b.end.y, z.max() + 1.5))
	return Rect2(a, e - a) if e.y - a.y < b.size.y * 0.78 else null

func _scenery(dt: float, t: float) -> void:
	for q: Array in belts:
		var at := fposmod(q[1] - t * 1.45, q[2])
		q[0].position.z = q[3] - q[2] / 2 + at
		q[0].scale = Vector3.ONE * clampf(minf(at, q[2] - at) / 0.25, 0.01, 1)
	for q: Array in spinners:
		q[0].rotation.y = -t * q[1][3]
	for q: Array in mills:
		q[0].rotation.z = t * q[1][5]
		var m: Array = q[1]
		var under: bool = plays and q[3] == h and not hidden_ and ball.z < m[1] + m[3] / 2 and ball.z > m[1] - m[3] / 2 - 1.2
		var k: float = move_toward(q[2].scale.y, 0.02 if under else 1.0, dt * 9)
		q[2].scale.y = k
		q[2].visible = k > 0.03
	for q: Array in ponds.values():
		if q[1] >= 0:
			q[1] += dt
			if q[1] > 1.6:
				q[1] = -1.0
			var p: Vector3 = q[0].get_shader_parameter("tropfen")
			q[0].set_shader_parameter("tropfen", Vector3(p.x, p.y, q[1]))
	for i in ducks.size():
		ducks[i].position.y = -0.07 + sin(time * 1.7 + i * 2) * 0.012
		ducks[i].rotation = Vector3(sin(time * 1.4 + i) * 0.06, sin(time * 0.5 + i * 2) * 0.6 + i, sin(time * 1.9 + i) * 0.05)
	for i in flags.size():
		flags[i].rotation.y = sin(time * 2 + i) * 0.25

func look(snap: bool) -> void:
	var k: int = h if plays else balls[_main_id()].h
	var o: Bahnen.Hole = holes[k]
	var b: Rect2 = view[k] if plays and view[k] else o.box()
	var c := b.get_center()
	main.cam.fov = 40
	main.aim(_at(k, c.x, 0, c.y), PITCH, 0, [_at(k, b.position.x - 0.2, 0.25, b.position.y - 0.1), _at(k, b.end.x + 0.2, 0.25, b.position.y - 0.1), _at(k, b.position.x - 0.2, 0, b.end.y + 0.2), _at(k, b.end.x + 0.2, 0, b.end.y + 0.2), _on(k, o.cup[0], 1.1, o.cup[1]) if b.has_point(Vector2(o.cup[0], o.cup[1])) else _at(k, c.x, 0, c.y)], 0.13, 0.05, snap)
