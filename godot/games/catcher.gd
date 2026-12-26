extends SoloGame
## Konfetti-Kescher: Konfetti fangen, Gewitterwolken ausweichen. Gemessen wird in einem Feld von 400 mal 600.

const LONG := 20000.0
const STUN := 1500.0
const REACH := 50.0
## Der Kescher sitzt an einem Rucksack: so hoch und so weit hinter der Figur. Dort fällt auch das Konfetti hinein
const HOOP := 2.05
const BACK := 0.72
const FRONT := 0.3
const COLORS: Array[Color] = [Color("ff5d8f"), Color("ffd166"), Color("3a86ff"), Color("2bd46f"), Color("9b5de5"), Color("ff8a1f")]
var drops: Array = []
var man: Node3D
var x := 200.0
var target := 200.0
var score := 0
var stunned := 0.0
var got: Array = []
var last_t := 0.0
var step_ := 0.0

static func fall(sd: int) -> Array:
	var rng := Rng.new(sd)
	var out := []
	for i in 58:
		var at := i / 58.0 * (LONG - 2200) + rng.next() * 250
		out.append({at = at, x = 30 + rng.next() * 340, v = 210 + at / LONG * 190 + rng.next() * 60, bad = rng.next() < 0.2, color = int(rng.next() * 6), spin = rng.next() * 360})
	return out

## Ein Bot sieht dieselben Teile, läuft mit begrenztem Tempo und übersieht manchmal eine Wolke
static func trace(diff_: String, sd: int, id: String) -> Dictionary:
	var ds := fall(sd)
	var rng := old_rng(sd, "catch:" + id)
	var speed: float = skill(diff_, 0.17, 0.34, 0.5)
	var react: float = skill(diff_, 750, 380, 220)
	var aim: float = skill(diff_, 40, 24, 10)
	var see: float = skill(diff_, 0.3, 0.6, 0.95)
	const DT := 1000.0 / 60
	var ta := []
	var ys := []
	var known := []
	for d: Dictionary in ds:
		ta.append(d.at + 585.0 / d.v * 1000)
		ys.append(-30.0)
		known.append(d.bad and rng.next() < see)
	var gone := {}
	var bx := 200.0
	var to := 200.0
	var sum := 0
	var stun_ := 0.0
	var think := 0.0
	var steps := []
	var t := 0.0
	while t < LONG:
		if t >= think:
			think = t + react * (0.7 + rng.next() * 0.6)
			var best := -1
			for i in ds.size():
				var d: Dictionary = ds[i]
				if gone.has(i) or d.bad or t < d.at + react * 0.5 or ta[i] < t + 60:
					continue
				if absf(d.x - bx) - REACH * 0.7 > speed * (ta[i] - t) or (best >= 0 and ta[i] >= ta[best]):
					continue
				# Eine bemerkte Wolke, die gleichzeitig dort ankommt: lieber nicht
				var risky := false
				for j in ds.size():
					if known[j] and not gone.has(j) and absf(ta[j] - ta[i]) < 450 and absf(ds[j].x - d.x) < REACH * 1.3:
						risky = true
						break
				if not risky:
					best = i
			if best >= 0:
				to = ds[best].x + (rng.next() - 0.5) * 2 * aim
			for j in ds.size():
				if known[j] and not gone.has(j) and ta[j] > t and ta[j] - t < 700 and absf(ds[j].x - to) < REACH + 10:
					to = ds[j].x + (1 if to >= ds[j].x else -1) * (REACH + 30)
			to = clampf(to, 40, 360)
		if t >= stun_:
			bx += clampf(to - bx, -speed * DT, speed * DT)
		for i in ds.size():
			var d: Dictionary = ds[i]
			if t < d.at:
				break
			if gone.has(i):
				continue
			ys[i] += d.v * DT / 1000
			if ys[i] > 535 and ys[i] < 575 and absf(d.x - bx) < REACH:
				gone[i] = true
				if d.bad:
					sum = maxi(0, sum - 1)
					stun_ = t + STUN
				else:
					sum += 1
				steps.append([r(t), sum])
			elif ys[i] > 640:
				gone[i] = true
		t += DT
	return {score = float(sum), fin = LONG, steps = steps}

func scene() -> void:
	drops = fall(Net.game_seed)
	Kulisse.side(self, "wiese", {back = 1})
	man = Node3D.new()
	add_child(man)
	# Alles hängt an der Figur selbst, so hüpft und atmet es mit
	var f := hang(man, fig(who, 1))
	var gear := Bau.new().m(Bau.torus(0.62, 0.06, 8, 24), Bau.SUN, 0, HOOP, -BACK, {rx = PI / 2, lit = 0.2})
	gear.m(Bau.rbox(0.62, 0.56, 0.3, 0.1), "3a86ff", 0, 0.68, -0.5).m(Bau.rbox(0.66, 0.2, 0.34, 0.08), "2563c9", 0, 0.9, -0.5).m(Bau.rbox(0.36, 0.22, 0.1, 0.04), "2563c9", 0, 0.58, -0.68)
	for q: int in [-1, 1]:
		gear.m(Bau.tube([Vector3(q * 0.33, 0.5, -0.5), Vector3(q * 0.42, 1.1, -0.56), Vector3(q * 0.62, HOOP, -BACK)], 0.035), "7a4a2a")
		gear.m(Bau.torus(0.3, 0.045, 8, 20), "2563c9", q * 0.27, 0.72, -0.14, {ry = PI / 2})
	gear.node(f)
	var bag := CylinderMesh.new()
	bag.top_radius = 0.6
	bag.bottom_radius = 0.02
	bag.height = 0.6
	bag.cap_top = false
	bag.cap_bottom = false
	var m := Kit.glow(Color(1, 1, 1, 0.6))
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	Kit.add(f, bag, m, Vector3(0, HOOP - 0.3, -BACK)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var cloud := Bau.new()
	for q: Array in [[-0.3, 0.0, 0.35], [0.3, 0.0, 0.33], [0.0, 0.18, 0.38]]:
		cloud.m(Bau.ico(q[2], 2), "6b7080", q[0], q[1])
	cloud.m(Bau.shape([Vector2(0.05, 0), Vector2(-0.16, -0.36), Vector2(-0.02, -0.34), Vector2(-0.1, -0.68), Vector2(0.18, -0.26), Vector2(0.04, -0.28), Vector2(0.16, 0)], 0.1), "ffe14d", 0, -0.12, 0.05, {lit = 1})
	var storm := cloud.mesh()
	var bits := COLORS.map(func(c: Color) -> Mesh: return Bau.one(Bau.box(0.6, 0.42, 0.07), c, {lit = 0.25}).mesh())
	for d: Dictionary in drops:
		d.y = -30.0
		d.done = false
		d.node = Kit.add(self, storm if d.bad else bits[d.color], Bau.mat())
		d.node.visible = false

func look(snap: bool) -> void:
	main.aim(Vector3(0, 4.6, 0), 3, 0, [Vector3(-5.2, 1, 0.3), Vector3(5.2, 1, 0.3), Vector3(0, -0.6, 0.3), Vector3(0, 9.4, 0.3)], 0.1, 0.05, snap)

static func _x(v: float) -> float:
	return (v - 200) / 36
static func _y(v: float) -> float:
	return HOOP + (560 - v) * (8 / 560.0)

func _reach(at: Vector2) -> void:
	if plays:
		target = clampf(main.wall(at, FRONT).x * 36 + 200, 40, 360)
func touch(_i: int, at: Vector2, down: bool, _t: float) -> void:
	if down:
		_reach(at)
func drag(_i: int, at: Vector2, _t: float) -> void:
	_reach(at)

func my_score() -> float:
	return score

func draw(dt: float, t_: float) -> void:
	var t := t_ * 1000
	var was := x
	if not plays:
		_follow(dt, t)
	elif t_ > 0 and not over.has(me):
		for q: Array in [[KEY_LEFT, -1], [KEY_A, -1], [KEY_RIGHT, 1], [KEY_D, 1]]:
			if Input.is_physical_key_pressed(q[0]) and t >= stunned:
				target = clampf(target + q[1] * dt * 600, 40, 360)
		# In kleinen Schritten, damit auch bei wenigen Bildern nichts durch das Netz fällt
		while last_t < minf(t, LONG):
			var d := minf(1000 / 60.0, minf(t, LONG) - last_t)
			last_t += d
			_step(d)
		tally(score)
		mirror([r(t), r(x), score, got])
		if t >= LONG:
			mirror([LONG, r(x), score, got], true)
			done(score)
	var hurt := t < stunned and t_ > 0
	step_ += absf(x - was) * 0.05
	man.position = Vector3(_x(x) + (sin(time * 70) * 0.05 if hurt else 0.0), 0, FRONT)
	man.rotation.z = sin(time * 45) * 0.12 if hurt else lerpf(man.rotation.z, clampf((was - x) * 0.03, -0.25, 0.25), minf(1, dt * 14))
	var f: Node3D = figs[who]
	f.position.y = breathe(f, dt) + absf(sin(step_)) * 0.12
	if hurt and randf() < dt * 8:
		puff(man.position + Vector3(0, 2.7, 0), ["ffe14d", "ffffff"], 1, 1.2, 2)
	for d: Dictionary in drops:
		var on: bool = not d.done and t >= d.at and t_ > 0
		d.node.visible = on
		if on:
			d.node.position = Vector3(_x(d.x), _y(d.y), FRONT - BACK)
			if not d.bad:
				d.node.rotation = Vector3(d.spin + d.y * 0.03, d.y * 0.02, d.spin)

func _step(dt: float) -> void:
	if last_t < stunned:
		# Gelähmt: Das Ziel bleibt, wo die Figur steht
		target = x
	else:
		x += (target - x) * minf(1, dt / 45)
	for i in drops.size():
		var d: Dictionary = drops[i]
		if last_t < d.at:
			break
		if d.done:
			continue
		d.y += d.v * dt / 1000
		if d.y > 535 and d.y < 575 and absf(d.x - x) < REACH:
			got.append(i)
			_caught(d)
			if d.bad:
				score = maxi(0, score - 1)
				stunned = last_t + STUN
				Sfx.play("bad")
				Sfx.buzz(80)
			else:
				score += 1
				Sfx.play("good")
		elif d.y > 640:
			d.done = true

func _caught(d: Dictionary) -> void:
	d.done = true
	var at := Vector3(_x(d.x), _y(d.y), FRONT - BACK)
	if d.bad:
		puff(at, ["6b7080", "ffe14d"], 14, 3, 6)
	else:
		puff(at, [COLORS[d.color], Color.WHITE], 8, 2.5, 6)

## Zuschauen: Zeit, Ort und Gefangenes kommen vom Spieler, die Teile fallen von allein
func _follow(dt: float, t: float) -> void:
	if not seen.has(who):
		return
	var s: Array = seen[who][1]
	last_t = clampf(t - 150, last_t, LONG)
	x = lerpf(x, s[1], minf(1, dt * 12))
	for i in drops.size():
		var d: Dictionary = drops[i]
		if d.done or last_t < d.at:
			continue
		d.y = -30 + d.v * (last_t - d.at) / 1000
		if s[3].has(i):
			if d.bad:
				stunned = t + STUN
			_caught(d)
		elif d.y > 640:
			d.done = true
