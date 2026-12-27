extends RtGame
## Ochs am Berg: Halten = laufen. Dreht sich der Ochs um, muss man stehen. Gerechnet wird in statue_sim.gd.

const Z0 := 5.0
const Z1 := -5.4
const LIGHT: Array[Color] = [Color("a5dd7d"), Color("ffd166"), Color("ff7a7a")]
var boss := 0
var field := Node3D.new()
var lanes: Array[ShaderMaterial] = []
var ox: Node3D
var song: Label3D
var stop: Label3D
var cup: Node3D
var pals := {}
var seq := 0
var last := -1
var amp := LIGHT[0]
var over := 0

func make() -> Rt:
	return StatueSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	boss = Net.teams[0][0]
	var am := me == boss
	# Der Ochs sieht die Wiese von seinem Hügel aus: Spielfeld umdrehen statt Kulisse
	Kulisse.side(self, "wiese", {back = 8 if am else 7})
	add_child(field)
	if am:
		field.rotation.y = PI
	var run: Array = ids.filter(func(id: int) -> bool: return id != boss)
	var n := run.size()
	# Wer spielt, läuft in der Mitte
	var slots := run.duplicate()
	if me in run and n == 3:
		var k := slots.find(me)
		slots[k] = slots[1]
		slots[1] = me
	var deco := Bau.new()
	for i in n:
		var m := Bau.own(LIGHT[0])
		Bau.one(Bau.box(1.5, 0.04, 14), "ffffff" if i % 2 else "f2f2f2").node(field, (i - (n - 1) / 2.0) * 1.6, 0.02, -1, false, m)
		lanes.append(m)
	for i in n + 1:
		deco.m(Bau.box(0.07, 0.05, 14), "fffaf0", (i - n / 2.0) * 1.6, 0.03, -1)
	deco.m(Bau.box(n * 1.6 + 0.1, 0.05, 0.3), "ffffff", 0, 0.05, Z0 + 0.5)
	deco.m(Bau.cyl(1.7, 2.4, 0.5, 26), "6bbd55", 0, 0.25, -7).m(Bau.cyl(1.1, 1.6, 0.5, 26), "7ecb62", 0, 0.72, -7).node(field)
	cup = Kulisse.model("pokal")
	cup.scale = Vector3.ONE * 0.8
	cup.position = Vector3(1.35, 0.5, -6.1)
	field.add_child(cup)
	ox = fig(boss, 1.0 if am else 1.45)
	ox.reparent(field, false)
	ox.position = Vector3(0, 0.97, -7)
	song = name_tag("♪ Eins, zwei, drei …", 0.007)
	song.reparent(field, false)
	song.position = Vector3(0, 4.6, -7)
	stop = name_tag("Stopp!", 0.012)
	stop.modulate = Color("ff5a72")
	stop.reparent(field, false)
	stop.position = Vector3(0, 4.7, -7)
	if not am:
		var t := tag(boss, 0.008)
		t.reparent(field, false)
		t.position = Vector3(0, 3.9, -7)
	for id: int in run:
		var f := fig(id, 1.0)
		f.reparent(field, false)
		f.position = Vector3((slots.find(id) - (n - 1) / 2.0) * 1.6, 0.03, Z0)
		var t := tag(id, 0.007)
		t.reparent(field, false)
		var oops := name_tag("Gewackelt!", 0.008)
		oops.reparent(field, false)
		oops.visible = false
		pals[id] = {g = f, tag = t, oops = oops, wait = 0.0, dust = 0.0}
	if am and plays:
		main.tasten.setup([{label = "Antäuschen", look = "white"}, {label = "Umdrehen"}])
		main.tasten.pressed.connect(func(i: int) -> void:
			seq += 1
			Sfx.play("tap")
			steer(-0.5 if i == 0 else 0.5, (seq % 50) / 100.0, true))
	elif plays:
		main.tasten.setup([{label = "Laufen", icon = "auf"}])
		main.tasten.pressed.connect(func(_i: int) -> void: steer(0, 0, true))
		main.tasten.released.connect(func(_i: int) -> void: steer(0, 0, false))

func role() -> String:
	return "" if not plays else "Du bist der Ochs!" if me == boss else "Du schleichst dich an!"

func look(snap: bool) -> void:
	var w := pals.size() * 0.8 + 0.1
	if me == boss:
		main.aim(Vector3(0, 0.5, 1), 40, 0, [Vector3(-w, 0, 7), Vector3(w, 0, 7), Vector3(0, 2.6, 7), Vector3(-w, 0, -5.8), Vector3(w, 0, -5.8), Vector3(0, 1.4, -5.8)], 0.12 if main.upright() else 0.24, main.foot(), snap)
	else:
		main.aim(Vector3(0, 0.5, -1), 34, 0, [Vector3(-w, 0, Z0 + 0.8), Vector3(w, 0, Z0 + 0.8), Vector3(-1.6, 0, -7), Vector3(0, 4.9, -7)], 0.14 if main.upright() else 0.24, main.foot(), snap)

func draw(dt: float, _t: float) -> void:
	var st: int = raw.w[1]
	var k: float = raw.w[2]
	# Umdrehen und Antäuschen fangen genau gleich an
	var half := StatueSim.FEINT / StatueSim.TURN
	var a := 0.0
	match st:
		StatueSim.TURNS: a = smoothstep(0, 1, k)
		StatueSim.LOOKS: a = 1.0
		StatueSim.BACKS: a = 1 - smoothstep(0, 1, k)
		StatueSim.FEINTS: a = smoothstep(0, 1, half * (k * 2 if k < 0.5 else 2 - k * 2))
	ox.rotation.y = lerpf(ox.rotation.y, PI * (1 - a), minf(1, dt * 26) if now > -8 else 1.0)
	ox.position.y = 0.97 + breathe(ox, dt) + (absf(sin(time * 4)) * 0.06 if st == StatueSim.AWAY else 0.0)
	song.visible = st == StatueSim.AWAY and not over and me != boss
	stop.visible = st == StatueSim.LOOKS and not over and me != boss
	var light := 2 if st == StatueSim.LOOKS else 1 if st in [StatueSim.TURNS, StatueSim.FEINTS] else 0
	if light != last:
		if last >= 0 and light == 1:
			Sfx.play("count")
		if light == 2:
			Sfx.play("bad")
			if me != boss:
				Sfx.buzz(30)
		last = light
	amp = amp.lerp(LIGHT[light], minf(1, dt * 18))
	for m in lanes:
		m.set_shader_parameter("faerben", amp)
	for id: int in pals:
		var f: Dictionary = pals[id]
		var e: Array = s.p[id]
		var v: float = e[1]
		var down: bool = raw.p[id][3] == 2
		var y := breathe(f.g, dt)
		f.g.position.z = Z0 + (Z1 - Z0) * e[0]
		f.g.position.y = 0.03 + y + trot(f.g, dt * v * 7, 1.0) * minf(1, v)
		var w: float = f.g.get_meta("trot", 0.0)
		f.g.rotation = Vector3(-0.25 if down else v * 0.13, PI if f.g.get_meta("joy") <= 0 or me == boss else 0.0, sin(w) * 0.09 * minf(1, v) + (sin(time * 30) * 0.12 if down else 0.0))
		f.tag.position = f.g.position + Vector3(0, 1.95 - y, 0)
		f.oops.position = f.g.position + Vector3(0, 2.6, 0)
		f.dust -= dt * v
		if f.dust < 0 and v > 0.8:
			f.dust = 0.35
			puff(f.g.to_global(Vector3(0, 0.15, -0.4)), ["ffffff", "fff3dc"], 3, 1.1, 2)
		if rose([id, "falls"], raw.p[id][2]):
			f.wait = 1.3
			puff(f.g.to_global(Vector3(0, 1, 0)), ["ff7a7a", "ffffff", "ffd166"], 16, 3, 6)
			Sfx.play("wall")
			if id == me:
				Sfx.buzz(120)
				main.say("Gewackelt! Zurück zum Start.", 1.8)
		f.wait -= dt
		f.oops.visible = f.wait > 0
	cup.rotation.y = time * 0.8
	if raw.w[0] and not over:
		over = raw.w[0]
		var id: int = ids.filter(func(q: int) -> bool: return q != boss)[int(raw.w[4])] if raw.w[4] >= 0 else boss
		# Hat einer den Pokal, gewinnen alle Läufer zusammen
		for q: int in [boss] if id == boss else pals.keys():
			figs[q].set_meta("joy", 9.0)
			puff(figs[q].to_global(Vector3(0, 1.4, 0)), Bau.CONF, 40 if q == id else 20, 5, 6)
		main.say("Der Ochs hat aufgepasst!" if id == boss else "Du hast den Pokal, euer Team gewinnt!" if id == me else "%s hat den Pokal%s!" % [Net.animal(id)[1], ", euer Team gewinnt" if me in pals else ""], 3.0)
		Sfx.play("win")
	if me == boss and plays and main.tasten.list.size():
		var free: bool = st == StatueSim.AWAY and raw.w[3] <= 0
		main.tasten.off(0, not free)
		main.tasten.off(1, not free)
	main.info("Erwischt: %d" % raw.p[boss][4])

func points() -> Dictionary:
	var out := {}
	for id: int in pals:
		out[id] = "%d %%" % roundi(raw.p[id][4] * 100)
	return out

func ending() -> void:
	pass
