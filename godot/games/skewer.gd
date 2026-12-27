extends RtGame
## Schaschlik, von der Seite: Einer wirft die Bestellung zu, der andere fängt sie mit dem Spieß. Gerechnet wird in skewer_sim.gd.

const NAMES := ["Fleisch", "Tomate", "Salat", "Paprika"]
const PICS := ["b_fleisch.webp", "b_tomate.webp", "b_salat.webp", "b_paprika.webp"]
const JUICE := ["8a4a26", "ef4b34", "6fc23a", "ffc21f"]
const TEAM: Array[Color] = [Color("ff4f9a"), Color("27b8ff")]
## Hand am Spieß, und wo die unterste Zutat sitzt
const GRIP := 0.85
const FIRST := 0.5
const EVERY := 0.42
const DOTS := 11
## Der Werfer steht auf einer Kiste, sonst verschwindet er hinter den Schüsseln
const LIFT := 0.24
## Rand einer Bühne: links, rechts, oben
const BOX := Vector3(-3.95, 3.75, 5.75)
var mine := 0
var sides: Array[Dictionary] = []
var am_throw := false
var am_catch := false
var finger := -1
var last := Vector2.ZERO
var goal := 0.0
var upright := true
var hurry := false

func make() -> Rt:
	return SkewerSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	upright = main.upright()
	Kulisse.side(self, "wiese", {back = 5.0, y = -0.3})
	for k in sim.ts.size():
		if me in Net.teams[k]:
			mine = k
	var o: Dictionary = sim.ts[mine]
	am_throw = plays and o.thrower == me
	am_catch = plays and o.catcher == me
	for k in sim.ts.size():
		sides.append(_side(k))
	if am_throw and o.catcher != me:
		main.tasten.setup(range(4).map(func(i: int) -> Dictionary: return {label = NAMES[i], icon = PICS[i], look = "white"}))
		main.tasten.pressed.connect(func(_i: int) -> void: Sfx.play("tap", 0.6))
	goal = o.x

## Bühne eines Teams. Die eigene steht vorn und groß, die andere kleiner dahinter (hochkant oben, quer daneben)
func _side(k: int) -> Dictionary:
	var q: Dictionary = sim.ts[k]
	var own := k == mine
	var g := Node3D.new()
	add_child(g)
	if not own:
		g.position = Vector3(0.0, 6.35, -1.0) if upright else Vector3(7.9, 0, 0)
		g.scale = Vector3.ONE * (0.82 if upright else 1.0)
	var c := TEAM[k]
	var b := Bau.new()
	# Holzdeck mit einer Kante in der Teamfarbe
	var mid := (BOX.x + BOX.y) / 2
	var wide := BOX.y - BOX.x
	b.m(Bau.rbox(wide, 0.24, 2.3, 0.05), "d9a066", mid, -0.12, -0.2).m(Bau.rbox(wide + 0.1, 0.16, 0.12, 0.05), c, mid, -0.1, 0.98, {lit = 0.35})
	for i in 11:
		b.m(Bau.box(0.035, 0.02, 2.2), "b27c46", BOX.x + 0.35 + i * 0.7, 0.005, -0.2)
	for x: float in [BOX.x + 0.5, BOX.y - 0.5]:
		b.m(Bau.cyl(0.14, 0.16, 7 if not own and upright else 1.2, 10), "a86c34", x, -3.6 if not own and upright else -0.7, -0.9)
	# Tisch mit den vier Schüsseln
	b.m(Bau.rbox(1.6, 0.1, 0.8, 0.04), "ffffff", -3.05, 0.55, 0.3).m(Bau.rbox(1.5, 0.5, 0.6, 0.05), c, -3.05, 0.27, 0.25, {lit = 0.2})
	b.m(Bau.rbox(1.1, LIFT, 0.6, 0.04), "8a5a34", -3.05, LIFT / 2, -0.55)
	for i in 4:
		var x := -3.6 + i * 0.37
		b.m(Bau.cyl(0.17, 0.12, 0.12, 16), "fff7e6", x, 0.65, 0.4)
		b.put(Zutat.food(i), x, 0.76, 0.4, 0.46)
	# Tafel mit der Bestellung: genauso von unten nach oben wie der Spieß
	b.m(Bau.rbox(1.5, 3.2, 0.12, 0.08), "8a5a34", -3.05, 3.95, -1.0).m(Bau.rbox(1.3, 3.0, 0.14, 0.05), "2f4a43", -3.05, 3.95, -0.99, {lit = 0.15})
	b.m(Bau.cyl(0.05, 0.05, 2.6, 8), "8a5a34", -3.6, 1.2, -1.05).m(Bau.cyl(0.05, 0.05, 2.6, 8), "8a5a34", -2.5, 1.2, -1.05)
	b.put(Zutat.stick(2.8), -2.95, 2.75, -0.75)
	for i in sim.order.size():
		b.put(Zutat.food(sim.order[i]), -2.95, 3.0 + i * 0.5, -0.72, 0.95)
	b.node(g)
	var th := fig(q.thrower, 0.86)
	hang(g, th, Vector3(-3.05, LIFT, -0.55))
	th.rotation.y = 0.75
	var spit := Zutat.stick(SkewerSim.TIP - GRIP + 0.12).node(g)
	var ca: Node3D = null
	if q.catcher != q.thrower:
		ca = fig(q.catcher, 0.92)
		hang(g, ca)
		ca.rotation.y = -0.55
		hang(g, tag(q.catcher, 0.0068 if own else 0.0085))
	hang(g, tag(q.thrower, 0.0068 if own else 0.0085), Vector3(-3.05, 0.2, 0.75))
	var bits: Array[Node3D] = []
	var pool: Array[Node3D] = []
	for i in 6:
		var n := Node3D.new()
		g.add_child(n)
		for kind in 4:
			Zutat.food(kind).node(n).visible = false
		n.visible = false
		pool.append(n)
	var hand := Node3D.new()
	g.add_child(hand)
	for kind in 4:
		Zutat.food(kind).node(hand).visible = false
	var dots: Array[Node3D] = []
	var dot := Kit.ball(0.055, 8)
	var glow := Kit.glow(Color(1, 1, 1, 0.9))
	for i in DOTS:
		var n := Kit.add(g, dot, glow)
		n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		n.visible = false
		dots.append(n)
	var ring := Kit.ring(0.4, 0.05, Kit.glow(Kit.SUN))
	g.add_child(ring)
	ring.rotation.x = PI / 2
	ring.visible = false
	# Pfeil auf der Tafel, und Haken für das, was schon steckt
	var arrow := Bau.one(Bau.cone(0.16, 0.3, 3), Bau.SUN, {rz = -PI / 2, lit = 0.8}).node(g, 0, 0, -0.6, false)
	var marks: Array[Label3D] = []
	for i in SkewerSim.FULL:
		var l := name_tag("", 0.0085)
		l.no_depth_test = false
		hang(g, l, Vector3(-2.52, 3.0 + i * 0.5, -0.5))
		marks.append(l)
	var shade := blot(0.3, 0.28)
	hang(g, shade)
	return {g = g, th = th, ca = ca, spit = spit, bits = bits, pool = pool, hand = hand, dots = dots, ring = ring, arrow = arrow, marks = marks, shade = shade, own = own, x = q.x, shown = {}}

func begin() -> void:
	if am_throw:
		main.say("Halt eine Zutat gedrückt, ziel und lass los!", 3.0)
	elif am_catch:
		main.say("Fang alles mit der Spitze, schön gerade!", 3.0)

func look(snap: bool) -> void:
	var low := -0.35
	var pts := [Vector3(BOX.x, low, 0), Vector3(BOX.y, low, 0)]
	if upright:
		pts.append_array([Vector3(BOX.x, 10.95, 0), Vector3(BOX.y, 10.95, 0)])
	else:
		pts.append_array([Vector3(BOX.x, BOX.z, 0), Vector3(BOX.y + 7.9, low, 0), Vector3(BOX.y + 7.9, BOX.z, 0)])
	main.aim(Vector3(0 if upright else 3.85, 3, 0), 3, 0, pts, 0.075 if upright else 0.1, maxf(0.03, main.foot()) if am_throw else 0.08 if upright else 0.03, snap)

## Der Finger zieht den Spieß mit, egal wo er liegt
func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if am_catch and down and finger < 0:
		finger = i
		last = at
	elif i == finger and not down:
		finger = -1

func drag(i: int, at: Vector2, _t: float) -> void:
	if i == finger:
		goal += (at.x - last.x) * _unit() * 1.15
		goal = clampf(goal, SkewerSim.LEFT, SkewerSim.RIGHT)
		last = at

## So breit ist ein Bildpunkt in der Szene
func _unit() -> float:
	return 2 * tan(deg_to_rad(main.cam.fov) / 2) * main.cam.position.z / main.size().y

func frame(dt: float, t: float) -> void:
	if am_catch:
		for q: Array in [[KEY_LEFT, -1], [KEY_A, -1], [KEY_RIGHT, 1], [KEY_D, 1]]:
			if Input.is_physical_key_pressed(q[0]):
				goal = clampf(goal + q[1] * dt * 3.6, SkewerSim.LEFT, SkewerSim.RIGHT)
		steer(inverse_lerp(SkewerSim.LEFT, SkewerSim.RIGHT, goal) * 2 - 1, 0, true)
	elif am_throw:
		var kind := -1
		for i in main.tasten.list.size():
			if main.tasten.down(i) and (kind < 0 or i != int(ix * 10 + 0.5) - 1):
				kind = i
		steer((kind + 1) / 10.0, 0, kind >= 0)
	super(dt, t)

func draw(dt: float, t: float) -> void:
	for k in sides.size():
		_team(k, sides[k], dt, t)
	if rose("throws", raw.w[0]):
		Sfx.play("whoosh", 0.7)
	if rose("pins", raw.w[1]):
		_pinned()
	if rose("drops", raw.w[2]):
		_splat()
	if raw.w[3] >= 0 and not hurry and not _ended and t > 0:
		hurry = true
		for k in sim.ts.size():
			if sim.ts[k].spit.size() < SkewerSim.FULL:
				main.say("Ein Spieß ist fertig! Noch %d Sekunden." % int(SkewerSim.LAST), 2.0)

func _show(n: Node3D, kind: int) -> void:
	for i in 4:
		n.get_child(i).visible = i == kind

func _team(k: int, q: Dictionary, dt: float, t: float) -> void:
	var o: Dictionary = sim.ts[k]
	var at := 4 + k * 3
	var x: float = s.p[o.catcher][0]
	var lean: float = raw.w[at + 2]
	var tilt := -atan(lean / (SkewerSim.TIP - GRIP))
	q.spit.position = Vector3(x, GRIP, 0.4)
	q.spit.rotation.z = tilt
	# Fänger
	if q.ca:
		var went: float = x - q.x
		var hop := trot(q.ca, absf(went), 3.4, 0.1) + breathe(q.ca, dt)
		q.ca.position = Vector3(x + 0.62, hop, -0.12)
		q.ca.rotation.z = clampf(-went / maxf(dt, 0.001) * 0.03, -0.16, 0.16)
		signs[o.catcher].position = Vector3(x + 0.62, -0.05 if q.own else 0.3, 1.05)
	q.x = x
	q.th.position.y = LIFT + breathe(q.th, dt)
	# Zutaten in der Luft
	for i in q.pool.size():
		var n: Node3D = q.pool[i]
		n.visible = i < o.items.size()
		if n.visible:
			var e: Array = o.items[i]
			var p := SkewerSim.place(e[0], e[1], e[2])
			_show(n, e[0])
			n.position = Vector3(p[0], p[1], 0.4)
			var u: float = e[2] / SkewerSim.FLY[e[0]]
			n.rotation = Vector3(0, 0, sin(u * TAU * 1.5 + PI / 2) * 0.55 if e[0] == SkewerSim.SALAD else (1 - minf(1, u)) * TAU)
	q.shade.visible = o.items.size() > 0
	if q.shade.visible:
		q.shade.position = Vector3(q.pool[0].position.x, 0.03, 0.4)
	# Was schon steckt, rutscht von der Spitze an seinen Platz
	while q.bits.size() > o.spit.size():
		q.bits.pop_back().queue_free()
	for i in o.spit.size():
		var e: Array = o.spit[i]
		if i >= q.bits.size():
			var n := Zutat.food(e[0]).node(q.spit)
			n.position = Vector3(0, SkewerSim.TIP - GRIP, 0)
			n.set_meta("kind", e[0])
			q.bits.append(n)
		var n: Node3D = q.bits[i]
		var y: float = FIRST + i * EVERY
		n.position = Vector3(e[1] * 0.85, move_toward(n.position.y, y, dt * 9), 0)
		n.rotation.z = -e[1] * 1.5 - e[2] * 0.8
	# Zielen: Bogen und Ring
	var hold: float = o.hold
	var on: bool = hold >= 0 and o.spit.size() < SkewerSim.FULL
	q.ring.visible = on
	q.hand.visible = o.spit.size() < SkewerSim.FULL and t > 0 and on
	if on:
		var to := SkewerSim.aim_at(hold)
		_show(q.hand, o.kind)
		q.hand.position = Vector3(SkewerSim.HX, SkewerSim.HY + sin(time * 12) * 0.03, 0.4)
		q.ring.position = Vector3(to, SkewerSim.TIP, 0.4)
		q.ring.scale = Vector3.ONE * (1 + 0.08 * sin(time * 14))
		for i in DOTS:
			var p := SkewerSim.place(o.kind, to, SkewerSim.FLY[o.kind] * (i + 1.0) / (DOTS + 1), 0.0)
			q.dots[i].position = Vector3(p[0], p[1], 0.4)
	for n: Node3D in q.dots:
		n.visible = on
	# Tafel
	var done: int = o.spit.size()
	q.arrow.visible = done < SkewerSim.FULL
	q.arrow.position = Vector3(-3.55 + sin(time * 7) * 0.05, 3.0 + done * 0.5, -0.6)
	for i in SkewerSim.FULL:
		var l: Label3D = q.marks[i]
		l.text = "" if i >= done else "✓" if o.spit[i][4] else "✗"
		l.modulate = Color("8df27a") if i < done and o.spit[i][4] else Color("ff7a6b")

func _pinned() -> void:
	var k: int = sim.pin[0]
	if k < 0 or sim.pin[1] >= sim.ts[k].spit.size():
		return
	var e: Array = sim.ts[k].spit[sim.pin[1]]
	var q := sides[k]
	var straight: int = e[3] - (SkewerSim.RIGHT_POINTS if e[4] else 0)
	var tip: Vector3 = q.g.to_global(Vector3(sim.ts[k].x + sim.ts[k].lean, SkewerSim.TIP, 0.7))
	var big: float = q.g.scale.x
	puff(tip, [JUICE[e[0]], "ffffff"], 10, 2.2, 6, big)
	var word := "Falsche Zutat!" if not e[4] else "Perfekt gerade!" if straight >= 9 else "Gut!" if straight >= 6 else "Etwas schief" if straight >= 3 else "Ganz schön schief"
	if q.own:
		pop(tip + Vector3(0.2, 0.55, 0.4), "%s +%d" % [word, e[3]], Color("ff9d8f") if not e[4] else Kit.SUN if straight >= 9 else Color.WHITE, 0.0085)
		Sfx.play("bad" if not e[4] else "good" if straight >= 6 else "plus")
		if am_catch or am_throw:
			Sfx.buzz(35 if e[4] else 90)
	else:
		pop(tip + Vector3(0, 0.3, 0.4), "+%d" % e[3], Color.WHITE, 0.0075)
		Sfx.play("step", 0.6)
	if sim.ts[k].spit.size() == SkewerSim.FULL:
		for id: int in [sim.ts[k].thrower, sim.ts[k].catcher]:
			figs[id].set_meta("joy", 1.4)

func _splat() -> void:
	var k: int = sim.drop[0]
	if k < 0:
		return
	var q := sides[k]
	var at: Vector3 = q.g.to_global(Vector3(sim.drop[2], 0.1, 0.4))
	puff(at, [JUICE[sim.drop[1]], JUICE[sim.drop[1]], "ffffff"], 14, 2.6, 9, q.g.scale.x)
	Sfx.play("splash" if sim.drop[1] == SkewerSim.TOMATO else "thud", 0.7 if q.own else 0.35)

func points() -> Dictionary:
	var out := {}
	for k in sim.ts.size():
		for id: int in Net.teams[k]:
			out[id] = "%d" % raw.w[4 + k * 3]
	return out

func hold() -> float:
	return 2.6

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
