extends RtGame
## Kullerlift: Jeder hebt ein Ende der Stange, die Kugel rollt an den Löchern vorbei zum Stern. Gerechnet wird in lift_sim.gd.

## So weit steht das Brett über dem Bühnenboden
const Y0 := 0.55
const N := 7
const ENDS: Array[Color] = [Color("ffd166"), Color("2bd46f")]
var mine := -1
var boards: Array = []
var rival: Node3D

func make() -> Rt:
	return LiftSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.side(self, "zelt", {tall = 17, front = 3})
	for k in Net.teams.size():
		if me in Net.teams[k]:
			mine = k
	for k in Net.teams.size():
		boards.append(_board(k))
	if mine >= 0:
		# Hochkant sieht man nur das eigene Brett. Ein Fähnchen zeigt, wie weit die anderen sind
		var c: Color = Bau.SUN if mine else Bau.BLUE
		rival = Bau.new().m(Bau.cyl(0.2, 0.2, 0.12, 3), c, 0, 0, 0, {rx = PI / 2, rz = PI / 2, lit = 0.4}).m(Bau.ball(0.17, 12), "e8eefc", 0.32, 0, 0, {lit = 0.3}).node(self)
	if plays:
		var right: bool = Net.teams[mine].find(me) == 1
		main.tasten.setup([{label = "Rechts hoch" if right else "Links hoch", icon = "auf", look = "green" if right else "sun"}])

func _board(k: int) -> Dictionary:
	var g := Node3D.new()
	add_child(g)
	var c: Color = Bau.BLUE if k else Bau.SUN
	var o := {lit = 0.8}
	var b := Bau.new().m(Bau.rbox(5.9, 10.6, 0.4, 0.1), "8a5a34", 0, 5.6 + Y0, -0.62).m(Bau.box(5.4, 10.1, 0.1), "ffe6b8", 0, 5.6 + Y0, -0.38, {lit = 0.25}).m(Bau.rbox(6.3, 0.5, 0.7, 0.12), c, 0, 11 + Y0, -0.5, {lit = 0.2})
	for i in 10:
		b.m(Bau.ico(0.12), "fff6cf", -2.7 + i * 0.6, 11 + Y0, -0.1, o)
	for h: Array in sim.holes:
		b.m(Bau.cyl(LiftSim.HOLE, LiftSim.HOLE, 0.06, 24), "3a2320", h[0], h[1] + Y0, -0.33, {rx = PI / 2}).m(Bau.torus(LiftSim.HOLE, 0.05, 6, 24), "c99a5a", h[0], h[1] + Y0, -0.29)
	var gx: float = sim.goal_x
	var gy := LiftSim.GOAL_Y + Y0
	b.m(Bau.cyl(0.45, 0.45, 0.06, 26), Bau.GREEN, gx, gy, -0.33, {rx = PI / 2, lit = 0.5}).m(Bau.torus(0.47, 0.09, 8, 30), Bau.SUN, gx, gy, -0.27, {lit = 0.4}).m(Bau.star(0.3, 0.5, 0.1), "ffc928", gx, gy - 0.02, -0.26, {lit = 0.5})
	for q: int in [-1, 1]:
		b.m(Bau.cyl(0.035, 0.035, 10.4, 6), "fff3dc", q * 2.62, 5.7 + Y0, -0.12)
	b.node(g)
	var shine := halo(Bau.SUN, 1.7, 0.3)
	hang(g, shine, Vector3(gx, gy, 0))
	var rod := Node3D.new()
	g.add_child(rod)
	Bau.one(Bau.cyl(0.11, 0.11, LiftSim.W * 2 + 0.7, 12), Bau.PINK, {rz = PI / 2, lit = 0.25}).node(rod)
	var knobs: Array = []
	for i in 2:
		var x := 2.62 if i else -2.62
		var h := halo(ENDS[i], 1.6, 0.0)
		hang(g, h, Vector3(x, 0, 0.35))
		knobs.append([Bau.one(Bau.ball(0.27, 18), ENDS[i], {lit = 0.35}).node(g, x, 0, 0.05), h])
	var ball := Bau.new().m(Bau.ball(LiftSim.BALL, 20), "e8eefc", 0, 0, 0, {lit = 0.25}).m(Bau.ico(0.08), "ffffff", -0.09, 0.11, 0.2, {lit = 1.0}).node(g)
	var men: Array = []
	for i in Net.teams[k].size():
		var id: int = Net.teams[k][i]
		var f := fig(id, 1.15)
		hang(g, f, Vector3(3.15 if i else -3.15, 0, 0.9))
		f.rotation.y = -0.45 if i else 0.45
		hang(f, tag(id, 0.008), Vector3(0, 2.15, 0))
		men.append(f)
	return {g = g, rod = rod, knobs = knobs, ball = ball, halo = shine, men = men, st = 0, fall = 0.0}

func look(snap: bool) -> void:
	var one: bool = mine >= 0 and main.upright()
	for k in boards.size():
		boards[k].g.visible = not one or k == mine
		boards[k].g.position.x = 0.0 if one else 4.0 if k else -4.0
	if rival:
		rival.visible = one
	var x := 4.1 if one else 8.0
	main.aim(Vector3(0, 6, 0), 3, 0, [Vector3(-x, 0, 0.9), Vector3(x, 0, 0.9), Vector3(0, 11.9, 0)], 0.1, main.foot() if main.upright() else 0.04, snap)

func frame(dt: float, t: float) -> void:
	if plays:
		steer(0, 0, main.tasten.down(0))
	super(dt, t)

func draw(dt: float, _t: float) -> void:
	for k in boards.size():
		var b: Dictionary = boards[k]
		var o := k * N
		var yl: float = s.w[o]
		var yr: float = s.w[o + 1]
		var st: int = raw.w[o + 3]
		var a := atan2(yr - yl, LiftSim.W * 2)
		var mid := (yl + yr) / 2 + Y0 - LiftSim.BALL - 0.11
		b.rod.position.y = mid
		b.rod.rotation.z = a
		for i in 2:
			var y := mid + tan(a) * (2.62 if i else -2.62)
			b.knobs[i][0].position.y = y
			b.knobs[i][1].position.y = y
			if i < b.men.size():
				var id: int = Net.teams[k][i]
				var on: bool = ib if id == me and plays else raw.p[id][3] == 1
				b.knobs[i][1].material_override.albedo_color.a = 0.6 if on else 0.0
				b.men[i].position.y = breathe(b.men[i], dt) + (absf(sin(time * 9)) * 0.1 if on else 0.0)
		if st == 1:
			# Ins Loch gekullert
			var h: Array = sim.holes[int(raw.w[o + 4])]
			b.fall += dt * 3.4
			b.ball.position = Vector3(h[0], h[1] + Y0, 0.05 - minf(1, b.fall) * 0.35)
			b.ball.scale = Vector3.ONE * maxf(0.01, 1 - b.fall * 0.85)
			b.ball.visible = b.fall < 1.1
			if b.st != 1:
				if k == mine:
					Sfx.play("minus")
					Sfx.buzz(100)
					main.say("Plumps! Wieder von unten.", 1.8)
				elif mine < 0:
					Sfx.play("bad")
				puff(b.g.to_global(b.ball.position + Vector3(0, 0, 0.4)), ["c99a5a", "ffffff"], 10, 2, 7)
		else:
			b.fall = 0.0
			b.ball.visible = true
			b.ball.scale = Vector3.ONE
			var x: float = s.w[o + 2]
			b.ball.position = Vector3(sim.goal_x, LiftSim.GOAL_Y + Y0, 0.05) if st == 2 else Vector3(x, (yl + yr) / 2 + tan(a) * x + Y0, 0.05)
			b.ball.rotation.z = -x / LiftSim.BALL
			if st == 2 and b.st != 2:
				puff(b.g.to_global(b.ball.position + Vector3(0, 0, 0.4)), Bau.CONF, 44, 6, 7)
				Sfx.play("win" if k == mine else "plus")
				for f: Node3D in b.men:
					f.set_meta("joy", 9.0)
				main.say("Drin! Ihr seid zuerst oben." if k == mine else "Die anderen waren schneller." if mine >= 0 else "%s ist oben!" % ["Gelb", "Blau"][k], 3.0)
		b.st = st
		b.halo.material_override.albedo_color.a = 0.2 + sin(time * 4) * 0.12
	if rival and rival.visible:
		var o := (1 - mine) * N
		rival.position = Vector3(-3.32, (s.w[o] + s.w[o + 1]) / 2 + Y0, 0.1)

func points() -> Dictionary:
	var out := {}
	for k in Net.teams.size():
		for id: int in Net.teams[k]:
			out[id] = "oben" if raw.w[k * N + 3] == 2 else "%d %%" % raw.p[id][4]
	return out

func ending() -> void:
	pass
