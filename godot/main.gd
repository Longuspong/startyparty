extends Node3D
## Rahmen für alles: Kamera, Licht, Anzeige im Minispiel und welche Seite gerade zu sehen ist.
## Die Partie selbst führt party.gd, das Brett zeigt seiten/tisch.gd, die Seiten liegen in seiten/.

const SCRIPTS := { hockey = preload("res://games/hockey.gd"), ice = preload("res://games/ice.gd"), disc = preload("res://games/disc.gd") }
## Hier kommen iPhone, Laptop und Fernseher herein
const ADDRESS := "startyparty-eight.vercel.app/probe"
const MGS := ["mgIntro", "mgPlay", "mgResult"]

var game: Game
var cam: Camera3D
var env: Environment
var sun: DirectionalLight3D
var shake := 0.0
var _cam := Transform3D()
var time := 0.0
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
const LOOK_FILE := "user://bild.txt"
var _low := 0
var _frames := 0
var _frame_t := 0.0
var counted := 9
var _last := 0.0
# Anzeige
var ui: CanvasLayer
var pad: Pad
var page: Control
var hud: Control
var t_time: Label
var chips: HBoxContainer
var t_fps: Label
var msg: PanelContainer
var msg_t := 0.0
var big: Label
## menu, wait, lobby, board, intro, practice, play, result, end, stress, report
var where := "menu"
var top_ := 0.0
var low_ := 0.0
var demo := ""
## Brett mit allem, was dazugehört. Bleibt während der Minispiele stehen und wird nur versteckt
var tisch: Tisch
var _over: Control
var _note: PanelContainer
var _wide := false
## Szene, die gerade aufgebaut ist: Minispiel und wer mitmacht
var _scene_key := ""
var _exit: Button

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
			game.stated(id, t, d))
	Net.event.connect(func(id: int, what: String, d: Array) -> void:
		if game:
			game.heard(id, what, d))
	get_viewport().size_changed.connect(_resized)
	menu()
	# Im Browser geht es mit ?code=ABCD gleich hinein
	if OS.has_feature("web"):
		var c := Raum.clean(str(JavaScriptBridge.eval("new URLSearchParams(location.search).get('code') || ''")))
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

func _world() -> void:
	env = Environment.new()
	var sky := Sky.new()
	sky.sky_material = ProceduralSkyMaterial.new()
	sky.radiance_size = Sky.RADIANCE_SIZE_128
	# Neue Stimmung sofort, nicht über Sekunden eingeblendet
	sky.process_mode = Sky.PROCESS_MODE_QUALITY
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_white = 1.6
	env.glow_enabled = true
	env.glow_intensity = 0.5
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.1
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.14
	env.adjustment_contrast = 1.04
	env.fog_enabled = true
	env.fog_density = 0.0009
	env.fog_sky_affect = 0.0
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, 34, 0)
	sun.light_angular_distance = 1.2
	sun.shadow_enabled = true
	sun.shadow_blur = 1.3
	sun.shadow_bias = 0.03
	sun.shadow_normal_bias = 1.2
	sun.shadow_opacity = 0.82
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 40
	add_child(sun)
	cam = Camera3D.new()
	cam.keep_aspect = Camera3D.KEEP_HEIGHT
	cam.fov = 30
	cam.near = 0.5
	cam.far = 120
	add_child(cam)

## Stimmung: Himmel, Sonne, Dunst
func mood(k: String) -> void:
	var m: Array = {
		halle = [Color("7a6cc4"), Color("b9a4ee"), 0.85, 1.15, Color("fff3e0"), Color("3a2a66")],
		eis = [Color("3f9be6"), Color("d6f1fb"), 0.5, 1.08, Color("fff4e0"), Color("cfeefa")],
		wiese = [Color("4aa9ec"), Color("cdeefb"), 0.5, 1.12, Color("fff1d6"), Color("cfeefa")],
	}[k]
	var s: ProceduralSkyMaterial = env.sky.sky_material
	s.sky_top_color = m[0]
	s.sky_horizon_color = m[1]
	s.ground_horizon_color = m[1]
	s.ground_bottom_color = m[0]
	# Im Browser zeichnet Godot mit einem einfacheren Verfahren, dort wird es sonst zu grell
	var simple := RenderingServer.get_current_rendering_method() == "gl_compatibility"
	env.ambient_light_energy = m[2] * (0.75 if simple else 1.0)
	env.adjustment_saturation = 0.95 if simple else 1.14
	env.adjustment_contrast = 1.0 if simple else 1.04
	sun.light_energy = m[3] * (0.72 if simple else 1.0)
	sun.light_color = m[4]
	# Das Brett stellt Sonne und Abendglühen selbst ein, hier gilt wieder der Tag
	sun.rotation_degrees = Vector3(-52, 34, 0)
	sun.directional_shadow_max_distance = 40
	RenderingServer.global_shader_parameter_set("glut", 0.0)
	env.fog_light_color = m[5]
	Sfx.nature = k != "halle"

# ---------- Kamera ----------

## Kamera so weit weg, dass alle Punkte im Bild sind. top und bottom: so viel vom Bild bleibt dort frei
func aim(center: Vector3, pitch: float, yaw: float, points: Array, top: float, bottom: float, snap: bool) -> void:
	var view := get_viewport().get_visible_rect().size
	var a := deg_to_rad(pitch)
	var back := Vector3(sin(yaw) * cos(a), sin(a), cos(yaw) * cos(a))
	var b := Basis.looking_at(-back, Vector3.UP)
	var ty := tan(deg_to_rad(cam.fov) / 2)
	var tx := ty * view.x / view.y * 0.97
	# Oben ist Platz für die Anzeige, unten für die Daumen: Die Mitte rückt entsprechend
	var up := ty * (1 - 2 * (top + top_ / view.y))
	var low := ty * (1 - 2 * bottom)
	var mid := (up - low) / 2
	var half := (up + low) / 2
	# Die Mitte liegt genau auf der Höhe mid. e schiebt sie noch dorthin, wo die Punkte am besten hineinpassen
	var need := func(e: float) -> float:
		var n := 1.0
		for p: Vector3 in points:
			var q := p - center
			var z := q.dot(back)
			n = maxf(n, maxf(absf(q.dot(b.x)) / tx, absf(q.dot(b.y) - e + mid * z) / half) + z)
		return n
	var lo := -12.0
	var hi := 12.0
	for k in 24:
		var m := (hi - lo) / 3
		if need.call(lo + m) <= need.call(hi - m):
			hi -= m
		else:
			lo += m
	# Ist die Breite entscheidend, ist oben und unten Luft: dann genau in die Mitte
	var e := (lo + hi) / 2
	var d: float = need.call(e)
	var low_y := INF
	var top_y := -INF
	for p: Vector3 in points:
		var q := p - center
		var v := (q.dot(b.y) - e + mid * d) / (d - q.dot(back)) - mid
		low_y = minf(low_y, v)
		top_y = maxf(top_y, v)
	e += (low_y + top_y) / 2 * d
	d = maxf(d, need.call(e))
	var want := Transform3D(b, center + back * d + b.y * (e - mid * d))
	_cam = want if snap else _cam.interpolate_with(want, 0.08)

func _look() -> void:
	shake = maxf(0.0, shake - get_process_delta_time() * 0.9)
	var t := _cam
	t.origin += t.basis * Vector3(randf_range(-1, 1), randf_range(-1, 1), 0) * shake * 0.3
	cam.transform = t

## Punkt auf dem Bildschirm → Punkt in dieser Höhe
func under(at: Vector2, y: float) -> Vector3:
	var o := cam.project_ray_origin(at)
	var d := cam.project_ray_normal(at)
	if d.y > -0.05:
		return Vector3(o.x, y, o.z - 40)
	return o + d * ((y - o.y) / d.y)

# ---------- Eingabe ----------

func _unhandled_input(e: InputEvent) -> void:
	if where == "board" and tisch and not page and not _over:
		tisch.handle(e)
		return
	if not game or where not in ["play", "practice", "stress"]:
		return
	var t := Time.get_ticks_usec() / 1e6
	if e is InputEventScreenTouch:
		game.touch(e.index, e.position, e.pressed, t)
	elif e is InputEventScreenDrag:
		game.drag(e.index, e.position, t)

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_GO_BACK_REQUEST:
		_back()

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
	t_fps.visible = where in ["play", "practice", "stress"]
	if msg_t > 0:
		msg_t -= dt
		msg.modulate.a = clampf(msg_t * 5.0, 0.0, 1.0)
		msg.visible = msg_t > 0
	if game:
		var t := -9.0
		if where in ["play", "practice"]:
			t = Net.now() - Net.start_at
			_count(t)
			_last = t
		elif where == "result":
			# Hinter dem Ergebnis bleibt das Ende stehen
			t = _last
		game.frame(dt, t)
		if game:
			game.look(false)
			_bar(t)
	_look()

func _count(t: float) -> void:
	var n := ceili(-t)
	if n == counted or n > 3:
		return
	counted = n
	if n > 0:
		_big(str(n), Color.WHITE)
		Sfx.play("count", 0.8)
	elif n == 0:
		_big("Los!", Kit.SUN)
		Sfx.play("go", 0.8)
		Sfx.buzz(40, 0.6)
		Meter.begin(title(Net.game) + (" (Übung)" if where == "practice" else ""))
		game.begin()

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
	pad.visible = false
	pad.button = ""
	pad.on = false
	big.visible = false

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
	game = SCRIPTS[which].new()
	game.main = self
	game.ids = Net.ids()
	game.me = Net.me()
	game.host = Net.hosting or Net.alone
	add_child(game)
	game.build()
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
		if not page is Ehrung or page.kind != ph.k:
			if not game or where != "end":
				_hide_table()
				_backdrop()
			if ph.k == "over":
				Buch.add("Partie zu Ende gespielt: %s, %d Runden" % [s.settings.board, s.settings.rounds])
				Buch.hand_over()
			go(Ehrung.new(self), "end")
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
	if mg.is_empty() or mg.game != ph.game or not SCRIPTS.has(ph.game):
		return
	var key := "%s %s" % [mg.key, mg.ids]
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
				Net.stage(Party.cast(), mg.game, mg.seed, 0.0)
				_open(mg.game)
				_scene_key = key
			if not page is Ansage or page.key != Ansage.key_of(ph):
				go(Ansage.new(self), "intro")
		"mgPlay":
			if mg.at <= 0 or (where == "play" and _scene_key == key):
				return
			Net.alone = false
			_hide_table()
			Net.stage(Party.cast(), mg.game, mg.seed, mg.at)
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
	_exit.text = "Übung beenden" if as_ == "practice" else "≡"
	_exit.custom_minimum_size.x = 230 if as_ == "practice" else 84
	_exit.add_theme_font_size_override("font_size", 28 if as_ == "practice" else 46)
	_chips()
	pad.visible = Net.game == "ice" and Net.players.has(Net.me())
	game.look(true)

# ---------- Üben ----------

## Nur auf diesem Handy, gegen Bots. Die anderen sehen „übt“
func practice() -> void:
	if Party.s.phase.k != "mgIntro" or not Party.mg.ids.has(Party.me):
		return
	Party.act({t = "practice", on = true})
	var who := {}
	var cast := Party.cast()
	for id: int in cast:
		who[1 if id == Party.mg.ids[Party.me] else -1 - cast[id].slot] = cast[id]
	Net.alone = true
	Net.stage(who, Party.mg.game, randi() & 0x3fffffff, Net.now() + 3.3)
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
	var talk := Ui.row([], 10)
	for q: Array in [["viel", "Redet viel"], ["wenig", "Wenig"], ["stumm", "Stumm"]]:
		var b := Ui.button(q[1], Kit.SUN if Mister.talk == q[0] else Color("fffdf6"), func() -> void:
			Mister.talk = q[0]
			_shut()
			open_menu(), 25)
		b.custom_minimum_size.y = 74
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		talk.add_child(b)
	v.add_child(Ui.label("Mister Konfetti", 28, true))
	v.add_child(talk)
	v.add_child(Ui.button("Bericht teilen", Kit.CREAM, func() -> void:
		var t := Buch.share()
		if t != "":
			say(t, 2.5), 30))
	v.add_child(_twice("Partie verlassen", "Wirklich verlassen?", quit))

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
	_over.add_child(Ui.fill(c))
	var p := Ui.panel(Kit.CREAM, 36, 34)
	p.custom_minimum_size.x = 600
	c.add_child(p)
	var v := Ui.col(18)
	p.add_child(v)
	v.add_child(Ui.centered(Ui.label(text, 50, true)))
	ui.add_child(_over)
	ui.move_child(msg, -1)
	return v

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
		"end": go(Ehrung.new(self))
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
	if demo != "" or time < 4 or where == "stress":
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
	hud = Control.new()
	hud.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.visible = false
	ui.add_child(hud)
	_measure()
	_wide = get_viewport().get_visible_rect().size.x > get_viewport().get_visible_rect().size.y
	var row := HBoxContainer.new()
	row.set_anchors_preset(Control.PRESET_TOP_WIDE)
	row.offset_top = top_ + 18
	row.offset_left = 20
	row.offset_right = -20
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
	_exit = Ui.button("≡", Kit.CREAM, func() -> void:
		if where == "practice":
			_practiced({})
		elif where == "stress":
			quit()
		else:
			open_menu(), 46)
	_exit.custom_minimum_size = Vector2(84, 76)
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
	_note = Ui.chip("", Color("ef476f"), 28)
	(_note.get_node("T") as Label).add_theme_color_override("font_color", Color.WHITE)
	_note.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	_note.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_note.offset_top = top_ + 6
	_note.visible = false
	ui.add_child(_note)

func say(text: String, sec: float) -> void:
	(msg.get_node("T") as Label).text = text
	msg_t = sec
	msg.visible = true
	msg.modulate.a = 1.0
	msg.reset_size()
	msg.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	msg.offset_top = top_ + 124

func _chips() -> void:
	for c in chips.get_children():
		chips.remove_child(c)
		c.queue_free()
	for id: int in Net.ids():
		var p := Ui.chip("0", Kit.COLORS[Net.players[id].char], 32)
		p.set_meta("id", id)
		p.get_node("T").add_theme_color_override("font_color", Color.WHITE if Kit.COLORS[Net.players[id].char].get_luminance() < 0.45 else Kit.INK)
		chips.add_child(p)

func _bar(t: float) -> void:
	if not hud.visible:
		return
	var left := game.seconds_left(t)
	t_time.text = str(ceili(left)) if left >= 0 else "…"
	var p := game.points()
	for c in chips.get_children():
		var id: int = c.get_meta("id")
		var text: String = p.get(id, "")
		var name_: String = "Du" if id == Net.me() else Net.animal(id)[1]
		(c.get_node("T") as Label).text = (name_ + " " + text).strip_edges() if chips.get_child_count() < 4 else (text if text != "" else name_)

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
