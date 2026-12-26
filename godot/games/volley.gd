extends Duell
## Strandball: hin und her laufen, geköpft wird von allein, im Sprung wird geschmettert. Gerechnet wird in volley_sim.gd.

## So viele Kugeln hat der Schweif, mit so viel Abstand
const TAIL := 14
const STEP := 0.17
var sgn := 1
var ball: Node3D
var spot := Node3D.new()
var spot_mat: StandardMaterial3D
var pals: Array = []
## Mein Ziel, gerechnet, als stünde ich links
var goal := 0.0
var back := 0.0
var front := 0.0
var finger := -1
var last_x := 0.0
## Zweiter Finger irgendwo springt auch, und ein kurzer Tipp geht nicht verloren
var hopper := -1
var hop_ := 0.0
## Schweif hinter einem Schmetterball
var trail: Array[MeshInstance3D] = []
var path: Array[Vector3] = []
var hot := 0.0
var show_ := Vector2(0, VolleySim.SERVE_Y)
var spin := 0.0
var phase := -1

func sim_() -> Rt:
	return VolleySim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.side(self, "hafen", {back = 3.5})
	sgn = -1 if mi == 1 else 1
	var z := VolleySim.zone(0)
	back = z[0]
	front = z[1]
	goal = (back + front) / 2
	var net := VolleySim.NET
	var b := Bau.new().m(Bau.box(60, 1.2, 6), "f7dfa8", 0, -0.6, 0, {lit = 0.18})
	for k: int in [-1, 1]:
		b.m(Bau.box(0.12, 0.03, 4), "ffffff", k * (VolleySim.W + 0.05), 0.02)
	for q: float in [0.9, -1.3]:
		b.m(Bau.cyl(0.08, 0.08, net, 10), "8a5a34", 0, net / 2, q)
	for i in 4:
		b.m(Bau.box(0.05, 0.05, 2.2), "ffffff", 0, 1.05 + i * 0.33, -0.2)
	for i in 7:
		b.m(Bau.box(0.05, 1.2, 0.05), "ffffff", 0, 1.6, -1.2 + i * 0.34)
	b.m(Bau.rbox(0.14, 0.16, 2.3, 0.05), Bau.PINK, 0, net - 0.06, -0.2, {lit = 0.3}).node(self)
	ball = _ball().node(self)
	# Landepunkt: etwas zur Kamera gekippt, sonst sieht man ihn von der Seite kaum
	var dark := Kit.glow(Color(Kit.INK, 0.85), false, true)
	spot_mat = Kit.glow(Color.WHITE, false, true)
	spot_mat.render_priority = 2
	spot.add_child(Kit.ring(0.5, 0.26, dark))
	spot.add_child(Kit.ring(0.45, 0.16, spot_mat))
	spot.rotation.x = 0.37
	add_child(spot)
	for i in TAIL:
		var c := Kit.glow(Color(Kit.SUN, 0.26 * (1 - i / float(TAIL))))
		var m := Kit.add(self, Kit.ball(VolleySim.BALL_R * (0.9 - 0.65 * i / TAIL), 14), c)
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		m.visible = false
		trail.append(m)
	if mi >= 0:
		main.pad.setup("Sprung!", false)
	for i in 2:
		var f := fig(men[i], 1.22)
		var t := tag(men[i], 0.0088)
		pals.append({f = f, tag = t, hop = 0.0, step = 0.0, x = 0.0, up = 0.0})

## Strandball aus sechs Spalten
func _ball() -> Bau:
	var b := Bau.new()
	const N := 5
	for i in 6:
		var c: Color = Color.WHITE if i % 2 else [Bau.PINK, Bau.BLUE, Bau.SUN][i / 2]
		var tri := []
		for a in 3:
			for h in N * 2:
				var p := []
				for q: Vector2 in [Vector2(a, h), Vector2(a + 1, h), Vector2(a + 1, h + 1), Vector2(a, h + 1)]:
					var u := (i + q.x / 3) * PI / 3
					var w := (q.y / (N * 2) - 0.5) * PI
					p.append(Vector3(cos(w) * cos(u), sin(w), cos(w) * sin(u)) * VolleySim.BALL_R)
				tri.append([p[0], p[1], p[2]])
				tri.append([p[0], p[2], p[3]])
		var g := Bau.flat(tri.filter(func(t: Array) -> bool: return (t[1] - t[0]).cross(t[2] - t[0]).length() > 0.0001))
		for k in g[0].size():
			g[1][k] = g[0][k].normalized()
		b.m(g, c, 0, 0, 0, {lit = 0.25})
	return b

func look(snap: bool) -> void:
	main.aim(Vector3(0, 2.5, 0), 5, 0, [Vector3(-VolleySim.W - 0.5, 0, 0), Vector3(VolleySim.W + 0.5, 0, 0), Vector3(0, 6.6, 0)], 0.1, 0.26 if main.upright() else 0.17, snap)

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if down and mi >= 0:
		if main.pad.hits(at) or finger >= 0:
			hopper = i
			hop_ = 0.1
		else:
			finger = i
			last_x = at.x
	elif not down and i == finger:
		finger = -1
	elif not down and i == hopper:
		hopper = -1

func drag(i: int, at: Vector2, _t: float) -> void:
	if i != finger:
		return
	# Ein Drittel der Breite reicht für den ganzen Weg
	_shift((at.x - last_x) / minf(main.size().x, 850) * (front - back) * 2.6)
	last_x = at.x

func _shift(d: float) -> void:
	goal = clampf(goal + d, back, front)
	steer(((goal - back) / (front - back) - 0.5) * 1.8, 0, ib)

func frame(dt: float, t: float) -> void:
	if mi >= 0:
		var k := 0.0
		for q: Array in [[KEY_LEFT, -1], [KEY_A, -1], [KEY_RIGHT, 1], [KEY_D, 1]]:
			if Input.is_physical_key_pressed(q[0]):
				k = q[1]
		if k:
			_shift(k * dt * 7)
		hop_ -= dt
		steer(ix, 0, hopper >= 0 or hop_ > 0 or main.pad.held)
	super(dt, t)

func draw(dt: float, t: float) -> void:
	var w: Array = raw.w
	var want := Vector2(s.w[0] * sgn, s.w[1])
	# Neuer Aufschlag: sofort übernehmen
	show_ = want if show_.distance_to(want) > 2 else show_.lerp(want, minf(1, dt * 40))
	var hang_: bool = w[4] == VolleySim.HANGS
	var play: bool = w[4] == VolleySim.PLAYS
	ball.position = Vector3(show_.x, show_.y + (sin(time * 5) * 0.08 if hang_ else 0.0), 0.1)
	spin += dt * (0.6 if hang_ else w[2] * sgn * -1.6)
	ball.rotation = Vector3(0.5, 0.4, spin)
	spot.visible = play or hang_
	if spot.visible:
		var x: float = w[0]
		if play:
			var l: Dictionary = sim.ahead()
			for i in 120:
				if VolleySim.move(l, [-99.0, 99.0], 1 / 40.0) == "sand" or (l.vy < 0 and l.by < VolleySim.HEAD_Y + 0.75):
					break
			x = l.bx
		spot.position = Vector3(x * sgn, 0.12, 0.9)
		spot_mat.albedo_color = Kit.SUN if x * sgn < 0 else Color.WHITE
		spot.scale = Vector3.ONE * (1 + sin(time * 9) * 0.06)
	var hard := _smash(w, dt, play)
	if turned("touches", w[6]) != null and w[6] > 0:
		var who := 0 if w[0] < 0 else 1
		if not hard:
			pals[who].hop = 1.0
			hot = 0.0
			Sfx.play("tap")
		if who == mi:
			Sfx.buzz(12)
	if w[4] != phase:
		phase = w[4]
		if phase == VolleySim.POINT:
			var won: bool = w[8] == mi
			puff(Vector3(w[0] * sgn, 0.3, 0.5), ["fff0c4", "f3d596", "e9c98a"], 22, 3.6, 9)
			Sfx.play("goal" if won or mi < 0 else "minus")
			Sfx.buzz(30 if won else 50)
			main.say(("Dein Punkt! Noch einer fehlt." if raw.p[me][4] == VolleySim.WIN - 1 else "Dein Punkt!") if won and mi >= 0 else "Punkt für %s" % nam(w[8]), 1.4)
		elif phase == VolleySim.HANGS and t > 1 and mi >= 0:
			main.say("Du hast Aufschlag" if w[7] == mi else "Achtung, der andere fängt an", 1.1)
	for i in 2:
		var f: Dictionary = pals[i]
		var x: float = s.p[men[i]][0] * sgn
		var vx: float = (x - f.x) / maxf(dt, 0.001) if t > -8 else 0.0
		f.x = x
		var go := minf(1, absf(vx) / 4)
		f.step += dt * go * 17
		f.hop = maxf(0, f.hop - dt * 3.4)
		var hop := sin(f.hop * PI) * 0.22
		var up: float = s.p[men[i]][1]
		if up > 0.05 and f.up <= 0.05:
			puff(Vector3(x, 0.15, 0.4), ["fff0c4", "f3d596"], 8, 2.0, 9)
			if i == mi:
				Sfx.play("whoosh", 0.6, 1.3)
		f.up = up
		if phase == VolleySim.POINT and w[8] == i:
			cheer(f.f)
		var y := breathe(f.f, dt)
		f.f.position = Vector3(x, up + (absf(sin(f.step)) * 0.16 * go if up < 0.05 else 0.0) + hop + y, 0)
		f.f.scale *= Vector3(1 + hop * 0.3, 1 - hop * 0.35, 1 + hop * 0.3)
		var face := 0.55 if x < 0 else -0.55
		f.f.rotation.y = lerpf(f.f.rotation.y, signf(vx) * 1.1 if go > 0.3 else face, minf(1, dt * 10))
		f.f.rotation.z = -clampf(vx * 0.03, -0.2, 0.2)
		# Unter den Füßen, damit das Schild nie den Ball verdeckt
		f.tag.position = Vector3(x, -0.5, 1.4)
	if t > secs() and play and mi >= 0:
		main.say("Letzter Ball!", 0.4)
	main.info("Bis %d Punkte" % VolleySim.WIN)

## Schmetterball: Knall, Schweif und Schwung
func _smash(w: Array, dt: float, play: bool) -> bool:
	var fresh := rose("smash", raw.w[9])
	if fresh:
		hot = 1.0
		path.clear()
		var at := Vector3(show_.x, show_.y, 0.3)
		pulse(at + Vector3(0, 0, -1.1), Kit.SUN, 0.95, 0.25, 0.12, true)
		puff(at, ["ffc928", "ffffff", "ef476f"], 16, 4.5, 7)
		Sfx.play("boom", 0.7, 1.4)
		if (0 if w[0] < 0 else 1) == mi:
			Sfx.buzz(35)
	# Bis zur nächsten Berührung zieht er einen Schweif
	hot = maxf(0, hot - dt * 0.9) if play else 0.0
	path.push_front(ball.position)
	if path.size() > 50:
		path.pop_back()
	var i := 0
	var way := 0.0
	for k in range(1, path.size() if hot > 0 else 0):
		var d := path[k - 1].distance_to(path[k])
		while i < TAIL and way + d >= (i + 1) * STEP:
			trail[i].position = path[k - 1].lerp(path[k], ((i + 1) * STEP - way) / d) + Vector3(0, 0, -0.15 - i * 0.02)
			trail[i].visible = true
			i += 1
		way += d
	for k in range(i, TAIL):
		trail[k].visible = false
	return fresh

func self_counts() -> bool:
	return true
