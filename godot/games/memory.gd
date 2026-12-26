extends Duell
## Memory: neun Paare, wer eins findet, darf gleich noch einmal. Gerechnet wird in memory_sim.gd.

const FACES := [["fig_fox", "ffe0c2"], ["fig_frog", "d8f5c8"], ["fig_bear", "f3dcc0"], ["fig_bunny", "ffdbe8"], ["fig_chick", "fff3b8"], ["fig_penguin", "cfe6ff"], ["konfetti", "e6d8ff"], ["cup", "ffe9a8"], ["item_gift", "c9f3ee"]]
const W := 1.5
const D := 1.46
const GAP := 0.17
const HEAD := 6
var cards: Array = []
var pics: Array = []
var cloth: MeshInstance3D
var inner: MeshInstance3D
var rim := Bau.own()
var mark_: Node3D
var turn := -1
var phase := -1
var tapped := -1
var wide := false

func sim_() -> Rt:
	return MemorySim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

## Bildseite einer Karte: Farbe und Motiv
static func _face(name_: String, c: String) -> StandardMaterial3D:
	var o := Image.create(256, 256, false, Image.FORMAT_RGBA8)
	o.fill(Color(c))
	var p := (load("res://art/bild/%s.webp" % name_) as Texture2D).get_image()
	if p.is_compressed():
		p.decompress()
	p.clear_mipmaps()
	p.convert(Image.FORMAT_RGBA8)
	var k := 226.0 / maxi(p.get_width(), p.get_height())
	p.resize(int(p.get_width() * k), int(p.get_height() * k), Image.INTERPOLATE_LANCZOS)
	o.blend_rect(p, Rect2i(Vector2i.ZERO, p.get_size()), Vector2i(256, 256) / 2 - p.get_size() / 2)
	o.generate_mipmaps()
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(o)
	m.roughness = 0.9
	return m

func scene() -> void:
	Kulisse.around(self, "memory", "back")
	cloth = Bau.one(Bau.box(1, 0.08, 1), Color.WHITE).node(self, 0, 0, 0, true, rim)
	inner = Bau.one(Bau.box(1, 0.1, 1), "fff6e2", {lit = 0.15}).node(self, 0, 0.02)
	for f: Array in FACES:
		pics.append(_face(f[0], f[1]))
	var back := Bau.new().m(Bau.rbox(W, 0.09, D, 0.04), Bau.VIOLET, 0, 0.03, 0, {lit = 0.15}).m(Bau.rbox(W - 0.22, 0.02, D - 0.22, 0.01), "b583ee", 0, 0.075, 0, {lit = 0.15}).m(Bau.star(0.36, 0.5, 0.03), Bau.SUN, 0, 0.085, 0, {rx = -PI / 2, lit = 0.35}).m(Bau.rbox(W, 0.05, D, 0.02), "ffffff", 0, -0.025).mesh()
	var plane := PlaneMesh.new()
	plane.size = Vector2(W - 0.14, D - 0.14)
	var plate := SIDE.map(func(c: Variant) -> Mesh: return Bau.one(Bau.rbox(W * 0.98, 0.05, D * 0.98, 0.02), c, {lit = 0.25}).mesh())
	for i in MemorySim.PAIRS * 2:
		var g := Node3D.new()
		add_child(g)
		var flip := Node3D.new()
		g.add_child(flip)
		gather(Kit.add(flip, back, Bau.mat()))
		# Die Bildseite zeigt nach unten, bis die Karte umgedreht ist
		var pic := Kit.add(flip, plane, pics[0], Vector3(0, -0.055, 0), Vector3(0, 0, PI))
		var plates := []
		for k in 2:
			var p := gather(Kit.add(g, plate[k], Bau.mat(), Vector3(0, 0.03, 0)))
			p.visible = false
			plates.append(p)
		cards.append({g = g, flip = flip, pic = pic, plates = plates, open = 0.0, face = -1, owner = -1, small = 0.0, hot = 0.0, at = Vector3.ZERO})
	mark_ = Bau.one(Bau.rbox(W + 0.18, 0.03, D + 0.18, 0.015), Color.WHITE, {lit = 0.6}).node(self)
	mark_.visible = false

func look(snap: bool) -> void:
	wide = not main.upright()
	var c := MemorySim.ROWS if wide else MemorySim.COLS
	var r := MemorySim.COLS if wide else MemorySim.ROWS
	for i in cards.size():
		cards[i].at = Vector3((i % c - (c - 1) / 2.0) * (W + GAP), 0.12, (i / c - (r - 1) / 2.0) * (D + GAP))
		cards[i].g.position = cards[i].at
	var w := c * (W + GAP) + 0.25
	var d := r * (D + GAP) + 0.25
	cloth.scale = Vector3(w + 0.32, 1, d + 0.32)
	inner.scale = Vector3(w, 1, d)
	main.aim(Vector3.ZERO, 74, 0, [Vector3(-w / 2 - 0.3, 0, -d / 2 - 0.2), Vector3(w / 2 + 0.3, 0, -d / 2 - 0.2), Vector3(-w / 2 - 0.3, 0, d / 2 + 0.2), Vector3(w / 2 + 0.3, 0, d / 2 + 0.2)], 0.12, 0.04, snap)

func may() -> bool:
	return raw.w[1] == mi and raw.w[0] <= MemorySim.SECOND and now > 0 and tapped != raw.w[2]
func targets() -> Array:
	return cards.map(func(k: Dictionary) -> Variant: return k.at if k.open < 0.5 and k.owner < 0 else null)
func chosen(i: int) -> void:
	tapped = raw.w[2]
	steer((i + 1) / 25.0, (tapped % 50) / 100.0, true)

func draw(dt: float, t: float) -> void:
	var w: Array = raw.w
	for i in cards.size():
		var k: Dictionary = cards[i]
		var v: int = w[HEAD + i]
		var owner := -1 if v < 20 else 0 if v < 40 else 1
		var face := v if v < 20 else v % 20
		if face >= 0 and k.face != face:
			k.face = face
			k.pic.material_override = pics[face]
		if face >= 0 and k.open < 0.02 and t > 0:
			Sfx.play("step")
		k.open = clampf(k.open + (dt if face >= 0 else -dt) * 4.5, 0, 1)
		k.pic.visible = k.open > 0
		var e := smoothstep(0, 1, k.open)
		if owner >= 0 and k.owner < 0:
			puff(k.at + Vector3(0, 0.4, 0), [Kit.SUN, Color.WHITE, SIDE[owner]], 14, 3, 7)
		k.owner = owner
		for j in 2:
			k.plates[j].visible = owner == j
		var up: bool = w[4] == i or w[5] == i
		# Gefundene Paare rücken klein auf ihr farbiges Feld, damit man sieht, was noch liegt
		k.small = lerpf(k.small, 1.0 if owner >= 0 and not up else 0.0, minf(1, dt * 7))
		k.hot = lerpf(k.hot, 1.0 if hover == i else 0.0, minf(1, dt * 18))
		var wrong: bool = w[0] == MemorySim.WRONG and up
		k.flip.rotation.z = PI * e + (sin(time * 38) * 0.035 if wrong and k.open >= 1 else 0.0)
		k.flip.position.y = sin(e * PI) * 0.8 + 0.06 * e + k.hot * 0.2 + (0.25 + absf(sin(time * 9)) * 0.2 if w[0] == MemorySim.RIGHT and up else 0.0)
		k.flip.scale = Vector3.ONE * (1 - k.small * 0.3 + k.hot * 0.05)
	mark_.visible = hover >= 0
	if hover >= 0:
		mark_.position = cards[hover].at
	if w[1] != turn and t > 0:
		var again := turn >= 0
		turn = w[1]
		if turn == mi:
			Sfx.buzz(25)
			if again:
				Sfx.play("turn")
				main.say("Du bist dran!", 1.3)
	if w[0] != phase:
		phase = w[0]
		if phase == MemorySim.RIGHT:
			Sfx.play("plus" if turn == mi or mi < 0 else "minus")
			if mi >= 0:
				main.say("Ein Paar! Gleich nochmal." if turn == mi else "Paar für %s" % nam(turn), 1.5)
		elif phase == MemorySim.WRONG:
			Sfx.play("bad")
	rim.set_shader_parameter("faerben", Color.WHITE if turn < 0 else SIDE[turn])
	if turn >= 0:
		main.info("Du bist dran" if turn == mi else "%s ist dran" % nam(turn))

func seconds_left(_t: float) -> float:
	return raw.w[3] if raw.w[0] <= MemorySim.SECOND else -1.0
