class_name Tasten
extends Control
## Große Tasten: hochkant am unteren Rand nebeneinander, quer links und rechts unten in den Ecken.

signal pressed(i: int)
signal released(i: int)

const LOOKS := {pink = Color("ef476f"), white = Color("fffbf0"), sun = Color("ffd166"), blue = Color("3a86ff"), green = Color("2bb673"), violet = Color("9b5de5")}
const KEYS := [[KEY_LEFT, KEY_A], [KEY_RIGHT, KEY_D], [KEY_UP, KEY_W], [KEY_DOWN, KEY_S]]
const ARROWS := {auf = 0.0, rechts = PI / 2, ab = PI, links = -PI / 2}
## {label, look, icon (Pfeil oder Bild aus art/bild), off, note, lights (-1 = keine), fill (0..1), rect}
var list: Array = []
## Taste -> Finger, der sie hält (-1 = Tastatur)
var held := {}
var low_ := 0.0

func _init() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false

func setup(b: Array) -> void:
	clear()
	for q: Dictionary in b:
		list.append({label = q.get("label", ""), look = q.get("look", "pink"), icon = q.get("icon", ""), pic = _pic(q.get("icon", "")), off = false, note = "", lights = q.get("lights", -1), fill = 1.0, sink = 0.0})
	visible = list.size() > 0

func clear() -> void:
	for i: int in held.keys():
		released.emit(i)
	held = {}
	list = []
	visible = false
	for sig: Signal in [pressed, released]:
		for c in sig.get_connections():
			sig.disconnect(c.callable)

func down(i: int) -> bool:
	return held.has(i)

func off(i: int, v: bool) -> void:
	list[i].off = v

func label(i: int, t: String) -> void:
	list[i].label = t

func rect(i: int) -> Rect2:
	var n := list.size()
	if size.y >= size.x:
		var h := 210.0 if n < 3 else 180.0
		var gap := 18.0
		var w := (size.x - 40 - gap * (n - 1)) / n
		return Rect2(20 + i * (w + gap), size.y - h - 34 - low_, w, h)
	var w := minf(size.x * 0.21, 330.0)
	var h := 210.0
	if n == 1:
		return Rect2(size.x - w - 34, size.y - h - 34, w, h)
	if n == 2:
		return Rect2(34 if i == 0 else size.x - w - 34, size.y - h - 34, w, h)
	if n > 3:
		# Vier und mehr: eine Reihe am unteren Rand
		w = minf(size.x * 0.15, 240.0)
		return Rect2(size.x / 2 + (i - n / 2.0) * (w + 18) + 9, size.y - 160 - 22, w, 160)
	# Drei: links eine, rechts zwei übereinander
	return Rect2(34 if i == 0 else size.x - w - 34, size.y - h - 34 - (h + 20 if i == 2 else 0.0), w, h)

## Gehört diese Berührung einer Taste?
func touch(finger: int, at: Vector2, on: bool) -> bool:
	if not on:
		for i: int in held.keys():
			if held[i] == finger:
				_free(i)
				return true
		return false
	for i in list.size():
		if rect(i).grow(16).has_point(at):
			_press(i, finger)
			return true
	return false

## Das Bild muss die Liste behalten: Was nur beim Zeichnen geladen wird, ist gleich danach wieder weg, und man sieht Weiß
static func _pic(icon: String) -> Texture2D:
	return null if icon == "" or ARROWS.has(icon) else load("res://art/bild/%s" % icon)

func _press(i: int, by_: int) -> void:
	if held.has(i):
		return
	held[i] = by_
	Sfx.buzz(12, 0.4)
	pressed.emit(i)

func _free(i: int) -> void:
	if held.erase(i):
		released.emit(i)

func _process(dt: float) -> void:
	if not visible:
		return
	for i in mini(list.size(), KEYS.size()):
		var on: bool = KEYS[i].any(func(k: int) -> bool: return Input.is_physical_key_pressed(k)) or (list.size() == 1 and Input.is_physical_key_pressed(KEY_SPACE))
		if on:
			_press(i, -1)
		elif held.get(i) == -1:
			_free(i)
	for i in list.size():
		list[i].sink = move_toward(list[i].sink, 1.0 if held.has(i) else 0.0, dt * 12)
	queue_redraw()

func _draw() -> void:
	for i in list.size():
		var b: Dictionary = list[i]
		var r := rect(i)
		var c: Color = LOOKS[b.look]
		if b.off:
			c = c.lerp(Color("b9adb8"), 0.75)
		var box := Ui.box(c, 40, 6, 0)
		box.shadow_size = 0
		draw_style_box(Ui.box(Color(0, 0, 0, 0.32), 40, 0, 0), Rect2(r.position + Vector2(0, 12), r.size))
		var at := Rect2(r.position + Vector2(0, 9.0 * b.sink), r.size)
		draw_style_box(box, at)
		if b.fill < 1.0:
			var f := Ui.box(Color(Kit.INK, 0.28), 34, 0, 0)
			var h: float = (at.size.y - 12) * (1.0 - b.fill)
			draw_style_box(f, Rect2(at.position + Vector2(6, 6), Vector2(at.size.x - 12, h)))
		var dark := c.get_luminance() > 0.5
		var ink := Kit.INK if dark else Color.WHITE
		var mid := at.get_center()
		var y := mid.y + 17
		if b.icon != "" or b.lights >= 0:
			y = mid.y + 62
		if ARROWS.has(b.icon):
			var a: float = ARROWS[b.icon]
			var p := PackedVector2Array()
			for q: Vector2 in [Vector2(0, -36), Vector2(40, 4), Vector2(16, 4), Vector2(16, 36), Vector2(-16, 36), Vector2(-16, 4), Vector2(-40, 4)]:
				p.append(mid + Vector2(0, -40) + q.rotated(a))
			draw_colored_polygon(p, ink)
		elif b.icon != "":
			draw_texture_rect(b.pic, Rect2(mid + Vector2(-42, -72), Vector2(84, 84)), false, ink if b.icon.ends_with(".svg") and not b.icon.begins_with("b_") else Color.WHITE)
		if b.lights >= 0:
			for k in 3:
				var p := mid + Vector2((k - 1) * 58, -40)
				draw_circle(p, 23, Kit.INK)
				draw_circle(p, 17, (Color("ffe08a") if k < b.lights else Color("6d6880")))
		_text(b.label, Vector2(mid.x, y), 46 if b.label.length() < 11 else 36, ink, not dark, at.size.x - 24)
		if b.note != "":
			_text(b.note, Vector2(mid.x, at.end.y - 20), 27, ink, false, at.size.x - 20)

func _text(t: String, at: Vector2, px: int, c: Color, edge: bool, most: float) -> void:
	var w := Ui.head.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
	if w > most:
		px = int(px * most / w)
		w = most
	if edge:
		draw_string_outline(Ui.head, at - Vector2(w / 2, 0), t, HORIZONTAL_ALIGNMENT_LEFT, -1, px, 12, Kit.INK)
	draw_string(Ui.head, at - Vector2(w / 2, 0), t, HORIZONTAL_ALIGNMENT_LEFT, -1, px, c)
