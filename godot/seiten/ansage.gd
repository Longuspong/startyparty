class_name Ansage
extends Seite
## Ein Minispiel steht an: Mister Konfetti zieht es aus dem Hut, dann stehen die Regeln vor der echten Szene.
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

static func key_of(ph: Dictionary) -> String:
	return str([ph.game, ph.teams, ph.get("duel"), ph.get("trophy"), ph.pool])

func _ready() -> void:
	_ph = Party.s.phase
	key = key_of(_ph)
	setup(20, 1480.0, 0.5)
	var modes: Array = _ph.get("modes", [])
	if _ph.pool.size() > 1 or modes.size() > 1:
		_wheels(modes)
	else:
		_rules()
	update()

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
	body.add_child(Ui.space())
	var l := sheet(body, 14)
	var pic := Ui.pic("game_" + def.id, 330 if not wide else 260)
	pic.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var frame := PanelContainer.new()
	frame.add_theme_stylebox_override("panel", Ui.box(Color("e5d4ff"), 24, 4, 0, 10))
	var ask_ := Ui.centered(Ui.one_line("?", 200, true, Color("9b5de5")))
	frame.add_child(pic)
	frame.add_child(ask_)
	pic.modulate.a = 0
	l.add_child(frame)
	var spin_mode := modes.size() > 1
	var wait_ := 3.0 if spin_mode else 0.0
	l.add_child(Ui.label("Modus", 24, false, Ui.SOFT))
	var a := Rad.new(_cat() if not spin_mode else _ph.mode, modes, 2.8, 0.15, not spin_mode)
	l.add_child(a)
	l.add_child(Ui.label("Spiel", 24, false, Ui.SOFT))
	var b := Rad.new(def.name, _ph.pool.map(func(id: String) -> String: return Spiele.by_id(id).name), 3.0, wait_ + 0.4)
	l.add_child(b)
	var teams := _team_row()
	teams.modulate.a = 0.0 if spin_mode else 1.0
	l.add_child(teams)
	a.stopped.connect(func() -> void: teams.modulate.a = 1)
	body.add_child(Ui.space())
	var q := talker(hero if wide else foot, 230.0 if not wide else 300.0, 30)
	mk = q[0]
	bub = q[1]
	mk.set_mood("sly", "show")
	var line := Mister.pick("duel" if _ph.get("duel") else "draw", seed_of(_ph.game))
	mk.say(bub.text, line.get("text", "Ich greife in den Hut …"))
	var show_ := Ui.button("Zeig her!", Kit.SUN, _rules, 46)
	show_.custom_minimum_size.y = 118
	show_.modulate.a = 0
	show_.disabled = true
	foot.add_child(show_)
	b.stopped.connect(func() -> void:
		pic.modulate.a = 1
		ask_.visible = false
		party(middle(frame), 46, 700)
		mk.set_mood("laugh", "cheer")
		show_.disabled = false
		show_.modulate.a = 1.0 if Party.me != "" else 0.0
		_reveal = _t + 2.4)

# ---------- Regeln ----------

func _rules() -> void:
	_reveal = INF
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
	# Quer steht das Blatt rechts, links sieht man die Szene
	if not wide:
		body.add_child(Ui.big_title(def.name, 82))
	var cat := Ui.chip(_cat(), Kit.SUN, 28)
	cat.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	if not wide:
		body.add_child(cat)
	body.add_child(Ui.space())
	var l := sheet(body, 12)
	if wide:
		var n := Ui.one_line(def.name, 46, true)
		n.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		l.add_child(Ui.row([n, cat]))
	for q: Array in Mister.texts().steps.get(def.id, []):
		var t := Ui.label(q[1], 30)
		t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		t.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		l.add_child(Ui.row([Ui.pic("r_" + q[0], 58), t], 16))
	var more := Ui.label("%s\n\nSteuerung: %s" % [def.rules, def.controls], 26, false, Ui.SOFT)
	more.visible = false
	var b := Ui.button("Genauer erklärt", Color("fffdf6"), func() -> void: more.visible = not more.visible, 25)
	b.custom_minimum_size = Vector2(260, 60)
	b.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	l.add_child(b)
	l.add_child(more)
	l.add_child(_team_row())
	if wide:
		hero.add_child(Ui.space())
	var w := talker(hero if wide else foot, 160.0 if not wide else 220.0, 27)
	mk = w[0]
	bub = w[1]
	mk.set_mood("talk", "show")
	mk.say(bub.text, Mister.quip(def.id, seed_of(def.id)))
	_btns = Ui.col(12)
	foot.add_child(_btns)
	update()

func _heads() -> void:
	var ffa: bool = _ph.teams.all(func(t: Array) -> bool: return t.size() == 1)
	for h in _teams:
		if not is_instance_valid(h):
			continue
		wipe(h)
		for i in _ph.teams.size():
			if i and not ffa:
				h.add_child(Ui.one_line("gegen", 24, true, Ui.SOFT))
			for id: String in _ph.teams[i]:
				var ok: bool = id in _ph.get("ready", [])
				var v := Ui.col(0)
				var p := PanelContainer.new()
				var bx := Ui.box(Color("bff0d2") if ok else Color("fffdf6") if ffa else Kit.CREAM.lerp(Spielbrett.TEAM[mini(i, 1)], 0.35), 20, 4, 0, 6)
				p.add_theme_stylebox_override("panel", bx)
				p.add_child(Ui.pic("head_" + Party.s.players[id].char, 62))
				p.mouse_filter = Control.MOUSE_FILTER_IGNORE
				v.add_child(p)
				v.add_child(Ui.centered(Ui.one_line("bereit" if ok else "übt" if id in _ph.get("practicing", []) else "…", 21, false, Ui.SOFT)))
				h.add_child(v)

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

func _process(dt: float) -> void:
	_t += dt
	if _t > _reveal:
		_rules()
	if _rush_bar and is_instance_valid(_rush_bar):
		_rush_bar.value = 100 * (1 - (_t - _rush_at) / 10.0)
