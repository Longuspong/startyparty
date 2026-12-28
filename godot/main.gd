extends Buehne3D
## Rahmen für alles: Anzeige im Minispiel und welche Seite gerade zu sehen ist.
## Die Partie selbst führt party.gd, das Brett zeigt seiten/tisch.gd, die Seiten liegen in seiten/.

## Hier kommen iPhone, Laptop und Fernseher herein
const ADDRESS := "startyparty-eight.vercel.app"
const MGS := ["mgIntro", "mgPlay", "mgResult"]

var game: Game
## [Kantenglättung, Leuchten, Auflösung der 3D-Szene]. Die Anzeige bleibt immer scharf
const LOOKS := [[Viewport.MSAA_2X, false, 0.7], [Viewport.MSAA_2X, false, 0.85], [Viewport.MSAA_2X, true, 1.0], [Viewport.MSAA_4X, true, 1.0]]
const FAST := 120
const CALM := 60
var quality := 2
## Bildtakt, den die App anpeilt. Schafft eine Szene 120 nicht sicher, läuft sie ruhig mit 60 statt unruhig dazwischen
var rate := 0
var mobile := OS.has_feature("mobile")
var _calm := {}
## Leichtere Grafik für die nächste Szene. Mitten in der Runde wird nur umgestellt, wenn es gar nicht anders geht
var _later := -1
## App gerade nicht vorn? Und wann (in Sekunden) hat das Spiel zuletzt auf ruhige 60 geschaltet?
var _away := false
var _calmed := -99.0
const LOOK_FILE := "user://bild.txt"
var _low := 0
var _frames := 0
var _frame_t := 0.0
var counted := 9
var _last := 0.0
# Anzeige
var ui: CanvasLayer
var page: Control
var hud: Control
var t_time: Label
var chips: HBoxContainer
var _chip_px := 32
var _names := true
var t_fps: Label
var msg: PanelContainer
var msg_t := 0.0
var big: Label
## menu, wait, lobby, board, intro, practice, play, result, end, stress, report
var where := "menu"
var demo := ""
## Brett mit allem, was dazugehört. Bleibt während der Minispiele stehen und wird nur versteckt
var tisch: Tisch
var _over: Control
var _note: PanelContainer
var _wide := false
## Szene, die gerade aufgebaut ist: Minispiel und wer mitmacht
var _scene_key := ""
var _exit: Button
var _row: HBoxContainer
var _info: PanelContainer
## Zuschauen in mehreren Fenstern: der Fernseher, Gäste, und wer schon fertig ist
var zu: Zuschauen
var aktuell := Aktuell.new()

func _ready() -> void:
	Input.use_accumulated_input = false
	# Nur die Bälle im Stresstest laufen mit der Physik von Godot, alles andere bewegt sich je Bild
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	look_at_quality(_kept())
	Ui.fonts()
	_world()
	_hud()
	Party.changed.connect(_sync)
	Party.link.connect(_banner)
	Party.closed.connect(func(why: String) -> void:
		Buch.add("Partie zu Ende" + (": " + why if why != "" else ""))
		_ended()
		if why != "":
			say(why, 4.0))
	Net.done.connect(func(sc: Dictionary) -> void:
		if Net.alone:
			_practiced(sc))
	Meter.spot = _spot
	Net.state.connect(func(id: int, t: float, d: Array) -> void:
		if game:
			game.stated(id, t, d)
		if zu:
			for w in zu.wins:
				w.game.stated(id, t, d))
	Net.event.connect(func(id: int, what: String, d: Array) -> void:
		if game:
			game.heard(id, what, d)
		if zu:
			for w in zu.wins:
				w.game.heard(id, what, d))
	get_viewport().size_changed.connect(_resized)
	add_child(aktuell)
	menu()
	# Im Browser geht es mit ?code=ABCD gleich hinein. Einladungen der alten Web-Version hießen ?join=ABCD
	if OS.has_feature("web"):
		var c := Raum.clean(str(JavaScriptBridge.eval("(q => q.get('code') || q.get('join') || '')(new URLSearchParams(location.search))")))
		if c.length() == 4:
			wait("Verbinde mit %s …" % c)
			Party.join(c)
	for a in OS.get_cmdline_user_args():
		if a.begins_with("demo="):
			demo = a.substr(5)
			var code: GDScript = load("res://test/demo.gd")
			if not code or not code.can_instantiate():
				get_tree().quit(1)
				return
			var d: Node = code.new()
			d.main = self
			add_child(d)

# ---------- Eingabe ----------

func _unhandled_input(e: InputEvent) -> void:
	if where == "board" and tisch and not page and not _over:
		tisch.handle(e)
		return
	if not game or where not in ["play", "practice", "stress"]:
		return
	var t := Time.get_ticks_usec() / 1e6
	if e is InputEventScreenTouch:
		if tasten.visible and tasten.touch(e.index, e.position, e.pressed):
			return
		if pad.auto and pad.visible:
			pad.touch(e.index, e.position, e.pressed)
		game.touch(e.index, e.position, e.pressed, t)
	elif e is InputEventScreenDrag:
		if pad.auto and pad.visible:
			pad.drag(e.index, e.position)
		game.drag(e.index, e.position, t)

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_GO_BACK_REQUEST:
		_back()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		_left_app()
	elif what == NOTIFICATION_APPLICATION_FOCUS_IN or what == NOTIFICATION_APPLICATION_RESUMED:
		_away = false
		_measure_later()

func _unhandled_key_input(e: InputEvent) -> void:
	if e.is_action_pressed("ui_cancel"):
		_back()

## Zurück-Taste: erst schließen, was offen ist, dann das Menü. Beendet wird nur von der Startseite aus
func _back() -> void:
	if _over:
		_shut()
	elif page is Seite and page.back():
		pass
	elif where == "practice":
		_practiced({})
	elif where in ["wait", "stress", "report"]:
		quit()
	elif Party.role != "":
		open_menu()
	elif where == "menu" and OS.has_feature("mobile"):
		get_tree().quit()

# ---------- Ablauf ----------

func _process(dt: float) -> void:
	time += dt
	_quality(dt)
	_tune()
	t_fps.visible = where == "stress"
	if msg_t > 0:
		msg_t -= dt
		msg.modulate.a = clampf(msg_t * 5.0, 0.0, 1.0)
		msg.visible = msg_t > 0
		# Die Höhe umbrochener Sätze steht erst fest, wenn das Schild seine Breite hat
		if msg.size.y > msg.get_combined_minimum_size().y + 1:
			msg.reset_size()
	if game:
		var t := -9.0
		if where in ["play", "practice"]:
			t = Net.now() - Net.start_at
			_count(t)
			_last = t
			if where == "play":
				_early(t)
		elif where == "result":
			# Hinter dem Ergebnis bleibt das Ende stehen
			t = _last
		game.frame(dt, t)
		if game:
			game.look(false)
			game.gathered()
			_bar(t)
			if zu:
				zu.frame(dt, t)
	_look()

func _count(t: float) -> void:
	var n := ceili(-t)
	if n == counted or n > 3:
		return
	# Vor dem Start steht kurz da, wer man ist. Beim „Los!“ ist das Bild frei, die Regeln kennen dann alle
	if n > 0 and (counted > 3 or counted < n) and game.role() != "":
		say(game.role(), -t)
	counted = n
	if n > 0:
		_big(str(n), Color.WHITE)
		Sfx.play("count", 0.8)
	elif n == 0:
		msg_t = minf(msg_t, 0.2)
		_big("Los!", Kit.SUN)
		Sfx.play("go", 0.8)
		Sfx.buzz(40, 0.6)
		Meter.begin(title(Net.game) + (" (Übung)" if where == "practice" else ""))

func _big(text: String, c: Color) -> void:
	big.text = text
	big.modulate = c
	big.visible = true
	big.pivot_offset = big.size / 2
	big.scale = Vector2.ONE * 1.7
	var tw := create_tween()
	tw.tween_property(big, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_interval(0.3)
	tw.tween_property(big, "modulate:a", 0.0, 0.2)

func title(which: String) -> String:
	return Spiele.by_id(which).get("name", which)

func _clear() -> void:
	_scene_key = ""
	if game:
		game.queue_free()
		game = null
	pad.reset()
	tasten.clear()
	big.visible = false
	info("")
	if zu:
		zu.queue_free()
		zu = null

## Wo man gerade ist, fürs Sammelbuch
func _spot() -> String:
	match where:
		"play", "practice": return "%s%s, Sekunde %d" % [title(Net.game), " (Übung)" if where == "practice" else "", Net.now() - Net.start_at]
		"intro", "result": return "%s, %s" % [title(Net.game), "Regeln" if where == "intro" else "Ergebnis"]
		"stress": return "Stresstest, %s" % (game.step() if game else "")
		"board": return "Brett %s, Runde %d, %s" % [Party.s.settings.board, Party.s.round, Party.s.phase.k]
	return { menu = "Startseite", wait = "Verbinden", lobby = "Warteraum", report = "Bericht", end = "Siegerehrung" }.get(where, where)

func _open(which: String) -> void:
	_clear()
	Meter.fresh()
	_settle()
	cam.current = true
	game = Spiele.script_of(which).new()
	game.main = self
	game.ids = Net.ids()
	game.me = Net.me()
	game.plays = game.me in game.ids
	game.host = Net.hosting or Net.alone
	add_child(game)
	game.build()
	# Knüppel und Tasten gibt es erst, wenn es losgeht (_play), nicht schon hinter den Regeln
	pad.visible = false
	tasten.visible = false
	game.look(true)
	counted = 9
	_warm()
	_scene(which)

## Mitten ins Bild, etwas vor die Kamera
func _warm() -> void:
	game.warm(_cam.origin - _cam.basis.z * 6.0)

## Neuer Spielstand: die passende Seite zeigen
func _sync() -> void:
	var s := Party.s
	var ph: Dictionary = s.phase
	_banner()
	_paused()
	if ph.k in MGS:
		_minigame(ph)
	elif ph.k == "lobby":
		if where != "lobby":
			_drop_table()
			_backdrop()
			where = "lobby"
			Buch.add("Warteraum: %s" % ("eigene Partie eröffnet" if Party.is_host() else "bei einer Partie dabei"))
			go(Warteraum.new(self), "lobby")
			Buch.hand_over()
	elif ph.k in ["final", "over"]:
		if not page is Finale if ph.k == "final" else not page is Ehrung:
			if not game or where != "end":
				_hide_table()
				_backdrop()
			if ph.k == "over":
				Buch.add("Partie zu Ende gespielt: %s, %d Runden" % [s.settings.board, s.settings.rounds])
				Buch.hand_over()
			go(Finale.new(self) if ph.k == "final" else Ehrung.new(self), "end")
	else:
		_table(ph)
	if page is Seite:
		page.update()

## Das Brett: Beim ersten Mal wird es hinter der Eröffnung aufgebaut
func _table(ph: Dictionary) -> void:
	var s := Party.s
	if tisch and tisch.brett.welt.id != s.settings.board:
		_drop_table()
	if not tisch:
		_clear()
		Meter.fresh()
		_settle()
		tisch = Tisch.new(self, s.settings.board)
		ui.add_child(tisch)
		ui.move_child(tisch, 0)
		Mister.reset()
		Buch.add("Brett %s, %d Runden, %d Menschen, %s" % [s.settings.board, s.settings.rounds, s.players.values().filter(func(p: Dictionary) -> bool: return not p.bot).size(), "über das Netz" if Net.online else "allein"])
	if where != "board":
		Meter.end("abgebrochen")
		_clear()
		where = "board"
		hud.visible = false
		pad.visible = false
		_scene("brett " + s.settings.board)
		tisch.brett.visible = true
		tisch.brett.cam.current = true
		tisch.brett.welt.relight()
		Sfx.nature = true
		if not page is Eroeffnung:
			_page(null)
	if ph.k == "show":
		if not page is Eroeffnung:
			_page(Eroeffnung.new(self))
	elif page:
		_page(null)
	tisch.visible = ph.k != "show"
	tisch.update(s)

func _hide_table() -> void:
	if tisch:
		tisch.visible = false
		tisch.brett.visible = false

func _drop_table() -> void:
	if tisch:
		tisch.queue_free()
		tisch = null

func _minigame(ph: Dictionary) -> void:
	var mg := Party.mg
	# Das Ergebnis steht im Spielstand. Wird die Partie genau dort wieder geöffnet, weiß niemand mehr etwas vom Minispiel davor
	if ph.k != "mgResult" and (mg.is_empty() or mg.game != ph.game):
		return
	var key := "%s %s" % [mg.get("key", ""), mg.get("ids", {})]
	match ph.k:
		"mgIntro":
			if where == "practice":
				# Die anderen sehen weiter die Regeln, hier läuft die Übung. Nur die Hinweise zum Drängeln kommen durch
				if ph.get("hurry", "") == "on" and msg_t <= 0:
					say("Der Gastgeber drängelt!", 1.5)
				return
			_hide_table()
			hud.visible = false
			if _scene_key != key:
				Net.stage(Party.cast(), mg.game, mg.seed, 0.0, Party.sides())
				_open(mg.game)
				_scene_key = key
			if not page is Ansage or page.key != Ansage.key_of(ph):
				go(Ansage.new(self), "intro")
		"mgPlay":
			if mg.at <= 0 or (where == "play" and _scene_key == key):
				return
			Net.alone = false
			_hide_table()
			Net.stage(Party.cast(), mg.game, mg.seed, mg.at, Party.sides())
			if _scene_key != key:
				_open(mg.game)
				_scene_key = key
			_play("play")
			Buch.add("Los geht %s, %s, %s" % [title(mg.game), "%d Spieler, Partie %s" % [mg.ids.size(), "per Code" if Net.code != "" else "im WLAN"] if Net.online else "allein gegen Bots", Meter.phone()])
		"mgResult":
			if where != "result":
				Net.phase = "lobby"
				if where == "play":
					var line := Meter.end((game.extra() if game else "") + (", " if game and game.extra() != "" else "") + "Qualität %d, Takt %d" % [quality, rate])
					print(line)
				Buch.add("Ergebnis %s: %s | %s" % [title(ph.game), ", ".join(Spiele.flat(ph.teams).map(func(id: String) -> String: return "%s%s %s" % [Party.s.players[id].name, " (ich)" if id == Party.me else "", str(snappedf(ph.scores.get(id, 0.0), 0.1))])), Meter.phone()])
				Buch.hand_over()
				pad.visible = false
				tasten.visible = false
				if not game:
					_hide_table()
					_backdrop()
			if not page is Ergebnis or page.step != ph.get("step", ""):
				go(Ergebnis.new(self), "result")

func _play(as_: String) -> void:
	where = as_
	_page(null)
	hud.visible = true
	_banner()
	_exit.text = "Übung beenden" if as_ == "practice" else ""
	_exit.icon = null if as_ == "practice" else load("res://art/bild/z_menu.svg")
	_exit.custom_minimum_size.x = 230 if as_ == "practice" else 84
	_exit.add_theme_font_size_override("font_size", 28 if as_ == "practice" else 46)
	_chips()
	pad.visible = pad.auto or (Net.game == "ice" and game.plays)
	tasten.visible = tasten.list.size() > 0
	tasten.low_ = low_
	if as_ == "play" and not game.plays and game is SoloGame and not Spiele.by_id(Net.game).get("shared", false):
		# Bots stehen nur in der Leiste oben, ihre Runde läuft nirgends auf einem Handy
		var who := Net.ids().filter(func(id: int) -> bool: return id > 0)
		if who.size():
			watch(who)
	game.look(true)

## Diese Spieler in Fenstern zeigen
func watch(who: Array) -> void:
	if zu:
		zu.queue_free()
	zu = Zuschauen.new(Net.game, who, top_ + 104)
	ui.add_child(zu)
	ui.move_child(zu, 0)
	pad.visible = false
	tasten.visible = false
	# Was bisher geschah, wissen die Fenster von der großen Szene
	for w in zu.wins:
		w.game.live = game.live
		w.game.over = game.over
		w.game.seen = game.seen

## Wer früher fertig ist, schaut den anderen zu
func _early(t: float) -> void:
	var g := game as SoloGame
	if zu or not g or not g.plays or not g.over.has(Net.me()) or t < g.over[Net.me()][1] + 1.8 or Spiele.by_id(Net.game).get("shared", false):
		return
	var others := Net.ids().filter(func(id: int) -> bool: return id > 0 and id != Net.me() and not g.finished(id))
	if others.size() and g.seconds_left(t) > 1:
		watch(others)
		say("Fertig! Die anderen spielen noch.", 2.5)

# ---------- Üben ----------

## Nur auf diesem Handy, gegen Bots. Die anderen sehen „übt“
func practice() -> void:
	if Party.s.phase.k != "mgIntro" or not Party.mg.ids.has(Party.me):
		return
	Party.act({t = "practice", on = true})
	var who := {}
	var cast := Party.cast()
	var as_ := {}
	for id: int in cast:
		as_[id] = 1 if id == Party.mg.ids[Party.me] else -1 - cast[id].slot
		who[as_[id]] = cast[id]
	Net.alone = true
	Net.stage(who, Party.mg.game, randi() & 0x3fffffff, Net.now() + 3.3, Party.sides().map(func(t: Array) -> Array: return t.map(func(id: int) -> int: return as_[id])))
	_open(Net.game)
	_play("practice")

## Übung zu Ende: zurück zu den Regeln. „Bereit“ tippt man danach selbst
func _practiced(sc: Dictionary) -> void:
	if where != "practice":
		return
	Meter.end("Übung")
	Net.alone = false
	Net.phase = "lobby"
	where = "intro"
	_clear()
	if sc.size():
		say("Übung vorbei. Bereit?", 2.0)
	Party.act({t = "practice", on = false})
	_sync()

# ---------- Menü, Pause, Verbindung ----------

func go(p: Control, as_ := "") -> void:
	if as_ != "":
		where = as_
	_page(p)

func open_menu() -> void:
	if _over:
		_shut()
		return
	var host := Party.is_host()
	var paused: bool = Party.s.get("paused", false) or Party.s.get("pauseNext", false)
	var v := _card("Menü")
	v.add_child(Ui.button("Weiterspielen", Ui.GREEN, _shut, 38))
	if host and Party.s.phase.k not in ["lobby", "over"]:
		v.add_child(Ui.button("Doch keine Pause" if paused else "Pause für alle", Kit.SUN, func() -> void:
			_shut()
			Party.act({t = "pause", on = not paused}), 34))
	_switches(v, open_menu)
	v.add_child(Ui.row([Ui.button("Notiz", Kit.CREAM, note, 30), Ui.button("Bericht teilen", Kit.CREAM, func() -> void:
		var t := Buch.share()
		if t != "":
			say(t, 2.5), 30)], 12, true))
	v.add_child(_twice("Partie verlassen", "Wirklich verlassen?", quit))

## Ton und Mister Konfetti. again baut die Karte neu, damit die Auswahl stimmt
func _switches(v: Container, again: Callable) -> void:
	for q: Array in [
			["Ton", [[2, "An"], [1, "Ohne Musik"], [0, "Aus"]], Sfx.level, func(x: int) -> void: Sfx.level = x],
			["Mister Konfetti", [["viel", "Redet viel"], ["wenig", "Wenig"], ["stumm", "Stumm"]], Mister.talk, func(x: String) -> void: Mister.set_talk(x)]]:
		var l := Ui.col(8)
		l.add_child(Ui.label(q[0], 28, true))
		var r := Ui.row([], 10)
		for o: Array in q[1]:
			var b := Ui.button(o[1], Kit.SUN if o[0] == q[2] else Color("fffdf6"), func() -> void:
				q[3].call(o[0])
				_shut()
				again.call(), 25)
			b.custom_minimum_size.y = 74
			b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			r.add_child(b)
		l.add_child(r)
		v.add_child(l)

## Von der Startseite aus
func open_settings() -> void:
	var v := _card("Einstellungen")
	_switches(v, open_settings)
	v.add_child(Ui.row([Ui.button("Bericht", Kit.CREAM, func() -> void:
		_shut()
		report(), 30), Ui.button("Stresstest", Kit.CREAM, func() -> void:
		_shut()
		stress(), 30)], 12, true))
	if OS.has_feature("web"):
		v.add_child(Ui.row([Ui.button("Neu laden", Kit.CREAM, func() -> void: JavaScriptBridge.eval("location.reload()"), 30), Ui.button("App für Android", Kit.CREAM, func() -> void: JavaScriptBridge.eval("location.href = '/download'"), 30)], 12, true))
	elif Aktuell.able:
		v.add_child(Ui.button("Aktualisieren", Kit.SUN if aktuell.state == Aktuell.THERE else Kit.CREAM, func() -> void:
			aktuell.ask(true)
			open_update(), 30))
	v.add_child(Ui.centered(Ui.label("Version %s" % ProjectSettings.get_setting("application/config/version"), 24, false, Ui.SOFT)))
	v.add_child(Ui.button("Fertig", Ui.GREEN, _shut, 38))

## Neue Fassung der App: nachsehen, laden, einspielen. Die Karte zeigt immer, was gerade geschieht
func open_update() -> void:
	var v := _card("Aktualisieren")
	var body := Ui.col(18)
	v.add_child(body)
	var bar := Ui.bar(Ui.PINK)
	bar.max_value = 1.0
	bar.step = 0.0
	bar.value = 0.0
	bar.custom_minimum_size.y = 34
	var draw := func() -> void:
		for c in body.get_children():
			body.remove_child(c)
			if c != bar:
				c.queue_free()
		var st := aktuell.state
		var text: String = {
			Aktuell.OFFLINE: "Die Seite ist gerade nicht zu erreichen. Bist du online?",
			Aktuell.CURRENT: "Du hast schon die neueste Version (%d)." % Aktuell.mine(),
			Aktuell.THERE: "Version %d ist da, du hast %d." % [aktuell.info.get("version", 0), Aktuell.mine()],
			Aktuell.LOADING: "Version %d wird geladen …" % aktuell.info.get("version", 0),
			Aktuell.READY: "Fertig geladen! Android fragt jetzt, ob es aktualisieren soll. Beim ersten Mal musst du StartyParty erlauben, Apps zu installieren.",
			Aktuell.BROKEN: "Das Laden hat nicht geklappt."}.get(st, "Ich schaue nach …")
		body.add_child(Ui.centered(Ui.label(text, 32)))
		if st == Aktuell.THERE:
			# Die Liste rollt für sich, die Knöpfe darunter bleiben immer zu sehen
			var news := Ui.col(18)
			for n: Variant in aktuell.info.get("neu", []):
				news.add_child(Ui.label("• " + str(n), 28, false, Ui.SOFT))
			var list := Ui.Rolle.new(news, _card_room)
			list.most = func() -> float: return _card_room() - v.get_combined_minimum_size().y + list.custom_minimum_size.y
			body.add_child(list)
			body.add_child(Ui.button("Jetzt laden (%d MB)" % roundi(aktuell.info.groesse / 1e6), Ui.PINK, aktuell.fetch, 38))
		elif st == Aktuell.LOADING:
			body.add_child(bar)
		elif st == Aktuell.READY:
			body.add_child(Ui.button("Installieren", Ui.PINK, aktuell.install, 38))
		elif st in [Aktuell.OFFLINE, Aktuell.BROKEN]:
			body.add_child(Ui.button("Noch einmal", Ui.PINK, aktuell.fetch if st == Aktuell.BROKEN else aktuell.ask.bind(true), 36))
		if st in [Aktuell.READY, Aktuell.BROKEN]:
			body.add_child(Ui.button("Lieber im Browser laden", Kit.CREAM, aktuell.page, 28))
	draw.call()
	aktuell.changed.connect(draw)
	aktuell.moved.connect(bar.set_value_no_signal)
	v.tree_exiting.connect(func() -> void:
		aktuell.changed.disconnect(draw)
		if bar.get_parent() == null:
			bar.queue_free())
	v.add_child(Ui.button("Schließen", Kit.CREAM, func() -> void:
		aktuell.stop()
		_shut(), 32))

const NOTES := ["Lustig", "Nochmal!", "Unklar", "Steuerung hakt", "Unfair", "Zu lang", "Langweilig", "Fehler"]
## Was ist gerade aufgefallen? Landet mit Runde und Spiel im Bericht
func note() -> void:
	var v := _card("Notiz")
	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 12)
	g.add_theme_constant_override("v_separation", 12)
	var on := []
	for t: String in NOTES:
		var b := Ui.button(t, Color("fffdf6"), func() -> void: pass, 28)
		b.toggle_mode = true
		b.custom_minimum_size.y = 74
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.toggled.connect(func(yes: bool) -> void:
			if yes:
				on.append(t)
			else:
				on.erase(t)
			b.add_theme_stylebox_override("normal", Ui.box(Kit.SUN if yes else Color("fffdf6"), 26, 5, 8)))
		b.add_theme_stylebox_override("pressed", Ui.box(Kit.SUN, 26, 5, 8))
		g.add_child(b)
	v.add_child(g)
	var e := Ui.entry("", "Ein paar Worte dazu", 200)
	v.add_child(e)
	v.add_child(Ui.row([Ui.button("Zurück", Kit.CREAM, _shut, 32), Ui.button("Merken", Ui.GREEN, func() -> void:
		var text := ", ".join(PackedStringArray(on)) + (": " if on.size() and e.text.strip_edges() != "" else "") + e.text.strip_edges()
		_shut()
		if text != "":
			var ph: Dictionary = Party.s.get("phase", {})
			Buch.add("NOTIZ (Runde %s, %s) von %s: %s" % [Party.s.get("round", 0), Spiele.by_id(ph.game).name if ph.has("game") else "Brett", Party.called(), text])
			say("Gemerkt. Steht im Bericht.", 2.0), 32)], 12, true))

## Adresse, mit der man sofort in der Partie ist
func link() -> String:
	var at := str(JavaScriptBridge.eval("location.origin + location.pathname")) if OS.has_feature("web") else "https://%s/" % ADDRESS
	return "%s?code=%s" % [at, Net.code]

## Einladung verschicken: am Handy über das Teilen, sonst in die Zwischenablage
func invite() -> void:
	var text := "Komm in meine StartyParty! Code %s" % Net.code
	if OS.has_feature("web"):
		JavaScriptBridge.eval("(async (u, t) => { try { if (navigator.share) return await navigator.share({ title: 'StartyParty', text: t, url: u }); } catch (e) { if (e.name === 'AbortError') return; } navigator.clipboard?.writeText(u).catch(() => {}); })(%s, %s)" % [JSON.stringify(link()), JSON.stringify(text)])
		if not JavaScriptBridge.eval("!!navigator.share"):
			say("Link kopiert.", 2.0)
	elif not Takt.android or not Buch.send_text(text + "\n" + link()):
		DisplayServer.clipboard_set(link())
		say("Link kopiert.", 2.0)

## Welche Musik läuft: In einer Partie spielt nur das Gerät des Gastgebers, sonst liefe sie im selben Raum mehrfach und versetzt.
## Auf dem Brett läuft sein Song, im Minispiel der seiner Kulisse, von den Regeln bis zum Ergebnis
func _tune() -> void:
	var key := ""
	if where in ["menu", "report"]:
		key = "" if page is CodeSeite else "start"
	elif where == "wait":
		key = "start" if Party.role == "host" else ""
	elif not Party.is_host() or Party.s.is_empty():
		pass
	elif where == "lobby":
		key = "lobby"
	elif where in ["board", "end"] or (page is Ansage and page.secret()):
		key = Party.s.settings.board
	elif where in ["intro", "practice", "play", "result"] and not (game and game.silent and where in ["practice", "play"]):
		key = scenery
	Sfx.song(key)

## Erst der zweite Tipp zählt
func _twice(text: String, sure: String, do: Callable) -> Button:
	var b := Ui.button(text, Color("ff8fab"), func() -> void: pass, 30)
	b.pressed.connect(func() -> void:
		if b.text == text:
			b.text = sure
		else:
			do.call())
	return b

func leave() -> void:
	if Party.role == "solo" or Party.s.is_empty():
		quit()
	else:
		open_menu()

func _card(text: String) -> VBoxContainer:
	_shut()
	_over = Ui.fill(Control.new())
	var dark := ColorRect.new()
	dark.color = Color(Kit.INK, 0.6)
	dark.mouse_filter = Control.MOUSE_FILTER_STOP
	_over.add_child(Ui.fill(dark))
	var c := CenterContainer.new()
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_over.add_child(Ui.fill(c, 0, top_, 0, low_))
	var p := Ui.panel(Kit.CREAM, 36, 34)
	p.custom_minimum_size.x = 600
	c.add_child(p)
	var v := Ui.col(18)
	p.add_child(Ui.Rolle.new(v, _card_room))
	v.add_child(Ui.centered(Ui.label(text, 50, true)))
	ui.add_child(_over)
	ui.move_child(msg, -1)
	return v

## So hoch darf der Inhalt einer Karte sein, damit sie ganz auf dem Bildschirm bleibt
func _card_room() -> float:
	var v := get_viewport().get_visible_rect().size
	return v.y - top_ - low_ - (110 if v.y > v.x else 84)

func _shut() -> void:
	if _over:
		_over.queue_free()
		_over = null
	_pause_card = false

var _pause_card := false
func _paused() -> void:
	var on: bool = Party.s.get("paused", false)
	if on and not _pause_card:
		var v := _card("Pause")
		_pause_card = true
		if Party.is_host():
			v.add_child(Ui.centered(Ui.label("Das Spiel ist für alle angehalten.", 28)))
			v.add_child(Ui.button("Weiter", Ui.GREEN, func() -> void: Party.act({t = "pause", on = false}), 42))
		else:
			v.add_child(Ui.centered(Ui.label("Der Gastgeber hat das Spiel angehalten.", 28)))
		v.add_child(_twice("Partie verlassen", "Wirklich verlassen?", quit))
	elif not on and _pause_card:
		_shut()

## Streifen oben: Verbindung weg, oder die Pause kommt gleich
func _banner() -> void:
	var text := "Verbindung weg, ich versuche es weiter …" if Party.lost else "Pause nach dem Minispiel" if Party.s.get("pauseNext", false) else ""
	_note.visible = text != ""
	(_note.get_node("T") as Label).text = text
	_note.reset_size()
	# Im Minispiel stehen oben die Punkte
	_note.offset_top = top_ + (108 if hud.visible else 6)
	_note.offset_bottom = _note.offset_top + _note.size.y

func quit() -> void:
	Meter.end("abgebrochen")
	if Party.role != "":
		Party.quit()
	else:
		Net.leave()
		_ended()

func _ended() -> void:
	_shut()
	_drop_table()
	_banner()
	menu()

## Handy gedreht oder Fenster gezogen: Seiten neu auslegen
func _resized() -> void:
	_measure()
	var v := get_viewport().get_visible_rect().size
	if (v.x > v.y) == _wide or not page and not tisch:
		return
	_wide = v.x > v.y
	if tisch:
		var on := tisch.visible
		var old := tisch
		tisch = null
		old.set_process(false)
		old.brett.get_parent().remove_child(old.brett)
		old.queue_free()
		old.brett.queue_free()
		if Party.s.size() and where == "board":
			where = ""
			_sync()
			if tisch:
				tisch.visible = on
	match where:
		"menu": menu()
		"lobby": go(Warteraum.new(self))
		"intro": go(Ansage.new(self))
		"result": go(Ergebnis.new(self))
		"end": go(Finale.new(self) if Party.s.get("phase", {}).get("k", "") == "final" else Ehrung.new(self))
		"report": report()

## Platz für Kamera und Rundungen, und quer ein größerer Maßstab: Ein Fernseher steht weiter weg
func _measure() -> void:
	var w := Vector2(DisplayServer.window_get_size())
	var win := get_window()
	var across := w.x > w.y
	var k := 1.0
	if across:
		k = 1560.0 / 900.0
	if not is_equal_approx(win.content_scale_factor, k):
		win.content_scale_factor = k
	var safe := DisplayServer.get_display_safe_area()
	var unit := get_viewport().get_visible_rect().size.y / maxf(1.0, w.y)
	var phone := OS.has_feature("mobile")
	top_ = safe.position.y * unit if phone else 0.0
	low_ = maxf(0, w.y - safe.end.y) * unit if phone else 0.0
	side_ = 0.0
	if OS.has_feature("web"):
		# iPhone als App vom Startbildschirm: Kamera oben, Strich unten, quer an der Seite
		var r := str(JavaScriptBridge.eval("window.rand ? rand() : '0,0,0,0'")).split_floats(",")
		unit *= DisplayServer.screen_get_scale()
		if r.size() == 4:
			top_ = r[0] * unit
			low_ = r[2] * unit * 0.6
			side_ = maxf(r[1], r[3]) * unit
	if _row:
		_row.offset_top = top_ + 18
		_row.offset_left = 20 + side_
		_row.offset_right = -20 - side_

## Wie schön: von 0 (leicht) bis 3 (alles an)
func look_at_quality(q: int) -> void:
	quality = q
	get_viewport().msaa_3d = LOOKS[q][0]
	get_viewport().scaling_3d_scale = LOOKS[q][2]
	if env:
		env.glow_enabled = LOOKS[q][1]

## Was dieses Handy heute schon herausgefunden hat, muss es nicht in jeder Partie neu lernen. Morgen, wenn es
## wieder kühl ist, darf es noch einmal schön anfangen
func _kept() -> int:
	if mobile and FileAccess.file_exists(LOOK_FILE):
		var l := FileAccess.get_file_as_string(LOOK_FILE).split(" ")
		if l.size() == 2 and l[0] == Time.get_date_string_from_system() and l[1].is_valid_int():
			return clampi(l[1].to_int(), 0, LOOKS.size() - 1)
	return quality

func keep_quality() -> void:
	var f := FileAccess.open(LOOK_FILE, FileAccess.WRITE) if mobile else null
	if f:
		f.store_string("%s %d" % [Time.get_date_string_from_system(), quality])

## Vor jeder neuen Szene: Jetzt sieht niemand das Umstellen
func _settle() -> void:
	if _later >= 0:
		look_at_quality(_later)
		keep_quality()
	_later = -1

func set_rate(r: int) -> void:
	_frames = 0
	_frame_t = -1.0
	_low = 0
	if mobile and rate != r:
		rate = r
		Takt.ask(r)
		pace()

## Folgt der Bildschirm der Bitte, gibt er selbst den Takt vor. Sonst bremst die App
func pace() -> void:
	var hz: float = Takt.hz()
	Engine.max_fps = rate if hz == 0 or hz > rate * 1.1 else 0

## Neue Szene: erst einmal schnell versuchen, wenn sie nicht schon einmal zu schwer war
func _scene(key: String) -> void:
	set_rate(CALM if _calm.has(key) else FAST)
	set_meta("scene", key)

## Beim Wegwischen und Zurückkommen stockt jede App kurz. Daran ist das Spiel nicht schuld
func _measure_later() -> void:
	_frames = 0
	_frame_t = -2.0
	_low = 0

func _left_app() -> void:
	_away = true
	_measure_later()
	if time - _calmed < 4 and _calm.has(get_meta("scene", "")):
		_calmed = -99.0
		_calm.erase(get_meta("scene"))
		Buch.add("Lag nur am Verlassen der App, weiter mit 120")
		set_rate(FAST)

## Läuft es unruhig, regelt das Spiel selbst: erst von 120 auf ruhige 60 Bilder, dann die Grafik eine Stufe leichter
func _quality(dt: float) -> void:
	_frame_t += dt
	if _frame_t < 0:
		return
	_frames += 1
	if _frame_t < 1.0:
		return
	var fps := _frames / _frame_t
	_frames = 0
	_frame_t = 0.0
	t_fps.text = "%d Bilder/s%s" % [roundi(fps), "  ·  Ping %d ms" % roundi(Net.rtt * 1000) if Net.online and not Net.hosting else ""]
	if mobile:
		pace()
	if demo != "" or time < 4 or where == "stress" or _away:
		return
	var goal: float = rate if rate else CALM
	# Gibt der Bildschirm nicht mehr her, ist nicht die Grafik schuld
	if Takt.hz() > 0:
		goal = minf(goal, Takt.hz())
	_low = _low + 1 if fps < goal * 0.9 else 0
	if _low < 2:
		return
	_low = 0
	# Bei einem Bildschirm mit 60 Hz gibt es keinen ruhigeren Takt, da hilft nur leichtere Grafik
	if rate == FAST and goal > CALM * 1.1:
		_calm[get_meta("scene", "")] = true
		_calmed = time
		Buch.add("Nur %d Bilder/s, ab jetzt ruhige 60: %s" % [roundi(fps), _spot()])
		set_rate(CALM)
	elif quality > 0 and (Meter.gpu_ms < 0.05 or Meter.gpu_ms > 600.0 / goal):
		# Nur wenn wirklich die Grafik bremst, sonst würde es bloß hässlicher
		var wait_ := where in ["play", "practice"] and fps > goal * 0.7
		if wait_ and _later >= 0:
			return
		_later = quality - 1
		Buch.add("Nur %d Bilder/s, Grafik %s ms, %s Qualität %d: %s" % [roundi(fps), Meter.de(Meter.gpu_ms), "nach der Runde" if wait_ else "ab jetzt", _later, _spot()])
		if not wait_:
			_settle()

# ---------- Anzeige ----------

func _hud() -> void:
	ui = CanvasLayer.new()
	add_child(ui)
	pad = Pad.new()
	pad.visible = false
	ui.add_child(pad)
	tasten = Tasten.new()
	ui.add_child(tasten)
	hud = Control.new()
	hud.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.visible = false
	ui.add_child(hud)
	_wide = get_viewport().get_visible_rect().size.x > get_viewport().get_visible_rect().size.y
	var row := HBoxContainer.new()
	row.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_row = row
	_measure()
	row.add_theme_constant_override("separation", 12)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(row)
	var a := Ui.chip("60", Kit.SUN, 36)
	t_time = a.get_node("T")
	row.add_child(a)
	chips = HBoxContainer.new()
	chips.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	chips.alignment = BoxContainer.ALIGNMENT_CENTER
	chips.add_theme_constant_override("separation", 10)
	chips.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(chips)
	_exit = Ui.button("", Kit.CREAM, func() -> void:
		if where == "practice":
			_practiced({})
		elif where == "stress":
			quit()
		else:
			open_menu(), 46)
	_exit.custom_minimum_size = Vector2(84, 76)
	_exit.expand_icon = true
	_exit.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	row.add_child(_exit)
	t_fps = Ui.label("", 22, false, Color(1, 1, 1, 0.85))
	t_fps.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	t_fps.offset_left = 24
	t_fps.offset_top = -46
	t_fps.offset_right = 520
	t_fps.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.5))
	t_fps.add_theme_constant_override("outline_size", 6)
	ui.add_child(t_fps)
	msg = Ui.chip("", Kit.INK, 38)
	(msg.get_node("T") as Label).add_theme_color_override("font_color", Color.WHITE)
	msg.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	msg.grow_horizontal = Control.GROW_DIRECTION_BOTH
	msg.offset_top = top_ + 124
	msg.visible = false
	ui.add_child(msg)
	big = Ui.label("", 260, true, Color.WHITE)
	big.set_anchors_preset(Control.PRESET_FULL_RECT)
	big.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	big.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	big.add_theme_color_override("font_outline_color", Kit.INK)
	big.add_theme_constant_override("outline_size", 56)
	big.visible = false
	ui.add_child(big)
	_info = Ui.chip("", Kit.CREAM, 32)
	_info.visible = false
	hud.add_child(_info)
	_info.draw.connect(func() -> void:
		var b: Array = _info.get_meta("bar", [-1.0, Kit.SUN])
		if b[0] >= 0:
			var r := Rect2(18, _info.size.y - 21, _info.size.x - 36, 8)
			_info.draw_rect(r, Color(Kit.INK, 0.18))
			_info.draw_rect(Rect2(r.position, Vector2(r.size.x * clampf(b[0], 0, 1), r.size.y)), b[1]))
	_note = Ui.chip("", Color("ef476f"), 28)
	(_note.get_node("T") as Label).add_theme_color_override("font_color", Color.WHITE)
	_note.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	_note.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_note.offset_top = top_ + 6
	_note.visible = false
	ui.add_child(_note)

func info(text: String, part := -1.0, c := Kit.SUN) -> void:
	# Beim Zuschauen in Fenstern steht der Stand in jedem Fenster
	_info.visible = text != "" and not zu
	if not _info.visible:
		return
	var t: Label = _info.get_node("T")
	if t.text != text:
		t.text = text
		_info.reset_size()
	_info.position = Vector2((hud.size.x - _info.size.x) / 2, top_ + 108)
	var old: Array = _info.get_meta("bar", [-1.0, c])
	if old[0] != part or old[1] != c:
		_info.set_meta("bar", [part, c])
		_info.queue_redraw()

func say(text: String, sec: float) -> void:
	var l: Label = msg.get_node("T")
	l.text = text
	# Lange Sätze brechen um, statt an den Rändern zu verschwinden
	var room := size().x - 90
	var long := Ui.head.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 38).x > room
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if long else TextServer.AUTOWRAP_OFF
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.custom_minimum_size.x = room if long else 0.0
	# Die Höhe richtet sich nach der Breite, die das Schild gerade hat. War sie eben noch schmal, bräche der Text
	# nach jedem Wort um, und das dunkle Feld füllte den ganzen Bildschirm
	if long:
		l.size = Vector2(room, 0)
	msg_t = sec
	msg.visible = true
	msg.modulate.a = 1.0
	msg.reset_size()
	msg.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	msg.offset_top = top_ + (184 if _info.visible else 124)

func _chips() -> void:
	_names = Net.ids().size() < 4
	_chip_px = 32
	for c in chips.get_children():
		chips.remove_child(c)
		c.queue_free()
	# 2 gegen 2: ein Schild je Team mit beiden Köpfen, das eigene Team zuerst und in Gelb. Sonst stünde jeder Wert doppelt da
	if Net.teams.size() == 2 and Net.teams.all(func(t: Array) -> bool: return t.size() == 2):
		_names = false
		for t: Array in Net.teams if Net.me() not in Net.teams[1] else [Net.teams[1], Net.teams[0]]:
			var c := Ui.chip("0", Kit.SUN if Net.me() in t else Kit.CREAM, 32)
			var l: Label = c.get_node("T")
			var heads := t.map(func(id: int) -> Control: return Ui.pic("head_" + Net.animal(id)[0], 44))
			c.remove_child(l)
			c.add_child(Ui.row([Ui.row(heads, -4), l], 8))
			c.set_meta("team", t)
			c.set_meta("heads", heads)
			c.set_meta("T", l)
			chips.add_child(c)
		return
	for id: int in Net.ids():
		var p := Ui.chip("0", Kit.COLORS[Net.players[id].char], 32)
		p.set_meta("id", id)
		p.set_meta("T", p.get_node("T"))
		p.get_node("T").add_theme_color_override("font_color", Color.WHITE if Kit.COLORS[Net.players[id].char].get_luminance() < 0.45 else Kit.INK)
		chips.add_child(p)

func _bar(at: float) -> void:
	if not hud.visible:
		return
	var left := game.seconds_left(at)
	# INF: Dieses Spiel hat gerade keine Uhr
	t_time.get_parent_control().visible = left < INF
	t_time.text = "…" if left < 0 or left == INF else str(ceili(left))
	var p := game.points()
	for c in chips.get_children():
		if c.has_meta("team"):
			var t: Array = c.get_meta("team")
			var both: Array = t.map(func(q: int) -> String: return p.get(q, ""))
			var l: Label = c.get_meta("T")
			l.text = both[0] if both[0] == both[1] else "  ".join(both.filter(func(q: String) -> bool: return q != ""))
			l.visible = l.text != ""
			for i in 2:
				c.get_meta("heads")[i].modulate.a = 0.35 if game.gone_out(t[i]) else 1.0
			continue
		var id: int = c.get_meta("id")
		var text: String = p.get(id, "")
		var name_: String = "Du" if id == Net.me() else Net.animal(id)[1]
		(c.get_meta("T") as Label).text = (name_ + " " + text).strip_edges() if _names else (text if text != "" else name_)
	# Wird es zu breit, reichen die Farben. Sonst schieben die Namen den Menüknopf aus dem Bild
	# Reicht das nicht („im Ziel“ viermal), wird die Schrift kleiner
	if (_names or _chip_px > 20) and chips.get_combined_minimum_size().x > size().x - 64 - _exit.custom_minimum_size.x - t_time.get_parent_control().size.x:
		if _names:
			_names = false
		else:
			_chip_px -= 3
			for c in chips.get_children():
				c.get_meta("T").add_theme_font_size_override("font_size", _chip_px)
		_bar(at)

func _page(c: Control) -> void:
	if page:
		page.queue_free()
	page = c
	if c:
		hud.visible = false
		ui.add_child(c)
		if _over:
			ui.move_child(_over, -1)
		ui.move_child(big, -1)
		ui.move_child(msg, -1)
		ui.move_child(_note, -1)

## Hinter den Menüs: die Eisscholle mit allen Figuren, ohne dass etwas gespielt wird
func _backdrop() -> void:
	_clear()
	cam.current = true
	Meter.fresh()
	_settle()
	var g := Backdrop.new()
	g.main = self
	game = g
	add_child(g)
	g.build()
	g.look(true)
	_scene("menu")

func menu() -> void:
	_backdrop()
	go(Start.new(self), "menu")

func wait(text: String) -> void:
	where = "wait"
	var p := Seite.new(self)
	_page(p)
	p.setup()
	p.body.add_child(Ui.space())
	p.sheet(p.body).add_child(Ui.centered(Ui.label(text, 40, true)))
	p.body.add_child(Ui.space())
	p.foot.add_child(Ui.button("Abbrechen", Kit.CREAM, quit, 34))

func stress() -> void:
	_clear()
	Meter.fresh()
	Buch.add("Stresstest beginnt, " + Meter.phone())
	Net.leave()
	where = "stress"
	_page(null)
	var s: Game = preload("res://games/stress.gd").new()
	s.main = self
	s.quick = demo != ""
	game = s
	add_child(s)
	s.build()
	s.look(true)
	_warm()
	set_rate(FAST)
	hud.visible = true
	_exit.text = "×"
	_exit.icon = null
	for c in chips.get_children():
		c.queue_free()
	s.finished.connect(func() -> void:
		Sfx.play("win", 0.7)
		report())

func report() -> void:
	if where == "stress":
		_backdrop()
	where = "report"
	var p := Seite.new(self)
	_page(p)
	p.setup(40)
	p.body.add_child(Ui.big_title("Bericht", 76))
	var who := p.sheet(p.body, 6)
	who.add_child(Ui.label("Dabei: dieses Handy" + "".join(Buch.friends.values().map(func(f: Dictionary) -> String: return ", %s (Stand %s)" % [f.phone.get_slice(" | ", 1).get_slice(",", 0), f.at.right(5)])), 28, true))
	if Buch.friends.is_empty():
		who.add_child(Ui.label("Die anderen Handys kommen von selbst dazu, sobald ihr zusammen spielt.", 25))
	# Hier nur das Neueste, geteilt wird alles
	var l := p.sheet(p.body)
	l.add_child(Ui.label("\n\n".join(Buch.lines.slice(-25)), 24))
	(func() -> void:
		await get_tree().process_frame
		if is_instance_valid(p):
			p.scroll.scroll_vertical = 1000000).call_deferred()
	p.foot.add_child(Ui.button("Alles teilen", Color("12a594"), func() -> void:
		var t := Buch.share()
		if t != "":
			say(t, 2.5), 44))
	p.foot.add_child(Ui.row([Ui.button("Kopieren", Kit.CREAM, func() -> void:
		Buch.copy()
		say("Kopiert! Jetzt in den Chat einfügen.", 2.5), 30), _twice("Löschen", "Wirklich?", func() -> void:
		Buch.clear()
		report()), Ui.button("Zurück", Kit.CREAM, menu, 30)], 12, true))

## Ruhige Kulisse hinter den Menüs
class Backdrop extends Game:
	var water: MeshInstance3D
	func build() -> void:
		main.mood("wiese")
		var ground := PlaneMesh.new()
		ground.size = Vector2(220, 160)
		var lawn := Kit.shader("lawn")
		lawn.set_shader_parameter("wide", 4.5)
		Kit.add(self, ground, lawn)
		var rng := RandomNumberGenerator.new()
		rng.seed = 8
		var leaf := Kit.shader("leaf")
		for key: String in ["tree", "pine", "bush", "f"]:
			var l := []
			for i in (20 if key != "f" else 60):
				var x := rng.randf_range(-9, 9)
				var z := rng.randf_range(-13, -4) if absf(x) < 5.5 else rng.randf_range(-13, 5)
				if key == "f":
					z = rng.randf_range(-4, 4)
				var s := rng.randf_range(0.9, 1.5)
				l.append(Kit.at(Vector3(x, 0, z), Vector3(s, s, s), Vector3(0, rng.randf() * 6, 0)))
			var mesh: Mesh = { tree = Kit.tree(rng), pine = Kit.pine(rng), bush = Kit.bush(rng), f = Kit.flower(Color.WHITE) }[key]
			Kit.multi(self, mesh, leaf, l, key != "f")
		for k in 6:
			var g := Node3D.new()
			add_child(g)
			for act: String in ["idle", "cheer"]:
				var m := Kit.figure("%s_%s" % [Net.ANIMALS[k][0], act])
				m.scale = Vector3.ONE * 1.15
				m.name = act
				m.visible = act == "idle"
				g.add_child(m)
			g.position = Vector3((k - 2.5) * 1.35, 0, -1.6 + absf(k - 2.5) * 0.3)
			g.rotation.y = (2.5 - k) * 0.1
			g.set_meta("joy", 0.0)
			g.set_meta("off", k * 1.3)
			figs[k] = g
	func look(snap: bool) -> void:
		main.aim(Vector3(0, 0.4, 0), 24.0, sin(time * 0.2) * 0.12, [Vector3(-4.15, 0, -1.2), Vector3(4.15, 0, -1.2), Vector3(0, 1.6, -1.2)], 0.24, 0.6, snap or true)
	func frame(dt: float, _t: float) -> void:
		time += dt
		if randf() < dt * 0.5:
			figs[randi() % 6].set_meta("joy", 1.2)
		for k: int in figs:
			figs[k].position.y = breathe(figs[k], dt)
