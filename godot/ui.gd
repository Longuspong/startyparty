class_name Ui
## Knöpfe und Zettel im Stil von StartyParty

static var head: Font
static var body: Font

static func fonts() -> void:
	head = load("res://art/kopf.woff2")
	body = load("res://art/text.woff2")
	# Sterne, Haken, Noten und fremde Buchstaben in Namen (Auszug aus DejaVu Sans Bold). Im Browser gibt es keine Schrift vom Gerät
	var more: FontFile = load("res://art/zeichen.woff2")
	for f: FontFile in [head, body]:
		f.fallbacks = [more]

static func box(bg: Color, r := 26, border := 5, drop := 8, pad := 22) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.set_corner_radius_all(r)
	s.corner_detail = 12
	s.set_border_width_all(border)
	s.border_color = Kit.INK
	s.border_blend = false
	s.shadow_color = Color(0, 0, 0, 0.28)
	s.shadow_size = 1
	s.shadow_offset = Vector2(0, drop)
	s.content_margin_left = pad
	s.content_margin_right = pad
	s.content_margin_top = pad * 0.6
	s.content_margin_bottom = pad * 0.6
	return s

static func button(text: String, bg: Color, call: Callable, size := 42) -> Button:
	var b := Button.new()
	b.text = text
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", head)
	b.add_theme_font_size_override("font_size", size)
	var light := bg.get_luminance() > 0.55
	for k: String in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
		b.add_theme_color_override(k, Kit.INK if light else Color.WHITE)
	b.add_theme_color_override("font_disabled_color", Color(Kit.INK, 0.45))
	b.add_theme_stylebox_override("normal", box(bg))
	b.add_theme_stylebox_override("hover", box(bg))
	var down := box(bg.darkened(0.06), 26, 5, 2)
	down.expand_margin_top = -6
	down.expand_margin_bottom = 6
	b.add_theme_stylebox_override("pressed", down)
	b.add_theme_stylebox_override("disabled", box(Color("e6e0d2")))
	b.custom_minimum_size = Vector2(0, 104)
	b.pressed.connect(func() -> void:
		Sfx.play("tap", 0.6)
		Sfx.buzz(14, 0.4)
		call.call())
	return b

## So hoch wie der Inhalt, aber höchstens so hoch wie most() sagt. Was dann nicht passt, lässt sich mit dem Finger rollen, auch von einem Knopf aus
class Rolle extends ScrollContainer:
	var most: Callable
	var _was := -1.0
	func _init(what: Control, most_: Callable) -> void:
		most = most_
		horizontal_scroll_mode = SCROLL_MODE_DISABLED
		vertical_scroll_mode = SCROLL_MODE_SHOW_NEVER
		mouse_filter = MOUSE_FILTER_PASS
		what.size_flags_horizontal = SIZE_EXPAND_FILL
		add_child(what)
	func _process(_dt: float) -> void:
		var need: float = get_child(0).get_combined_minimum_size().y
		custom_minimum_size.y = minf(need, maxf(80, most.call()))
		# Ohne Rollen bleibt der Schatten des untersten Knopfs ganz
		clip_contents = need > custom_minimum_size.y
		if clip_contents and need != _was:
			_was = need
			_soft(get_child(0))
	func _soft(n: Node) -> void:
		if n is Control and n.mouse_filter == MOUSE_FILTER_STOP:
			n.mouse_filter = MOUSE_FILTER_PASS
		for c in n.get_children():
			_soft(c)

static func label(text: String, size := 30, title := false, c := Kit.INK) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", head if title else body)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l

static func panel(bg := Kit.CREAM, r := 34, pad := 34) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", box(bg, r, 5, 9, pad))
	return p

static func chip(text: String, bg := Kit.CREAM, size := 32) -> PanelContainer:
	var p := panel(bg, 22, 20)
	var l := label(text, size, true)
	l.autowrap_mode = TextServer.AUTOWRAP_OFF
	l.name = "T"
	p.add_child(l)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return p

# ---------- Bausteine für Seiten ----------

const TONES := {sun = Color("ffd166"), blue = Color("3a86ff"), red = Color("ef476f"), green = Color("12a594"), violet = Color("9b5de5")}
const PINK := Color("ff5d8f")
const GREEN := Color("2bb673")
const SOFT := Color("6d6880")

static func pic(name_: String, size: float) -> TextureRect:
	var t := TextureRect.new()
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.custom_minimum_size = Vector2(size, size)
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for end: String in [".webp", ".svg"]:
		if ResourceLoader.exists("res://art/bild/" + name_ + end):
			t.texture = load("res://art/bild/" + name_ + end)
			break
	t.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	return t

static func col(sep := 16) -> VBoxContainer:
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", sep)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return v

static func row(items: Array = [], sep := 12, even := false) -> HBoxContainer:
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", sep)
	h.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for c: Control in items:
		if even:
			c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(c)
	return h

static func fill(c: Control, l := 0.0, t := 0.0, r := 0.0, b := 0.0) -> Control:
	c.set_anchors_preset(Control.PRESET_FULL_RECT)
	c.offset_left = l
	c.offset_top = t
	c.offset_right = -r
	c.offset_bottom = -b
	return c

static func space() -> Control:
	var g := Control.new()
	g.size_flags_vertical = Control.SIZE_EXPAND_FILL
	g.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	g.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return g

## Eingabefeld
static func entry(text: String, hint: String, most: int) -> LineEdit:
	var e := LineEdit.new()
	e.text = text
	e.placeholder_text = hint
	e.max_length = most
	e.add_theme_font_override("font", head)
	e.add_theme_font_size_override("font_size", 38 if most < 20 else 30)
	e.add_theme_color_override("font_color", Kit.INK)
	e.add_theme_color_override("caret_color", Kit.INK)
	e.add_theme_color_override("font_placeholder_color", Color(SOFT, 0.6))
	for k: String in ["normal", "focus"]:
		var b := box(Color.WHITE, 22, 4, 0, 18)
		b.shadow_size = 0
		e.add_theme_stylebox_override(k, b)
	e.custom_minimum_size.y = 96 if most < 20 else 84
	return e

static func one_line(text: String, size := 30, title := false, c := Kit.INK) -> Label:
	var l := label(text, size, title, c)
	l.autowrap_mode = TextServer.AUTOWRAP_OFF
	return l

## Name in einer Zeile: nimmt den Platz, der da ist. Zu lange enden mit „…“, statt die Seite breiter zu machen
static func name_line(text: String, size := 30, c := Kit.INK) -> Label:
	var l := one_line(text, size, true, c)
	l.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return l

static func centered(l: Label) -> Label:
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	return l

## Große weiße Überschrift mit dunklem Rand
static func big_title(text: String, size := 72) -> Label:
	var t := centered(label(text, size, true, Color.WHITE))
	t.add_theme_color_override("font_outline_color", Kit.INK)
	t.add_theme_constant_override("outline_size", int(size * 0.3))
	t.add_theme_constant_override("line_spacing", -int(size * 0.12))
	return t

## Kleine dunkle Marke: Das Brett bleibt frei
static func pill(text: String, sub := "", most := 640.0) -> PanelContainer:
	var p := PanelContainer.new()
	var b := box(Color(Kit.INK, 0.86), 30, 0, 0, 26)
	b.shadow_size = 0
	p.add_theme_stylebox_override("panel", b)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var v := col(0)
	for q: Array in [[text, 32, true, Color.WHITE], [sub, 25, false, Color("ffe3a0")]]:
		if q[0] != "":
			# So breit wie der Text, aber lange Sätze brechen um
			var l := centered(label(q[0], q[1], q[2], q[3]))
			l.custom_minimum_size.x = minf(most - 52, (head if q[2] else body).get_string_size(q[0], HORIZONTAL_ALIGNMENT_LEFT, -1, q[1]).x + 4)
			v.add_child(l)
	p.add_child(v)
	p.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	return p

## Knopf mit eigenem Inhalt (Karten im Laden, Gegner …)
static func card(inside: Control, bg: Color, call: Callable, pad := 14) -> Button:
	var b := button("", bg, call)
	for k: String in ["normal", "hover", "disabled"]:
		b.add_theme_stylebox_override(k, box(bg if k != "disabled" else Color("e6e0d2"), 24, 5, 6, pad))
	b.add_theme_stylebox_override("pressed", box(bg.darkened(0.06), 24, 5, 2, pad))
	var m := MarginContainer.new()
	for k: String in ["left", "right", "top", "bottom"]:
		m.add_theme_constant_override("margin_" + k, pad)
	m.mouse_filter = Control.MOUSE_FILTER_IGNORE
	m.add_child(inside)
	b.add_child(fill(m))
	# Der Knopf wächst mit seinem Inhalt
	var fit := func() -> void: b.custom_minimum_size.y = m.get_combined_minimum_size().y
	m.minimum_size_changed.connect(fit)
	b.ready.connect(fit)
	return b

## Zahl mit Zeichen davor, z. B. Pokale
static func count(kind: String, n: Variant, size := 30, c := Kit.INK) -> HBoxContainer:
	var h := row([pic("z_" + kind, size * 1.15), one_line(str(n), size, true, c)], 4)
	h.name = kind
	return h

## Sprechblase: Überschrift (fett) und Text. Der Zipfel zeigt zu Mister Konfetti
class Bubble extends PanelContainer:
	var title: Label
	var text: Label
	var tail := "left"
	func _init(size_ := 30, tail_ := "left") -> void:
		tail = tail_
		add_theme_stylebox_override("panel", Ui.box(Color.WHITE, 28, 5, 6, 24))
		var v := Ui.col(2)
		title = Ui.label("", size_ + 6, true)
		text = Ui.label("", size_)
		title.visible = false
		v.add_child(title)
		v.add_child(text)
		add_child(v)
		mouse_filter = Control.MOUSE_FILTER_PASS
	func _draw() -> void:
		var p := PackedVector2Array()
		match tail:
			"left": p = [Vector2(4, size.y * 0.5 - 20), Vector2(-26, size.y * 0.5 + 12), Vector2(4, size.y * 0.5 + 14)]
			"down": p = [Vector2(size.x * 0.5 - 18, size.y - 4), Vector2(size.x * 0.5 + 6, size.y + 28), Vector2(size.x * 0.5 + 20, size.y - 4)]
			_: return
		draw_colored_polygon(p, Color.WHITE)
		draw_polyline(p, Kit.INK, 5.0, true)

static func bar(c: Color) -> ProgressBar:
	var b := ProgressBar.new()
	b.show_percentage = false
	b.custom_minimum_size.y = 20
	b.value = 100
	var bg := box(Color("e6e0d2"), 10, 3, 0, 0)
	bg.shadow_size = 0
	var fg := box(c, 10, 3, 0, 0)
	fg.shadow_size = 0
	b.add_theme_stylebox_override("background", bg)
	b.add_theme_stylebox_override("fill", fg)
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b

const PAPER: Array[Color] = [Color("ff5d8f"), Color("ffd166"), Color("3a86ff"), Color("2bd46f"), Color("9b5de5"), Color("ff9a3c")]

## Konfetti auf der Oberfläche
static func confetti(on: Control, at: Vector2, n := 30, force := 520.0, rain := false) -> CPUParticles2D:
	var p := CPUParticles2D.new()
	p.position = at
	p.amount = n
	p.one_shot = not rain
	p.explosiveness = 0.0 if rain else 0.95
	p.lifetime = 7.0 if rain else 1.5
	p.preprocess = 5.0 if rain else 0.0
	p.direction = Vector2(0, 1 if rain else -1)
	p.spread = 25 if rain else 75
	p.initial_velocity_min = force * (0.7 if rain else 0.3)
	p.initial_velocity_max = force
	p.gravity = Vector2(0, 30 if rain else 900)
	p.angular_velocity_min = -400
	p.angular_velocity_max = 400
	p.angle_max = 360
	p.scale_amount_min = 9
	p.scale_amount_max = 17
	var g := Gradient.new()
	g.interpolation_mode = Gradient.GRADIENT_INTERPOLATE_CONSTANT
	var off := PackedFloat32Array()
	for k in PAPER.size():
		off.append(k / float(PAPER.size()))
	g.offsets = off
	g.colors = PackedColorArray(PAPER)
	p.color_initial_ramp = g
	if rain:
		p.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
		p.emission_rect_extents = Vector2(on.get_viewport_rect().size.x / 2, 10)
	else:
		p.finished.connect(p.queue_free)
	on.add_child(p)
	p.emitting = true
	return p
