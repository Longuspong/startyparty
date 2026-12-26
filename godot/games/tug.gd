extends SoloGame
## Tauziehen: so schnell wie möglich tippen. Der Schnitt des Teams zählt.

const LONG := 10000.0
var left: Array = []
var right: Array = []
var rope: Node3D
var men: Array = []
var taps := 0
var shown := 0.0
var jerk := 0.0
var burst_ := false

## Ein Bot zieht gleichmäßig, mal etwas schneller, mal langsamer
static func trace(d: String, sd: int, id: String) -> Dictionary:
	var rng := sim_rng(sd, "tug:" + id)
	var pace: float = skill(d, 4.6, 6.3, 7.7)
	var steps := []
	var v := 0.0
	for k in 50:
		v += 0.2 * pace * (0.75 + rng.next() * 0.5)
		steps.append([(k + 1) * 200.0, floorf(v)])
	return {score = r(v), fin = LONG, steps = steps}

func scene() -> void:
	Kulisse.side(self, "hafen", {y = 0.1, back = 1})
	# Das eigene Team steht immer links
	left = Net.teams[0]
	for t: Array in Net.teams:
		if t.has(who):
			left = t
	right = Net.teams.filter(func(t: Array) -> bool: return t != left)[0]
	var b := Bau.new()
	for d: int in [-1, 1]:
		b.m(Bau.box(9.4, 0.34, 3.4), "d39a62", d * 5.9, -0.17)
		for i in 17:
			b.m(Bau.box(0.04, 0.03, 3.42), "a9713f", d * (1.75 + i * 0.55), 0.002)
		for x: float in [1.45, 3.6, 5.8]:
			for z: float in [-1.5, 1.5]:
				b.m(Bau.cyl(0.17, 0.2, 2.8, 12), "8a5a34", d * x, -1.05, z).m(Bau.cyl(0.22, 0.22, 0.13, 12), "ffffff", d * x, 0.4, z, {lit = 0.15})
	b.node(self)
	# Alles hängt am Seil und rutscht mit
	rope = Node3D.new()
	add_child(rope)
	Bau.new().m(Bau.cyl(0.07, 0.07, 22, 10), "c9a46a", 0, 0.75, 0, {rz = PI / 2}).m(Bau.cyl(0.03, 0.03, 0.7, 8), "5a3d00", 0, 1.05).m(Bau.rbox(0.4, 0.26, 0.04, 0.015), "ef476f", 0.2, 1.28, 0, {lit = 0.3}).node(rope)
	for side: Array in [[left, -1], [right, 1]]:
		for i in side[0].size():
			var id: int = side[0][i]
			var g := Node3D.new()
			rope.add_child(g)
			g.position = Vector3(side[1] * (2.4 + i * 1.5), 0, (i % 2) * 0.3)
			var f := fig(id, 1)
			hang(g, f)
			g.rotation.y = -side[1] * PI / 2
			hang(rope, tag(id, 0.0075), g.position + Vector3(0, 2.15 + (i % 2) * 0.4, 0))
			men.append({id = id, f = f, last = 0.0, jerk = 0.0})
	if plays:
		main.tasten.setup([{label = "ZIEH!"}])
		main.tasten.pressed.connect(func(_i: int) -> void: _tap())

func look(snap: bool) -> void:
	# Die Kamera geht mit dem Seil mit, damit niemand aus dem Bild gezogen wird
	var far := 3.3 + (maxi(left.size(), right.size()) - 1) * 2.4
	main.aim(Vector3(shown, 0.8, 0), 12, 0, [Vector3(shown - far, 0, 0), Vector3(shown + far, 0, 0), Vector3(shown, 3, 0), Vector3(shown, -1.2, 0)], 0.14, maxf(0.1, main.foot()) if main.upright() else 0.1, snap)

func my_score() -> float:
	return taps
func touch(_i: int, _at: Vector2, down: bool, _t: float) -> void:
	if down:
		_tap()
func _tap() -> void:
	if not plays or now <= 0 or clock() * 1000 > LONG or over.has(me):
		return
	taps += 1
	Sfx.play("tap")
	Sfx.buzz(8)

## Es zählt der Schnitt des Teams, also steht der auch oben
func points() -> Dictionary:
	var out := {}
	for t: Array in Net.teams:
		for id: int in t:
			out[id] = str(roundi(_avg(t)))
	return out

func _avg(l: Array) -> float:
	return l.reduce(func(a: float, id: int) -> float: return a + (taps if id == me and plays else value(id)), 0.0) / maxf(1, l.size())

func draw(dt: float, t: float) -> void:
	if plays and t > 0:
		tally(taps)
	var by := _avg(left) - _avg(right)
	shown = lerpf(shown, clampf(-by * 6, -150, 150) / 40, minf(1, dt * 9))
	rope.position.x = shown
	if t * 1000 >= LONG and not burst_:
		burst_ = true
		puff(Vector3(shown, 1.3, 0), ["ef476f", "ffd166", "3a86ff"], 30, 4, 6)
	# Zurücklehnen und ruckartig ziehen
	for m: Dictionary in men:
		var v: float = taps if m.id == me and plays else value(m.id)
		if v > m.last:
			m.jerk = 0.12
		m.last = v
		m.jerk = maxf(0, m.jerk - dt)
		var y := breathe(m.f, dt)
		m.f.rotation.x = lerpf(m.f.rotation.x, 0.0 if burst_ else -0.35 - m.jerk * 2.5, minf(1, dt * 30))
		m.f.position.y = y + (0.0 if burst_ else absf(sin(time * 10 + m.id)) * 0.05)
