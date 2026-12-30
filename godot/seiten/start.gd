class_name Start
extends Seite
## Startseite: Partie eröffnen oder mitspielen, allein üben, und wer man ist.

static var _hello := true
var mk: Mister
var bub: Ui.Bubble
var _near: VBoxContainer
var _me: Button
var _edit: Control

func _ready() -> void:
	setup(40)
	# Hinter Schrift und Knöpfen
	move_child(Ui.confetti(self, Vector2(view.x / 2, -20), 26, 160, true), 0)
	if wide:
		hero.alignment = BoxContainer.ALIGNMENT_BEGIN
	# Quer und auf kurzen Bildschirmen steht der Schriftzug in einer Zeile, sonst bleibt für die Figuren kein Platz
	hero.add_child(Schriftzug.new(["Starty", "Party"], 168) if not wide and view.y - main.top_ - main.low_ > 1400 else Schriftzug.new(["StartyParty"], 112))
	var top := Ui.row([], 8)
	mk = Mister.new(Vector2(210, 236))
	top.add_child(mk)
	bub = Ui.Bubble.new(28)
	bub.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bub.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	bub.modulate.a = 0
	top.add_child(bub)
	hero.add_child(top)
	mk.mouse_filter = Control.MOUSE_FILTER_STOP
	mk.gui_input.connect(func(e: InputEvent) -> void:
		if e is InputEventMouseButton and e.pressed:
			_quip())
	body.add_child(Ui.space())
	_near = Ui.col(12)
	body.add_child(_near)
	_me = Ui.card(_who(), Kit.CREAM, _open_edit, 10)
	body.add_child(_me)
	var web := OS.has_feature("web")
	if wide:
		# Am Fernseher oder Laptop ist das Brett für alle die Hauptsache
		body.add_child(_with(Ui.button("Hier läuft das Brett (Fernseher)", Color("9b5de5"), func() -> void: _open(true), 32), "m_brett", 60))
	var two := [_with(Ui.button("Partie eröffnen", Ui.PINK, func() -> void: _open(false), 36), "m_fest", 92, true),
		_with(Ui.button("Mitspielen", Ui.GREEN, func() -> void: main.go(CodeSeite.new(main)), 36), "m_handy", 92, true)]
	body.add_child(Ui.row(two, 14, true))
	body.add_child(_with(Ui.button("Allein gegen Bots", Kit.SUN, func() -> void: Party.solo(), 34), "m_bot", 64))
	var old := Party.last()
	if old.size():
		body.add_child(Ui.button("Letzte Partie fortsetzen (Runde %d)" % maxi(1, old.s.round), Color("ff8fab"), func() -> void:
			main.wait("Partie wird wieder geöffnet …")
			Party.resume(), 30))
	var small := [_with(Ui.button("Einstellungen", Kit.CREAM, main.open_settings, 24), "z_gear", 32)]
	if not wide:
		small.push_front(_with(Ui.button("Als Brett (Fernseher)", Kit.CREAM, func() -> void: _open(true), 24), "m_brett", 36))
	for b: Button in small:
		b.custom_minimum_size.y = 76
	if wide:
		body.add_child(Ui.space())
	foot.add_child(Ui.row(small, 12, true))
	Net.found_changed.connect(update)
	main.aktuell.changed.connect(update)
	main.aktuell.ask()
	if not web:
		Net.search()
	update()
	if _hello:
		_hello = false
		_quip()

## Bild auf den Knopf: links vom Text oder groß darüber
func _with(b: Button, pic: String, size_: int, above := false) -> Button:
	b.icon = load("res://art/bild/%s.svg" % pic)
	b.add_theme_constant_override("icon_max_width", size_)
	b.add_theme_constant_override("h_separation", 4 if above else 14)
	if above:
		b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		b.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP
		b.custom_minimum_size.y = 176
	return b

func _open(tv: bool) -> void:
	main.wait("Partie wird eröffnet …")
	Party.open(tv)

func _who() -> Control:
	var n := Ui.one_line("Du bist " + Party.called(), 32, true)
	n.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var m := MarginContainer.new()
	m.add_theme_constant_override("margin_right", 14)
	m.add_child(Ui.one_line("Ändern", 26, false, Ui.SOFT))
	m.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	return Ui.row([Ui.pic("head_" + Party.my_char, 72), n, m], 16)

## Partien im selben WLAN
func update() -> void:
	wipe(_near)
	if main.aktuell.state == Aktuell.THERE:
		_near.add_child(Ui.button("Neue Version ist da: aktualisieren", Kit.SUN, main.open_update, 32))
	for ip: String in Net.found:
		var f: Dictionary = Net.found[ip]
		var b := Ui.button("Partie in deiner Nähe: mitspielen" if f.open else "In deiner Nähe wird gespielt: zuschauen", Color("12a594"), func() -> void:
			main.wait("Verbinde …")
			if f.code != "":
				Party.join(f.code)
			else:
				Party.join(ip, false), 32)
		_near.add_child(b)
	_near.visible = _near.get_child_count() > 0

func _quip() -> void:
	if mk.finish():
		return
	var l := Mister.pick("home", randi())
	if not l.size():
		return
	var q: Array = [["laugh", "cheer"], ["sly", "show"], ["happy", "hello"], ["wink", "point"], ["wow", "shrug"]].pick_random()
	mk.set_mood(q[0], q[1])
	mk.hop()
	bub.modulate.a = 1
	mk.say(bub.text, l.text)

func back() -> bool:
	if _edit:
		_close_edit()
		return true
	return false

func _open_edit() -> void:
	_edit = Control.new()
	var dark := ColorRect.new()
	dark.color = Color(Kit.INK, 0.55)
	_edit.add_child(Ui.fill(dark))
	add_child(Ui.fill(_edit))
	# Oben, damit die Tastatur nichts verdeckt
	var p := Ui.panel(Kit.CREAM, 34, 30)
	p.anchor_left = 0.5
	p.anchor_right = 0.5
	var half := minf(view.x - 40, 700) / 2
	p.offset_left = -half
	p.offset_right = half
	p.offset_top = main.top_ + 60
	_edit.add_child(p)
	var v := Ui.col(18)
	p.add_child(v)
	v.add_child(Ui.label("Wer bist du?", 44, true))
	var e := Ui.entry(Party.my_name, "Dein Name", 14)
	v.add_child(e)
	var kinds := Ui.col(10)
	v.add_child(kinds)
	var draw := func(again: Callable) -> void:
		wipe(kinds)
		animals(kinds, Party.my_char, [], func(c: String) -> void:
			Party.set_me(e.text, c)
			again.call(again))
	draw.call(draw)
	e.text_changed.connect(func(t: String) -> void: Party.set_me(t, Party.my_char))
	e.text_submitted.connect(func(_t: String) -> void: _close_edit())
	v.add_child(Ui.button("Fertig", Ui.PINK, _close_edit, 38))

func _close_edit() -> void:
	_edit.queue_free()
	_edit = null
	var m := _me.get_child(0) as MarginContainer
	wipe(m)
	m.add_child(_who())

## Der Name als bunter Schriftzug: Jeder Buchstabe hat seine Farbe, steht etwas schief und wippt
class Schriftzug extends Control:
	const COLORS: Array[Color] = [Color("ff5d8f"), Color("ffd166"), Color("4cc9f0"), Color("5ee08a"), Color("b98cff"), Color("ff9a3c")]
	var _px := 100
	## Je Buchstabe: Zeichen, Mitte unten, Schräge, Farbe
	var _all := []
	var _t := 0.0
	func _init(lines: Array, px: int) -> void:
		_px = px
		mouse_filter = Control.MOUSE_FILTER_IGNORE
		var step := px * 0.86
		custom_minimum_size.y = step * lines.size() + px * 0.42
		for row in lines.size():
			var text: String = lines[row]
			var full := Ui.head.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
			for i in text.length():
				var x := Ui.head.get_string_size(text.left(i), HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
				var w := Ui.head.get_string_size(text[i], HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
				# Von -1 bis 1: Die Zeile wölbt sich nach oben
				var u := (x + w / 2) / full * 2 - 1
				var shift := (row - (lines.size() - 1) / 2.0) * px * 0.34
				_all.append([text[i], Vector2(x + w / 2 - full / 2 + shift, px * 0.98 + row * step + u * u * px * 0.13), u * 0.09, COLORS[_all.size() % 6], w])
	func _process(dt: float) -> void:
		_t += dt
		queue_redraw()
	func _draw() -> void:
		# Erst alle Ränder, dann alle Farben, sonst liegt ein Rand auf dem Nachbarn
		for pass_ in 3:
			for i in _all.size():
				var q: Array = _all[i]
				var up := maxf(0, sin(_t * 1.8 - i * 0.45)) * _px * 0.05
				draw_set_transform(q[1] + Vector2(size.x / 2, -up), q[2] + sin(_t * 1.3 + i) * 0.02)
				var at := Vector2(-q[4] / 2, 0)
				match pass_:
					0: draw_string_outline(Ui.head, at + Vector2(0, _px * 0.07), q[0], HORIZONTAL_ALIGNMENT_LEFT, -1, _px, int(_px * 0.3), Kit.INK)
					1: draw_string_outline(Ui.head, at, q[0], HORIZONTAL_ALIGNMENT_LEFT, -1, _px, int(_px * 0.11), Color.WHITE)
					2: draw_string(Ui.head, at, q[0], HORIZONTAL_ALIGNMENT_LEFT, -1, _px, q[3])
