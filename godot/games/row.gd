extends RtGame
## Ruder-Rennen: links und rechts nach unten ziehen. Gerechnet wird in row_sim.gd.

const SIDE: Array[Color] = [Color("3a86ff"), Color("ef476f")]
const LEN := RowSim.LEN
const WIDE := RowSim.WIDTH
## So viele Stücke Fluss kommen vor dem Start und hinter dem Ziel dazu
const BEFORE := 30
const AFTER := 110
var pts: Array = []
var alone := true
var team := -1
## 0 = linkes Ruder, 1 = rechtes, -1 = beide (allein im Boot)
var oar := -1
var boats: Array = []
var strokes := [0, 0]
var drift: MultiMesh
var bits: Array = []
var at := 0
var zug: Zug
var eye_at := Vector3.ZERO
var eye_to := Vector3.ZERO

## Zwei Flächen zum Ziehen, mit einem Balken, der zeigt, wann der nächste Schlag wieder voll zieht
class Zug extends Control:
	var sides: Array = []
	var ready_ := [1.0, 1.0]
	var sink := [0.0, 0.0]
	func box(i: int) -> Rect2:
		var w := (size.x - 60) / 2
		var h := minf(size.y * 0.27, 400.0)
		return Rect2(20 + i * (w + 20), size.y - h - 30, w, h)
	func _process(dt: float) -> void:
		for i in 2:
			sink[i] = maxf(0, sink[i] - dt * 4)
		queue_redraw()
	func _draw() -> void:
		for i: int in sides:
			var r := box(i)
			draw_style_box(Ui.box(Color(Kit.INK, 0.30 + 0.12 * sink[i]), 40, 0, 0), r)
			var mid := r.get_center()
			# Zwischen Wort und Balken, quer ist dort weniger Platz
			var top := r.position.y + 76
			var z := minf(1, (r.end.y - 62 - top) / 134)
			for k in 3:
				var y: float = lerpf(top, r.end.y - 62, 0.5) + (k * 44 - 40 + sink[i] * 34) * z
				draw_polyline([Vector2(mid.x - 46 * z, y - 22 * z), Vector2(mid.x, y + 14 * z), Vector2(mid.x + 46 * z, y - 22 * z)], Color(1, 1, 1, 0.95 - k * 0.25), 14 * z, true)
			var word: String = ["Links", "Rechts"][i]
			var w := Ui.head.get_string_size(word, HORIZONTAL_ALIGNMENT_LEFT, -1, 40).x
			draw_string(Ui.head, Vector2(mid.x - w / 2, r.position.y + 58), word, HORIZONTAL_ALIGNMENT_LEFT, -1, 40, Color.WHITE)
			var b := Rect2(r.position.x + 34, r.end.y - 46, r.size.x - 68, 18)
			draw_style_box(Ui.box(Color(1, 1, 1, 0.25), 9, 0, 0), b)
			draw_style_box(Ui.box(Bau.GREEN if ready_[i] >= 1 else Bau.SUN, 9, 0, 0), Rect2(b.position, Vector2(maxf(18, b.size.x * ready_[i]), b.size.y)))

func make() -> Rt:
	return RowSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func _color(k: int) -> Color:
	return tint(Net.teams[k][0]) if alone else SIDE[k]

func scene() -> void:
	main.world("hafen")
	pts = sim.pts
	alone = Net.teams.all(func(t: Array) -> bool: return t.size() == 1)
	for k in Net.teams.size():
		if me in Net.teams[k]:
			team = k
			oar = -1 if Net.teams[k].size() == 1 else Net.teams[k].find(me)
	Kulisse.ground(self, "wiese", -0.04, 400)
	# Der Fluss kommt von weiter her und fließt hinter dem Ziel weiter, sonst endet er mitten im Gras
	var way: Array = []
	var from := RowSim.tangent(pts, 0)
	var on := RowSim.tangent(pts, pts.size() - 1)
	for k in range(BEFORE, 0, -1):
		way.append([pts[0][0] - from[0] * RowSim.STEP * k, pts[0][1] - from[1] * RowSim.STEP * k])
	way.append_array(pts)
	for k in range(1, AFTER):
		way.append([pts[-1][0] + on[0] * RowSim.STEP * k, pts[-1][1] + on[1] * RowSim.STEP * k])
	var land := Bau.new()
	land.m(_ribbon(way, WIDE / 2 + 0.7, 0.0), "f3dca2")
	land.m(_ribbon(way, WIDE / 2, 0.02), "2f9ec4", 0, 0, 0, {lit = 0.15})
	var r := Rng.new(Net.game_seed + 7)
	drift = MultiMesh.new()
	drift.transform_format = MultiMesh.TRANSFORM_3D
	var q := PlaneMesh.new()
	q.size = Vector2(0.06, 0.6)
	drift.mesh = q
	drift.instance_count = 70
	for k in 70:
		bits.append([r.next() * LEN, (r.next() - 0.5) * (WIDE - 0.6)])
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = drift
	mi.material_override = Kit.glow(Color("bfe6ff", 0.55))
	add_child(mi)
	for step in int((way.size() - 2) * RowSim.STEP / 1.8):
		var i := roundi(step * 1.8 / RowSim.STEP)
		var t := RowSim.tangent(way, i)
		for side: int in [-1, 1]:
			var k := r.next()
			var near := k > 0.72
			var d := WIDE / 2 + (0.42 if near else 1.9 + r.next() * 3.6)
			land.put(_thing(k), way[i][0] + t[1] * side * d, 0, way[i][1] - t[0] * side * d, 0.6 if near else 1.1, r.next() * 6)
	for q_: Array in sim.rocks:
		land.m(Bau.ico(q_[2], 0), "9a97a8", q_[0], 0.1, q_[1], {rx = q_[0], ry = q_[1]})
	# Zielbogen
	var end: Array = pts[-1]
	var et := RowSim.tangent(pts, pts.size() - 1)
	var g := Node3D.new()
	g.position = Vector3(end[0], 0, end[1])
	g.rotation.y = atan2(et[0], et[1])
	add_child(g)
	var arch := Bau.new()
	for side: int in [-1, 1]:
		arch.m(Bau.rbox(0.28, 3, 0.28, 0.06), "ffffff", side * (WIDE / 2 + 0.4), 1.5)
	for k in 12:
		for y in 2:
			arch.m(Bau.box(WIDE / 12 + 0.08, 0.36, 0.12), "1d1b26" if (k + y) % 2 else "ffffff", (k - 5.5) * (WIDE + 0.8) / 12, 2.6 + y * 0.36)
	arch.node(g)
	land.node(self)
	for k in Net.teams.size():
		boats.append(_boat(k))
	if plays:
		zug = Zug.new()
		zug.sides = [0, 1] if oar < 0 else [oar]
		overlay(zug)
	draw(0.0, -9.0)

func _thing(k: float) -> Bau:
	if k < 0.4:
		var p := Bau.new()
		for i in 4:
			p.m(Bau.cyl(0.09 - i * 0.012, 0.11 - i * 0.012, 0.5, 8), "b0804a", i * i * 0.03, 0.22 + i * 0.46, 0, {rz = -i * 0.07})
		for i in 6:
			p.m(Bau.ball(0.5, 8), "3f9d56", 0.28 + cos(i * 1.047) * 0.42, 1.86, sin(i * 1.047) * 0.42, {sy = 0.12, sz = 0.34, ry = -i * 1.047, rz = 0.0, lit = 0.1})
		return p
	if k < 0.6:
		return Bau.tree("3f9d56" if k < 0.5 else "5bb75b")
	if k < 0.72:
		var c: Color = Bau.PINK if k < 0.66 else Bau.BLUE
		var t := Bau.new()
		for i in 10:
			t.m(Bau.plate(0.62, 0.0, 2, TAU / 10, i * TAU / 10), c if i % 2 else Color.WHITE, 0, 0.55, 0, {rx = -PI / 2})
		return t.m(Bau.cyl(0.55, 0.55, 0.6, 12), "fff3dc", 0, 0.28).m(Bau.cone(0.74, 0.62, 12), c, 0, 0.85).m(Bau.cone(0.3, 0.27, 12), Color.WHITE, 0, 1.04)
	if k < 0.86:
		return Bau.new().m(Bau.cyl(0.3, 0.3, 0.62, 14), "b0743f", 0, 0.31).m(Bau.cyl(0.32, 0.32, 0.07, 14), "6d6880", 0, 0.14).m(Bau.cyl(0.32, 0.32, 0.07, 14), "6d6880", 0, 0.48)
	return Bau.new().m(Bau.cyl(0.12, 0.34, 0.6, 12), Bau.PINK, 0, 0.3).m(Bau.cyl(0.21, 0.27, 0.16, 12), Color.WHITE, 0, 0.36).m(Bau.ico(0.1), Bau.SUN, 0, 0.66, 0, {lit = 0.8})

func _ribbon(way: Array, half: float, y: float) -> Array:
	var v := PackedVector3Array()
	var n := PackedVector3Array()
	var i := PackedInt32Array()
	for k in way.size():
		var t := RowSim.tangent(way, k)
		for side: int in [1, -1]:
			v.append(Vector3(way[k][0] + t[1] * half * side, y, way[k][1] - t[0] * half * side))
			n.append(Vector3.UP)
		if k > 0:
			var a := (k - 1) * 2
			i.append_array([a, a + 2, a + 1, a + 1, a + 2, a + 3])
	return Bau._outside([v, n, i])

func _boat(k: int) -> Dictionary:
	var g := Node3D.new()
	add_child(g)
	Bau.new().m(Bau.cyl(1, 0.75, 0.34, 6), _color(k), 0, 0.12, 0, {sx = 0.45, sz = 1.05}).m(Bau.cyl(1, 1, 0.05, 6), "ffffff", 0, 0.3, 0, {sx = 0.47, sz = 1.08}).m(Bau.cyl(1, 1, 0.02, 6), "8a5a33", 0, 0.33, 0, {sx = 0.36, sz = 0.85}).node(g)
	var crew: Array = Net.teams[k]
	var one := crew.size() < 2
	var oars: Array[Node3D] = []
	for side: int in [-1, 1]:
		var pivot := Node3D.new()
		# Das Ruder liegt auf der Bordwand: innen der Griff, außen das Blatt schräg im Wasser
		pivot.position = Vector3(side * 0.42, 0.42, -0.1 if one else side * 0.35 - 0.1)
		g.add_child(pivot)
		var p := Bau.new().m(Bau.cyl(0.032, 0.032, 1.1, 6), "b07a45", 0, 0.28).m(Bau.cyl(0.045, 0.045, 0.16, 6), "8a5a33", 0, -0.24).m(Bau.cyl(0.05, 0.05, 0.07, 6), "6d6880", 0, 0.02)
		p.m(Bau.rbox(0.2, 0.42, 0.05, 0.02), "f4e2bd", 0, 0.98).m(Bau.box(0.21, 0.07, 0.052), _color(k), 0, 1.1)
		p.node(pivot).rotation.z = -side * (PI / 2 + 0.3)
		oars.append(pivot)
	for i in crew.size():
		var f := fig(crew[i], 0.45)
		f.reparent(g, false)
		f.rotation.y = PI
		f.position = Vector3(0, 0.25, 0.0 if one else -0.35 if i == 0 else 0.35)
	var t := tag(me if me in crew else crew[0], 0.006)
	if not one:
		t.text = "Ihr" if me in crew else ["Blau", "Rot"][k]
	return {g = g, oars = oars, bump = 0, fin = 0.0, since = [9.0, 9.0], tag = t}

func touch(i: int, at_: Vector2, down: bool, _t: float) -> void:
	if not plays:
		return
	if down:
		var side := 0 if at_.x < main.size().x / 2 else 1
		if oar >= 0 and side != oar:
			return
		_pulls[i] = [side, at_.y, true]
	else:
		_pulls.erase(i)

## Finger -> [Seite, von wo, scharf]. Nach unten gezogen = Schlag, wieder hoch macht den nächsten scharf
var _pulls := {}
func drag(i: int, at_: Vector2, _t: float) -> void:
	if not _pulls.has(i):
		return
	var p: Array = _pulls[i]
	var d: float = at_.y - p[1]
	if p[2] and d > 62:
		p[2] = false
		p[1] = at_.y
		_stroke(p[0])
	elif not p[2] and d < -40:
		p[2] = true
		p[1] = at_.y
	elif p[2] == (d < 0):
		p[1] = at_.y

func _stroke(side: int) -> void:
	strokes[side] += 1
	Sfx.play("step")
	Sfx.buzz(10)
	zug.sink[side] = 1.0
	if oar < 0:
		steer((strokes[0] % 64) / 100.0, (strokes[1] % 64) / 100.0, false)
	else:
		steer((strokes[oar] % 64) / 100.0, 0, false)

func _unhandled_key_input(e: InputEvent) -> void:
	if not plays or now < 0 or not e.pressed or e.is_echo():
		return
	for side in 2:
		if e.physical_keycode in Tasten.KEYS[side] and (oar < 0 or oar == side):
			_stroke(side)

func draw(dt: float, t: float) -> void:
	if not drift or boats.is_empty():
		return
	for k in bits.size():
		var b: Array = bits[k]
		b[0] = fmod(b[0] + RowSim.CURRENT * dt * 1.4, LEN)
		var i := mini(pts.size() - 1, roundi(b[0] / RowSim.STEP))
		var tt := RowSim.tangent(pts, i)
		drift.set_instance_transform(k, Transform3D(Basis(Vector3.UP, atan2(tt[0], tt[1])), Vector3(pts[i][0] + tt[1] * b[1], 0.05, pts[i][1] - tt[0] * b[1])))
	var best := -1.0
	var focus := Vector3.ZERO
	for k in boats.size():
		var b: Dictionary = boats[k]
		var id: int = Net.teams[k][0]
		var e: Array = s.p[id]
		var bump: int = raw.p[id][3]
		var at3 := Vector3(e[0], sin(time * 2 + k) * 0.03, e[1])
		b.g.position = at3
		b.g.rotation = Vector3(0, e[2] + PI, sin(time * 1.7 + k) * 0.03 + (sin(time * 40) * 0.08 if bump else 0.0))
		b.tag.position = at3 + Vector3(0, 1.75, 0)
		for side in 2:
			var since: float = raw.w[k * 4 + side]
			if since < b.since[side] - 0.05:
				if t > 0:
					puff(b.g.to_global(Vector3((side * 2 - 1) * 0.75, 0.1, b.oars[side].position.z)), ["ffffff", "bfe6ff"], 5, 1.8, 6, 0.7)
			b.since[side] = since
			var o: Node3D = b.oars[side]
			# Zug: Blatt von vorn nach hinten durchs Wasser, dann angehoben zurück nach vorn
			var a := 0.6
			var lift := 0.0
			if since < 0.5:
				a = 0.6 - since / 0.5 * 1.15
			elif since < 0.85:
				var u := (since - 0.5) / 0.35
				a = -0.55 + u * 1.15
				lift = sin(u * PI) * 0.35
			var s1 := side * 2 - 1
			o.rotation.y = lerpf(o.rotation.y, s1 * a, minf(1, dt * 25))
			o.rotation.z = s1 * lift
		if bump and not b.bump and t > 0:
			Sfx.play("rail")
			if k == team:
				Sfx.buzz(50)
				main.shake = maxf(main.shake, 0.3)
			puff(at3 + Vector3(0, 0.3, 0), ["ffffff", "bfe6ff"], 10, 2.5, 6)
		b.bump = bump
		var prog: float = raw.w[k * 4 + 2]
		if k == team or team < 0 and prog > best:
			best = prog
			focus = at3
		if raw.w[k * 4 + 3] and not b.fin:
			puff(at3 + Vector3(0, 1.2, 0), Bau.CONF, 40, 5, 6)
			Sfx.play("win" if k == team else "plus")
			for q: int in Net.teams[k]:
				figs[q].set_meta("joy", 9.0)
		b.fin = raw.w[k * 4 + 3]
		for q: int in Net.teams[k]:
			figs[q].position.y = 0.25 + breathe(figs[q], dt, 0.5)
	if zug:
		for side: int in zug.sides:
			zug.ready_[side] = minf(1.0, boats[team].since[side] / RowSim.RECOVER)
		zug.visible = not _ended and main.where in ["play", "practice"]
	at = _near(focus, at)
	var tan := RowSim.tangent(pts, mini(pts.size() - 1, at + 4))
	var d := Vector3(tan[0], 0, tan[1])
	var tall: bool = main.upright()
	var back := 11.0 if not plays else 9.5 if tall else 7.5
	var up := 10.0 if not plays else 9.5 if tall else 6.5
	var first := t < -8
	eye_at = eye_at.lerp(focus - d * back + Vector3.UP * up, 1.0 if first else 1 - exp(-dt * 3))
	eye_to = eye_to.lerp(focus + d * (4.0 if not plays else 1.6), 1.0 if first else 1 - exp(-dt * 4))

func look(_snap: bool) -> void:
	main.eye(eye_at, eye_to, 47)

func _near(p: Vector3, from: int) -> int:
	var best := from
	var near := INF
	for i in range(maxi(0, from - 30), mini(pts.size(), from + 40)):
		var d := Vector2(pts[i][0] - p.x, pts[i][1] - p.z).length_squared()
		if d < near:
			near = d
			best = i
	return best

func points() -> Dictionary:
	var out := {}
	for k in Net.teams.size():
		for id: int in Net.teams[k]:
			out[id] = "im Ziel" if raw.w[k * 4 + 3] else "%d %%" % roundi(raw.w[k * 4 + 2] * 100)
	return out
