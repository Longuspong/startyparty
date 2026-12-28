class_name Tisch
extends Control
## Die Partie auf dem Bildschirm: Brett, Spielerkarten, Bedienfeld und Mister Konfetti. Zeigt nur an, was in Party.s steht,
## und schickt zurück, was getippt wird. Hochkant liegt das Bedienfeld unten, quer (Fernseher, Laptop) rechts.

const ITEM_SHORT := {double = "zwei Würfel", mini = "nur 1 bis 3", big = "nur 4 bis 6", magnet = "klaut 5 Konfetti", whoopee = "wer landet, zahlt dir 10", gum = "wer vorbeikommt, klebt fest", itch = "einer würfelt nur bis 3", umbrella = "schützt von allein", gift = "geheim"}
const RUSH := 10.0
const CUP := Color("ffd166")

var main: Node3D
var brett: Spielbrett
var signs := Schilder.new()
var mk := Ansager.new()
var s := {}
var me := ""
var wide := false
var top_ := 0.0
var low_ := 0.0
var cards: BoxContainer
var hud: VBoxContainer
var pill_round: Label
var pill_bonus: Button
var panel: PanelContainer
var side: VBoxContainer
var over: Control
var tools: VBoxContainer
var _b_map: Button
var _b_back: Button
var _keys := {cards = "", panel = "", over = ""}
var _bag := {}
var _job := ""
var _aim := ""
var _landed := false
var _land_at := 0.0
var _rush_at := 0.0
var _rush_bar: ProgressBar
var _roll_at := 0.0
var _roll_btn: Button
var _buzz := 0.0
var _phase := ""
var _pos := {}
var _fx := -1
var _rolls := 0
var _items := []
var _had := false
var _said := ""
var _cup := {}
var _nudge := []
var _wheel := {}
var _t := 0.0

func _init(main_: Node3D, board: String) -> void:
	main = main_
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(signs)
	brett = Spielbrett.new()
	main.add_child(brett)
	brett.build(board, main.env, main.sun, signs)
	brett.chosen.connect(func(to: int) -> void:
		if s.phase.k == "branch" and s.phase.pid == me:
			Sfx.play("tap", 0.6)
			Party.act({t = "branch", to = to}))
	brett.looked.connect(_tools)
	brett.warm()

func _ready() -> void:
	top_ = main.top_
	low_ = main.low_
	var view := get_viewport().get_visible_rect().size
	wide = view.x > view.y
	over = Control.new()
	over.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(Ui.fill(over))
	hud = Ui.col(10)
	add_child(hud)
	cards = Ui.col(10) if wide else Ui.row([], 8)
	hud.add_child(cards)
	pill_round = Ui.one_line("", 24, true, Color.WHITE)
	var pr := PanelContainer.new()
	var bx := Ui.box(Color(Kit.INK, 0.8), 20, 0, 0, 16)
	bx.shadow_size = 0
	pr.add_theme_stylebox_override("panel", bx)
	pr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pr.add_child(pill_round)
	pill_bonus = Ui.button("", Color("e5d4ff"), _explain_bonus, 23)
	pill_bonus.icon = load("res://art/bild/cup_bonus.webp")
	pill_bonus.expand_icon = true
	pill_bonus.custom_minimum_size = Vector2(0, 50)
	pill_bonus.add_theme_constant_override("icon_max_width", 38)
	for k: String in ["normal", "hover", "pressed"]:
		pill_bonus.add_theme_stylebox_override(k, Ui.box(Color("e5d4ff"), 20, 4, 4, 14))
	var pills := Ui.row([pr, pill_bonus], 10)
	hud.add_child(pills)
	var menu := Ui.button("", Kit.CREAM, func() -> void: main.open_menu(), 40)
	menu.icon = load("res://art/bild/z_menu.svg")
	menu.custom_minimum_size = Vector2(76, 64)
	menu.expand_icon = true
	menu.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	side = Ui.col(12)
	side.alignment = BoxContainer.ALIGNMENT_END if not wide else BoxContainer.ALIGNMENT_BEGIN
	add_child(side)
	panel = PanelContainer.new()
	if wide:
		hud.position = Vector2(24, 22)
		hud.custom_minimum_size.x = 290
		side.anchor_left = 1
		side.anchor_right = 1
		side.anchor_bottom = 1
		side.offset_left = -490
		side.offset_right = -24
		side.offset_top = 22
		side.offset_bottom = -20
		menu.size_flags_horizontal = Control.SIZE_SHRINK_END
		side.add_child(menu)
		side.add_child(panel)
		# Mister Konfetti steht unten links unter den Karten, dort ist sowieso kein Brett
		mk.fig.custom_minimum_size = Vector2(220, 250)
		mk.anchor_top = 1
		mk.anchor_bottom = 1
		mk.offset_left = 20
		mk.offset_right = 700
		mk.offset_top = -270
		mk.offset_bottom = -16
		add_child(mk)
	else:
		hud.set_anchors_preset(Control.PRESET_TOP_WIDE)
		hud.offset_left = 14
		hud.offset_right = -14
		hud.offset_top = top_ + 14
		pills.add_child(Ui.space())
		pills.add_child(menu)
		Ui.fill(side, 14, 0, 14, low_ + 14)
		side.anchor_top = 0.3
		var gap := MarginContainer.new()
		gap.add_theme_constant_override("margin_right", 138)
		gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
		gap.add_child(mk)
		side.add_child(gap)
		side.add_child(panel)
	side.mouse_filter = Control.MOUSE_FILTER_IGNORE
	tools = Ui.col(10)
	add_child(tools)
	_b_map = Ui.button("Karte", Kit.CREAM, func() -> void: brett.toggle_overview(), 26)
	_b_back = Ui.button("Folgen", Kit.CREAM, func() -> void: brett.follow(), 26)
	for b: Button in [_b_map, _b_back]:
		b.custom_minimum_size = Vector2(118, 62)
		tools.add_child(b)
	_tools()

func _exit_tree() -> void:
	if is_instance_valid(brett):
		brett.queue_free()

func _tools() -> void:
	_b_map.text = "Nah ran" if brett.overview else "Karte"
	_b_back.visible = brett.free.size() > 0

func who(id: String) -> String:
	return "Du" if id == me else s.players[id].name if s.players.has(id) else "?"

func _seed(key: String) -> int:
	return hash(str(s.code) + key)

# ---------- Neuer Spielstand ----------

func update(s_: Dictionary) -> void:
	s = s_
	me = Party.me if s.players.has(Party.me) else ""
	var ph: Dictionary = s.phase
	_peek()
	if ph.k != "roll" or ph.value == null:
		_landed = false
		_land_at = 0
	elif not _landed and _land_at == 0:
		_land_at = _t + 0.9
	if ph.k != "shop":
		_bag.clear()
	if ph.k != "bee":
		_job = ""
	if ph.k != "turn":
		_aim = ""
	_cards()
	brett.update(s, me)
	var fin: bool = s.round > s.settings.rounds - 3
	pill_round.text = "%s %d von %d" % ["Endspurt:" if fin else "Runde", mini(maxi(1, s.round), s.settings.rounds), s.settings.rounds]
	var bonus: bool = s.has("bonus") and ph.k not in ["order", "show"]
	pill_bonus.visible = bonus
	if bonus:
		pill_bonus.text = Bonus.ALL[s.bonus].title
	_sounds()
	_panel()
	_overlay()
	_announce()

## Neues Päckchen gefunden: Was drin ist, erfährt nur der Besitzer
func _peek() -> void:
	var mine: Array = s.players[me].items if me != "" else []
	if _had and me != "" and s.phase.k == "event" and mine.size() > _items.size() and mine[-1] in Partie.SECRET:
		main.say("Psst, nur für dich: %s!" % Partie.ITEMS[mine[-1]].name, 3.0)
	_items = mine.duplicate()
	_had = me != ""

func _cards() -> void:
	var ph: Dictionary = s.phase
	var act: String = ph.pid if ph.has("pid") else ""
	# Nur neu bauen, was sich geändert hat: Alle vier kosten auf langsamen Handys eine zehntel Sekunde
	for i in s.order.size():
		var p: Dictionary = s.players[s.order[i]]
		var on: bool = p.id == act
		var key := str([p.id, p.name, p.char, p.trophies, p.confetti, p.items, p.team, p.connected, p.get("itch", false), p.id == me])
		var old: Control = cards.get_child(i) if i < cards.get_child_count() else null
		if not old or old.get_meta("key") != key:
			var c := _card(p)
			c.set_meta("key", key)
			cards.add_child(c)
			cards.move_child(c, i)
			if old:
				cards.remove_child(old)
				old.queue_free()
			_frame(c, p, on)
		elif old.get_meta("on") != on:
			_frame(old, p, on)
	while cards.get_child_count() > s.order.size():
		var c := cards.get_child(-1)
		cards.remove_child(c)
		c.queue_free()

## Rahmen einer Karte: Wer dran ist, leuchtet
func _frame(c: Control, p: Dictionary, act: bool) -> void:
	c.set_meta("on", act)
	var bg := Kit.CREAM
	if s.settings.mode == "teams":
		bg = Kit.CREAM.lerp(Spielbrett.TEAM[p.team], 0.3)
	var bx := Ui.box(bg if not act else bg.lerp(CUP, 0.55), 20, 5 if act else 4, 5, 10)
	bx.border_color = Kit.INK
	bx.content_margin_top = 6
	bx.content_margin_bottom = 8
	c.add_theme_stylebox_override("panel", bx)

func _card(p: Dictionary) -> Control:
	var c := PanelContainer.new()
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var name_ := Ui.one_line(("Du" if p.id == me else p.name) + ("" if p.bot or p.connected else " (weg)"), 23, true, Kit.INK if p.bot or p.connected else Ui.SOFT)
	name_.clip_text = true
	name_.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var nums := Ui.row([Ui.count("trophy", p.trophies, 26), Ui.count("confetti", p.confetti, 26)], 8)
	var items := Ui.row([], 2)
	for i: String in p.items:
		items.add_child(Ui.pic("item_" + i, 28))
	if p.get("itch", false):
		items.add_child(Ui.one_line("juckt", 20, true, Color("c0392b")))
	items.custom_minimum_size.y = 28
	name_.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var v := Ui.col(0)
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if wide:
		for q: Control in [name_, nums]:
			v.add_child(q)
		items.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		c.add_child(Ui.row([Ui.pic("head_" + p.char, 70), v, items], 10))
	else:
		v.add_child(Ui.row([Ui.pic("head_" + p.char, 46), name_], 4))
		for q: HBoxContainer in [nums, items]:
			q.alignment = BoxContainer.ALIGNMENT_CENTER
			v.add_child(q)
		c.add_child(v)
	return c

func _sounds() -> void:
	var ph: Dictionary = s.phase
	var key: String = ph.k + str(ph.get("pid", "")) + ("r" if ph.k == "order" and ph.get("ranking") else "") + str(ph.get("stage", ""))
	if key != _phase:
		_phase = key
		match ph.k:
			"turn":
				if ph.pid == me:
					Sfx.play("turn", 0.7)
					Sfx.buzz(60, 0.7)
			"order":
				if ph.get("ranking"):
					Sfx.play("win", 0.6)
			"bee":
				Sfx.play("hum", 0.5)
			"shop", "plant":
				Sfx.play("item", 0.6)
			"ferry":
				Sfx.play("go", 0.5)
			"event":
				if ph.get("stage", "") != "result" and ph.get("kind", "") not in ["whoopee", "gum", "bee", "cannon", "swap"]:
					Sfx.play({blue = "plus", red = "minus"}.get(ph.get("tone", ""), "item"), 0.6)
	var n := 0
	if ph.k == "order":
		for r: Array in ph.rolls.values():
			n += r.size()
	if n > _rolls:
		Sfx.play("rattle", 0.6)
	_rolls = n
	var last: int = s.fx[-1].id if s.fx.size() else 0
	if _fx < 0 or last < _fx:
		_fx = last
	for f: Dictionary in s.fx:
		if f.id <= _fx:
			continue
		if f.kind == "itch":
			brett.itch(f.from, f.pid, f.text, f.get("shield", false))
			var you: bool = f.pid == me
			var hit: String = "dich" if you else who(f.pid)
			mk.fact({title = "Juckpulver für %s!" % hit, text = "Dein nächster Wurf zählt nur 1 bis 3." if you else "Der nächste Wurf zählt nur 1 bis 3.", mood = "sly", pose = "point", tone = "red"} if not f.get("shield", false) else
				{title = "Juckpulver für %s!" % hit, text = "Alles prallt ab. Nur der Regenschirm ist hin.", mood = "wow", pose = "shrug", tone = "blue"}, "itch%d" % f.id)
			continue
		var c := CUP if f.kind == "trophy" else Color("d3b5ff") if f.kind == "item" else Color("ff6b8b") if f.amount < 0 else Color("8dffb8")
		brett.float_text(f.pid, f.text, c)
		if f.kind == "trophy":
			Sfx.play("trophy", 0.7)
			if f.pid == me:
				Sfx.buzz(120, 1.0)
	_fx = last

# ---------- Bedienfeld ----------

func _hint() -> String:
	if s.get("trophyBack"):
		return "Der nächste Pokal kommt in Runde %d." % s.trophyBack
	var c: int = s.players[me].confetti
	return "Für einen Pokal reicht es!" if c >= Partie.TROPHY_PRICE else "Noch %d Konfetti bis zum Pokal." % (Partie.TROPHY_PRICE - c)

## Worum es bei diesem Wurf geht (für alle, die zuschauen)
func _dream() -> String:
	var ph: Dictionary = s.phase
	var p: Dictionary = s.players[ph.pid]
	var most := int(ph.max * ph.dice)
	var way := Brett.reach(brett.b, p.pos, most)
	var hit: int = way.get(int(s.trophyAt), 0)
	if hit and not s.get("trophyBack") and p.confetti >= Partie.TROPHY_PRICE:
		return "Gleich ist der Pokal da!" if hit <= ph.min * ph.dice else "Nur mit einer %d zum Pokal" % hit if hit == most else "Ab %d geht es zum Pokal!" % hit
	for at: int in s.get("traps", {}):
		if s.traps[at].by == me and me != ph.pid and way.has(at) and (s.traps[at].kind == "gum" or way[at] >= ph.min * ph.dice):
			return ("Dein Kaugummi liegt %d vor %s!" if s.traps[at].kind == "gum" else "Mit %d sitzt %s auf deinem Kissen!") % [way[at], p.name]
	return ""

func _may_ok(pid: String) -> bool:
	if me == "":
		return Party.is_host() and Party.tv
	if me == pid:
		return true
	var p: Dictionary = s.players.get(pid, {})
	return not p.size() or p.bot or not p.connected

func _ask(v: Container, title: String, sub := "") -> void:
	v.add_child(Ui.centered(Ui.label(title, 42, true)))
	if sub != "":
		v.add_child(Ui.centered(Ui.label(sub, 27, false, Ui.SOFT)))

func _btn(text: String, c: Color, a: Dictionary, size_ := 38, h := 100) -> Button:
	var b := Ui.button(text, c, func() -> void: Party.act(a), mini(size_, 30) if wide and a.t in ["ferry", "plant", "branch"] else size_)
	b.custom_minimum_size.y = h
	return b

func _purse(price: int) -> Control:
	var c: int = s.players[me].confetti
	var h := Ui.row([Ui.count("confetti", c, 32), Ui.pic("z_next", 30), Ui.count("confetti", c - price, 32), Ui.one_line("bleiben dir", 26, false, Ui.SOFT)], 12)
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	return h

## Mitspieler zur Auswahl
func _whos(v: Container, ids: Array, val: Callable, do: Callable) -> void:
	var g := Ui.row([], 12)
	for id: String in ids:
		var p: Dictionary = s.players[id]
		var c := Ui.col(2)
		c.add_child(Ui.row([Ui.space(), Ui.pic("head_" + p.char, 92), Ui.space()], 0))
		var n := Ui.centered(Ui.one_line(p.name, 27, true))
		n.clip_text = true
		c.add_child(n)
		var w: Control = val.call(p)
		w.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		c.add_child(w)
		var b := Ui.card(c, Color("fff3d1"), func() -> void: do.call(id))
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		g.add_child(b)
	v.add_child(g)

func _cups(p: Dictionary) -> Control:
	return Ui.count("trophy", p.trophies, 28)

func _money(p: Dictionary) -> Control:
	return Ui.count("confetti", p.confetti, 28)

func _item(pic_: Control, name_: String, sub: String, off: bool, on: bool, price: int, do: Callable) -> Button:
	var v := Ui.col(0)
	var n := Ui.label(name_, 26, true)
	v.add_child(n)
	v.add_child(Ui.label(sub, 21, false, Ui.SOFT))
	if price:
		v.add_child(Ui.count("confetti", price, 24))
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	var b := Ui.card(Ui.row([pic_, v], 10), Color("ffe08a") if on else Color("fffdf6"), do, 12)
	b.disabled = off
	if off:
		b.modulate.a = 0.55
	return b

func _grid(v: Container, items: Array) -> void:
	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 12)
	g.add_theme_constant_override("v_separation", 14)
	for b: Control in items:
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.size_flags_vertical = Control.SIZE_FILL
		b.custom_minimum_size.x = 100
		g.add_child(b)
	v.add_child(g)

func _refresh() -> void:
	_keys.panel = ""
	_panel()

func _steps(n: int) -> String:
	return "%d %s" % [n, "Feld" if n == 1 else "Felder"]

func _panel() -> void:
	var ph: Dictionary = s.phase
	var mine: bool = me != "" and ph.get("pid", "") == me
	var p: Dictionary = s.players[me] if me != "" else {}
	var key := str([ph.k, ph.get("pid"), [ph.usedItem, ph.dice, ph.min, ph.max] if ph.k == "turn" else 0, p.get("items"), p.get("confetti"), p.get("trophies"), ph.get("left"), ph.get("canBuy"), ph.get("text"), ph.get("stage"), s.round, ph.get("options"), ph.get("spun"), ph.get("ride"),
		[ph.need, ph.get("ranking"), ph.rolls.get(me)] if ph.k == "order" else 0, ph.get("hurry"), _bag.keys(), _job, _aim, ph.get("shake") if not mine else 0, _landed, ph.get("tie")])
	if key == _keys.panel:
		return
	_keys.panel = key
	for c in panel.get_children():
		panel.remove_child(c)
		c.queue_free()
	_rush_bar = null
	_roll_btn = null
	var v := Ui.col(12)
	## Ist etwas zu entscheiden? Sonst bleibt es eine kleine Marke statt eines ganzen Blatts
	var sheet := false
	var nm: String = who(ph.pid) if ph.has("pid") else ""
	match ph.k:
		"order":
			if me != "" and me in ph.need:
				sheet = true
				v.add_child(_btn("Würfeln", Ui.PINK, {t = "roll"}, 54, 130))
			elif ph.get("ranking"):
				v.add_child(_pill("Die Reihenfolge steht!"))
			else:
				var r: Array = ph.rolls.get(me, [])
				v.add_child(_pill("Du hast eine %d" % r[-1] if r.size() else "Startwürfeln …", "Warte auf " + ", ".join(ph.need.map(who)) if ph.need.size() else ""))
		"turn":
			if not mine:
				v.add_child(_pill(nm + (" schüttelt …" if ph.get("shake") else " ist dran"), _dream()))
			elif _aim == "itch" and not ph.usedItem:
				sheet = true
				_ask(v, "Wen soll es jucken?", "Der nächste Wurf zählt dann nur 1 bis 3.")
				_whos(v, Bots.foes(s, me), _cups, func(id: String) -> void:
					_aim = ""
					Party.act({t = "item", item = "itch", pid = id}))
				v.add_child(Ui.button("Doch nicht", Kit.CREAM, func() -> void:
					_aim = ""
					_refresh(), 32))
			else:
				sheet = true
				var extra := "Mit zwei Würfeln: 2 bis 12" if ph.dice > 1 else "Juckpulver! Dein Wurf zählt nur 1 bis 3." if p.get("itch", false) else "Mit dem Mini-Würfel: 1 bis 3" if ph.max < 6 else "Mit dem großen Würfel: 4 bis 6" if ph.min > 1 else _hint() if ph.usedItem or not p.items.size() else "Erst ein Souvenir?"
				_ask(v, "Du bist dran!", extra)
				if not ph.usedItem and p.items.size():
					var lay := Bots.trap_ok(s, brett.b, me)
					_grid(v, p.items.map(func(i: String) -> Control:
						# Der Regenschirm geht von allein auf, Fallen brauchen einen freien Platz
						var off: bool = i == "umbrella" or (i in ["whoopee", "gum"] and not lay)
						return _item(Ui.pic("item_" + i, 72), Partie.ITEMS[i].name, "hier nicht" if off and i != "umbrella" else ITEM_SHORT[i], off, false, 0, _use.bind(i))))
				v.add_child(_roller())
		"roll":
			if ph.value == null or not _landed:
				v.add_child(_pill("Du würfelst …" if mine else nm + " würfelt …", _dream()))
			else:
				v.add_child(_pill("%s nach vorn" % _steps(ph.value)))
		"move":
			v.add_child(_pill("Du läufst" if mine else nm + " läuft", "noch " + _steps(ph.left)) if ph.left > 0 else _pill("Du landest …" if mine else nm + " landet …"))
		"branch":
			if mine:
				sheet = true
				_ask(v, "Welcher Weg?", brett.b.get("hint", ""))
				v.add_child(Ui.row(range(ph.options.size()).map(func(i: int) -> Control: return _btn(brett.b.spaces[ph.options[i]].get("label", "Weg %d" % (i + 1)), Ui.PINK if i else Color("3a86ff"), {t = "branch", to = ph.options[i]}, 34, 116)), 12, true))
			else:
				v.add_child(_pill(nm + " sucht sich einen Weg aus"))
		"trophy":
			if mine and ph.canBuy:
				sheet = true
				_ask(v, "Ein Pokal für dich?")
				v.add_child(_purse(Partie.TROPHY_PRICE))
				v.add_child(_btn("Kaufen für %d" % Partie.TROPHY_PRICE, CUP, {t = "buy", yes = true}, 46, 124))
				v.add_child(_btn("Lieber nicht", Kit.CREAM, {t = "buy", yes = false}, 32, 88))
			else:
				# Warum es nicht reicht, sagt Mister Konfetti
				if not mine:
					v.add_child(_pill(nm + " steht am Pokal", "und überlegt" if ph.canBuy else "hat aber zu wenig Konfetti"))
				if not ph.canBuy and _may_ok(ph.pid):
					v.add_child(_next())
		"shop":
			if mine:
				sheet = true
				_shop(v, p)
			else:
				v.add_child(_pill(nm + " stöbert im Souvenirladen"))
		"ferry":
			var to: String = brett.b.areas[int(brett.b.spaces[ph.to].get("area", 0))].get("to", "hinüber")
			if ph.get("ride"):
				v.add_child(_pill(("Du fährst" if mine else nm + " fährt") + " mit der Fähre", to))
			elif mine:
				sheet = true
				_ask(v, "Mit der Fähre %s?" % to, "Danach läufst du noch %s." % _steps(ph.left) if ph.left > 0 else "")
				v.add_child(_purse(Partie.FERRY_PRICE))
				v.add_child(Ui.row([_btn("Weiterlaufen" if ph.left > 0 else "Nein danke", Kit.CREAM, {t = "ferry", yes = false}, 34, 110), _btn("Übersetzen!", Color("3a86ff"), {t = "ferry", yes = true}, 34, 110)], 12, true))
			else:
				v.add_child(_pill(nm + " steht am Steg", "Fähre %s?" % to))
		"plant":
			if mine:
				sheet = true
				var n: int = s.get("cherries", {}).values().count(me)
				_ask(v, "Schnapp-Kirsche pflanzen?", "Wer genau darauf landet, gibt dir einen Pokal%s." % (" (deine %d. von %d)" % [n + 1, Partie.CHERRY_MAX] if n else ""))
				v.add_child(_purse(Partie.CHERRY_PRICE))
				v.add_child(Ui.row([_btn("Weiterlaufen" if ph.left > 0 else "Nein danke", Kit.CREAM, {t = "plant", yes = false}, 34, 110), _btn("Pflanzen!", Ui.PINK, {t = "plant", yes = true}, 34, 110)], 12, true))
			else:
				v.add_child(_pill(nm + " steht am Sahnetupfer", "und überlegt"))
		"bee":
			if mine:
				sheet = true
				_bee(v, p)
			else:
				v.add_child(_pill(nm + " flüstert mit der Schummelhummel"))
		"event":
			if ph.get("quick") or not ph.get("title"):
				v.add_child(_pill(ph.get("text", "")))
			if ph.get("stage", "") != "announce" and _may_ok(ph.pid):
				v.add_child(_next())
		"duel":
			if ph.get("spun") and mine:
				sheet = true
				_ask(v, "Wen forderst du heraus?", "Wer gewinnt, nimmt dem anderen einen Pokal ab (hat er keinen: 20 Konfetti)" if ph.get("trophy") else "Wer gewinnt, bekommt bis zu %d Konfetti vom anderen" % ph.stake)
				_whos(v, ph.options, _cups if ph.get("trophy") else _money, func(id: String) -> void: Party.act({t = "duel", pid = id}))
			elif ph.get("spun"):
				v.add_child(_pill(nm + " sucht einen Gegner"))
	# Entscheidungen ohne Zeitlimit: Wer dran ist, sieht den Countdown, sobald der Gastgeber drängelt. Der hat den Knopf dazu
	if ph.k != "mgIntro" and ph.get("hurry") != null:
		var deciding: bool = me != "" and me in ph.need if ph.k == "order" else mine
		if ph.hurry == "on":
			var r := _rush(deciding)
			v.add_child(r)
			if deciding:
				v.move_child(r, 0)
		else:
			_rush_at = 0
			if not deciding and Party.is_host():
				var b := _btn("Drängeln: noch 10 s", Kit.CREAM, {t = "hurry"}, 28, 76)
				b.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
				v.add_child(b)
	else:
		_rush_at = 0
	if me == "" and not Party.tv:
		var g := _pill("Du schaust zu")
		v.add_child(g)
		v.move_child(g, 0)
	var empty := StyleBoxEmpty.new()
	panel.add_theme_stylebox_override("panel", Ui.box(Kit.CREAM, 34, 5, 9, 26) if sheet else empty)
	panel.mouse_filter = Control.MOUSE_FILTER_STOP if sheet else Control.MOUSE_FILTER_IGNORE
	panel.visible = v.get_child_count() > 0
	panel.add_child(v)

func _pill(text: String, sub := "") -> Control:
	return Ui.pill(text, sub, 440 if wide else 680)

func _next() -> Button:
	var b := _btn("Weiter", Ui.GREEN, {t = "ok"}, 36, 92)
	b.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	b.custom_minimum_size.x = 280
	return b

func _use(i: String) -> void:
	if i == "itch":
		_aim = "itch"
		_refresh()
		return
	Party.act({t = "item", item = i})
	if i in ["whoopee", "gum"]:
		main.say("Psst: %s liegt. Nur du siehst es." % Partie.ITEMS[i].name, 2.5)

func _shop(v: Container, p: Dictionary) -> void:
	var sum := 0
	for o: Dictionary in Partie.SHOP:
		sum += o.price if _bag.has(o.item) else 0
	var room: int = Partie.MAX_ITEMS - p.items.size() - _bag.size()
	_ask(v, "Was darf es sein?", "Jedes Teil gibt es einmal. Souvenirs bleiben dein Geheimnis.")
	_grid(v, Partie.SHOP.map(func(o: Dictionary) -> Control:
		var on: bool = _bag.has(o.item)
		return _item(Ui.pic("item_" + o.item, 68), Partie.ITEMS[o.item].name, ITEM_SHORT[o.item], not on and (p.confetti - sum < o.price or room <= 0), on, o.price, func() -> void:
			if not _bag.erase(o.item):
				_bag[o.item] = true
			_refresh())))
	var b := _btn("%s kaufen: %d Konfetti" % ["Ein Teil" if _bag.size() == 1 else "%d Teile" % _bag.size(), sum] if _bag.size() else "Nichts kaufen, weiter", CUP if _bag.size() else Kit.CREAM, {t = "shop", items = _bag.keys()}, 34, 100)
	v.add_child(b)

func _bee(v: Container, p: Dictionary) -> void:
	var ph: Dictionary = s.phase
	if _job != "":
		var cup := _job == "trophy"
		_ask(v, "Wem soll sie einen Pokal klauen?" if cup else "Wem soll sie Konfetti stibitzen?")
		_whos(v, ph.options if cup else ph.loot, _cups if cup else _money, func(id: String) -> void:
			Party.act({t = "bee", pid = id, what = _job})
			_job = "")
		v.add_child(Ui.button("Zurück", Kit.CREAM, func() -> void:
			_job = ""
			_refresh(), 32))
		return
	var pick := func(what: String) -> void:
		_job = what
		_refresh()
	_ask(v, "„Pssst … was brauchst du?“", "Du hast %d Konfetti." % p.confetti)
	_grid(v, [
		_item(Ui.pic("z_confetti", 60), "Konfetti stibitzen", "%d bis %d Stück" % Partie.BEE_LOOT, not ph.loot.size() or p.confetti < Partie.BEE_SNACK, false, Partie.BEE_SNACK, pick.bind("confetti")),
		_item(Ui.pic("cup", 68), "Pokal klauen", "von jemandem mit mehr" if ph.options.size() else "zu wenig Konfetti" if p.confetti < Partie.BEE_PRICE else "gerade keiner zu holen", not ph.options.size(), false, Partie.BEE_PRICE, pick.bind("trophy"))])
	v.add_child(_btn("Nein danke, weiter", Kit.CREAM, {t = "bee", pid = null}, 32, 88))

func _rush(label: bool) -> Control:
	if _rush_at == 0:
		_rush_at = _t
	var v := Ui.col(4)
	if label:
		v.add_child(Ui.centered(Ui.one_line("Der Gastgeber drängelt!", 26, true, Color("c0392b"))))
	_rush_bar = Ui.bar(Color("ef476f"))
	v.add_child(_rush_bar)
	return v

## Halten schüttelt den Würfel, loslassen wirft ihn. Kurz antippen geht genauso
func _roller() -> Control:
	var v := Ui.col(0)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(Ui.centered(Ui.one_line("Würfeln", 58, true, Color.WHITE)))
	v.add_child(Ui.centered(Ui.one_line("Halten zum Schütteln", 25, false, Color.WHITE)))
	var b := Ui.card(v, Ui.PINK, func() -> void: pass, 20)
	b.button_down.connect(func() -> void:
		_roll_at = _t
		_roll_btn = b
		_buzz = 0
		Sfx.buzz(12, 0.4)
		Party.act({t = "shake", on = true}))
	b.button_up.connect(func() -> void:
		if _roll_btn != b:
			return
		_roll_btn = null
		if s.phase.k == "turn" and s.phase.pid == me:
			Sfx.buzz(60, 0.8)
			Party.act({t = "roll", power = minf(1, (_t - _roll_at) / 1.3)}))
	return b

# ---------- Mister Konfetti sagt an ----------

func _explain_bonus() -> void:
	var q: Dictionary = Bonus.ALL[s.bonus]
	mk.fact({title = "Bonus-Pokal: " + q.title, text = q.rule, mood = "talk", pose = "point", tone = "violet"})
	_said = ""
	get_tree().create_timer(5).timeout.connect(func() -> void:
		if is_inside_tree():
			_announce())

func _announce() -> void:
	var ph: Dictionary = s.phase
	if not visible or ph.k in ["show", "mgIntro", "mgPlay", "mgResult", "final", "over", "lobby"]:
		_said = ""
		mk.fact({})
		return
	var pid: String = ph.pid if ph.has("pid") else ""
	var key := str([ph.k, pid, s.round, [ph.get("text"), ph.get("stage")] if ph.k == "event" else 0, ph.value if ph.k == "roll" and _landed else 0, [ph.get("tie"), ph.get("ranking") != null] if ph.k == "order" else 0, ph.get("spun"), ph.get("ride")])
	if key == _said:
		return
	_said = key
	var nm := who(pid) if pid != "" else ""
	var mine := pid != "" and pid == me
	var sd := _seed(key)
	var f := {}
	var q := []
	# Gerade einen Pokal gekauft? (Die Phase selbst verrät es nicht)
	var cup := _cup
	_cup = {pid = pid, n = s.players[pid].trophies} if ph.k == "trophy" else {}
	if cup.size() and ph.k != "trophy" and s.players[cup.pid].trophies > cup.n:
		q = ["bought"]
	match ph.k:
		"order":
			if ph.get("ranking"):
				f = {title = "%s %s an!" % [who(ph.ranking[0]), "fängst" if ph.ranking[0] == me else "fängt"], text = "Dann: %s." % ", ".join(ph.ranking.slice(1).map(who)), mood = "laugh", pose = "cheer"}
			elif ph.get("tie"):
				f = {title = "Gleichstand!", text = "Wer dieselbe Zahl hat, würfelt nochmal.", mood = "wow", pose = "shrug", tone = "red"}
			else:
				f = {title = "Wer fängt an?", text = "Alle würfeln. Die höchste Zahl beginnt.", mood = "happy", pose = "hello"}
		"roundIntro":
			if s.round > 1 and s.round == s.settings.rounds - 2:
				f = {title = "Endspurt!", text = Mister.one("finale", sd), mood = "wow", pose = "cheer", tone = "red"}
			elif brett.b.has("fixedTrophy"):
				f = {title = "Kein Pokal auf der Torte", text = "Der nächste kommt in Runde %d." % s.trophyBack, mood = "sad", pose = "shrug"} if s.get("trophyBack") else {title = "Oben wartet ein Pokal!", text = "Mitten auf der Torte. Bitte nicht mit den Fingern rein.", mood = "happy", pose = "point"}
			else:
				q = ["round"]
		"turn":
			var p: Dictionary = s.players[pid]
			var far: int = 99 if s.get("trophyBack") else Brett.distance(brett.b, p.pos, int(s.trophyAt))
			var rank := Bots.sorted(s.players.values(), func(a: Dictionary, b: Dictionary) -> int: return b.trophies - a.trophies if a.trophies != b.trophies else b.confetti - a.confetti)
			var clear_: bool = rank.size() > 1 and rank[0].trophies > rank[1].trophies
			if far <= 5 and p.confetti >= Partie.TROPHY_PRICE:
				q = ["near"]
			elif s.round > 2 and rank[-1].id == pid and sd % 3 == 0:
				q = ["last", nm]
			elif s.round > 2 and clear_ and rank[0].id == pid and sd % 3 == 0:
				q = ["lead", nm]
		"roll":
			if _landed and ph.dice == 1 and ph.value == 1:
				q = ["one"]
			elif _landed and ph.dice == 1 and ph.max == 6 and ph.min == 1 and ph.value == 6:
				q = ["six"]
		"event":
			if ph.get("title"):
				var ann: bool = ph.get("stage", "") == "announce"
				f = {title = ph.title, text = ph.get("text", ""), mood = "wow" if ann else "sad" if ph.tone == "red" else "laugh", pose = "show" if ann else "shrug" if ph.tone == "red" else "cheer", tone = "sun" if ph.get("kind", "") == "bee" else ph.tone}
			elif str(ph.get("text", "")).begins_with("Schnapp-Kirsche"):
				q = ["cherry"]
			elif ph.tone == "red" and sd % 2:
				q = ["red"]
			elif ph.tone == "blue" and sd % 4 == 0:
				q = ["blue"]
		"duel":
			if ph.get("spun"):
				f = {title = "Duell um %s!" % ("einen Pokal" if ph.get("trophy") else "%d Konfetti" % ph.stake), text = "%s jemanden herausfordern." % ("Du darfst" if mine else nm + " darf"), mood = "sly", pose = "point", tone = "red"}
			else:
				q = ["duel"]
		"shop":
			# Beim eigenen Einkauf sagt das Fenster schon alles
			if not mine:
				f = {title = Partie.SHOPKEEPER + " packt ein", text = Mister.one("shop", sd), mood = "sly", pose = "show", tone = "green"}
		"ferry":
			f = {title = "Leinen los!", text = Mister.one("ferry", sd), mood = "happy", pose = "hello", tone = "blue"} if ph.get("ride") else {title = "Die Fähre", text = "Für %d Konfetti geht es %s." % [Partie.FERRY_PRICE, brett.b.areas[int(brett.b.spaces[ph.to].get("area", 0))].get("to", "hinüber")], mood = "talk", pose = "point", tone = "blue"}
		"plant":
			f = {title = "Sahnetupfer", text = "Eine Schnapp-Kirsche kostet %d. Wer genau darauf landet, gibt dem Besitzer einen Pokal, sonst %d Konfetti." % [Partie.CHERRY_PRICE, Partie.CHERRY_FINE], mood = "sly", pose = "show", tone = "red"}
		"bee":
			if not mine:
				f = {title = "Schummelhummel", text = Mister.one("bee", sd), mood = "wow", pose = "shrug"}
		"trophy":
			if not ph.canBuy:
				f = {title = "Ein Pokal! Fast.", text = "Er kostet %d Konfetti. Das reicht noch nicht." % Partie.TROPHY_PRICE, mood = "sad", pose = "shrug"}
			elif mine:
				f = {title = "", text = "%d Konfetti. %s" % [Partie.TROPHY_PRICE, Mister.one("price", sd)], mood = "talk", pose = "show"}
			else:
				f = {title = nm + " ist am Pokal!", text = Mister.one("buying", sd), mood = "wow", pose = "point"}
	mk.fact(f, key if f.size() else "")
	if q.size() and not f.size():
		mk.quip(q[0], sd, q[1] if q.size() > 1 else "")
	# Ein Mensch grübelt lange: kleiner Schubser
	_nudge = [_t + 16, _t + 40, _t + 64] if ph.k == "turn" and mine else []

# ---------- Über dem Brett ----------

func _overlay() -> void:
	var ph: Dictionary = s.phase
	var key := str([ph.k, ph.get("pid") if ph.k in ["trophy", "duel"] else 0, s.round, ph.get("spun")])
	if key == _keys.over:
		return
	_keys.over = key
	for c in over.get_children():
		c.queue_free()
	_wheel = {}
	if ph.k == "roundIntro":
		var v := Ui.col(0)
		v.add_child(Ui.big_title("Runde %d" % s.round, 120))
		v.add_child(Ui.big_title("von %d" % s.settings.rounds, 48))
		_middle(v, 0.26)
		v.scale = Vector2.ONE * 0.6
		v.modulate.a = 0
		v.pivot_offset = Vector2(360, 100)
		var t := create_tween()
		t.tween_property(v, "modulate:a", 1.0, 0.15)
		t.parallel().tween_property(v, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		t.tween_interval(2.0)
		t.tween_property(v, "modulate:a", 0.0, 0.3)
	elif ph.k == "duel" and not ph.get("spun"):
		var v := Ui.col(10)
		v.add_child(Ui.big_title("Duell!", 110))
		var c := Ui.panel(Kit.CREAM, 30, 30)
		var in_ := Ui.col(8)
		in_.add_child(Ui.centered(Ui.one_line("Worum wird gespielt?", 32, true)))
		var l := Rad.new("Pokal" if ph.get("trophy") else "%d Konfetti" % ph.stake, ph.stakes, 3.0)
		in_.add_child(l)
		c.add_child(in_)
		c.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		v.add_child(c)
		_middle(v, 0.24)

func _middle(v: Control, y: float) -> void:
	v.custom_minimum_size.x = 720
	v.anchor_left = 0.5
	v.anchor_right = 0.5
	v.anchor_top = y
	v.offset_left = -360
	v.offset_right = 360
	over.add_child(v)

# ---------- Je Bild ----------

func _process(dt: float) -> void:
	_t += dt
	if not visible or not s.size():
		return
	if _land_at > 0 and _t > _land_at and not _landed:
		_landed = true
		_panel()
		_announce()
	if _rush_bar and is_instance_valid(_rush_bar):
		_rush_bar.value = 100 * (1 - (_t - _rush_at) / RUSH)
	if _roll_btn and is_instance_valid(_roll_btn) and _t > _buzz:
		_buzz = _t + 0.11
		Sfx.buzz(8 + int(minf(20, (_t - _roll_at) * 16)), 0.4)
	if _nudge.size() and _t > _nudge[0]:
		_nudge.pop_front()
		mk.quip("wait", _seed(_said) + _nudge.size())
	# Die Kamera richtet sich nach dem Stück Brett, das zwischen Karten und Bedienfeld frei bleibt
	var size_ := get_viewport_rect().size
	if wide:
		brett.inset = Vector4(0, 0, hud.position.x + hud.size.x, 500)
		tools.position = Vector2(size_.x - 640, size_.y - tools.size.y - 24)
	else:
		var h := panel.size.y + 14 + low_ if panel.visible else 90.0
		brett.inset = Vector4(hud.offset_top + hud.size.y, h, 0, 0)
		tools.position = Vector2(size_.x - 132, size_.y - h - tools.size.y - 18)
	brett.frame(dt)

func handle(e: InputEvent) -> void:
	if e is InputEventScreenTouch:
		brett.touch(e.position, e.pressed, e.index)
	elif e is InputEventScreenDrag:
		brett.drag(e.position, e.index)
	elif e is InputEventMouseButton and e.pressed and e.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
		brett.zoom(0.92 if e.button_index == MOUSE_BUTTON_WHEEL_UP else 1.087)
