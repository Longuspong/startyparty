extends RtGame
## Eisstock: zurückziehen und loslassen, reihum. Gerechnet wird in curling_sim.gd.

const RING_COLS := ["ffd166", "ffffff", "ef476f", "3a86ff"]
const HEAD := 6
const DOTS := 10
var stones: Array = []
var dots: Array[Node3D] = []
var dot_mat: StandardMaterial3D
var strength: Kraft
var my_turn := false
var shot := false
var last_turn := -1
var pull := {on = false, id = -1, from = Vector2.ZERO, pow = 0.0, ang = 0.0}
## Höhe, über der die Kamera steht (INF = Zielen)
var follow := INF
var told := 0.0

## Balken für die Stärke
class Kraft extends Control:
	var part := 0.0
	func _draw() -> void:
		var w := minf(size.x * 0.7, 560.0)
		var r := Rect2((size.x - w) / 2, size.y - 90, w, 40)
		draw_style_box(Ui.box(Color(Kit.INK, 0.75), 20, 0, 0), r)
		draw_style_box(Ui.box(Bau.PINK if part > 0.85 else Bau.SUN if part > 0.5 else Bau.GREEN, 15, 0, 0), Rect2(r.position + Vector2(6, 6), Vector2(maxf(28, (w - 12) * part), 28)))

func make() -> Rt:
	return CurlingSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "curling", "winter", -0.6)
	var w := CurlingSim.W
	var l := CurlingSim.L
	var b := Bau.new().m(Bau.box(w * 2, 0.5, l * 2), "eaf7ff", 0, -0.25)
	for q: int in [-1, 1]:
		b.m(Bau.rbox(0.2, 0.5, l * 2 + 0.4, 0.05), "a8743f", q * (w + 0.1), 0).m(Bau.rbox(w * 2 + 0.4, 0.5, 0.2, 0.05), "a8743f", 0, 0, q * (l + 0.1))
	for i in 4:
		var k := 3 - i
		b.m(Bau.plate(CurlingSim.RINGS[k][0], 0, 48), RING_COLS[k], 0, 0.006 + i * 0.005, CurlingSim.TARGET_Z, {rx = -PI / 2})
		var inner: float = CurlingSim.RINGS[k - 1][0] if k else 0.0
		var n := name_tag(str(CurlingSim.RINGS[k][1]), 0.0058)
		n.billboard = BaseMaterial3D.BILLBOARD_DISABLED
		n.no_depth_test = false
		n.rotation.x = -PI / 2
		n.position = Vector3(0, 0.035, CurlingSim.TARGET_Z + ((CurlingSim.RINGS[k][0] + inner) / 2 if inner else 0.0))
	b.m(Bau.box(w * 2, 0.012, 0.07), "ef476f", 0, 0.006, CurlingSim.HOG_Z).m(Bau.plate(0.46, 0.4, 32), "7fb6d6", 0, 0.01, CurlingSim.START_Z, {rx = -PI / 2})
	b.node(self)
	for k in ids.size() * sim.rounds:
		stones.append(null)
	dot_mat = Kit.glow(Color("2b6cb0"))
	for k in DOTS:
		dots.append(Kit.add(self, Kit.ball(0.065, 10), dot_mat))
		dots[-1].visible = false
	strength = Kraft.new()
	strength.visible = false
	overlay(strength)

func _stone(owner: int) -> Dictionary:
	var id: int = ids[owner]
	var g := Node3D.new()
	add_child(g)
	var r := CurlingSim.R
	Bau.new().m(Bau.cyl(r, r, 0.32, 20), "4a5063", 0, 0.16).m(Bau.cyl(r * 0.86, r * 0.95, 0.08, 20), tint(id), 0, 0.35).node(g)
	var f := Kit.figure("%s_idle" % Net.animal(id)[0])
	f.scale = Vector3.ONE * 0.4
	f.position.y = 0.38
	g.add_child(f)
	var t := name_tag("", 0.0065)
	t.modulate = Kit.SUN if id == me else Color.WHITE
	t.reparent(g, false)
	t.position.y = 1.2
	return {g = g, owner = owner, st = 0, sink = 0.0, pts = 0, tag = t}

func look(snap: bool) -> void:
	var w := CurlingSim.W + 0.35
	if not main.upright():
		var l := CurlingSim.L + 0.2
		main.aim(Vector3.ZERO, 74, 0, [Vector3(-w, 0, -l), Vector3(w, 0, -l), Vector3(-w, 0, l), Vector3(w, 0, l)], 0.1, 0.02, snap)
	elif follow == INF:
		# Zielen: die ganze Scheibe unter den Köpfen, der eigene Stein unten mit Platz für den Finger
		var top := CurlingSim.TARGET_Z - 2.4
		main.aim(Vector3.ZERO, 52, 0, [Vector3(-w, 0, top), Vector3(w, 0, top), Vector3(-1.6, 0, CurlingSim.START_Z + 0.5), Vector3(1.6, 0, CurlingSim.START_Z + 0.5)], 0.12, 0.2, snap)
	else:
		main.aim(Vector3.ZERO, 76, 0, [Vector3(-w, 0, follow - 3), Vector3(w, 0, follow - 3), Vector3(-w, 0, follow + 3), Vector3(w, 0, follow + 3)], 0.1, 0.1, snap)

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if down:
		if my_turn and not shot and not pull.on:
			pull = {on = true, id = i, from = at, pow = 0.0, ang = 0.0}
			strength.visible = true
	elif pull.on and pull.id == i:
		_let_go()
		if my_turn and pull.pow >= CurlingSim.MIN_POW:
			shot = true
			_tell()
			Sfx.play("whoosh")
			Sfx.buzz(15)
		else:
			steer(0, 0, false)

func drag(i: int, at: Vector2, _t: float) -> void:
	if not pull.on or pull.id != i:
		return
	var d: Vector2 = at - pull.from
	var v: Vector2 = main.size()
	# Nur nach vorne: Wer nach oben zieht, schießt nicht
	pull.pow = 0.0 if d.y <= 0 else minf(1, d.length() / (0.45 * minf(v.x, v.y)))
	pull.ang = clampf(atan2(-d.x, maxf(1, d.y)), -CurlingSim.MAX_ANG, CurlingSim.MAX_ANG)
	strength.part = pull.pow
	strength.queue_redraw()
	# Die anderen sehen das Zielen, aber nicht jede Kleinigkeit einzeln
	if absf(now - told) > 0.1:
		told = now
		_tell()

func _tell() -> void:
	steer(sin(pull.ang) * pull.pow, cos(pull.ang) * pull.pow, shot)

func _let_go() -> void:
	pull.on = false
	strength.visible = false

func draw(dt: float, t: float) -> void:
	var phase: int = raw.w[0]
	var turn: int = raw.w[1]
	for k in stones.size():
		if stones[k] == null and raw.w[HEAD + k * 4] >= 0:
			stones[k] = _stone(raw.w[HEAD + k * 4])
	var id: int = ids[stones[turn].owner]
	var mine := plays and t > 0 and phase == 0 and id == me and not sim.done()
	if turn != last_turn and t > 0 and phase == 0:
		last_turn = turn
		shot = false
		_let_go()
		steer(0, 0, false)
		if mine:
			Sfx.play("turn")
			Sfx.buzz(40)
	if my_turn and not mine:
		_let_go()
	my_turn = mine
	if rose("hits", raw.w[5]):
		Sfx.play("thud")
		Sfx.buzz(25)
	for k in stones.size():
		if stones[k] == null:
			continue
		var q: Dictionary = stones[k]
		var o := HEAD + k * 4
		var st: int = raw.w[o + 3]
		var at := Vector3(s.w[o + 1], 0, s.w[o + 2])
		var gone := st == CurlingSim.GONE
		if gone and q.st != CurlingSim.GONE and q.g.visible:
			puff(at + Vector3(0, 0.1, 0), ["ffffff", "bfe8ff", "8fd3f4"], 12, 2.5, 6)
			Sfx.play("minus")
			if ids[q.owner] == me:
				Sfx.buzz(60)
		q.st = st
		q.sink = q.sink + dt if gone else 0.0
		q.g.visible = (k == turn and phase == 0 and st == CurlingSim.WAIT) or st == CurlingSim.ICE or (gone and q.sink < 0.5)
		q.g.position = at
		q.g.scale = Vector3.ONE * maxf(0.01, 1 - q.sink * 2)
		var pts := CurlingSim.points_at(at.x, at.z) if st == CurlingSim.ICE else 0
		if pts < q.pts and st == CurlingSim.ICE and phase == 1 and k != turn:
			puff(at + Vector3(0, 0.5, 0), ["ffd166", "ffffff"], 8, 2.5, 6)
			if ids[q.owner] == me:
				Sfx.buzz(50)
		q.pts = pts
		q.tag.visible = pts > 0 and phase != 1
		q.tag.text = "+%d" % pts
	follow = INF if t <= 0 or phase == 0 else maxf(CurlingSim.TARGET_Z + 0.4, s.w[HEAD + turn * 4 + 2]) if phase == 1 else CurlingSim.TARGET_Z + 0.4
	# Vorschau: beim eigenen Schuss direkt vom Finger, sonst aus dem Spielstand
	var pw: float = pull.pow if mine and pull.on else 0.0 if mine else Vector2(raw.w[3], raw.w[4]).length()
	var ang: float = pull.ang if mine and pull.on else atan2(raw.w[3], raw.w[4])
	for k in DOTS:
		var len := 0.45 + pw * 2.8 * (k + 1) / DOTS
		dots[k].visible = t > 0 and phase == 0 and pw > 0.04
		dots[k].position = Vector3(sin(ang) * len, 0.1, CurlingSim.START_Z - cos(ang) * len)
	dot_mat.albedo_color = Bau.PINK if pw > 0.85 else Color("2b6cb0")
	main.info("Alle Steine liegen" if phase == 3 else ("Du bist dran" if id == me else "%s ist dran" % Net.animal(id)[1]))

func points() -> Dictionary:
	var out := {}
	for id: int in ids:
		out[id] = "%d%s" % [raw.p[id][0], " " + "●".repeat(raw.p[id][1]) if raw.p[id][1] else ""]
	return out

func seconds_left(_t: float) -> float:
	return raw.w[2] if raw.w[0] == 0 else -1.0

func ending() -> void:
	var sc := sim.scores()
	for k in stones.size():
		if stones[k] and sc[ids[stones[k].owner]] == sc.values().max():
			puff(stones[k].g.position + Vector3(0, 0.8, 0), Bau.CONF, 14, 3.5, 6)
	Sfx.play("win", 0.8)
