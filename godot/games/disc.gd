extends Game
## Kreiselwurf: fünf Bahnen hintereinander. Gerechnet wird in disc_sim.gd.

const LOOK: Array[Color] = [Color("3a9bff"), Color("ef476f")]
const LEASH := 0.7
const HIGH := 1.05
const HELD := 1.7
const REST := DiscSim.Z0 - 0.6
const FAR := 22.8
const GOLD := Color("ff9f1c")
const START_X := [0.0, -2.1, 2.1, -4.0]
const HINTS := { frei = "Wirf die Scheibe in den Korb!", baum = "Bäume im Weg: im Bogen außen herum!", schneise = "Drehen, dann schnell gerade hindurch!", aussen = "Nur eine Seite ist frei!", versteckt = "Gut versteckt: im weiten Bogen dahinter!", nadel = "Nadelöhr: straff mitten hindurch!" }

var lanes: Array = []
var stage: Array = []
var people := {}
var bots := {}
var view := 0.0
# Eigener Wurf
var finger := -1
var pts: Array = []
var anchor := Vector2.ZERO
var way := INF
var sum := 0.0
var run := 0.0
var most := 0.0
var lit := 0
var landed := 0
var next_at := 0.0
var hand: Node3D
var arcs: Array[StandardMaterial3D] = []
var spinner: Node3D
var plan: Array[MeshInstance3D] = []
var trail := { path = [], from = -99.0, sec = 1.0, c = Color.WHITE, lane = 0 }
var dots: Array[MeshInstance3D] = []
var flies: Array = []
var hold := Vector3(0, HIGH, REST)
var vel := Vector3.ZERO
var whirl := 0.0
var throws := 0
var now := -9.0
var winner := 0
var won_at := INF
var cam_z := 0.0
var fit := Vector2.ONE

func build() -> void:
	main.mood("wiese")
	lanes = DiscSim.course(Net.game_seed)
	var ground := PlaneMesh.new()
	ground.size = Vector2(70, FAR * 5 + 60)
	Kit.add(self, ground, Kit.shader("lawn"), Vector3(0, 0, -FAR * 2))
	var leaf := Kit.shader("leaf")
	var rng := RandomNumberGenerator.new()
	rng.seed = Net.game_seed
	var all := []
	for k in lanes.size():
		var woods := {}
		all.append(woods)
		stage.append(_lane(k, leaf, rng))
		# Wald und Blumen am Rand
		for i in 34:
			var side := -1.0 if i % 2 else 1.0
			var x := side * rng.randf_range(6.9, 12.0)
			var z := -k * FAR + rng.randf_range(-13.0, 10.0)
			var key: String = ["tree", "pine", "bush", "bush", "rock"][rng.randi() % 5]
			if not woods.has(key):
				woods[key] = []
			var s := rng.randf_range(0.9, 1.6)
			woods[key].append(Kit.at(Vector3(x, 0, z), Vector3(s, s, s), Vector3(0, rng.randf() * TAU, 0)))
		for i in 26:
			var key: String = ["f0", "f1", "f2"][rng.randi() % 3]
			if not woods.has(key):
				woods[key] = []
			var x := (1.0 if rng.randf() < 0.5 else -1.0) * rng.randf_range(5.5, 6.6)
			woods[key].append(Kit.at(Vector3(x, 0, -k * FAR + rng.randf_range(-13.0, 10.0)), Vector3.ONE * rng.randf_range(1.0, 1.7), Vector3(0, rng.randf() * TAU, 0)))
	# Je Bahn ein eigenes Paket: Was nicht im Bild ist, wird so auch nicht gezeichnet
	var plants := { tree = Kit.tree(rng), pine = Kit.pine(rng), bush = Kit.bush(rng), rock = Kit.rock(rng), f0 = Kit.flower(Color("ff8fab")), f1 = Kit.flower(Color.WHITE), f2 = Kit.flower(Color("b79cff")) }
	for woods: Dictionary in all:
		for key: String in woods:
			Kit.multi(self, plants[key], leaf, woods[key], not key.begins_with("f"))
	var order := ([me] if plays else []) + ids.filter(func(i: int) -> bool: return i != me)
	var spots := START_X if plays else [-1.5, 1.5, -4.5, 4.5]
	for k in order.size():
		var id: int = order[k]
		var f := fig(id, 0.98 if id == me else 0.8)
		var tag := name_tag("" if id == me else Net.animal(id)[1], 0.0075)
		people[id] = { x = spots[k], lane = 0, at = 0.0, tag = tag, done = false, q = [] }
		f.rotation.y = PI
	for id: int in ids:
		if id < 0 and host:
			bots[id] = DiscSim.bot(lanes, Net.game_seed + id)
	hand = _disc(tint(me) if plays else Color.WHITE)
	spinner = Node3D.new()
	add_child(spinner)
	for i in 3:
		var m := Kit.glow(Color.WHITE)
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
		for q in 17:
			var a := i * TAU / 3 + q / 16.0 * TAU * 0.28
			for r: float in [0.94, 1.18]:
				st.add_vertex(Vector3(sin(a) * r, 0, cos(a) * r))
		var g := Kit.add(spinner, st.commit(), m)
		g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		arcs.append(m)
	for i in 6:
		plan.append(_dot(0.13))
	for i in 26:
		dots.append(_dot(0.1))

func _dot(r: float) -> MeshInstance3D:
	var d := Kit.add(self, Kit.ball(r, 10), Kit.glow(Color.WHITE, false, r > 0.12))
	d.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	d.visible = false
	return d

## Die Stücke der Ketten an den Körben werden zusammen gezeichnet
var link: Mesh
var steel: Material

func _lane(k: int, leaf: ShaderMaterial, rng: RandomNumberGenerator) -> Dictionary:
	var L: Dictionary = lanes[k]
	var root := Node3D.new()
	root.position.z = -k * FAR
	add_child(root)
	var g := Node3D.new()
	g.position = Vector3(L.basket[0], 0, L.basket[1])
	root.add_child(g)
	var gold := Kit.mat(GOLD, 0.35)
	if not link:
		link = Kit.cyl(0.018, 0.018, 0.86, 6)
		steel = Kit.mat(Color("c9cede"), 0.3, 0.7)
	Kit.add(g, Kit.cyl(0.08, 0.08, 1.75, 14), Kit.mat(Color("5d566b"), 0.5), Vector3(0, 0.87, 0))
	Kit.add(g, Kit.cyl(0.92, 0.7, 0.38, 32), gold, Vector3(0, 0.62, 0))
	Kit.add(g, Kit.cyl(0.8, 0.8, 0.03, 32), Kit.mat(Color("fff6e4"), 0.7), Vector3(0, 0.815, 0))
	for q: Array in [[0.87, 0.075, 0.84], [0.5, 0.06, 1.62]]:
		var r := Kit.ring(q[0], q[1], gold)
		r.scale.y = 1
		r.position.y = q[2]
		r.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		g.add_child(r)
	var chains: Array[Node3D] = []
	for i in 12:
		var a := i / 12.0 * TAU
		var c := Node3D.new()
		c.position = Vector3(sin(a) * 0.48, 1.6, cos(a) * 0.48)
		c.rotation.y = a
		g.add_child(c)
		gather(Kit.add(c, link, steel, Vector3(0, -0.4, -0.16), Vector3(0.4, 0, 0)))
		chains.append(c)
	var spot := Kit.ring(DiscSim.BASKET + 0.14, 0.05, Kit.glow(Color(1, 1, 1, 0.85)))
	spot.position.y = 0.04
	g.add_child(spot)
	var num := name_tag(str(k + 1), 0.0105)
	remove_child(num)
	num.position = Vector3(0, 2.25, 0)
	num.modulate = Color("ffd166")
	g.add_child(num)
	Kit.add(root, Kit.cyl(0.95, 1.0, 0.08, 40), Kit.mat(Color("f7f1e6"), 0.6), Vector3(0, 0.04, DiscSim.Z0 + 0.5))
	var trees: Array[Node3D] = []
	var mesh := [Kit.tree(rng), Kit.tree(rng)]
	for i in L.trees.size():
		var t := Kit.add(root, mesh[i % 2], leaf, Vector3(L.trees[i][0], 0, L.trees[i][1]), Vector3(0, i * 1.7, 0), Vector3.ONE * 1.22)
		trees.append(t)
	return { root = root, g = g, chains = chains, trees = trees, shake = 0.0, spot = spot }

func _disc(c: Color) -> Node3D:
	var g := Node3D.new()
	add_child(g)
	Kit.add(g, Kit.cyl(0.36, 0.42, 0.08, 36), Kit.mat(c, 0.3))
	Kit.add(g, Kit.cyl(0.24, 0.36, 0.045, 36), Kit.mat(c.lightened(0.12), 0.3), Vector3(0, 0.06, 0))
	Kit.add(g, Kit.rbox(Vector3(0.3, 0.02, 0.07), 0.009), Kit.mat(Color.WHITE, 0.5), Vector3(0.1, 0.086, 0))
	g.visible = false
	return g

func look(snap: bool) -> void:
	cam_z = -view * FAR
	const X := DiscSim.W - 0.6
	main.aim(Vector3(0, 0, cam_z - 0.5), 65.0, 0.0, [Vector3(-X, 0, cam_z), Vector3(X, 0, cam_z), Vector3(0, 0, cam_z + 8.9), Vector3(0, 0, cam_z - 9.6)], 0.09, 0.02, snap or true)

# ---------- Eingabe: Die Scheibe hängt am Finger, loslassen wirft ----------

func _px(x: float, z: float) -> Vector2:
	return main.cam.unproject_position(Vector3(x, HIGH, z + cam_z))

## Die Wiese auf dem Bildschirm: Abwurfstelle, Richtung zum Ziel und Länge
func _field() -> Dictionary:
	var o := _px(0, DiscSim.Z0)
	var f := _px(0, DiscSim.Z0 - 16)
	return { o = o, len = o.distance_to(f), d = (f - o).normalized() }

func spin() -> float:
	return absf(sum) / TAU

func _reset() -> void:
	sum = 0
	run = 0
	way = INF
	pts = []
	most = 0
	lit = 0

func touch(i: int, at: Vector2, down: bool, t: float) -> void:
	if down:
		if plays and finger < 0 and now >= 0 and landed < DiscSim.LANES:
			finger = i
			_reset()
			anchor = at
			pts.append([at, t])
	elif i == finger:
		finger = -1
		_throw(t)

func drag(i: int, at: Vector2, t: float) -> void:
	if i != finger or (pts.size() and at.distance_to(pts[-1][0]) < 2):
		return
	pts.append([at, t])
	var d := at - anchor
	if d.length() < 14:
		return
	var a := atan2(d.y, d.x)
	if way != INF:
		var turn := wrapf(a - way, -PI, PI)
		# Spitze Kehrtwenden sind kein Drehen
		if absf(turn) < 2:
			if run and signf(turn) != signf(run) and absf(turn) > 0.05:
				run = 0
			run += turn
			sum += turn
			if signf(run) != signf(sum) and absf(run) > 2.2:
				sum = run
	way = a
	anchor = at
	most = maxf(most, spin())
	var n := mini(3, int(spin() / DiscSim.LOADED * 3))
	if n > lit and spin() > 0.3:
		Sfx.play("go" if n == 3 else "count", 0.6, 0.8 + n * 0.12)
		Sfx.buzz(35 if n == 3 else 12, 0.6)
	lit = n

## Was gerade geworfen würde: Der Zug wird auf dem Bildschirm verdoppelt, dort landet sie
func _aim(t: float) -> Dictionary:
	if pts.size() < 2:
		return {}
	var f := _field()
	var side := Vector2(-f.d.y, f.d.x)
	var list := []
	for q: Array in pts:
		list.append([(q[0] as Vector2).dot(side) / f.len, (q[0] as Vector2).dot(f.d) / f.len, q[1]])
	list.append([list[-1][0], list[-1][1], maxf(t, list[-1][2])])
	var k := DiscSim.stroke_of(list, spin() >= DiscSim.LOADED, most > 0.6)
	if k.is_empty():
		return {}
	var at: Vector3 = main.under(f.o + (f.d * k.dv + side * k.du) * DiscSim.ZOOM * f.len, HIGH)
	var dz := DiscSim.Z0 - (at.z - cam_z)
	var a := atan2(at.x, dz)
	if absf(a) > 1.25:
		return {}
	return DiscSim.throw_of(k, a, sqrt(at.x * at.x + dz * dz))

func _throw(t: float) -> void:
	var w := _aim(t)
	var loaded := spin() >= DiscSim.LOADED
	_reset()
	if now < next_at or landed >= DiscSim.LANES or closing >= 0 or seconds_left(now) <= 0:
		return
	if w.is_empty():
		main.say("Zieh sie nach oben, zum Korb!", 1.4)
		return
	var f := launch(me, now, landed, w, hold)
	Net.tell("throw", [now, landed, w])
	throws += 1
	next_at = now + f.sec + (DiscSim.NEXT if f.hit else DiscSim.AGAIN)
	Sfx.play("whoosh", 0.9, 1.25 if w.s else 0.95)
	Sfx.buzz(24, 0.6)
	if w.s or absf(w.b) > 0.55:
		pop(Vector3(0, 2.4, DiscSim.Z0 + cam_z), "Straffer Schuss!" if w.s else "Weiter Bogen!", Color("ff8fab") if w.s else Color("8fd3ff"), 0.009)
	trail = { path = f.path, from = now, sec = f.sec, c = LOOK[1 if w.s else 0], lane = landed }
	if loaded and not w.s and absf(w.b) < 0.55 and throws < 9:
		main.say("Nach dem Drehen schneller ziehen!", 1.6)

func launch(id: int, t: float, lane: int, w: Dictionary, from := Vector3.INF) -> Dictionary:
	var f := DiscSim.fly(lanes[lane], w)
	var p: Dictionary = people[id]
	if from == Vector3.INF:
		from = Vector3(p.x, HIGH, DiscSim.Z0)
	# Die Scheibe hing schon ein Stück weiter vorn: von dort auf die Bahn einschwenken
	var u0 := 0.0
	var near := INF
	for i in int(f.path.size() * 0.6):
		var d := Vector2(f.path[i][0] - from.x, f.path[i][1] - from.z).length()
		if d < near and id == me:
			near = d
			u0 = i / float(maxi(1, f.path.size() - 1))
	var s: Array = f.path[int(round(u0 * (f.path.size() - 1)))]
	var g := _disc(tint(id))
	var r := Kit.Ribbon.new(Color(LOOK[1 if w.s else 0], 0.6), 0.2, 12)
	add_child(r)
	flies.append({ id = id, t = t, f = f, w = w, g = g, off = from - Vector3(s[0], HIGH, s[1]), u0 = u0, lane = lane, down = false, r = r })
	figs[id].set_meta("swing", 1.0)
	return f

func heard(id: int, what: String, d: Array) -> void:
	if what == "throw" and people.has(id):
		launch(id, d[0], d[1], d[2])
	elif what == "bot":
		launch(d[0], d[1], d[2], d[3])
	elif what == "won":
		_won(d[0], d[1])

func _won(id: int, t: float) -> void:
	if t < won_at:
		won_at = t
		winner = id
		main.say("Du hast alle Körbe!" if id == me else "%s hat alle Körbe!" % Net.animal(id)[1], 2.0)

func points() -> Dictionary:
	var out := {}
	for id: int in people:
		out[id] = "%d/5" % people[id].lane
	return out

func seconds_left(t: float) -> float:
	var end := minf(DiscSim.TIME, won_at + DiscSim.RACE)
	return maxf(0, end - maxf(0, t))

func extra() -> String:
	return "%d Würfe, %d Körbe" % [throws, landed]

func frame(dt: float, t: float) -> void:
	time += dt
	now = t
	if not plays:
		# Wer zuschaut, sieht die Bahn, auf der die Spitze gerade wirft
		landed = people.values().reduce(func(n: int, p: Dictionary) -> int: return maxi(n, p.lane), 0)
	view = lerpf(view, minf(landed, DiscSim.LANES - 1), 1.0 - exp(-dt * 5)) if t > next_at - 0.75 else view
	for id: int in bots:
		var l: Array = bots[id]
		while l.size() and l[0][0] <= t and seconds_left(t) > 0:
			var q: Array = l.pop_front()
			launch(id, q[0], q[1], q[2])
			if Net.online:
				Net.tell("bot", [id, q[0], q[1], q[2]])
	_hand(dt, t)
	_flights(dt, t)
	_marks(t)
	for k in stage.size():
		var s: Dictionary = stage[k]
		s.shake = maxf(0, s.shake - dt)
		for i in s.chains.size():
			s.chains[i].rotation.x = sin(time * 26 + i * 1.9) * 0.28 * s.shake
			s.chains[i].rotation.z = cos(time * 23 + i) * 0.28 * s.shake
		s.g.rotation.x = sin(time * 30) * 0.05 * s.shake
		(s.spot.material_override as StandardMaterial3D).albedo_color.a = 0.55 + 0.35 * sin(time * 4) if k == landed else 0.0
		for tr: Node3D in s.trees:
			var q: float = maxf(0, tr.get_meta("shake", 0.0) - dt)
			tr.set_meta("shake", q)
			tr.rotation.z = sin(time * 34) * 0.09 * q
	for id: int in figs:
		var f: Node3D = figs[id]
		var p: Dictionary = people[id]
		var hop := breathe(f, dt)
		var sw: float = maxf(0, f.get_meta("swing", 0.0) - dt * 3)
		f.set_meta("swing", sw)
		p.at = lerpf(p.at, minf(p.lane, DiscSim.LANES - 1), 1.0 - exp(-dt * 4.0))
		var gap: float = absf(p.at - minf(p.lane, DiscSim.LANES - 1))
		f.position = Vector3(p.x, hop + absf(sin(gap * 9.0)) * 0.5 * minf(1.0, gap * 6), DiscSim.Z0 + 0.75 - p.at * FAR)
		f.rotation.y = PI + sin(sw * PI) * 1.1 * (1 if id == me else 0.6)
		if f.get_meta("joy") > 0:
			f.rotation.y = 0
		p.tag.position = f.position + Vector3(0, 1.6, 0)
	var all_done: bool = people.values().all(func(p: Dictionary) -> bool: return p.lane >= DiscSim.LANES)
	if t > 0 and (seconds_left(t) <= 0 or all_done) and flies.all(func(q: Dictionary) -> bool: return q.down):
		if closing < 0:
			Sfx.play("win", 0.8)
			main.say("Aus!", 1.4)
		var sc := {}
		for id: int in people:
			sc[id] = people[id].lane + (0.5 if id == winner else 0.0)
		close(dt, sc)

func _hand(dt: float, t: float) -> void:
	var ready := plays and t >= next_at - 0.12 and landed < DiscSim.LANES and closing < 0
	hand.visible = ready and t > -3.0
	var to := Vector3(0, HIGH, REST)
	if finger >= 0 and pts.size():
		var g: Vector3 = main.under(pts[-1][0], HIGH)
		g.z -= cam_z
		var home := Vector3(0, HIGH, REST)
		to = home + ((g - home) * 0.35).limit_length(LEASH)
	vel += (to - hold) * 420 * dt - vel * 26 * dt
	hold += vel * dt
	whirl = lerpf(whirl, 4.0 + spin() * 30 if finger >= 0 else 1.5, 1.0 - exp(-dt * 6))
	hand.position = hold + Vector3(0, 0, cam_z)
	hand.scale = Vector3.ONE * HELD
	var tip := vel * 0.05
	hand.transform.basis = (Basis(Vector3(tip.z, 0, -tip.x).normalized(), minf(tip.length(), 0.5)) if tip.length() > 0.01 else Basis()) * Basis(Vector3.UP, time * whirl) * Basis().scaled(Vector3.ONE * HELD)
	spinner.visible = hand.visible and finger >= 0 and spin() > 0.12
	spinner.position = hand.position
	spinner.rotation.y = -time * 3 * signf(sum)
	for i in 3:
		var on := lit > i
		arcs[i].albedo_color = Color(LOOK[1] if lit == 3 else Color("ffd166"), 1.0) if on else Color(1, 1, 1, 0.35)
	spinner.scale = Vector3.ONE * (1.0 + 0.12 * sin(time * 18) if lit == 3 else 1.0)

func _marks(t: float) -> void:
	var w := _aim(Time.get_ticks_usec() / 1e6) if finger >= 0 and hand.visible else {}
	var n := 0
	if not w.is_empty():
		var f := DiscSim.fly({ basket = [99.0, 99.0], trees = [] }, w)
		for i in plan.size():
			var k := int((i + 1) * DiscSim.HINT / plan.size() / DiscSim.STEP) + 1
			if k >= f.path.size():
				break
			var d := plan[i]
			d.visible = true
			d.position = Vector3(f.path[k][0], HIGH, f.path[k][1] + cam_z)
			(d.material_override as StandardMaterial3D).albedo_color = Color(LOOK[1 if w.s else 0], 1.0 - i / float(plan.size()) * 0.85)
			n += 1
	for i in range(n, plan.size()):
		plan[i].visible = false
	# Spur des letzten Wurfs bleibt liegen, bis der nächste kommt
	var u := clampf((t - trail.from) / trail.sec, 0.0, 1.0)
	for i in dots.size():
		var k := i / float(dots.size() - 1)
		dots[i].visible = trail.path.size() > 1 and k <= u and trail.lane == landed
		if dots[i].visible:
			var q: Array = trail.path[int(k * (trail.path.size() - 1))]
			dots[i].position = Vector3(q[0], 0.12, q[1] - trail.lane * FAR)
			(dots[i].material_override as StandardMaterial3D).albedo_color = Color(trail.c, 0.5)

func _flights(dt: float, t: float) -> void:
	for q: Dictionary in flies:
		var f: Dictionary = q.f
		var g: Node3D = q.g
		var u: float = (t - q.t) / f.sec
		var z: float = -q.lane * FAR
		var big: float = 1.0 if q.id == me else 0.78
		if u < 1.0:
			var at: float = (q.u0 + (1.0 - q.u0) * maxf(0.0, u)) * (f.path.size() - 1)
			var i := mini(int(at), f.path.size() - 2)
			var a: Array = f.path[i]
			var b: Array = f.path[i + 1]
			var k := at - i
			var soft := exp(-maxf(u, 0) * 7.0)
			var y := HIGH + sin(PI * clampf(u, 0, 1)) * (0.5 if q.w.s else 1.0) - 0.1 * u
			var p: Vector3 = Vector3(lerpf(a[0], b[0], k), y, lerpf(a[1], b[1], k)) + (q.off as Vector3) * soft
			g.position = p + Vector3(0, 0, z)
			# In die Kurve legen
			g.transform.basis = Basis(Vector3(0, 0, 1), -q.w.b * 0.28) * Basis(Vector3.UP, time * 24) * Basis().scaled(Vector3.ONE * lerpf(HELD if q.id == me else 1.0, 1.15 * big, clampf(u * 4, 0, 1)))
			g.visible = true
			q.r.push(g.position)
			continue
		if q.down:
			q.left -= dt
			q.r.tint.a *= exp(-dt * 8)
			q.r.draw()
			if f.hit:
				g.position = g.position.lerp(Vector3(lanes[q.lane].basket[0], 0.9, lanes[q.lane].basket[1] + z), 1.0 - exp(-dt * 12))
			else:
				g.position.y = maxf(0.1, g.position.y - dt * 4)
				g.position += q.v * dt
				q.v *= exp(-dt * 4)
			g.transform.basis = Basis(Vector3(0, 0, 1), 0.25) * Basis(Vector3.UP, time * 24 * maxf(0, q.left)) * Basis().scaled(Vector3.ONE * 1.15 * big)
			continue
		q.down = true
		q.left = 1.0
		q.v = Vector3.ZERO
		var e: Array = f.path[-1]
		var e0: Array = f.path[maxi(0, f.path.size() - 3)]
		var near: bool = absf(q.lane - view) < 0.6
		var p: Dictionary = people[q.id]
		if f.hit:
			stage[q.lane].shake = 1.0
			p.lane = maxi(p.lane, q.lane + 1)
			figs[q.id].set_meta("joy", 1.0)
			if near:
				Sfx.play("chain", 1.0 if q.id == me else 0.35, randf_range(0.95, 1.05))
				burst(Vector3(e[0], 1.4, e[1] + z), [Color("ffd166"), Color("ef476f"), Color("12a594"), Color("3a86ff")], 40 if q.id == me else 14, 6.0, 0.13, 7.0, 45.0, 1.8)
			if q.id == me:
				landed = p.lane
				Sfx.buzz(80, 0.9)
				pop(Vector3(e[0], 2.2, e[1] + z), "Korb!", Color("ffd166"), 0.012)
				if landed < DiscSim.LANES:
					get_tree().create_timer(0.7).timeout.connect(func() -> void: main.say(HINTS[lanes[mini(landed, 4)].kind], 2.2))
			if p.lane >= DiscSim.LANES and (q.id == me or (host and q.id < 0)):
				_won(q.id, t)
				Net.tell("won", [q.id, t])
		else:
			q.v = Vector3(e[0] - e0[0], 0, e[1] - e0[1]) * (0.4 if not f.tree else -1.6)
			if f.tree and near:
				var best := 0
				for i in lanes[q.lane].trees.size():
					var a: Array = lanes[q.lane].trees[i]
					var b: Array = lanes[q.lane].trees[best]
					if Vector2(a[0] - e[0], a[1] - e[1]).length() < Vector2(b[0] - e[0], b[1] - e[1]).length():
						best = i
				stage[q.lane].trees[best].set_meta("shake", 0.6)
				burst(Vector3(e[0], 1.3, e[1] + z), [Color("4fb35f"), Color("7fd07a")], 14, 2.6, 0.14, 4.0, 80.0, 1.3)
				Sfx.play("grass", 0.9 if q.id == me else 0.3, 0.8)
			elif q.id == me:
				Sfx.play("grass", 0.6)
			if q.id == me:
				Sfx.buzz(30, 0.4)
	flies = flies.filter(func(q: Dictionary) -> bool:
		if q.down and q.left < (-1.5 if q.f.hit else 0.0):
			q.g.queue_free()
			q.r.queue_free()
			return false
		return true)

func begin() -> void:
	if plays:
		main.say(HINTS[lanes[0].kind], 2.4)
