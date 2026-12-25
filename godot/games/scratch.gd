extends SoloGame
## Rubbel-Rennen: drei Lose freirubbeln. Wer zuerst fertig ist, gewinnt.

const LONG := 30000.0
const CARDS := 3
## Auflösung der Rubbelfläche und des Rasters, mit dem gezählt wird
const TW := 256.0
const TH := 160.0
const GX := 32
const GY := 20
const BRUSH := 19.0
const NEED := 0.86
const W := 4.4
const H := W * TH / TW
const LAYER := 0.07
const PRIZES := [["Stern", "ffd166"], ["Herz", "ff5d8f"], ["Klee", "2bb673"], ["Diamant", "3a86ff"], ["Sonne", "ff9f1c"], ["Blume", "9b5de5"]]
var prizes: Array = []
var card: Node3D
var faces: Array = []
var layer: MeshInstance3D
var mask: Image
var mask_tex: ImageTexture
var dirty := false
var cells := PackedByteArray()
var cleared := 0
var no := 0
var free_ := false
var ready_ := false
var fin := 0.0
var last := Vector2.INF
var rubbed := 0.0
## Losewechsel: altes fliegt nach oben weg, neues rutscht von unten herein
var swap_at := INF
var rise := 0.0
var shown_all := -1.0

## Ein Bot wischt in Zickzack-Bahnen über das Los, auf demselben Raster wie das Spiel
static func trace(d: String, sd: int, id: String) -> Dictionary:
	var rng := sim_rng(sd, "scratch:" + id)
	var speed: float = skill(d, 0.2, 0.34, 0.62)
	var gap: float = skill(d, 1.55, 1.25, 1.1)
	var wob: float = skill(d, 9, 6, 3.5)
	var grid := PackedByteArray()
	grid.resize(GX * GY)
	var n := 0
	var steps := []
	var t := 0.0
	var k := 0
	var last_ := -1000.0
	var worth := func() -> float: return minf(299.9, k * 100 + minf(99, n / float(GX * GY) / NEED * 100))
	var pass_ := 0
	while t < LONG:
		var step := BRUSH * gap
		var y := BRUSH * 0.6 + rng.next() * step * (1.0 if pass_ else 0.3)
		var dir := -1 if pass_ % 2 else 1
		while y < TH + BRUSH * 0.3 and t < LONG:
			var yy := y + rng.gauss(0, wob)
			var s := 0
			while s <= TW + 20:
				var x := -10.0 + s if dir > 0 else TW + 10 - s
				n += _stamp(grid, x, yy + rng.gauss(0, wob * 0.3))
				t += 6 / speed
				if t - last_ >= 200:
					last_ = t
					steps.append([r(t), r(_worth(k, n), 10)])
				if n / float(GX * GY) >= NEED:
					if k + 1 >= CARDS:
						var f := r(t)
						if f > LONG:
							break
						return {score = r((300 + maxf(0, LONG - f) / 100), 10), fin = f, steps = steps}
					k += 1
					grid.fill(0)
					n = 0
					t += 650
					steps.append([r(t), k * 100])
					pass_ = -1
					y = TH * 9
					break
				if t >= LONG:
					break
				s += 6
			t += 120 + rng.next() * 160
			y += step
			dir = -dir
		pass_ += 1
	return {score = r(_worth(k, n), 10), fin = LONG, steps = steps}

static func _worth(k: int, n: int) -> float:
	return minf(299.9, k * 100 + minf(99, n / float(GX * GY) / NEED * 100))

## Pinsel auf das Raster drücken. Gibt zurück, wie viele Felder neu frei sind
static func _stamp(grid: PackedByteArray, x: float, y: float) -> int:
	const CW := TW / GX
	const CH := TH / GY
	var n := 0
	for j in range(maxi(0, floori((y - BRUSH) / CH)), mini(GY - 1, floori((y + BRUSH) / CH)) + 1):
		for i in range(maxi(0, floori((x - BRUSH) / CW)), mini(GX - 1, floori((x + BRUSH) / CW)) + 1):
			var dx := (i + 0.5) * CW - x
			var dy := (j + 0.5) * CH - y
			if dx * dx + dy * dy <= BRUSH * BRUSH and not grid[j * GX + i]:
				grid[j * GX + i] = 1
				n += 1
	return n

static func _prize(i: int) -> Bau:
	var c: String = PRIZES[i][1]
	var b := Bau.new()
	match i:
		0: b.m(Bau.star(0.5, 0.48, 0.04), c)
		1: b.m(Bau.heart(0.5, 0.04), c)
		2:
			for q: Array in [[0.0, 0.2], [-0.24, -0.12], [0.24, -0.12]]:
				b.m(Bau.cyl(0.24, 0.24, 0.04, 24), c, q[0], q[1], 0.02, {rx = PI / 2})
			b.m(Bau.shape([Vector2(-0.05, 0), Vector2(0.05, 0), Vector2(0.14, -0.46), Vector2(-0.14, -0.46)], 0.03), c)
		3: b.m(Bau.shape([Vector2(0, 0.5), Vector2(0.38, 0), Vector2(0, -0.5), Vector2(-0.38, 0)], 0.04), c)
		4:
			b.m(Bau.cyl(0.28, 0.28, 0.05, 28), c, 0, 0, 0.02, {rx = PI / 2})
			for k in 8:
				var a := k * PI / 4
				b.m(Bau.box(0.09, 0.17, 0.04), c, cos(a) * 0.43, sin(a) * 0.43, 0.02, {rz = a - PI / 2})
		5:
			for k in 6:
				var a := k * PI / 3
				b.m(Bau.cyl(0.18, 0.18, 0.04, 20), c, cos(a) * 0.28, sin(a) * 0.28, 0.02, {rx = PI / 2})
			b.m(Bau.cyl(0.15, 0.15, 0.06, 20), "ffd166", 0, 0, 0.02, {rx = PI / 2})
	return b

func _face(n: int) -> Node3D:
	var g := Node3D.new()
	add_child(g)
	var b := Bau.new().m(Bau.rbox(W + 0.3, H + 0.3, 0.1, 0.05), "ef476f", 0, 0, -0.06, {lit = 0.2}).m(Bau.box(W, H, 0.02), "2b2340").m(Bau.box(W - 0.08, H - 0.08, 0.022), "fffaf0", 0, 0, 0.002, {lit = 0.6})
	for i in 3:
		var x := (0.2 + i * 0.3 - 0.5) * W
		b.put(_prize(prizes[n][i]), x, 0.2, 0.012, 1.0)
		var l := Label3D.new()
		l.text = PRIZES[prizes[n][i]][0]
		l.font = Ui.head
		l.font_size = 48
		l.outline_size = 0
		l.modulate = Color("2b2340")
		l.pixel_size = 0.0058
		l.alpha_cut = Label3D.ALPHA_CUT_DISCARD
		l.position = Vector3(x, -0.86, 0.02)
		g.add_child(l)
	b.node(g)
	return g

func scene() -> void:
	var rng := Rng.new(Net.game_seed)
	for n in CARDS:
		prizes.append(range(3).map(func(_i: int) -> int: return int(rng.next() * 6)))
	Kulisse.side(self, "zelt", {back = -0.5, tall = 11, front = 2.6})
	var e := Bau.new().m(Bau.rbox(4.8, 0.16, 0.5, 0.05), "a0683a", 0, 0.85, 0.05)
	for x: float in [-1.6, 1.6]:
		e.m(Bau.box(0.16, 4.2, 0.16), "a0683a", x, 2, -0.35, {rx = -0.12})
	e.node(self)
	card = Node3D.new()
	card.position = Vector3(0, 2.45, 0)
	card.rotation.x = -0.12
	add_child(card)
	for n in CARDS:
		var f := _face(n)
		hang(card, f)
		f.visible = n == 0
		faces.append(f)
	mask = Image.create(int(TW), int(TH), false, Image.FORMAT_L8)
	mask_tex = ImageTexture.create_from_image(mask)
	var m := Kit.shader("rubbel")
	m.set_shader_parameter("bild", load("res://art/bild/rubbel.webp"))
	m.set_shader_parameter("maske", mask_tex)
	var q := QuadMesh.new()
	q.size = Vector2(W, H)
	layer = Kit.add(card, q, m, Vector3(0, 0, LAYER))
	layer.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_new_card(0)

func _new_card(n: int) -> void:
	no = n
	free_ = false
	cells = PackedByteArray()
	cells.resize(GX * GY)
	cleared = 0
	mask.fill(Color.WHITE)
	dirty = true
	layer.visible = true
	for i in CARDS:
		faces[i].visible = i == n

func look(snap: bool) -> void:
	main.aim(Vector3(0, 2.45, 0), 5, 0, [Vector3(-W / 2 - 0.35, 2.4, 0), Vector3(W / 2 + 0.35, 2.4, 0), Vector3(0, 4.2, 0), Vector3(0, 0.4, 0)], 0.14, 0.1, snap)

func worth() -> float:
	if ready_:
		return r(300 + maxf(0, LONG - fin) / 100, 10)
	return r(minf(299.9, no * 100 + (100.0 if free_ else minf(99, cleared / float(GX * GY) / NEED * 100))), 10)
func my_score() -> float:
	return worth()
func fmt(v: float) -> String:
	return "frei!" if v >= 300 else "%d %%" % roundi(v / 3)

func touch(_i: int, at: Vector2, down: bool, _t: float) -> void:
	last = Vector2.INF
	if down:
		_rub(at)
func drag(_i: int, at: Vector2, _t: float) -> void:
	_rub(at)

func _rub(at: Vector2) -> void:
	if not plays or now <= 0 or ready_ or free_ or rise != 0 or over.has(me):
		return
	var inv := layer.global_transform.affine_inverse()
	var o: Vector3 = inv * main.cam.project_ray_origin(at)
	var d: Vector3 = inv.basis * main.cam.project_ray_normal(at)
	var hit := o - d * (o.z / d.z)
	var p := Vector2((hit.x / W + 0.5) * TW, (0.5 - hit.y / H) * TH)
	if p.x < 0 or p.y < 0 or p.x > TW or p.y > TH:
		last = Vector2.INF
		return
	var from := p if last == Vector2.INF else last
	var n := maxi(1, ceili(p.distance_to(from) / 6))
	for i in range(1, n + 1):
		_rub_at(from.lerp(p, i / float(n)))
	last = p
	rubbed += p.distance_to(from)
	if rubbed > 60:
		rubbed = 0.0
		Sfx.play("tap")
	if cleared / float(GX * GY) >= NEED:
		_free_card()

func _rub_at(p: Vector2) -> void:
	cleared += _stamp(cells, p.x, p.y)
	for y in range(maxi(0, ceili(p.y - BRUSH)), mini(int(TH) - 1, floori(p.y + BRUSH)) + 1):
		var half := sqrt(maxf(0, BRUSH * BRUSH - (y - p.y) * (y - p.y)))
		mask.fill_rect(Rect2i(int(p.x - half), y, int(half * 2), 1), Color.BLACK)
	dirty = true

func _free_card() -> void:
	free_ = true
	layer.visible = false
	puff(Vector3(0, 2.6, 0.3), ["ffd166", "ff5d8f", "3a86ff", "2bd46f"], 30, 4, 6)
	Sfx.play("good")
	Sfx.buzz(100)
	if no + 1 >= CARDS:
		ready_ = true
		fin = clock() * 1000
		main.say("Fertig in %s s!" % ("%.1f" % (fin / 1000)).replace(".", ","), 2.0)
		shown_all = 0.0
		_tell(true)
		done(worth())
		return
	swap_at = time + 0.65
	_tell(true)

func _tell(at_once := false) -> void:
	tally(worth())
	# Das Raster zu Bits gepackt
	var bits := PackedByteArray()
	bits.resize(GX * GY / 8)
	for i in cells.size():
		if cells[i]:
			bits[i / 8] |= 1 << (i % 8)
	mirror([no, free_, ready_, bits], at_once)

func draw(dt: float, t: float) -> void:
	if plays and t > 0 and not over.has(me):
		_tell()
	elif not plays and seen.has(who):
		_follow()
	if time >= swap_at:
		swap_at = INF
		if plays:
			_new_card(no + 1)
			_tell(true)
		rise = -4.0
	if dirty:
		dirty = false
		mask_tex.update(mask)
	if free_ and swap_at < INF:
		rise += dt * 9
		card.rotation.z += dt * 2.5
	elif rise < 0:
		card.rotation.z = 0.0
		rise = minf(0, rise + dt * 10)
	card.position.y = 2.45 + rise + sin(time * 2) * 0.02
	if shown_all >= 0:
		# Am Ende alle drei Lose noch einmal zeigen
		shown_all += dt
		if shown_all > 0.45:
			for n in CARDS:
				faces[n].visible = true
				var wide: bool = not main.upright()
				faces[n].scale = faces[n].scale.lerp(Vector3.ONE * (0.42 if wide else 0.5), minf(1, dt * 7))
				faces[n].position = faces[n].position.lerp(Vector3((n - 1) * 2.1, 0, 0.3) if wide else Vector3(0, 1.5 - n * 1.5, 0.3), minf(1, dt * 7))
				faces[n].rotation.z = lerpf(faces[n].rotation.z, (n - 1) * 0.05, minf(1, dt * 7))
	if t > 0:
		var part := 1.0 if ready_ or free_ else minf(1, cleared / float(GX * GY) / NEED)
		main.info("Alle frei!" if ready_ else "Los %d von %d" % [no + 1, CARDS], part)

func _follow() -> void:
	var s: Array = seen[who][1]
	if s[0] != no:
		_new_card(s[0])
		rise = -4.0
	if s[1] and not free_:
		free_ = true
		layer.visible = false
		puff(Vector3(0, 2.6, 0.3), ["ffd166", "ff5d8f", "3a86ff", "2bd46f"], 30, 4, 6)
	if s[2] and not ready_:
		ready_ = true
		shown_all = 0.0
	if free_:
		return
	for i in cells.size():
		if s[3][i / 8] & (1 << (i % 8)) and not cells[i]:
			cells[i] = 1
			cleared += 1
			mask.fill_rect(Rect2i(i % GX * 8 - 1, i / GX * 8 - 1, 10, 10), Color.BLACK)
			dirty = true
