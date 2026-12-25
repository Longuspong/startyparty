extends Game
## Stresstest in zwei Teilen. Erst ein Grafik-Vergleich: dieselbe Szene, jedes Mal etwas anderes abgeschaltet.
## So steht im Bericht, was wirklich bremst. Danach Stufe für Stufe mehr Bälle mit echter Physik, tanzende Figuren, Konfetti.
## Man schiebt mit dem Finger mitten hindurch und merkt selbst, ab wann es hakt.

signal finished
const BALLS := [30, 80, 150, 250, 400, 600]
const DANCERS := [4, 6, 8, 12, 16, 20]
const SEC := 5.0
const TRIALS := ["alles an", "ohne Leuchten", "ohne Glättung", "ohne Schatten", "halb so viele Punkte", "nur Anzeige"]
const TRY := 1.6
## Takt-Suche vorweg, mit leerem Bild: was gibt der Bildschirm von selbst, was auf Bitte?
const ASKS := [0, 60, 120]
var asked := -1
var trial := -1
var tried: Array[float] = []
var level := -1
var left := 0.0
var wait := 0.0
var bat: AnimatableBody3D
var bat_look: Node3D
var finger := -1
var to := Vector3(0, 0.45, 2.0)
var balls: Array[RigidBody3D] = []
var many: MultiMesh
var crowd: Array[Node3D] = []
var span: Meter.Span
var lines: Array[String] = []
var good := 0
var ends := false
var quick := false

func build() -> void:
	main.mood("wiese")
	var ground := PlaneMesh.new()
	ground.size = Vector2(70, 70)
	var lawn := Kit.shader("lawn")
	Kit.add(self, ground, lawn)
	var leaf := Kit.shader("leaf")
	var rng := RandomNumberGenerator.new()
	rng.seed = 3
	var trees := []
	for i in 40:
		var a := rng.randf() * TAU
		trees.append(Kit.at(Vector3(sin(a) * rng.randf_range(6.5, 11), 0, cos(a) * rng.randf_range(8, 14)), Vector3.ONE * rng.randf_range(0.9, 1.5), Vector3(0, rng.randf() * 6, 0)))
	Kit.multi(self, Kit.tree(rng), leaf, trees)
	# Kasten
	var body := StaticBody3D.new()
	add_child(body)
	for q: Array in [[Vector3(0, -0.5, 0), Vector3(9, 1, 13), false], [Vector3(-4.2, 0.5, 0), Vector3(0.4, 1.0, 11.2), true], [Vector3(4.2, 0.5, 0), Vector3(0.4, 1.0, 11.2), true], [Vector3(0, 0.5, -5.4), Vector3(8.0, 1.0, 0.4), true], [Vector3(0, 0.5, 5.4), Vector3(8.0, 1.0, 0.4), true]]:
		var s := BoxShape3D.new()
		s.size = q[1] + (Vector3(0, 6, 0) if q[2] else Vector3.ZERO)
		var c := CollisionShape3D.new()
		c.shape = s
		c.position = q[0] + (Vector3(0, 3, 0) if q[2] else Vector3.ZERO)
		body.add_child(c)
		if q[2]:
			Kit.add(self, Kit.rbox(q[1], 0.12), Kit.mat(Color("fffbf0"), 0.4), q[0])
	bat = AnimatableBody3D.new()
	bat.sync_to_physics = false
	var cs := CollisionShape3D.new()
	var cy := CylinderShape3D.new()
	cy.radius = 0.75
	cy.height = 0.9
	cs.shape = cy
	bat.add_child(cs)
	bat.position = to
	add_child(bat)
	# Was man sieht, klebt am Finger. Der Körper für die Physik kommt im Takt der Physik nach
	bat_look = Node3D.new()
	bat_look.position = to
	add_child(bat_look)
	Kit.add(bat_look, Kit.cyl(0.7, 0.75, 0.3, 40), Kit.mat(Color("ff7a2f"), 0.25), Vector3(0, -0.28, 0))
	Kit.add(bat_look, Kit.ball(0.36, 24), Kit.mat(Color("ff9a55"), 0.2), Vector3(0, 0.15, 0))
	# Alle Bälle in einem Rutsch zeichnen
	many = MultiMesh.new()
	many.transform_format = MultiMesh.TRANSFORM_3D
	many.use_colors = true
	many.mesh = Kit.ball(0.24, 14, 7)
	many.instance_count = BALLS[-1]
	many.visible_instance_count = 0
	for i in BALLS[-1]:
		many.set_instance_color(i, Kit.COLORS[i % Kit.COLORS.size()].srgb_to_linear())
	var all := MultiMeshInstance3D.new()
	all.multimesh = many
	all.material_override = Kit.toy(Color.WHITE, 0.3, 0.0, true)
	all.custom_aabb = AABB(Vector3(-6, -3, -8), Vector3(12, 12, 16))
	add_child(all)

func look(snap: bool) -> void:
	main.aim(Vector3.ZERO, 62.0, 0.0, [Vector3(-4.5, 0, 5.6), Vector3(4.5, 0, 5.6), Vector3(-4.5, 0, -6.6), Vector3(4.5, 0, -6.6)], 0.12, 0.05, snap)

func touch(i: int, at: Vector2, down: bool, t: float) -> void:
	if down and finger < 0:
		finger = i
		drag(i, at, t)
	elif not down and i == finger:
		finger = -1

func drag(i: int, at: Vector2, _t: float) -> void:
	if i == finger:
		var q: Vector3 = main.under(at, 0.3)
		to = Vector3(clampf(q.x, -3.2, 3.2), 0.45, clampf(q.z - 0.6, -4.4, 4.4))

func _physics_process(_dt: float) -> void:
	bat.position = bat.position.lerp(to, 0.75)

func _fill(n: int, dancers: int) -> void:
	var shape := SphereShape3D.new()
	shape.radius = 0.24
	while balls.size() < n:
		var b := RigidBody3D.new()
		b.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_ON
		b.mass = 0.3
		var c := CollisionShape3D.new()
		c.shape = shape
		b.add_child(c)
		b.position = Vector3(randf_range(-3.4, 3.4), 3.0 + (balls.size() % 40) * 0.12, randf_range(-4.6, 4.6))
		b.linear_damp = 0.3
		add_child(b)
		b.reset_physics_interpolation()
		balls.append(b)
	many.visible_instance_count = n
	while crowd.size() < dancers:
		var k := crowd.size()
		var g := Node3D.new()
		var m := Kit.figure("%s_%s" % [Net.ANIMALS[k % 6][0], "cheer" if k % 2 else "idle"])
		m.scale = Vector3.ONE * 1.1
		g.add_child(m)
		var side := k % 3
		g.position = Vector3(-3.6 + (k / 3) * 1.2, 0, -6.4) if side == 0 else Vector3(-5.2 if side == 1 else 5.2, 0, -5 + (k / 3) * 1.5)
		add_child(g)
		crowd.append(g)

## Woran der Test gerade ist, fürs Sammelbuch
func step() -> String:
	if level >= 0:
		return "%d Bälle" % BALLS[level]
	return "Grafik-Vergleich" if trial >= 0 else "Takt-Suche"

func _start(sec: float, settle: float) -> void:
	left = sec
	wait = settle
	span = Meter.Span.new()

## Nur auf dem Handy: ohne 3D rechnet es fast nichts, was dann noch bremst, ist der Bildschirm-Takt
func _hunt() -> void:
	asked += 1
	if asked < ASKS.size():
		get_viewport().disable_3d = true
		# Die App selbst bremst hier nicht
		main.rate = main.FAST
		Engine.max_fps = 0
		Takt.ask(ASKS[asked])
		main.say("Takt-Suche %d von %d" % [asked + 1, ASKS.size()], 1.6)
		_start(1.2, 1.6)
		return
	Meter.add("Takt-Suche: " + "; ".join(lines))
	lines.clear()
	main.rate = 0
	main.set_rate(main.FAST)
	_trial()

## Grafik-Vergleich: immer von „alles an“ aus genau eine Sache weg
func _trial() -> void:
	trial += 1
	main.look_at_quality(3)
	main.sun.shadow_enabled = true
	get_viewport().disable_3d = false
	match trial:
		1: main.env.glow_enabled = false
		2: get_viewport().msaa_3d = Viewport.MSAA_DISABLED
		3: main.sun.shadow_enabled = false
		4: get_viewport().scaling_3d_scale = 0.7
		5: get_viewport().disable_3d = true
	if trial < TRIALS.size():
		main.say("Grafik-Vergleich %d von %d: %s" % [trial + 1, TRIALS.size(), TRIALS[trial]], 1.6)
		_start(0.4 if quick else TRY, 0.2 if quick else 0.9)
		return
	Meter.add("Grafik-Vergleich: " + "; ".join(lines))
	lines.clear()
	# Damit geht es weiter: so schnell und so schön, wie es dieses Handy sicher schafft
	if not quick and main.mobile:
		# Manche Bildschirme geben statt 120 nur 90: Hält er die, bleibt es dabei
		var most: float = minf(main.FAST, Takt.hz()) if Takt.hz() > 0 else float(main.FAST)
		if tried[0] < most * 0.9 or most < 80:
			main.set_rate(main.CALM)
		main.look_at_quality(3 if tried[0] >= 57 else (1 if maxf(tried[1], tried[4]) >= 57 else 0))
		main.keep_quality()
	_next()

func _next() -> void:
	level += 1
	_start(1.0 if quick else SEC, 0.4 if quick else 1.0)
	_fill(BALLS[level], DANCERS[level])
	main.say("Stufe %d: %d Bälle" % [level + 1, BALLS[level]], 1.4)
	Sfx.play("count", 0.6)

func frame(dt: float, _t: float) -> void:
	time += dt
	if ends:
		return
	if trial < 0:
		_fill(BALLS[0], DANCERS[0])
		if asked < 0 and main.mobile and not quick:
			_hunt()
			return
		if asked < 0 or asked >= ASKS.size():
			_trial()
			return
	if wait > 0:
		wait -= dt
	else:
		left -= dt
		span.push()
	bat_look.position = bat_look.position.lerp(to, 1.0 - exp(-dt * 40.0))
	for k in crowd.size():
		var y := absf(sin(time * 6 + k))
		crowd[k].position.y = y * 0.5
		crowd[k].scale = Vector3(1.05 - y * 0.05, 0.92 + y * 0.12, 1.05 - y * 0.05)
	if level >= 0 and randf() < dt * (3 + level * 3):
		burst(Vector3(randf_range(-3, 3), 0.5, randf_range(-4, 4)), Kit.COLORS, 24 + level * 8, 6.0, 0.12)
	for i in balls.size():
		var b := balls[i]
		many.set_instance_transform(i, Transform3D(Basis.IDENTITY, b.get_global_transform_interpolated().origin))
		if b.position.y < -2:
			b.position = Vector3(0, 3, 0)
			b.linear_velocity = Vector3.ZERO
			b.reset_physics_interpolation()
	if left > 0:
		return
	var fps := span.fps()
	if trial < 0:
		lines.append("%s %d Bilder/s (%s)" % ["Bitte um %d:" % ASKS[asked] if ASKS[asked] else "ohne Bitte:", roundi(fps), Takt.brief()])
		_hunt()
		return
	if level < 0:
		tried.append(fps)
		lines.append("%s %d Bilder/s (%s)" % [TRIALS[trial], roundi(fps), span.work()])
		_trial()
		return
	var p99 := Meter.pick(span.frames, 0.99)
	lines.append("%d Bälle: %d Bilder/s, 99 %% unter %.0f ms (%s)" % [BALLS[level], roundi(fps), p99, span.work()])
	# Flüssig heißt: rund 60 Bilder, und so gut wie nie mehr als eines ausgelassen
	if fps >= 55 and Meter.pick(span.frames, 0.98) < 36 and good == level:
		good = level + 1
	if level + 1 < BALLS.size() and (fps >= 24 or quick):
		_next()
	else:
		ends = true
		Meter.add("Stresstest (flüssig bis Stufe %d von %d, Qualität %d, Takt %d): %s" % [good, BALLS.size(), main.quality, main.rate, "; ".join(lines)])
		finished.emit()

## Geht man mittendrin hinaus, muss alles wieder an sein, und was schon gemessen ist, bleibt im Buch
func _exit_tree() -> void:
	if not ends:
		Meter.add("Stresstest abgebrochen bei %s. %s" % [step(), "; ".join(lines)])
	get_viewport().disable_3d = false
	main.sun.shadow_enabled = true
	if level < 0:
		main.look_at_quality(2)
	if asked >= 0 and trial < 0:
		main.rate = 0

func points() -> Dictionary:
	return {}
