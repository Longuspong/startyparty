class_name CodeSeite
extends Seite
## Vier Buchstaben mit eigenen großen Tasten: So geht es auf Handy, iPhone und Fernseher gleich.

var _so_far := ""
var _show: Label

func _ready() -> void:
	setup(60)
	hero.add_child(Ui.big_title("Mitspielen", 84))
	body.add_child(Ui.space())
	var l := sheet(body, 12)
	l.add_child(Ui.centered(Ui.label("Der Code steht beim Gastgeber auf dem Bildschirm.", 28 if not wide else 25, false, Ui.SOFT)))
	_show = Ui.centered(Ui.label("", 104 if not wide else 80, true))
	l.add_child(_show)
	for r in 4:
		var row := []
		for c: String in Raum.LETTERS.substr(r * 6, 6).split(""):
			var b := Ui.button(c, Kit.SUN, func() -> void: _type(c), 44)
			b.custom_minimum_size.y = 104 if not wide else 84
			row.append(b)
		l.add_child(Ui.row(row, 8, true))
	body.add_child(Ui.space())
	foot.add_child(Ui.row([Ui.button("Zurück", Kit.CREAM, main.menu, 34), Ui.button("Löschen", Color("ff8fab"), func() -> void:
		_so_far = _so_far.left(-1)
		_draw_code(), 34)], 14, true))
	_draw_code()

func _type(c: String) -> void:
	_so_far += c
	_draw_code()
	if _so_far.length() == 4:
		main.wait("Verbinde mit %s …" % _so_far)
		Party.join(_so_far)

func _draw_code() -> void:
	_show.text = "  ".join(Array((_so_far + "____").left(4).split("")))

func back() -> bool:
	main.menu()
	return true

## Mit der Tastatur am Laptop
func _unhandled_key_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		if e.keycode == KEY_BACKSPACE:
			_so_far = _so_far.left(-1)
			_draw_code()
		else:
			var c := Raum.clean(char(e.unicode).to_upper())
			if c.length() == 1 and _so_far.length() < 4:
				_type(c)
