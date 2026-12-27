extends Duell
## Hütchenspieler: Einer vertauscht die Hüte, der andere verfolgt den Stern. Gerechnet wird in cups_sim.gd.

const SLOT := [-2.25, 0.0, 2.25]
const TABLE := 1.63
const Z := 1.35
var hats: Array = []
var prize: Node3D
var shine: Node3D
var hint: Node3D
var aim_: Node3D
var tags: Array = []
var phase := -1
var half := -1
var mixing := false
var finding := false
var sel := -1
var pair := -1
var req := 0
var choice := -1
var told := false
var known := -1
var count := 0
var since := 0.0

func sim_() -> Rt:
	return CupsSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.side(self, "zelt", {back = 3.5, tall = 13, front = 7})
	Bau.new().m(Bau.cyl(4.1, 4.1, 0.25, 48), "2f7d5b", 0, 1.5, 1.2, {sz = 0.92, lit = 0.18}).m(Bau.cyl(4.3, 4.3, 0.2, 48), "8a5a34", 0, 1.4, 1.2, {sz = 0.92}).m(Bau.cyl(0.5, 0.9, 1.4, 14), "8a5a34", 0, 0.7, 1.2).node(self)
	# Drei genau gleiche Hüte
	var hat := Bau.new().m(Bau.cyl(1.0, 1.0, 0.12, 32), Bau.VIOLET, 0, 0.06, 0, {lit = 0.15}).m(Bau.cyl(0.77, 0.65, 1.35, 32), Bau.VIOLET, 0, 0.75, 0, {lit = 0.15}).m(Bau.cyl(0.69, 0.67, 0.26, 32), Bau.SUN, 0, 0.27, 0, {lit = 0.2}).mesh()
	for i in 3:
		hats.append({g = Kit.add(self, hat, Bau.mat()), lift = 0.0, hot = 0.0})
	prize = Bau.one(Bau.star(0.52, 0.5, 0.16), "ffc928", {lit = 0.5}).node(self)
	shine = halo(Bau.SUN, 2.3, 0.55)
	# Kleiner Stern über dem Hut: den sieht nur, wer mischt
	hint = Bau.one(Bau.star(0.3, 0.5, 0.1), "ffc928", {lit = 0.6}).node(self)
	aim_ = Kit.ring(1.12, 0.16, Kit.glow(Color.WHITE))
	add_child(aim_)
	for i in 2:
		# Der andere steht gegenüber. Beim Zuschauen sieht man beide
		var f := fig(men[i], 1.7)
		f.position = Vector3(0.0 if mi >= 0 else 2.0 if i else -2.0, 0.55, -3)
		f.visible = i != mi
		var t := tag(men[i], 0.013)
		t.position = f.position + Vector3(0, 3.7, 0)
		t.visible = f.visible

func look(snap: bool) -> void:
	var wide: bool = not main.upright()
	main.aim(Vector3(0, 2.4, 0), 40 if not wide else 34, 0, [Vector3(-4.3, 1.5, 1.2), Vector3(4.3, 1.5, 1.2), Vector3(0, 1.2, 5.2), Vector3(0, 4.9, -3)], 0.16, 0.12 if not wide else 0.02, snap)

func reach() -> float:
	return 0.24
## Beim Mischen zählt schon das Auflegen, auch mit mehreren Fingern: Trommeln soll sich lohnen
func touch(i: int, at: Vector2, down: bool, t: float) -> void:
	if not mixing:
		super(i, at, down, t)
	elif down:
		var k := _near(at)
		if k >= 0:
			if k != sel:
				Sfx.play("tap", 0.6)
				Sfx.buzz(8)
			chosen(k)
	elif i == _finger:
		_finger = -1
		hover = -1
func may() -> bool:
	return mixing or (finding and choice < 0)
func targets() -> Array:
	return SLOT.map(func(x: float) -> Vector3: return Vector3(x, TABLE + 0.6, Z))
func chosen(i: int) -> void:
	if finding:
		choice = i
		steer((i + 1) / 10.0, (half % 50) / 100.0, false)
	elif sel < 0:
		sel = i
	elif sel != i:
		# Der Hut bleibt in der Hand: Jeder weitere Tipp ist gleich der nächste Tausch
		pair = CupsSim.PAIRS.find([mini(sel, i), maxi(sel, i)])
		req = (req + 1) % 50
		sel = i
		told = true
		steer((pair + 1) / 10.0, req / 100.0, true)

func draw(dt: float, t: float) -> void:
	var w: Array = raw.w
	var order: Array = w.slice(11, 14)
	var mix: int = w[2]
	if w[1] != half or w[0] != phase:
		_news(w, mix, t)
	mixing = mi >= 0 and mix == mi and phase == CupsSim.MIXES and t > 0
	finding = mi >= 0 and mix != mi and phase == CupsSim.PICKS
	if t > 0:
		since += dt
	if w[9] >= 0:
		known = order[w[9]]
	if w[8] != count:
		count = w[8]
		if count:
			Sfx.play("step")
	# Tausch: der eine vorn herum, der andere hinten herum
	var pos := SLOT.map(func(x: float) -> Vector2: return Vector2(x, Z))
	if w[4] >= 0:
		var a: int = w[4]
		var b: int = w[5]
		var e := smoothstep(0, 1, clampf((now * 1000 - w[6]) / maxf(1, w[7]), 0, 1))
		var r := absf(SLOT[b] - SLOT[a]) * 0.36
		pos[a] = Vector2(lerpf(SLOT[a], SLOT[b], e), Z + sin(e * PI) * r)
		pos[b] = Vector2(lerpf(SLOT[b], SLOT[a], e), Z - sin(e * PI) * r)
	var open: bool = phase == CupsSim.SHOWS and since < CupsSim.SHOW - 0.45
	for q in 3:
		var h: Dictionary = hats[order[q]]
		var up: bool = open and order[q] == known
		if phase >= CupsSim.REVEALS:
			up = q == w[10] or q == w[9]
		h.lift = lerpf(h.lift, 1.0 if up else 0.0, minf(1, dt * 11))
		var hot: bool = (mixing and (sel == q or hover == q)) or (finding and (hover == q or choice == q))
		h.hot = lerpf(h.hot, 1.0 if hot else 0.0, minf(1, dt * 16))
		h.g.position = Vector3(pos[q].x, TABLE + h.lift * 1.55 + h.hot * 0.22, pos[q].y - h.lift * 0.35)
		h.g.rotation.z = -h.lift * 0.35 + (sin(time * 16) * 0.05 if sel == q and mixing else 0.0)
	var at := order.find(known)
	prize.visible = w[9] >= 0 and at >= 0
	shine.visible = prize.visible
	if prize.visible:
		var k := minf(1, hats[known].lift * 1.4)
		prize.position = Vector3(SLOT[at], TABLE + 0.45, Z)
		prize.rotation = Vector3(-0.4, sin(time * 2) * 0.4, 0)
		prize.scale = Vector3.ONE * maxf(0.01, k)
		shine.position = Vector3(SLOT[at], TABLE + 0.5, Z + 0.4)
		shine.material_override.albedo_color.a = 0.45 * k
	hint.visible = mi >= 0 and mix == mi and phase in [CupsSim.MIXES, CupsSim.PICKS] and at >= 0
	if hint.visible:
		hint.position = Vector3(pos[at].x, TABLE + 1.95 + sin(time * 4) * 0.06, pos[at].y)
		hint.rotation = Vector3(-0.5, 0, sin(time * 3) * 0.15)
	var m := (choice if choice >= 0 else hover) if finding else (sel if sel >= 0 else hover) if mixing else -1
	aim_.visible = m >= 0
	if m >= 0:
		aim_.position = Vector3(pos[m].x, TABLE + 0.03, pos[m].y)
	var hit: bool = w[9] >= 0 and w[10] == w[9]
	for i in 2:
		var f: Node3D = figs[men[i]]
		var happy: bool = phase == CupsSim.REVEALS and (hit != (i == mix))
		if happy:
			cheer(f)
		f.position.y = 0.55 + breathe(f, dt)
		# Wer sucht, folgt den Hüten mit dem Blick
		f.rotation = Vector3(0.12 + sin(time * 7) * 0.05 if phase == CupsSim.MIXES and i == mix else 0.0, sin(time * 5) * 0.25 if phase == CupsSim.MIXES and i != mix else 0.0, sin(time * 6) * 0.08 if phase == CupsSim.REVEALS and not happy else 0.0)
	if mixing and not told and w[3] < CupsSim.MIX - 2.2:
		told = true
		main.say("Tipp einen Hut an, dann den nächsten …", 2.2)
	var r_ := half / 2 + 1
	main.info("Stechen" if r_ > CupsSim.ROUNDS else "Runde %d/%d" % [r_, CupsSim.ROUNDS])

func _news(w: Array, mix: int, t: float) -> void:
	half = w[1]
	phase = w[0]
	sel = -1
	pair = -1
	if phase != CupsSim.REVEALS:
		choice = -1
	var mine := mi == mix
	var other := nam(1 - mi) if mi >= 0 else ""
	match phase:
		CupsSim.SHOWS:
			since = 0.0
			count = 0
			told = false
			if t > 0:
				Sfx.play("turn")
			main.say("%s mischt" % nam(mix) if mi < 0 else "Du mischst gleich!" if mine else "%s mischt. Merk dir den Stern!" % other, 2.3)
		CupsSim.MIXES:
			if mi >= 0:
				main.say("Trommel auf die Hüte, so schnell du kannst!" if mine else "Nicht aus den Augen lassen …", 2.4)
		CupsSim.PICKS:
			Sfx.play("good")
			main.say("Wo ist der Stern, %s?" % nam(1 - mix) if mi < 0 else "Mal sehen, wohin %s zeigt …" % other if mine else "Wo ist der Stern?", 5.0)
		CupsSim.REVEALS:
			var hit: bool = w[10] >= 0 and w[10] == w[9]
			var good := mi < 0 or hit != mine
			puff(Vector3(SLOT[w[9]], TABLE + 0.9, Z), Bau.CONF if hit else ["ffd166", "ffffff"], 30 if hit else 10, 4.5, 8)
			Sfx.play("item" if good else "minus")
			Sfx.buzz(60 if good else 50)
			main.say(("%s hat ihn gefunden" % other if hit else "Reingelegt!") if mine else "Gefunden!" if hit else "Zu langsam!" if w[10] < 0 and mi >= 0 else "Daneben!", 1.9)

func seconds_left(_t: float) -> float:
	return raw.w[3] if raw.w[0] in [CupsSim.MIXES, CupsSim.PICKS] else -1.0
