class_name Finale
extends Seite
## Der Bonus-Pokal, auf allen Geräten von allein und gleich: erst wer wie viele Pokale hat, dann unter Trommelwirbel
## Schritt für Schritt (beim Wandervogel Augenzahl für Augenzahl), wie die Zahlen zustande kamen, und erst ganz zuletzt der Sieger.
## Weiter geht es, wenn alle getippt haben.

const VIOLET := Color("9b5de5")
## So lange dürfen alle Schritte zusammen dauern
const LONG := 12.0
## Schon bis zum Schluss gesehen? Dann nicht noch einmal von vorn, etwa nach dem Drehen des Handys
static var _seen := 0

var id := ""
var win := ""
var steps: Array = []
var mk: Mister
var bub: Ui.Bubble
var over := false
## Hohes Handy: alles etwas größer
var roomy := false
var _t := 0.0
var _todo: Array = []
var _drum := 0.0
var _beat := 0.0
var _stage: VBoxContainer
var _rows := {}
var _sum := {}
## Balken reichen nie ganz bis zum Rand, sonst verriete der erste volle den Sieger
var _most := 1.0
var _btns: VBoxContainer
var _last := "?"

## Ein Würfel von vorn
class Auge extends Control:
	var n := 1
	func _init(n_: int, size_: float) -> void:
		n = n_
		custom_minimum_size = Vector2(size_, size_)
		mouse_filter = Control.MOUSE_FILTER_IGNORE
	func _draw() -> void:
		var w := custom_minimum_size.x
		draw_style_box(Ui.box(Color.WHITE, int(w * 0.22), 5, 5, 0), Rect2(Vector2(0, (size.y - w) / 2), Vector2(w, w)))
		for p: Array in Wuerfel.PIPS[n]:
			draw_circle(Vector2(w / 2 + p[0] * w * 0.25, size.y / 2 - p[1] * w * 0.25), w * (0.13 if n == 1 else 0.09), Kit.INK, true, -1.0, true)

func _ready() -> void:
	add_child(Ui.fill(Buehne.new()))
	setup(34)
	roomy = not wide and view.y - main.top_ - main.low_ > 1440
	var s := Party.s
	id = s.get("bonus", "mgWins")
	win = s.phase.awards[0].pids[0] if s.phase.awards.size() and s.phase.awards[0].pids.size() else ""
	steps = Bonus.tale(s, id)
	_most = maxf(1, s.players.values().map(func(p: Dictionary) -> int: return Bonus.value(p, id)).max()) * 1.12
	_btns = Ui.col(8)
	_btns.custom_minimum_size.y = 170
	_btns.alignment = BoxContainer.ALIGNMENT_END
	foot.add_child(_btns)
	if _seen == _key():
		_open()
		_end()
	else:
		_stand()
	update()

func _key() -> int:
	return hash([Party.s.get("code", ""), Party.s.order, Party.s.round, Party.s.phase.awards])

func _later(sec: float, f: Callable) -> void:
	_todo.append([_t + sec, f])

func _say(o: String, name_ := "", then := Callable()) -> void:
	var l := Mister.pick(o, seed_of(o), name_)
	mk.set_mood(l.mood, l.pose)
	mk.hop()
	bub.modulate.a = 1
	mk.say(bub.text, l.text, then)

func _mister(into: Container) -> void:
	var q := talker(into, 210.0 if not wide else 170.0, 30 if not wide else 27)
	mk = q[0]
	bub = q[1]
	bub.modulate.a = 0

static func _pop(c: Control) -> void:
	c.pivot_offset = c.size / 2
	c.scale = Vector2.ONE * 0.4
	c.create_tween().tween_property(c, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)

func _name(pid: String) -> String:
	return "Du" if pid == Party.me else Party.s.players[pid].name

# ---------- Erst der Stand: Den Bonus-Pokal hat der Gastgeber schon vergeben, hier fehlt er noch ----------

func _before(plus := "") -> Dictionary:
	var all := {}
	for pid: String in Party.s.players:
		var p: Dictionary = Party.s.players[pid].duplicate()
		p.trophies += int(pid == plus) - int(pid == win)
		all[pid] = p
	return all

## Kann der eine Pokal noch etwas daran ändern, wer vorn liegt?
func _undecided() -> bool:
	var first := func(all: Dictionary) -> Variant:
		var pid: String = Partie.ranking({players = all, settings = Party.s.settings})[0]
		return all[pid].team if Party.s.settings.mode == "teams" else pid
	var now_: Variant = first.call(_before())
	return Party.s.players.keys().any(func(pid: String) -> bool: return first.call(_before(pid)) != now_)

func _stand() -> void:
	var all := _before()
	var rank: Array = Partie.ranking({players = all, settings = Party.s.settings})
	if wide:
		hero.add_child(Ui.space())
	hero.add_child(Ui.centered(Ui.label("Die Runden sind vorbei", 30, true, Kit.SUN)))
	hero.add_child(Ui.big_title("So viele Pokale habt ihr", 62))
	if wide:
		_mister(hero)
		hero.add_child(Ui.space())
		body.add_child(Ui.space())
	if Party.s.settings.mode == "teams":
		body.add_child(sums(all.values()))
	var l := Ui.col(12)
	body.add_child(l)
	var rows := []
	for pid: String in rank:
		var p: Dictionary = all[pid]
		var c := PanelContainer.new()
		c.add_theme_stylebox_override("panel", Ui.box(Kit.CREAM, 24, 4, 5, 14))
		c.custom_minimum_size.y = 118 if roomy else 100
		var n := Ui.name_line(_name(pid), 32)
		var cups := Ui.row([], 2)
		if p.trophies > 5:
			cups.add_child(Ui.one_line("%d ×" % p.trophies, 40, true))
		elif p.trophies == 0:
			cups.add_child(Ui.one_line("noch keiner", 26, false, Ui.SOFT))
		for k in (1 if p.trophies > 5 else p.trophies):
			cups.add_child(Ui.pic("z_trophy", 52))
		c.add_child(Ui.row([Ui.pic("head_" + p.char, 72), n, cups], 14))
		c.modulate.a = 0
		l.add_child(c)
		rows.append(c)
	if wide:
		body.add_child(Ui.space())
	else:
		_mister(body)
	# Der Letzte zuerst, der Erste zuletzt
	var at := 0.6
	for i in range(rows.size() - 1, -1, -1):
		_later(at, func() -> void:
			rows[i].modulate.a = 1
			_pop(rows[i])
			Sfx.play("plus", 0.6, 1.0 + (rows.size() - 1 - i) * 0.12))
		at += 0.6
	_later(at + 0.5, func() -> void:
		_say("bonusOpen" if _undecided() else "bonusStand", "", func() -> void: _later(2.6, _open.bind(true))))

# ---------- Dann die Auflösung ----------

func _open(play := false) -> void:
	var q: Dictionary = Bonus.ALL[id]
	mk.hush() if mk else null
	wipe(body)
	if hero != body:
		wipe(hero)
		hero.add_child(Ui.space())
	hero.add_child(Ui.centered(Ui.label("Der Bonus-Pokal", 30, true, Kit.SUN)))
	hero.add_child(Ui.big_title(q.title, 72))
	hero.add_child(Ui.centered(Ui.label(q.rule, 27, false, Color.WHITE)))
	var p := Ui.panel(Kit.CREAM, 32, 20)
	p.custom_minimum_size.y = 290 if roomy else 236
	_stage = Ui.col(4)
	_stage.alignment = BoxContainer.ALIGNMENT_CENTER
	p.add_child(_stage)
	hero.add_child(p)
	if wide:
		hero.add_child(Ui.space())
		body.add_child(Ui.space())
	_show_pics([Ui.pic("bonus_" + id, 220 if roomy else 180)])
	var l := sheet(body, 16 if roomy else 6)
	_rows = {}
	_sum = {}
	for pid: String in Party.s.order:
		_rows[pid] = _row(pid)
		_sum[pid] = 0
		l.add_child(_rows[pid].c)
	if wide:
		body.add_child(Ui.space())
	_mister(body)
	if play:
		_drum = 0.25
		_say("bonus", "", func() -> void: _later(1.6, _step.bind(0)))

func _row(pid: String) -> Dictionary:
	var c := PanelContainer.new()
	var gain := Ui.one_line("", 28, true, Color("1f8f57"))
	var n := Ui.name_line(_name(pid), 26)
	var b := Ui.bar(VIOLET)
	b.custom_minimum_size.y = 28
	b.max_value = _most
	b.step = 0
	b.value = 0
	var v := Ui.col(0)
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.add_child(Ui.row([n, gain], 8))
	v.add_child(b)
	var num := Ui.one_line("0", 42, true)
	num.custom_minimum_size.x = 84
	num.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	num.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	c.add_child(Ui.row([Ui.pic("head_" + Party.s.players[pid].char, 62), v, num], 12))
	var r := {c = c, gain = gain, bar = b, num = num, lead = true}
	_lead(r, false)
	return r

## Wer gerade vorn liegt, leuchtet
func _lead(r: Dictionary, on: bool) -> void:
	if r.lead == on:
		return
	r.lead = on
	var bg := Ui.box(Kit.SUN if on else Color(Kit.SUN, 0), 20, 0, 0, 8)
	bg.shadow_size = 0
	r.c.add_theme_stylebox_override("panel", bg)

func _leaders() -> void:
	var top: int = _sum.values().max()
	for pid: String in _rows:
		_lead(_rows[pid], top > 0 and _sum[pid] == top)

func _show_pics(l: Array, title := "", sub := "") -> void:
	wipe(_stage)
	var r := Ui.row(l, 10)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	_stage.add_child(r)
	if title != "":
		_stage.add_child(Ui.centered(Ui.label(title, 38, true)))
	if sub != "":
		_stage.add_child(Ui.centered(Ui.label(sub, 24, false, Ui.SOFT)))
	_pop.call_deferred(_stage)

func _step(i: int) -> void:
	if i >= steps.size():
		_later(0.9 if steps.size() else 0.0, _end)
		return
	var q: Dictionary = steps[i]
	var last := i == steps.size() - 1
	var sec := clampf(LONG / steps.size(), 0.6, 1.9)
	for pid: String in _rows:
		_rows[pid].gain.text = ""
	_show_pics([Auge.new(q.die, 140 if roomy else 116) if q.has("die") else Ui.pic(q.pic, 160 if roomy else 130)], q.title, "%d von %d" % [i + 1, steps.size()] if steps.size() > 1 else "")
	Sfx.play("tap", 0.6)
	_drum = 0.25 + 0.35 * i / steps.size()
	var wait_ := 0.3 if sec < 1.0 else 0.6
	if last and steps.size() > 1:
		# Vor dem letzten Schritt hält er alle noch einmal hin
		_say("bonusLast")
		_drum = 0.8
		wait_ = 2.6
	_later(wait_, _give.bind(q, i, sec))
	_later(wait_ + sec, _step.bind(i + 1))

func _give(q: Dictionary, i: int, sec: float) -> void:
	for pid: String in q.add:
		var n := int(q.add[pid])
		if not n or not _rows.has(pid):
			continue
		var r: Dictionary = _rows[pid]
		var from: int = _sum[pid]
		_sum[pid] += n
		r.gain.text = "%d × %d" % [n / q.each, q.each] if q.each > 1 else ("+%d" if n > 0 else "−%d") % absi(n)
		_pop.call_deferred(r.gain)
		var tw := create_tween().set_parallel()
		tw.tween_property(r.bar, "value", _sum[pid], minf(0.6, sec * 0.6)).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
		tw.tween_method(func(v: float) -> void: r.num.text = str(roundi(v)), float(from), float(_sum[pid]), minf(0.6, sec * 0.6))
	Sfx.play("plus", 0.7, 0.8 + 0.6 * i / steps.size())
	_leaders()

func _end() -> void:
	over = true
	_seen = _key()
	_todo.clear()
	_drum = 0
	mk.hush()
	var s := Party.s
	for pid: String in _rows:
		var r: Dictionary = _rows[pid]
		_sum[pid] = Bonus.value(s.players[pid], id)
		r.gain.text = "Bonus-Pokal!" if pid == win else ""
		r.num.text = str(_sum[pid])
		r.bar.value = _sum[pid]
		_lead(r, pid == win)
	if win == "":
		_show_pics([Ui.pic("cup_bonus", 130)], "Diesmal geht er an niemanden.")
		_say("bonusNone")
	else:
		var tie: bool = _sum.values().count(_sum[win]) > 1
		_show_pics([Ui.pic("cup_bonus", 120), Ui.pic("cheer_" + s.players[win].char, 180 if roomy else 150)], "Du bekommst den Bonus-Pokal!" if win == Party.me else "%s bekommt den Bonus-Pokal!" % s.players[win].name, "Gleichstand: Wer weiter hinten liegt, bekommt ihn." if tie else "")
		_say("bonusWon", s.players[win].name)
		Sfx.play("boom", 0.5)
		Sfx.play("trophy", 0.9)
		Sfx.buzz(80 if win == Party.me else 25)
		party.call_deferred(Vector2(view.x / 2, view.y * 0.3), 70, 800)
	update()

func update() -> void:
	if Party.s.phase.k != "final" or not _btns:
		return
	var s := Party.s
	var ok: Array = s.phase.get("ok", [])
	var me := Party.me if s.players.has(Party.me) else ""
	var others: Array = s.players.values().filter(func(p: Dictionary) -> bool: return not p.bot and p.connected and p.id not in ok and p.id != me)
	var key := str([over, ok, others.size()])
	if key == _last:
		return
	_last = key
	wipe(_btns)
	if me != "" and not over:
		var b := Ui.button("Überspringen", Color("e5d4ff"), _jump, 28)
		b.custom_minimum_size.y = 70
		_btns.add_child(b)
		return
	if over and ((me != "" and me not in ok) or (me == "" and Party.is_host())):
		var b := Ui.button("Zur Siegerehrung", Kit.SUN, func() -> void: Party.act({t = "ok"}), 44)
		b.custom_minimum_size.y = 118
		_btns.add_child(b)
	elif me != "" and others.size() and Party.is_host():
		var b := Ui.button("Trotzdem weiter", Color("e5d4ff"), func() -> void: Party.act({t = "skip"}), 28)
		b.custom_minimum_size.y = 70
		_btns.add_child(b)
	if over and others.size():
		_btns.add_child(Ui.centered(Ui.label(("Warte auf " if me in ok else "Noch nicht fertig: ") + ", ".join(others.map(func(p: Dictionary) -> String: return p.name)), 26, false, Color.WHITE)))

func _jump() -> void:
	_todo.clear()
	if _rows.is_empty():
		_open()
	_end()

func _process(dt: float) -> void:
	_t += dt
	_beat -= dt
	if _drum > 0 and _beat <= 0:
		_beat = 0.5
		Sfx.play("wirbel", _drum)
	for q: Array in _todo.duplicate():
		if _t >= q[0] and q in _todo:
			_todo.erase(q)
			q[1].call()
