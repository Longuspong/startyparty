extends Node
## Nur zum Prüfen: startet ein Spiel, bedient es mit Berührungen und speichert Bilder. -- demo=<was>:<Ordner>[:Größe]
var main: Node3D
var dir_ := ""
var a: PackedStringArray

func shot(name_: String) -> void:
	if DisplayServer.get_name() == "headless":
		return
	RenderingServer.render_loop_enabled = true
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png("%s/%s.png" % [dir_, name_])
	RenderingServer.render_loop_enabled = false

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

func press(text: String) -> bool:
	for b: Button in main.ui.find_children("*", "Button", true, false):
		if b.text.begins_with(text) and not b.is_queued_for_deletion() and not b.disabled:
			b.pressed.emit()
			return true
	print("Knopf fehlt: ", text)
	return false

func at_time(t: float) -> void:
	while Net.now() - Net.start_at < t:
		await get_tree().process_frame

func _ready() -> void:
	a = main.demo.split(":")
	dir_ = a[1]
	RenderingServer.render_loop_enabled = false
	await wait(0.5)
	await call(a[0])
	get_tree().quit()

## Bilder: Startseite, Code eingeben, Warteraum mit Code
func code() -> void:
	await shot("start")
	press("Code eingeben")
	await wait(0.2)
	for l in ["K", "F"]:
		press(l)
		await wait(0.1)
	await shot("eingabe")
	press("Zurück")
	await wait(0.2)
	press("Partie eröffnen")
	while Net.phase != "lobby":
		await get_tree().process_frame
	await wait(0.3)
	await shot("warteraum")

## Ohne Internet öffnet die App die Partie nur im WLAN, und ein falscher Code führt zurück zur Startseite
func absage() -> void:
	RenderingServer.render_loop_enabled = false
	Net._broker = "ws://127.0.0.1:9/peerjs"
	Net.closed.connect(func(why: String) -> void: print("[absage] Meldung: ", why))
	press("Partie eröffnen")
	var t := Time.get_ticks_msec()
	while Net.phase != "lobby" and Time.get_ticks_msec() - t < 12000:
		await get_tree().process_frame
	print("[absage] ohne Vermittler: %s nach %.1f s" % ["alles gut, Partie nur im WLAN offen" if Net.phase == "lobby" and Net.hosting and Net.code == "" else "FEHLER, keine Partie", (Time.get_ticks_msec() - t) / 1000.0])
	main.quit()
	Net._broker = "ws://127.0.0.1:9000/peerjs"
	press("Code eingeben")
	for l in ["Z", "Z", "Z", "Z"]:
		await wait(0.1)
		press(l)
	t = Time.get_ticks_msec()
	while main.where != "menu" and Time.get_ticks_msec() - t < 16000:
		await get_tree().process_frame
	print("[absage] falscher Code: %s nach %.1f s" % ["alles gut, zurück auf der Startseite" if main.where == "menu" else "FEHLER, hängt fest", (Time.get_ticks_msec() - t) / 1000.0])

func menu() -> void:
	await shot("menu")
	press("Bericht")
	await wait(0.3)
	await shot("bericht")

func hockey() -> void:
	Net.solo("hockey")
	Net.game_seed = 5
	await wait(0.4)
	await shot("h1-regeln")
	press("Bereit")
	await at_time(0.05)
	var g: Game = main.game
	finger(Vector2(360, 1100), true)
	var shots := 0
	while Net.phase == "play" and Net.now() - Net.start_at < 14:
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
	Net.solo("ice")
	await wait(0.4)
	await shot("e1-regeln")
	press("Bereit")
	await at_time(0.05)
	var g: Game = main.game
	finger(Vector2(180, 1300), true, 0)
	pull(Vector2(230, 1220), 0)
	await at_time(1.0)
	await shot("e2")
	var shots := 0
	while Net.phase == "play" and Net.now() - Net.start_at < 24:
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
	if Net.phase == "result":
		await wait(0.3)
		await shot("e8-ergebnis")

func disc() -> void:
	Net.solo("disc")
	Net.game_seed = 5
	main.game.queue_free()
	main._open("disc")
	await wait(0.4)
	await shot("k1-regeln")
	press("Bereit")
	await at_time(0.3)
	var g: Game = main.game
	for lane in 5:
		var tries := 0
		while g.landed == lane and Net.phase == "play" and tries < 4 and Net.now() - Net.start_at < 45:
			while g.now < g.next_at + 0.3 and Net.phase == "play":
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
	main._stress()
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
	while Net.phase == "play":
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
