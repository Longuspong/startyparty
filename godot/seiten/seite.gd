class_name Seite
extends Control
## Grundlage für alle Seiten über der Szene: oben Platz für die Kamera, in der Mitte der Inhalt (rollt, wenn er nicht passt),
## unten fest die Knöpfe. Auf breiten Bildschirmen (Fernseher, Laptop) stehen zwei Spalten nebeneinander: links hero, rechts der Rest.

var main: Node3D
var wide := false
var view := Vector2(720, 1560)
## Inhalt und feste Leiste unten
var body: VBoxContainer
## Der Blickfang: hochkant einfach der Anfang von body, quer die linke Spalte
var hero: VBoxContainer
var foot: VBoxContainer
var scroll: ScrollContainer
var _pad: MarginContainer
var _col: VBoxContainer

func _init(main_: Node3D) -> void:
	main = main_
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

## Neuer Spielstand: Was sich geändert hat, neu zeichnen
func update() -> void:
	pass

## Zurück-Taste des Handys. Wahr: Die Seite hat sich selbst gekümmert
func back() -> bool:
	return false

func seed_of(key: String) -> int:
	return hash(str(Party.s.get("code", "")) + str(Party.s.get("round", 0)) + key)

func setup(top := 40, col := 1480.0, share := 0.46) -> void:
	view = main.get_viewport().get_visible_rect().size
	wide = view.x > view.y
	_pad = MarginContainer.new()
	var side: float = maxf(28 + main.side_, (view.x - col) / 2)
	for k: Array in [["left", side], ["right", side], ["top", main.top_ + (top if not wide else mini(top, 24))], ["bottom", main.low_ + (26 if not wide else 20)]]:
		_pad.add_theme_constant_override("margin_" + k[0], int(k[1]))
	_pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(Ui.fill(_pad))
	var v := Ui.col(18)
	if wide:
		hero = Ui.col(20)
		hero.alignment = BoxContainer.ALIGNMENT_CENTER
		hero.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hero.size_flags_stretch_ratio = share
		v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		v.size_flags_stretch_ratio = 1 - share
		var two := Ui.row([hero, v], 40)
		_pad.add_child(two)
	else:
		_pad.add_child(v)
	scroll = ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.mouse_filter = Control.MOUSE_FILTER_PASS
	v.add_child(scroll)
	body = Ui.col(20)
	body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.add_child(body)
	if not wide:
		hero = body
	foot = Ui.col(14)
	v.add_child(foot)
	_col = v
	# Damit sich auch von einem Knopf aus rollen lässt
	body.child_entered_tree.connect(func(c: Node) -> void: _soft.call_deferred(c))

func _soft(n: Node) -> void:
	if not is_instance_valid(n):
		return
	if n is Control and n.mouse_filter == Control.MOUSE_FILTER_STOP:
		n.mouse_filter = Control.MOUSE_FILTER_PASS
	for c in n.get_children():
		_soft(c)

## Figur und Sprechblase nebeneinander
func talker(into: Container, size_: float, font := 29) -> Array:
	var mk := Mister.new(Vector2(size_, size_ * 1.12))
	var bub := Ui.Bubble.new(font)
	bub.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bub.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	into.add_child(Ui.row([mk, bub], 10))
	return [mk, bub]

## Was beide Teams zusammen haben
func sums(ps: Array) -> Control:
	var row := []
	for t in 2:
		var tr := 0
		var cf := 0
		for p: Dictionary in ps:
			if p.team == t:
				tr += p.trophies
				cf += p.confetti
		var c := Ui.panel(Kit.CREAM.lerp(Spielbrett.TEAM[t], 0.35), 24, 14)
		var h := Ui.row([Ui.one_line("Rot" if t else "Blau", 30, true), Ui.count("trophy", tr, 30), Ui.count("confetti", cf, 30)], 14)
		h.alignment = BoxContainer.ALIGNMENT_CENTER
		c.add_child(h)
		row.append(c)
	return Ui.row(row, 12, true)

func wipe(c: Node) -> void:
	for k in c.get_children():
		c.remove_child(k)
		k.queue_free()

## Karte mit Inhalt
func sheet(into: Container, sep := 14, bg := Kit.CREAM) -> VBoxContainer:
	var p := Ui.panel(bg, 32, 28)
	p.mouse_filter = Control.MOUSE_FILTER_PASS
	var v := Ui.col(sep)
	p.add_child(v)
	into.add_child(p)
	return v

## Auswahl nebeneinander: [[Wert, Text], …]
func opts(into: Container, items: Array, cur: Variant, do: Callable, off := Callable(), columns := 0, size_ := 27) -> void:
	var g := GridContainer.new()
	g.columns = columns if columns else items.size()
	g.add_theme_constant_override("h_separation", 10)
	g.add_theme_constant_override("v_separation", 12)
	for q: Array in items:
		var on: bool = q[0] == cur
		var b := Ui.button(q[1], Kit.SUN if on else Color("fffdf6"), func() -> void: do.call(q[0]), size_)
		b.custom_minimum_size = Vector2(60, 74)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		b.disabled = off.is_valid() and off.call(q[0])
		if b.disabled:
			b.modulate.a = 0.45
		g.add_child(b)
	into.add_child(g)

func ask(into: Container, text: String) -> void:
	into.add_child(Ui.label(text, 30, true))

## Sechs Figuren zum Antippen
func animals(into: Container, cur: String, taken: Array, do: Callable) -> void:
	var g := GridContainer.new()
	g.columns = 6
	g.add_theme_constant_override("h_separation", 8)
	for c: Dictionary in Partie.CHARS:
		var b := Ui.button("", Kit.SUN if c.id == cur else Color("fffdf6"), func() -> void: do.call(c.id))
		b.custom_minimum_size = Vector2(60, 100)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.add_child(Ui.fill(Ui.pic("head_" + c.id, 60), 8, 8, 8, 12))
		b.disabled = c.id in taken and c.id != cur
		if b.disabled:
			b.modulate.a = 0.4
		g.add_child(b)
	into.add_child(g)

## Schnipsel auf der Oberfläche
func party(at: Vector2, n := 30, force := 520.0) -> void:
	Ui.confetti(self, at, n, force)

func middle(c: Control) -> Vector2:
	return c.get_global_rect().get_center() - get_global_rect().position

## Vorhang, Scheinwerfer und Holzboden
class Buehne extends Control:
	var _t := 0.0
	func _init() -> void:
		mouse_filter = Control.MOUSE_FILTER_STOP
	func _process(dt: float) -> void:
		_t += dt
		queue_redraw()
	func _draw() -> void:
		var w := size.x
		var h := size.y
		draw_polygon([Vector2(), Vector2(w, 0), Vector2(w, h), Vector2(0, h)], [Color("5b2a86"), Color("5b2a86"), Color("2b1450"), Color("2b1450")])
		var folds := int(maxf(7, w / 90))
		for i in folds:
			var x := i * w / folds
			var q := w / folds
			draw_polygon([Vector2(x, 0), Vector2(x + q * 0.5, 0), Vector2(x + q * 0.5, h), Vector2(x, h)], [Color(1, 1, 1, 0.07), Color(1, 1, 1, 0.0), Color(1, 1, 1, 0.0), Color(1, 1, 1, 0.05)])
		var fl := h * 0.84
		draw_polygon([Vector2(0, fl), Vector2(w, fl), Vector2(w, h), Vector2(0, h)], [Color("a8693a"), Color("a8693a"), Color("6e3f22"), Color("6e3f22")])
		draw_rect(Rect2(0, fl - 5, w, 6), Color(Kit.INK, 0.6))
		for i in 9:
			var a := (i - 4) * w * 0.14
			draw_line(Vector2(w / 2 + a, fl), Vector2(w / 2 + a * 1.9, h), Color(Kit.INK, 0.18), 3.0, true)
		for s: float in [-1.0, 1.0]:
			var from := Vector2(w / 2 + s * w * 0.62, -60)
			var to := Vector2(w / 2 + sin(_t * 0.5 + s) * w * 0.06, h * 0.8)
			var side := Vector2(w * 0.26, 0)
			draw_polygon([from - Vector2(20, 0), from + Vector2(20, 0), to + side, to - side], [Color(1, 0.95, 0.75, 0.3), Color(1, 0.95, 0.75, 0.3), Color(1, 0.95, 0.75, 0.02), Color(1, 0.95, 0.75, 0.02)])
