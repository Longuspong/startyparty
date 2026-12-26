extends RtGame
## Schatztruhen: Jeder wählt heimlich eine Truhe. Gerechnet wird in chests_sim.gd.

const LAYOUT := {2: [[-1.4, -1.0], [1.4, -1.0]], 3: [[0.0, -2.9], [-1.4, 0.6], [1.4, 0.6]], 4: [[-1.4, -2.9], [1.4, -2.9], [-1.4, 0.6], [1.4, 0.6]]}
## Lage der Münzen, wie die Augen auf einem Würfel
const PIPS := [[[0, 0]], [[-0.24, 0], [0.24, 0]], [[-0.42, 0], [0, 0], [0.42, 0]], [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]], [[-0.42, -0.2], [0.42, -0.2], [0, 0], [-0.42, 0.2], [0.42, 0.2]]]
const HOME_Z := 3.7
## Erst laufen alle hin, dann gehen die Truhen auf
const OPEN_AT := 1.3
var pos: Array = []
var boxes: Array = []
var oks := {}
var mine := -1
var turn := 0
var seen := -1
var choosing := false
var reveal := -1.0
var opened := false
var turn_at := 0.0

func make() -> Rt:
	return ChestsSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "chests", "hafen")
	pos = LAYOUT[clampi(ids.size(), 2, 4)]
	var lit := {lit = 0.25}
	var coin := Bau.new().m(Bau.cyl(0.19, 0.19, 0.07, 18), "ffc93c", 0, 0, 0, lit).m(Bau.cyl(0.12, 0.12, 0.075, 14), "ffe79a", 0, 0, 0, lit).mesh()
	var b := Bau.new().m(Bau.rbox(1.5, 0.7, 1, 0.06), "a8643a", 0, 0.35).m(Bau.box(1.34, 0.06, 0.86), "4a2a18", 0, 0.69)
	var l := Bau.new().m(Bau.rbox(1.54, 0.34, 1.04, 0.1), "8a4d29", 0, 0.17, 0.5).m(Bau.rbox(0.26, 0.3, 0.1, 0.03), Bau.SUN, 0, 0.02, 1.05)
	for x: float in [-0.5, 0.5]:
		b.m(Bau.box(0.14, 0.72, 1.04), Bau.SUN, x, 0.35)
		l.m(Bau.rbox(0.14, 0.36, 1.08, 0.05), Bau.SUN, x, 0.17, 0.5)
	var low := b.mesh()
	var top := l.mesh()
	for p: Array in pos:
		var g := Node3D.new()
		g.position = Vector3(p[0], 0, p[1])
		add_child(g)
		gather(Kit.add(g, low, Bau.mat()))
		var lid := gather(Kit.add(g, top, Bau.mat(), Vector3(0, 0.7, -0.5)))
		var ring := Kit.ring(1.24, 0.16, Kit.glow(Bau.GREEN))
		ring.position = Vector3(p[0], 0.02, p[1])
		add_child(ring)
		var coins: Array[Node3D] = []
		for k in ChestsSim.MOST:
			coins.append(gather(Kit.add(self, coin, Bau.mat())))
		boxes.append({g = g, lid = lid, ring = ring, coins = coins, open = 0.0})
	for i in ids.size():
		var id: int = ids[i]
		var f := fig(id, 0.62)
		f.position = Vector3(_home(i), 0, HOME_Z)
		var t := tag(id, 0.0048)
		t.reparent(f, false)
		t.position = Vector3(0, 1.55, 0)
		var ok := name_tag("✓", 0.011)
		ok.modulate = Bau.GREEN
		ok.reparent(f, false)
		ok.position = Vector3(0, 2.1, 0)
		oks[id] = ok

func _home(i: int) -> float:
	return (i - (ids.size() - 1) / 2.0) * 1.15

func look(snap: bool) -> void:
	var top := -3.9 if ids.size() > 2 else -2.0
	main.aim(Vector3(0, 0, -0.6), 64, 0, [Vector3(-2.5, 0, top), Vector3(2.5, 0, top), Vector3(0, 1.5, top + 0.3), Vector3(-2.5, 0, HOME_Z + 0.9), Vector3(2.5, 0, HOME_Z + 0.9)], 0.13, 0.05, snap)

func touch(_i: int, at: Vector2, down: bool, _t: float) -> void:
	if not down or not choosing:
		return
	# Nächste Truhe auf dem Bildschirm: verzeiht ungenaues Tippen
	var near: float = main.cam.unproject_position(Vector3(1.6, 0.7, 0)).distance_to(main.cam.unproject_position(Vector3(0, 0.7, 0)))
	var best := -1
	for i in pos.size():
		var d: float = main.cam.unproject_position(Vector3(pos[i][0], 0.5, pos[i][1])).distance_to(at)
		if d < near:
			near = d
			best = i
	if best >= 0 and best != mine:
		mine = best
		boxes[best].g.scale = Vector3.ONE * 1.12
		Sfx.play("tap")
		Sfx.buzz(15)
		steer((mine + 1) / 10.0, (turn + 1) / 10.0, true)

func _at(c: int) -> Array:
	return ids.filter(func(id: int) -> bool: return raw.p[id][2] == c)

func draw(dt: float, t: float) -> void:
	var phase: int = raw.w[0]
	if raw.w[1] != seen:
		seen = raw.w[1]
		turn = seen
		mine = -1
		opened = false
		turn_at = time
		for b: Dictionary in boxes:
			b.open = 0.0
	choosing = plays and phase == 0 and t > 0
	if phase == 0:
		reveal = -1.0
	elif reveal < 0:
		reveal = time
	var since := time - reveal if reveal >= 0 else 0.0
	var show_ := reveal >= 0 and since > OPEN_AT
	if show_ and not opened:
		opened = true
		for c in pos.size():
			var n := _at(c).size()
			var at := Vector3(pos[c][0], 0.8, pos[c][1])
			if n == 1:
				puff(at, ["ffd166", "ffe9a8", "ff9f1c"], 26, 4.5, 9)
			elif n > 1:
				puff(at, ["8d93a8", "5b6275"], 16, 2.5, 5)
		var crash := ids.any(func(id: int) -> bool: return raw.p[id][2] >= 0 and raw.p[id][3] == 0)
		if plays:
			var won: bool = raw.p[me][3] > 0
			Sfx.play("plus" if won else "bad")
			Sfx.buzz(30 if won else 120)
		else:
			Sfx.play("bad" if crash else "plus")
	for c in boxes.size():
		var b: Dictionary = boxes[c]
		var who := _at(c)
		var lucky := show_ and who.size() == 1
		# Zum Rundenstart gehen alle Deckel auf. Wollten mehrere dieselbe Truhe, knallt sie zu
		var shut := time - turn_at < 0.35 or (show_ and who.size() > 1)
		b.open += ((0.0 if shut else 1.0) - b.open) * minf(1, dt * (16 if show_ else 8))
		b.lid.rotation.x = -b.open * 1.7
		var val: int = raw.w[4 + c]
		for k in b.coins.size():
			var m: Node3D = b.coins[k]
			var fly := clampf((since - OPEN_AT - 0.15 - k * 0.12) / 0.4, 0, 1) if lucky else 0.0
			m.visible = k < val and b.open > 0.05 and fly < 1
			if not m.visible:
				continue
			var p: Array = PIPS[val - 1][k]
			m.position = Vector3(pos[c][0] + p[0], 0.74, pos[c][1] + p[1])
			if fly > 0:
				var to: Vector3 = figs[who[0]].position
				m.position = m.position.lerp(Vector3(to.x, 0.8, to.z), fly) + Vector3(0, sin(fly * PI) * 1.1, 0)
			m.rotation.x = fly * 9
		b.ring.visible = phase == 0 and mine == c
		b.g.scale = b.g.scale.lerp(Vector3.ONE, minf(1, dt * 10))
		b.g.rotation.y = sin(time * 45) * 0.06 if opened and since < OPEN_AT + 0.7 and who.size() > 1 else 0.0
	for i in ids.size():
		var id: int = ids[i]
		var f: Node3D = figs[id]
		var e: Array = raw.p[id]
		var c: int = e[2]
		oks[id].visible = phase == 0 and e[1] == 1
		var up := 1.55
		var to := Vector3(_home(i), 0, HOME_Z)
		if reveal >= 0 and c >= 0 and since < ChestsSim.REVEAL - 0.6:
			var who := _at(c)
			to = Vector3(pos[c][0] + (who.find(id) - (who.size() - 1) / 2.0) * 0.62, 0, pos[c][1] + 1.05)
			# Dicht an dicht: Namen abwechselnd hoch und tief
			up += 0.5 * (who.find(id) % 2)
		signs[id].position.y = lerpf(signs[id].position.y, up, minf(1, dt * 10))
		var d := to - Vector3(f.position.x, 0, f.position.z)
		var far := d.length()
		if show_ and e[3] > 0 and far <= 0.05:
			cheer(f)
		var y := breathe(f, dt)
		if far > 0.05:
			f.position += d * minf(1, dt * 6.5 / far)
			y = absf(sin(time * 14)) * 0.18
		f.position.y = y
		f.rotation.y = lerp_angle(f.rotation.y, atan2(d.x, d.z) if far > 0.05 else 0.0, minf(1, dt * 18))
		var sad: bool = show_ and c >= 0 and e[3] == 0 and since < ChestsSim.REVEAL - 0.7
		f.rotation.z = lerpf(f.rotation.z, 1.3 if sad else 0.0, minf(1, dt * 10))
	main.info(("Stechen" if turn >= ChestsSim.ROUNDS else "Runde %d/%d" % [turn + 1, raw.w[3]]))

func points() -> Dictionary:
	var out := {}
	for id: int in ids:
		var e: Array = raw.p[id]
		var late: bool = raw.w[0] == 1 and not opened
		out[id] = str(e[0] - (e[3] if late else 0)) + (" (+%d)" % e[3] if opened and raw.w[0] == 1 and e[3] else "")
	return out

func seconds_left(_t: float) -> float:
	return raw.w[2] if raw.w[0] == 0 else -1.0

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
