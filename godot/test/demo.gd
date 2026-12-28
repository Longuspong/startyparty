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

## Die Uhr des Bretts zählt die Bilder mit, sobald fake gesetzt ist: Mit --fixed-fps laufen Regeln und Figuren gleich schnell,
## auch während einer Aufnahme
func _process(dt: float) -> void:
	if Spielbrett.fake >= 0:
		Spielbrett.fake += dt

func wait(sec: float) -> void:
	await get_tree().create_timer(sec).timeout

func finger(at: Vector2, down: bool, i := 0) -> void:
	var e := InputEventScreenTouch.new()
	e.index = i
	e.position = at * get_window().size.x / main.get_viewport().get_visible_rect().size.x
	e.pressed = down
	Input.parse_input_event(e)

func pull(at: Vector2, i := 0, by := Vector2.ZERO) -> void:
	var e := InputEventScreenDrag.new()
	e.index = i
	e.position = at * get_window().size.x / main.get_viewport().get_visible_rect().size.x
	e.relative = by * get_window().size.x / main.get_viewport().get_visible_rect().size.x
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
	press("Einstellungen")
	await wait(0.2)
	await shot("einstellungen")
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
	# So sieht es mit Code aus, hier ohne Vermittler nur vorgespielt
	Party.role = "host"
	Net.code = "KFXP"
	press("Jeder für sich")
	await wait(0.3)
	main.page.scroll.scroll_vertical = 0
	await wait(0.1)
	await shot("warteraum-code")
	main.note()
	await wait(0.2)
	press("Lustig")
	await wait(0.1)
	await shot("notiz")

## Bilder: Üben, Menü und Pause
func menue() -> void:
	await only("ice", 4)
	press("Üben")
	await wait(4.5)
	await shot("ueben")
	press("Übung beenden")
	await wait(0.9)
	await shot("nach-ueben")
	main.open_menu()
	await wait(0.2)
	await shot("menue")
	press("Pause für alle")
	await wait(0.3)
	await shot("pause")
	press("Weiter")
	await wait(0.2)
	press("Bereit!")
	await until("Spielbeginn", func() -> bool: return main.where == "play")
	main.open_menu()
	press("Pause für alle")
	await wait(0.5)
	await shot("pause-spaeter")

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
	Spielbrett.fake = maxf(0, Spielbrett.fake)
	var seen := {}
	var last := ""
	var since := 0.0
	var stuck := 0.0
	var beat := 0.0
	var head := DisplayServer.get_name() == "headless"
	while true:
		await get_tree().process_frame
		var dt := get_process_delta_time()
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
			# Gefragt wird erst, wenn die Figur auf dem Feld steht. Partien übers Netz laufen hier mit schnelleren Regeln
			if ph.k in ["trophy", "ferry", "plant"] and main.tisch and not Net.online and not ph.get("ride", false):
				var k: Spielbrett.Tok = main.tisch.brett.toks[ph.pid]
				if k.queue.size() or k.t < 0.9:
					print("FEHLER %s: Frage %s, aber die Figur ist noch unterwegs (%d Hüpfer übrig, %.2f) nach %s" % [tag, name_, k.queue.size(), k.t, last])
			last = key
			since = 0
			stuck = 0
		if stuck > 60:
			print("FEHLER %s: hängt in %s fest, Runde %d" % [tag, name_, Party.s.round])
			return
		if since < (0.05 if head else 1.1 if ph.k not in ["show", "mgResult", "final", "over"] else 2.2):
			continue
		_music_fits(tag, name_)
		if not seen.has(name_):
			seen[name_] = true
			narrow(name_)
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

## Musik kommt nur vom Gastgeber: auf dem Brett und während der Ziehung die vom Brett, im Minispiel eine andere (oder keine)
func _music_fits(tag: String, where_: String) -> void:
	var heard: String = Sfx._want
	var board: String = Party.s.settings.board
	var inside: bool = Party.s.phase.k in main.MGS and not (main.page is Ansage and main.page.secret())
	if heard != "" if not Party.is_host() else (heard == board) == inside:
		print("FEHLER %s: In %s läuft „%s“" % [tag, where_, heard])

## Liegen alle Knöpfe der offenen Karte ganz auf dem Bildschirm?
func _whole() -> bool:
	var room := main.get_viewport().get_visible_rect()
	return main._over.find_children("*", "Button", true, false).all(func(b: Button) -> bool: return room.encloses(b.get_global_rect()))

## Passt die Seite in die Breite? Sonst ragt sie rechts aus dem Bild
func narrow(what: String) -> bool:
	if not main.page is Seite:
		return true
	var w: float = main.page._pad.get_combined_minimum_size().x
	if w > main.page.view.x + 0.5:
		print("FEHLER: %s ist %d breit, der Bildschirm nur %d" % [what, w, main.page.view.x])
		return false
	return true

## Ein erfundener Endstand zu viert: Alles für den Bonus-Pokal dieser Kategorie ist mitgeschrieben
func _pretend(bonus: String, names: Array, teams := false) -> void:
	var p: Partie = Party.p
	var s := p.s
	var ids: Array = s.players.keys()
	var r := Rng.new(bonus.length() * 77 + 5)
	s.settings.mode = "teams" if teams else "ffa"
	s.settings.rounds = 5
	s.round = 5
	s.order = ids
	s.bonus = bonus
	s.tale = {}
	for i in ids.size():
		s.players[ids[i]].merge({name = names[i % names.size()], stats = Partie._new_stats(), trophies = [2, 1, 0, 6][i], confetti = [31, 8, 17, 44][i], team = i % 2}, true)
	for k in (18 if bonus == "steps" else 7 if bonus == "confetti" else 5):
		for pid: String in ids:
			var one: Dictionary = s.players[pid]
			var hit := r.next() < 0.45
			match bonus:
				"steps":
					var v := r.whole(1, 6)
					p._note("steps", str(v), pid, v)
					one.stats.steps += v
				"confetti": p._gain(one, r.whole(1, 9), Bonus.FROM.keys()[r.whole(0, 4)])
				"events":
					if hit:
						p._note("events", Bonus.EVENTS.keys()[r.whole(0, 4)], pid, 1)
						one.stats.events += 1
				"reds":
					if hit:
						p._note("reds", str(k + 1), pid, 1)
						one.stats.reds += 1
				_:
					p._note(bonus, "%d|%s" % [k, ["tug", "ice", "hockey", "simon", "stopwatch"][k]], pid, int(hit))
					one.stats[Bonus.ALL[bonus].stat] += int(hit)
	p._start_final()

## Souvenirladen, volle Tasche und ein Wurf mit dem großen Würfel: tasche:<Ordner>[:Brett]
func tasche() -> void:
	Party.solo()
	Party.act({t = "settings", patch = {board = a[2] if a.size() > 2 else "insel", total = 2}})
	await wait(0.2)
	press("Spiel starten")
	await wait(0.3)
	var p: Partie = Party.p
	var id: String = p.s.players.keys().filter(func(q: String) -> bool: return not p.s.players[q].bot)[0]
	p.s.order = [id] + p.s.order.filter(func(q: String) -> bool: return q != id)
	p.s.order = p.s.players.keys() if p.s.order.size() < 2 else p.s.order
	p.s.turnIdx = p.s.order.find(id)
	p.s.players[id].merge({confetti = 60, items = []}, true)
	p._set_phase({k = "shop", pid = id, left = 2})
	await wait(3.0)
	await shot("laden")
	p.s.players[id].items = ["mini", "big", "double", "umbrella", "itch", "magnet"]
	p._set_phase(p._turn_phase())
	await wait(3.0)
	await shot("tasche")
	Party.act({t = "item", item = "big"})
	await wait(1.5)
	await shot("gross")
	Party.act({t = "roll", power = 0.4})
	await until("Der Wurf liegt", func() -> bool: return p.s.phase.k == "roll" and p.s.phase.value != null)
	await wait(0.9)
	await shot("wurf")

## Juckpulver fliegt zu einem Mitspieler: jucken:<Ordner>:<Sekunden,…>[:schirm]. Mit „schirm“ hat der einen Regenschirm
func jucken() -> void:
	Party.solo()
	Party.act({t = "settings", patch = {board = "insel", total = 4}})
	await wait(0.2)
	press("Spiel starten")
	await wait(0.3)
	var p: Partie = Party.p
	var id: String = p.s.players.keys().filter(func(q: String) -> bool: return not p.s.players[q].bot)[0]
	p.s.turnIdx = p.s.order.find(id)
	var foe: String = Bots.foes(p.s, id)[0]
	p.s.players[id].merge({confetti = 30, items = ["itch"], pos = 4}, true)
	p.s.players[foe].merge({pos = 9, items = ["umbrella"] if a.size() > 3 else []}, true)
	p._set_phase(p._turn_phase())
	Spielbrett.fake = maxf(0, Spielbrett.fake)
	var t := -3.0
	for x in ["0"] + Array(a[2].split(",")):
		while t < float(x):
			await get_tree().process_frame
			t += get_process_delta_time()
		if x == "0":
			Party.act({t = "item", item = "itch", pid = foe})
			continue
		await shot("jucken-%s" % x)
	print("jucken: alles gut")

## Der Bonus-Pokal zum Ansehen, Bilder nach so vielen Sekunden: schluss:<Ordner>:<Kategorie>:<Sekunden,…>[:teams]
func schluss() -> void:
	Party.solo()
	await wait(0.3)
	Party.act({t = "settings", patch = {total = 4}})
	press("Spiel starten")
	await wait(0.3)
	_pretend(a[2], ["Ronny", "Funki", "Hopsi", "Quaki"], a.size() > 4)
	var t := 0.0
	for x in a[3].split(","):
		while t < float(x):
			await get_tree().process_frame
			t += get_process_delta_time()
		await shot("%s-%05.1f" % [a[2], t])
	print("schluss: vorbei nach %.1f s: %s" % [t, main.page is Finale and main.page.over])

## Menü, Einstellungen, Notiz und Pause: ganz auf dem Bildschirm, auch am kleinen und am quer gehaltenen Handy
func _cards() -> int:
	var bad := 0
	for at: Vector2i in [Vector2i(720, 1560), Vector2i(720, 1280), Vector2i(1600, 900), Vector2i(1600, 720)]:
		get_window().content_scale_size = at
		await wait(0.2)
		get_window().content_scale_factor = 1
		for q: Array in [["Menü", main.open_menu], ["Einstellungen", main.open_settings], ["Notiz", main.note], ["Pause", Party.act.bind({t = "pause", on = true})]]:
			q[1].call()
			for k in 4:
				await get_tree().process_frame
			var panel: Control = main._over.find_children("*", "PanelContainer", true, false)[0]
			var roll: ScrollContainer = main._over.find_children("*", "ScrollContainer", true, false)[0]
			var room: Rect2 = main.get_viewport().get_visible_rect()
			print("[fenster] %s %s: %d von %d hoch" % [q[0], at, roll.get_child(0).get_combined_minimum_size().y, roll.size.y])
			if not room.encloses(panel.get_global_rect()):
				bad += 1
				print("FEHLER: Fenster %s ragt aus dem Bild: %s bei %s" % [q[0], panel.get_global_rect(), room.size])
			# Am Fernseher kann niemand rollen
			if at.y == 900 and roll.clip_contents:
				bad += 1
				print("FEHLER: Fenster %s ist zu hoch für den Fernseher" % q[0])
			if q[0] == "Pause":
				Party.act({t = "pause", on = false})
			main._shut()
	return bad

## Alle Ergebnisse mit allen Texten und den längsten Namen: Nichts darf aus dem Bild ragen, hochkant und quer
func breit() -> void:
	var bad := 0
	var n := 0
	var texts := []
	for g: Dictionary in JSON.parse_string(FileAccess.get_file_as_string("res://test/bots.json")):
		texts.append_array(g.get("texte", []))
	Party.solo()
	await wait(0.2)
	Party.act({t = "settings", patch = {total = 4}})
	press("Spiel starten")
	await wait(0.2)
	# Ohne Bildschirm ist das Fenster quadratisch: Die Größe der Oberfläche kommt darum von hier. Erst Handy, dann Fernseher
	get_window().content_scale_aspect = Window.CONTENT_SCALE_ASPECT_IGNORE
	bad += await _cards()
	n += 16
	for at: Vector2i in [Vector2i(720, 1560), Vector2i(1600, 900)]:
		get_window().content_scale_size = at
		await wait(0.2)
		get_window().content_scale_factor = 1
		var size_: Vector2 = main.get_viewport().get_visible_rect().size
		if not size_.is_equal_approx(at):
			bad += 1
			print("FEHLER: Oberfläche ist %s statt %s" % [size_, at])
		for q: String in Bonus.ALL:
			for teams: bool in [false, true]:
				_pretend(q, ["Maximiliane WM", "WWWWWWWWWWWWWW"], teams)
				while not main.page is Finale:
					await get_tree().process_frame
				for step in ["Pokalstand", "Auflösung", "Schluss"]:
					if step == "Auflösung":
						main.page._open()
						main.page._step(0)
					elif step == "Schluss":
						main.page._jump()
					bad += int(not narrow("Bonus-Pokal %s, %s" % [q, step]))
					# Am Fernseher kann niemand rollen
					await get_tree().process_frame
					await get_tree().process_frame
					var high: Vector2 = Vector2(main.page.body.get_combined_minimum_size().y, main.page.scroll.size.y)
					if high.x > high.y + 0.5:
						bad += 1
						print("FEHLER: Bonus-Pokal %s, %s: %d hoch, Platz nur %d (%s, Teams %s)" % [q, step, high.x, high.y, at, teams])
					n += 1
				Party.p._finish_game()
				while not main.page is Ehrung:
					await get_tree().process_frame
				bad += int(not narrow("Siegerehrung"))
		var ids: Array = Party.s.players.keys()
		for m: Dictionary in Spiele.all():
			for v: float in texts.filter(func(t: Array) -> bool: return t[0] == m.id).map(func(t: Array) -> float: return t[1]):
				var ph := {k = "mgResult", game = m.id, winners = [ids[1], ids[3]], teams = [[ids[0], ids[2]], [ids[1], ids[3]]], scores = {}, rewards = {}}
				for id: String in ids:
					ph.scores[id] = v
					ph.rewards[id] = 10
				# Zwei Teams, die drei gegen einen, und der Zwischenstand
				for step in ["", "drei", "stand"]:
					if step == "drei":
						if not "1v3" in m.slots:
							continue
						ph.teams = [[ids[0]], [ids[1], ids[2], ids[3]]]
					ph.step = "" if step == "drei" else step
					Party.s.phase = ph
					main.go(Ergebnis.new(main), "result")
					bad += int(not narrow("Ergebnis %s (%s) %s" % [m.name, v, step]))
					n += 1
				if n % 20 == 0:
					await get_tree().process_frame
	# Ein langer Hinweis im Spiel, direkt nach einem kurzen: Das Schild bleibt zwei Zeilen hoch
	get_window().content_scale_size = Vector2i(720, 1560)
	await wait(0.2)
	main.say("Los!", 1.0)
	await wait(0.1)
	main.say("Ihr seid Pink! Rahmt gemeinsam möglichst viel Boden ein.", 1.0)
	await wait(0.2)
	if main.msg.size.y > 180:
		bad += 1
		print("FEHLER: Das Schild mit einem langen Hinweis ist %d hoch" % main.msg.size.y)
	var q := await _rule_pages()
	bad += q[0]
	n += q[1]
	print("breit: %s, %d Seiten" % ["alles gut" if not bad else "%d Fehler" % bad, n])

## Regelseiten aller Minispiele: Titelbild da, nichts muss gerollt werden, und die Ziehung läuft nur einmal
func _rule_pages() -> Array:
	var bad := 0
	var n := 0
	var ids: Array = Party.s.players.keys()
	for at: Vector2i in [Vector2i(720, 1560), Vector2i(720, 1280), Vector2i(1600, 900)]:
		get_window().content_scale_size = at
		await wait(0.2)
		get_window().content_scale_factor = 1
		for m: Dictionary in Spiele.all():
			for duel: bool in [false, true]:
				if duel and not "duel" in m.slots:
					continue
				var ph := {k = "mgIntro", game = m.id, ready = [ids[1]], practicing = [ids[0]], pool = [m.id], teams = [[ids[0]], [ids[1]]] if duel else [[ids[0], ids[2]], [ids[1], ids[3]]], mode = "Jeder gegen jeden", modes = ["Jeder gegen jeden"]}
				if duel:
					ph.merge({duel = 20, trophy = true})
				Party.s.phase = ph
				main.go(Ansage.new(main), "intro")
				for k in 5:
					await get_tree().process_frame
				var page: Ansage = main.page
				bad += int(not narrow("Regelseite " + m.name))
				var high: float = page.body.get_combined_minimum_size().y
				if high > page.scroll.size.y + 0.5 or page._pic.size.y < (430 if at.y == 1560 else 150) or not page._pic.texture:
					bad += 1
					print("FEHLER: Regelseite %s bei %s: Text %d hoch, Platz %d, Bild %d hoch" % [m.name, at, high, page.scroll.size.y, page._pic.size.y])
				n += 1
	# Die Ziehung aus dem Hut gibt es einmal. Wer geübt oder das Handy gedreht hat, sieht gleich die Regeln
	Party.s.phase.merge({pool = ["ice", "tug", "volley"], modes = ["2 gegen 2", "1 gegen 3"]}, true)
	Ansage._seen = ""
	main.go(Ansage.new(main), "intro")
	var first: bool = main.page._draw_ != null
	main.page._rules()
	main.go(Ansage.new(main), "intro")
	if not first or main.page._draw_ or not main.page._btns:
		bad += 1
		print("FEHLER: Die Ziehung kommt nicht genau einmal (beim ersten Mal: %s)" % first)
	return [bad, n]

## App erneuern: gibt es etwas Neues, laden, einspielen. Braucht test/stand.mjs und -- stand=http://127.0.0.1:9100/neu/
func aktualisieren() -> void:
	var up: Aktuell = main.aktuell
	var opened := []
	Aktuell.opener = func(at: String) -> void: opened.append(at)
	var bad := []
	var want := func(ok: bool, what: String) -> void:
		if not ok:
			bad.append("%s (Stand %d)" % [what, up.state])
	await wait(1.0)
	want.call(up.state == Aktuell.THERE, "Neue Fassung nicht bemerkt")
	await shot("neu-start")
	press("Neue Version")
	await wait(0.3)
	await shot("neu-da")
	# Die Liste ist viel zu lang für den Bildschirm: Alle Knöpfe bleiben zu sehen, und die Liste rollt mit dem Finger
	var lists: Array = main._over.find_children("*", "ScrollContainer", true, false)
	var list: ScrollContainer = lists[-1]
	want.call(_whole(), "Knöpfe ragen aus dem Bild")
	var at := list.get_global_rect().get_center()
	finger(at, true)
	for k in 12:
		pull(at - Vector2(0, 20 * k), 0, Vector2(0, -20))
		await get_tree().process_frame
	finger(at - Vector2(0, 240), false)
	await wait(0.2)
	want.call(list.scroll_vertical > 100, "Die Liste rollt nicht (%d)" % list.scroll_vertical)
	await shot("neu-gerollt")
	press("Jetzt laden")
	await wait(0.5)
	want.call(up.state == Aktuell.LOADING, "Laden beginnt nicht")
	await shot("neu-laden")
	for k in 40:
		await wait(0.1)
	want.call(up.state == Aktuell.READY and opened.size() == 1 and opened[0] == ProjectSettings.globalize_path(Aktuell.FILE), "Installieren öffnet nicht")
	await shot("neu-fertig")
	press("Lieber im Browser")
	want.call(opened.size() == 2 and opened[1] == Aktuell.site, "Browser öffnet nicht")
	press("Schließen")
	await wait(0.2)
	# Falsche Prüfsumme: nichts einspielen. Alte Fassung und Seite weg: nichts anbieten
	for q: Array in [["kaputt", Aktuell.THERE], ["alt", Aktuell.CURRENT], ["weg", Aktuell.OFFLINE]]:
		Aktuell.site = "http://127.0.0.1:9100/%s/" % q[0]
		up.state = Aktuell.IDLE
		press("Einstellungen")
		await wait(0.1)
		press("Aktualisieren")
		await wait(0.6)
		want.call(up.state == q[1], q[0])
		if q[0] == "kaputt":
			press("Jetzt laden")
			for k in 40:
				await wait(0.1)
			want.call(up.state == Aktuell.BROKEN and opened.size() == 2, "Falsche Datei eingespielt")
		await shot("neu-" + q[0])
		press("Schließen")
		await wait(0.2)
	for b: String in bad:
		print("FEHLER: ", b)
	print("aktualisieren: ", "alles gut" if bad.is_empty() else "%d Fehler" % bad.size())

## Regeln, Spiel und Ergebnis eines Minispiels aus einer echten Partie: seiten3:<Ordner>:<Spiel>[:<Anzahl Leute>[:ueben]]
func seiten3() -> void:
	await only(a[2], int(a[3]) if a.size() > 3 else 2)
	await wait(0.4)
	if a.size() > 4:
		# Nach dem Üben stehen wieder die Regeln da, und nichts vom Spiel davor
		press("Üben")
		while main.where != "practice" or Net.now() < Net.start_at + 1.0:
			await get_tree().process_frame
		main._practiced({})
		await wait(1.5)
	if main.tasten.visible or main.pad.visible:
		print("FEHLER: Tasten oder Knüppel sind hinter den Regeln zu sehen")
	await shot(a[2] + "-1-regeln")
	press("Bereit!")
	while Party.s.phase.k != "mgPlay" or Net.now() < Net.start_at + 1.0:
		await get_tree().process_frame
	await shot(a[2] + "-2-spiel")
	var sc := {}
	for id: int in Net.ids():
		sc[id] = randi() % 6
	# In Teamspielen Werte, wie sie wirklich vorkommen
	var real: Array = {statue = [1002, 3999, 3062, 3083], pinball = [1000, 3004, 3000, 3001], row = [1168, 1168, 83, 83], tug = [38, 23, 32, 11], frost = [3, 0, 0, 0]}.get(a[2], [])
	for i in real.size():
		sc[Spiele.flat(Net.teams)[i]] = real[i]
	Net.finish(sc)
	while Party.s.phase.k != "mgResult":
		await get_tree().process_frame
	await wait(1.6)
	await shot(a[2] + "-3-ergebnis")
	print("seiten3: alles gut")

## Bild für die Seite /download: die Startseite ohne Knöpfe (werkzeug/web/held.webp)
func plakat() -> void:
	await wait(1.0)
	main.ui.visible = false
	await wait(0.4)
	await shot("held")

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

## In welcher Aufstellung ein Spiel zum Prüfen läuft, sonst zu viert
const FORMS := {tug = "2v2", lamp = "2v2", skewer = "2v2", sand = "2v2", frost = "1v3", mole = "1v3", pillow = "1v3", decoy = "1v3", statue = "1v3", pinball = "1v3", rps = "2", hockey = "2", row = "2", memory = "2", cups = "2", dig = "2", foam = "2", volley = "2"}

## Baut eine Szene ohne Partie auf
func _stage(which: String, form: String, sd: int, zu := false) -> void:
	var n: int = {"2": 2, "3": 3}.get(form, 4)
	var kinds := [5, 1, 0, 3] if which.length() % 2 else [0, 1, 2, 3]
	var cast := {}
	for i in n:
		var id := 1 if i == 0 and not zu else -1 - i
		cast[id] = {char = kinds[i], slot = i, name = "Ronny" if i == 0 else Net.ANIMALS[kinds[i]][1], bot = i > 0, diff = ["medium", "hard", "medium", "easy"][i]}
	var l := cast.keys()
	var sides: Array = l.map(func(id: int) -> Array: return [id])
	match form:
		"2v2": sides = [[l[0], l[2]], [l[1], l[3]]]
		"1v3": sides = [[l[0]], [l[1], l[2], l[3]]]
		"3v1": sides = [[l[1]], [l[0], l[2], l[3]]]
	main._page(null)
	Net.solo()
	Net.alone = true
	Net.fake = 1.0
	Net.stage(cast, which, sd, Net.now() + 1.2, sides)
	main._open(which)
	main._play("play")

## Eine Szene ohne Partie, zum Ansehen: szene:<Ordner>:<Spiel>:<2|3|4|2v2|1v3|3v1>:<Sekunden,…>[:hand|zu[:<Startwert>]]
## Mit „jubel“ hinter allem jubeln alle Figuren die ganze Zeit: Geht alles mit, was sie tragen?
## Die eigene Figur spielt der Rechner, mit hand tippt ein Zufallsfinger, mit zu schaut man nur zu. Mit --fixed-fps 30 aufrufen, dann läuft es im Zeitraffer
func szene() -> void:
	var jubel := a[-1] == "jubel"
	if jubel:
		a.resize(a.size() - 1)
	var which := a[2]
	var form := a[3] if a.size() > 3 else "4"
	_stage(which, form, int(a[6]) if a.size() > 6 else 4711, a.size() > 5 and a[5] == "zu")
	var g: Game = main.game
	var hand := a.size() > 5 and a[5] == "hand"
	if g is RtGame and not hand:
		g.lauf.bots[1] = true
	var score := [{}]
	Net.done.connect(func(sc: Dictionary) -> void: score[0] = sc)
	var times := (a[4] if a.size() > 4 else "2,8").split(",")
	var k := 0
	var t := -1.0
	var beat := 0.0
	while score[0].is_empty() and t < 200:
		await get_tree().process_frame
		Net.fake += get_process_delta_time()
		t = Net.now() - Net.start_at
		if jubel:
			for id: int in g.figs:
				g.figs[id].set_meta("joy", 9.0)
		if k < times.size() and (times[k] != "e" and t >= times[k].to_float() or times[k] == "e" and g.closing > 0 and g.closing < 0.9):
			await shot("%s-%s-%d" % [which, form, k])
			k += 1
			if k == times.size() and not hand and times[-1] != "e":
				break
		if hand and t > beat:
			beat = t + 0.07
			var at := Vector2(randf(), randf()) * main.get_viewport().get_visible_rect().size * Vector2(1, 0.88) + Vector2(0, 160)
			var i := randi() % 2
			if randf() < 0.5:
				finger(at, true, i)
			elif randf() < 0.7:
				pull(at, i)
			else:
				finger(at, false, i)
	if g is RtGame and g.plays:
		print("%s %s: %d Eingaben, Punkte %s, Ergebnis %s" % [which, form, g.lauf.logs[1].size(), g.points(), score[0]])
	else:
		print("%s %s: Punkte %s, Ergebnis %s" % [which, form, g.points(), score[0]])

## Schaschlik mit echten Wischern (demo=wisch:x, mit --fixed-fps 60): Kommt der Wurf dort an, wohin gewischt wurde, und trifft der Stich?
## Mit einem Ordner statt x gibt es dazu Bilder
func wisch() -> void:
	var bad := 0
	for sd: int in [3, 1]:
		_stage("skewer", "2v2", sd)
		var g: RtGame = main.game
		var o: Dictionary = g.sim.ts[g.mine]
		var throws: bool = o.thrower == 1
		var way := [] as Array
		var worst := 0.0
		var seen := 0
		var pause := 0.0
		var t := -1.0
		while not g.sim.done() and t < 60:
			await get_tree().process_frame
			Net.fake += get_process_delta_time()
			t = Net.now() - Net.start_at
			var v: Vector2 = main.size()
			if t < 0.2:
				continue
			if dir_ != "x" and way.size() == 4 and o.spit.size() in [1, 3]:
				await shot("wisch-%d-%d" % [sd, o.spit.size()])
			if throws:
				for q: Array in o.items:
					if q[6] > seen:
						seen = q[6]
						# Gezielt war auf die Mitte, den Wind mitgerechnet
						worst = maxf(worst, absf(SkewerSim.lands(q[0], q[2], q[3])))
				pause -= get_process_delta_time()
				if way.is_empty() and pause <= 0 and o.items.is_empty() and o.spit.size() < 5:
					var kind: int = g.sim.wanted(g.mine)
					var from: Vector2 = main.cam.unproject_position(g.sides[g.mine].g.to_global(Vector3(SkewerSim.bowl(kind), 1.1, 0)))
					var to: Vector2 = main.cam.unproject_position(g.sides[g.mine].g.to_global(Vector3(-g.sim.wind(g.mine) * SkewerSim.BLOW * SkewerSim.LIGHT[kind], SkewerSim.HIGH, SkewerSim.FAR)))
					# Ein kurzer Wisch, der auf halber Strecke endet
					way = range(9).map(func(i: int) -> Vector2: return from.lerp(to, i * 0.05))
					finger(way.pop_front(), true)
				elif way.size() == 1:
					finger(way.pop_front(), false)
					pause = 1.2
				elif way.size():
					pull(way.pop_front())
			else:
				if way.is_empty() and o.items.size() and o.rest <= 0:
					way = [v * Vector2(0.5, 0.75)]
					finger(way[0], true)
				elif way.size() == 1 and o.items.size():
					# Erst zur Seite ziehen, bis der Spieß darunter steht, dann nach oben
					var q: Array = o.items[0]
					var left: float = SkewerSim.FLY[q[0]] - q[4]
					if left < 0.07:
						way = range(1, 7).map(func(i: int) -> Vector2: return way[0] - Vector2(0, v.y * 0.02 * i))
					else:
						way[0].x += clampf((SkewerSim.lands(q[0], q[2], q[3]) - g.goal) / g._unit() * 0.4, -20, 20)
						pull(way[0])
				elif way.size() > 1 or way.size() and o.items.is_empty():
					var at: Vector2 = way.pop_front()
					if way.is_empty():
						finger(at, false)
					else:
						pull(at)
		var p: int = g.sim.points_of(g.mine)
		print("Schaschlik, %s: %d Punkte in %.0f s, %d Würfe, %d Fehlstiche%s" % ["Werfer" if throws else "Fänger", p, t, o.count, g.sim.misses, ", höchstens %.2f daneben" % worst if throws else ""])
		if o.spit.size() < 5 or (worst > 0.3 or seen < 5 if throws else p < 85):
			bad += 1
			print("FEHLER: Schaschlik, Wischen als %s klappt nicht" % ("Werfer" if throws else "Fänger"))
	if not bad:
		print("wisch: alles gut")

## Titelbild eines Minispiels: titel:<Ordner>:<Spiel>[:<Sekunden,…>]. Ohne Sekunden fertig zugeschnitten als game_<Spiel>.webp.
## Die Szene von heute, ohne Anzeigen und Namen. Hat sich ein Spiel sichtbar geändert, neu aufnehmen: werkzeug/titel.sh <Spiel>
## at: Sekunde, cut: Ausschnitt (links, oben, Größe) als Anteil am Bild, form: Aufstellung, sd: Startwert, signs: Zahlen in der Szene bleiben
const TITEL := {
	"catcher": {at = 2.0, cut = [0.22, 0.3, 0.65]}, "chests": {at = 5.0, cut = [0.18, 0.06, 0.66]}, "climb": {at = 1.6, cut = [0.28, 0.0, 0.64]},
	"cookie": {at = 2.0, cut = [0.12, 0.09, 0.84]}, "cross": {at = 2.0, cut = [0.22, 0.3, 0.58]}, "cups": {at = 2.0, cut = [0.12, 0.17, 0.78]},
	"curling": {at = 18.0, cut = [0.24, 0.02, 0.54]}, "decoy": {at = 5.0, cut = [0.02, 0.02, 0.96]}, "dig": {at = 6.0, cut = [0.1, 0.1, 0.82], signs = true},
	"disc": {at = 2.0, cut = [0.15, 0.16, 0.7]}, "disco": {at = 25.0, cut = [0.5, 0.2, 0.46]}, "flap": {at = 4.0, cut = [0.08, 0.14, 0.62]}, "foam": {at = 1.5, cut = [0.1, 0.13, 0.82]},
	"frost": {at = 5.0, cut = [0.1, 0.05, 0.8]}, "golf": {at = 2.72, sd = 4712, cut = [0.2, 0.09, 0.6]}, "hockey": {at = 1.5, cut = [0.09, 0.04, 0.83]},
	"sand": {at = 6.0, cut = [0.02, 0.21, 0.54]}, "skewer": {at = 13.44, cut = [0.25, 0.34, 0.5]}, "ice": {at = 9.0, cut = [0.17, 0.12, 0.68]}, "lamp": {at = 1.5, cut = [0.12, 0.27, 0.65]},
	"memory": {at = 24.0, cut = [0.04, 0.08, 0.92]}, "mole": {at = 9.0, cut = [0.12, 0.02, 0.82]}, "paint": {at = 12.0, cut = [0.14, 0.1, 0.74]},
	"pass": {at = 9.0, cut = [0.16, 0.13, 0.72]}, "pillow": {at = 5.0, cut = [0.02, 0.01, 0.96]}, "pinball": {at = 9.0, cut = [0.2, 0.28, 0.6]},
	"reaction": {at = 1.5, cut = [0.12, 0.08, 0.76]}, "row": {at = 5.0, cut = [0.17, 0.16, 0.6]}, "rps": {at = -0.4, cut = [0.21, 0.395, 0.56]},
	"scratch": {at = 2.0, cut = [0.14, 0.11, 0.73]}, "simon": {at = 1.5, cut = [0.08, 0.1, 0.84]},
	"snake": {at = 16.0, cut = [0.05, 0.04, 0.9]}, "statue": {at = 4.0, form = "3v1", cut = [0.235, 0.325, 0.56]}, "stopwatch": {at = 1.5, cut = [0.05, 0.07, 0.66], signs = true},
	"tower": {at = 4.0, cut = [0.15, 0.25, 0.7]}, "trail": {at = 5.0, cut = [0.08, 0.04, 0.86]}, "tug": {at = 1.5, cut = [0.0, 0.0, 1.0]}, "volley": {at = 2.72, sd = 11, cut = [0.05, 0.03, 0.9]},
}
const TITEL_SIZE := Vector2i(1080, 654)

func titel() -> void:
	_draw(false)
	var which := a[2]
	var how: Dictionary = {form = FORMS.get(which, "4"), sd = 4711}.merged(TITEL[which], true)
	_stage(which, how.form, how.sd)
	var g: Game = main.game
	if g is RtGame:
		g.lauf.bots[1] = true
	var times: Array = Array(a[3].split(",")).map(func(x: String) -> float: return x.to_float()) if a.size() > 3 else [how.at]
	for k in times.size():
		if which == "rps" and times[k] < 0:
			# So lange nach dem Aufdecken
			times[k] = g.times(0)[2] - times[k]
		while Net.now() - Net.start_at < times[k]:
			await get_tree().process_frame
			Net.fake += get_process_delta_time()
			_pose(which, g, Net.now() - Net.start_at)
		var off: Array = [main.hud, main.big, main.msg, main.pad, main.tasten, main.zu]
		for x: String in ["zug", "thumbs", "pull", "bar"]:
			if x in g:
				off.append(g.get(x))
		for c: Variant in off:
			if c is Control:
				c.scale = Vector2.ZERO
		for l: Label3D in g.find_children("*", "Label3D", true, false):
			if not how.get("signs", false) or l in g.signs.values():
				l.layers = 0
		_draw(true)
		for n in 2:
			await RenderingServer.frame_post_draw
		var img := get_viewport().get_texture().get_image()
		_draw(false)
		var full := Vector2(img.get_size())
		var cut: Array = how.cut
		img = img.get_region(Rect2i(full * Vector2(cut[0], cut[1]), full * cut[2]))
		img.resize(TITEL_SIZE.x, TITEL_SIZE.y, Image.INTERPOLATE_LANCZOS)
		if a.size() > 3:
			img.save_png("%s/%s-%d.png" % [dir_, which, k])
		else:
			img.save_webp("%s/game_%s.webp" % [dir_, which], true, 0.86)
	print("titel: alles gut")

## Wo nur die eigene Figur etwas tut, macht sie hier das Nötigste fürs Bild
func _pose(which: String, g: Game, t: float) -> void:
	if t <= 0:
		return
	match which:
		"tower":
			if g.level < 5 and absf(g.cur.x - g.below.x) < 11:
				g.drop()
		"climb":
			g.h = 3.0
		"cross":
			if fmod(t, 0.55) < 0.034 and g.run.row < 6:
				g.go("f")
		"catcher":
			for d: Dictionary in g.drops:
				if not d.done and not d.bad and d.at < t * 1000 and d.y < 530 and d.y > 250:
					g.target = d.x
					break
		"flap":
			if g.bird.v < -2.0 and g.bird.y < 5.0:
				g.touch(0, Vector2.ZERO, true, t)
		"cookie":
			if g.strokes.is_empty():
				g.strokes.append(Array(g.pts).slice(0, int(g.pts.size() * 0.6)))
				g._line()
		"scratch":
			if g.cleared == 0:
				for i in 60:
					g._rub_at(Vector2(40 + 150 * i / 60.0 , 80 + sin(i * 0.9) * 46))
		"disc":
			# Die Bahn mit den Schafen
			g.landed = 1
			g.view = 1.0
			for p: Dictionary in g.people.values():
				p.lane = 1
				p.at = 1.0
		"golf":
			# Mitten im Sprung über den Teich
			if g.h == 0:
				g.h = 2
				g.ball = g.holes[2].put(g.holes[2].d.tee)
			elif t > 2 and g.s == 0:
				g.ball.vz = -0.82 * Bahnen.V_MAX
				g.sim_t = t
				g.s = 1
		"rps":
			g.choose(1)
			for m: Dictionary in g.men:
				if m.id != Net.me():
					g.picks[m.id] = [2]
					g.when[m.id] = [0.0]

## Mister Konfetti zieht ein Minispiel aus dem Hut: hut:<Ordner>:<Sekunden,…>. Mit „bonus“ dahinter der Bonus-Pokal am Anfang
func hut() -> void:
	Party.solo()
	await wait(0.3)
	Party.act({t = "settings", patch = {total = 4}})
	press("Spiel starten")
	await wait(0.4)
	if a.size() > 3:
		Party.p._set_phase({k = "show"})
		while not main.page is Eroeffnung:
			await get_tree().process_frame
		main.page.go(main.page.steps.size() - 3)
	else:
		Party.p._start_mg_intro()
	var t := 0.0
	for x in a[2].split(","):
		while t < x.to_float():
			# Auch zwischen den Bildern soll er sich bewegen
			Mister.still = false
			await get_tree().process_frame
			t += get_process_delta_time()
		await shot("hut-%s" % x)
	print("hut: alles gut")

## Schnick-Schnack mit vorgegebenen Zeichen (0 Stein, 1 Schere, 2 Papier): schnick:<Ordner>:<eigenes><anderes>:<Sekunden ab dem Aufdecken,…>
func schnick() -> void:
	_stage("rps", "2", 4711)
	var g: Game = main.game
	var times := a[3].split(",")
	var k := 0
	for m: Dictionary in g.men:
		if m.id != Net.me():
			g.picks[m.id] = [int(a[2][1])]
			g.when[m.id] = [0.0]
	while k < times.size():
		await get_tree().process_frame
		Net.fake += get_process_delta_time()
		g.choose(int(a[2][0]))
		if Net.now() - Net.start_at >= g.times(0)[2] + times[k].to_float():
			await shot("%s-%d" % [a[2], k])
			k += 1
	print("schnick: alles gut")

## Was kostet ein Spiel? messen:x:<Spiel>[:<Form>[:<Sekunden>]], mit --fixed-fps 60 und Bildschirm (xvfb-run). Alle vier spielt der Rechner.
## Gezählt wird das schlimmste Bild: Zeichenaufrufe der Szene und der Schatten, Dreiecke, und wie lange der eigene Code je Bild rechnet
func messen() -> void:
	a.resize(maxi(a.size(), 5))
	var form := a[3] if a[3] else FORMS.get(a[2], "4") as String
	var till := a[4].to_float() if a[4] else 40.0
	_stage(a[2], form, 4711)
	var g: Game = main.game
	if g is RtGame:
		g.lauf.bots[1] = true
	var over := [false]
	Net.done.connect(func(_sc: Dictionary) -> void: over[0] = true)
	main.set_process(false)
	var ms: PackedFloat64Array = []
	var top := {}
	var twins := ["", 0]
	var next := -0.5
	var t := -1.0
	while t < till and not over[0]:
		await get_tree().process_frame
		Net.fake += 1 / 60.0
		t = Net.now() - Net.start_at
		var t0 := Time.get_ticks_usec()
		main._process(1 / 60.0)
		ms.append((Time.get_ticks_usec() - t0) / 1000.0)
		if t < next:
			continue
		next += 3.0
		_draw(true)
		await RenderingServer.frame_post_draw
		await RenderingServer.frame_post_draw
		var v := get_viewport().get_viewport_rid()
		for q: Array in [["bild", RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE], ["schatten", RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW], ["anzeige", RenderingServer.VIEWPORT_RENDER_INFO_TYPE_CANVAS]]:
			top[q[0]] = maxi(top.get(q[0], 0), RenderingServer.viewport_get_render_info(v, q[1], RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME))
			if q[0] != "anzeige":
				top.dreiecke = maxi(top.get("dreiecke", 0), RenderingServer.viewport_get_render_info(v, q[1], RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME))
		_draw(false)
		# Gleiche Teile, die einzeln gezeichnet werden: Kandidaten für Schwarm (schwarm.gd)
		var same := {}
		for i: MeshInstance3D in g.find_children("*", "MeshInstance3D", true, false):
			if i.is_visible_in_tree() and i.layers and i.mesh:
				var key := [i.mesh, i.material_override]
				same[key] = same.get(key, 0) + 1
		var many := same.values().filter(func(n: int) -> bool: return n > 2)
		many.sort()
		many.reverse()
		var sum: int = many.reduce(func(x: int, n: int) -> int: return x + n - 1, 0)
		if sum > twins[1]:
			twins = [str(many.slice(0, 8)), sum]
	ms.sort()
	print("MESSEN %-10s %-4s Aufrufe %4d + Schatten %4d + Anzeige %3d, Dreiecke %4d Tsd., Code je Bild %.2f ms, 99 %% unter %.2f, %d s, gleiche Teile %s" % [a[2], form, top.bild, top.schatten, top.anzeige, top.dreiecke / 1000, ms[ms.size() / 2], ms[int(ms.size() * 0.99)], t, twins[0]])

## Alle Minispiele und Bretter einmal aufbauen (demo=herum:x): Ist irgendeine Form verkehrt herum, sodass man in sie hineinsieht? Geht ohne Bild
func herum() -> void:
	var seen := {}
	var bad := 0
	for m: Dictionary in Spiele.all():
		main.scenery = ""
		_stage(m.id, FORMS.get(m.id, "4"), 4711)
		for k in 4:
			await get_tree().process_frame
		if not Sfx.SONGS.has(Sfx.LIKE.get(main.scenery, main.scenery)):
			bad += 1
			print("FEHLER: %s hat keine Musik, Kulisse „%s“" % [m.name, main.scenery])
		for t in BretterTest.turned(main.game, seen):
			bad += 1
			print("FEHLER: %s: %s ist verkehrt herum" % [m.name, t])
	for id: String in Brett.all():
		for f in DirAccess.get_files_at(Welt.DIR):
			f = f.trim_suffix(".remap")
			if f.begins_with(id) and f.ends_with(".scn"):
				var o := Welt.piece(f.get_basename())
				for t in BretterTest.turned(o, seen):
					bad += 1
					print("FEHLER: %s: %s ist verkehrt herum" % [f, t])
				o.free()
	print("herum: %s, %d Formen" % ["alles gut" if not bad else "%d Fehler" % bad, seen.size()])

## Jedes Minispiel im Schnelldurchlauf bis zum Ende, danach bleibt es hinter dem Ergebnis stehen (demo=fanfare:x, mit --fixed-fps 30):
## Die Fanfare kommt höchstens einmal und fängt dort nicht von vorn an. Und wer man ist, steht nur vor dem „Los!“ da, nie über dem laufenden Spiel
func fanfare() -> void:
	var bad := 0
	for m: Dictionary in Spiele.all():
		_stage(m.id, FORMS.get(m.id, "4"), 4711)
		var g: Game = main.game
		if g is RtGame:
			g.lauf.bots[1] = true
		var fin := [false]
		var stop := func(_sc: Dictionary) -> void: fin[0] = true
		Net.done.connect(stop)
		var n := 0
		var after := 0
		var rest := 0
		var told := false
		var late := false
		for k in 4000:
			# Ohne die Sperre in Sfx.fanfare(), sonst verdeckte sie den Fehler
			Sfx._won = -INF
			Meter._heard = ["", 0]
			await get_tree().process_frame
			if g.role() != "" and main.msg.visible and (main.msg.get_node("T") as Label).text == g.role():
				told = true
				late = late or Net.now() - Net.start_at > 0.9
			if Meter._heard[0] == "win":
				n += 1
				after += int(fin[0])
			if not fin[0]:
				Net.fake += 0.1
				if m.id == "hockey":
					g.sim.goals = [1, 0]
				continue
			# Ab hier wie in der Partie: Das Ergebnis liegt davor, das Spiel dahinter
			Net.phase = "lobby"
			main.where = "result"
			rest += 1
			if rest > 150:
				break
		Net.done.disconnect(stop)
		if told != (g.role() != "") or late:
			bad += 1
			print("FEHLER: %s: Der Hinweis „%s“ %s" % [m.name, g.role(), "steht noch im laufenden Spiel" if late else "fehlt vor dem Start"])
		if not fin[0] or after or n > 2:
			bad += 1
			print("FEHLER: %s: %s, Fanfare %d-mal, davon %d hinter dem Ergebnis" % [m.name, "zu Ende" if fin[0] else "wird nicht fertig", n, after])
	print("fanfare: %s" % ["alles gut" if not bad else "%d Fehler" % bad])

## Welches Spiel lädt mitten im Spiel noch Grafikprogramme nach? Auf dem Handy steht das Bild dann kurz. Braucht Vulkan:
## --rendering-driver vulkan (geht auch ohne Grafikkarte, mit lavapipe). geladen:x:<Spiel,…|alle>, mit --fixed-fps 10. Ein Zufallsfinger spielt mit
func geladen() -> void:
	var list: Array = Spiele.all().map(func(m: Dictionary) -> String: return m.id) if a[2] == "alle" else Array(a[2].split(","))
	_draw(true)
	for id: String in list:
		_stage(id, FORMS.get(id, "4"), 4711)
		var n := 0
		var log_ := []
		var t := 0.0
		while t < 20 and main.game:
			await get_tree().process_frame
			Net.fake += get_process_delta_time()
			t = Net.now() - Net.start_at
			if t > 0.3:
				var at := Vector2(randf(), randf()) * main.get_viewport().get_visible_rect().size * Vector2(1, 0.88) + Vector2(0, 160)
				match randi() % 4:
					0, 1: finger(at, true)
					2: pull(at)
					3: finger(at, false)
			# Beim Aufbau und Vorwärmen darf alles laden, danach nichts mehr
			if t > 0.0 and Meter._programs() > n:
				if n:
					log_.append("%.1f s: +%d" % [t, Meter._programs() - n])
				n = Meter._programs()
		print("geladen %s: %s" % [id, "nichts" if log_.is_empty() else ", ".join(log_)])

## Alle Formen aus dem Baukasten nebeneinander: Sieht man außen statt innen, stimmen die Farben?
func formen() -> void:
	main._page(null)
	main._clear()
	main.world("wiese")
	main.cam.current = true
	main.ui.visible = false
	var hold := Node3D.new()
	add_child(hold)
	var l := [Bau.box(0.8, 0.8, 0.8), Bau.rbox(0.8, 0.8, 0.8), Bau.cyl(0.3, 0.5, 0.8), Bau.cone(0.5, 0.8), Bau.ball(0.45), Bau.ico(0.45, 0), Bau.dome(0.5), Bau.gem(0.5), Bau.torus(0.35, 0.12), Bau.plate(0.45, 0.2), Bau.card(0.8, 0.6), Bau.star(0.5), Bau.shape([[-0.4, -0.4], [0.4, -0.4], [0, 0.4]], 0.3), Bau.tube([Vector3(-0.4, -0.3, 0), Vector3(0, 0.4, 0.2), Vector3(0.4, -0.3, 0)], 0.1), Bau.torus(0.35, 0.12, 8, 14, PI)]
	for i in l.size():
		for k in 2:
			Bau.one(l[i], ["ffd166", "ef476f"][k], {ry = [0.5, 0.5][k], sx = [1, -1][k]}).node(hold, (i % 5) * 1.3 - 2.6, -k * 1.3, (i / 5) * 2.0 - 2)
	var k := Bau.new().put(Bau.duck(), -1, 0, 0).put(Bau.tree(), 0.4).put(Bau.pine(true), 1.8).put(Bau.cloud(), 3.4, 1.0, 0, 0.5)
	k.node(hold, -1, 0, 3.4)
	var w := Kulisse.model("um_mole")
	w.position = Vector3(0, -30, 0)
	hold.add_child(w)
	main.aim(Vector3.ZERO, 50, 0, [Vector3(-3.4, 0.5, -2), Vector3(3.4, 0.5, -2), Vector3(-3.4, 0, 4), Vector3(3.4, 0, 4)], 0.02, 0.02, true)
	await wait(0.3)
	await shot("formen")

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
			# Nur der eigene Wurf, die Bots werfen dazwischen
			var own: Array = g.flies.filter(func(q: Dictionary) -> bool: return q.id == g.me)
			var fl: Dictionary = own[-1] if own.size() else {}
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
		finger(from, true)
		for i in 10:
			await get_tree().process_frame
			pull(from + d * (i + 1) / 10.0)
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

# ---------- Über das Netz: mehrere Programme spielen zusammen ----------

var role := ""

func out(t: String) -> void:
	print("[%s %s] %s" % [a[2] if a.size() > 2 else "", role, t])

## Wartet, bis etwas eintritt. Sonst ist es ein Fehler
func until(what: String, f: Callable, sec := 20.0) -> bool:
	var end := Time.get_ticks_msec() + sec * 1000
	while Time.get_ticks_msec() < end:
		if f.call():
			return true
		await get_tree().process_frame
	out("FEHLER: %s kommt nicht (Seite %s, Phase %s)" % [what, main.where, Party.s.phase.k if Party.s.size() else "-"])
	return false

func humans() -> int:
	return Party.s.players.values().filter(func(p: Dictionary) -> bool: return not p.bot).size() if Party.s.size() else 0

## Startseite bis Warteraum mit den echten Knöpfen. role: host, tv oder ein Handy, das dazukommt
func meet(seats: int) -> bool:
	Engine.max_fps = 60
	role = a[1]
	if role in ["host", "tv"]:
		press("Partie eröffnen" if role == "host" else "Hier läuft das Brett" if main.page.wide else "Als Brett")
		if not await until("Warteraum", func() -> bool: return main.where == "lobby", 15):
			return false
		return await until("%d Mitspieler" % seats, func() -> bool: return humans() == seats, 25)
	Party.set_me("Handy " + role, {join = "frog", eins = "bear"}.get(role, "bunny"))
	if Net._code != "":
		await wait(2.5)
		press("Mitspielen")
		await wait(0.1)
		for l in Net._code.split(""):
			press(l)
	elif not await until("Partie in der Nähe", func() -> bool: return press("Partie in deiner Nähe", true)):
		return false
	return await until("Warteraum", func() -> bool: return main.where == "lobby")

## lan:<host oder join>:<Spiel>:<Netzqualität>: ein Minispiel, dabei „Bereit“, Üben, Ergebnis, Sammelbuch und Weggehen
func lan() -> void:
	var which := a[2]
	if not await meet(2):
		return
	out("beigetreten, %d Menschen, %s" % [humans(), "Partie " + Net.code if Net.code != "" else "im WLAN"])
	if role == "host":
		Party.act({t = "settings", patch = {mgOnly = true, mgPick = which, total = 2 if which == "hockey" else 4, rounds = 5}})
		await wait(0.3)
		press("Spiel starten")
	Net.set_bad(a[3].to_int())
	if not await until("Regelseite", func() -> bool: return main.page is Ansage and main.page._btns):
		return
	await wait(0.8)
	var mate := func() -> Dictionary: return Party.s.players.values().filter(func(p: Dictionary) -> bool: return not p.bot and p.id != Party.me)[0]
	if role == "host":
		press("Bereit!")
		await wait(2.0)
	else:
		press("Üben")
		await wait(0.4)
		if main.where != "practice":
			out("FEHLER: Übung beginnt nicht")
		await until("„Bereit“ des anderen", func() -> bool: return mate.call().id in Party.s.phase.ready)
		press("Übung beenden")
		await wait(1.0)
		if main.where != "intro" or Party.me in Party.s.phase.ready:
			out("FEHLER: nach der Übung nicht zurück bei den Regeln")
	if Party.s.phase.k != "mgIntro":
		out("FEHLER: läuft los, obwohl erst einer bereit ist")
	if role != "host":
		await wait(0.8)
		press("Bereit!")
	if not await until("Spielbeginn", func() -> bool: return main.where == "play"):
		return
	await get_tree().process_frame
	var g: Game = main.game
	out("gemeinsame Uhr minus Weltzeit: %.4f s, Ping %.1f ms" % [Net.now() - Time.get_unix_time_from_system(), Net.rtt * 1000])
	var plan := []
	match which:
		"hockey": g.sim.mallet(Net.me()).bot = true
		"ice": g.sim.body(Net.me()).bot = true
		"disc": plan = DiscSim.bot(g.lanes, 7 if role == "host" else 11)
	var ids: Dictionary = Party.mg.ids
	while main.where == "play":
		await get_tree().process_frame
		if main.where != "play":
			break
		if which == "ice" and g.sim.body(Net.me()):
			main.pad.stick = g.sim.body(Net.me()).push
		while plan.size() and plan[0][0] <= g.now and g.seconds_left(g.now) > 0:
			var q: Array = plan.pop_front()
			g.launch(Net.me(), g.now, q[1], q[2])
			Net.tell("throw", [g.now, q[1], q[2]])
	await wait(0.3)
	var own := {}
	match which:
		"hockey": own = { tore = g.sim.goals }
		"ice": own = g.sim.scores()
		"disc":
			for id: int in g.people:
				own[id] = g.people[id].lane
	out("Ergebnis vom Gastgeber %s, eigenes Bild %s" % [Party.s.phase.scores, own])
	if which != "hockey":
		for pid: String in ids:
			# Wer auf der Scholle bleibt, dessen Zeit läuft hier noch einen Moment weiter
			if absf(floorf(Party.s.phase.scores[pid]) - own[ids[pid]] if which == "disc" else 0.0 if g.sim.body(ids[pid]).fell < 0 else Party.s.phase.scores[pid] - own[ids[pid]]) > 0.3:
				out("FEHLER: %s steht hier anders als beim Gastgeber" % Party.s.players[pid].name)
	out(Meter.rounds[-1])
	await wait(1.6)
	# Jedes Handy muss jetzt auch das Buch des anderen haben, mit derselben Runde darin
	var other: String = Buch.friends.values()[0].text if Buch.friends.size() else ""
	if Buch.friends.size() != 1 or not other.contains("Bilder/s"):
		out("FEHLER: Das Buch des anderen Handys fehlt oder ist alt (%d Bücher, %d Zeichen)" % [Buch.friends.size(), other.length()])
	elif Buch.report().count("##########") != 4:
		out("FEHLER: Im Sammelbericht fehlt ein Handy")
	else:
		out("Sammelbericht: beide Handys drin")
	if role == "host":
		if await until("Weggang des anderen", func() -> bool: return humans() == 1 or Party.s.players.values().any(func(p: Dictionary) -> bool: return not p.bot and not p.connected)):
			out("Weggang: alles gut, ein Bot übernimmt, Phase %s" % Party.s.phase.k)
	else:
		main._back()
		await wait(0.2)
		press("Partie verlassen")
		press("Wirklich verlassen?")
		if await until("Startseite", func() -> bool: return main.where == "menu"):
			out("Weggang: alles gut, zurück auf der Startseite")
		await wait(0.5)

## runde:<tv, host oder Handy>:<Brett>:<Handys>: eine ganze Partie. „eins“ verliert mittendrin die Verbindung
func runde() -> void:
	if a.size() > 4:
		dir_ = a[4]
	if not await meet(a[3].to_int()):
		return
	await wait(0.5)
	await shot("%s-00-warteraum" % a[2])
	if Party.is_host():
		Party.speed = 5
		Party.act({t = "settings", patch = {board = a[2], rounds = 3}})
		await wait(0.3)
		press("Spiel starten")
	var cut := [false]
	Party.changed.connect(func() -> void:
		for p: Dictionary in Party.s.players.values():
			if p.id != Party.me and p.items.any(func(i: String) -> bool: return i in Partie.SECRET):
				out("FEHLER: sieht geheime Sachen von %s" % p.name)
		if Party.s.get("traps", {}).values().any(func(t: Dictionary) -> bool: return t.by != Party.me):
			out("FEHLER: sieht fremde Fallen")
		if role == "eins" and not cut[0] and Party.s.round == 2 and Party.s.phase.k == "turn":
			cut[0] = true
			(func() -> void: multiplayer.multiplayer_peer.close()).call_deferred())
	Party.link.connect(func() -> void: out("Verbindung weg" if Party.lost else "Verbindung wieder da, sitzt am Platz: %s" % Party.s.players.has(Party.me)))
	await play_through(a[2] + " " + role)
	if role == "eins" and (not cut[0] or Party.lost):
		out("FEHLER: Verbindungsabbruch nicht geprüft")
	if Party.s.size() and Party.s.phase.k == "over":
		out("Ende: %s" % ", ".join(Party.s.phase.ranking.map(func(id: String) -> String: return "%s %d/%d" % [Party.s.players[id].name, Party.s.players[id].trophies, Party.s.players[id].confetti])))
	await wait(1.5)

## tv:<tv, host oder Handy>:<Spiel>:<Ordner>:<Zeiten>: Zwei Handys spielen mit zufälligen Berührungen, der Fernseher schaut zu
func tv() -> void:
	dir_ = a[3]
	if not await meet(2):
		return
	if Party.is_host():
		Party.act({t = "settings", patch = {mgOnly = true, mgPick = a[2], total = 2 if a.size() > 5 else 3, rounds = 5, mode = "ffa"}})
		await wait(0.3)
		press("Spiel starten")
	if not await until("Regelseite", func() -> bool: return main.page is Ansage and (main.page._btns or Party.tv)):
		return
	await wait(1.0)
	if not Party.tv:
		press("Bereit!")
	elif not Party.s.phase.k == "mgIntro":
		return
	if not await until("Spielbeginn", func() -> bool: return main.where == "play", 30):
		return
	var g: Game = main.game
	var times := a[4].split(",")
	var k := 0
	var beat := 0.0
	var size_: Vector2 = main.get_viewport().get_visible_rect().size
	# „host“ ist ein Handy mit Bild, das nach zwei Sekunden fertig ist
	var shows: bool = Party.is_host()
	while main.where == "play" and (shows or main.game == g):
		await get_tree().process_frame
		var t := Net.now() - Net.start_at
		if shows and not Party.tv and t > 2 and not g.over.has(Net.me()):
			g.done(40.0)
		if shows and k < times.size() and t >= times[k].to_float():
			await shot("%s-tv-%d" % [a[2], k])
			k += 1
			if k == times.size():
				break
		if not shows and times.size() < 3 and t > times[-1].to_float() + 2:
			break
		if not shows and t > beat:
			beat = t + 0.08
			var at := Vector2(randf_range(0.1, 0.9), randf_range(0.25, 0.9)) * size_
			if randf() < 0.4:
				finger(at, true)
			elif randf() < 0.6:
				pull(at)
			else:
				finger(at, false)
	if shows:
		out("%s: Stände %s" % [a[2], g.points()])
		if times.size() > 2 and await until("Ergebnis", func() -> bool: return main.where == "result", 40):
			await wait(1.0)
			await shot("%s-tv-9" % a[2])

## App mitten im Minispiel hart beendet, dann neu geöffnet: wieder:x:<allein oder host>:<weg oder da>. Erst „weg“, dann „da“ mit demselben handy=
func wieder() -> void:
	role = a[2]
	# Die Taste nimmt erst kurz nach dem Erscheinen etwas an
	var starts := func() -> bool:
		press("Bereit!", true)
		return main.where == "play"
	if a[3] == "weg":
		press("Allein gegen Bots" if a[2] == "allein" else "Partie eröffnen")
		if not await until("Warteraum", func() -> bool: return main.where == "lobby", 15):
			return
		press("Spiel starten")
		await until("Partie", func() -> bool: return main.where != "lobby", 5)
		Party.p.s.merge({order = Party.p.s.players.keys(), round = 2}, true)
		Party.p._start_mg_intro()
		if await until("Minispiel", starts, 30):
			await wait(5.0)
			out("mitten in %s, Runde %d, Code %s" % [Net.game, Party.s.round, Net.code])
		OS.kill(OS.get_process_id())
		return
	var old := Party.last()
	if not press("Letzte Partie fortsetzen"):
		out("FEHLER: lässt sich nicht fortsetzen")
		return
	if await until("fortgesetzte Partie", func() -> bool: return main.where == "intro", 14) and await until("Minispiel", starts, 14):
		out("%s wieder geöffnet: alles gut, Code %s, vorher %s" % [Net.game, Net.code, old.s.code])

## Eine Partie lässt sich aus jedem Moment heraus wieder öffnen: jede Phase, die in ganzen Partien vorkommt, und mitten in jedem Minispiel
func weiter() -> void:
	role = "-"
	for m: Dictionary in Spiele.all():
		m.rt = true
	var saves := {}
	for k in 6:
		var p := Partie.new("", "player", 100 + k)
		p.add_local(Party.my_id, "Ich", "fox")
		p.dispatch(Party.my_id, {t = "settings", patch = {total = [4, 3, 2][k % 3], mode = "teams" if k == 3 else "ffa", rounds = 10, board = ["insel", "vulkan", "torte"][k % 3]}}, true)
		p.dispatch(Party.my_id, {t = "start"}, true)
		p.set_connected(Party.my_id, false)
		var n := 0
		while p.s.phase.k != "over" and n < 60000:
			n += 1
			var ph: Dictionary = p.s.phase
			var name_: String = ph.k
			for q: String in ["stage", "step", "spun", "ride", "ask", "ranking", "duel"]:
				if ph.get(q):
					name_ += " " + (str(ph[q]) if q in ["stage", "step"] else q)
			if ph.has("game") and ph.k == "mgPlay":
				name_ += " " + ph.game
				var got := {}
				for id: String in Spiele.flat(ph.teams):
					got[id] = float(got.size())
				p.rt_done(got)
			if not saves.has(name_) and ph.k != "lobby":
				saves[name_] = p.s.duplicate(true)
			p.advance(100)
		p.close()
	var bad := 0
	for name_: String in saves:
		var st: Dictionary = saves[name_]
		st.hostPid = Party.my_id
		st.players[Party.my_id].connected = true
		var f := FileAccess.open(Buch.dir + Party.SAVE, FileAccess.WRITE)
		f.store_var({v = Party.V, tv = false, solo = true, at = Time.get_unix_time_from_system(), s = st})
		f.close()
		main.menu()
		if not press("Letzte Partie fortsetzen"):
			out("FEHLER: %s lässt sich nicht fortsetzen" % name_)
			bad += 1
			continue
		bad += int(not await until("Wieder öffnen aus „%s“" % name_, func() -> bool: return main.where not in ["wait", "menu"], 1.0))
		if name_.begins_with("mgResult"):
			await wait(0.5)
			await shot("weiter-" + name_.replace(" ", "-"))
			# Die Knöpfe kommen erst, wenn alles ausgezählt ist: erst zum Zwischenstand, dann weiter
			bad += int(not await until("Weiter nach „%s“" % name_, func() -> bool:
				if not press("Zum ", true) and not press("Zurück", true):
					press("Nächstes", true)
				return main.where != "result", 20.0))
		main.quit()
		await get_tree().process_frame
	out("Wieder öffnen: %d Momente probiert, %s: %s" % [saves.size(), "alles gut" if not bad else "%d Fehler" % bad, ", ".join(saves.keys())])

## Kein Internet, falscher Code, und eine angefangene Partie fortsetzen
func absage() -> void:
	role = "-"
	Party.closed.connect(func(why: String) -> void: print("[absage] Meldung: ", why))
	var right := Net._broker
	Net._broker = "ws://127.0.0.1:9/peerjs"
	var t := Time.get_ticks_msec()
	press("Partie eröffnen")
	if await until("Partie ohne Internet", func() -> bool: return main.where == "lobby", 14) and Net.hosting and Net.code == "":
		print("[absage] ohne Vermittler: alles gut, Partie nur im WLAN offen, nach %.1f s" % ((Time.get_ticks_msec() - t) / 1000.0))
	main.quit()
	await wait(0.2)
	Net._broker = right
	press("Mitspielen")
	await wait(0.1)
	for l in 4:
		press("Z")
	t = Time.get_ticks_msec()
	if await until("Absage", func() -> bool: return main.where == "menu", 16):
		print("[absage] falscher Code: alles gut, zurück auf der Startseite, nach %.1f s" % ((Time.get_ticks_msec() - t) / 1000.0))
	press("Allein gegen Bots")
	await wait(0.2)
	press("Spiel starten")
	await play_through("absage", "turn")
	await wait(2.0)
	var was := [Party.s.round, Party.s.phase.pid, Party.s.order]
	main.quit()
	await wait(0.2)
	if not press("Letzte Partie fortsetzen"):
		print("[absage] FEHLER: lässt sich nicht fortsetzen")
		return
	await until("fortgesetzte Partie", func() -> bool: return main.where == "board", 5)
	print("[absage] fortsetzen: %s" % ("alles gut" if was == [Party.s.round, Party.s.phase.pid, Party.s.order] else "FEHLER, war %s" % [was]))
