extends SoloGame
## Flattermann: Alle fliegen gleichzeitig durch dieselben Tore. Tippen = Flügelschlag. Wer am weitesten kommt, gewinnt.

const LONG := 60000.0
const HEARTS := 3
const FLOOR := 0.45
const CEIL := 10.4
const BR := 0.4
const G := 21.0
const UP := 7.1
const FIRST := 9.0
const EVERY := 5.3
const HALF := 0.5
const SAFE := 1.5
## Bis zum ersten Tipp schwebt man, aber höchstens so lange
const HOVER := 2.0
const DT := 1 / 120.0
## So weit fliegen die anderen (nur im Bild) hinter mir her
const BACK := [0.95, 1.65, 2.35, 3.05]
var course: Array = []
var track := Node3D.new()
var gates: Array = []
var near: Array = []
var birds: Array = []
var bird := fresh()
var sim_t := 0.0
## Zeitpunkte der Tipps: Jeder zählt genau dann, wann er kam, auch wenn das Handy ruckelt
var taps: Array = []
var me_x := -1.0
var half_w := 4.0
var last_one := 0.0
## Flugbahnen der anderen Menschen: Spieler -> [[Zeit, Höhe, Herzen, raus], …]
var logs := {}

static func dist(t: float) -> float:
	return 0.0 if t <= 0 else 3.2 * t + 0.0225 * t * t
static func speed(t: float) -> float:
	return 3.2 + 0.045 * maxf(0, t)
static func worth(t: float) -> float:
	return r(dist(minf(t, LONG / 1000)), 10)

static func plan(sd: int) -> Array:
	var rng := Rng.new((sd ^ 0x5f1a9) & 0xFFFFFFFF)
	var out := []
	var end := dist(LONG / 1000) + 12
	var y := 5.2
	var i := 0
	while FIRST + i * EVERY < end:
		var k := minf(1, i / 26.0)
		# Anfangs fast auf einer Höhe, später mit großen Sprüngen
		var jump := 1.1 + 2.5 * k
		var n := y + (rng.next() * 2 - 1) * jump
		if n < 2.4 or n > 8.3:
			n = y + (1 if n < 2.4 else -1) * rng.next() * jump
		y = clampf(n, 2.4, 8.3)
		out.append({x = FIRST + i * EVERY, y = y, gap = 3.5 + (2.55 - 3.5) * k, sway = 0.55 if i > 9 and i % 3 == 1 else 0.0, ph = rng.next() * 6.28})
		i += 1
	return out

static func gate_y(g: Dictionary, t: float) -> float:
	return g.y + (sin(t * 1.7 + g.ph) * g.sway if g.sway else 0.0)

static func fresh() -> Dictionary:
	return {y = 5.2, v = 0.0, hearts = HEARTS, safe = 0.0, out = -1.0, on = false}

static func _in_gate(c: Array, y: float, t: float) -> bool:
	var x := dist(t)
	var i := int(r((x - FIRST) / EVERY))
	if i < 0 or i >= c.size():
		return false
	var dx := maxf(0, absf(c[i].x - x) - HALF)
	if dx >= BR:
		return false
	# Ecken sind rund: Knapp vorbei ist vorbei
	return absf(y - gate_y(c[i], t)) > c[i].gap / 2 - sqrt(BR * BR - dx * dx)

## Ein Schritt. Rückgabe: "hit" (Herz weg), "out" (letztes Herz weg)
static func move(b: Dictionary, c: Array, dt: float, t: float, beat: bool) -> String:
	if b.out >= 0:
		return ""
	b.on = b.on or beat or t >= HOVER
	if not b.on:
		return ""
	if beat:
		b.v = UP
	b.v = maxf(-11, b.v - G * dt)
	b.y += b.v * dt
	b.safe = maxf(0, b.safe - dt)
	if b.y > CEIL:
		b.y = CEIL
		b.v = minf(0, b.v)
	var low: bool = b.y <= FLOOR
	if low:
		b.y = FLOOR
		b.v = UP * 1.15
	if b.safe > 0 or (not low and not _in_gate(c, b.y, t)):
		return ""
	b.hearts -= 1
	if b.hearts <= 0:
		b.out = t
		return "out"
	b.safe = SAFE
	if not low:
		b.v = UP * 0.8
	return "hit"

## Ein Bot zielt auf die Lücke, schätzt sie aber nie ganz genau und wird mit dem Tempo unsicherer
static func trace(d: String, sd: int, id: String) -> Dictionary:
	var rng := sim_rng(sd, "flap:" + id)
	var c := plan(sd)
	var b := fresh()
	var ys := PackedFloat32Array()
	var hs := PackedByteArray()
	var steps := []
	var sg: float = skill(d, 0.52, 0.42, 0.3)
	var gate := -1
	var err := 0.0
	var wait := 0.0
	var k := 0
	while k < 6000 and b.out < 0:
		var t := k / 100.0
		if k % 4 == 0:
			ys.append(r(b.y, 100))
			hs.append(b.hearts)
		if k % 25 == 0:
			steps.append([k * 10.0, worth(t)])
		k += 1
		t = k / 100.0
		var i := maxi(0, ceili((dist(t) - HALF - BR - FIRST) / EVERY))
		if i != gate:
			gate = i
			err = rng.gauss(0, sg * (0.55 + 0.75 * minf(1.4, t / 40)))
		wait -= 0.01
		# Flügelschlag, wenn er gleich unter seine Ziellinie sinkt
		var aim := (gate_y(c[i], t) if i < c.size() else 5.0) - 0.55 + err
		var beat: bool = wait <= 0 and b.v < 1.5 and b.y + b.v * 0.05 < aim
		if beat:
			wait = 0.13 + rng.next() * 0.05
		move(b, c, 0.01, t, beat)
	ys.append(r(b.y, 100))
	hs.append(b.hearts)
	var fin: float = b.out if b.out >= 0 else LONG / 1000
	return {score = worth(fin), fin = r(fin * 1000), steps = steps, y = ys, h = hs}

func scene() -> void:
	course = plan(Net.game_seed)
	Kulisse.side(self, "wiese", {back = 2.5})
	add_child(track)
	var b := Bau.new().m(Bau.cyl(HALF + 0.14, HALF + 0.14, 0.42, 24), Bau.PINK, 0, -0.21, 0, {lit = 0.2})
	for i in 12:
		b.m(Bau.cyl(HALF - 0.02, HALF - 0.02, 0.72, 22), Color.WHITE if i % 2 == 0 else Bau.PINK, 0, -0.78 - i * 0.72, 0, {lit = 0.2})
	var pole := b.mesh()
	for g: Dictionary in course:
		var lo := gather(Kit.add(track, pole, Bau.mat(), Vector3(g.x, 0, 0)))
		var hi := gather(Kit.add(track, pole, Bau.mat(), Vector3(g.x, 0, 0), Vector3(PI, 0, 0)))
		gates.append({g = g, lo = lo, hi = hi, past = false})
	# Blumen vorn, Bäume weiter hinten: So sieht man das Tempo
	var bits := [Bau.new().m(Bau.cone(0.12, 0.5, 6), Bau.GREEN, 0, 0.2).m(Bau.ico(0.16, 2), "ffffff", 0, 0.5, 0, {lit = 0.3}).mesh(), Bau.new().m(Bau.cone(0.12, 0.5, 6), Bau.GREEN, 0, 0.2).m(Bau.ico(0.16, 2), Bau.SUN, 0, 0.5, 0, {lit = 0.3}).mesh(), Bau.new().m(Bau.cone(0.14, 0.45, 5), "5cb85c", -0.12, 0.2, 0, {rz = 0.25}).m(Bau.cone(0.14, 0.6, 5), "6cc864", 0.1, 0.28, 0, {rz = -0.15}).mesh()]
	for i in 22:
		near.append([gather(Kit.add(self, bits[2 if i % 4 else 1 if i % 8 == 0 else 0], Bau.mat(), Vector3(0, 0, 1.1 + ((i * 7) % 5) * 0.42))), i / 22.0 * 28, 1.0])
	var woods := [Bau.tree(Color("5bb75b")).mesh(), Bau.tree(Color("3f9d56")).mesh()]
	for i in 7:
		var o := gather(Kit.add(self, woods[i % 2], Bau.mat(), Vector3(0, 0, -2.6 - (i % 3) * 0.5)))
		o.scale = Vector3.ONE * (1.1 + (i % 3) * 0.2)
		near.append([o, i / 7.0 * 28 + i % 3, 0.55])
	var wing := Bau.new()
	var order := ids.duplicate()
	if plays:
		order.erase(me)
		order.push_front(me)
	for k in order.size():
		var id: int = order[k]
		var g := Node3D.new()
		add_child(g)
		var turn_ := Node3D.new()
		g.add_child(turn_)
		var f := fig(id, 0.68)
		hang(turn_, f, Vector3(0, -0.5, 0))
		f.rotation.y = 1.15
		var wings := []
		for q: int in [-1, 1]:
			var w := Node3D.new()
			w.position = Vector3(-0.12, 0.08, q * 0.2)
			turn_.add_child(w)
			Bau.new().m(Bau.rbox(0.34, 0.08, 0.5, 0.035), "ffffff", 0, 0, q * 0.3, {lit = 0.3}).m(Bau.rbox(0.24, 0.07, 0.36, 0.03), "e8f2ff", -0.05, 0.01, q * 0.62, {lit = 0.3}).node(w)
			wings.append(w)
		var l := tag(id, 0.0078 if k == 0 else 0.0062)
		hang(g, l, Vector3(0, 1.0 + (k % 3) * 0.38, 0.4))
		# Ich fliege vorn, die anderen dahinter
		birds.append({id = id, g = g, turn = turn_, f = f, wings = wings, tag = l, off = (BACK[k - 1] if k else 0.0) if plays else k * 0.8, z = -0.35 * k if k else 0.3, last = 5.2, beat = 0.0, h = HEARTS, gone = 0.0, dead = false})

func look(snap: bool) -> void:
	var v: Vector2 = main.size()
	var ratio := v.x / v.y
	var wide := ratio > 1.05
	var k := tan(deg_to_rad(17))
	# Hoch: so nah wie möglich, aber das nächste Tor muss zu sehen sein
	var d := 12.4 / 2 / k if wide else maxf(7.6 / 2 / (k * ratio), 13.6 / 2 / k)
	half_w = k * d * ratio
	me_x = -half_w * (0.35 if wide else 0.2)
	main.eye(Vector3(0, 6 if wide else 5.6, d), Vector3(0, 5.5 if wide else 5.0, 0), 34, 1.0 if snap else 0.08)

func my_score() -> float:
	return worth(bird.out if bird.out >= 0 else clampf(sim_t, 0, LONG / 1000))
func fmt(v: float) -> String:
	return "%d m" % roundi(v)

func touch(_i: int, _at: Vector2, down: bool, _t: float) -> void:
	if down and plays and bird.out < 0 and not over.has(me) and now > 0:
		taps.append(maxf(sim_t, clock()))
		birds[0].beat = 1.0
		Sfx.play("step")
func _unhandled_key_input(e: InputEvent) -> void:
	if e.pressed and not e.is_echo() and e.physical_keycode in [KEY_SPACE, KEY_ENTER, KEY_UP, KEY_W]:
		touch(0, Vector2.ZERO, true, 0)

func stated(id: int, t: float, d: Array) -> void:
	super(id, t, d)
	if d.size() == 2 and d[1].size():
		if not logs.has(id):
			logs[id] = []
		if logs[id].is_empty() or d[1][0] > logs[id][-1][0]:
			logs[id].append(d[1])
			if logs[id].size() > 40:
				logs[id].pop_front()

## Höhe, Herzen und wann raus (-1 = fliegt noch) eines anderen zur Zeit t
func _at(id: int, t: float) -> Array:
	if traces.has(id):
		var tr: Dictionary = traces[id]
		var q := clampf(t * 1000 / 40, 0, tr.y.size() - 1)
		var i := floori(q)
		var gone: bool = t * 1000 >= tr.fin and tr.fin < LONG
		return [lerpf(tr.y[i], tr.y[mini(i + 1, tr.y.size() - 1)], q - i), 0 if gone else tr.h[i], tr.fin / 1000 if gone else -1.0]
	var l: Array = logs.get(id, [])
	if l.is_empty():
		return [5.2, HEARTS, -1.0]
	for i in l.size():
		if l[i][0] >= t:
			if i == 0:
				return [l[0][1], l[0][2], l[0][3]]
			var k := clampf((t - l[i - 1][0]) / maxf(0.001, l[i][0] - l[i - 1][0]), 0, 1)
			return [lerpf(l[i - 1][1], l[i][1], k), l[i][2], l[i][3]]
	return [l[-1][1], l[-1][2], l[-1][3]]

func _out(id: int) -> float:
	if traces.has(id):
		return traces[id].fin / 1000 if traces[id].fin < LONG and traces[id].fin <= now * 1000 else -1.0
	return logs[id][-1][3] if logs.has(id) else -1.0

func _tell(at_once := false) -> void:
	tally(my_score())
	mirror([sim_t, r(bird.y, 100), bird.hearts, bird.out], at_once)

func _fly(t: float) -> void:
	# Nur ganze Schritte, sonst fiele man je nach Bildrate verschieden schnell
	while sim_t + DT <= t + 1e-9 and bird.out < 0:
		sim_t += DT
		var beat: bool = taps.size() > 0 and taps[0] <= sim_t
		if beat:
			taps.pop_front()
		var ev := move(bird, course, DT, sim_t, beat)
		if ev == "":
			continue
		var gone := ev == "out"
		puff(Vector3(me_x, bird.y, 0.6), ["ef476f", "ffd166", "ffffff"] if gone else ["ffffff", "ffd166"], 34 if gone else 14, 4.5, 7)
		Sfx.buzz(160 if gone else 50)
		Sfx.play("bad")
		main.say("Bruchlandung nach %d m!" % roundi(my_score()) if gone else "Rumms! Letztes Herz!" if bird.hearts == 1 else "Rumms! Noch %d Herzen" % bird.hearts, 2.4 if gone else 1.3)
		_tell(true)
	if bird.out >= 0:
		done(my_score())
		return
	_tell()
	# Alle anderen liegen schon am Boden: noch ein Stück, dann ist Schluss
	var outs := ids.filter(func(id: int) -> bool: return id != me).map(_out)
	if outs.size() and outs.min() >= 0:
		if last_one == 0:
			last_one = maxf(t, outs.max()) + 1.6
			main.say("Du fliegst als Letzter!", 1.5)
		if t >= last_one:
			puff(Vector3(me_x, bird.y, 0.6), Bau.CONF, 36, 5, 6)
			main.say("Gewonnen! %d m" % roundi(my_score()), 3.0)
			_tell(true)
			done(my_score())

func draw(dt: float, t_: float) -> void:
	var t := clampf(t_, 0, LONG / 1000)
	if plays and t_ > 0 and not over.has(me):
		_fly(t)
	# Bin ich fertig, steht die Strecke still, sobald alle liegen
	var far := dist(t)
	track.position.x = me_x - far
	for g: Dictionary in gates:
		var x: float = g.g.x - far + me_x
		var on := absf(x) < half_w + 1.2
		g.lo.visible = on
		g.hi.visible = on
		if on:
			var y := gate_y(g.g, t)
			g.lo.position.y = y - g.g.gap / 2
			g.hi.position.y = y + g.g.gap / 2
		if not g.past and x < me_x - HALF:
			g.past = true
			if plays and bird.out < 0 and t_ > 0:
				Sfx.play("count")
	for n: Array in near:
		n[0].position.x = fposmod(n[1] - far * n[2], 28) - 14
	for k in birds.size():
		var b: Dictionary = birds[k]
		var mine: bool = plays and k == 0
		var s: Array = [bird.y, bird.hearts, bird.out] if mine else _at(b.id, t - b.off / speed(t))
		var wait: bool = not bird.on if mine else t <= 0
		if s[1] < b.h:
			b.h = s[1]
			if not mine:
				puff(Vector3(me_x - b.off, s[0], 0.4), ["ffffff", "ffd166"], 8, 3, 7, 0.8)
		# Vor dem Start schweben alle auf der Stelle
		var y: float = 5.2 + sin(time * 3 + k) * 0.18 if wait else s[0]
		var vy: float = (y - b.last) / maxf(0.001, dt)
		if vy > 3 and b.beat < 0.2 and not mine:
			b.beat = 1.0
		b.last = y
		b.beat = maxf(0, b.beat - dt * 4.5)
		breathe(b.f, dt, 0)
		if s[2] >= 0:
			# Bruchlandung: trudelt nach unten und bleibt zurück
			b.gone += dt
			b.g.position = Vector3(me_x - b.off - b.gone * speed(t), maxf(0.3, s[0] + 3 * b.gone - 11 * b.gone * b.gone), b.z)
			b.turn.rotation.z = b.gone * 7
			b.turn.visible = true
			b.tag.visible = false
			b.g.visible = b.gone < 2
			if not b.dead:
				b.dead = true
				if not mine and t_ > 0 and not (plays and bird.out >= 0):
					main.say("%s ist raus" % Net.animal(b.id)[1], 1.2)
			continue
		b.g.position = Vector3(me_x - b.off, y, b.z)
		b.turn.rotation.z = lerpf(b.turn.rotation.z, 0.0 if wait else clampf(vy * 0.055, -0.7, 0.45), minf(1, dt * 12))
		var a: float = sin(time * 14) * 0.5 if wait else sin(b.beat * TAU) * 0.95 + 0.25
		b.wings[0].rotation.x = a
		b.wings[1].rotation.x = -a
		# Nach einem Rumms blinkt man
		b.turn.visible = not (mine and bird.safe > 0) or sin(time * 32) > -0.2
	if plays:
		main.info("Gelandet" if bird.out >= 0 else "Herzen  %d / %d" % [bird.hearts, HEARTS], bird.hearts / float(HEARTS), Color("ff8fab"))
