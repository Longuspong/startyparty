class_name Ergebnis
extends Seite
## Nach dem Minispiel: erst wer gewonnen hat, dann der Zwischenstand. Weiter geht es, wenn alle getippt haben.

const ROW := 104.0
var step := ""
var mk: Mister
var bub: Ui.Bubble
var _title: Label
var _list: Control
var _rows := {}
var _ok: VBoxContainer
var _ready_at := INF
var _t := 0.0
var _ph := {}
var _todo: Array = []
var _last := "?"
var _counts: Array = []

## Die Szene dahinter unscharf und dunkel. Game.warm() zeichnet es vorher schon einmal winzig
static func glas() -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = Kit.code("milchglas")
	m.set_shader_parameter("ton", Color(Kit.INK, 0.62))
	return m

func _ready() -> void:
	_ph = Party.s.phase
	step = _ph.get("step", "")
	var dark := ColorRect.new()
	dark.material = glas()
	dark.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(Ui.fill(dark))
	setup(40)
	if step == "stand":
		_stand()
	else:
		_result()
	_ok = Ui.col(8)
	foot.add_child(_ok)
	update()

func _head(text: String, sub: String) -> void:
	_title = Ui.big_title(text, 76)
	hero.add_child(_title)
	var c := Ui.chip(sub, Kit.SUN, 28)
	c.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	hero.add_child(c)

func _talk(o: String, name_ := "") -> void:
	var q := talker(hero, 190)
	mk = q[0]
	bub = q[1]
	var l := Mister.pick(o, seed_of(o), name_)
	bub.visible = l.size() > 0
	if l.size():
		mk.set_mood(l.mood, l.pose)
		mk.say(bub.text, l.text)

## Eine Zeile: Platz, Kopf, Name, darunter Werte, rechts der Gewinn
func _line(id: String, place: int, win: bool, under: Control) -> PanelContainer:
	var p: Dictionary = Party.s.players[id]
	var nm := ("Du" if id == Party.me else p.name) as String
	if Party.s.settings.mode == "teams":
		nm += "  ·  " + ("Rot" if p.team else "Blau")
	return _card(nm, [Ui.pic("head_" + p.char, 66)], place, win, under)

func _card(nm: String, heads: Array, place: int, win: bool, under: Control) -> PanelContainer:
	var c := PanelContainer.new()
	c.set_meta("win", win)
	c.add_theme_stylebox_override("panel", Ui.box(Kit.SUN if win else Kit.CREAM, 24, 4, 5, 12))
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var no := Ui.centered(Ui.one_line(str(place), 40, true))
	no.custom_minimum_size.x = 44
	no.name = "Platz"
	var v := Ui.col(-4)
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(Ui.name_line(nm, 31))
	v.add_child(under)
	var gain := Ui.row([], 4)
	gain.name = "Gewinn"
	gain.modulate.a = 0
	c.add_child(Ui.row([no, Ui.row(heads, -10), v, gain], 12))
	c.set_meta("gain", gain)
	c.set_meta("no", no)
	return c

func _gain(c: Control, r: int, cup := 0, each := false) -> void:
	var g: Container = c.get_meta("gain")
	var n := cup if cup else r
	if not n:
		return
	if each:
		g.add_child(Ui.centered(Ui.one_line("je", 26, true, Ui.SOFT)))
	g.add_child(Ui.one_line(("+%d" if n > 0 else "−%d") % absi(n), 40, true, Color("1f8f57") if n > 0 else Color("c0392b")))
	g.add_child(Ui.pic("z_trophy" if cup else "z_confetti", 40))
	c.set_meta("n", n)

func _pop(c: Control) -> void:
	var g: Control = c.get_meta("gain")
	g.modulate.a = 1
	g.pivot_offset = g.size / 2
	g.scale = Vector2.ONE * 0.3
	create_tween().tween_property(g, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if c.get_meta("n", 0) > 0:
		party(middle(g), 22, 420)
		Sfx.play("plus", 0.6)

func _later(sec: float, f: Callable) -> void:
	_todo.append([_t + sec, f])

func _result() -> void:
	var s := Party.s
	var def := Spiele.by_id(_ph.game)
	var win: Array = _ph.winners
	var up: float = 1.0 if def.higherBetter else -1.0
	var order := Bots.sorted(Spiele.flat(_ph.teams), func(a: String, b: String) -> int:
		if (a in win) != (b in win):
			return -1 if a in win else 1
		return int(signf((_ph.scores.get(b, def.worst) - _ph.scores.get(a, def.worst)) * up)))
	# 2 gegen 2 und die drei bei 1 gegen 3 gewinnen zusammen, auch wenn nur die Besten das meiste Konfetti bekommen
	var crew: Array = win
	for t: Array in _ph.teams:
		if win.size() and win[0] in t:
			crew = t
	var trio := crew.size() == 3
	var names := " & ".join(win.map(func(w: String) -> String: return "Du" if w == Party.me and win.size() > 1 else s.players[w].name))
	_head("Unentschieden!" if win.is_empty() else "Gewonnen!" if Party.me in crew else "Die drei gewinnen!" if trio else "%s %s!" % [names, "gewinnen" if win.size() > 1 else "gewinnt"], def.name)
	# Die Sieger jubeln groß, die anderen stehen daneben
	var cast := Ui.row([], 0)
	cast.alignment = BoxContainer.ALIGNMENT_CENTER
	var front := func(id: String) -> bool: return id in crew or win.is_empty()
	var parts: float = order.reduce(func(n: float, id: String) -> float: return n + (1.0 if front.call(id) else 0.66), 0.0)
	var big := minf(250, (640.0 if not wide else 600.0) / parts)
	for id: String in order:
		var on: bool = front.call(id)
		var f := Ui.pic(("cheer_" if id in crew else "fig_") + s.players[id].char, big if on else big * 0.66)
		f.size_flags_vertical = Control.SIZE_SHRINK_END
		cast.add_child(f)
	hero.add_child(cast)
	# Keks-Ausstecher: alle Kekse nebeneinander, damit man vergleichen kann
	if main.game and main.game.has_method("gallery") and _ph.game == Net.game:
		var lines: Dictionary = main.game.gallery()
		var all := Ui.row([], 10)
		all.alignment = BoxContainer.ALIGNMENT_CENTER
		for id: String in order:
			var no: int = Party.mg.get("ids", {}).get(id, 0)
			if lines.has(no):
				var one := Ui.col(0)
				one.add_child(main.game.Bild.new(main.game.pts, lines[no], minf(150, (view.x if not wide else 660.0) / order.size() - 24)))
				one.add_child(Ui.centered(Ui.one_line("Du" if id == Party.me else s.players[id].name.left(9), 24, true, Color.WHITE)))
				all.add_child(one)
		body.add_child(all)
	if win.is_empty():
		_talk("tie")
	elif _ph.get("duel"):
		_talk("duelWon")
	else:
		# Teams vergleichen, nicht einzelne. Bei 1 gegen 3 sagen die Werte nichts über den Abstand
		var v: Array = _ph.teams.map(func(t: Array) -> float: return t.reduce(func(n: float, id: String) -> float: return n + _ph.scores.get(id, def.worst), 0.0) / t.size())
		v.sort_custom(func(a: float, b: float) -> bool: return a * up > b * up)
		var even: bool = _ph.teams.all(func(t: Array) -> bool: return t.size() == _ph.teams[0].size())
		_talk("close" if v.size() > 1 and even and v[0] != 0 and absf(v[0] - v[1]) <= absf(v[0]) * 0.04 else "won", "" if trio else s.players[win[0]].name)
	var note := ""
	if _ph.get("trophyMove"):
		note = "Der Sieger nimmt dem Verlierer einen Pokal ab!"
	elif _ph.get("trophy"):
		note = "Der Verlierer hatte keinen Pokal, also gibt es 20 Konfetti."
	elif _ph.get("duel"):
		note = "Der Sieger bekommt den Einsatz vom Verlierer."
	var sub := ""
	if trio:
		note = "Teamsieg der drei!"
		var z: Dictionary = Spiele.SOLO_PRIZE
		sub = ["", "Der Beste bekommt %d Konfetti, die anderen je %d.", "Die Besten bekommen je %d Konfetti, der andere %d."][win.size()] % [z.best, z.rest] if win.size() < 3 else "Alle gleich gut, je %d Konfetti." % z.best
	if note != "":
		body.add_child(Ui.pill(note, sub))
	if wide:
		body.add_child(Ui.space())
	var l := Ui.col(12)
	body.add_child(l)
	var at := 0.9
	var cards := []
	var value := func(id: String) -> String: return Spiele.text_of(def, _ph.scores.get(id))
	# Lange Werte brechen um. Einzeilig schöben sie die ganze Seite aus dem Bild
	var small := func(text: String) -> Label:
		var x := Ui.label(text, 25, false, Ui.SOFT)
		x.add_theme_constant_override("line_spacing", -6)
		return x
	if _ph.teams.size() == 2 and _ph.teams.all(func(t: Array) -> bool: return t.size() == 2):
		# Eine Zeile je Team, was für beide gilt steht nur einmal da
		for t: Array in [crew] + _ph.teams.filter(func(q: Array) -> bool: return q != crew) if crew.size() else _ph.teams:
			var call_ := func(id: String) -> String: return "Du" if id == Party.me else s.players[id].name
			var one: String = value.call(t[0])
			var side: String = "" if s.settings.mode != "teams" or s.players[t[0]].team != s.players[t[1]].team else "  ·  Rot" if s.players[t[0]].team else "  ·  Blau"
			var c := _card(" & ".join(t.map(call_)) + side, t.map(func(id: String) -> Control: return Ui.pic("head_" + s.players[id].char, 60)), 1 if t == crew or crew.is_empty() else 2, t == crew,
				small.call(one if one == value.call(t[1]) else "\n".join(t.map(func(id: String) -> String: return "%s: %s" % [call_.call(id), value.call(id)]))))
			_gain(c, int(_ph.rewards.get(t[0], 0)), 0, true)
			cards.append(c)
	else:
		for i in order.size():
			var id: String = order[i]
			var c := _line(id, i + 1, id in crew, small.call(value.call(id)))
			var tm: Dictionary = _ph.get("trophyMove") if _ph.get("trophyMove") else {}
			_gain(c, int(_ph.rewards.get(id, 0)), 1 if tm.get("to") == id else -1 if tm.get("from") == id else 0)
			cards.append(c)
	for c: Control in cards:
		c.custom_minimum_size.y = ROW - 12
		l.add_child(c)
		if c.has_meta("n"):
			_later(at, _pop.bind(c))
			at += 0.35
	if wide:
		body.add_child(Ui.space())
	_ready_at = _t + at + 0.4
	if Party.me in crew:
		Sfx.fanfare(0.8)

# ---------- Zwischenstand ----------

static func places(l: Array, val: Callable) -> Array:
	var out := []
	for i in l.size():
		out.append(out[i - 1] if i and val.call(l[i]) == val.call(l[i - 1]) else i + 1)
	return out

func _stand() -> void:
	var s := Party.s
	var ps: Array = s.players.values()
	var gain := func(p: Dictionary) -> int: return int(_ph.rewards.get(p.id, 0))
	var old := func(p: Dictionary) -> Array: return [p.trophies, maxi(0, p.confetti - gain.call(p))]
	var new_ := func(p: Dictionary) -> Array: return [p.trophies, p.confetti]
	var by := func(val: Callable) -> Array: return Bots.sorted(ps, func(a: Dictionary, b: Dictionary) -> int:
		var x: Array = val.call(a)
		var y: Array = val.call(b)
		return y[0] - x[0] if x[0] != y[0] else y[1] - x[1])
	var left: int = s.settings.rounds - s.round
	_head("Zwischenstand", "Nur Minispiele" if s.settings.mgOnly else "Noch %d %s" % [left, "Runde" if left == 1 else "Runden"] if left > 0 else "Gleich kommt das Finale")
	_talk("stand")
	if wide:
		body.add_child(Ui.space())
	if s.settings.mode == "teams":
		body.add_child(sums(ps))
	_list = Control.new()
	_list.custom_minimum_size.y = ps.size() * ROW
	_list.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body.add_child(_list)
	if wide:
		body.add_child(Ui.space())
	var first: Array = by.call(old)
	var pl := places(first, old)
	for i in first.size():
		var p: Dictionary = first[i]
		var num := Ui.count("confetti", old.call(p)[1], 26)
		var c := _line(p.id, pl[i], pl[i] == 1, Ui.row([Ui.count("trophy", p.trophies, 26), num], 16))
		_gain(c, gain.call(p))
		c.anchor_right = 1
		c.offset_top = i * ROW
		c.offset_bottom = i * ROW + ROW - 12
		_list.add_child(c)
		_rows[p.id] = c
		if gain.call(p):
			_later(1.3 + i * 0.12, func() -> void:
				_pop(c)
				_counts.append([num.get_child(1), old.call(p)[1], p.confetti, _t]))
	var sort_at := 3.2 + ps.size() * 0.12
	_later(sort_at, func() -> void:
		var rank: Array = by.call(new_)
		var now_ := places(rank, new_)
		var moved := false
		for i in rank.size():
			var c: Control = _rows[rank[i].id]
			moved = moved or absf(c.offset_top - i * ROW) > 1
			(c.get_meta("no") as Label).text = str(now_[i])
			c.add_theme_stylebox_override("panel", Ui.box(Kit.SUN if now_[i] == 1 else Kit.CREAM, 24, 4, 5, 12))
			c.z_index = 1 if c.offset_top > i * ROW else 0
			var tw := create_tween().set_parallel().set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
			tw.tween_property(c, "offset_top", i * ROW, 0.8)
			tw.tween_property(c, "offset_bottom", i * ROW + ROW - 12, 0.8)
		if moved:
			Sfx.play("go", 0.5)
		_title.text = "Du führst!" if rank[0].id == Party.me else "%s führt!" % rank[0].name
		if rank.size() > 1 and now_[1] == 1:
			_title.text = "Gleichauf an der Spitze!"
		_later(0.9, func() -> void:
			party(middle(_rows[rank[0].id]), 30, 560)
			Sfx.play("item", 0.6)))
	_ready_at = _t + sort_at + 1.2

func update() -> void:
	if Party.s.phase.k != "mgResult":
		return
	_ph = Party.s.phase
	if not _ok:
		return
	var s := Party.s
	var ok: Array = _ph.get("ok", [])
	var me := Party.me if s.players.has(Party.me) else ""
	var wait_: Array = s.players.values().filter(func(p: Dictionary) -> bool: return not p.bot and p.connected and p.id not in ok)
	var key := str([_t >= _ready_at, ok, wait_.size()])
	if key == _last:
		return
	_last = key
	wipe(_ok)
	_ok.custom_minimum_size.y = 170
	if _t < _ready_at:
		return
	if (me != "" and me not in ok) or (me == "" and Party.is_host()):
		var b := Ui.button("Zum Zwischenstand" if step != "stand" else "Nächstes Minispiel" if s.settings.mgOnly and s.round < s.settings.rounds else "Zum Finale" if s.round >= s.settings.rounds and not _ph.get("duel") else "Zurück zum Brett", Ui.PINK, func() -> void: Party.act({t = "ok"}), 44)
		b.custom_minimum_size.y = 118
		_ok.add_child(b)
	var others: Array = wait_.filter(func(p: Dictionary) -> bool: return p.id != me)
	if others.size():
		_ok.add_child(Ui.centered(Ui.label(("Warte auf " if me in ok else "Noch nicht fertig: ") + ", ".join(others.map(func(p: Dictionary) -> String: return p.name)), 26, false, Color.WHITE)))

func _process(dt: float) -> void:
	_t += dt
	if _t >= _ready_at and _last.begins_with("[false"):
		update()
	for q: Array in _todo.duplicate():
		if _t >= q[0]:
			_todo.erase(q)
			q[1].call()
	for q: Array in _counts:
		var e := 1 - pow(1 - clampf((_t - q[3]) / 1.4, 0, 1), 3)
		var text := str(roundi(lerpf(q[1], q[2], e)))
		if q[0].text != text:
			q[0].text = text
			Sfx.play("tick", 0.5)
