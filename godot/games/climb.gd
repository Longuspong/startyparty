extends SoloGame
## Seil-Sprint: Hand über Hand nach oben. Das Seil klebt am Daumen. Ohne Daumen rutscht man ab.

const H := 40.0
const LONG := 30000.0
const SLIDE := 7.0
const GAP := 1.5
## Ein ganzer Bildschirm Daumenweg = so viele Meter
const PULL := 3.4
const VIEW := 6.6
## Duell: Bis zu diesem Abstand bleiben beide im Bild
const BOTH := 6.5
var men := {}
var h := 0.0
var slide := 0.0
var fin := -1.0
var grabbed := false
var pulled := 0.0
## Daumen auf dem Seil: [Ort, Weg seit dem letzten Bild]
var grips := {}
var thumbs: Thumbs
var key := 0
var key_at := -9.0
var cam_y := 1.5
var cam_d := 0.0

class Thumbs extends Control:
	var grips := {}
	func _process(_dt: float) -> void:
		queue_redraw()
	func _draw() -> void:
		for g: Array in grips.values():
			draw_circle(g[0], 74, Color(1, 1, 1, 0.22))
			draw_arc(g[0], 74, 0, TAU, 48, Color(Kit.SUN, 0.95), 9, true)

## Ein Bot zieht Zug für Zug und greift um. Manchmal lässt er zu früh los und rutscht ab
static func trace(d: String, sd: int, id: String) -> Dictionary:
	var rng := sim_rng(sd, "climb:" + id)
	var length: float = skill(d, 1.35, 1.5, 1.6)
	var pull: float = skill(d, 450, 380, 345)
	var hand: float = skill(d, 230, 150, 110)
	var slip: float = skill(d, 0.07, 0.04, 0.015)
	var again: float = skill(d, 420, 300, 220)
	const DT := 1000.0 / 60
	var steps := []
	var y := 0.0
	var t := 0.0
	var last := -1000.0
	while t < LONG:
		var l := maxf(0.6, length + rng.gauss(0, 0.2))
		var dur := maxf(150, pull * (0.85 + rng.next() * 0.3))
		var u := 0.0
		while u < dur and t < LONG:
			y = minf(H, y + (l * DT) / dur)
			t += DT
			if t - last >= 50:
				last = t
				steps.append([r(t), r(y, 100)])
			if y >= H:
				steps.append([r(t), H])
				return {score = worth(H, r(t)), fin = r(t), steps = steps}
			u += DT
		if rng.next() < slip:
			var v := 0.0
			var until := t + again * (0.7 + rng.next() * 0.6)
			while t < until and t < LONG:
				v = minf(SLIDE, v + (DT / 1000) * 9)
				y = maxf(0, y - (v * DT) / 1000)
				t += DT
				if t - last >= 50:
					last = t
					steps.append([r(t), r(y, 100)])
		else:
			t += hand * (0.8 + rng.next() * 0.4)
	return {score = worth(y, -1), fin = LONG, steps = steps}

## Oben = 1000 + Restzeit in Zehnteln, sonst die Höhe
static func worth(y: float, fin_: float) -> float:
	return 1000 + r((LONG - fin_) / 100) if fin_ >= 0 and fin_ <= LONG else r(minf(y, H - 0.1), 10)

func _x(id: int) -> float:
	return (ids.find(id) - (ids.size() - 1) / 2.0) * GAP

func scene() -> void:
	Kulisse.side(self, "zelt", {back = 0.5, tall = H + 7, front = 3})
	var span := maxf(4, ids.size() * GAP + 1.4)
	var b := Bau.new().m(Bau.rbox(span, 0.35, 0.35, 0.06), "8a5a33", 0, H + 1.4, -0.4)
	for k: int in [-1, 1]:
		b.m(Bau.box(0.35, H + 1.6, 0.35), "8a5a33", k * span / 2, (H + 1.6) / 2, -0.4)
	for id: int in ids:
		b.m(Bau.cyl(0.06, 0.06, H + 1.4, 8), "d9b77e", _x(id), (H + 1.4) / 2)
		for k in range(1, int(H)):
			b.m(Bau.ball(0.1, 10), "b8955a", _x(id), k)
	b.node(self)
	for k in range(5, int(H), 5):
		var l := name_tag("%d m" % k, 0.0075)
		l.position = Vector3(-span / 2 - 0.5, k, -0.2)
	var goal := name_tag("ZIEL", 0.012)
	goal.modulate = Kit.SUN
	goal.position = Vector3(0, H + 2.1, -0.4)
	for id: int in ids:
		var g := Node3D.new()
		g.position.x = _x(id)
		add_child(g)
		var f := fig(id, 0.62)
		hang(g, f, Vector3(0, -0.62, 0.3))
		hang(g, tag(id, 0.0062), Vector3(0, 0.95, 0.4))
		var bell := Bau.new().m(Bau.cone(0.32, 0.45, 18), "ffd166", 0, 0, 0, {lit = 0.3}).m(Bau.ball(0.08, 10), "8a5a33", 0, -0.24).node(self, _x(id) + 0.45, H + 1.0)
		men[id] = {g = g, f = f, bell = bell, h = 0.0, shown = 0.0, rung = -1.0}
	if plays:
		thumbs = Thumbs.new()
		thumbs.grips = grips
		overlay(thumbs)

func my_score() -> float:
	return worth(h, fin)
func fmt(v: float) -> String:
	return "oben!" if v >= 1000 else "%d m" % floori(v)

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if not plays:
		return
	if down:
		if fin >= 0 or now <= 0:
			return
		if grips.is_empty() and slide > 2.5:
			Sfx.buzz(30)
			Sfx.play("tap")
		grips[i] = [at, 0.0]
		slide = 0.0
		grabbed = true
	elif grips.erase(i) and grips.is_empty() and fin < 0 and h > 0.2:
		main.say("Abgerutscht! Erst den anderen Daumen aufsetzen", 1.1)
		Sfx.buzz(50)
func drag(i: int, at: Vector2, _t: float) -> void:
	if grips.has(i):
		grips[i][1] += at.y - grips[i][0].y
		grips[i][0] = at

## Pro Bild zählt nur ein Daumen (der am weitesten zieht), sonst wäre man mit zwei Fingern doppelt so schnell
func _pull(dt: float) -> void:
	for q: Array in [[KEY_LEFT, 1], [KEY_A, 1], [KEY_RIGHT, 2], [KEY_D, 2]]:
		if Input.is_physical_key_pressed(q[0]) and key != q[1]:
			key = q[1]
			key_at = time
			h = minf(H, h + 0.55)
			slide = 0.0
			grabbed = true
			Sfx.play("step")
	if grips.size():
		var dy := -INF
		for g: Array in grips.values():
			dy = maxf(dy, g[1])
			g[1] = 0.0
		var m: float = dy * PULL / main.size().y
		h = clampf(h + m, 0, H)
		if m > 0:
			pulled += m
			if pulled > 0.9:
				pulled = 0.0
				Sfx.play("step")
	elif time - key_at > 0.45 and grabbed and h > 0:
		slide = minf(SLIDE, slide + dt * 9)
		h = maxf(0, h - slide * dt)

func _height(id: int) -> float:
	if id == me and plays:
		return h
	if traces.has(id):
		var tr: Dictionary = traces[id]
		return minf(H, Spiele.trace_at(tr, now * 1000)) if tr.score < 1000 or now * 1000 < tr.fin else H
	return seen[id][1][0] if seen.has(id) else 0.0

func draw(dt: float, t: float) -> void:
	if plays and t > 0 and not over.has(me) and t * 1000 <= LONG:
		_pull(dt)
		if h >= H:
			fin = r(t * 1000)
			Sfx.play("win")
			Sfx.buzz(160)
			main.say("Oben nach %s s!" % ("%.1f" % t).replace(".", ","), 2.5)
			grips.clear()
			mirror([H], true)
			done(my_score())
		else:
			tally(my_score())
			mirror([r(h, 100)])
	var lead := 0.0
	for id: int in men:
		var c: Dictionary = men[id]
		var want := _height(id)
		c.shown = want if id == me else lerpf(c.shown, want, minf(1, dt * 8))
		var moves: bool = absf(want - c.h) > 0.002
		c.h = want
		c.g.position.y = 0.9 + c.shown
		c.f.rotation.z = sin(c.shown * 3.2) * 0.12
		c.f.position = Vector3(sin(c.shown * 3.2) * 0.05, -0.62 + breathe(c.f, dt) + (absf(sin(c.shown * 6.4)) * 0.05 if moves else 0.0), 0.3)
		if c.shown >= H - 0.05 and c.rung < 0:
			c.rung = 0.0
			c.f.set_meta("joy", 3.0)
			puff(c.bell.position, ["ffd166", "ffffff", "ff5d8f"], 24, 3, 5)
			if id != me:
				Sfx.play("plus")
		if c.rung >= 0:
			c.rung += dt
			c.bell.rotation.z = sin(time * 14) * 0.4 * maxf(0, 1 - fmod(c.rung, 3))
		lead = maxf(lead, c.shown)
	if plays and t > 0:
		main.info("Oben!" if fin >= 0 else "%s / %d m" % [("%.1f" % h).replace(".", ","), int(H)], h / H)
	_camera(dt, t, lead)

func _camera(dt: float, t: float, lead: float) -> void:
	var v: Vector2 = main.size()
	var ratio := v.x / v.y
	var k := tan(deg_to_rad(20))
	var far := func(high: float, wide: float) -> float: return maxf(high / 2 / k, wide / 2 / (k * ratio))
	var all := ids.size() * GAP + 0.6
	# Übersicht: alle Seile, Höhe des Vordersten. Nach dem Start fährt die Kamera an die eigene Figur heran
	var x := 0.0
	var y := lead + 1
	var d: float = far.call(VIEW, all)
	if plays and ids.size() == 2:
		var other: float = men[ids[0] if ids[1] == me else ids[1]].shown
		var apart := smoothstep(BOTH, BOTH + 3, absf(other - h))
		var gap := clampf(other - h, -BOTH, BOTH) * (1 - apart)
		y = h + gap / 2 + 1
		d = far.call(maxf(VIEW, absf(gap) + 3.2), all)
	elif plays:
		var q := smoothstep(0, 0.9, t)
		x = lerpf(0, _x(me) * (1.0 if ratio < 0.8 else 0.6), q)
		y = lerpf(y, h + 1, q)
		d = lerpf(d, far.call(VIEW, 0.0), q)
	var solo := plays and ids.size() != 2
	cam_y = y if solo else lerpf(cam_y, y, minf(1, dt * (8 if plays else 3)))
	cam_d = d if solo or cam_d == 0 else lerpf(cam_d, d, minf(1, dt * 4))
	main.eye(Vector3(x, cam_y + 0.4, cam_d), Vector3(x, cam_y, 0), 40)
