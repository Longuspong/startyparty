extends RtGame
## Frostjagd: Der Fänger friert die anderen ein, sie tauen sich wieder auf. Gerechnet wird in frost_sim.gd.

const FROST_BLUE := Color("3a86ff")
const RUN := Color("ff9f1c")
var hunters := []
var pals := {}
var ice: StandardMaterial3D

func make() -> Rt:
	return FrostSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "frost", "winter", -0.5)
	var a_ := FrostSim.ARENA
	var b := Bau.new().m(Bau.cyl(a_ + 0.4, a_ + 0.8, 0.6, 48), "f4fbff", 0, -0.3)
	for i in 30:
		var a := i / 30.0 * TAU
		b.m(Bau.ico(0.55 + (i % 3) * 0.12, 0), "ffffff" if i % 2 else "e3f1fa", sin(a) * (a_ + 0.45), 0.1, cos(a) * (a_ + 0.45), {sy = 0.7})
	for q: Array in sim.trees:
		b.put(Bau.pine(true, Color("2f7f83")), q[0], 0, q[1], 1.25)
	b.node(self)
	ice = StandardMaterial3D.new()
	ice.albedo_color = Color(0.6, 0.86, 1.0, 0.5)
	ice.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ice.roughness = 0.15
	hunters = Net.teams[0]
	for id: int in ids:
		var hunts := id in hunters
		var f := fig(id, 1.22)
		var ring := Kit.ring(0.72, 0.07 if id == me else 0.05, Kit.glow(FROST_BLUE if hunts else RUN))
		add_child(ring)
		if hunts:
			var c := Bau.new().m(Bau.torus(0.36, 0.05, 6, 20), "9fe3ff", 0, 0, 0, {rx = PI / 2, lit = 0.6})
			for k in 6:
				var a := k / 6.0 * TAU
				c.m(Bau.cone(0.1, 0.48, 6), "9fe3ff", sin(a) * 0.36, 0.2, cos(a) * 0.36, {lit = 0.6})
			c.node(f, 0, 1.9)
		var t := tag(id, 0.0085)
		if hunts and id != me:
			t.text += " (Fänger)"
		var block := Kit.add(f, Kit.rbox(Vector3(1.5, 2.0, 1.5), 0.12), ice, Vector3(0, 0.98, 0))
		block.visible = false
		var arc := Bogen.new(Bau.GREEN)
		add_child(arc)
		pals[id] = {g = f, ring = ring, tag = t, block = block, arc = arc, st = 0}
	if plays:
		main.pad.setup("Sprint")

func begin() -> void:
	if plays:
		main.say("Du bist der Fänger!" if me in hunters else "Lauf vor dem Fänger weg!", 2.5)

func look(snap: bool) -> void:
	var a := FrostSim.ARENA + 0.6
	var tall: bool = main.upright()
	main.aim(Vector3.ZERO, 66 if tall else 54, 0, [Vector3(-a, 0, 0), Vector3(a, 0, 0), Vector3(0, 0, -a), Vector3(0, 0, a), Vector3(0, 1.8, -a)], 0.1, main.foot() * 0.6, snap)

func draw(dt: float, _t: float) -> void:
	for id: int in pals:
		var f: Dictionary = pals[id]
		var e: Array = s.p[id]
		var st: int = raw.p[id][3]
		var at := Vector3(e[0], 0, e[1])
		var moved := Vector2(at.x - f.g.position.x, at.z - f.g.position.z).length()
		var y := breathe(f.g, 0.0 if st == 2 else dt)
		if st == 2:
			f.g.scale = Vector3.ONE
			y = 0
		elif now > -8:
			y += trot(f.g, minf(moved, 0.5), 3.0, 0.16)
		f.g.position = at + Vector3(0, y, 0)
		f.g.rotation = Vector3(0.3 if st == 1 else 0.0, e[2], 0)
		if st == 2 and f.st != 2 and now > 0:
			puff(at + Vector3(0, 0.8, 0), ["ffffff", "bfeaff", "7fd0ff"], 20, 3, 6)
			Sfx.play("crack")
			if id == me:
				Sfx.buzz(140)
		elif f.st == 2 and st != 2:
			puff(at + Vector3(0, 0.8, 0), ["2bd46f", "ffd166", "ffffff"], 16, 3, 6)
			Sfx.play("good")
		f.st = st
		f.block.visible = st == 2
		f.g.visible = st != 3 or sin(time * 25) > 0
		f.ring.position = at + Vector3(0, 0.04, 0)
		f.tag.position = at + Vector3(0, 2.5 if id in hunters else 2.15, 0)
		f.arc.position = at + Vector3(0, 0.06, 0)
		f.arc.show_part(e[4] if st == 2 else 0.0, 1.15, 0.24)
		if id == me:
			main.pad.load_ = 0.0 if st == 2 else e[4]
	main.info("Eingefroren: %d/%d" % [raw.w[0], raw.w[1]])

func ending() -> void:
	var sc := sim.scores()
	for id: int in ids:
		if sc[id] >= 2:
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
