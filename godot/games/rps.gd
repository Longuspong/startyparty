extends SoloGame
## Schnick-Schnack: Schere, Stein, Papier, eins gegen eins. Wer zuerst zwei Runden gewinnt, hat das Duell gewonnen.
## Zeichen: 0 = Stein, 1 = Schere, 2 = Papier, -1 = nichts gewählt (verliert die Runde)

const ROUNDS := 6
const NEED := 2
const LEAD := 0.9
const CHOOSE := 8.0
const CHANT := 1.5
const SHOW := 2.0
## Haben beide gewählt, geht es so viel später los
const WAIT := 0.35
const NAMES := ["Stein", "Schere", "Papier"]
var men: Array = []
## Spieler -> seine Zeichen, soweit bekannt
var picks := {}
## Spieler -> wann er in jeder Runde gewählt hat
var when := {}
## Bots: wie lange sie in jeder Runde überlegen
var think := {}
var mine := -1
var cur := -1
var locked := -1
var shown := -1
var told := -1
var _at := 0.0
var ready_ := false
var word := ""

## Wann Runde k beginnt, das Zeichen feststeht, beide zeigen und wann sie vorbei ist.
## Fest steht es, sobald beide gewählt haben, spätestens nach CHOOSE Sekunden
func times(k: int) -> Array:
	var open := LEAD
	for i in k:
		open = _lock(i, open) + CHANT + SHOW
	var shut := _lock(k, open)
	return [open, shut, shut + CHANT, shut + CHANT + SHOW, open + CHOOSE]

func _lock(k: int, open: float) -> float:
	var last := open - WAIT
	for id: int in when:
		if when[id].size() <= k:
			return open + CHOOSE
		last = maxf(last, when[id][k])
	return minf(open + CHOOSE, last + WAIT)

static func beats(a: int, b: int) -> bool:
	return a >= 0 and b >= 0 and (b - a + 3) % 3 == 1
## Aus Sicht von a: 1 gewonnen, 0 gleich, -1 verloren
static func versus(a: int, b: int) -> int:
	if a < 0 or b < 0:
		return 0 if a == b else -1 if a < 0 else 1
	return 1 if beats(a, b) else -1 if beats(b, a) else 0

## Zeichen eines Bots, auf allen Geräten gleich. Er wiederholt sich selten
static func plan(sd: int, id: String) -> Array:
	var rng := old_rng(sd, id)
	var out := []
	for k in ROUNDS:
		var s := rng.whole(0, 2)
		if k > 0 and s == out[k - 1] and rng.chance(0.5):
			s = (s + rng.whole(1, 2)) % 3
		out.append(s)
	return out

static func trace(_d: String, sd: int, id: String) -> Dictionary:
	return {score = 0.0, fin = 0.0, steps = range(ROUNDS).map(func(k: int) -> Array: return [k, plan(sd, id)[k]])}
func bot(id: int) -> Dictionary:
	picks[id] = plan(Net.game_seed, str(id))
	# So lange überlegt er in jeder Runde
	var rng := sim_rng(Net.game_seed, "wann%d" % id)
	when[id] = []
	think[id] = range(ROUNDS).map(func(_k: int) -> float: return 0.8 + rng.next() * 1.8)
	return {score = 0.0, fin = INF, steps = []}

## Was ein Spieler über dem Kopf hat: erst eine Kiste, in der noch alles stecken kann, dann Stein, Schere oder Papier
class Ding extends Node3D:
	var kiste: Node3D
	var stein: Node3D
	## Zwei Hälften, damit die Schere schnappen und das Papier zerschnitten werden kann
	var schere: Array[Node3D] = []
	var papier: Array[Node3D] = []
	var paket: Node3D
	var sign_ := -2

	func _init(c: Color) -> void:
		var b := Bau.new().m(Bau.rbox(0.86, 0.72, 0.86, 0.08), c, 0, 0, 0, {lit = 0.1}).m(Bau.rbox(0.96, 0.2, 0.96, 0.06), c.lightened(0.18), 0, 0.4, 0, {lit = 0.1})
		b.m(Bau.box(0.2, 0.94, 0.98), Bau.SUN, 0, 0.04, 0, {lit = 0.15})
		for k: float in [-1, 1]:
			b.m(Bau.torus(0.13, 0.045, 7, 14), Bau.SUN, k * 0.14, 0.62, 0, {rz = k * 0.5, sx = 1.25, lit = 0.15})
		kiste = b.node(self)
		b = Bau.new().m(Bau.ico(0.52, 0), "a9aec1", 0, 0, 0, {sx = 1.08, sy = 0.9, ry = 0.4, rz = 0.3}).m(Bau.ico(0.42, 0), "9aa0b4", 0.14, -0.1, 0.06, {rx = 0.6, ry = 1.1})
		b.m(Bau.ico(0.22, 0), "c3c7d6", -0.26, 0.2, 0.2, {rz = 0.8})
		stein = b.node(self)
		for k: float in [-1, 1]:
			# Gedreht wird um die Schraube, das ist hier der Nullpunkt
			var h := Node3D.new()
			add_child(h)
			b = Bau.new().m(Bau.shape([[-0.09, -0.1], [0.1, -0.1], [0.1, 0.34], [0.02, 0.86], [-0.05, 0.86], [-0.09, 0.4]], 0.06), "e3e7f2", 0, 0, k * 0.035 - 0.03, {sx = k, lit = 0.12})
			b.m(Bau.rbox(0.13, 0.32, 0.08, 0.03), c, k * -0.08, -0.2, k * 0.035, {rz = k * -0.35})
			b.m(Bau.torus(0.17, 0.055, 8, 20), c, k * -0.2, -0.48, k * 0.035, {sy = 1.2, lit = 0.1})
			b.m(Bau.cyl(0.06, 0.06, 0.2, 12), "6d6880", 0, 0, 0, {rx = PI / 2})
			b.node(h)
			schere.append(h)
		for k in 2:
			# Oben und unten, die Schnittkante liegt auf dem Nullpunkt
			var h := Node3D.new()
			add_child(h)
			var y := 0.29 if k == 0 else -0.29
			b = Bau.new().m(Bau.box(0.86, 0.58, 0.035), "ffffff", 0, y, 0, {lit = 0.2})
			for i in 3:
				b.m(Bau.box(0.6 if i < 2 or k == 0 else 0.36, 0.045, 0.05), "7fb2ff", 0.0 if i < 2 or k == 0 else -0.12, y + (1 - i) * 0.17, 0, {lit = 0.15})
			b.m(Bau.box(0.86, 0.06, 0.04), c, 0, 0.55 if k == 0 else -0.55, 0, {lit = 0.1})
			b.node(h)
			papier.append(h)
		b = Bau.new().m(Bau.ico(0.62, 1), "ffffff", 0, 0, 0, {lit = 0.2}).m(Bau.torus(0.6, 0.05, 7, 26), c, 0, 0, 0, {lit = 0.1}).m(Bau.torus(0.6, 0.05, 7, 26), c, 0, 0, 0, {ry = PI / 2, lit = 0.1})
		for k: float in [-1, 1]:
			b.m(Bau.torus(0.15, 0.05, 7, 14), c, k * 0.17, 0.7, 0, {rz = k * 0.5, sx = 1.25, lit = 0.1})
		paket = b.node(self)
		show_(-2)

	## -2 = Kiste, -1 = nichts, sonst das Zeichen. Alles wieder heil und an seinem Platz
	func show_(s: int) -> void:
		sign_ = s
		rotation = Vector3.ZERO
		scale = Vector3.ONE
		visible = true
		paket.visible = false
		kiste.visible = s == -2
		stein.visible = s == 0
		for k in 2:
			for q: Node3D in [schere[k], papier[k]]:
				q.transform = Transform3D.IDENTITY
			schere[k].visible = s == 1
			papier[k].visible = s == 2
		snap(0.32)

	## Wie weit die Schere offen ist
	func snap(a: float) -> void:
		schere[0].rotation.z = a
		schere[1].rotation.z = -a

## So groß schweben Stein, Schere und Papier
const BIG := 1.2
const HOME := Vector3(1.2, 2.45, 0.3)
const MEET := Vector3(0, 2.4, 0.7)
var score_: Array[Label3D] = []

func scene() -> void:
	Kulisse.side(self, "zelt", {back = 0.5, tall = 11, front = 2.6})
	# Die eigene Figur steht links
	var order := ids.duplicate()
	if plays and order[0] != me:
		order.reverse()
	# Der Spielstand hängt groß über der Bühne: jeder auf seiner Seite, mit Kopf
	var b := Bau.new().m(Bau.rbox(3.5, 1.02, 0.16, 0.08), "3b2a63", 0, 0, 0, {lit = 0.2}).m(Bau.rbox(3.7, 1.22, 0.1, 0.05), Bau.SUN, 0, 0, -0.08, {lit = 0.3})
	for x: float in [-1.4, 1.4]:
		b.m(Bau.cyl(0.03, 0.03, 9, 6), Bau.SUN, x, 5, -0.1)
	var board := b.node(self, 0, 4.75, -1.0)
	hang(board, name_tag(":", 0.013), Vector3(0, 0.04, 0.2))
	for k in 2:
		var id: int = order[k]
		var side := -1 if k == 0 else 1
		var n := name_tag("0", 0.0135)
		n.modulate = Kit.SUN if id == me else Color.WHITE
		hang(board, n, Vector3(side * 0.5, 0, 0.2))
		score_.append(n)
		var face := Sprite3D.new()
		face.texture = load("res://art/bild/head_%s.webp" % Net.animal(id)[0])
		face.pixel_size = 0.92 / face.texture.get_height()
		face.position = Vector3(side * 1.22, 0, 0.12)
		board.add_child(face)
		var f := fig(id, 0.95)
		f.position = Vector3(side * 1.25, 0, 0)
		f.rotation.y = -side * (PI / 2 - 0.45)
		tag(id, 0.0075).position = Vector3(side * 1.25, 0.05, 0.75)
		var d := Ding.new(tint(id))
		add_child(d)
		var l := name_tag("", 0.0075)
		l.position = Vector3(side * 1.3, 3.55, 0.3)
		men.append({id = id, f = f, side = side, ding = d, word = l})
		if not picks.has(id):
			picks[id] = []
		if not when.has(id):
			when[id] = []
	if plays:
		main.tasten.setup([{label = "Stein", icon = "b_stein.svg", look = "white"}, {label = "Schere", icon = "b_schere.svg", look = "white"}, {label = "Papier", icon = "b_papier.svg", look = "white"}])
		main.tasten.pressed.connect(choose)

func look(snap: bool) -> void:
	main.aim(Vector3(0, 2.3, 0), 9, 0, [Vector3(-2.2, 0, 0), Vector3(2.2, 0, 0), Vector3(0, 5.2, -1), Vector3(0, -0.2, 0.8)], 0.16 if main.upright() else 0.26, main.foot() if main.upright() else 0.05, snap)

func choose(s: int) -> void:
	# Die Tasten gehen kurz vor dem Rundenstart an. Wer tippt, hat gewählt
	if cur < 0 or locked >= cur or ready_ or clock() >= times(cur)[4]:
		return
	mine = s
	Sfx.play("tap")
	_give(clock())

## Mein Zeichen geht an alle. Zu sehen ist es erst, wenn beide zeigen
func _give(t: float) -> void:
	locked = cur
	_got(me, cur, mine, t)
	Net.tell("pick", [cur, mine, t])
	_buttons()

func _got(id: int, k: int, s: int, t: float) -> void:
	while picks[id].size() < k:
		picks[id].append(-1)
		when[id].append(INF)
	if picks[id].size() == k:
		picks[id].append(s)
		when[id].append(t)

func _unhandled_key_input(e: InputEvent) -> void:
	if e.pressed and e.physical_keycode in [KEY_1, KEY_2, KEY_3]:
		choose(e.physical_keycode - KEY_1)

func _buttons() -> void:
	if not plays or main.tasten.list.is_empty():
		return
	for i in 3:
		main.tasten.list[i].look = "sun" if i == mine else "white"
		main.tasten.off(i, ready_ or cur < 0 or (locked >= cur and i != mine))

func heard(id: int, what: String, d: Array) -> void:
	super(id, what, d)
	if what == "pick" and picks.has(id):
		_got(id, d[0], d[1], d[2])

## Zeichen in Runde k, oder null = (noch) unbekannt. Erst wenn beide zeigen, sonst verrät der Punktestand den Sieger
func _pick(id: int, k: int) -> Variant:
	var t := times(k)
	if now < t[2]:
		return null
	if k < picks[id].size():
		return picks[id][k]
	# Wer lange nichts geschickt hat, hat nichts gewählt
	return -1 if now > t[3] + 6 else null

## [Siege links, Siege rechts, Runde der Entscheidung (-1 = offen), Runden bekannt]
func _tally() -> Array:
	var w := [0, 0]
	for k in ROUNDS:
		var a: Variant = _pick(men[0].id, k)
		var b: Variant = _pick(men[1].id, k)
		if a == null or b == null:
			return [w[0], w[1], -1, k]
		var v := versus(a, b)
		if v:
			w[0 if v > 0 else 1] += 1
		if w.max() >= NEED:
			return [w[0], w[1], k, k + 1]
	return [w[0], w[1], -1, ROUNDS]

func value(id: int) -> float:
	return _tally()[0 if id == men[0].id else 1] if men.size() else 0.0
func finished(_id: int) -> bool:
	return ready_
func fmt(v: float) -> String:
	return str(roundi(v))
## 2 = Duell gewonnen, 1 = unentschieden, 0 = verloren
func settle(_sc: Dictionary) -> Dictionary:
	var w := _tally()
	return {men[0].id: 2 if w[0] > w[1] else 1 if w[0] == w[1] else 0, men[1].id: 2 if w[1] > w[0] else 1 if w[0] == w[1] else 0}
func seconds_left(t: float) -> float:
	return clampf(times(cur)[4] - t, 0, CHOOSE) if cur >= 0 and not ready_ and t < times(cur)[1] else -1.0

func draw(dt: float, t: float) -> void:
	var w := _tally()
	if not ready_ and w[2] < 0:
		for i in ROUNDS:
			if i > cur and t >= times(i)[0] - 0.4:
				cur = i
				mine = -1
				_buttons()
				for m: Dictionary in men:
					m.ding.show_(-2)
					m.word.text = ""
	if cur >= 0 and not ready_:
		_round(t)
	if t < 0:
		_buttons()
	if not ready_ and ((w[2] >= 0 and t >= times(w[2])[3]) or (w[3] >= ROUNDS and t >= times(ROUNDS - 1)[3])):
		ready_ = true
		word = "Duell vorbei!"
		_buttons()
		main.say("Unentschieden" if w[0] == w[1] else "Du gewinnst %d:%d" % [w[0], w[1]] if w[0] > w[1] and plays else "%s gewinnt %d:%d" % [Net.animal(men[0 if w[0] > w[1] else 1].id)[1], maxi(w[0], w[1]), mini(w[0], w[1])], 2.5)
	if t > 0:
		main.info(word, clampf((times(cur)[4] - t) / CHOOSE, 0, 1) if cur >= 0 and not ready_ and t < times(cur)[1] else -1.0)
	for m: Dictionary in men:
		m.f.position.y = breathe(m.f, dt)
	_stage_(t)
	var w2 := _board()
	for k in 2:
		score_[k].text = str(w2[k])

## Der Stand für alle Anzeigen. Er springt erst um, wenn man gesehen hat, wer gewinnt
func _board() -> Array:
	var w := _tally()
	if shown >= 0 and now < _at + CRASH + 0.5:
		var v := versus(_pick(men[0].id, shown), _pick(men[1].id, shown))
		if v:
			w[0 if v > 0 else 1] -= 1
	return w
func points() -> Dictionary:
	var w := _board() if men.size() else [0, 0]
	var out := {}
	for k in men.size():
		out[men[k].id] = str(w[k])
	return out

## Von beiden Seiten in die Mitte: So lange nach dem Aufdecken treffen sie sich
const CRASH := 0.75
var _hits := -1

## Kisten, Aufdecken und wer wen erwischt. Alles hängt nur an der Uhr
func _stage_(t: float) -> void:
	var open := shown >= cur and cur >= 0
	var u: float = t - _at if open else -1.0
	var pump := 0.0
	if cur >= 0 and t >= times(cur)[1] and t < times(cur)[2]:
		pump = absf(sin((times(cur)[2] - t) / (CHANT / 3) * PI))
	for m: Dictionary in men:
		var d: Ding = m.ding
		d.position = HOME * Vector3(m.side, 1, 1)
		if not open:
			d.position.y += pump * 0.35 + sin(t * 2.0 + m.side) * 0.05
			d.rotation = Vector3(0.12, -m.side * 0.35 + sin(t * 1.3) * 0.12, 0)
			var in_: float = clampf((t - times(cur)[0] + 0.4) / 0.25, 0.05, 1) if cur >= 0 else 1.0
			d.scale = Vector3(1 + pump * 0.06, 1 - pump * 0.08, 1 + pump * 0.06) * in_
	if not open:
		return
	var a: int = men[0].ding.sign_
	var b: int = men[1].ding.sign_
	var v := versus(a, b)
	var win: Dictionary = men[0 if v >= 0 else 1]
	var lose: Dictionary = men[1 if v >= 0 else 0]
	var pop := Tween.interpolate_value(0.2, 0.8, clampf(u, 0, 0.3), 0.3, Tween.TRANS_BACK, Tween.EASE_OUT) as float
	var go := ease(clampf((u - 0.45) / (CRASH - 0.45), 0, 1), 2.4)
	# Wie lange das Zusammentreffen schon her ist
	var e := maxf(0, u - CRASH)
	for m: Dictionary in men:
		m.ding.scale = Vector3.ONE * BIG * pop
	if v == 0:
		# Gleich: Sie stoßen zusammen und prallen zurück
		var back := ease(clampf(e / 0.35, 0, 1), 0.4)
		for m: Dictionary in men:
			m.ding.position = (HOME * Vector3(m.side, 1, 1)).lerp(MEET + Vector3(m.side * 0.55, 0, -0.2), go - back)
			m.ding.rotation.z = sin(e * 22) * 0.25 * exp(-e * 4)
		if a >= 0 and _once(e, 0):
			Sfx.play("bump")
			puff(MEET, ["ffffff", "ffd166"], 12, 2.5, 5)
		return
	var ws: float = win.side
	var W: Ding = win.ding
	var L: Ding = lose.ding
	W.position = (HOME * Vector3(ws, 1, 1)).lerp(MEET, go)
	L.position = (HOME * Vector3(-ws, 1, 1)).lerp(MEET, go)
	if L.sign_ < 0:
		# Nichts gewählt: Das andere hüpft allein
		W.position.y += absf(sin(e * 7)) * 0.35
		return
	match W.sign_:
		1:
			# Schere quer davor: dreimal schnapp, einmal durch, dann fällt das Papier auseinander
			var cut_ := clampf(e / 0.45, 0, 1)
			W.rotation.z = ws * PI / 2 * go
			W.position += Vector3(ws * (0.95 - 0.75 * cut_) * go, 0, 0.12)
			W.snap(0.32 if e <= 0 else 0.06 + 0.34 * absf(cos(cut_ * PI * 1.5)) if cut_ < 1 else 0.3)
			var off := maxf(0, e - 0.45)
			for k in 2:
				var up := 1 if k == 0 else -1
				L.papier[k].position = Vector3(-ws * off * 0.25, up * minf(off * 0.9, 0.16) - (off * off * 2.4 if k else off * off * 0.5), -0.1 - off * 0.2)
				L.papier[k].rotation.z = up * ws * minf(off * 1.1, 0.5)
			for k in 3:
				if _once(e, 0.15 * k, k):
					Sfx.play("tick")
			if _once(e, 0.45, 3):
				Sfx.play("whoosh")
				puff(MEET + Vector3(0, 0, 0.2), ["ffffff", "7fb2ff"], 16, 2.6, 6)
		2:
			# Papier dreht sich um den Stein und ist auf einmal ein Paket mit Schleife
			var roll := clampf(e / 0.5, 0, 1)
			W.rotation.y = roll * TAU * 1.5
			W.scale *= Vector3(1, 1 - roll * 0.35, 1)
			for q in W.papier:
				q.position.z = 0.62 * go * (1 - roll * 0.2)
				q.visible = roll < 1
			L.stein.visible = roll < 1
			W.paket.visible = roll >= 1
			if roll >= 1:
				var j := e - 0.5
				W.rotation.y = 0.5
				W.scale = Vector3(1 + sin(j * 24) * 0.16 * exp(-j * 6), 1 - sin(j * 24) * 0.16 * exp(-j * 6), 1) * BIG
			if _once(e, 0, 0):
				Sfx.play("whoosh")
			if _once(e, 0.5, 1):
				Sfx.play("item")
				puff(MEET + Vector3(0, 0, 0.3), ["ffffff", "ffd166"], 18, 2.6, 6)
		0:
			# Der Stein holt oben Schwung und landet auf der Schere, die in zwei Teile springt
			var down := clampf(e / 0.22, 0, 1)
			var high := 0.95 * go
			W.position.y += high * (1 - down * down) + (0.1 if e > 0.22 else 0.0)
			var j := maxf(0, e - 0.22)
			W.position.y -= minf(j * 3.0, 0.32)
			W.rotation.z = -ws * go * 0.6 * (1 - down) + sin(j * 18) * 0.12 * exp(-j * 5)
			L.position.y -= 0.25 * go
			for k in 2:
				var far := 1 if k == 0 else -1
				L.schere[k].position = Vector3(far * minf(j * 2.6, 1.05), j * 2.4 - j * j * 4.4, 0.15 * minf(1, j * 4))
				L.schere[k].rotation.z = far * (0.32 + minf(j * 5.0, 2.2))
			if _once(e, 0.22, 0):
				Sfx.play("thud")
				Sfx.buzz(45, 0.7)
				main.shake = maxf(main.shake, 0.35)
				puff(MEET + Vector3(0, -0.1, 0.3), ["ffffff", "ffd166", "c3c7d6"], 22, 3.4, 7)

## Wahr genau einmal je Runde, sobald e so weit ist. no zählt die Stellen der Reihe nach durch
func _once(e: float, from: float, no := 0) -> bool:
	var n := cur * 4 + no
	if e < from or (e <= 0 and from <= 0) or _hits >= n:
		return false
	_hits = n
	return true

func _round(t: float) -> void:
	for id: int in think:
		if when[id].size() == cur and t >= times(cur)[0] + think[id][cur]:
			when[id].append(times(cur)[0] + think[id][cur])
	var q := times(cur)
	if t < q[1]:
		word = "Runde %d" % (cur + 1) if not plays else "Runde %d  ·  %s" % [cur + 1, "Wähle dein Zeichen!" if locked < cur else "%s überlegt noch …" % Net.animal(men[1].id)[1]]
		for m: Dictionary in men:
			if when[m.id].size() > cur and m.word.text == "":
				m.word.text = "fertig!"
				m.word.modulate = Color.WHITE
				m.f.set_meta("joy", 0.5)
	elif t < q[2]:
		var k := int((t - q[1]) / (CHANT / 3))
		word = ["Schnick …", "Schnack …", "Schnuck!"][clampi(k, 0, 2)]
		if turned_(k):
			Sfx.play("count")
	if plays and locked < cur and t >= q[4]:
		mine = -1
		_give(q[4])
	if t < q[2]:
		return
	var a: Variant = _pick(men[0].id, cur)
	var b: Variant = _pick(men[1].id, cur)
	for m: Array in [[men[0], a], [men[1], b]]:
		if m[1] == null:
			m[0].word.text = "…"
		elif m[0].ding.sign_ == -2 and a != null and b != null:
			m[0].ding.show_(m[1])
			puff(m[0].ding.position, [tint(m[0].id), "ffd166"], 12, 2.4, 6)
	if a == null or b == null:
		return
	var v := versus(a, b)
	if shown < cur:
		shown = cur
		# Kam das Zeichen des anderen spät, beginnt auch die Vorführung erst jetzt
		_at = t if t > q[2] + 0.3 else q[2]
		for m in men:
			m.word.text = "" if m.ding.sign_ >= 0 else "nichts"
		word = "Aufgedeckt!"
		Sfx.play("item")
	if told >= cur or t < _at + CRASH + 0.5:
		return
	told = cur
	for k in 2:
		var won := v == (1 if k == 0 else -1)
		if won or v == 0:
			men[k].word.text = "Sieg!" if won else "gleich"
		men[k].word.modulate = Color("8fe388") if won else Color.WHITE
		if won:
			men[k].f.set_meta("joy", 1.4)
	Sfx.play("plus" if v == 0 else "good" if v > 0 or not plays else "bad")
	word = "Unentschieden, gleich nochmal" if v == 0 else "%s schlägt %s" % [NAMES[a if v > 0 else b], NAMES[b if v > 0 else a]] if a >= 0 and b >= 0 else "Nichts gewählt!"

var _beat := -1
func turned_(k: int) -> bool:
	var n := cur * 3 + k
	if n == _beat:
		return false
	_beat = n
	return true

func ending() -> void:
	super()
	var w := _tally()
	for k in 2:
		men[k].f.set_meta("joy", 9.0 if w[k] >= w[1 - k] else 0.0)
