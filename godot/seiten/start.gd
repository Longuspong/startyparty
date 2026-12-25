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
	setup(56)
	hero.add_child(Ui.big_title("StartyParty", 104))
	var top := Ui.row([], 8)
	mk = Mister.new(Vector2(210, 236) if not wide else Vector2(300, 336))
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
	_me = Ui.card(_who(), Kit.CREAM, _open_edit, 14)
	body.add_child(_me)
	var big := sheet(body, 16)
	_near = Ui.col(12)
	big.add_child(_near)
	var web := OS.has_feature("web")
	var open_ := Ui.button("Partie eröffnen", Color("3a86ff"), func() -> void: _open(false), 36)
	var code := Ui.button("Mitspielen", Ui.GREEN, func() -> void: main.go(CodeSeite.new(main)), 36)
	var tv := Ui.button("Hier läuft das Brett (Fernseher)", Color("9b5de5"), func() -> void: _open(true), 32)
	for b: Button in [open_, code, tv]:
		b.custom_minimum_size.y = 112
	if wide:
		# Am Fernseher oder Laptop ist das Brett für alle die Hauptsache
		big.add_child(tv)
	big.add_child(Ui.row([open_, code], 14, true))
	var solo := Ui.button("Allein gegen Bots", Kit.SUN, func() -> void: Party.solo(), 34)
	big.add_child(solo)
	var old := Party.last()
	if old.size():
		big.add_child(Ui.button("Letzte Partie fortsetzen (Runde %d)" % maxi(1, old.s.round), Color("ff8fab"), func() -> void:
			main.wait("Partie wird wieder geöffnet …")
			Party.resume(), 30))
	var small := [Ui.button("Stresstest", Kit.CREAM, main.stress, 26), Ui.button("Bericht", Kit.CREAM, main.report, 26)]
	if not wide:
		small.push_front(Ui.button("Als Brett", Kit.CREAM, func() -> void: _open(true), 26))
	for b: Button in small:
		b.custom_minimum_size.y = 76
	if wide:
		body.add_child(Ui.space())
	foot.add_child(Ui.row(small, 12, true))
	Net.found_changed.connect(update)
	if not web:
		Net.search()
	update()
	if _hello:
		_hello = false
		_quip()

func _open(tv: bool) -> void:
	main.wait("Partie wird eröffnet …")
	Party.open(tv)

func _who() -> Control:
	var n := Ui.one_line("Du bist " + Party.called(), 32, true)
	n.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return Ui.row([Ui.pic("head_" + Party.my_char, 72), n, Ui.one_line("Ändern", 26, false, Ui.SOFT)], 16)

## Partien im selben WLAN
func update() -> void:
	wipe(_near)
	for ip: String in Net.found:
		var f: Dictionary = Net.found[ip]
		var b := Ui.button("Partie in deiner Nähe: mitspielen" if f.open else "In deiner Nähe wird gespielt: zuschauen", Color("12a594"), func() -> void:
			main.wait("Verbinde …")
			if f.code != "":
				Party.join(f.code)
			else:
				Party.join(ip, false), 32)
		_near.add_child(b)
	_near.visible = Net.found.size() > 0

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
	var e := LineEdit.new()
	e.text = Party.my_name
	e.placeholder_text = "Dein Name"
	e.max_length = 14
	e.add_theme_font_override("font", Ui.head)
	e.add_theme_font_size_override("font_size", 38)
	e.add_theme_color_override("font_color", Kit.INK)
	e.add_theme_color_override("caret_color", Kit.INK)
	e.add_theme_color_override("font_placeholder_color", Color(Ui.SOFT, 0.6))
	for k: String in ["normal", "focus"]:
		var b := Ui.box(Color.WHITE, 22, 4, 0, 18)
		b.shadow_size = 0
		e.add_theme_stylebox_override(k, b)
	e.custom_minimum_size.y = 96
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
