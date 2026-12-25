class_name Ui
## Knöpfe und Zettel im Stil von StartyParty

static var head: Font
static var body: Font

static func fonts() -> void:
	head = load("res://art/kopf.woff2")
	body = load("res://art/text.woff2")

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
