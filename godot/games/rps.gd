extends SoloGame
## Schnick-Schnack: Schere, Stein, Papier, eins gegen eins. Wer zuerst zwei Runden gewinnt, hat das Duell gewonnen.
## Zeichen: 0 = Stein, 1 = Schere, 2 = Papier, -1 = nichts gewählt (verliert die Runde)

const ROUNDS := 6
const NEED := 2
const LEAD := 0.9
const CHOOSE := 8.0
const CHANT := 1.5
const SHOW := 2.0
const NAMES := ["Stein", "Schere", "Papier"]
var men: Array = []
## Spieler -> seine Zeichen, soweit bekannt
var picks := {}
var mine := -1
var cur := -1
var locked := -1
var shown := -1
var ready_ := false
var word := ""

## Wann Runde k beginnt, das Zeichen feststeht, beide zeigen und wann sie vorbei ist
static func times(k: int) -> Array:
	var open := LEAD + k * (CHOOSE + CHANT + SHOW)
	return [open, open + CHOOSE, open + CHOOSE + CHANT, open + CHOOSE + CHANT + SHOW]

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
	return {score = 0.0, fin = INF, steps = []}

## Low-Poly-Hand von vorn: Finger nach oben. sign -1 = Faust
static func hand(sign_: int, c: Color) -> Mesh:
	var dark := c.darkened(0.25)
	var b := Bau.new().m(Bau.rbox(0.5, 0.5, 0.22, 0.07), c, 0, 0, 0, {lit = 0.1}).m(Bau.rbox(0.42, 0.2, 0.24, 0.05), dark, 0, -0.36)
	var up := func(x: float, rz: float, l: float) -> void:
		b.m(Bau.rbox(0.115, l, 0.17, 0.05), c, x - sin(rz) * l * 0.5, 0.22 + cos(rz) * l * 0.5, 0, {rz = rz, lit = 0.1})
	var curl := func(x: float) -> void:
		b.m(Bau.rbox(0.115, 0.17, 0.2, 0.05), dark, x, 0.24, 0.07)
	var thumb := func() -> void:
		b.m(Bau.rbox(0.36, 0.12, 0.12, 0.05), c, -0.02, 0.04, 0.15, {lit = 0.1})
	match sign_:
		1:
			up.call(-0.13, 0.22, 0.48)
			up.call(0.01, -0.16, 0.48)
			curl.call(0.12)
			curl.call(0.21)
			thumb.call()
		2:
			for i in 4:
				up.call(-0.18 + i * 0.12, (i - 1.5) * -0.06, 0.38 if i in [0, 3] else 0.46)
			b.m(Bau.rbox(0.115, 0.32, 0.15, 0.05), c, -0.32, 0.02, 0, {rz = 0.55, lit = 0.1})
		_:
			for i in 4:
				curl.call(-0.18 + i * 0.12)
			thumb.call()
	return b.mesh()

func scene() -> void:
	Kulisse.side(self, "zelt", {back = 0.5, tall = 11, front = 2.6})
	Bau.one(Bau.cyl(0.32, 0.38, 0.5, 14), "a8743f").node(self, 0, 0.25)
	# Die eigene Figur steht links
	var order := ids.duplicate()
	if plays and order[0] != me:
		order.reverse()
	for k in 2:
		var id: int = order[k]
		var side := -1 if k == 0 else 1
		var f := fig(id, 0.95)
		f.position = Vector3(side * 1.05, 0, 0)
		f.rotation.y = -side * (PI / 2 - 0.45)
		tag(id, 0.0075).position = Vector3(side * 1.05, 0.05, 0.75)
		var hands := range(-1, 3).map(func(s: int) -> Mesh: return hand(s, tint(id)))
		var h := Kit.add(self, hands[0], Bau.mat(), Vector3(side * 0.85, 2.3, 0.3), Vector3(0, 0, -side * 0.25))
		var l := name_tag("", 0.0085)
		l.position = Vector3(side * 0.85, 3.45, 0.3)
		men.append({id = id, f = f, hand = h, hands = hands, word = l})
		if not picks.has(id):
			picks[id] = []
	if plays:
		main.tasten.setup([{label = "Stein", icon = "b_stein.svg", look = "white"}, {label = "Schere", icon = "b_schere.svg", look = "white"}, {label = "Papier", icon = "b_papier.svg", look = "white"}])
		main.tasten.pressed.connect(choose)

func look(snap: bool) -> void:
	main.aim(Vector3(0, 1.6, 0), 9, 0, [Vector3(-2.2, 0, 0), Vector3(2.2, 0, 0), Vector3(0, 3.8, 0), Vector3(0, -0.2, 0.8)], 0.16, main.foot() if main.upright() else 0.05, snap)

func choose(s: int) -> void:
	# Die Tasten gehen kurz vor dem Rundenstart an. Bis der Balken leer ist, darf man wechseln
	if cur < 0 or locked >= cur or ready_ or clock() >= times(cur)[1]:
		return
	mine = s
	Sfx.play("tap")
	_buttons()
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
		while picks[id].size() < d[0]:
			picks[id].append(-1)
		if picks[id].size() == d[0]:
			picks[id].append(d[1])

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
	return clampf(times(cur)[1] - t, 0, CHOOSE) if cur >= 0 and not ready_ and t < times(cur)[1] else -1.0

func draw(dt: float, t: float) -> void:
	var w := _tally()
	if not ready_ and w[2] < 0:
		for i in ROUNDS:
			if i > cur and t >= times(i)[0] - 0.4:
				cur = i
				mine = -1
				_buttons()
				for m: Dictionary in men:
					m.hand.mesh = m.hands[0]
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
		main.info(word, clampf((times(cur)[1] - t) / CHOOSE, 0, 1) if cur >= 0 and not ready_ and t < times(cur)[1] else -1.0)
	var pump := 0.0
	if cur >= 0 and t >= times(cur)[1] and t < times(cur)[2]:
		pump = absf(sin((times(cur)[2] - t) / (CHANT / 3) * PI)) * 0.3
	for m: Dictionary in men:
		var hop := breathe(m.f, dt)
		m.f.position.y = hop
		m.hand.position.y = 2.3 + pump + hop
		m.word.position.y = 3.45 + hop

func _round(t: float) -> void:
	var q := times(cur)
	if t < q[1]:
		word = "Runde %d  ·  Wähle dein Zeichen!" % (cur + 1) if plays else "Runde %d" % (cur + 1)
	elif t < q[2]:
		var k := int((t - q[1]) / (CHANT / 3))
		word = ["Schnick …", "Schnack …", "Schnuck!"][clampi(k, 0, 2)]
		if turned_(k):
			Sfx.play("count")
	if plays and locked < cur and t >= q[1]:
		# Zeichen steht fest, jetzt erst erfahren es die anderen
		locked = cur
		picks[me].append(mine)
		Net.tell("pick", [cur, mine])
		_buttons()
	if t < q[2]:
		return
	var a: Variant = _pick(men[0].id, cur)
	var b: Variant = _pick(men[1].id, cur)
	for m: Array in [[men[0], a], [men[1], b]]:
		m[0].hand.mesh = m[0].hands[0 if m[1] == null else m[1] + 1]
		m[0].hand.visible = m[1] != -1
		if m[1] == null:
			m[0].word.text = "…"
	if a == null or b == null or shown >= cur:
		return
	shown = cur
	var v := versus(a, b)
	for k in 2:
		var won := v == (1 if k == 0 else -1)
		var s: int = [a, b][k]
		men[k].word.text = "Sieg!" if won else "gleich" if v == 0 else "nichts" if s < 0 else ""
		men[k].word.modulate = Color("8fe388") if won else Color.WHITE
		if won:
			men[k].f.set_meta("joy", 1.4)
			puff(men[k].hand.position, ["ffd166", "ffffff", "2bd46f"], 16, 2.5, 5)
	Sfx.play("plus" if v == 0 else "good" if v > 0 or not plays else "bad")
	word = "Gleiches Zeichen, gleich nochmal" if v == 0 else "%s schlägt %s" % [NAMES[a if v > 0 else b], NAMES[b if v > 0 else a]] if a >= 0 and b >= 0 else "Nichts gewählt!"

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
