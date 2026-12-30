class_name Festwiese
extends Game
## Hinter den Menüs: ein kleines Fest auf der Wiese. Alle Figuren stehen auf einer runden Bühne, dahinter Zelt, Wimpel und Ballons

## Vorn drei, hinten drei auf der oberen Stufe: [x, Höhe, z]
const SPOTS := [[-1.55, 0.3, 1.0], [0.0, 0.3, 1.25], [1.55, 0.3, 1.0], [-1.2, 0.95, -0.75], [1.2, 0.95, -0.75], [0.0, 0.95, -0.95]]
var _balloons: Array[Node3D] = []

func build() -> void:
	Kulisse.side(self, "wiese", {back = 9.0})
	var b := Bau.new()
	# Bühne: zwei Stufen mit Lämpchen am Rand
	for q: Array in [[2.75, 0.3, 0.0, Bau.PINK, 0.0], [1.95, 0.65, -0.85, Bau.VIOLET, 0.3]]:
		b.m(Bau.cyl(q[0], q[0], q[1] - 0.05, 48), q[3], 0, q[4] + q[1] / 2 - 0.025, q[2])
		b.m(Bau.cyl(q[0] + 0.07, q[0] + 0.07, 0.1, 48), "fff3dc", 0, q[4] + q[1] - 0.05, q[2], {lit = 0.1})
		var n := int(q[0] * 9)
		for i in n:
			var a := i * TAU / n
			b.m(Bau.ico(0.065), "fff0b0", sin(a) * (q[0] + 0.09), q[4] + q[1] * 0.45, q[2] + cos(a) * (q[0] + 0.09), {lit = 0.9})
	# Zelte hinter der Bühne
	b.put(Kulisse.tent(Bau.PINK), 0, 0, -5.2, 2.6)
	b.put(Kulisse.tent(Bau.BLUE), -4.4, 0, -5.8, 1.7)
	b.put(Kulisse.tent(Bau.SUN), 4.4, 0, -5.8, 1.7)
	# Masten mit Wimpelketten
	for s: float in [-1.0, 1.0]:
		b.m(Bau.cyl(0.06, 0.08, 4.3, 10), "fff3dc", s * 3.3, 2.15, -1.6).m(Bau.ball(0.14), Bau.SUN, s * 3.3, 4.35, -1.6, {lit = 0.15})
		Kulisse.bunting(b, Vector3(s * 3.3, 4.2, -1.6), Vector3(s * 9.0, 3.6, -3.0), 0.5, 11, 1.1)
	Kulisse.bunting(b, Vector3(-3.3, 4.2, -1.6), Vector3(3.3, 4.2, -1.6), 0.6, 13, 1.25)
	# Geschenke und Blumen davor
	for q: Array in [[-2.75, 2.05, 0.62, Bau.BLUE, Bau.SUN, 0.4], [2.8, 2.0, 0.72, Bau.GREEN, Bau.PINK, -0.35], [2.2, 2.75, 0.45, Bau.ORANGE, Color.WHITE, 0.2]]:
		_gift(b, q)
	Kulisse.meadow(b, 70, -7, 7, 3.1, 9.0, 4, 1.2)
	Kulisse.meadow(b, 40, -9, -3.4, -3, 3, 5, 1.2)
	Kulisse.meadow(b, 40, 3.4, 9, -3, 3, 6, 1.2)
	b.node(self)
	# Ballons an den Masten
	for i in 6:
		var s := -1.0 if i < 3 else 1.0
		var k := i % 3
		var c: Color = Bau.CONF[(i * 2 + i / 3) % 6]
		var o := Bau.new()
		var lean := (k - 1) * 0.42
		var top := 1.75 + (0.45 if k == 1 else 0.0)
		o.m(Bau.tube([Vector3.ZERO, Vector3(lean * 0.4, top * 0.5, 0), Vector3(lean, top - 0.36, 0)], 0.012, 4), Color.WHITE)
		o.m(Bau.ball(0.34, 18), c, lean, top, 0, {sy = 1.18, lit = 0.12}).m(Bau.cone(0.07, 0.1, 8), c, lean, top - 0.42, 0)
		o.m(Bau.ball(0.07, 8), Color.WHITE, lean - 0.13, top + 0.16, 0.27, {sy = 1.4, sz = 0.4, lit = 0.5})
		var at := Vector3(s * 3.05, 0.0, 0.2 + k * 0.05)
		_balloons.append(o.node(self, at.x, at.y, at.z))
	for k in 6:
		var g := Node3D.new()
		add_child(g)
		for act: String in ["idle", "cheer"]:
			var m := Kit.figure("%s_%s" % [Net.ANIMALS[k][0], act])
			m.scale = Vector3.ONE * 1.15
			m.name = act
			m.visible = act == "idle"
			g.add_child(m)
		g.position = Vector3(SPOTS[k][0], SPOTS[k][1], SPOTS[k][2])
		g.rotation.y = -SPOTS[k][0] * 0.12
		g.set_meta("joy", 0.0)
		g.set_meta("off", k * 1.3)
		figs[k] = g

func _gift(b: Bau, q: Array) -> void:
	var s: float = q[2]
	var g := Bau.new()
	g.m(Bau.rbox(1, 0.8, 1, 0.05), q[3], 0, 0.4).m(Bau.rbox(1.1, 0.2, 1.1, 0.05), q[3].lightened(0.15), 0, 0.85)
	g.m(Bau.box(0.2, 0.98, 1.12), q[4], 0, 0.48).m(Bau.box(1.12, 0.98, 0.2), q[4], 0, 0.48)
	for k: float in [-1, 1]:
		g.m(Bau.torus(0.17, 0.06, 6, 16), q[4], k * 0.19, 1.08, 0, {rz = k * 0.5, sy = 0.75})
	b.put(g, q[0], 0, q[1], s, q[5])

func look(_snap: bool) -> void:
	var yaw := sin(time * 0.2) * 0.08
	if main.upright():
		main.aim(Vector3(0, 1.2, 0), 9.0, yaw, [Vector3(-2.35, 0, 1.2), Vector3(2.35, 0, 1.2), Vector3(0, 2.7, -0.9)], 0.385, 0.385, true)
	elif not main.ui.visible:
		# Bild für die Seite /download, ohne Knöpfe
		main.aim(Vector3(0, 1.2, 0), 9.0, yaw, [Vector3(-3.0, 0, 1.2), Vector3(3.0, 0, 1.2), Vector3(0, 2.7, -0.9)], 0.4, 0.12, true)
	else:
		# Links unten unter dem Schriftzug, rechts stehen die Knöpfe
		main.aim(Vector3(2.9, 1.2, 0), 9.0, yaw, [Vector3(-3.0, 0, 1.2), Vector3(8.8, 0, 1.2), Vector3(0, 2.7, -0.9)], 0.47, 0.04, true)

func frame(dt: float, _t: float) -> void:
	time += dt
	if randf() < dt * 0.5:
		figs[randi() % 6].set_meta("joy", 1.2)
	for k: int in figs:
		figs[k].position.y = SPOTS[k][1] + breathe(figs[k], dt)
	for i in _balloons.size():
		_balloons[i].rotation = Vector3(sin(time * 0.7 + i) * 0.04, 0, sin(time * 0.9 + i * 1.7) * 0.07)
