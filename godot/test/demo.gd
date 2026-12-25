extends Node
## Nur zum Prüfen: startet ein Spiel, bedient es mit Berührungen und speichert Bilder. -- demo=<was>:<Ordner>[:Größe]
var main: Node3D
var dir_ := ""
var _shot := 0
var _frame := 0
var a: PackedStringArray

func shot(name_: String) -> void:
	if DisplayServer.get_name() == "headless":
		return
	var t0 := Time.get_ticks_msec()
	_draw(true)
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	print("[bild] %s %d ms, davor %d ms für %d Bilder" % [name_, Time.get_ticks_msec() - t0, t0 - _shot, Engine.get_process_frames() - _frame])
	_frame = Engine.get_process_frames()
	_shot = Time.get_ticks_msec()
	get_viewport().get_texture().get_image().save_png("%s/%s.png" % [dir_, name_])
	_draw(false)

## Nur für die Bilder zeichnen. Manches löst Zeichnen trotzdem aus, darum ruht auch die Fläche selbst
func _draw(on: bool) -> void:
	RenderingServer.render_loop_enabled = on
	RenderingServer.viewport_set_active(get_viewport().get_viewport_rid(), on)
	Mister.still = not on

func wait(sec: float) -> void:
	await get_tree().create_timer(sec).timeout

func finger(at: Vector2, down: bool, i := 0) -> void:
	var e := InputEventScreenTouch.new()
	e.index = i
	e.position = at * get_window().size.x / main.get_viewport().get_visible_rect().size.x
	e.pressed = down
	Input.parse_input_event(e)

func pull(at: Vector2, i := 0) -> void:
	var e := InputEventScreenDrag.new()
	e.index = i
	e.position = at * get_window().size.x / main.get_viewport().get_visible_rect().size.x
	Input.parse_input_event(e)

func press(text: String, quiet := false) -> bool:
	for b in buttons(main.ui):
		if b.text.begins_with(text):
			tip(b)
			return true
	if not quiet:
		print("Knopf fehlt: ", text)
	return false

## Alle Knöpfe, die man gerade sehen und drücken kann
func buttons(from: Node) -> Array:
	return from.find_children("*", "Button", true, false).filter(func(b: Button) -> bool:
		return b.is_visible_in_tree() and not b.is_queued_for_deletion() and not b.disabled and b.modulate.a > 0.9)

func tip(b: Button) -> void:
	b.button_down.emit()
	b.button_up.emit()
	if is_instance_valid(b):
		b.pressed.emit()

func at_time(t: float) -> void:
	while Net.now() - Net.start_at < t:
		await get_tree().process_frame

func _ready() -> void:
	a = main.demo.split(":")
	dir_ = a[1]
	_draw(false)
	await wait(0.5)
	await call(a[0])
	get_tree().quit()

## Bilder: Startseite, wer bin ich, Code eingeben, Warteraum, Menü, Bericht
func seiten() -> void:
	await wait(1.2)
	await shot("start")
	main.page._open_edit()
	await wait(0.2)
	await shot("start-ich")
	main.page._close_edit()
	press("Mitspielen")
	await wait(0.2)
	for l in ["K", "F"]:
		press(l)
		await wait(0.1)
	await shot("code")
	press("Zurück")
	await wait(0.2)
	press("Bericht")
	await wait(0.3)
	await shot("bericht")
	press("Zurück")
	await wait(0.2)
	press("Allein gegen Bots")
	await wait(0.4)
	await shot("warteraum")
	main.page.scroll.scroll_vertical = 100000
	await wait(0.1)
	await shot("warteraum-unten")
	press("Nur Minispiele")
	await wait(0.2)
	main.page.scroll.scroll_vertical = 100000
	await wait(0.1)
	await shot("warteraum-minispiele")
	press("Mit Brett")
	press("2 gegen 2")
	await wait(0.3)
	main.page.scroll.scroll_vertical = 0
	await wait(0.1)
	await shot("warteraum-teams")

## Ganze Partie mit zufälligen Tipps auf die echten Knöpfe: partie:<Ordner>[:Brett[:Runden[:Tempo[:teams]]]]
func partie() -> void:
	var board := a[2] if a.size() > 2 else "insel"
	Party.solo()
	if a.size() > 4:
		Party.speed = float(a[4])
	Party.act({t = "settings", patch = {board = board, rounds = a[3].to_int() if a.size() > 3 else 3, mode = "teams" if a.size() > 5 else "ffa"}})
	await wait(0.2)
	press("Spiel starten")
	await play_through(board)

## Spielt bis zum Ende mit und macht von jeder neuen Lage ein Bild. Minispiele sind nach kurzer Zeit entschieden
func play_through(tag: String, until := "over") -> void:
	var seen := {}
	var last := ""
	var since := 0.0
	var stuck := 0.0
	var beat := 0.0
	var head := DisplayServer.get_name() == "headless"
	while true:
		await get_tree().process_frame
		var dt := get_process_delta_time()
		# Mit --fixed-fps läuft die Zeit so schnell, wie der Rechner kann, auch auf dem Brett
		if OS.get_cmdline_args().has("--fixed-fps"):
			Spielbrett.fake = maxf(0, Spielbrett.fake) + dt
		since += dt
		stuck += dt
		beat += dt
		if Party.s.is_empty():
			continue
		var ph: Dictionary = Party.s.phase
		var mine: bool = ph.get("pid", "") == Party.me
		var name_: String = ph.k + ("-ich" if mine else "") + ("-" + str(ph.get("kind", "")) if ph.k == "event" else "") + ("-" + ph.game if ph.has("game") else "") + ("-stand" if ph.get("step", "") == "stand" else "") + ("-gezogen" if ph.get("spun") else "")
		if ph.k == "show" and main.page is Eroeffnung:
			name_ += str(main.page.i)
		elif ph.k == "mgIntro" and main.page is Ansage:
			name_ += "-regeln" if main.page._btns else "-ziehung"
		var key := name_ + str(ph.get("pid", "")) + str(Party.s.round)
		if key != last:
			last = key
			since = 0
			stuck = 0
		if stuck > 60:
			print("FEHLER %s: hängt in %s fest, Runde %d" % [tag, name_, Party.s.round])
			return
		if since < (0.05 if head else 1.1 if ph.k not in ["show", "mgResult", "final", "over"] else 2.2):
			continue
		if not seen.has(name_):
			seen[name_] = true
			await shot("%s-%02d-%s" % [tag, seen.size(), name_])
		if ph.k == until:
			print("%s: alles gut bis %s, %d Runden, gesehen: %s" % [tag, until, Party.s.settings.rounds, " ".join(seen.keys())])
			return
		if beat < (0.08 if head else 0.5):
			continue
		beat = 0
		match ph.k:
			"mgPlay":
				if Party.is_host() and since > (0.3 if head else 3.5):
					var sc := {}
					for id: int in Net.ids():
						sc[id] = randi() % 6
					Net.finish(sc)
			"mgIntro":
				if main.page is Ansage and main.page._btns:
					press("Bereit!", true)
				elif since > 6 or head:
					press("Zeig her!", true)
			"show":
				if main.page is Eroeffnung and not main.page.over:
					main.page.mk.finish()
					var l := buttons(main.page.foot)
					if l.size():
						tip(l[0])
			"mgResult", "final":
				if main.page is Seite:
					var l := buttons(main.page.foot)
					if l.size():
						tip(l[0])
			_:
				if main.tisch:
					var l := buttons(main.tisch.panel)
					if l.size():
						tip(l.pick_random())

## Eine Partie nur mit diesem Spiel, bis zu den Regeln
func only(which: String, total := 2) -> void:
	if Party.role == "":
		Party.solo()
	Party.act({t = "settings", patch = {mgOnly = true, mgPick = which, total = total, rounds = 5}})
	await wait(0.2)
	press("Spiel starten")
	await rules()

func rules() -> void:
	while not (main.page is Ansage and main.page._btns):
		await get_tree().process_frame
		if main.page is Ansage:
			press("Zeig her!", true)
	await wait(0.75)

func hockey() -> void:
	await only("hockey")
	await shot("h1-regeln")
	press("Bereit")
	while main.where != "play":
		await get_tree().process_frame
	await at_time(0.05)
	var g: Game = main.game
	finger(Vector2(360, 1100), true)
	var shots := 0
	while main.where == "play" and Net.now() - Net.start_at < 14:
		await get_tree().process_frame
		var p: Vector3 = g.puck.position
		var goal := Vector3(p.x * 0.6, 0.1, 2.4)
		if p.z > 0.1 and p.z < 2.6:
			goal = Vector3(p.x, 0.1, p.z + (0.9 if randf() < 0.7 else -0.3))
			if Vector2(g.bats[1].position.x - p.x, g.bats[1].position.z - p.z).length() < 1.1:
				goal = Vector3(p.x, 0.1, p.z - 0.5)
		goal.z += 0.3
		pull(main.cam.unproject_position(goal))
		var t := Net.now() - Net.start_at
		if (shots == 0 and t > 2) or (shots == 1 and g.flash > 0.75) or (shots == 2 and t > 9):
			shots += 1
			await shot("h%d" % (shots + 1))
	print("Finger auf Schläger: ", main.cam.unproject_position(g.bats[1].position), " Tore ", g.sim.goals)

func ice() -> void:
	await only("ice", 4)
	await shot("e1-regeln")
	press("Bereit")
	while main.where != "play":
		await get_tree().process_frame
	await at_time(0.05)
	var g: Game = main.game
	finger(Vector2(180, 1300), true, 0)
	pull(Vector2(230, 1220), 0)
	await at_time(1.0)
	await shot("e2")
	var shots := 0
	while main.where == "play" and Net.now() - Net.start_at < 24:
		await get_tree().process_frame
		var b: IceSim.Body = g.sim.body(1)
		var d := (-b.p - b.v * 0.6) * 0.5
		pull(main.pad.from + d.limit_length(1.0) * 100.0, 0)
		for o: IceSim.Body in g.sim.alive():
			if o.id != 1 and o.p.distance_to(b.p) < 1.4 and b.cool <= 0 and b.fell < 0:
				finger(main.pad.spot(), true, 1)
				finger(main.pad.spot(), false, 1)
		var t := Net.now() - Net.start_at
		if (shots == 0 and g.sim.news.is_empty() and g.sim.bodies.any(func(q: IceSim.Body) -> bool: return q.wave > 0.1)) or (shots == 1 and t > 6.6) or (shots == 2 and t > 7.8) or (shots == 3 and t > 15.5):
			shots += 1
			await shot("e%d" % (shots + 2))
	if main.where == "result":
		await wait(1.5)
		await shot("e8-ergebnis")

func disc() -> void:
	await only("disc", 4)
	await shot("k1-regeln")
	press("Bereit")
	while main.where != "play":
		await get_tree().process_frame
	await at_time(0.3)
	var g: Game = main.game
	for lane in 5:
		var tries := 0
		while g.landed == lane and main.where == "play" and tries < 4 and Net.now() - Net.start_at < 45:
			while g.now < g.next_at + 0.3 and main.where == "play":
				await get_tree().process_frame
			tries += 1
			var w: Dictionary = g.lanes[lane].best[0]
			await _gesture(g, w, lane, tries)
			var fl: Dictionary = g.flies[-1] if g.flies.size() else {}
			print("Bahn %d %s: gewollt a %.2f r %.1f b %.2f s %d -> geworfen %s, Treffer %s" % [lane + 1, g.lanes[lane].kind, w.a, w.r, w.b, w.s, fl.get("w", {}), fl.f.hit if fl.size() else "-"])
			if tries == 1:
				await wait(0.35)
				await shot("k%d-flug" % (lane + 2))
			await wait(0.6)
	print("Bericht: ", Buch.report())

## Der Zug, der diesen Flug ergibt: halb so groß auf dem Bildschirm
func _gesture(g: Game, w: Dictionary, lane: int, tries: int) -> void:
	var f: Dictionary = g._field()
	var end: Vector2 = main.cam.unproject_position(Vector3(sin(w.a) * w.r, g.HIGH, DiscSim.Z0 - cos(w.a) * w.r + g.cam_z))
	var from := Vector2(360, 1290)
	var d: Vector2 = (end - f.o) / DiscSim.ZOOM
	if w.s:
		d = d.normalized() * 330
		var c := from + Vector2(0, -80)
		finger(from, true)
		for i in 26:
			await get_tree().process_frame
			var q := i / 25.0 * TAU * 1.06
			pull(c + Vector2(sin(q), cos(q)) * 80)
		for i in 7:
			await get_tree().process_frame
			pull(from + d * (i + 1) / 7.0)
	else:
		finger(from, true)
		var half: float = w.b / 2
		for step in 14:
			await get_tree().process_frame
			var u := (step + 1) / 14.0
			var bow: float = 0.0 if absf(half) < 0.01 else (cos(half * (2 * u - 1)) - cos(half)) / (2 * sin(half))
			pull(from + d * u - Vector2(-d.y, d.x) * bow)
	if lane in [1, 3] and tries == 1:
		await shot("k-ziel%d" % lane)
	await get_tree().process_frame
	finger(from + d, false)
	await get_tree().process_frame
	await get_tree().process_frame

func stress() -> void:
	main.stress()
	await wait(1.0)
	var g: Game = main.game
	finger(Vector2(360, 1000), true)
	for i in 60:
		await get_tree().process_frame
		pull(Vector2(360 + 200 * sin(i * 0.2), 900 + 200 * cos(i * 0.13)))
	await shot("s1")
	while g.level < 3:
		await get_tree().process_frame
	await wait(0.9)
	await shot("s2")
	while main.where == "stress":
		await get_tree().process_frame
	await wait(0.2)
	await shot("s3-bericht")

## Zwei Programme spielen über das Netz gegeneinander. Ordner = host oder join, dazu Spiel und Netzqualität
func lan() -> void:
	Engine.max_fps = 60
	var role := a[1]
	var which := a[2]
	var bad := a[3].to_int()
	var say := func(t: String) -> void: print("[%s %s] %s" % [role, which, t])
	# Mit code=… läuft dieselbe Prüfung über den Vermittler statt direkt im WLAN
	var code := ""
	for q in OS.get_cmdline_user_args():
		if q.begins_with("code="):
			code = q.substr(5)
	if role == "host":
		if code != "":
			Net.host_room(code)
			while Net.phase != "lobby":
				await get_tree().process_frame
			say.call("Partie %s ist offen" % Net.code)
		else:
			Net.host()
		Net.set_list([which])
		while Net.players.size() < 2:
			await get_tree().process_frame
		Net.set_bad(bad)
		await wait(0.4)
		press("Bereit")
		await wait(0.8)
		if Net.phase != "lobby":
			say.call("FEHLER: läuft los, obwohl erst einer bereit ist")
	else:
		if code != "":
			Net.join_room(code)
		else:
			while not press("Mitspielen") if Net.found.size() else true:
				await get_tree().process_frame
		while Net.players.size() < 2:
			await get_tree().process_frame
		say.call("beigetreten, sieht %d Spieler" % Net.players.size())
		await wait(1.8)
		press("Bereit")
	while Net.phase != "intro":
		await get_tree().process_frame
	await wait(0.6 if role == "host" else 1.2)
	if Net.phase != "intro":
		say.call("FEHLER: Spiel beginnt ohne Bereit")
	press("Bereit")
	while Net.phase != "play":
		await get_tree().process_frame
	var g: Game = main.game
	say.call("gemeinsame Uhr minus Weltzeit: %.4f s, Ping %.1f ms" % [Net.now() - Time.get_unix_time_from_system(), Net.rtt * 1000])
	if which == "hockey":
		g.sim.mallet(Net.me()).bot = true
	elif which == "ice":
		g.sim.body(Net.me()).bot = true
	var plan := []
	if which == "disc":
		plan = DiscSim.bot(g.lanes, 7 if role == "host" else 11)
	while main.where == "play":
		await get_tree().process_frame
		if which == "ice":
			main.pad.stick = g.sim.body(Net.me()).push
		while plan.size() and plan[0][0] <= g.now:
			var q: Array = plan.pop_front()
			g.launch(Net.me(), g.now, q[1], q[2])
			Net.tell("throw", [g.now, q[1], q[2]])
	await wait(0.2)
	var mine := {}
	match which:
		"hockey": mine = { a = g.sim.goals }
		"ice": mine = g.sim.scores()
		"disc":
			for id: int in g.people:
				mine[id] = g.people[id].lane
	say.call("Ergebnis vom Gastgeber %s, eigenes Bild %s" % [Net.scores, mine])
	say.call(Meter.rounds[-1])
	await wait(0.5)
	press("direkt")
	await wait(1.6)
	# Jedes Handy muss jetzt auch das Buch des anderen haben, mit derselben Runde darin
	var other: String = Buch.friends.values()[0].text if Buch.friends.size() else ""
	if Buch.friends.size() != 1 or not other.contains("Gefühl bei") or not other.contains("Bilder/s"):
		say.call("FEHLER: Das Buch des anderen Handys fehlt oder ist alt (%d Bücher, %d Zeichen)" % [Buch.friends.size(), other.length()])
	elif Buch.report().count("##########") != 4:
		say.call("FEHLER: Im Sammelbericht fehlt ein Handy")
	else:
		say.call("Sammelbericht: beide Handys drin")
	if role == "join":
		say.call("Knopf Weiter: %s" % press("Weiter"))
		await wait(1.0)
	else:
		await wait(2.5)
		say.call("nach dem Weggang: Phase %s, %d Spieler" % [Net.phase, Net.players.size()])
