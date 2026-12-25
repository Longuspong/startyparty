class_name Rad
extends Control
## Glücksrad als Fenster: Namen rollen durch und bleiben beim gezogenen stehen. Das Klackern wird immer langsamer.

signal stopped
var list: Array = []
var sec := 3.0
var delay := 0.0
var done := false
var _t := 0.0
var _last := 0

func _init(chosen: String, items: Array, sec_: float, delay_ := 0.2, still := false) -> void:
	custom_minimum_size = Vector2(460, 84)
	clip_contents = true
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	sec = sec_
	delay = delay_
	done = still
	if still:
		list = [chosen]
		return
	list = ["?"]
	for c in maxi(2, ceili(24.0 / maxi(1, items.size()))):
		var k := items.duplicate()
		k.shuffle()
		list.append_array(k)
	list = list.slice(0, 30)
	list.append(chosen)

func _process(dt: float) -> void:
	if done or not is_visible_in_tree():
		return
	_t += dt
	var u := clampf((_t - delay) / sec, 0, 1)
	var n := int(_pos())
	if n != _last:
		_last = n
		Sfx.play("tap", 0.35)
	queue_redraw()
	if u >= 1:
		done = true
		Sfx.play("go", 0.6)
		stopped.emit()

func _pos() -> float:
	return (1 - pow(1 - clampf((_t - delay) / sec, 0, 1), 3.2)) * (list.size() - 1)

func _draw() -> void:
	var b := Ui.box(Color("fff3d1") if not done else Kit.SUN, 20, 4, 0, 10)
	b.shadow_size = 0
	draw_style_box(b, Rect2(Vector2.ZERO, size))
	var pos := float(list.size() - 1) if done else _pos()
	var base := floori(pos)
	for k in [0, 1]:
		if base + k >= list.size():
			continue
		var text: String = list[base + k]
		var fs := 40
		while fs > 20 and Ui.head.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x > size.x - 30:
			fs -= 2
		var w := Ui.head.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		draw_string(Ui.head, Vector2((size.x - w) / 2, size.y / 2 + fs * 0.35 + (k - (pos - base)) * size.y), text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Kit.INK)
