class_name Zuschauen
extends Control
## Der Fernseher (und wer gerade nicht dran oder schon fertig ist) sieht alle Spieler nebeneinander.

var wins: Array[Fenster] = []
var _tops: Array[Label] = []

func _init(which: String, who: Array, top: float) -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	offset_top = top
	var back := ColorRect.new()
	back.color = Color("3d2466")
	back.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(Ui.fill(back, 0, -top))
	for id: int in who:
		var w := Fenster.new(which, id)
		wins.append(w)
		add_child(w)
		var l := Ui.chip(Net.animal(id)[1], Kit.COLORS[Net.players[id].char], 32)
		var t: Label = l.get_node("T")
		t.add_theme_color_override("font_color", Color.WHITE if Kit.COLORS[Net.players[id].char].get_luminance() < 0.45 else Kit.INK)
		add_child(l)
		l.set_meta("win", w)
		_tops.append(t)
	resized.connect(_lay)

func _ready() -> void:
	_lay()
	# Die große Szene dahinter sieht niemand
	get_viewport().disable_3d = true

func _exit_tree() -> void:
	get_viewport().disable_3d = false

func _lay() -> void:
	var n := wins.size()
	var across := size.x > size.y
	var cols := n if across else (1 if n < 2 else 2) if n > 2 else 1
	var rows := ceili(n / float(cols))
	var cell := Vector2(size.x / cols, size.y / rows)
	for i in n:
		wins[i].position = Vector2(i % cols, i / cols) * cell + Vector2(4, 4)
		wins[i].size = cell - Vector2(8, 8)
		var chip: Control = _tops[i].get_parent()
		chip.position = wins[i].position + Vector2(14, 14)

func frame(dt: float, t: float) -> void:
	for w in wins:
		w.frame(dt, t)
	for i in wins.size():
		_tops[i].text = "%s  %s" % [Net.animal(wins[i].id)[1], wins[i].game.points().get(wins[i].id, "")]
