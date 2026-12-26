extends Duell
## Buddel-Duell: Jedes Loch zeigt, wie viele Schritte es bis zum Schatz sind. Gerechnet wird in dig_sim.gd.

const SX := 1.4
const SZ := 1.34
const HEAD := 8
var cells: Array = []
var bed: Node3D
var chest: Node3D
var shine: Node3D
var aim_: Node3D
var hint_mat: StandardMaterial3D
var hint_t := 0.0
var homes := [Vector3.ZERO, Vector3.ZERO]
var tags: Array = []
var turn := -1
var beach := 0
var found_at := -1.0
var tapped := -1
var picked := -1

func sim_() -> Rt:
	return DigSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "dig", "hafen")
	bed = Bau.one(Bau.box(1, 0.5, 1), "e9c98a", {lit = 0.15}).node(self, 0, -0.05)
	var tops := [Bau.one(Bau.rbox(SX - 0.09, 0.22, SZ - 0.09, 0.06), "f9e2ae", {lit = 0.12}).mesh(), Bau.one(Bau.rbox(SX - 0.09, 0.22, SZ - 0.09, 0.06), "eec67a", {lit = 0.12}).mesh()]
	var hole := Bau.new().m(Bau.cyl(0.5, 0.42, 0.05, 20), "9c6f3c", 0, 0.325).m(Bau.torus(0.52, 0.1, 6, 22), "e2b872", 0, 0.33, 0, {rx = PI / 2}).mesh()
	hint_mat = Kit.glow(Color(1, 1, 1, 0))
	var plane := PlaneMesh.new()
	plane.size = Vector2(SX - 0.09, SZ - 0.09)
	for c in DigSim.N:
		var g := Node3D.new()
		add_child(g)
		var top := gather(Kit.add(g, tops[(c % DigSim.COLS + c / DigSim.COLS + 1) % 2], Bau.mat(), Vector3(0, 0.2, 0)))
		var h := gather(Kit.add(g, hole, Bau.mat()))
		h.visible = false
		var rims := []
		for k in 2:
			var r := Kit.ring(0.62, 0.14, Kit.glow(SIDE[k]))
			r.position.y = 0.42
			r.visible = false
			g.add_child(r)
			rims.append(r)
		var hint := gather(Kit.add(g, plane, hint_mat, Vector3(0, 0.325, 0)))
		hint.visible = false
		var num := name_tag("", 0.0165)
		num.visible = false
		cells.append({g = g, top = top, hole = h, rims = rims, hint = hint, num = num, v = -1, at = Vector3.ZERO, k = 0.0})
	var o := {lit = 0.5}
	var b := Bau.new().m(Bau.rbox(1.0, 0.5, 0.7, 0.06), "b0662f", 0, 0.25).m(Bau.rbox(1.05, 0.12, 0.75, 0.04), Bau.SUN, 0, 0.5, 0, {lit = 0.4}).m(Bau.rbox(1.0, 0.34, 0.12, 0.05), "b0662f", 0, 0.78, -0.38, {rx = -0.4})
	for i in 5:
		b.m(Bau.cyl(0.16, 0.16, 0.06, 14), "ffc928", -0.32 + i * 0.16, 0.6 + (i % 2) * 0.08, (i % 3) * 0.13 - 0.1, {rx = i, lit = 0.5})
	chest = b.node(self)
	shine = halo(Bau.SUN, 4, 0.7)
	for i in 2:
		var f := fig(men[i], 1.0)
		tags.append(tag(men[i], 0.0085))
		f.rotation.y = 0
	aim_ = Kit.ring(0.65, 0.15, Kit.glow(Color.WHITE, false, true))
	aim_.visible = false
	add_child(aim_)

func look(snap: bool) -> void:
	var wide: bool = not main.upright()
	for c in cells.size():
		var x := (c % DigSim.COLS - (DigSim.COLS - 1) / 2.0) * SX
		var z := (c / DigSim.COLS - (DigSim.ROWS - 1) / 2.0) * SZ
		# Quer liegt das Feld auf der Seite
		var k: Dictionary = cells[c]
		k.at = Vector3(z, 0, x) if wide else Vector3(x, 0, z)
		k.g.position = k.at
		k.top.rotation.y = PI / 2 if wide else 0.0
		k.hint.rotation.y = k.top.rotation.y
	var w := DigSim.ROWS * SZ if wide else DigSim.COLS * SX
	var d := DigSim.COLS * SX if wide else DigSim.ROWS * SZ
	bed.scale = Vector3(w + 0.3, 1, d + 0.3)
	# Wer nicht gräbt, wartet am Rand: gegenüber oben, der andere unten (quer links und rechts)
	for i in 2:
		var near := i == maxi(0, mi)
		homes[i] = Vector3(-w / 2 - 1.1 if near else w / 2 + 1.1, 0, 0.4) if wide else Vector3(0, 0, d / 2 + 1.0 if near else -d / 2 - 0.75)
	if snap:
		for i in 2:
			figs[men[i]].position = homes[i]
	var x_ := w / 2 + (2.7 if wide else 0.35)
	main.aim(Vector3.ZERO, 70, 0, [Vector3(-x_, 0, -d / 2 - (0.3 if wide else 1.9)), Vector3(x_, 0, -d / 2 - (0.3 if wide else 1.9)), Vector3(-x_, 0, d / 2 + (0.4 if wide else 1.5)), Vector3(x_, 0, d / 2 + (0.4 if wide else 1.5))], 0.12, 0.03, snap)

func reach() -> float:
	return 0.13
func may() -> bool:
	return raw.w[1] == mi and raw.w[0] == DigSim.PICK and now > 0 and tapped != raw.w[2]
func targets() -> Array:
	return cells.map(func(k: Dictionary) -> Variant: return k.at + Vector3(0, 0.35, 0) if k.v < 0 else null)
func chosen(i: int) -> void:
	tapped = raw.w[2]
	picked = i
	steer((i + 1) / 50.0, (tapped % 50) / 100.0, true)

func draw(dt: float, t: float) -> void:
	var w: Array = raw.w
	if w[7] != beach:
		beach = w[7]
		main.say("Neuer Strand, neuer Schatz!", 1.7)
	for c in cells.size():
		var k: Dictionary = cells[c]
		var v: int = w[HEAD + c]
		if v != k.v:
			k.v = v
			k.k = 0.0
			var n := v % 20
			var who := 1 if v >= 20 else 0
			k.hole.visible = v >= 0
			for i in 2:
				k.rims[i].visible = v >= 0 and i == who
			k.num.visible = v >= 0 and n > 0
			k.num.text = str(n)
			if k.num.visible:
				puff(k.at + Vector3(0, 0.5, 0), ["f3d596", "e2b872", "fff0c4"], 12, 2.6, 8)
				Sfx.play("thud")
				if who == mi:
					Sfx.buzz(20)
				# Blinkt kurz auf: alle Felder, die genau so viele Schritte entfernt sind
				hint_t = 1.1
				for j in cells.size():
					cells[j].hint.visible = w[HEAD + j] < 0 and DigSim.steps_to(j, c) == n
				if mi >= 0:
					main.say("%d %s bis zum Schatz" % [n, "Schritt" if n == 1 else "Schritte"], 1.5)
		k.k = minf(1, k.k + dt * 5)
		k.num.position = k.at + Vector3(0, 0.75, 0)
		k.num.scale = Vector3.ONE * (0.4 + 0.6 * k.k + sin(k.k * PI) * 0.35)
	hint_t = maxf(0, hint_t - dt)
	hint_mat.albedo_color.a = sin((1 - hint_t / 1.1) * PI) * 0.75
	if w[1] != turn and t > 0:
		if turn >= 0 and w[1] == mi:
			Sfx.play("turn")
		turn = w[1]
		if turn == mi:
			Sfx.buzz(25)
	var cc: int = w[6]
	if cc >= 0 and found_at < 0:
		found_at = time
		var won: bool = w[5] == mi
		puff(cells[cc].at + Vector3(0, 0.9, 0), Bau.CONF, 34, 5, 8)
		Sfx.play("item" if won or mi < 0 else "minus")
		Sfx.buzz(100 if won else 40)
		main.say("Schatz gefunden!" if won or mi < 0 else "%s hat den Schatz!" % nam(w[5]), 2.3)
	elif cc < 0:
		found_at = -1.0
	chest.visible = cc >= 0
	shine.visible = cc >= 0
	if cc >= 0:
		var k := minf(1, (time - found_at) * 3.5)
		chest.position = cells[cc].at + Vector3(0, 0.32 + sin(k * PI) * 0.5, 0)
		chest.scale = Vector3.ONE * maxf(0.01, 1.15 * k)
		shine.position = cells[cc].at + Vector3(0, 0.9, 0)
		shine.material_override.albedo_color.a = 0.55 + sin(time * 5) * 0.12
	for i in 2:
		# Wer zuletzt gegraben hat, steht kurz neben seinem Loch, sonst wartet er am Rand
		var f: Node3D = figs[men[i]]
		var there: bool = w[4] >= 0 and w[5] == i and w[0] != DigSim.PICK
		var side := -1 if there and cells[w[4]].at.x > 0 else 1
		var to: Vector3 = cells[w[4]].at + Vector3(side * 0.95, 0, 0.25) if there else homes[i]
		var d := to - Vector3(f.position.x, 0, f.position.z)
		var go := d.length() > 0.05
		if cc >= 0 and w[5] == i and not go:
			cheer(f)
		var y := breathe(f, dt)
		if go:
			f.position += d * minf(1, dt * 15 / d.length())
			y = absf(sin(time * 16)) * 0.2
		f.position.y = (0.3 if there else 0.02) + y
		f.rotation.y = lerp_angle(f.rotation.y, atan2(d.x, d.z) if go else -side * 0.9 if there else 0.0, minf(1, dt * 18))
		tags[i].position = Vector3(f.position.x, 2.4, f.position.z - 0.35)
		tags[i].visible = not there
	var hot := hover if hover >= 0 else picked if tapped == w[2] and w[0] == DigSim.PICK else -1
	aim_.visible = hot >= 0
	if hot >= 0:
		aim_.position = cells[hot].at + Vector3(0, 0.4, 0)
		aim_.scale = Vector3.ONE * (1 + sin(time * 9) * 0.05)
	if turn >= 0:
		main.info("Du bist dran" if turn == mi else "%s ist dran" % nam(turn))

func seconds_left(_t: float) -> float:
	# Kein Zeitdruck: Die Uhr erscheint erst, wenn jemand sehr lange nichts macht
	return raw.w[3] if raw.w[0] == DigSim.PICK and raw.w[3] <= DigSim.HURRY else INF
