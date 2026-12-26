class_name Eroeffnung
extends Seite
## Mister Konfetti begrüßt alle, erklärt das Spiel in drei Sätzen und zieht die Kategorie des Bonus-Pokals aus dem Hut.
## Wer die Show schon kennt, bekommt die kurze Fassung. Fernseher und Zuschauer brauchen keinen Knopf.

const SEEN := "gesehen.txt"
var mk: Mister
var steps: Array = []
var i := -1
var auto := false
var over := false
var bub: Ui.Bubble
var _dots: HBoxContainer
var _btn: Button
var _skip: Button
var _wait: Label
var _go := INF
var _t := 0.0
var _tiles: Array = []
var _n := 0
var _tick := INF
var _gasp := INF
var _after := Callable()

func _ready() -> void:
	add_child(Ui.fill(Buehne.new()))
	setup(26)
	var s := Party.s
	auto = Party.me == "" or not s.players.has(Party.me)
	# Der Fernseher führt die Show vor, die Handys schauen dorthin
	if s.display == "tv" and not Party.tv:
		steps = [{text = "Schaut auf den großen Bildschirm! Da stehe ich. Ich winke gerade.", mood = "happy", pose = "hello", label = "Überspringen", last = true}]
	else:
		var first: String = s.order[0]
		var last := {text = "Also los! %s an. Ich drücke allen die Daumen. Ich habe ja nur die zwei." % ("Du fängst" if first == Party.me else s.players[first].name + " fängt"), mood = "happy", pose = "cheer", label = "Auf geht’s!"}
		var draw_ := [{mood = "sly", pose = "show", label = "Mal sehen …", kind = "wheel"}, {mood = "wow", pose = "cheer", label = "Alles klar", kind = "result"}]
		if FileAccess.file_exists(Buch.dir + SEEN):
			steps = [{text = Mister.one("again", hash(s.code + str(s.order))) + " Mal sehen, wofür es heute den Bonus-Pokal gibt.", mood = "happy", pose = "hello", label = "Hut auf!"}] + draw_ + [last]
		else:
			steps = [
				{text = "Willkommen, willkommen! Ich bin Mister Konfetti. Ich habe alles im Griff. Außer mich.", mood = "happy", pose = "hello", label = "Weiter"},
				{text = "Würfeln, laufen, Minispiel. Wer am Ende die meisten Pokale hat, gewinnt.", mood = "talk", pose = "show", label = "Weiter"},
				{text = "Ein Pokal kostet %d Konfetti. Also Teile von mir. Kein Thema." % Partie.TROPHY_PRICE, mood = "wink", pose = "point", label = "Verstanden"},
				{text = "Und dann gibt es noch EINEN Bonus-Pokal. Wofür, das entscheidet mein Hut. Bereit?", mood = "sly", pose = "mic", label = "Hut auf!"}] + draw_ + [last]
	_dots = Ui.row([], 10)
	for k in steps.size():
		var d := Panel.new()
		d.custom_minimum_size = Vector2(16, 16)
		d.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		_dots.add_child(d)
	var top := Ui.row([_dots, Ui.space()])
	_skip = Ui.button("Überspringen", Color("e5d4ff"), _finish, 26)
	_skip.custom_minimum_size = Vector2(220, 66)
	_skip.visible = not auto and steps.size() > 1
	top.add_child(_skip)
	top.custom_minimum_size.y = 66
	# Bleibt oben stehen, auch wenn der Inhalt darunter wechselt
	_col.add_child(top)
	_col.move_child(top, 0)
	mk = Mister.new(Vector2(460, 520) if not wide else Vector2(600, 680))
	mk.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	if wide:
		hero.add_child(mk)
	else:
		foot.add_child(mk)
	_btn = Ui.button("", Kit.SUN, func() -> void:
		if not mk.finish():
			go(i + 1), 46)
	_btn.custom_minimum_size.y = 118
	_btn.visible = not auto
	foot.add_child(_btn)
	go(0)

func go(k: int) -> void:
	if over:
		return
	if k >= steps.size():
		_finish()
		return
	i = k
	_go = INF
	_tick = INF
	_gasp = INF
	var st: Dictionary = steps[k]
	for q in _dots.get_child_count():
		var b := Ui.box(Kit.SUN if q == k else Color.WHITE if q < k else Color(1, 1, 1, 0.3), 8, 0, 0, 0)
		b.shadow_size = 0
		_dots.get_child(q).add_theme_stylebox_override("panel", b)
	_btn.text = st.label
	var wheel: bool = st.get("kind", "") == "wheel"
	_btn.disabled = wheel
	_btn.modulate.a = 0.5 if wheel else 1.0
	mk.hush()
	mk.set_mood(st.mood, st.pose)
	mk.hop()
	wipe(body)
	body.add_child(Ui.space())
	match st.get("kind", ""):
		"wheel": _wheel()
		"result": _result()
		_:
			_bubble()
			mk.say(bub.text, st.text, func() -> void: _auto(1.5 + st.text.length() * 0.018))

func _bubble() -> void:
	bub = Ui.Bubble.new(40, "down" if not wide else "left")
	bub.text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	bub.gui_input.connect(func(e: InputEvent) -> void:
		if e is InputEventMouseButton and e.pressed:
			mk.finish())
	body.add_child(bub)
	if wide:
		body.add_child(Ui.space())
	var gap := Control.new()
	gap.custom_minimum_size.y = 30
	body.add_child(gap)

func _auto(sec: float) -> void:
	if auto and not over:
		_go = _t + sec

## Der Hut wählt: Das Licht springt über die Kategorien und wird langsamer
func _wheel() -> void:
	var l := sheet(body, 12)
	if wide:
		body.add_child(Ui.space())
	l.add_child(Ui.centered(Ui.label("Welcher Bonus-Pokal wird es?", 38, true)))
	var g := GridContainer.new()
	g.columns = 3
	g.add_theme_constant_override("h_separation", 12)
	g.add_theme_constant_override("v_separation", 12)
	l.add_child(g)
	_tiles = []
	for id: String in Bonus.pool(Brett.by_id(Party.s.settings.board)):
		var p := PanelContainer.new()
		p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		p.custom_minimum_size.x = 100
		var v := Ui.col(2)
		var pic := Ui.pic("bonus_" + id, 110)
		pic.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		v.add_child(pic)
		var n := Ui.centered(Ui.label(Bonus.ALL[id].title, 22, true))
		n.custom_minimum_size.y = 58
		v.add_child(n)
		p.add_child(v)
		g.add_child(p)
		_tiles.append([id, p])
	_n = 0
	_tick = _t
	_light(-1)

func _light(on: int) -> void:
	for k in _tiles.size():
		_tiles[k][1].add_theme_stylebox_override("panel", Ui.box(Kit.SUN if k == on else Color("fffdf6"), 20, 5 if k == on else 3, 4, 8))

func _result() -> void:
	var q: Dictionary = Bonus.ALL[Party.s.bonus]
	var l := sheet(body, 10)
	if wide:
		body.add_child(Ui.space())
	l.add_child(Ui.label("Bonus-Pokal in diesem Spiel", 27, false, Ui.SOFT))
	var t := Ui.col(4)
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	t.add_child(Ui.label(q.title, 46, true))
	t.add_child(Ui.label(q.rule, 29))
	l.add_child(Ui.row([Ui.pic("bonus_" + Party.s.bonus, 170), t], 18))
	var say_ := Ui.label("", 29, true, Color("7b3fc4"))
	l.add_child(say_)
	Sfx.play("trophy", 0.7)
	Ui.confetti(self, Vector2(view.x / 2, view.y * 0.35), 50, 760)
	# Erst staunt er über das, was herauskam, dann hat er etwas dazu zu sagen
	say_.text = q.quip
	say_.visible_characters_behavior = TextServer.VC_CHARS_AFTER_SHAPING
	say_.visible_characters = 0
	_gasp = _t + 1.2
	_after = func() -> void:
		mk.set_mood("laugh", "show")
		mk.say(say_, q.quip, func() -> void: _auto(2.6))

func _process(dt: float) -> void:
	_t += dt
	if _t > _gasp:
		_gasp = INF
		_after.call()
	if _t > _go:
		_go = INF
		go(i + 1)
	if _t > _tick:
		var ids := _tiles.map(func(q: Array) -> String: return q[0])
		var total := ids.size() * 3 + maxi(0, ids.find(Party.s.bonus))
		if _n > total:
			_tick = INF
			go(i + 1)
			return
		_light(_n % ids.size())
		Sfx.play("tick", 0.8)
		_tick = _t + (0.9 if _n == total else 0.06 + pow(float(_n) / total, 3) * 0.34)
		_n += 1

func _finish() -> void:
	if over:
		return
	over = true
	_go = INF
	_gasp = INF
	_tick = INF
	mk.hush()
	if not steps[-1].has("last"):
		var f := FileAccess.open(Buch.dir + SEEN, FileAccess.WRITE)
		if f:
			f.store_string("ja")
	_btn.visible = false
	_skip.visible = false
	wipe(body)
	body.add_child(Ui.space())
	_bubble()
	bub.text.text = "Gleich geht es los!"
	_wait = Ui.centered(Ui.label("", 28, false, Color.WHITE))
	body.add_child(_wait)
	update()
	if Party.me != "" or Party.is_host():
		Party.act({t = "ok"})

## Wer schaut noch zu?
func update() -> void:
	if _wait and Party.s.phase.k == "show":
		var ok: Array = Party.s.phase.get("ok", [])
		var l: Array = Party.s.players.values().filter(func(p: Dictionary) -> bool: return not p.bot and p.connected and p.id not in ok and p.id != Party.me).map(func(p: Dictionary) -> String: return p.name)
		_wait.text = "Warte auf " + ", ".join(l) if l.size() else ""
