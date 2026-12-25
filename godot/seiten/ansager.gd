class_name Ansager
extends HBoxContainer
## Mister Konfetti auf dem Brett. Ansagen (was gerade passiert) bleiben stehen, solange es passiert. Sprüche verschwinden von selbst.

var fig: Mister
var bub := Ui.Bubble.new(27)
var _key := ""
var _until := 0.0
var _last := -99.0
var _t := 0.0

func _init() -> void:
	add_theme_constant_override("separation", 14)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	fig = Mister.new(Vector2(176, 200))
	fig.size_flags_vertical = Control.SIZE_SHRINK_END
	add_child(fig)
	bub.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bub.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	add_child(bub)
	bub.gui_input.connect(func(e: InputEvent) -> void:
		if e is InputEventMouseButton and e.pressed and not fig.finish() and _key == "":
			_hide())
	visible = false

func _show(title: String, text: String, tone: String, mood: String, pose: String) -> void:
	bub.title.text = title
	bub.title.visible = title != ""
	bub.text.visible = text != ""
	var c: Color = Ui.TONES.get(tone, Color.WHITE)
	bub.add_theme_stylebox_override("panel", Ui.box(Color.WHITE.lerp(c, 0.2) if tone != "" else Color.WHITE, 28, 5, 6, 22))
	if not visible:
		visible = true
		modulate.a = 0
		create_tween().tween_property(self, "modulate:a", 1.0, 0.18)
	fig.set_mood(mood, pose)
	if text != "":
		fig.say(bub.text, text)
	else:
		fig.hush()

## Ansage: bleibt, bis eine andere kommt oder {}
func fact(f: Dictionary, key := "") -> void:
	if f.size() and key == "":
		key = f.title + f.get("text", "")
	if key == _key:
		return
	_key = key
	_until = 0
	if f.size():
		_show(f.title, f.get("text", ""), f.get("tone", "sun"), f.get("mood", "talk"), f.get("pose", "show"))
	else:
		_hide()

## Spruch, wenn gerade keine Ansage steht. Nicht zu oft, und je nach Einstellung seltener oder gar nicht
func quip(o: String, sd: int, name_ := "") -> void:
	var rare := Mister.rare(o)
	if _key != "" or Mister.talk == "stumm" or (Mister.talk == "wenig" and not rare) or (not rare and _t - _last < 7):
		return
	var l := Mister.pick(o, sd, name_)
	if not l.size():
		return
	_last = _t
	_show("", l.text, "", l.mood, l.pose)
	_until = _t + 2.6 + l.text.length() * 0.07

func _hide() -> void:
	_key = ""
	_until = 0
	visible = false
	fig.hush()

func _process(dt: float) -> void:
	_t += dt
	if _until > 0 and _t > _until:
		_hide()
