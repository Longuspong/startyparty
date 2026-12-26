extends RtGame
## Wippenflug: Bei jeder Landung tippen beide im selben Moment. Gerechnet wird in seesaw_sim.gd.

const SW := SeesawSim.BLOCK
const ARM := 1.05
## Höhe der Platte: Mitte und Ausschlag
const MID := 0.83
const LIFTED := 0.36
const WORDS := [["Perfekt!", "ffd166"], ["Gut!", "8fe388"], ["Etwas früh", "ffffff"], ["Etwas spät", "ffffff"], ["Zu früh!", "ff5a7d"], ["Zu spät!", "ff5a7d"], ["Verpasst!", "ff5a7d"]]
var mine := -1
var side := -1
var star: Mesh
var wips: Array = []
var heights: Array[float] = []
var view := 7.0
## So weit reicht das Bild zur Seite
var edge := 3.5
var sent := -1
var word := 0
var lamps := -1
var green := false
var held := 0.0

func make() -> Rt:
	return SeesawSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

static func word_of(off: float) -> int:
	var q := SeesawSim.quality(off)
	return 6 if off >= SeesawSim.NONE else 0 if q >= 1 else 1 if q >= 0.6 else (2 if q > 0 else 4) + (1 if off > 0 else 0)

func scene() -> void:
	Kulisse.side(self, "wiese", {back = 1.5})
	for i in SeesawSim.stars_in(SeesawSim.HIGH):
		heights.append(SeesawSim.STAR0 + i * SeesawSim.STAR)
	for k in Net.teams.size():
		if me in Net.teams[k]:
			mine = k
			side = Net.teams[k].find(me)
	for k in Net.teams.size():
		wips.append(_wip(k))
	if plays:
		main.tasten.setup([{label = "Warten …", look = "white", lights = 0}])
		main.tasten.pressed.connect(_press)

func _wip(k: int) -> Dictionary:
	var c: Color = Bau.BLUE if k else Bau.SUN
	var g := Node3D.new()
	add_child(g)
	Bau.one(Bau.cone(0.5, 0.75, 4), "8a5a34", {ry = PI / 4}).node(g, 0, 0.37)
	var board := Bau.new().m(Bau.rbox(2.8, 0.16, 0.8, 0.06), c, 0, 0, 0, {lit = 0.25}).m(Bau.rbox(0.6, 0.1, 0.82, 0.03), "ffffff", -ARM, 0.05).m(Bau.rbox(0.6, 0.1, 0.82, 0.03), "ffffff", ARM, 0.05).node(g, 0, MID - 0.08)
	var cols := []
	if not star:
		star = Bau.one(Bau.star(0.4, 0.5, 0.12), "ffc928", {lit = 0.5}).mesh()
	for i in 2:
		var l := []
		for h in heights:
			l.append(gather(Kit.add(g, star, Bau.mat(), Vector3(ARM if i else -ARM, h + MID + LIFTED + 0.7, 0))))
		cols.append(l)
	# Der Ring schließt sich genau zur Landung
	var am := Kit.glow(Color(1, 1, 1, 0.95), false, true)
	var aim_ := Kit.ring(0.55, 0.09, am)
	g.add_child(aim_)
	var spot := Kit.ring(0.42, 0.13, Kit.glow(Color(c, 0.95), false, true))
	g.add_child(spot)
	for o: Node3D in [aim_, spot]:
		o.rotation.x = 0.42
	var men := []
	for i in Net.teams[k].size():
		var id: int = Net.teams[k][i]
		var f := fig(id, 0.95)
		# Saltos drehen sich um die Mitte der Figur
		var flip := Node3D.new()
		g.add_child(flip)
		hang(flip, f, Vector3(0, -0.65, 0))
		f.rotation.y = -0.25 if i else 0.25
		var t := tag(id, 0.0068)
		hang(g, t)
		var w := name_tag("", 0.0085)
		hang(g, w)
		w.visible = false
		men.append({f = f, flip = flip, tag = t, word = w, wait = 0.0, seen = -1, id = id})
	return {g = g, board = board, cols = cols, aim = aim_, am = am, spot = spot, men = men, n = 0, got = 0, stars = 0, pressed = false}

func _say(k: int, i: int, w: int) -> void:
	if i >= wips[k].men.size():
		return
	var m: Dictionary = wips[k].men[i]
	m.word.text = WORDS[w][0]
	m.word.modulate = Color(WORDS[w][1])
	m.wait = 0.9

func _press(_i: int) -> void:
	held = 0.0
	var o := mine * SW
	var n: int = raw.w[o + 4]
	var ms := now * 1000
	if sent == n or now < 0:
		return
	var t0: float = raw.w[o + 2]
	var land: float = raw.w[o + 3]
	# Ein Tipp pro Landung, in der ersten Hälfte des Flugs zählt noch keiner
	if ms - t0 < (land - t0) * SeesawSim.OPEN:
		main.say("Noch nicht! Warte auf Grün.", 1.1)
		return
	sent = n
	var off := (ms - land) / 1000
	steer(clampf(off, -0.7, 0.7), (n % 50) / 100.0, true)
	var q := SeesawSim.quality(off)
	wips[mine].men[side].seen = n
	word = word_of(off)
	_say(mine, side, word)
	Sfx.play("item" if q >= 1 else "tap" if q > 0 else "bad")
	Sfx.buzz(30 if q >= 1 else 12)

func look(snap: bool) -> void:
	var gap := 1.72 if main.upright() else 2.6
	for k in wips.size():
		wips[k].g.position.x = gap if k else -gap
	var x := gap + 1.75
	edge = x
	main.aim(Vector3(0, 1, 0), 3, 0, [Vector3(-x, 0, 0.4), Vector3(x, 0, 0.4), Vector3(0, view, 0)], 0.09, main.foot() if main.upright() else 0.08, snap)

func draw(dt: float, t: float) -> void:
	var want := 7.0
	var ms := maxf(0, now) * 1000
	for k in wips.size():
		var w: Dictionary = wips[k]
		var o := k * SW
		var air: int = raw.w[o]
		var h: float = raw.w[o + 1]
		var from: float = raw.w[o + 2]
		var land: float = raw.w[o + 3]
		var n: int = raw.w[o + 4]
		var sec := (ms - from) / 1000
		var all_t := (land - from) / 1000
		var flying := ms < land
		if k == mine and main.tasten.list.size():
			_button(n, (land - ms) / 1000, t)
		# Nach der Landung kippt das Brett erst langsam, dann schnell: Der andere schießt hoch
		var p := 0.0 if flying else minf(1, (ms - land) / 1000 / SeesawSim.PRESS)
		var dir := (1 if air else -1) * (1 - 2 * pow(p, 2.6))
		w.board.rotation.z = asin(LIFTED / ARM) * dir
		var y := SeesawSim.y_at(h, maxf(0, sec)) if flying else 0.0
		for i in w.men.size():
			var m: Dictionary = w.men[i]
			var up: bool = i == air
			var plate: float = MID + LIFTED * dir * (1 if i else -1) + (y if up else 0.0)
			var sq := 0.0 if flying else sin(p * PI) * 0.22 if up else -p * 0.12
			var hop := breathe(m.f, dt)
			m.f.position.y = -0.65 + hop
			m.flip.position = Vector3(ARM if i else -ARM, plate + 0.65 * (1 - sq), 0)
			m.flip.scale = Vector3(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6)
			m.flip.rotation.x = TAU * floorf(1 + (h - 4.5) / 4.5) * clampf(sec / all_t, 0, 1) if up and flying and h > 4.5 else 0.0
			m.flip.rotation.z = sin(time * 5 + i) * 0.05 if not up and flying else 0.0
			m.tag.position = Vector3(ARM if i else -ARM, plate + 1.8, 0)
			m.wait -= dt
			m.word.visible = m.wait > 0
			# Außen rückt das Wort nach innen, sonst ragt es über den Bildrand
			var room := maxf(0, edge - m.word.get_aabb().size.x / 2)
			m.word.position = Vector3(clampf(w.g.position.x + m.tag.position.x, -room, room) - w.g.position.x, plate + (2.3 if i else 2.75) + hop, 0.3)
			# Tipp der anderen zeigen, sobald er bekannt ist
			var their: float = raw.w[o + 8 + i]
			if their < SeesawSim.NONE and m.seen != n and m.id != me:
				m.seen = n
				_say(k, i, word_of(their))
		var left := land - ms
		var near := clampf(left / 900, 0, 1) if flying else 0.0
		w.aim.position = Vector3(ARM if air else -ARM, MID + LIFTED + 0.1, 0.2)
		w.spot.position = w.aim.position
		w.aim.visible = flying and left < 900 and (mine < 0 or k == mine)
		w.spot.visible = flying and (mine < 0 or k == mine)
		w.aim.scale = Vector3.ONE * (0.88 + near * 2.4)
		w.am.albedo_color = Bau.GREEN if left < 90 else Color.WHITE
		if flying == w.pressed:
			w.pressed = not flying
			if not flying:
				puff(w.g.to_global(Vector3(ARM if air else -ARM, MID, 0.4)), ["ffffff", "e8dcc0"], 7, 1.6, 6, 0.8)
				if k == mine or mine < 0:
					Sfx.play("step")
				if k == mine:
					Sfx.buzz(15)
		if n != w.n:
			w.n = n
			w.got = 0
			# Wer die Landung verschlafen hat
			for i in w.men.size():
				if w.men[i].seen < n - 1:
					w.men[i].seen = n - 1
					_say(k, i, 6)
			if raw.w[o + 6] >= 0.99:
				puff(w.g.to_global(Vector3(ARM if air else -ARM, 1.6, 0.3)), Bau.CONF, 22, 4.5, 7)
		var most := SeesawSim.stars_in(h)
		var passed := most if not flying or sec > all_t / 2 else mini(most, SeesawSim.stars_in(y + 0.3))
		if passed > w.got:
			w.got = passed
			puff(w.g.to_global(Vector3(ARM if air else -ARM, heights[passed - 1] + 2, 0.2)), ["ffd166", "ffffff"], 8, 2.4, 6)
			if k == mine:
				Sfx.play("plus")
		w.stars = raw.w[o + 7] - most + w.got
		for i in 2:
			for j in heights.size():
				var here: bool = i == air and flying
				var q: Node3D = w.cols[i][j]
				q.visible = not here or j >= w.got
				q.scale = Vector3.ONE * (1 + sin(time * 5 + j) * 0.06 if here else 0.8)
				q.rotation.y = sin(time * 1.6 + j + i) * 0.35
		want = maxf(want, h + 3.9)
	view = lerpf(view, want, minf(1, dt * 2.6))
	if plays and main.tasten.down(0):
		held += dt
		if held > 0.45 and held - dt <= 0.45:
			main.say("Nicht halten, nur kurz tippen!", 1.8)

## Der Knopf zählt mit: drei Lichter im Takt, bei Grün ist die Landung
func _button(n: int, left: float, t: float) -> void:
	var lit := 0
	if t >= 0:
		for b in 3:
			if left <= (3 - b) * SeesawSim.BEAT:
				lit += 1
	var hot: bool = t >= 0 and left < 0.05 and left > -SeesawSim.WIN[2]
	var tapped := sent == n
	if lit != lamps:
		if lit > lamps and lit > 0 and not tapped:
			Sfx.play("count")
		lamps = lit
	if hot and not green and not tapped:
		Sfx.play("good")
	green = hot
	var b: Dictionary = main.tasten.list[0]
	b.lights = lit
	b.look = "green" if hot and not tapped else "white"
	b.off = tapped or (not hot and not lit)
	b.label = WORDS[word][0] if tapped else "JETZT tippen!" if hot else "Gleich …" if lit else "Warten …"

func points() -> Dictionary:
	var out := {}
	for k in wips.size():
		for id: int in Net.teams[k]:
			out[id] = "%d ★" % maxi(0, wips[k].stars)
	return out

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
