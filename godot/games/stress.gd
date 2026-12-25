extends Game
## Stresstest: Stufe für Stufe mehr Bälle mit echter Physik, tanzende Figuren und Konfetti.
## Man schiebt mit dem Finger mitten hindurch und merkt selbst, ab wann es hakt. Gemessen wird nebenher.

signal finished
const BALLS := [30, 80, 150, 250, 400, 600]
const DANCERS := [4, 6, 8, 12, 16, 20]
const SEC := 5.0
var level := -1
var left := 0.0
var bat: AnimatableBody3D
var finger := -1
var to := Vector3(0, 0.45, 2.0)
var balls: Array[RigidBody3D] = []
var crowd: Array[Node3D] = []
var times: PackedFloat32Array = []
var last := 0
var lines: Array[String] = []
var good := 0
var ends := false
var mats: Array[ShaderMaterial] = []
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
	Kit.add(bat, Kit.cyl(0.7, 0.75, 0.3, 40), Kit.mat(Color("ff7a2f"), 0.25), Vector3(0, -0.28, 0))
	Kit.add(bat, Kit.ball(0.36, 24), Kit.mat(Color("ff9a55"), 0.2), Vector3(0, 0.15, 0))
	bat.position = to
	add_child(bat)
	for c in Kit.COLORS:
		mats.append(Kit.toy(c, 0.3))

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
	bat.position = bat.position.lerp(to, 0.5)

func _next() -> void:
	level += 1
	left = 1.5 if quick else SEC + 1.0
	times = []
	var ball := Kit.ball(0.24, 16)
	var shape := SphereShape3D.new()
	shape.radius = 0.24
	while balls.size() < BALLS[level]:
		var b := RigidBody3D.new()
		b.mass = 0.3
		var c := CollisionShape3D.new()
		c.shape = shape
		b.add_child(c)
		Kit.add(b, ball, mats[balls.size() % mats.size()])
		b.position = Vector3(randf_range(-3.4, 3.4), 3.0 + (balls.size() % 40) * 0.12, randf_range(-4.6, 4.6))
		b.linear_damp = 0.3
		add_child(b)
		balls.append(b)
	while crowd.size() < DANCERS[level]:
		var k := crowd.size()
		var g := Node3D.new()
		var kind: String = Net.ANIMALS[k % 6][0]
		var m: Node3D = load("res://art/%s_%s.glb" % [kind, "cheer" if k % 2 else "idle"]).instantiate()
		m.scale = Vector3.ONE * 1.1
		Kit.repaint(m)
		g.add_child(m)
		var side := k % 3
		g.position = Vector3(-3.6 + (k / 3) * 1.2, 0, -6.4) if side == 0 else Vector3(-5.2 if side == 1 else 5.2, 0, -5 + (k / 3) * 1.5)
		add_child(g)
		crowd.append(g)
	main.say("Stufe %d: %d Bälle" % [level + 1, BALLS[level]], 1.4)
	Sfx.play("count", 0.6)

func frame(dt: float, _t: float) -> void:
	time += dt
	if ends:
		return
	if level < 0:
		_next()
		return
	left -= dt
	var now := Time.get_ticks_usec()
	if left < (1.0 if quick else SEC) and last:
		times.append((now - last) / 1000.0)
	last = now
	for k in crowd.size():
		var y := absf(sin(time * 6 + k))
		crowd[k].position.y = y * 0.5
		crowd[k].scale = Vector3(1.05 - y * 0.05, 0.92 + y * 0.12, 1.05 - y * 0.05)
	if randf() < dt * (3 + level * 3):
		burst(Vector3(randf_range(-3, 3), 0.5, randf_range(-4, 4)), Kit.COLORS, 24 + level * 8, 6.0, 0.12)
	for b in balls:
		if b.position.y < -2:
			b.position = Vector3(0, 3, 0)
			b.linear_velocity = Vector3.ZERO
	if left > 0:
		return
	var fps := 1000.0 / maxf(0.1, Meter.avg(times))
	var p99: float = Meter.pick(times, 0.99)
	lines.append("%d Bälle: %d Bilder/s, 99 %% unter %.0f ms" % [BALLS[level], roundi(fps), p99])
	if fps >= 50 and p99 < 34:
		good = level + 1
	if level + 1 < BALLS.size() and (fps >= 38 or quick):
		_next()
	else:
		ends = true
		Meter.rounds.append("Stresstest (flüssig bis Stufe %d von %d, Qualität %d): %s" % [good, BALLS.size(), main.quality, "; ".join(lines)])
		finished.emit()

func points() -> Dictionary:
	return {}
