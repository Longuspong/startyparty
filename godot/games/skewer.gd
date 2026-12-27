extends RtGame
## Schaschlik mit zwei Bildschirmen: Der Werfer steht hinter dem Stand und wischt seinem Partner die Zutaten zu, der Fänger schaut auf den
## Stand und sticht zu, wenn sie nah genug ist. Wer zuschaut, sieht beide Bahnen nebeneinander. Gerechnet wird in skewer_sim.gd.

const JUICE := ["8a4a26", "ef4b34", "6fc23a", "ffc21f"]
const TEAM: Array[Color] = [Color("ff4f9a"), Color("27b8ff")]
const FAR := SkewerSim.FAR
## Hand am Spieß, seine Spitze, und wie weit er beim Zustechen hochschnellt
const GRIP := 0.8
const TIP := 3.1
const STROKE := 0.5
## Wo die unterste Zutat sitzt, und der Abstand dazwischen
const FIRST := 0.5
const EVERY := 0.4
## Abstand der beiden Bahnen
const APART := 5.4
## So groß liegt eine Zutat in der Hand
const SMALL := 0.62
## Kiste unter dem Werfer
const BOX := 0.72
enum {THROW, CATCH, WATCH}
var mine := 0
var view := WATCH
var stage: Node3D
var sides: Array[Dictionary] = []
var hurry := false
var finger := -1
## Die letzten Orte des Fingers: [Zeit, Ort]
var trail: Array = []
# Werfer: was in der Hand liegt, wohin geworfen wird, der wievielte Wurf
var grab := -1
var hand: Node3D
var aim := 0.0
var code := 0.0
var thrown := 0
# Fänger: wohin der Spieß soll, der wievielte Stich, und ob der nächste Wisch zählt
var goal := 0.0
var stabs := 0
var ready_ := true
var _key := false

func make() -> Rt:
	return SkewerSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	for k in sim.ts.size():
		if me in Net.teams[k]:
			mine = k
	if plays:
		view = CATCH if sim.ts[mine].catcher == me else THROW if sim.ts[mine].thrower == me else WATCH
	Kulisse.side(self, "wiese", {back = 5.0, y = -0.5})
	main.cam.fov = [46.0, 50.0, 40.0][view]
	# Die Bahn läuft vom Stand zum Fänger. Der Werfer schaut in die andere Richtung
	stage = Node3D.new()
	add_child(stage)
	if view == THROW:
		stage.rotation.y = PI
		stage.position.z = FAR
	for k in sim.ts.size():
		sides.append(_side(k))
	if view == THROW:
		hand = _all(stage)

func _own(k: int) -> bool:
	return k == mine and view != WATCH

## Alle vier Zutaten an einem Ort, gezeigt wird höchstens eine
func _all(to: Node3D) -> Node3D:
	var n := Node3D.new()
	to.add_child(n)
	for kind in 4:
		Zutat.food(kind).node(n).visible = false
	return n

## Bahn eines Teams
func _side(k: int) -> Dictionary:
	var q: Dictionary = sim.ts[k]
	var own := _own(k)
	var c := TEAM[k]
	var g := Node3D.new()
	stage.add_child(g)
	g.position.x = (k * 2 - 1) * 2.0 if view == WATCH else 0.0 if k == mine else APART
	var b := Bau.new()
	# Steg mit Kanten in der Teamfarbe
	b.m(Bau.box(3.3, 0.7, FAR + 3.0), "d9a066", 0, -0.3, FAR / 2 - 0.2)
	for i in 17:
		b.m(Bau.box(3.3, 0.02, 0.035), "b27c46", 0, 0.055, -1.5 + i * 0.6)
	for x: float in [-1.7, 1.7]:
		b.m(Bau.rbox(0.14, 0.7, FAR + 3.0, 0.05), c, x, -0.24, FAR / 2 - 0.2, {lit = 0.35})
	# Tresen mit den vier Schüsseln
	b.m(Bau.rbox(2.75, 0.09, 0.78, 0.04), "fffaf0", 0, 0.95, 0).m(Bau.rbox(2.6, 0.86, 0.6, 0.05), c, 0, 0.48, 0, {lit = 0.2})
	for i in 5:
		b.m(Bau.rbox(0.26, 0.84, 0.62, 0.03), "fff3dc", -1.04 + i * 0.52, 0.48, 0, {lit = 0.15})
	for i in 4:
		var x := SkewerSim.bowl(i)
		b.m(Bau.cyl(0.29, 0.2, 0.16, 20), "ffffff", x, 1.07, 0).m(Bau.torus(0.29, 0.025, 6, 24), c, x, 1.15, 0, {rx = PI / 2, lit = 0.3})
		for j in 3:
			b.put(Zutat.food(i), x + [-0.12, 0.12, 0.0][j], [1.17, 1.17, 1.32][j], [0.06, 0.03, -0.05][j], 0.48, j * 1.7 + i)
	# Dach über dem Stand. Dem Werfer nähme es die Sicht
	if not own or view != THROW:
		for x: float in [-1.5, 1.5]:
			b.m(Bau.cyl(0.05, 0.05, 2.5, 8), "fffaf0", x, 1.25, 0.1).m(Bau.cyl(0.05, 0.05, 2.5, 8), "fffaf0", x, 1.25, -1.15)
		for i in 8:
			var x := -1.4 + i * 0.4
			b.m(Bau.box(0.4, 0.06, 1.6), c if i % 2 else Color("fff3dc"), x, 2.62, -0.45, {rx = 0.24, lit = 0.25})
			b.m(Bau.cyl(0.2, 0.2, 0.05, 14), c if i % 2 else Color("fff3dc"), x, 2.42, 0.34, {rx = PI / 2, lit = 0.25})
	b.node(g)
	var th := fig(q.thrower, 0.9)
	# Er steht auf einer Kiste, sonst verschwände er hinter den Schüsseln
	hang(g, th, Vector3(0, BOX, -0.75))
	hang(g, tag(q.thrower, _size(16)), Vector3(0, 0.45, 0.45))
	# Spieß mit einer Pfote am Griff
	var spit := Zutat.stick(TIP - GRIP + 0.12).node(g)
	Bau.one(Bau.ball(0.17, 14), tint(q.catcher), {sy = 0.85}).node(spit, 0.02, -0.12, 0.02)
	var ca: Node3D = null
	if q.catcher != q.thrower:
		ca = fig(q.catcher, 0.95)
		hang(g, ca)
		ca.rotation.y = PI
		hang(g, tag(q.catcher, _size(12)), Vector3(0, 0.1, FAR + (0.9 if view == WATCH else -0.7)))
	# Man selbst steht hinter der Kamera
	if own:
		var f := figs[me] as Node3D
		f.visible = false
		signs[me].visible = false
	var pool: Array[Node3D] = []
	var shades: Array[Node3D] = []
	for i in 3:
		pool.append(_all(g))
		shades.append(hang(g, blot(0.3, 0.3)))
	# Zieht sich um die Zutat zusammen: weiß heißt gleich, grün heißt jetzt
	var rings: Array[Node3D] = []
	if own and view == CATCH:
		for col: Color in [Color(1, 1, 1, 0.9), Color("5dff6a")]:
			var r := Kit.ring(1.0, 0.07, Kit.glow(col))
			g.add_child(r)
			r.rotation.x = PI / 2
			r.visible = false
			rings.append(r)
	# Der Wind: so viele Pfeile wie Stärke, sie ziehen in seine Richtung
	var gusts: Array[Node3D] = []
	for i in 3 if own and view == THROW else 0:
		var n := Bau.one(Bau.shape([[-0.2, 0.3], [0.02, 0.3], [0.26, 0], [0.02, -0.3], [-0.2, -0.3], [0.04, 0]], 0.05), "ffffff", {lit = 1.0}).node(g, 0, 0, 0, false)
		gusts.append(n)
	return {g = g, th = th, ca = ca, spit = spit, bits = [] as Array[Node3D], pool = pool, shades = shades, rings = rings, gusts = gusts, board = _board(g, k), x = q.x, blow = 0.0}

## Tafel mit der Bestellung, genauso von unten nach oben wie der Spieß. Sie steht dem gegenüber, der sie lesen soll
func _board(g: Node3D, k: int) -> Dictionary:
	var n := Node3D.new()
	g.add_child(n)
	var at := Vector3(0, 3.75, FAR + 1.6) if view == THROW else Vector3(0, 3.6, -1.5)
	n.position = at
	n.rotation.y = PI if view == THROW else 0.0
	n.scale = Vector3.ONE * (1.05 if view == THROW else 1.2)
	var b := Bau.new()
	b.m(Bau.rbox(1.75, 3.0, 0.12, 0.08), "8a5a34", 0, 1.35, 0).m(Bau.rbox(1.55, 2.8, 0.14, 0.05), "2f4a43", 0, 1.35, 0.01, {lit = 0.15})
	for x: float in [-0.7, 0.7]:
		b.m(Bau.cyl(0.05, 0.05, at.y, 8), "8a5a34", x, -at.y / 2 / n.scale.x, -0.03)
	b.put(Zutat.stick(2.55), 0.0, 0.2, 0.2)
	for i in sim.order.size():
		b.put(Zutat.food(sim.order[i]), 0, 0.45 + i * 0.46, 0.24, 0.92)
	b.node(n)
	var arrow := Bau.one(Bau.cone(0.15, 0.28, 3), Bau.SUN, {rz = -PI / 2, lit = 0.8}).node(n, 0, 0, 0.2, false)
	# Haken und Kreuze für das, was schon steckt
	var marks: Array = []
	for i in SkewerSim.FULL:
		var yes := Bau.one(Bau.tube([Vector3(-0.13, 0.01, 0), Vector3(-0.03, -0.1, 0), Vector3(0.16, 0.13, 0)], 0.04, 6), "8df27a", {lit = 0.9}).node(n, 0.58, 0.45 + i * 0.46, 0.2, false)
		var no := Bau.new().m(Bau.box(0.3, 0.07, 0.05), "ff7a6b", 0, 0, 0, {rz = PI / 4, lit = 0.9}).m(Bau.box(0.3, 0.07, 0.05), "ff7a6b", 0, 0, 0, {rz = -PI / 4, lit = 0.9}).node(n, 0.58, 0.45 + i * 0.46, 0.2, false)
		marks.append([yes, no])
	return {arrow = arrow, marks = marks}

## Schriftgröße, die so weit weg gut lesbar ist
func _size(far: float) -> float:
	return far * tan(deg_to_rad(main.cam.fov) / 2) * 0.00105

## Alles, was erst im Spiel auftaucht, schon vor dem Start einmal winzig zeigen, sonst hängt das Handy beim ersten Wurf
func warm(at: Vector3) -> void:
	super(at)
	var q := sides[mine]
	var bits: Array = [q.pool[0], q.board.arrow, q.shades[0]] + q.board.marks[0] + q.rings + q.gusts.slice(0, 1)
	bits = bits.map(func(n: Node3D) -> Node3D:
		var c: Node3D = n.duplicate()
		add_child(c)
		c.position = at
		c.scale = Vector3.ONE * 0.004
		c.visible = true
		for b in c.get_children():
			if b is Node3D:
				b.visible = true
		return c)
	await get_tree().create_timer(1.0).timeout
	for b: Node3D in bits:
		b.queue_free()

func begin() -> void:
	if view == THROW:
		main.say("Zutat nach vorn wischen!", 3.0)
	elif view == CATCH:
		main.say("Spieß drunter, hochwischen!", 3.0)

func look(snap: bool) -> void:
	var pts := []
	# Quer reichen die Anzeigen weiter ins Bild
	var top := 0.09 if main.upright() else 0.16
	match view:
		THROW:
			for x: float in [-1, 1]:
				pts.append_array([Vector3(x * 1.3, 0.8, FAR + 0.1), Vector3(x * 1.5, 0, 0), Vector3(x * 1.5, 4.2, 0), Vector3(x * 1.0, 6.6, -1.6)])
			main.aim(Vector3(0, 2.4, 2), 13, 0, pts, top, 0.09, snap)
		CATCH:
			for x: float in [-1, 1]:
				pts.append_array([Vector3(x * 1.5, 0.45, FAR), Vector3(x * 1.5, 4.0, FAR), Vector3(x * 1.1, 6.9, -1.5)])
			main.aim(Vector3(0, 2.6, FAR), 10, 0, pts, top, 0.03, snap)
		WATCH:
			for x: float in [-1, 1]:
				pts.append_array([Vector3(x * 3.6, 0, FAR + 0.6), Vector3(x * 3.6, 4.0, FAR), Vector3(x * 3.0, 6.9, -1.5)])
			main.aim(Vector3(0, 2.6, FAR), 16, 0, pts, top, 0.03, snap)

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if view == WATCH or _ended:
		return
	if down and finger < 0:
		finger = i
		trail = [[time, at]]
		ready_ = true
		if view == THROW:
			grab = _bowl_at(at)
			_carry(at)
			Sfx.play("tap", 0.6)
	elif not down and i == finger:
		_trace(at)
		finger = -1
		if grab >= 0:
			_flick(at)
			grab = -1

func drag(i: int, at: Vector2, _t: float) -> void:
	if i != finger:
		return
	var last: Vector2 = trail[-1][1]
	_trace(at)
	if view == THROW:
		_carry(at)
		# Wer weit genug gewischt hat, muss nicht erst loslassen
		if grab >= 0 and at.y < main.size().y * 0.45 and _flick(at):
			grab = -1
		return
	var way: Vector2 = at - trail[0][1]
	var up: float = -way.y / main.size().y
	if up > 0.034 and -way.y > absf(way.x) * 1.2:
		if ready_:
			ready_ = false
			_stab()
	else:
		# Beim Wischen nach oben bleibt der Spieß, wo er ist
		goal = clampf(goal + (at.x - last.x) * _unit() * 1.25, -SkewerSim.WIDE, SkewerSim.WIDE)
		if up < 0.008:
			ready_ = true

## Merkt sich die letzte Zehntelsekunde des Fingers
func _trace(at: Vector2) -> void:
	trail.append([time, at])
	while trail.size() > 2 and trail[0][0] < time - 0.12:
		trail.pop_front()

func _stab() -> void:
	stabs += 1
	Sfx.play("whoosh", 0.5)

## So breit ist ein Bildpunkt am Spieß
func _unit() -> float:
	return 2 * tan(deg_to_rad(main.cam.fov) / 2) * (main.cam.position.z - FAR) / main.size().y

func _bowl_at(at: Vector2) -> int:
	var best := 0
	var near := INF
	for i in 4:
		var d := absf(main.cam.unproject_position(sides[mine].g.to_global(Vector3(SkewerSim.bowl(i), 1.1, 0))).x - at.x)
		if d < near:
			near = d
			best = i
	return best

func _carry(at: Vector2) -> void:
	if hand:
		hand.position = stage.to_local(main.wall(at, FAR)) + Vector3(0, 0.12, 0)

## Geworfen wird dorthin, wohin der Wisch zeigt. Zu kurz gewischt: Die Zutat fällt zurück in die Schüssel
func _flick(at: Vector2) -> bool:
	var way: Vector2 = at - trail[0][1]
	if way.y > -main.size().y * 0.03 or absf(way.x) > -way.y * 2.5:
		return false
	var to: Vector2 = main.cam.unproject_position(sides[mine].g.to_global(Vector3(0, SkewerSim.HIGH, FAR)))
	to.x = at.x + way.x / -way.y * maxf(0, at.y - to.y)
	aim = clampf(sides[mine].g.to_local(main.wall(to, 0.0)).x / SkewerSim.AIM, -1, 1)
	code = SkewerSim.code(grab, thrown)
	thrown += 1
	return true

func frame(dt: float, t: float) -> void:
	if view == CATCH:
		for q: Array in [[KEY_LEFT, -1], [KEY_A, -1], [KEY_RIGHT, 1], [KEY_D, 1]]:
			if Input.is_physical_key_pressed(q[0]):
				goal = clampf(goal + q[1] * dt * 3.0, -SkewerSim.WIDE, SkewerSim.WIDE)
		var key := Input.is_physical_key_pressed(KEY_UP) or Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_SPACE)
		if key and not _key and t > 0:
			_stab()
		_key = key
		steer(goal / SkewerSim.WIDE, (stabs % 50) / 100.0, true)
	elif view == THROW:
		steer(aim, code, thrown > 0)
	super(dt, t)

func draw(dt: float, t: float) -> void:
	for k in sides.size():
		_team(k, sides[k], dt, t)
	if hand:
		_show(hand, grab if t > 0 and not _ended and sim.ts[mine].spit.size() < SkewerSim.FULL else -1)
		hand.scale = Vector3.ONE * SMALL * 1.15
	if rose("throws", raw.w[0]):
		Sfx.play("whoosh", 0.7)
	if rose("pins", raw.w[1]):
		_pinned()
	if rose("drops", raw.w[2]):
		_splat()
	if rose("misses", raw.w[4]):
		_missed()
	if raw.w[3] >= 0 and not hurry and not _ended and t > 0:
		hurry = true
		if sim.ts.any(func(o: Dictionary) -> bool: return o.spit.size() < SkewerSim.FULL):
			main.say("Ein Spieß ist fertig! Noch %d Sekunden." % int(SkewerSim.LAST), 2.0)

func _show(n: Node3D, kind: int) -> void:
	for i in 4:
		n.get_child(i).visible = i == kind

func _team(k: int, q: Dictionary, dt: float, t: float) -> void:
	var o: Dictionary = sim.ts[k]
	var own := _own(k)
	var x: float = s.p[o.catcher][0]
	# Zustechen: schnellt hoch und kommt langsamer zurück
	var since: float = SkewerSim.REST - s.w[7 + k * 3]
	var up := 0.0 if since >= SkewerSim.REST else minf(1, since / 0.06) * (1 - smoothstep(0.1, SkewerSim.REST, since))
	q.spit.position = Vector3(x, GRIP + up * STROKE, FAR)
	if q.ca:
		var went: float = x - q.x
		var hop := trot(q.ca, absf(went), 3.4, 0.1) + breathe(q.ca, dt)
		q.ca.position = Vector3(x + 0.62, hop, FAR + 0.25)
	q.x = x
	var threw: bool = o.cool > SkewerSim.COOL - 0.18
	q.th.position.y = BOX + breathe(q.th, dt) + (0.12 if threw else 0.0)
	# Zutaten in der Luft
	for i in q.pool.size():
		var n: Node3D = q.pool[i]
		var there: bool = i < o.items.size()
		_show(n, o.items[i][0] if there else -1)
		q.shades[i].visible = there
		if there:
			var e: Array = o.items[i]
			var u: float = e[4] / SkewerSim.FLY[e[0]]
			n.position = SkewerSim.place(e, e[4])
			n.scale = Vector3.ONE * lerpf(SMALL, 1.0, minf(1, u * 2))
			# Kurz vor dem Spieß liegt sie flach, bereit zum Aufspießen
			n.rotation = Vector3((1 - minf(1, u)) * TAU, 0, 0) if e[0] != SkewerSim.SALAD else Vector3(0, u * 3, sin(u * TAU * 1.5 + PI / 2) * 0.5 * (1 - minf(1, u)))
			q.shades[i].position = Vector3(n.position.x, 0.07, n.position.z)
	for r: Node3D in q.rings:
		r.visible = false
	# Sind zwei in der Luft, gilt der Ring der ersten, die noch zu erwischen ist
	for i in o.items.size() if q.rings.size() and o.spit.size() < SkewerSim.FULL else 0:
		var e: Array = o.items[i]
		var left: float = SkewerSim.FLY[e[0]] - e[4]
		if left < 0.9 and left > -SkewerSim.SOON:
			var r: Node3D = q.rings[1 if left < SkewerSim.SOON else 0]
			r.visible = true
			r.position = q.pool[i].position
			r.scale = Vector3.ONE * (0.46 + 1.0 * maxf(0, left))
			break
	# Was schon steckt, rutscht von der Spitze an seinen Platz
	while q.bits.size() > o.spit.size():
		q.bits.pop_back().queue_free()
	for i in o.spit.size():
		var e: Array = o.spit[i]
		if i >= q.bits.size():
			var n := Zutat.food(e[0]).node(q.spit)
			n.position = Vector3(0, TIP - GRIP, 0)
			q.bits.append(n)
		var n: Node3D = q.bits[i]
		n.position = Vector3(e[1] * 0.8, move_toward(n.position.y, FIRST + i * EVERY, dt * 7), 0)
		n.rotation.z = -e[1] * 1.3 - e[2] * 1.8
	# Wind
	var full: bool = o.spit.size() >= SkewerSim.FULL
	var w: int = sim.wind(k)
	q.blow = fposmod(q.blow + dt * (0.35 + absi(w) * 0.25), 1.0)
	for i in q.gusts.size():
		var n: Node3D = q.gusts[i]
		n.visible = i < absi(w) and not full and t > -3
		if n.visible:
			var go: float = (i - (absi(w) - 1) / 2.0) * 0.42 + (q.blow - 0.5) * 0.3
			n.position = Vector3(go * signi(w), 0.75, FAR * 0.42)
			n.rotation.y = 0.0 if w > 0 else PI
	# Tafel
	var done: int = o.spit.size()
	q.board.arrow.visible = done < SkewerSim.FULL
	q.board.arrow.position = Vector3(-0.58 + sin(time * 7) * 0.05, 0.45 + done * 0.46, 0.2)
	for i in SkewerSim.FULL:
		for j in 2:
			q.board.marks[i][j].visible = i < done and o.spit[i][4] == 1 - j

## Text über der Spitze, in der eigenen Bahn groß genug und nie aus dem Bild
func _word(k: int, text: String, c: Color) -> void:
	var q := sides[k]
	var own := _own(k)
	var x: float = sim.ts[k].x
	var at := Vector3(clampf(x, -0.45, 0.45) if own else x, TIP + 0.95, FAR)
	pop(q.g.to_global(at), text, c, _size(main.cam.position.distance_to(q.g.to_global(at))) * 1.25)

func _pinned() -> void:
	var k: int = sim.pin[0]
	if k < 0 or sim.pin[1] >= sim.ts[k].spit.size():
		return
	var e: Array = sim.ts[k].spit[sim.pin[1]]
	var straight: int = e[3] - (SkewerSim.RIGHT_POINTS if e[4] else 0)
	puff(sides[k].g.to_global(Vector3(sim.ts[k].x, TIP + 0.3, FAR)), [JUICE[e[0]], "ffffff"], 10, 2.2, 6, 0.8)
	if not _own(k):
		_word(k, "+%d" % e[3], Color.WHITE)
		Sfx.play("step", 0.6)
	else:
		var word := "Falsche Zutat!" if not e[4] else "Perfekt!" if straight >= 9 else "Gut!" if straight >= 7 else "Etwas schief" if straight >= 4 else "Ganz schief"
		_word(k, "%s +%d" % [word, e[3]], Color("ff9d8f") if not e[4] else Kit.SUN if straight >= 9 else Color.WHITE)
		Sfx.play("bad" if not e[4] else "good" if straight >= 7 else "plus")
		Sfx.buzz(35 if e[4] else 90)
	if sim.ts[k].spit.size() == SkewerSim.FULL:
		for id: int in [sim.ts[k].thrower, sim.ts[k].catcher]:
			figs[id].set_meta("joy", 1.4)

func _missed() -> void:
	var k: int = sim.miss[0]
	if k >= 0 and _own(k) and sim.miss[1] != SkewerSim.AIR:
		_word(k, {SkewerSim.EARLY: "Zu früh!", SkewerSim.LATE: "Zu spät!", SkewerSim.BESIDE: "Daneben!"}[sim.miss[1]], Color("ffb3a6"))

func _splat() -> void:
	var k: int = sim.drop[0]
	if k < 0:
		return
	puff(sides[k].g.to_global(Vector3(sim.drop[2], 0.15, sim.drop[3])), [JUICE[sim.drop[1]], JUICE[sim.drop[1]], "ffffff"], 14, 2.6, 9, 0.8)
	Sfx.play("splash" if sim.drop[1] == SkewerSim.TOMATO else "thud", 0.7 if _own(k) else 0.35)

func points() -> Dictionary:
	var out := {}
	for k in sim.ts.size():
		for id: int in Net.teams[k]:
			out[id] = "%d" % raw.w[5 + k * 3]
	return out

func hold() -> float:
	return 2.6

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.fanfare(0.8)
