class_name Warteraum
extends Seite
## Vor der Partie: Code, wer schon da ist, und beim Gastgeber die Regeln für die Partie.

var _key := ""
var _pics := {}

func _ready() -> void:
	setup(24)
	update()

func set_(patch: Dictionary) -> void:
	Party.act({t = "settings", patch = patch})
	Party.keep_rules()

func update() -> void:
	var s := Party.s
	var key := str([s.players, s.settings, Net.code])
	if key == _key:
		return
	_key = key
	var keep := scroll.scroll_vertical
	wipe(body)
	wipe(hero)
	wipe(foot)
	var st: Dictionary = s.settings
	var host := Party.is_host()
	var solo := Party.role == "solo"
	var humans: Array = s.players.values()
	var teams: bool = st.mode == "teams"
	var bots := maxi(0, st.total - humans.size())
	var head := Ui.one_line("Allein gegen Bots" if solo else "Deine Party", 44, true, Color.WHITE)
	head.add_theme_color_override("font_outline_color", Kit.INK)
	head.add_theme_constant_override("outline_size", 14)
	head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var out := Ui.button("Verlassen", Kit.CREAM, main.leave, 26)
	out.custom_minimum_size = Vector2(170, 70)
	hero.add_child(Ui.row([head, out]))
	if not solo:
		_code(host)
	_seats(humans, bots, teams, host)
	if Party.me != "" and s.players.has(Party.me):
		# Quer ist links neben dem QR-Code kein Platz mehr
		var l := sheet(body if wide and host and not solo else hero, 12)
		ask(l, "Deine Figur")
		var mine: Dictionary = s.players[Party.me]
		animals(l, mine.char, humans.filter(func(p: Dictionary) -> bool: return p.id != Party.me).map(func(p: Dictionary) -> String: return p.char), func(c: String) -> void:
			Party.set_me(Party.my_name, c)
			Party.act({t = "setChar", char = c}))
	if host:
		if not st.mgOnly:
			_boards(st)
		_rules(st, humans.size(), teams)
	elif not st.mgOnly:
		var l := sheet(body, 2)
		var name_ := Ui.label("%s, %d Runden" % [Brett.by_id(st.board).name, st.rounds], 32, true)
		name_.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		l.add_child(Ui.row([Ui.pic("board_" + st.board, 110), name_], 16))
	var line: String = ["Noch ist niemand da.", "Einer ist da", "Zwei sind da", "Drei sind da", "Alle vier sind da!"][humans.size()]
	var free := 4 - humans.size()
	if humans.size() and free:
		line += ", %s noch frei." % ("ein Platz ist" if free == 1 else "%d Plätze sind" % free)
	var foot_ := Ui.centered(Ui.label(line if host and not solo else "Gleich geht es los, der Gastgeber drückt den Knopf." if not host else "", 28, true, Color.WHITE))
	foot_.add_theme_color_override("font_outline_color", Kit.INK)
	foot_.add_theme_constant_override("outline_size", 10)
	if foot_.text != "":
		foot.add_child(foot_)
	if host:
		var b := Ui.button("Spiel starten", Ui.PINK, func() -> void:
			Sfx.play("go", 0.8)
			Party.act({t = "start"}), 48)
		b.custom_minimum_size.y = 124
		b.disabled = humans.is_empty()
		foot.add_child(b)
	(func() -> void: scroll.scroll_vertical = keep).call_deferred()

func _code(host: bool) -> void:
	var l := sheet(hero, 4)
	if host and Net.code != "":
		# Kamera draufhalten und schon ist man drin. Am Fernseher groß, denn dort steht man weiter weg
		var side := 210.0 if not wide else 300.0 if Party.tv else 230.0
		var t := Ui.col(4)
		t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		t.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		t.add_child(Ui.label("Mit der Kamera scannen oder den Code eingeben:", 25, false, Ui.SOFT))
		t.add_child(Ui.one_line(" ".join(Array(Net.code.split(""))), 74, true))
		var go := Ui.button("Link teilen", Kit.SUN, main.invite, 28)
		go.custom_minimum_size.y = 72
		t.add_child(go)
		l.add_child(Ui.row([Qr.new(main.link(), side), t], 20))
		l.add_child(Ui.label("Mit der App: „Mitspielen“. Im Browser (iPhone, Laptop): %s" % main.ADDRESS, 23, false, Ui.SOFT))
	elif host:
		l.add_child(Ui.label("Partie im WLAN", 38, true))
		l.add_child(Ui.label("Gerade ohne Internet: Die anderen öffnen die App im selben WLAN oder in deinem Hotspot. Die Partie erscheint dort von selbst.", 26))
	elif Party.guest():
		l.add_child(Ui.label("Es ist voll", 38, true))
		l.add_child(Ui.label("Vier spielen schon mit, du schaust zu. Wird vor dem Start ein Platz frei, bist du automatisch dabei.", 26))
	else:
		l.add_child(Ui.label("Du bist drin!", 38, true))
		if Net.code != "":
			l.add_child(Ui.label("Code %s, falls noch jemand dazukommt." % Net.code, 26, false, Ui.SOFT))

func _seats(humans: Array, bots: int, teams: bool, host: bool) -> void:
	var g := GridContainer.new()
	g.columns = 4
	g.add_theme_constant_override("h_separation", 10)
	for i in 4:
		var p: Dictionary = humans[i] if i < humans.size() else {}
		var c := PanelContainer.new()
		c.add_theme_stylebox_override("panel", Ui.box(Kit.CREAM if p.size() else Color(1, 1, 1, 0.55), 26, 4, 6, 10))
		c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		c.custom_minimum_size.x = 100
		var v := Ui.col(2)
		c.add_child(v)
		if p.size():
			var f := Ui.pic("fig_" + p.char, 120)
			f.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			v.add_child(f)
			var n := Ui.centered(Ui.one_line("Du" if p.id == Party.me else p.name, 27, true))
			n.clip_text = true
			v.add_child(n)
			if teams:
				var b := Ui.button("Rot" if p.team else "Blau", Spielbrett.TEAM[p.team], func() -> void:
					if host:
						Party.act({t = "setTeam", pid = p.id, team = 0 if p.team else 1}), 24)
				b.custom_minimum_size.y = 56
				v.add_child(b)
			else:
				v.add_child(Ui.centered(Ui.one_line("Gastgeber" if p.id == Party.s.get("hostPid") else "ist kurz weg" if not p.connected else "ist bereit", 21, false, Ui.SOFT)))
		else:
			var bot := i - humans.size() < bots
			var h := Control.new()
			h.custom_minimum_size.y = 120
			h.mouse_filter = Control.MOUSE_FILTER_IGNORE
			h.add_child(Ui.fill(Ui.pic("z_plus", 60), 30, 30, 30, 30))
			v.add_child(h)
			v.add_child(Ui.centered(Ui.one_line("Bot" if bot else "frei", 27, true, Ui.SOFT)))
			v.add_child(Ui.centered(Ui.one_line("oder ihr" if bot and Party.role != "solo" else "", 21, false, Ui.SOFT)))
		g.add_child(c)
	hero.add_child(g)

const SUB := {konfetti = "Vier Inseln, eine Fähre", insel = "Klein und schnell", torte = "Rundherum und hinauf"}

func _boards(st: Dictionary) -> void:
	var row := []
	for id: String in Brett.all():
		var on: bool = id == st.board
		var v := Ui.col(2)
		var pic := Ui.pic("board_" + id, 150)
		pic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		pic.custom_minimum_size = Vector2(80, 150)
		pic.clip_contents = true
		v.add_child(pic)
		v.add_child(Ui.centered(Ui.label(Brett.by_id(id).name, 25, true)))
		v.add_child(Ui.centered(Ui.label(SUB.get(id, ""), 20, false, Ui.SOFT)))
		var b := Ui.card(v, Kit.SUN if on else Kit.CREAM, func() -> void: set_({board = id, rounds = Brett.by_id(id).rounds if st.rounds == Brett.by_id(st.board).rounds else st.rounds}), 10)
		row.append(b)
	body.add_child(Ui.row(row, 10, true))

func _rules(st: Dictionary, humans: int, teams: bool) -> void:
	var l := sheet(body, 12)
	ask(l, "Was wird gespielt?")
	opts(l, [[false, "Mit Brett"], [true, "Nur Minispiele"]], st.mgOnly, func(v: bool) -> void:
		set_({mgOnly = v, rounds = 10 if v else Brett.by_id(st.board).rounds}))
	ask(l, "Modus")
	opts(l, [["ffa", "Jeder für sich"], ["teams", "2 gegen 2"]], st.mode, func(v: String) -> void: set_({mode = v}))
	if teams:
		l.add_child(Ui.label("Tipp oben auf Blau oder Rot, um jemanden ins andere Team zu setzen.", 24, false, Ui.SOFT))
	else:
		ask(l, "Wie viele spielen mit?")
		opts(l, [[2, "Zwei"], [3, "Drei"], [4, "Vier"]], st.total, func(v: int) -> void: set_({total = v}), func(v: int) -> bool: return v < humans)
	ask(l, "Wie gut sind die Bots?")
	opts(l, [["easy", "Leicht"], ["medium", "Mittel"], ["hard", "Schwer"]], st.botDiff, func(v: String) -> void: set_({botDiff = v}))
	ask(l, "Anzahl Minispiele" if st.mgOnly else "Runden")
	var rec: int = Brett.by_id(st.board).rounds
	var min_: int = 5 if st.mgOnly else Brett.ROUNDS.min
	var less := Ui.button("−", Color("fffdf6"), func() -> void: set_({rounds = st.rounds - Brett.ROUNDS.step}), 44)
	var more := Ui.button("+", Color("fffdf6"), func() -> void: set_({rounds = st.rounds + Brett.ROUNDS.step}), 44)
	less.disabled = st.rounds - Brett.ROUNDS.step < min_
	more.disabled = st.rounds + Brett.ROUNDS.step > Brett.ROUNDS.max
	for b: Button in [less, more]:
		b.custom_minimum_size = Vector2(110, 80)
		if b.disabled:
			b.modulate.a = 0.45
	var num := Ui.col(0)
	num.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	num.add_child(Ui.centered(Ui.one_line(str(st.rounds), 50, true)))
	if not st.mgOnly:
		num.add_child(Ui.centered(Ui.one_line("empfohlen" if st.rounds == rec else "empfohlen sind %d" % rec, 22, false, Ui.SOFT)))
	l.add_child(Ui.row([less, num, more]))
	if st.mgOnly:
		var all: Array = Spiele.all().filter(func(m: Dictionary) -> bool: return Spiele.fits(m, st.total))
		var in_cat := func(c: String) -> Array: return all.filter(func(m: Dictionary) -> bool: return c == "" or c in m.slots)
		var cats := [["", "Alle (%d)" % all.size()]]
		for c: String in Spiele.SLOT_LABEL:
			cats.append([c, "%s (%d)" % [Spiele.SLOT_LABEL[c], in_cat.call(c).size()]])
		ask(l, "Kategorie")
		opts(l, cats, st.mgCat, func(c: String) -> void: set_({mgCat = c}), func(c: String) -> bool: return in_cat.call(c).is_empty(), 2)
		ask(l, "Welches Minispiel?")
		opts(l, [["", "Alle der Reihe nach"]] + in_cat.call(st.mgCat).map(func(m: Dictionary) -> Array: return [m.id, m.name]), st.mgPick, func(g: String) -> void: set_({mgPick = g}), Callable(), 2)
