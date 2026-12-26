class_name HockeySim
## Luft-Hockey ohne Bild. Alle Handys rechnen im selben Zeitraster: Fliegt der Puck frei, kommt überall dasselbe heraus.
## Wer den Puck trifft, rechnet den Treffer sofort selbst und sagt den anderen, was daraus wurde.
## Ein Tor erklärt nur, wer es kassiert: So sieht jeder seine Abwehr ohne Verzögerung.
## x quer (-W..W), y längs (-L..L). Team 0 verteidigt bei +L, Team 1 bei -L.

const W := 2.0
const L := 3.3
const PUCK := 0.2
const MALLET := 0.32
const GOAL := 1.8
## Schräge Ecken, 45 Grad: So lang sind die Seiten des Dreiecks, das fehlt
const CUT := 0.75
## So weit darf die Mitte des Pucks im Tor zur Seite
const MOUTH := GOAL / 2 - PUCK * 0.3
const STEP := 1.0 / 240.0
const FAST := 26.0
const PUCK_MAX := 11.5
const DRAG := 0.16
const WALL := 0.82
const HIT := 0.72
const WIN := 5
const TIME := 75.0
const PAUSE := 1.4

class Mallet:
	var id := 0
	var team := 0
	var zone := Vector2(0, 1)
	var p := Vector2.ZERO
	var v := Vector2.ZERO
	var to := Vector2.ZERO
	var mine := false
	var bot := false
	var touching := false
	# Bot
	var think := 0.0
	var plan := ""
	var wind := 0
	var aim := 0.0

var me := 0
var mallets: Array[Mallet] = []
var k := 0
var p := Vector2.ZERO
var v := Vector2.ZERO
## Wievielte Berührung, und von wem. Die höhere Zahl gilt
var n := 0
var owner := 0
var goals := [0, 0]
## Ab dieser Zeit rollt der Puck
var live := 0.0
var rng: Rng
## Was gerade passiert ist, fürs Bild: [was, Ort, Stärke]
var news: Array = []
## So weit lag die eigene Rechnung daneben, wird sanft ausgeblendet
var slip := Vector2.ZERO
## Bleibt der Puck so lange an einer Stelle, wirft der Gastgeber ihn neu ein
const IDLE := 5.0
var leads := false
var rest_p := Vector2.ZERO
var rest_t := 0.0
var throws := 0

func _init(ids: Array, me_: int, host: bool, sd: int) -> void:
	me = me_
	leads = host
	rng = Rng.new(sd)
	owner = ids[0]
	for i in ids.size():
		var m := Mallet.new()
		m.id = ids[i]
		m.team = i % 2
		var mates := ids.size() / 2 + (1 if ids.size() % 2 and m.team == 0 else 0)
		if mates > 1:
			m.zone = Vector2(0.42, 1) if i < 2 else Vector2(0, 0.6)
		m.p = Vector2(0, _side(m.team) * (MALLET + (m.zone.x + m.zone.y) * 0.62 * (L - 2 * MALLET)))
		m.to = m.p
		m.bot = m.id < 0
		m.mine = m.id == me or (m.bot and host)
		mallets.append(m)
	v = Vector2((rng.next() - 0.5) * 0.6, 0.7 if rng.chance(0.5) else -0.7)

static func _side(team: int) -> float:
	return 1.0 if team == 0 else -1.0

func time() -> float:
	return k * STEP

func mallet(id: int) -> Mallet:
	for m in mallets:
		if m.id == id:
			return m
	return null

func clampm(m: Mallet, q: Vector2) -> Vector2:
	var s := _side(m.team)
	var z := clampf(q.y * s, MALLET + m.zone.x * (L - 2 * MALLET), MALLET + m.zone.y * (L - 2 * MALLET))
	return _cut(Vector2(clampf(q.x, MALLET - W, W - MALLET), z * s), MALLET)

## Vor die Schräge geschoben, r = Halbmesser
static func _cut(q: Vector2, r: float) -> Vector2:
	var over_ := absf(q.x) + absf(q.y) - (W + L - CUT - r * sqrt(2.0))
	return q - Vector2(signf(q.x), signf(q.y)) * over_ / 2 if over_ > 0 else q

## Der nächste Platz für den Puck: vor Banden und Schrägen, im Tor zwischen den Pfosten
static func _within(q: Vector2) -> Vector2:
	const YS := L - PUCK
	if absf(q.y) > YS and absf(q.x) - MOUTH < absf(q.y) - YS and absf(q.x) < GOAL / 2 + PUCK:
		return Vector2(clampf(q.x, -MOUTH, MOUTH), q.y)
	return _cut(Vector2(clampf(q.x, PUCK - W, W - PUCK), clampf(q.y, -YS, YS)), PUCK)

## Wer entscheidet, ob es ein Tor für ein Team gab: der Erste aus dem anderen
func _judge(team: int) -> Mallet:
	for m in mallets:
		if m.team == team:
			return m
	return null

func run_to(t: float) -> void:
	# War die App kurz weg: nicht alles nachholen
	if t - time() > 0.5:
		k = int((t - 0.1) / STEP)
	while (k + 1) * STEP <= t:
		step()

func step() -> void:
	k += 1
	var t := time()
	for m in mallets:
		if m.mine:
			if m.bot:
				_think(m, t)
			var cap := FAST
			if m.bot:
				cap = 5.5 if m.plan == "strike" and m.wind else 6.2
			var d := (clampm(m, m.to) - m.p).limit_length(cap * STEP)
			# Tempo etwas geglättet: Finger melden sich nicht in jedem Schritt
			m.v = m.v.lerp(d / STEP, 0.22)
			m.p += d
	if t < live:
		rest_t = t
		return
	_puck(true)
	if p.distance_to(rest_p) > 0.35:
		rest_p = p
		rest_t = t
	elif leads and t - rest_t > IDLE:
		news.append(["again", throws + 1, t])
		again(throws + 1, t)

## Eingeklemmt stößt der Puck in jedem Schritt an. Gemeldet wird das nur alle zehntel Sekunde, oder wenn es deutlich kräftiger ist
func _tell(what: String, at: Vector2, into: float) -> void:
	var last: Vector2 = _told.get(what, Vector2(-9, 0))
	if time() - last.x < 0.1 and into < last.y * 1.5:
		return
	_told[what] = Vector2(time(), into)
	news.append([what, at, into])
var _told := {}

## Ein Schritt freier Flug, mit eigenen Schlägern oder ohne
func _puck(hits: bool) -> void:
	var hot := _heat()
	v *= 1.0 - DRAG * (1.0 - hot) * STEP
	p += v * STEP
	if absf(p.y) > L + PUCK:
		if hits:
			_goal()
		p.y = clampf(p.y, -L - PUCK - 0.02, L + PUCK + 0.02)
		v = Vector2.ZERO
		return
	var q := _within(p)
	if q != p:
		var nn := (q - p).normalized()
		var into := v.dot(nn)
		p = _within(q + q - p)
		if into < 0:
			if hits and into < -0.4:
				_tell("wall", q - nn * PUCK, -into)
			v -= nn * (1 + lerpf(WALL, 1.0, hot)) * into
	if not hits:
		return
	const R := PUCK + MALLET
	for m in mallets:
		if not m.mine:
			continue
		var d := p - m.p
		if d.length_squared() >= R * R:
			if d.length() > R + 0.03:
				m.touching = false
			continue
		var nn := d.normalized() if d.length() > 0.0001 else Vector2(0, -_side(m.team))
		p = _within(m.p + nn * R)
		# An der Bande weicht der Puck zur Seite aus. Geht das nicht, bleibt der Schläger stehen
		for i in 4:
			var e := p - m.p
			if e.length() > R - 0.002:
				break
			p = _within(m.p + (e.normalized() if e.length() > 0.0001 else nn) * R)
		if p.distance_to(m.p) < R - 0.002:
			m.p = p - (p - m.p).normalized() * R
		var into := (v - m.v).dot(nn)
		if into < 0:
			v -= nn * (1 + lerpf(HIT, 1.0, hot)) * into
			if -into > 0.8:
				_tell("hit", m.p + nn * MALLET, -into)
		v = v.limit_length(PUCK_MAX)
		if not m.touching or owner != m.id:
			n += 1
		m.touching = true
		owner = m.id

func _goal() -> void:
	var team := 0 if p.y > 0 else 1
	var j := _judge(team)
	if j and j.mine:
		news.append(["goal", 1 - team, time()])
		score(1 - team, goals[1 - team] + 1, time())

## Tor für ein Team, für alle zur selben Zeit
func score(team: int, count: int, t: float) -> void:
	if goals[team] >= count:
		return
	goals[team] = count
	live = t + PAUSE
	p = Vector2(0, _side(1 - team) * L * 0.42)
	v = Vector2.ZERO
	slip = Vector2.ZERO
	n = 0
	owner = _judge(1 - team).id if _judge(1 - team) else owner

## Neuer Anstoß in der Mitte, abwechselnd zu beiden Seiten
func again(count: int, t: float) -> void:
	if count <= throws:
		return
	throws = count
	live = t + 0.8
	p = Vector2.ZERO
	v = Vector2(0.25, 0.8) * (1.0 if count % 2 else -1.0)
	slip = Vector2.ZERO
	n = 0
	owner = mallets[0].id

func round_() -> int:
	return goals[0] + goals[1] + throws * 100

## Was die anderen wissen müssen: eigene Schläger, und der Puck, wenn man ihn zuletzt berührt hat
func pack() -> Array:
	var out := []
	for m in mallets:
		if m.mine:
			out.append_array([m.id, m.p.x, m.p.y, m.v.x, m.v.y])
	if mallet(owner) and mallet(owner).mine:
		out.append_array([round_(), n, owner, k, p.x, p.y, v.x, v.y])
	return out

func take(t: float, d: Array) -> void:
	var i := 0
	var puck := d.size() % 5 == 3
	for q in (d.size() - (8 if puck else 0)) / 5:
		var m := mallet(d[i])
		if m and not m.mine:
			m.v = Vector2(d[i + 3], d[i + 4])
			# Bis jetzt weitergedacht, aber nie weit
			m.to = clampm(m, Vector2(d[i + 1], d[i + 2]) + m.v * clampf(time() - t, 0.0, 0.08))
		i += 5
	if not puck:
		return
	if d[i] != round_() or time() < live:
		return
	var nn: int = d[i + 1]
	var who: int = d[i + 2]
	# Neuer ist, was die höhere Berührung hat. Bei Gleichstand gilt überall dieselbe Regel
	if nn < n or (nn == n and who > owner):
		return
	var was := p
	n = nn
	owner = who
	p = Vector2(d[i + 4], d[i + 5])
	v = Vector2(d[i + 6], d[i + 7])
	# Seitdem vergangene Schritte nachrechnen
	var from: int = d[i + 3]
	for s in clampi(k - from, 0, 120):
		_puck(false)
	if from > k:
		p -= v * (from - k) * STEP
	var off := was - p
	Meter.wrong(off.length())
	if off.length() > 0.004:
		slip = (slip + off).limit_length(1.2)

## Nach Ablauf der Zeit entscheidet bei Gleichstand das nächste Tor
func over() -> bool:
	return goals[0] >= WIN or goals[1] >= WIN or time() >= TIME and goals[0] != goals[1]

func golden() -> bool:
	return time() >= TIME and not over()

## In der Verlängerung verliert der Puck immer weniger Schwung, nach zwölf Sekunden gar keinen mehr. So fällt bald ein Tor
func _heat() -> float:
	return clampf((time() - TIME) / 12.0, 0.0, 1.0)

func _think(m: Mallet, t: float) -> void:
	m.think -= STEP
	if m.think > 0:
		return
	m.think = 0.3 * (0.7 + rng.next() * 0.6)
	var s := _side(m.team)
	var own := p.y * s
	var toward := v.y * s
	var lo := MALLET + m.zone.x * (L - 2 * MALLET)
	var hi := MALLET + m.zone.y * (L - 2 * MALLET)
	if t < live:
		m.plan = "home"
		m.to = Vector2(0, minf(hi, L - 0.8) * s)
		return
	if own > lo - 0.5 and own < hi + 0.4 and (toward < 2.5 or v.length() < 3):
		if m.plan != "strike":
			m.plan = "strike"
			m.wind = 0
			m.aim = (rng.next() - 0.5) * 2 * (GOAL * 0.5 + 0.8)
		var f := p + v * 0.12
		var d := (Vector2(m.aim, -L * s) - f).normalized()
		# Hinten neben dem Tor: nach außen an der Bande entlang hinaus, nie quer vors eigene Tor
		if own > L - 1.1 and absf(f.x) > MOUTH * 0.6:
			d = Vector2(signf(f.x) * 0.75, -0.66 * s)
		var back := clampm(m, f - d * (PUCK + MALLET + 0.12))
		if m.wind and (m.p - p).dot(d) > 0:
			# Vorbeigerutscht: neu anlaufen
			m.wind = 0
		if not m.wind and m.p.distance_to(back) > 0.18:
			m.to = _round(m, back)
			m.think = 0.1
		else:
			m.wind = 1
			m.to = f + d * 0.9
			if rng.chance(0.25):
				m.to.x += (rng.next() - 0.5) * 1.2
		return
	m.wind = 0
	if toward > 0.5 and own > -L * 0.6:
		m.plan = "guard"
		var line := clampf(L - 0.7, lo, hi) * s
		var ix := p.x + v.x * maxf(0.0, (line - p.y) / v.y)
		var span := W - PUCK
		for q in 4:
			if absf(ix) > span:
				ix = signf(ix) * 2 * span - ix
		m.to = Vector2((ix + (rng.next() - 0.5) * 1.3) * 0.8, line)
		return
	m.plan = "home"
	m.to = Vector2(p.x * 0.45, clampf(L - 0.75, lo, hi) * s)

## Zum Ziel, aber um den Puck herum: Wer von vorn dagegen fährt, schiebt ihn ins eigene Tor. Vorbei geht es auf der Torseite
func _round(m: Mallet, to: Vector2) -> Vector2:
	const R := PUCK + MALLET + 0.06
	var way := to - m.p
	if way.length() < 0.01 or p.distance_to(Geometry2D.get_closest_point_to_segment(p, m.p, to)) > R:
		return to
	var side := -signf(p.x) if absf(p.x) > 0.5 else (signf(m.p.x - p.x) if m.p.x != p.x else 1.0)
	return clampm(m, Vector2(p.x + side * (R + 0.16), p.y + _side(m.team) * 0.1))
