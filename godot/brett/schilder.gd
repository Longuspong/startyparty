class_name Schilder
extends Control
## Schilder über Feldern und Figuren: Zahlen, „Pssst …“, „+3“. Sie hängen in der 3D-Welt, gezeichnet werden sie auf der
## Oberfläche: immer scharf, nie verdeckt, und die Schrift kostet nichts extra.

const SIZE := 64
var cam: Camera3D
## Name -> { text, at, size (Höhe in der Welt), bg, k (Größe 0 bis 1), show }
var _all := {}
var _float: Array[Dictionary] = []
var _boxes := {}
## Nur Schwebetexte zeigen: Gerade geht es um eine Figur, da stören die Zahlen über den Feldern
var quiet := false
var _t := 0.0

func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)

func put(key: String, text: String, at: Vector3, size_ := 0.7, bg := Color.WHITE, k := 1.0) -> void:
	_all[key] = {text = text, at = at, size = size_, bg = bg, k = k}

func drop(key: String) -> void:
	_all.erase(key)

func clear() -> void:
	_all.clear()
	_float.clear()

## Schwebender Text ohne Kasten: steigt auf und verblasst
func say(text: String, at: Vector3, c: Color) -> void:
	_float.append({text = text, at = at, c = c, t = 0.0})

func frame(dt: float) -> void:
	_t += dt
	for f in _float:
		f.t += dt
	_float = _float.filter(func(f: Dictionary) -> bool: return f.t < 1.7)
	queue_redraw()

func _box(bg: Color) -> StyleBoxFlat:
	if not _boxes.has(bg):
		var b := StyleBoxFlat.new()
		b.bg_color = bg
		b.set_corner_radius_all(24)
		b.set_border_width_all(6)
		b.border_color = Kit.INK
		b.shadow_color = Color(0, 0, 0, 0.25)
		b.shadow_size = 1
		b.shadow_offset = Vector2(0, 7)
		_boxes[bg] = b
	return _boxes[bg]

func _draw() -> void:
	if not cam or not cam.is_inside_tree():
		return
	var f := Ui.head
	var o := cam.global_position
	var fwd := -cam.global_basis.z
	var one := cam.unproject_position(o + fwd * 10 + cam.global_basis.y) - cam.unproject_position(o + fwd * 10)
	# So viele Punkte ist eine Einheit in Entfernung 1 hoch
	var unit := one.length() * 10
	for s: Dictionary in _all.values() if not quiet else []:
		var z: float = (s.at - o).dot(fwd)
		if z < 0.6 or s.k < 0.02:
			continue
		var h: float = s.size * unit / z * s.k
		var p := cam.unproject_position(s.at)
		var w := f.get_string_size(s.text, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE).x + SIZE * 0.9
		var k := h / (SIZE * 1.5)
		# Am Rand ganz lesbar bleiben, solange die Stelle selbst zu sehen ist
		if p.x > 0 and p.x < size.x:
			p.x = clampf(p.x, minf(size.x / 2, w * k / 2 + 10), maxf(size.x / 2, size.x - w * k / 2 - 10))
		draw_set_transform(p, 0, Vector2(k, k))
		draw_style_box(_box(s.bg), Rect2(-w / 2, -SIZE * 0.75, w, SIZE * 1.5))
		draw_string(f, Vector2(-w / 2 + SIZE * 0.45, SIZE * 0.36), s.text, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE, Kit.INK if s.bg.get_luminance() > 0.35 else Color.WHITE)
	for q in _float:
		var z: float = (q.at - o).dot(fwd)
		if z < 0.6:
			continue
		var u: float = q.t / 1.7
		var p := cam.unproject_position(q.at) - Vector2(0, 90 * (1 - (1 - u) * (1 - u)))
		var k := 1.05 * minf(1, q.t / 0.14) * (1 + 0.25 * maxf(0, 1 - q.t / 0.3))
		var a := clampf((1 - u) * 3, 0, 1)
		var w := f.get_string_size(q.text, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE).x
		# Nie breiter als der Bildschirm und nie über den Rand hinaus
		k *= minf(1, (size.x - 60) / (w * 1.3))
		if p.x > 0 and p.x < size.x:
			p.x = clampf(p.x, w * k / 2 + 20, size.x - w * k / 2 - 20)
			if p.y > -SIZE and p.y < size.y:
				p.y = maxf(p.y, SIZE * 1.6)
		draw_set_transform(p, 0, Vector2(k, k))
		draw_string_outline(f, Vector2(-w / 2, 0), q.text, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE, 18, Color(Kit.INK, a))
		draw_string(f, Vector2(-w / 2, 0), q.text, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE, Color(q.c, a))
	draw_set_transform(Vector2.ZERO)
