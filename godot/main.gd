extends Node3D
## Rahmen für alle Spiele: Kamera, Licht, Anzeige, Menüs. Die Partie selbst führt net.gd.

const INFO := {
	hockey = ["Luft-Hockey", "Schieb deinen Schläger mit dem Finger. Wer zuerst 5 Tore schießt, gewinnt.", "Finger liegen lassen und ziehen"],
	ice = ["Eisscholle", "Links rutschst du über das Eis. Tippst du rechts auf „Stoß“, fliegen alle neben dir weg. Mit Anlauf noch weiter! Wer zuletzt oben steht, gewinnt.", "Links ziehen, rechts tippen"],
	disc = ["Kreiselwurf", "Zieh die Scheibe zum Korb und lass los. Im Bogen gezogen fliegt sie im Bogen. Einmal ganz drehen und dann schnell gerade hoch ist der straffe Schuss. Wer zuerst alle fünf Körbe hat, gewinnt.", "Ziehen und loslassen"],
}
const SCRIPTS := { hockey = preload("res://games/hockey.gd"), ice = preload("res://games/ice.gd"), disc = preload("res://games/disc.gd") }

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
var list: VBoxContainer
var where := "menu"
var top_ := 0.0
var demo := ""

func _ready() -> void:
	Input.use_accumulated_input = false
	# Nur die Bälle im Stresstest laufen mit der Physik von Godot, alles andere bewegt sich je Bild
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	look_at_quality(_kept())
	Ui.fonts()
	_world()
	_hud()
	Net.roster_changed.connect(_roster)
	Net.found_changed.connect(_found)
	Net.phase_changed.connect(_phase)
	Net.closed.connect(func(why: String) -> void:
		_menu()
		say(why, 4.0))
	Net.closed.connect(func(why: String) -> void: Buch.add("Partie zu Ende: " + why))
	Meter.spot = _spot
	Net.state.connect(func(id: int, t: float, d: Array) -> void:
		if game:
			game.stated(id, t, d))
	Net.event.connect(func(id: int, what: String, d: Array) -> void:
		if game:
			game.heard(id, what, d))
	_menu()
	# Im Browser geht es mit ?code=ABCD gleich hinein
	if OS.has_feature("web"):
		var c := Raum.clean(str(JavaScriptBridge.eval("new URLSearchParams(location.search).get('code') || ''")))
		if c.length() == 4:
			_wait("Verbinde mit %s …" % c)
			Net.join_room(c)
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
	if not game or not (Net.phase == "play" or where == "stress"):
		return
	var t := Time.get_ticks_usec() / 1e6
	if e is InputEventScreenTouch:
		game.touch(e.index, e.position, e.pressed, t)
	elif e is InputEventScreenDrag:
		game.drag(e.index, e.position, t)

# ---------- Ablauf ----------

func _process(dt: float) -> void:
	time += dt
	_quality(dt)
	if msg_t > 0:
		msg_t -= dt
		msg.modulate.a = clampf(msg_t * 5.0, 0.0, 1.0)
		msg.visible = msg_t > 0
	if game:
		var t := -9.0
		if Net.phase == "play":
			t = Net.now() - Net.start_at
			_count(t)
			_last = t
		elif Net.phase == "result":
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
		Meter.begin(INFO[Net.game][0])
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

func _clear() -> void:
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
		"play": return "%s, Sekunde %d" % [INFO[Net.game][0], Net.now() - Net.start_at]
		"intro", "result": return "%s, %s" % [INFO[Net.game][0], "Regeln" if where == "intro" else "Ergebnis"]
		"stress": return "Stresstest, %s" % (game.step() if game else "")
	return { menu = "Startseite", enter = "Code eingeben", wait = "Verbinden", lobby = "Warteraum", report = "Bericht" }.get(where, where)

func _open(which: String) -> void:
	_clear()
	Meter.fresh()
	_settle()
	game = SCRIPTS[which].new()
	game.main = self
	game.ids = Net.ids()
	game.me = Net.me()
	game.host = Net.hosting
	add_child(game)
	game.build()
	game.look(true)
	counted = 9
	_warm()
	_scene(which)

## Mitten ins Bild, etwas vor die Kamera
func _warm() -> void:
	game.warm(_cam.origin - _cam.basis.z * 6.0)

func _phase() -> void:
	match Net.phase:
		"lobby":
			_clear()
			_backdrop()
			where = "lobby"
			Buch.add("Warteraum: %s" % ("eigene Partie eröffnet" if Net.hosting else "bei einer Partie dabei"))
			_lobby()
			Buch.hand_over()
		"intro":
			where = "intro"
			_open(Net.game)
			_intro()
		"play":
			where = "play"
			Buch.add("Los geht %s, %s, %s" % [INFO[Net.game][0], "%d Handys im WLAN, Netz %s" % [Net.players.size(), Net.BAD[Net.bad][0]] if Net.online else "allein gegen Bots", Meter.phone()])
			_page(null)
			hud.visible = true
			_chips()
			pad.visible = Net.game == "ice"
			game.look(true)
		"result":
			where = "result"
			var line := Meter.end((game.extra() if game else "") + (", " if game and game.extra() != "" else "") + "Qualität %d, Takt %d" % [quality, rate])
			print(line)
			Buch.add("Ergebnis: %s | %s" % [", ".join(Net.ids().map(func(id: int) -> String: return "%s%s %s" % [Net.animal(id)[1], " (ich)" if id == Net.me() else "", str(snappedf(Net.scores.get(id, 0.0), 0.1))])), Meter.phone()])
			Buch.hand_over()
			pad.visible = false
			_results()

func quit() -> void:
	Meter.end("abgebrochen")
	Net.leave()
	_menu()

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
		var wait_ := where == "play" and fps > goal * 0.7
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
	# Platz für Kamera und Rundungen oben
	var scale_ := 720.0 / maxf(1.0, DisplayServer.window_get_size().x)
	top_ = DisplayServer.get_display_safe_area().position.y * scale_ if OS.has_feature("mobile") else 0.0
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
	var x := Ui.button("×", Kit.CREAM, quit, 46)
	x.custom_minimum_size = Vector2(84, 76)
	row.add_child(x)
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
		ui.move_child(msg, -1)

func _sheet(top := 130) -> VBoxContainer:
	var root := MarginContainer.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_theme_constant_override("margin_left", 40)
	root.add_theme_constant_override("margin_right", 40)
	root.add_theme_constant_override("margin_top", int(top_) + top)
	root.add_theme_constant_override("margin_bottom", 70)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 22)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	# Auf breiten Schirmen eine schmale Spalte in der Mitte
	v.custom_minimum_size.x = 640
	v.size_flags_horizontal = Control.SIZE_SHRINK_CENTER if get_viewport().get_visible_rect().size.x > 900 else Control.SIZE_EXPAND_FILL
	root.add_child(v)
	_page(root)
	return v

func _title(v: VBoxContainer, text: String, sub := "", size := 92) -> void:
	var t := Ui.label(text, size, true, Color.WHITE)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	t.add_theme_color_override("font_outline_color", Kit.INK)
	t.add_theme_constant_override("outline_size", 28)
	v.add_child(t)
	if sub != "":
		var s := Ui.chip(sub, Kit.SUN, 29)
		s.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		v.add_child(s)

func _gap(v: VBoxContainer) -> void:
	var g := Control.new()
	g.size_flags_vertical = Control.SIZE_EXPAND_FILL
	g.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(g)

func _box(v: Container, sep := 16) -> VBoxContainer:
	var p := Ui.panel()
	var l := VBoxContainer.new()
	l.add_theme_constant_override("separation", sep)
	p.add_child(l)
	v.add_child(p)
	return l

func _row(v: Container, items: Array, sep := 16) -> HBoxContainer:
	var r := HBoxContainer.new()
	r.add_theme_constant_override("separation", sep)
	for b: Control in items:
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		r.add_child(b)
	v.add_child(r)
	return r

## Hinter den Menüs: die Eisscholle mit allen Figuren, ohne dass etwas gespielt wird
func _backdrop() -> void:
	_clear()
	Meter.fresh()
	_settle()
	var g := Backdrop.new()
	g.main = self
	game = g
	add_child(g)
	g.build()
	g.look(true)
	_scene("menu")

func _menu() -> void:
	where = "menu"
	_backdrop()
	var v := _sheet()
	_title(v, "StartyParty", "Probe: drei Spiele in Godot")
	_gap(v)
	var web := OS.has_feature("web")
	if not web:
		list = _box(v)
	_row(v, [Ui.button("Partie eröffnen", Color("3a86ff"), func() -> void:
		_wait("Partie wird eröffnet …")
		Net.host_room(), 36), Ui.button("Code eingeben", Color("12a594"), _enter, 36)])
	var l := _box(v, 14)
	l.add_child(Ui.label("Allein gegen Bots", 34, true))
	for g: String in Net.GAMES:
		var b := Ui.button(INFO[g][0], Kit.SUN, func() -> void: Net.solo(g), 36)
		b.custom_minimum_size.y = 88
		l.add_child(b)
	_row(v, [Ui.button("Stresstest", Color("12a594"), _stress, 36), Ui.button("Bericht", Kit.CREAM, _report, 36)])
	Net.search()
	_found()

func _wait(text: String) -> void:
	where = "wait"
	var v := _sheet()
	_gap(v)
	var l := _box(v)
	l.add_child(Ui.label(text, 40, true))
	_gap(v)
	v.add_child(Ui.button("Abbrechen", Kit.CREAM, quit, 34))

## Vier Buchstaben, eigene große Tasten: So geht es auf Handy, iPhone und Fernseher gleich
func _enter(so_far := "") -> void:
	where = "enter"
	var v := _sheet(60)
	_title(v, "Code", "Steht beim Gastgeber auf dem Bildschirm")
	_gap(v)
	var l := _box(v, 12)
	var show_ := Ui.label("  ".join(Array((so_far + "____").left(4).split(""))), 110, true)
	show_.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_child(show_)
	for r in 4:
		var row := []
		for c: String in Raum.LETTERS.substr(r * 6, 6).split(""):
			var b := Ui.button(c, Kit.SUN, func() -> void:
				var now_ := so_far + c
				if now_.length() < 4:
					_enter(now_)
				else:
					_wait("Verbinde mit %s …" % now_)
					Net.join_room(now_), 44)
			b.custom_minimum_size.y = 104
			row.append(b)
		_row(l, row, 8)
	_gap(v)
	_row(v, [Ui.button("Zurück", Kit.CREAM, _menu, 34), Ui.button("Löschen", Color("ff8fab"), func() -> void: _enter(so_far.left(-1)), 34)])

func _found() -> void:
	if where != "menu" or not is_instance_valid(list):
		return
	for c in list.get_children():
		list.remove_child(c)
		c.queue_free()
	list.add_child(Ui.label("Partien in deiner Nähe", 34, true))
	if Net.found.is_empty():
		list.add_child(Ui.label("Noch keine gefunden. Alle Handys brauchen dasselbe WLAN oder den Hotspot von einem von euch.", 26))
	for ip: String in Net.found:
		var f: Dictionary = Net.found[ip]
		var b := Ui.button("Mitspielen (%d dabei)" % f.n if f.open else "Partie läuft schon", Color("12a594"), func() -> void:
			if f.code != "":
				_wait("Verbinde mit %s …" % f.code)
			var bad := Net.join(ip)
			if bad != "":
				say(bad, 3.0), 38)
		b.disabled = not f.open
		list.add_child(b)

func _ready_button(v: Container, text := "Bereit") -> void:
	var on: bool = Net.players.has(Net.me()) and Net.players[Net.me()].ready
	v.add_child(Ui.button("Warte auf die anderen …" if on else text, Kit.CREAM if on else Color("12a594"), func() -> void: Net.set_ready(not on), 46 if not on else 36))

func _people(l: Container, right: Callable) -> void:
	for id: int in Net.ids():
		var row := HBoxContainer.new()
		var dot := Panel.new()
		dot.custom_minimum_size = Vector2(40, 40)
		dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		dot.add_theme_stylebox_override("panel", Ui.box(Kit.COLORS[Net.players[id].char], 20, 4, 0, 0))
		row.add_child(dot)
		var n := Ui.label("  %s%s" % [Net.animal(id)[1], " (du)" if id == Net.me() else (" (Bot)" if id < 0 else "")], 34, true)
		n.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(n)
		var r := Ui.label(right.call(id), 32, true)
		r.autowrap_mode = TextServer.AUTOWRAP_OFF
		row.add_child(r)
		l.add_child(row)

func _roster() -> void:
	match where:
		"lobby": _lobby()
		"intro": _intro()
		"result": _results()

func _lobby() -> void:
	if Net.phase != "lobby":
		return
	var v := _sheet()
	_title(v, "Code " + Net.code if Net.code != "" else "Vorraum", "Los geht’s, wenn alle bereit sind")
	_gap(v)
	var l := _box(v)
	if Net.players.is_empty():
		l.add_child(Ui.label("Verbinde …", 38, true))
	_people(l, func(id: int) -> String: return "Bereit" if Net.players[id].ready else "wartet")
	if Net.players.size() == 1:
		l.add_child(Ui.label(("Die anderen tippen in der App oder im Browser auf „Code eingeben“ und dann %s." % Net.code) if Net.code != "" else "Gerade ohne Internet: Die anderen öffnen die App im selben WLAN oder in deinem Hotspot und tippen auf „Mitspielen“.", 26))
	var g := _box(v, 12)
	g.add_child(Ui.label("Spiele, der Reihe nach" if Net.hosting else "Es kommen dran", 30, true))
	var row := []
	for k: String in Net.GAMES:
		var on: bool = Net.list.has(k)
		var b := Ui.button(INFO[k][0], Kit.SUN if on else Color("e6e0d2"), func() -> void:
			if not Net.hosting:
				return
			var n := Net.GAMES.filter(func(q: String) -> bool: return Net.list.has(q) != (q == k))
			if n.size():
				Net.set_list(n), 24)
		b.custom_minimum_size.y = 76
		row.append(b)
	_row(g, row, 10)
	g.add_child(Ui.label("Netz zum Testen künstlich verschlechtern", 26))
	row = []
	for k in Net.BAD.size():
		var b := Ui.button(Net.BAD[k][0], Color("ff8fab") if Net.bad == k else Color("e6e0d2"), func() -> void: Net.set_bad(k), 26)
		b.custom_minimum_size.y = 72
		row.append(b)
	_row(g, row, 10)
	if Net.players.has(Net.me()):
		_ready_button(v)
	v.add_child(Ui.button("Zurück", Kit.CREAM, quit, 32))

func _intro() -> void:
	if Net.phase != "intro":
		return
	var i: Array = INFO[Net.game]
	var v := _sheet(60)
	_title(v, i[0], i[2])
	_gap(v)
	var l := _box(v)
	l.add_child(Ui.label(i[1], 32))
	if Net.online:
		_people(l, func(id: int) -> String: return "Bereit" if Net.players[id].ready else "…")
	_ready_button(v)
	v.add_child(Ui.button("Abbrechen", Kit.CREAM, quit, 30))

func _results() -> void:
	if Net.phase != "result":
		return
	var v := _sheet(60)
	var sc: Dictionary = Net.scores
	var top: float = sc.values().max() if sc.size() else 0.0
	var mine: float = sc.get(Net.me(), -1.0)
	_title(v, ("Gewonnen!" if sc.values().count(top) == 1 else "Unentschieden!") if mine == top else "Knapp daneben!", INFO[Net.game][0])
	_gap(v)
	var l := _box(v)
	var ids := Net.ids()
	_people(l, func(id: int) -> String:
		var s: float = sc.get(id, 0.0)
		match Net.game:
			"hockey": return "%d Tore" % int(s)
			"ice": return "%s s" % str(snappedf(s, 0.1)).replace(".", ",")
		return "%d Körbe" % int(s))
	var g := _box(v, 12)
	g.add_child(Ui.label("Wie hat es sich angefühlt?", 32, true))
	var row := []
	for q: Array in [["direkt", Color("12a594")], ["geht so", Kit.SUN], ["hakelig", Color("ff8fab")]]:
		var on: bool = game and game.get_meta("felt", "") == q[0]
		var b := Ui.button(q[0], q[1] if on or not game or not game.has_meta("felt") else Color("e6e0d2"), func() -> void:
			if game and not game.has_meta("felt"):
				game.set_meta("felt", q[0])
				Buch.add("Gefühl bei %s: %s" % [INFO[Net.game][0], q[0]])
				Buch.hand_over()
				_results(), 30)
		b.custom_minimum_size.y = 84
		row.append(b)
	_row(g, row, 10)
	_ready_button(v, "Weiter" if Net.online else "Noch einmal")
	v.add_child(Ui.button("Zum Start", Kit.CREAM, quit, 32))

func _stress() -> void:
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
	for c in chips.get_children():
		c.queue_free()
	s.finished.connect(func() -> void:
		Sfx.play("win", 0.7)
		_report())

func _report() -> void:
	if where == "stress":
		_backdrop()
	where = "report"
	var v := _sheet(60)
	_title(v, "Bericht", "Alles gesammelt, von allen Handys", 80)
	var who := _box(v, 10)
	who.add_child(Ui.label("Dabei: dieses Handy" + "".join(Buch.friends.values().map(func(f: Dictionary) -> String: return ", %s (Stand %s)" % [f.phone.get_slice(" | ", 1).get_slice(",", 0), f.at.right(5)])), 28, true))
	if Buch.friends.is_empty():
		who.add_child(Ui.label("Das zweite Handy kommt von selbst dazu, sobald ihr im WLAN zusammen spielt.", 25))
	var p := Ui.panel()
	p.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var sc := ScrollContainer.new()
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	# Hier nur das Neueste, geteilt wird alles
	var t := Ui.label("\n\n".join(Buch.lines.slice(-25)), 24)
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sc.add_child(t)
	p.add_child(sc)
	v.add_child(p)
	sc.get_v_scroll_bar().changed.connect(func() -> void: sc.scroll_vertical = int(sc.get_v_scroll_bar().max_value))
	v.add_child(Ui.button("Alles teilen", Color("12a594"), func() -> void:
		var s := Buch.share()
		if s != "":
			say(s, 2.5), 44))
	var wipe := Ui.button("Löschen", Kit.CREAM, func() -> void: pass, 32)
	# Erst der zweite Tipp löscht wirklich
	wipe.pressed.connect(func() -> void:
		if wipe.text == "Löschen":
			wipe.text = "Wirklich?"
			return
		Buch.clear()
		_report())
	_row(v, [Ui.button("Kopieren", Kit.CREAM, func() -> void:
		Buch.copy()
		say("Kopiert! Jetzt in den Chat einfügen.", 2.5), 32), wipe, Ui.button("Zurück", Kit.CREAM, _menu, 32)], 12)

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
