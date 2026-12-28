class_name Hutzug
extends Control
## Mister Konfetti zieht ein Minispiel aus dem Hut: Er dreht sich um, wühlt, wirft falsche Spiele über die Schulter
## und kommt mit dem richtigen wieder herum. Erst dann redet er, und das Spiel springt aus dem Hut (die Karte landet dort,
## wo die Blase stand). go() startet, drawn kommt, wenn das Spiel zu sehen ist.

signal drawn
const TURN := 0.55
const THROW := 0.5
const FLY := 1.05
## Nach dem letzten Wort bleibt noch Zeit zum Lesen
const READ := 0.7
var mk: Mister
var bub: Ui.Bubble
var _def := {}
var _line := ""
var _wrong: Array = []
var _cards: Array[Karte] = []
var _prize: Karte
var _t := -INF
var _step := 0

func _init(def: Dictionary, wrong: Array, line: String) -> void:
	_def = def
	_line = line
	_wrong = wrong.slice(0, 3)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	mk = Mister.new(Vector2(500, 565))
	mk.set_mood("sly", "show")
	bub = Ui.Bubble.new(34, "down")
	bub.text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	for id: String in _wrong:
		var c := Karte.new("game_" + id, "", 250)
		c.visible = false
		_cards.append(c)
		add_child(c)
	add_child(bub)
	add_child(mk)
	_prize = Karte.new("game_" + def.id, def.name, 440)
	_prize.visible = false
	add_child(_prize)
	# Der Platz ist von Anfang an da
	bub.text.text = line
	bub.modulate.a = 0
	resized.connect(_fit)

func _fit() -> void:
	var h := minf(minf(760, size.x * 1.1), size.y * 0.8)
	mk.custom_minimum_size = Vector2(h * 0.885, h)
	mk.size = mk.custom_minimum_size
	mk.position = Vector2((size.x - mk.size.x) / 2, size.y - h)
	bub.size.x = minf(size.x - 20, 600)
	bub.reset_size()
	bub.custom_minimum_size.x = minf(size.x - 20, 600)
	bub.position = Vector2((size.x - bub.custom_minimum_size.x) / 2, maxf(0, mk.position.y - 110))

func go(delay: float) -> void:
	_t = -delay

## Ab go(): wann er fertig gewühlt hat
static func _found(wrong: int) -> float:
	return TURN + 0.5 + wrong * THROW

## Ab go(): wann das Spiel aus dem Hut springt. So lange muss die Partie mindestens warten (Partie.T.wheel)
static func out(wrong: int, line: String) -> float:
	return _found(wrong) + 0.6 + line.length() * Mister.TEMPO + READ

func _process(dt: float) -> void:
	if _t == -INF:
		return
	_t += dt
	var back := _found(_wrong.size())
	var show_ := out(_wrong.size(), _line)
	match _step:
		0:
			if _t > 0:
				_next()
				mk.away = true
				mk.hat_off = true
				mk.set_mood("sly", "hat")
				Sfx.play("whoosh", 0.7)
		1:
			if _t > TURN:
				_next()
				mk.dig = true
				Sfx.play("rattle", 0.6)
		2:
			if _t > back:
				# Hab dich!
				_next()
				mk.dig = false
				mk.hop()
				Sfx.play("item")
		3:
			if _t > back + 0.35:
				_next()
				mk.away = false
				mk.set_mood("sly", "hat")
				Sfx.play("whoosh", 0.7)
		4:
			if _t > back + 0.6:
				# Jetzt sieht er uns wieder an
				_next()
				bub.modulate.a = 1
				mk.say(bub.text, _line)
		5:
			if _t > show_:
				_next()
				mk.finish()
				mk.set_mood("laugh", "hat")
				bub.visible = false
				_prize.visible = true
				Sfx.play("go", 0.6)
				Ui.confetti(self, _mouth(), 46, 700)
		6:
			if _t > show_ + 0.5:
				_next()
				drawn.emit()
	for i in _cards.size():
		_throw(_cards[i], _t - TURN - 0.25 - i * THROW, i)
	if _prize.visible:
		var u := clampf((_t - show_) / 0.5, 0, 1)
		var up := Tween.interpolate_value(0.0, 1.0, u, 1.0, Tween.TRANS_BACK, Tween.EASE_OUT) as float
		# Am Ende steht das Spiel groß über ihm
		var top := Vector2(size.x / 2, maxf(_prize.size.y / 2 + 8, mk.position.y - _prize.size.y / 2 + mk.size.y * 0.26))
		_prize.put(_mouth().lerp(top, up), 0.2 + 0.8 * up, (1 - u) * 0.5 + sin(_t * 1.6) * 0.012)

func _next() -> void:
	_step += 1

## Die Öffnung vom Hut
func _mouth() -> Vector2:
	return mk.position + mk.spot(Vector3(0, 0.75, 1.1))

## Hinter ihm hoch, über die Schulter und vor ihm herunter
func _throw(c: Karte, t: float, i: int) -> void:
	c.visible = t > 0 and t < FLY
	if not c.visible:
		if t >= FLY and c.get_index() > mk.get_index():
			move_child(c, 0)
		return
	var side := -1.0 if i % 2 else 1.0
	var u := t / FLY
	if u < 0.1 and not c.has_meta("los"):
		c.set_meta("los", true)
		Sfx.play("whoosh", 0.5, 1.1 + i * 0.12)
	if u > 0.36 and c.get_index() < mk.get_index():
		# Über der Schulter kommt die Karte nach vorn
		move_child(c, _prize.get_index() - 1)
	var from := mk.position + mk.spot(Vector3(0, 0.9, 0))
	var x := from.x + side * (40 + u * size.x * 0.42)
	var y := from.y - 4 * u * (0.95 - u) * mk.size.y * 0.72 + u * u * mk.size.y * 0.35
	c.put(Vector2(x, y), 0.55 + u * 0.75, side * (0.3 + u * 5.0))
	c.modulate.a = clampf((1 - u) * 6, 0, 1)

## Spielkarte mit Bild, auf Wunsch mit Namen darunter
class Karte extends Control:
	var _pic: Texture2D
	var _name := ""
	func _init(pic: String, name_: String, wide: float) -> void:
		_pic = Ui.pic(pic, 10).texture
		_name = name_
		size = Vector2(wide, wide * 0.62 + (80 if name_ != "" else 0))
		pivot_offset = size / 2
		mouse_filter = Control.MOUSE_FILTER_IGNORE
	func put(at: Vector2, s: float, a: float) -> void:
		position = at - size / 2
		scale = Vector2.ONE * s
		rotation = a
	func _draw() -> void:
		draw_style_box(Ui.box(Kit.CREAM, 26, 5, 9, 0), Rect2(Vector2.ZERO, size))
		var r := Rect2(12, 12, size.x - 24, (size.x - 24) * _pic.get_height() / _pic.get_width())
		draw_texture_rect(_pic, r, false)
		draw_rect(r, Kit.INK, false, 4)
		if _name != "":
			var fs := 50
			while fs > 24 and Ui.head.get_string_size(_name, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x > size.x - 40:
				fs -= 2
			draw_string(Ui.head, Vector2(0, size.y - 28), _name, HORIZONTAL_ALIGNMENT_CENTER, size.x, fs, Kit.INK)
