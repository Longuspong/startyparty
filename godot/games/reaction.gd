extends SoloGame
## Blitzklatscher: Der Kristall wird für alle zur selben Zeit grün. Wer schneller klatscht, liegt vorn.

const ROUNDS := 3
const MISS := 1500
const EARLY := 1000
## So merkt sich das Spiel „zu früh getippt“
const TOO_EARLY := -1
const COL := {idle = Color("9aa0b5"), wait = Color("ef476f"), go = Color("2bd46f")}
var sched: Array = []
## Spieler -> Ergebnis je Durchgang (ms)
var res := {}
var gem: MeshInstance3D
var glow_: MeshInstance3D
var gem_mat: ShaderMaterial
var men := {}
var round_ := -1
var go := false

## Fester Ablauf für alle: wann es rot wird, wann grün, wann der Durchgang endet (ms)
static func plan(sd: int) -> Array:
	var rng := Rng.new(sd)
	var wait := []
	for i in ROUNDS:
		wait.append(1500 + rng.next() * 2600)
	var out := []
	var at := 700.0
	for d: float in wait:
		out.append({w = at, g = at + d, end = at + d + MISS})
		at += d + MISS + 1400
	return out

static func cost(v: int) -> int:
	return EARLY if v == TOO_EARLY else v

static func trace(d: String, sd: int, id: String) -> Dictionary:
	var rng := sim_rng(sd, "react:" + id)
	var mu: float = skill(d, 560, 460, 370)
	var sg: float = skill(d, 110, 75, 50)
	var jumpy: float = skill(d, 0.16, 0.09, 0.04)
	var rs := []
	var es := []
	var steps := []
	var sum := 0
	var fin := 0.0
	for x: Dictionary in plan(sd):
		var wait: float = x.g - x.w
		# Nervosität: Je länger es dauert, desto eher zuckt er zu früh
		if rng.next() < jumpy * (wait / 2800):
			var at := 400 + rng.next() * (wait - 450)
			rs.append(TOO_EARLY)
			es.append(r(at))
			sum += EARLY
			fin = x.w + at
		else:
			var ms := int(r(clampf(mu + rng.gauss(0, sg), 170, MISS)))
			rs.append(ms)
			es.append(0)
			sum += ms
			fin = x.end if ms >= MISS else x.g + ms
		steps.append([r(fin), sum])
	return {score = float(sum), fin = r(fin), steps = steps, extra = {r = rs, e = es}}

func scene() -> void:
	sched = plan(Net.game_seed)
	Kulisse.side(self, "wiese", {back = 1})
	Bau.new().m(Bau.cyl(3.4, 3.6, 0.16, 32), "e9c58c", 0, -0.05).m(Bau.cyl(3.2, 3.25, 0.04, 32), "fff3dc", 0, 0.02).m(Bau.cyl(0.72, 0.9, 0.7, 12), "d8d2c4", 0, 0.35).m(Bau.cyl(0.81, 0.72, 0.12, 12), "f3eee2", 0, 0.76).node(self)
	gem_mat = Bau.own(COL.idle)
	gem = Bau.one(Bau.gem(0.85), Color.WHITE, {sy = 1.45}).node(self, 0, 2.2, 0, true, gem_mat)
	glow_ = halo(COL.go, 4.6, 0.0)
	glow_.position = Vector3(0, 2.2, -0.2)
	# Figuren im Bogen um den Kristall, die eigene vorn in der Mitte
	var order := ids.duplicate()
	order.sort_custom(func(a: int, b: int) -> bool: return a == me and b != me)
	var n := order.size()
	var slots := range(n).map(func(i: int) -> float: return 0.0 if n == 1 else -1.9 + 3.8 * i / (n - 1))
	slots.sort_custom(func(a: float, b: float) -> bool: return absf(a) < absf(b) - 0.001)
	for k in n:
		var id: int = order[k]
		var f := fig(id, 0.95 if id == me else 0.85)
		var home := Vector3(sin(slots[k]) * 2.3, 0, cos(slots[k]) * 2.3)
		f.rotation.y = atan2(-home.x, -home.z)
		var t := tag(id, 0.0085)
		t.position = home + Vector3(0, 0.05, 0.75)
		var word := name_tag("", 0.0095)
		word.position = home + Vector3(0, 2.15, 0)
		men[id] = {f = f, home = home, word = word, slap = -1.0, shake = 0.0, shown = {}}
		res[id] = []
		res[id].resize(ROUNDS)

func look(snap: bool) -> void:
	main.aim(Vector3(0, 1.4, 0), 17, 0, [Vector3(-3.5, 0, 0), Vector3(3.5, 0, 0), Vector3(0, 3.6, 0), Vector3(0, -0.2, 3.4)], 0.13, 0.08, snap)

func total() -> int:
	return res[me].reduce(func(a: int, v: Variant) -> int: return a + (0 if v == null else cost(v)), 0) if plays else 0
func my_score() -> float:
	return total() + res[me].count(null) * MISS
func fmt(v: float) -> String:
	return ("%d ms" if ids.size() < 3 else "%d") % roundi(v)

func touch(_i: int, _at: Vector2, down: bool, _t: float) -> void:
	if not down or not plays or over.has(me):
		return
	var t := clock() * 1000
	for k in ROUNDS:
		var x: Dictionary = sched[k]
		if t < x.w or t >= x.end or res[me][k] != null:
			continue
		if t < x.g:
			res[me][k] = TOO_EARLY
			Sfx.play("bad")
			Sfx.buzz(120)
			main.say("Zu früh! +1000 ms", 1.4)
		else:
			res[me][k] = int(r(t - x.g))
			Sfx.play("good")
			Sfx.buzz(20)
			main.say("%d ms" % res[me][k], 1.4)
		_told(k)

func _told(k: int) -> void:
	_show(me, k)
	tally(total())
	mirror(res[me], true)

## Eine Figur haut auf den Kristall (oder zuckt zu früh)
func _show(id: int, k: int) -> void:
	var f: Dictionary = men[id]
	var v: int = res[id][k]
	f.shown[k] = true
	f.word.visible = true
	f.word.modulate = Color.WHITE
	if v == TOO_EARLY:
		f.shake = 0.5
		f.word.text = "Zu früh!"
		f.word.modulate = Color("ff8fab")
	elif v >= MISS:
		f.word.text = "Zu langsam"
	else:
		f.slap = 0.0
		puff(gem.position, ["2bd46f", "ffd166", "ffffff"], 26 if id == me else 10, 3.5, 5)
		f.word.text = "%d ms" % v
		# Wer in diesem Durchgang bisher am schnellsten war, steht golden da
		var best := ids.map(func(o: int) -> int: return res[o][k] if res[o][k] != null and res[o][k] >= 0 else 9999)
		if v <= best.min():
			for o: int in men:
				if men[o].word.modulate == Kit.SUN:
					men[o].word.modulate = Color.WHITE
			f.word.modulate = Kit.SUN
		if id != me:
			Sfx.play("tap")

func draw(dt: float, t_: float) -> void:
	var t := t_ * 1000
	var at := -1
	for k in ROUNDS:
		if t >= sched[k].w:
			at = k
	if at != round_:
		round_ = at
		for id: int in men:
			men[id].word.visible = false
	var mood := "idle"
	if at >= 0 and t < sched[at].end:
		mood = "go" if t >= sched[at].g else "wait"
	if (mood == "go") != go:
		go = mood == "go"
		if go:
			Sfx.play("go")
	if plays:
		for k in ROUNDS:
			if t >= sched[k].end and res[me][k] == null:
				res[me][k] = MISS
				main.say("Zu langsam!", 1.4)
				_told(k)
	# Die anderen: Bots nach Plan, Menschen, sobald ihr Ergebnis da ist
	for id: int in men:
		if id == me and plays:
			continue
		var known: Array = traces[id].extra.r if traces.has(id) else seen[id][1] if seen.has(id) else []
		for k in known.size():
			if known[k] == null or men[id].shown.has(k):
				continue
			var v: int = known[k]
			var x: Dictionary = sched[k]
			var early: float = traces[id].extra.e[k] if traces.has(id) else 300.0
			if t >= (x.w + early if v == TOO_EARLY else x.end if v >= MISS else x.g + v):
				res[id][k] = v
				_show(id, k)
	if plays and not over.has(me) and t >= sched[-1].end + 300:
		main.say("Zusammen %d ms" % total(), 2.5)
		done(total())
	main.info("" if at < 0 else "Durchgang %d/%d" % [at + 1, ROUNDS])
	gem_mat.set_shader_parameter("faerben", COL[mood])
	gem_mat.set_shader_parameter("glimmen", 0.6 if mood == "go" else 0.18 if mood == "wait" else 0.0)
	glow_.material_override.albedo_color.a = lerpf(glow_.material_override.albedo_color.a, 0.7 if mood == "go" else 0.0, minf(1, dt * 12))
	gem.rotation.y += dt * (4 if mood == "go" else 0.8)
	gem.position.y = 2.2 + sin(time * 2) * 0.08
	gem.scale = gem.scale.lerp(Vector3.ONE * (1.14 if mood == "go" else 1.0), minf(1, dt * 10))
	for id: int in men:
		var f: Dictionary = men[id]
		var y := breathe(f.f, dt)
		var p: Vector3 = f.home + Vector3(0, y, 0)
		f.word.position.y = 2.15 + y
		var tilt := 0.0
		if f.slap >= 0:
			# Klatschen = kurz zum Kristall springen
			f.slap += dt / 0.45
			var k := sin(minf(1, f.slap) * PI)
			p = f.home * (1 - 0.45 * k) + Vector3(0, k * 0.7, 0)
			tilt = k * 0.6
			if f.slap >= 1:
				f.slap = -1.0
		f.shake = maxf(0, f.shake - dt)
		f.f.position = p + Vector3(sin(time * 66) * f.shake * 0.25, 0, 0)
		f.f.rotation.x = 0.0
		f.f.get_node("idle").rotation.x = tilt
