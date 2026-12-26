class_name Ansage
extends Seite
## Ein Minispiel steht an: Mister Konfetti zieht es aus dem Hut, dann kommt das Regelblatt mit dem Titelbild.
## Die Szene baut sich verdeckt dahinter auf.
## Los geht es erst, wenn alle „Bereit“ getippt haben oder der Gastgeber sichtbar drängelt.

var key := ""
var mk: Mister
var bub: Ui.Bubble
var _draw_: Control
var _t := 0.0
var _reveal := INF
var _armed := INF
var _teams: Array[Container] = []
var _btns: VBoxContainer
var _rush: Control
var _rush_bar: ProgressBar
var _rush_at := 0.0
var _last := ""
var _ph := {}
var _pic: TextureRect
var _line: ColorRect

## Diese Ziehung war schon zu sehen. Nach dem Üben und beim Drehen des Handys geht es gleich mit den Regeln weiter
static var _seen := ""

const TILE := Color("bfe6fa")

static func key_of(ph: Dictionary) -> String:
	return str([ph.game, ph.teams, ph.get("duel"), ph.get("trophy"), ph.pool])

func _ready() -> void:
	_ph = Party.s.phase
	key = key_of(_ph)
	setup(20, 1480.0, 0.5)
	var modes: Array = _ph.get("modes", [])
	if _seen != _mine() and (_ph.pool.size() > 1 or modes.size() > 1):
		_wheels(modes)
	else:
		_rules()
	update()

func _mine() -> String:
	return "%s %s" % [Party.mg.get("seed", 0), key]

## Noch zieht Mister Konfetti: So lange darf auch die Musik das Spiel nicht verraten
func secret() -> bool:
	return _draw_ != null

func _cat() -> String:
	if _ph.get("duel"):
		return "Duell um %s" % ("einen Pokal" if _ph.get("trophy") else "%d Konfetti" % _ph.duel)
	return _ph.get("mode", Partie.mode_label(Spiele.cat_of(_ph.teams, Spiele.count(_ph.teams)), Spiele.count(_ph.teams), Party.s.settings.mode == "teams"))

func _team_row() -> Container:
	var h := Ui.row([], 14)
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	_teams.append(h)
	return h

# ---------- Ziehung ----------

func _wheels(modes: Array) -> void:
	_draw_ = Ui.fill(Control.new())
	add_child(_draw_)
	move_child(_draw_, 0)
	_draw_.add_child(Ui.fill(Buehne.new()))
	var def := Spiele.by_id(_ph.game)
	hero.add_child(Ui.big_title("Duell!" if _ph.get("duel") else "Was spielen wir?", 80))
	var spin_mode := modes.size() > 1
	var l := sheet(hero, 12)
	if spin_mode:
		l.add_child(Rad.new(_ph.mode, modes, 2.4, 0.15))
	else:
		l.add_child(Ui.centered(Ui.one_line(_cat(), 40, true)))
	var teams := _team_row()
	teams.modulate.a = 0.0 if spin_mode else 1.0
	l.add_child(teams)
	if wide:
		hero.add_child(Ui.space())
	# Erst steht fest, wer mit wem spielt, dann greift er in den Hut
	var wrong: Array = _ph.pool.filter(func(id: String) -> bool: return id != def.id)
	var hut := Hutzug.new(def, wrong, Mister.pick("duel" if _ph.get("duel") else "draw", seed_of(_ph.game)).get("text", "Ich greife in den Hut …"))
	hut.size_flags_vertical = Control.SIZE_EXPAND_FILL
	hut.custom_minimum_size.y = 700 if not wide else 460
	body.add_child(hut)
	mk = hut.mk
	# Was er wegwirft, darf über den Rand hinausfliegen
	scroll.clip_contents = false
	if spin_mode:
		l.get_child(0).stopped.connect(func() -> void:
			teams.modulate.a = 1
			hut.go(0.5))
	else:
		hut.go(0.6)
	var show_ := Ui.button("Zeig her!", Kit.SUN, _rules, 46)
	show_.custom_minimum_size.y = 118
	show_.modulate.a = 0
	show_.disabled = true
	foot.add_child(show_)
	hut.drawn.connect(func() -> void:
		show_.disabled = false
		show_.modulate.a = 1.0 if Party.me != "" else 0.0
		_reveal = _t + 2.4)

# ---------- Regeln ----------

func _rules() -> void:
	_reveal = INF
	_seen = _mine()
	scroll.clip_contents = true
	if _draw_:
		var d := _draw_
		var tw := create_tween()
		tw.tween_property(d, "modulate:a", 0.0, 0.3)
		tw.tween_callback(d.queue_free)
		_draw_ = null
	_teams = []
	wipe(body)
	wipe(hero)
	wipe(foot)
	_last = ""
	_armed = _t + 0.6
	var def := Spiele.by_id(_ph.game)
	_sheet_of(def)
	var name_ := Ui.label(def.name, 66)
	name_.add_theme_font_override("font", Ui.head)
	name_.add_theme_constant_override("line_spacing", -10)
	if wide:
		# Oben rechts sitzt der Menüknopf
		var m := MarginContainer.new()
		m.add_theme_constant_override("margin_right", 100)
		m.add_child(name_)
		body.add_child(m)
		body.alignment = BoxContainer.ALIGNMENT_CENTER
	else:
		body.add_child(name_)
	body.add_theme_constant_override("separation", 14)
	for q: Array in Mister.texts().steps.get(def.id, []):
		body.add_child(_step(q[0], q[1]))
	var more := Ui.label("%s\n\nSteuerung: %s" % [def.rules, def.controls], 28, false, Ui.SOFT)
	more.visible = false
	body.add_child(_link("Genauer erklärt", func() -> void:
		more.visible = not more.visible
		if more.visible:
			for k in 2:
				await get_tree().process_frame
			scroll.ensure_control_visible(more)))
	body.add_child(more)
	if wide:
		hero.alignment = BoxContainer.ALIGNMENT_END
	var w := talker(hero if wide else foot, 190.0 if not wide else 220.0, 29)
	mk = w[0]
	bub = w[1]
	mk.set_mood("talk", "show")
	mk.say(bub.text, Mister.quip(def.id, seed_of(def.id)))
	foot.add_child(_team_row())
	_btns = Ui.col(12)
	foot.add_child(_btns)
	update()
	_fit()

## Das Blatt: Bild randlos oben (quer links), darauf der Modus. Es deckt die Szene ganz zu
func _sheet_of(def: Dictionary) -> void:
	var back := Ui.fill(Control.new())
	back.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(back)
	move_child(back, 0)
	var paper := ColorRect.new()
	paper.color = Kit.CREAM
	paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	back.add_child(Ui.fill(paper))
	_pic = Ui.pic("game_" + def.id, 0)
	_pic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_pic.clip_contents = true
	back.add_child(_pic)
	_line = ColorRect.new()
	_line.color = Kit.INK
	_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	back.add_child(_line)
	var cat := Ui.pill(_cat())
	cat.position = Vector2(28 + main.side_, main.top_ + 22)
	back.add_child(cat)
	var menu := Ui.button("", Kit.CREAM, func() -> void: main.open_menu(), 40)
	menu.icon = load("res://art/bild/z_menu.svg")
	menu.custom_minimum_size = Vector2(84, 76)
	menu.expand_icon = true
	menu.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	# Über dem Inhalt, damit nichts davor liegt
	add_child(menu)
	menu.position = Vector2(view.x - 28 - main.side_ - 84, main.top_ + 18)
	if wide:
		var half := roundf(view.x / 2)
		_place(Rect2(0, 0, half, view.y))
		_pad.add_theme_constant_override("margin_left", int(28 + main.side_))
		_pad.add_theme_constant_override("margin_right", int(48 + main.side_))
		# Links steht nur Mister Konfetti vor dem Bild, rechts beginnt das Blatt
		hero.custom_minimum_size.x = half - 28 - main.side_ - 48
		hero.size_flags_horizontal = Control.SIZE_FILL
		hero.get_parent().add_theme_constant_override("separation", 96)
	else:
		_place(Rect2(0, 0, view.x, _tall()))

func _tall() -> float:
	return maxf(roundf(view.x * 0.606), main.top_ + 370)

func _place(r: Rect2) -> void:
	_pic.position = r.position
	_pic.size = r.size
	_line.position = Vector2(r.end.x, 0) if wide else Vector2(0, r.end.y)
	_line.size = Vector2(5, r.size.y) if wide else Vector2(r.size.x, 5)
	if not wide:
		_pad.add_theme_constant_override("margin_top", int(r.end.y) + 24)

## Wird es unten eng, gibt das Bild nach. Erst nach dem Auslegen ist bekannt, wie hoch die umbrochenen Texte sind
func _fit() -> void:
	if wide or not _pic:
		return
	for k in 2:
		await get_tree().process_frame
	if not is_inside_tree() or not is_instance_valid(_pic):
		return
	var need := body.get_combined_minimum_size().y + foot.get_combined_minimum_size().y + 18 + 24
	_place(Rect2(0, 0, view.x, clampf(view.y - main.low_ - 26 - need, main.top_ + 150, _tall())))

## Ein Schritt der Anleitung: Karte mit Zeichen und kurzem Satz
func _step(sign_: String, text: String) -> Control:
	var p := PanelContainer.new()
	var b := Ui.box(Color.WHITE, 30, 5, 0, 10)
	b.shadow_size = 0
	b.content_margin_right = 22
	b.content_margin_top = 9
	b.content_margin_bottom = 9
	p.add_theme_stylebox_override("panel", b)
	p.mouse_filter = Control.MOUSE_FILTER_PASS
	var tile := PanelContainer.new()
	var tb := StyleBoxFlat.new()
	tb.bg_color = TILE
	tb.set_corner_radius_all(20)
	tb.set_content_margin_all(8)
	tile.add_theme_stylebox_override("panel", tb)
	tile.custom_minimum_size = Vector2(94, 78)
	tile.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	tile.mouse_filter = Control.MOUSE_FILTER_IGNORE
	tile.add_child(Ui.pic("r_" + sign_, 58))
	var t := Ui.label(text, 30)
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	t.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	p.add_child(Ui.row([tile, t], 18))
	return p

## Unterstrichener Text zum Antippen
func _link(text: String, do: Callable) -> Button:
	var b := Ui.button(text, Kit.CREAM, do, 28)
	b.add_theme_font_override("font", Ui.body)
	for k: String in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
		b.add_theme_color_override(k, Ui.SOFT)
	var flat := StyleBoxEmpty.new()
	flat.set_content_margin_all(6)
	for k: String in ["normal", "hover", "pressed"]:
		b.add_theme_stylebox_override(k, flat)
	b.custom_minimum_size = Vector2(0, 58)
	b.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	b.draw.connect(func() -> void: b.draw_line(Vector2(6, b.size.y - 9), Vector2(b.size.x - 6, b.size.y - 9), Ui.SOFT, 3.0))
	return b

## Wer gegen wen, mit Häkchen, sobald jemand bereit ist. „Ü“ heißt: übt noch
func _heads() -> void:
	var ffa: bool = _ph.teams.all(func(t: Array) -> bool: return t.size() == 1)
	for h in _teams:
		if not is_instance_valid(h):
			continue
		wipe(h)
		for i in _ph.teams.size():
			if i:
				var vs := Ui.one_line("VS", 38, true, Color.WHITE)
				vs.add_theme_color_override("font_outline_color", Kit.INK)
				vs.add_theme_constant_override("outline_size", 12)
				h.add_child(vs)
			var side := PanelContainer.new()
			var bx := Ui.box(Kit.CREAM.lerp(Spielbrett.TEAM[mini(i, 1)], 0.45), 60, 5, 0, 7)
			bx.shadow_size = 0
			bx.set_content_margin_all(7)
			side.add_theme_stylebox_override("panel", StyleBoxEmpty.new() if ffa else bx)
			side.mouse_filter = Control.MOUSE_FILTER_IGNORE
			side.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			var l := Ui.row([], 8)
			side.add_child(l)
			for id: String in _ph.teams[i]:
				l.add_child(_head(Party.s.players[id].char, id in _ph.get("ready", []), id in _ph.get("practicing", [])))
			h.add_child(side)

func _head(char_: String, ok: bool, drill: bool) -> Control:
	var c := Control.new()
	c.custom_minimum_size = Vector2(82, 82)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ring := Panel.new()
	var rb := Ui.box(Kit.COLORS[Net.char_index(char_)].lerp(Color.WHITE, 0.62), 41, 4, 0, 0)
	rb.shadow_size = 0
	ring.add_theme_stylebox_override("panel", rb)
	ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	c.add_child(Ui.fill(ring))
	c.add_child(Ui.fill(Ui.pic("head_" + char_, 0), 9, 9, 9, 9))
	if ok or drill:
		var dot := Panel.new()
		var db := Ui.box(Color("1f9a5c") if ok else Color("3a86ff"), 20, 3, 0, 0)
		db.shadow_size = 0
		dot.add_theme_stylebox_override("panel", db)
		dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
		dot.position = Vector2(50, 48)
		dot.size = Vector2(39, 39)
		if ok:
			dot.add_child(Ui.fill(Ui.pic("z_check", 0), 6, 6, 6, 6))
		else:
			var u := Ui.centered(Ui.one_line("Ü", 25, true, Color.WHITE))
			u.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
			dot.add_child(Ui.fill(u))
		c.add_child(dot)
	return c

func update() -> void:
	if Party.s.phase.k != "mgIntro":
		return
	_ph = Party.s.phase
	_heads()
	if not is_instance_valid(_btns):
		return
	var me := Party.me
	var in_: bool = me != "" and me in Spiele.flat(_ph.teams)
	var ready_: bool = me in _ph.ready
	var late: Array = Spiele.flat(_ph.teams).filter(func(i: String) -> bool: return i not in _ph.ready and not Party.s.players[i].bot)
	var now_ := str([in_, ready_, late, _ph.get("hurry")])
	if now_ == _last:
		return
	_last = now_
	wipe(_btns)
	_rush_bar = null
	if _ph.get("hurry", "") == "on":
		if _rush_at == 0:
			_rush_at = _t
		var r := sheet(_btns, 6)
		r.add_child(Ui.centered(Ui.one_line("Der Gastgeber drängelt!", 28, true, Color("c0392b"))))
		_rush_bar = Ui.bar(Color("ef476f"))
		r.add_child(_rush_bar)
	else:
		_rush_at = 0
	var row := []
	if in_:
		var p := Ui.button("Üben", Kit.CREAM, main.practice, 36)
		p.custom_minimum_size = Vector2(190, 118)
		row.append(p)
	if in_ and not ready_:
		var b := Ui.button("Bereit!", Ui.GREEN, func() -> void:
			# Kurz nach dem Auftauchen zählt noch kein Tipp, sonst trifft man ihn aus Versehen
			if _t > _armed:
				Party.act({t = "ready"}), 50)
		b.custom_minimum_size.y = 118
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.append(b)
	elif Party.is_host() and _ph.get("hurry", "") == "can":
		var b := Ui.button("Drängeln: noch 10 s", Kit.CREAM, func() -> void: Party.act({t = "hurry"}), 32)
		b.custom_minimum_size.y = 118
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.append(b)
	elif late.size():
		var w := Ui.pill("Warte auf " + ("die anderen" if late.size() > 2 else " und ".join(late.map(func(i: String) -> String: return Party.s.players[i].name))))
		w.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		w.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		row.append(w)
	if row.size():
		_btns.add_child(Ui.row(row, 14))
	_fit()

func _process(dt: float) -> void:
	_t += dt
	if _t > _reveal:
		_rules()
	if _rush_bar and is_instance_valid(_rush_bar):
		_rush_bar.value = 100 * (1 - (_t - _rush_at) / 10.0)
