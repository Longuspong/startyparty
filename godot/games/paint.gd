extends RtGame
## Schleuderklecks: Farbballons auf die Nägel einer Drehscheibe werfen. Gerechnet wird in paint_sim.gd.

const R := 4.6
const TOP := 0.3
## So weit über dem Finger liegt das Ziel, damit man es sieht
const LIFT := 105.0
## So hoch halten sie den Ballon
const HAND := 1.75
const NR := PaintSim.RINGS
const NA := PaintSim.SPOKES
const TITLES := ["Frühling im Mixer", "Pizza mit Rückenwind", "Sonntag in der Waschmaschine", "Pfütze mit Ehrgeiz", "Regenbogen hat Schluckauf", "Torte nach der Party", "Karussell um drei Uhr", "Socke sucht Socke"]
var mi := -1
var world := Node3D.new()
var disc := Node3D.new()
var seats: Array = []
var pins := {}
var spike: Mesh
var skin: Mesh
## Fliegende Ballons: [wer, Abwurf] -> Daten
var flies := {}
var arrows: Array = []
var arrow_mat: StandardMaterial3D
# Das Blatt
var ink: ShaderMaterial
var tex: ImageTexture
var px := PackedByteArray()
var was := PackedByteArray()
var moving := {}
# Eingabe
var finger := -1
var at := Vector2.ZERO
var since := 0.0
var hold_ := false
var popped := false
var cross := Node3D.new()
var cross_ring: Node3D
var cross_mat: StandardMaterial3D
var hits := 0
var missed := 0
var told := 0
var shown := false
var zoom := 1.0
var frame_: Node3D

func make() -> Rt:
	return PaintSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

static func seat(i: int, n: int) -> float:
	return -PI / 2 + i * TAU / n

func scene() -> void:
	Kulisse.around(self, "paint", "wiese")
	mi = ids.find(me) if plays else -1
	var n := ids.size()
	add_child(world)
	# Jeder sitzt bei sich unten
	world.rotation.y = -seat(mi, n) - PI / 2 if mi > 0 else 0.0
	Bau.new().m(Bau.cyl(R + 0.34, R + 0.44, 0.34, 64), "b0743f", 0, 0.05).m(Bau.cyl(R + 0.16, R + 0.16, 0.06, 64), "7d4f29", 0, 0.23).node(world)
	world.add_child(disc)
	disc.position.y = TOP
	px.resize(NR * NA * 4)
	was.resize(NR * NA)
	tex = ImageTexture.create_from_image(Image.create_from_data(NA, NR, false, Image.FORMAT_RGBA8, px))
	ink = Kit.shader("klecks")
	ink.set_shader_parameter("blatt", tex)
	ink.set_shader_parameter("tinte", PackedColorArray(range(4).map(func(i: int) -> Color: return tint(ids[i]) if i < n else Color.WHITE)))
	ink.set_shader_parameter("halb", R)
	Kit.add(disc, Bau.one(Bau.plate(R, 0, 96), Color.WHITE, {rx = -PI / 2}).mesh(), ink)
	# Kerben am Rand der Scheibe und Pfeile auf dem Tisch: So sieht man auch ohne Farbe, wie herum es geht
	var dots := Bau.new()
	for i in 24:
		dots.m(Bau.cyl(0.055, 0.055, 0.05, 8), "d9b98a", cos(i / 24.0 * TAU) * (R + 0.02), 0, sin(i / 24.0 * TAU) * (R + 0.02))
	dots.node(disc)
	arrow_mat = Kit.glow(Color("ffe9c4", 0.9))
	for way: int in [1, -1]:
		var a := Bau.new()
		var l := Bau.shape([Vector2(-0.12, -0.17), Vector2(0.06, 0), Vector2(-0.12, 0.17), Vector2(0.02, 0.17), Vector2(0.2, 0), Vector2(0.02, -0.17)], 0.01)
		var one := Bau.one(l, Color.WHITE, {rx = -PI / 2, ry = PI / 2 if way > 0 else -PI / 2})
		for i in 12:
			var w := i / 12.0 * TAU
			a.put(one, cos(w) * (R + 0.27), 0.275, -sin(w) * (R + 0.27), 1, w)
		arrows.append(a.node(world, 0, 0, 0, false, arrow_mat))
	spike = Bau.new().m(Bau.cyl(0.31, 0.34, 0.08, 20), Kit.INK, 0, 0.03).m(Bau.cyl(0.23, 0.25, 0.08, 18), "ffc928", 0, 0.08, 0, {lit = 0.3}).m(Bau.cyl(0.05, 0.15, 1.15, 12), Kit.INK, 0, 0.62).m(Bau.cyl(0.015, 0.105, 1.2, 12), "c9d2e3", 0, 0.68, 0.03, {lit = 0.35}).mesh()
	for i in n:
		_seat(i, n)
	_cross()

func _balloon(c: Color) -> Node3D:
	var o := {lit = 0.28}
	var g := Bau.new().m(Bau.ball(0.5, 20), c, 0, 0, 0, {sy = 1.12, lit = 0.28}).m(Bau.ball(0.5, 12), Color.WHITE, -0.17, 0.32, -0.2, {sx = 0.2, sy = 0.12, sz = 0.28, lit = 0.7}).m(Bau.cyl(0.02, 0.12, 0.14, 8), c, 0, -0.6, 0, o).node(world)
	g.visible = false
	return g

static func _wide(size: float) -> float:
	return 0.55 + 0.75 * size

func _seat(i: int, n: int) -> void:
	var a := seat(i, n)
	var id: int = ids[i]
	var g := Node3D.new()
	g.rotation.y = a
	world.add_child(g)
	var f := fig(id, 0.95)
	hang(g, f, Vector3(R + 0.95, 0.05, 0))
	f.rotation.y = -PI / 2
	# Wer zu lange hält, ist von oben bis unten bekleckert
	var b := Bau.new()
	for k in 7:
		var d := 0.42 + (k % 3) * 0.14
		b.m(Bau.ball(0.5 * d, 12), tint(id), cos(k * 2.4) * 0.36, 0.35 + (k % 4) * 0.32, sin(k * 2.4) * 0.36, {lit = 0.3})
	var mess := b.node(g, f.position.x, 0.05)
	mess.visible = false
	seats.append({id = id, a = a, f = f, mess = mess, tag = tag(id, 0.0085), hand = Vector3(cos(a) * (R + 0.75), HAND, -sin(a) * (R + 0.75)), held = _balloon(tint(id)), arm = 0.0, st = 0})

## Ziel: Der Kreis zeigt, wie nah am Nagel es reicht. Er wächst mit dem Ballon
func _cross() -> void:
	world.add_child(cross)
	var fill := Kit.add(cross, Bau.one(Bau.plate(0.9, 0, 32), Color.WHITE, {rx = -PI / 2}).mesh(), Kit.glow(Color(tint(me), 0.35), false, true))
	var dark := Kit.ring(0.97, 0.24, Kit.glow(Kit.INK, false, true))
	cross_mat = Kit.glow(Color.WHITE, false, true)
	cross_mat.render_priority = 2
	cross_ring = Node3D.new()
	cross.add_child(cross_ring)
	for q: Node3D in [fill, dark, Kit.ring(0.94, 0.12, cross_mat)]:
		if q.get_parent():
			q.reparent(cross_ring, false)
		else:
			cross_ring.add_child(q)
	Kit.add(cross, Bau.one(Bau.plate(0.1, 0, 16), Color.WHITE, {rx = -PI / 2}).mesh(), cross_mat)
	cross.visible = false

func look(snap: bool) -> void:
	var n := ids.size()
	var x := R + (1.6 if n == 4 else 0.75 if n == 3 else 0.5)
	var z := R + (1.9 if n == 2 else 1.7)
	var k := 1 + 0.16 * (zoom - 1)
	main.aim(Vector3.ZERO, 76, 0, [Vector3(-x, 0, 0) * k, Vector3(x, 0, 0) * k, Vector3(0, 0, -z) * k, Vector3(0, 0, z) * k], 0.12, 0.05, snap)

# ---------- Eingabe: Finger auf die Scheibe, dort landet der Ballon ----------

## Wo der Ballon landen soll, auf dem Tisch (1 = Rand der Scheibe)
func _aim() -> Vector2:
	var p := world.to_local(main.under(at - Vector2(0, LIFT), TOP))
	return Vector2(p.x, -p.z) / maxf(1, Vector2(p.x, p.z).length() / (R * 0.97)) / R

## Gezielt wird auf die Stelle der Scheibe, die beim Landen dort ist
func _tell(b: bool) -> void:
	var p := _aim().rotated(-PaintSim.turn_at(now * 1000 + PaintSim.FLY))
	steer(p.x, p.y, b)

func touch(i: int, p: Vector2, down: bool, t: float) -> void:
	if mi < 0:
		return
	if down and finger < 0 and t > 0 and not shown:
		finger = i
		at = p
		hold_ = true
		popped = false
		since = now
		Sfx.buzz(8)
		_tell(true)
	elif not down and i == finger:
		finger = -1
		hold_ = false
		if not popped:
			Sfx.play("step")
			Sfx.buzz(18)
		_tell(false)

func drag(i: int, p: Vector2, _t: float) -> void:
	if i == finger:
		at = p

# ---------- Zeichnen ----------

## Nur Felder anfassen, die gerade ihre Farbe wechseln
func _sheet(dt: float) -> void:
	if sim.cells != was:
		for i in was.size():
			if sim.cells[i] != was[i]:
				moving[i] = true
		was = sim.cells.duplicate()
	if moving.is_empty():
		return
	var e := 1 - exp(-dt * 16)
	for i: int in moving.keys():
		var busy := false
		for k in 4:
			var want := 255 if was[i] == k + 1 else 0
			var d := want - px[i * 4 + k]
			if d:
				px[i * 4 + k] = want if absi(d) < 12 else px[i * 4 + k] + int(d * e)
				busy = busy or absi(d) >= 12
		if not busy:
			moving.erase(i)
	tex.update(Image.create_from_data(NA, NR, false, Image.FORMAT_RGBA8, px))

## Stelle der Scheibe um diese Zeit, auf dem Tisch
func _spot(x: float, y: float, ms: float) -> Vector3:
	var p := Vector2(x, y).rotated(PaintSim.turn_at(ms)) * R
	return Vector3(p.x, TOP, -p.y)

func draw(dt: float, _t: float) -> void:
	var ms := maxf(0, now) * 1000
	var end := ms >= PaintSim.PLAY
	_sheet(dt)
	disc.rotation.y = PaintSim.turn_at(ms)
	var way := signf(PaintSim.turn_at(ms + 40) - PaintSim.turn_at(maxf(0, ms - 10)))
	way = way if way else 1.0
	for k in 2:
		arrows[k].visible = not end and (k == 0) == (way > 0)
		arrows[k].rotation.y = PaintSim.turn_at(ms)
	_pins(dt, ms, end)
	_flies(ms, way)
	_turns(ms, end)
	_seats(dt, end)
	cross.visible = hold_ and not popped and not end
	if cross.visible:
		var held := now - since
		var p := _aim()
		cross.position = Vector3(p.x * R, TOP + 0.05, -p.y * R)
		cross_ring.scale = Vector3.ONE * PaintSim.reach(PaintSim.size_of(held)) * R
		cross_mat.albedo_color = (Bau.PINK if sin(time * 24) > 0 else Color.WHITE) if held > PaintSim.SHAKY else Bau.SUN if held >= PaintSim.FULL else Color.WHITE
		_tell(true)
	if end and not shown:
		_finish()

## Nägel: neue fahren heraus, getroffene versinken
func _pins(dt: float, ms: float, end: bool) -> void:
	var seen := {}
	for q: Array in sim.nails:
		seen[q[0]] = true
		if not pins.has(q[0]):
			var g := Kit.add(disc, spike, Bau.mat(), Vector3(q[1] * R, 0, -q[2] * R))
			var soon := Kit.ring(0.24, 0.1, Kit.glow(Color(tint(me), 0.8)))
			world.add_child(soon)
			pins[q[0]] = {g = g, soon = soon}
		var p: Dictionary = pins[q[0]]
		var u := clampf((ms - q[3]) / PaintSim.RISE, 0, 1)
		p.g.scale.y = maxf(0.01, p.g.scale.y - dt * 5) if end else maxf(0.01, u * (1 + sin(u * PI) * 0.6) if u < 1 else 1.0)
		p.g.visible = p.g.scale.y > 0.02
		# Wo er gleich ist: Das hilft, bis man es heraushat
		p.soon.visible = hold_ and not popped and hits < 2 and not end
		if p.soon.visible:
			p.soon.position = _spot(q[1], q[2], ms + PaintSim.FLY) + Vector3(0, 0.04, 0)
	for id: int in pins.keys():
		if seen.has(id):
			continue
		var p: Dictionary = pins[id]
		p.g.scale.y -= dt * 7
		p.soon.visible = false
		if p.g.scale.y < 0.02:
			p.g.queue_free()
			p.soon.queue_free()
			pins.erase(id)

func _flies(ms: float, way: float) -> void:
	for b: Dictionary in sim.balls:
		var key := [b.who, int(b.at)]
		if not flies.has(key):
			if ms - b.at > PaintSim.FLY * 0.8:
				continue
			flies[key] = {g = _balloon(tint(ids[b.who])), shade = hang(world, blot(0.5, 0.25)), hit = 0.0}
			seats[b.who].arm = 1.0
		flies[key].merge({b = b}, true)
	for key: Array in flies.keys():
		var f: Dictionary = flies[key]
		var b: Dictionary = f.b
		var land: float = b.at + PaintSim.FLY
		var u := clampf((ms - b.at) / PaintSim.FLY, 0, 1)
		var k := _wide(b.size)
		var goal := _spot(b.x, b.y, land)
		f.g.visible = true
		f.shade.visible = u < 1
		if not f.hit:
			f.g.position = seats[b.who].hand.lerp(goal, u) + Vector3(0, sin(u * PI) * 2.1, 0)
			f.g.scale = Vector3.ONE * k * (1 + sin(u * PI) * 0.25)
			f.g.rotation = Vector3(u * 5, 0, u * 2)
			f.shade.position = Vector3(f.g.position.x, TOP + 0.03, f.g.position.z)
			f.shade.scale = Vector3.ONE * k * (0.5 + 0.7 * u)
			if u >= 1 and b.st != PaintSim.FLIES:
				f.hit = ms
				_landed(f, b, goal)
		elif b.st == PaintSim.BOING:
			# Zwei Hopser über den Rand hinaus
			var q: float = (ms - f.hit) / 620
			var l := maxf(0.3, Vector2(goal.x, goal.z).length())
			var far := minf(1, q) * (R + 1.6 - minf(l, R))
			var dir := Vector3(goal.x / l + way * goal.z / l * 0.6, 0, goal.z / l - way * goal.x / l * 0.6)
			var hop := absf(sin(minf(1, q) * TAU))
			var flat := 1 - 0.45 * maxf(0, 1 - hop * 4)
			f.g.position = goal + dir * far + Vector3(0, 0.4 * k + hop * (1.3 if q < 0.5 else 0.7), 0)
			f.g.scale = Vector3(2 - flat, flat, 2 - flat) * k * (maxf(0.01, (1.1 - q) / 0.3) if q > 0.8 else 1.0)
		if (f.hit and (b.st == PaintSim.SPLAT or ms - f.hit > 680)) or ms - land > 900 or (not f.hit and not b in sim.balls):
			f.g.queue_free()
			f.shade.queue_free()
			flies.erase(key)

func _landed(f: Dictionary, b: Dictionary, goal: Vector3) -> void:
	var mine: bool = b.who == mi
	if b.st == PaintSim.SPLAT:
		f.g.visible = false
		var c := tint(ids[b.who])
		puff(world.to_global(goal + Vector3(0, 0.4, 0)), [c, c, Color.WHITE], 14 + roundi(b.size * 14) if mine else 10, 3 + b.size * 2, 9, 1 + b.size * 0.5)
		Sfx.play("splash")
		if mine:
			hits += 1
			missed = 0
			main.shake = maxf(main.shake, 0.15 + b.size * 0.25)
			Sfx.buzz(60 if b.size > 0.8 else 30)
	elif mine:
		Sfx.play("bonk")
		Sfx.buzz(12)
		missed += 1
		if missed in [2, 5]:
			main.say("Ziel dahin, wo der Nagel gleich ist!", 2.0)

## Umkehr und Endspurt ansagen
func _turns(ms: float, end: bool) -> void:
	var next := 0
	while next < PaintSim.TURNS.size() and PaintSim.TURNS[next][0] <= ms:
		next += 1
	var last := next == PaintSim.TURNS.size()
	var left: float = 99.0 if last else (PaintSim.TURNS[next][0] - ms) / 1000
	var soon := left < PaintSim.WARN / 1000
	if soon and told < next * 2 - 1:
		told = next * 2 - 1
		Sfx.play("count")
		main.say("Gleich andersrum!", 1.5)
	if told < (next - 1) * 2:
		told = (next - 1) * 2
		if ms - PaintSim.TURNS[next - 1][0] < 1500:
			Sfx.play("turn")
			main.say("Endspurt: schneller, und mehr Nägel!" if last else "Andersrum!", 2.0 if last else 1.1)
	arrow_mat.albedo_color.a = 0.45 + 0.55 * sin(time * 18) if soon else 0.9
	main.info("Fertig!" if end else "Endspurt!" if last else "Andersrum in %d" % ceili(left))

func _seats(dt: float, end: bool) -> void:
	for i in seats.size():
		var q: Dictionary = seats[i]
		var e: Array = raw.p[q.id]
		var messy: bool = e[3] == PaintSim.MESSY
		var c := tint(q.id)
		if messy and q.st != PaintSim.MESSY:
			puff(world.to_global(q.hand), [c, Color.WHITE], 26, 4, 9, 1.4)
			Sfx.play("splash")
			if i == mi:
				popped = true
				Sfx.buzz(160)
				main.say("Zu lange gehalten!", 1.5)
				main.shake = 0.35
		q.st = e[3]
		var held: float = e[4] if e[3] == PaintSim.HOLD else 0.0
		q.held.visible = held > 0.02 and not messy and not end
		if q.held.visible:
			# Kurz vorm Platzen zittert er
			var nerve := clampf((held - PaintSim.SHAKY) / (PaintSim.POP - PaintSim.SHAKY), 0, 1)
			var k := _wide(PaintSim.size_of(held)) * (1 + nerve * 0.25)
			var w := 0.05 * (0.4 + nerve * 2)
			q.held.position = q.hand + Vector3(sin(time * 61) * 0.1 * nerve, 0.35 * k, cos(time * 53) * 0.1 * nerve)
			q.held.scale = Vector3(1 + sin(time * 30) * w, 1 + cos(time * 30) * w, 1) * k
			q.held.rotation.z = sin(time * 5) * 0.08
		q.arm = maxf(0, q.arm - dt * 3.5)
		q.mess.visible = messy
		q.f.visible = not end
		q.tag.visible = not end
		q.f.position.y = 0.05 + breathe(q.f, dt) + (0.0 if messy else minf(0.15, held * 0.1) if held else sin(q.arm * PI) * 0.4)
		q.f.rotation.y = -PI / 2 + (sin(time * 34) * 0.5 if messy else 0.0)
		if messy and randf() < dt * 9:
			puff(world.to_global(q.hand), [c], 2, 3, 9)
		# Schilder: unten und oben neben der Figur, an den Seiten darüber und etwas zur Mitte hin
		var p: Vector3 = q.f.global_position
		var side := absf(p.x) > 1.5
		q.tag.position = Vector3(p.x * 0.9, 1.5, p.z - 1.5) if side else Vector3(p.x + 1.45, 1.5, p.z)

## Der Rahmen fürs fertige Bild
func _finish() -> void:
	shown = true
	hold_ = false
	finger = -1
	const S := R + 0.62
	frame_ = Node3D.new()
	add_child(frame_)
	var mount := []
	for i in 65:
		var a := i / 64.0 * TAU
		mount.append(Vector2(cos(a), sin(a)))
	var b := Bau.new()
	var tri := []
	for i in 64:
		var ends := [mount[i], mount[i + 1]].map(func(d: Vector2) -> Vector2: return d * S / maxf(absf(d.x), absf(d.y)))
		var in_ := [mount[i] * R * 0.985, mount[i + 1] * R * 0.985]
		tri.append([Vector3(in_[0].x, 0, in_[0].y), Vector3(ends[0].x, 0, ends[0].y), Vector3(ends[1].x, 0, ends[1].y)])
		tri.append([Vector3(in_[0].x, 0, in_[0].y), Vector3(ends[1].x, 0, ends[1].y), Vector3(in_[1].x, 0, in_[1].y)])
	b.m(Bau.flat(tri, Vector3(0, -50, 0)), "fff6e4", 0, 0, 0, {lit = 0.2})
	for k in 4:
		var side := k % 2
		b.m(Bau.rbox(0.5 if side else S * 2 + 0.5, 0.35, S * 2 + 0.5 if side else 0.5, 0.1), "f0b429", [0, S, 0, -S][k], 0.05, [S, 0, -S, 0][k], {lit = 0.25})
	b.node(frame_)
	frame_.scale = Vector3.ONE * 1.9
	frame_.position.y = 3.5
	var t := create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	t.tween_property(frame_, "scale", Vector3.ONE, 0.65)
	t.tween_property(frame_, "position:y", 0.55, 0.65)
	t.tween_property(self, "zoom", 2.0, 0.65)
	Sfx.play("win")
	main.say("„%s“ – ein Meisterwerk!" % TITLES[Net.game_seed % TITLES.size()], 5.0)

func seconds_left(t: float) -> float:
	return maxf(0, PaintSim.PLAY / 1000 - maxf(0, t))

func points() -> Dictionary:
	var out := {}
	for i in ids.size():
		out[ids[i]] = "%d %%" % roundi(raw.w[i])
	return out

func ending() -> void:
	pass
