extends RtGame
## Falsche Ente: Eine Ente auf dem Teich ist unecht. Gerechnet wird in decoy_sim.gd.

const HEAD := 4
const N := DecoySim.DUCKS
## Die anderen sehen den Zähler erst einige Sekunden später, sonst verrät er die Ente sofort
const LATE := 4.0
var boss := 0
var ducks: Array = []
var crumbs: Array = []
var mine: MeshInstance3D
var my_tag: Label3D
var nets := {}
var quack: Label3D
var quack_t := 0.0
var mark_ := -1
var seq := 0
var shown := 0
var late: Array = []
var over := 0

func make() -> Rt:
	return DecoySim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "decoy", "wiese")
	boss = Net.teams[0][0]
	var rx := DecoySim.RX
	var rz := DecoySim.RZ
	var b := Bau.new()
	for q: Array in [[rx + 0.5, rz + 0.55, 0.02, "e9d6a0", 0.0], [rx + 0.2, rz + 0.25, 0.05, "49b7dd", 0.2], [rx * 0.76, rz * 0.8, 0.06, "38a5d1", 0.2]]:
		b.m(Bau.cyl(1, 1, 0.1, 56), q[3], 0, q[2], 0, {sx = q[0], sz = q[1], lit = q[4]})
	for q: Array in [[-2.5, -3.9], [2.5, 4.0], [-2.7, 3.2], [2.8, -2.4]]:
		b.m(Bau.cyl(0.4, 0.4, 0.05, 14), "4fae4f", q[0], 0.13, q[1]).m(Bau.cyl(0.26, 0.26, 0.05, 12), "5bbf5b", q[0] + 0.45, 0.13, q[1] + 0.35).m(Bau.ico(0.12), "ff9ecb", q[0], 0.22, q[1])
	b.node(self)
	var body := Bau.new().put(Bau.duck(Bau.SUN), 0, 0, 0, 1.25).mesh()
	var wave := Bau.one(Bau.torus(0.55, 0.035, 5, 26), "c9eef9", {rx = PI / 2, sz = 0.3, lit = 0.6}).mesh()
	for i in N:
		var g := Node3D.new()
		add_child(g)
		var d := gather(Kit.add(g, body, Bau.mat()))
		var r := gather(Kit.add(g, wave, Bau.mat(), Vector3(0, 0.02, 0)))
		ducks.append({g = g, body = d, r = r, up = 1.0, dive = 0, x = 0.0, z = 0.0})
	var c := Bau.new()
	for k in 3:
		c.m(Bau.box(0.17, 0.12, 0.14), "f0b95c", (k - 1) * 0.17, 0, (k % 2) * 0.13, {ry = k, lit = 0.5})
	var cm := c.mesh()
	for i in DecoySim.CRUMBS:
		crumbs.append({g = gather(Kit.add(self, cm, Bau.mat())), x = 99.0, z = 0.0})
	# Ich als Ente: nur auf dem eigenen Handy zu sehen
	mine = Kit.ring(0.8, 0.08, Kit.glow(Color.WHITE))
	add_child(mine)
	my_tag = tag(boss, 0.009)
	mine.visible = false
	my_tag.visible = false
	var f := fig(boss, 1.1)
	f.visible = false
	for id: int in ids:
		if id == boss:
			continue
		var g := Node3D.new()
		add_child(g)
		var m := Kit.glow(Color(tint(id), 0.95))
		g.add_child(Kit.ring(0.76, 0.07, m))
		g.add_child(Kit.ring(0.36, 0.035, m))
		var net := Node3D.new()
		add_child(net)
		Bau.new().m(Bau.torus(0.75, 0.08, 8, 30), tint(id), 0, 0, 0, {rx = PI / 2}).m(Bau.cyl(0.07, 0.07, 2.4, 8), "b0743f", 1.35, 0.55, 0.55, {rz = -1.15, ry = -0.4}).node(net)
		var web := Kit.glow(Color(1, 1, 1, 0.35))
		Kit.add(net, Bau.one(Bau.dome(0.72, 20), Color.WHITE).mesh(), web)
		g.visible = false
		net.visible = false
		nets[id] = {mark = g, net = net, fly = 0, on = -1, left = 0}
	quack = name_tag("Quak!", 0.011)
	quack.visible = false
	if me == boss and plays:
		main.pad.setup()
	elif plays:
		main.tasten.setup([{label = "Kescher werfen!"}])
		main.tasten.pressed.connect(func(_i: int) -> void:
			var n: Dictionary = nets[me]
			if mark_ < 0:
				main.say("Tipp erst eine Ente an!", 1.5)
			elif n.left and not n.fly:
				seq += 1
				Sfx.play("whoosh")
				_tell())

func begin() -> void:
	if plays:
		main.say("Du bist die falsche Ente!" if me == boss else "Eine Ente ist falsch. Beobachte sie!", 3.0)

func look(snap: bool) -> void:
	var x := DecoySim.RX + 0.5
	var z := DecoySim.RZ + 0.5
	var wide: bool = not main.upright()
	main.aim(Vector3.ZERO, 66, PI / 2 if wide else 0.0, [Vector3(-x, 0, 0), Vector3(x, 0, 0), Vector3(0, 0, -z), Vector3(0, 0, z)], 0.12, main.foot() * (1.0 if me != boss else 0.4), snap)

func frame(dt: float, t: float) -> void:
	super(dt, t)
	if main.pad.auto and not main.upright():
		# Quer liegt der Teich quer
		steer(main.pad.stick.y, main.pad.stick.x, false)

func touch(_i: int, at: Vector2, down: bool, _t: float) -> void:
	if not down or not plays or me == boss:
		return
	var p: Vector3 = main.under(at, 0.3)
	var near := 1.3
	var best := -1
	for i in N:
		var l := Vector2(ducks[i].x - p.x, ducks[i].z - p.z).length()
		if not ducks[i].dive and l < near:
			near = l
			best = i
	if best >= 0:
		mark_ = best
		Sfx.play("tap")
		Sfx.buzz(10)
		_tell()

func _tell() -> void:
	steer((mark_ + 1) / 20.0, (seq % 40) / 100.0, true)

func _spot(i: int, y := 0.0) -> Vector3:
	return Vector3(ducks[i].x, y, ducks[i].z)

func draw(dt: float, t: float) -> void:
	for i in N:
		var d: Dictionary = ducks[i]
		var o := HEAD + i * 4
		# Auftauchen woanders: nicht quer über den Teich gleiten
		var w: Array = raw.w if absf(raw.w[o] - s.w[o]) + absf(raw.w[o + 1] - s.w[o + 1]) > 1.2 else s.w
		d.x = w[o]
		d.z = w[o + 1]
		d.dive = raw.w[o + 3]
		d.up = lerpf(d.up, 0.0 if d.dive else 1.0, minf(1, dt * 9))
		d.g.position = Vector3(d.x, 0.12 - (1 - d.up) * 0.8 + sin(time * 2.2 + i) * 0.025, d.z)
		d.g.rotation.y = lerp_angle(d.g.rotation.y, raw.w[o + 2], minf(1, dt * 20) if t > -8 else 1.0)
		d.body.rotation.z = sin(time * 2.6 + i * 2) * 0.05
		d.g.visible = d.up > 0.06
		d.r.scale = Vector3.ONE * (1 + fmod(time * 0.5 + i * 0.37, 1.0) * 0.25)
	for i in crumbs.size():
		var c: Dictionary = crumbs[i]
		var o := HEAD + N * 4 + i * 2
		var x: float = raw.w[o]
		if x > 50 and c.x < 50 and t > 0:
			puff(Vector3(c.x, 0.3, c.z), ["c9eef9", "f0b95c"], 6, 1.4, 6, 0.7)
		c.x = x
		c.z = raw.w[o + 1]
		c.g.visible = x < 50
		if x < 50:
			c.g.position = Vector3(x, 0.17 + sin(time * 3 + i) * 0.03, c.z)
	var fake: int = raw.p[boss][2]
	var eaten: int = raw.w[0]
	if rose("eaten", eaten):
		late.append(t + LATE)
		if me == boss:
			Sfx.play("plus")
			Sfx.buzz(25)
			puff(_spot(fake, 0.6), ["ffd166", "ffffff"], 10, 2.4, 6)
	if me == boss or over:
		shown = eaten
	else:
		while late.size() and t >= late[0]:
			late.pop_front()
			shown = mini(shown + 1, eaten)
	mine.visible = me == boss and not over
	my_tag.visible = mine.visible
	mine.position = _spot(fake, 0.17)
	my_tag.position = _spot(fake, 1.7)
	for id: int in nets:
		var n: Dictionary = nets[id]
		var e: Array = raw.p[id]
		n.left = e[1]
		var flying: bool = e[3] == 1
		var at: int = e[2] if flying else mark_ if id == me else e[0]
		var ok: bool = at >= 0 and not ducks[at].dive and not over
		n.mark.visible = ok
		if ok:
			n.mark.position = _spot(at, 0.18)
		n.mark.rotation.y = time
		if n.fly and not flying and not raw.w[1] and n.on >= 0:
			# Daneben: echte Ente
			puff(_spot(n.on, 0.3), ["ffffff", "bfe6ff"], 16, 3, 7)
			quack.position = _spot(n.on, 1.7)
			quack_t = 1.3
			Sfx.play("splash")
			if id == me:
				mark_ = -1
				main.say("Quak! Das war eine echte." if n.left else "Quak! Dein letzter Kescher ist weg.", 2.0)
		n.fly = flying
		if flying:
			n.on = e[2]
		n.net.visible = flying or (raw.w[2] == 1 and n.on == fake and e[2] == fake)
		if n.net.visible:
			n.net.position = _spot(n.on, 0.35 + (1 - e[4]) * 2.6 if flying else 0.3)
		if id == me and mark_ >= 0 and ducks[mark_].dive:
			mark_ = -1
	quack_t -= dt
	quack.visible = quack_t > 0
	if raw.w[1] and not over:
		over = raw.w[1]
		figs[boss].visible = true
		if over == 1:
			figs[boss].set_meta("joy", 9.0)
		puff(_spot(fake, 1.0), Bau.CONF, 34, 4.5, 6)
		main.say(("Satt und unerkannt!" if eaten >= DecoySim.GOAL else "Alle Kescher daneben!") if over == 1 else "Erwischt!" if raw.w[2] else "Zeit um, nicht satt geworden!", 3.0)
		Sfx.play("win")
	if over:
		figs[boss].position = _spot(fake, 0.55 + breathe(figs[boss], dt))
		ducks[fake].g.visible = true
		ducks[fake].g.scale = Vector3.ONE * 1.35
	if me != boss and plays and main.tasten.list.size():
		var left: int = nets[me].left
		main.tasten.list[0].note = "noch %d" % left if left else "keiner mehr da"
		main.tasten.off(0, not left or mark_ < 0)
	main.info("Krümel %d/%d" % [shown, DecoySim.GOAL], shown / float(DecoySim.GOAL))

func points() -> Dictionary:
	var out := {}
	for id: int in nets:
		out[id] = "%d Kescher" % nets[id].left if nets.size() < 3 else str(nets[id].left)
	return out

func ending() -> void:
	pass
