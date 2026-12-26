class_name Ehrung
extends Seite
## Zum Schluss das Treppchen. Den Bonus-Pokal gibt es davor (finale.gd)

var mk: Mister
var bub: Ui.Bubble

func _ready() -> void:
	add_child(Ui.fill(Buehne.new()))
	add_child(Control.new())
	Ui.confetti(self, Vector2(main.get_viewport().get_visible_rect().size.x / 2, -20), 60, 150, true)
	setup(40)
	_over()

func _talk(o: String, name_ := "") -> void:
	var q := talker(body, 230.0 if not wide else 170.0, 30 if not wide else 27)
	mk = q[0]
	bub = q[1]
	var l := Mister.pick(o, seed_of(o), name_)
	bub.visible = l.size() > 0
	if l.size():
		mk.set_mood(l.mood, l.pose)
		mk.say(bub.text, l.text)

func _over() -> void:
	var s := Party.s
	var teams: bool = s.settings.mode == "teams"
	var rank: Array = s.phase.ranking.map(func(id: String) -> Dictionary: return s.players[id])
	var head := "Du gewinnst!" if rank[0].id == Party.me else "%s gewinnt!" % rank[0].name
	if teams:
		var sum: int = rank.reduce(func(n: int, p: Dictionary) -> int: return n + (p.trophies if p.team == rank[0].team else 0), 0)
		head = "Team %s gewinnt mit %s!" % ["Rot" if rank[0].team else "Blau", "einem Pokal" if sum == 1 else "%d Pokalen" % sum]
	hero.add_child(Ui.big_title(head, 76 if not teams else 60))
	# Im Team stehen beide Sieger oben, sonst das klassische Treppchen
	var stage := Ui.row([], 6)
	stage.alignment = BoxContainer.ALIGNMENT_CENTER
	stage.custom_minimum_size.y = 470
	for i: int in ([2, 0, 1, 3] if teams else [1, 0, 2]):
		if i >= rank.size():
			continue
		var place: int = (1 if rank[i].team == rank[0].team else 2) if teams else i + 1
		var v := Ui.col(0)
		v.alignment = BoxContainer.ALIGNMENT_END
		var w := (150.0 if teams else 204.0)
		if i == 0:
			var c := Ui.pic("cup", w * 0.45)
			c.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			v.add_child(c)
		var f := Ui.pic(("cheer_" if place == 1 else "fig_") + rank[i].char, w)
		f.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		v.add_child(f)
		var block := PanelContainer.new()
		var bx := Ui.box([Kit.SUN, Color("d9d6e6"), Color("e0a16b")][place - 1], 14, 4, 0, 6)
		block.add_theme_stylebox_override("panel", bx)
		block.custom_minimum_size = Vector2(w, [150.0, 100.0, 66.0][place - 1])
		block.add_child(Ui.centered(Ui.one_line(str(place), 48, true)))
		v.add_child(block)
		stage.add_child(v)
	hero.add_child(stage)
	if wide:
		body.add_child(Ui.space())
	_talk("over", "Team " + ("Rot" if rank[0].team else "Blau") if teams else rank[0].name)
	var l := Ui.col(10)
	body.add_child(l)
	for i in rank.size():
		var p: Dictionary = rank[i]
		var c := Ui.panel(Kit.SUN if i == 0 else Kit.CREAM.lerp(Spielbrett.TEAM[p.team], 0.3) if teams else Kit.CREAM, 22, 12)
		var n := Ui.name_line("Du" if p.id == Party.me else p.name, 32)
		c.add_child(Ui.row([Ui.pic("head_" + p.char, 60), n, Ui.count("trophy", p.trophies, 32), Ui.count("confetti", p.confetti, 32)], 16))
		l.add_child(c)
	Sfx.play("win", 0.9)
	var row := [Ui.button("Zum Start", Kit.CREAM, main.quit, 36)]
	if Party.is_host():
		row.append(Ui.button("Nochmal!", Ui.PINK, func() -> void: Party.act({t = "lobby"}), 44))
	for b: Button in row:
		b.custom_minimum_size.y = 112
	foot.add_child(Ui.row(row, 14, true))
