class_name IceSim
## Eisscholle ohne Bild. Jeder rechnet die eigene Figur sofort selbst, die anderen denkt er aus ihrem letzten Stand weiter.
## Beim Stoß entscheidet, wer stößt: Der Getroffene fliegt auf dem eigenen Schirm im selben Moment los.

const R := 0.45
const START := 5.0
const EVERY := 7.0
const LESS := 0.55
const LEAST := 1.5
const WARN := 1.8
const ACCEL := 9.0
const DRAG := 1.3
const FAST := 4.4
const REACH := 1.5
const KNOCK := Vector2(2.2, 3.7)
const RUN := 0.7
const RUN_FROM := 1.2
const COOL := 1.4
const TIME := 62.0
const STEP := 1.0 / 120.0

class Body:
	var id := 0
	var bot := false
	var mine := false
	var p := Vector2.ZERO
	var v := Vector2.ZERO
	var push := Vector2.ZERO
	var face := 0.0
	var cool := 0.5
	var wave := 0.0
	var hit := 0.0
	var fell := -1.0
	var slip := Vector2.ZERO
	## Stöße: so viele hat er eingesteckt, und so viele wissen wir von ihm
	var took := 0
	var owed := 0
	var trust := 0.0
	var think := 0.0
	var want := false

var bodies: Array[Body] = []
var k := 0
var rng: Rng
var news: Array = []
## Nachrichten an die anderen: [was, Daten]
var mail: Array = []

func _init(ids: Array, me: int, host: bool, sd: int) -> void:
	rng = Rng.new(sd)
	for i in ids.size():
		var b := Body.new()
		b.id = ids[i]
		b.bot = b.id < 0
		# Bots lassen einem am Anfang einen Moment
		b.cool = 2.2 if b.bot else 0.5
		b.mine = b.id == me or (b.bot and host)
		var a := float(i) / ids.size() * TAU + PI / 4
		b.p = Vector2(sin(a), cos(a)) * 2.7
		b.face = atan2(-b.p.x, -b.p.y)
		bodies.append(b)

func time() -> float:
	return k * STEP

func body(id: int) -> Body:
	for b in bodies:
		if b.id == id:
			return b
	return null

func alive() -> Array[Body]:
	return bodies.filter(func(b: Body) -> bool: return b.fell < 0)

static func radius(t: float) -> float:
	if t < EVERY:
		return START
	var n := floorf(t / EVERY)
	var from := maxf(LEAST, START - (n - 1) * LESS)
	var to := maxf(LEAST, START - n * LESS)
	return lerpf(from, to, smoothstep(0.0, 0.5, t - n * EVERY))

## Bald bricht der Rand ab: 0..1
static func warn(t: float) -> float:
	var n := floorf(t / EVERY)
	if START - n * LESS <= LEAST:
		return 0.0
	return clampf(1.0 - ((n + 1) * EVERY - t) / WARN, 0.0, 1.0)

func run_to(t: float) -> void:
	if t - time() > 0.5:
		k = int((t - 0.1) / STEP)
	while (k + 1) * STEP <= t:
		step()

func step() -> void:
	k += 1
	var t := time()
	for b in bodies:
		if b.fell >= 0:
			b.v *= 0.995
			b.p += b.v * STEP
			continue
		if b.mine and b.bot:
			_think(b, t)
		_move(b, STEP)
	for i in bodies.size():
		for j in range(i + 1, bodies.size()):
			var a := bodies[i]
			var c := bodies[j]
			if a.fell >= 0 or c.fell >= 0:
				continue
			var d := c.p - a.p
			var l := d.length()
			if l >= R * 2 or l < 0.0001:
				continue
			var n := d / l
			a.p -= n * (R * 2 - l) / 2
			c.p += n * (R * 2 - l) / 2
			var into := (c.v - a.v).dot(n)
			if into < 0:
				a.v += n * into * 0.95
				c.v -= n * into * 0.95
				if into < -1.0:
					news.append(["bump", (a.p + c.p) / 2, -into])
	for b in bodies:
		if b.fell >= 0:
			continue
		if b.want:
			b.want = false
			if b.mine and b.cool <= 0:
				_shove(b)
		if b.mine and b.p.length() > radius(t) + 0.15:
			fall(b, t)
			mail.append(["fell", [b.id, t]])

func fall(b: Body, t: float) -> void:
	if b.fell < 0:
		b.fell = t
		news.append(["fell", b.p, b.id])

func _move(b: Body, dt: float) -> void:
	b.cool = maxf(0, b.cool - dt)
	b.wave = maxf(0, b.wave - dt)
	b.hit = maxf(0, b.hit - dt)
	b.trust = maxf(0, b.trust - dt)
	if b.push.length() > 0.15:
		b.face = atan2(b.push.x, b.push.y)
	b.v += b.push * ACCEL * (0.2 if b.hit > 0 else 1.0) * dt
	b.v *= exp(-DRAG * dt)
	b.v = b.v.limit_length(FAST if b.hit <= 0 else 20.0)
	b.p += b.v * dt

func _shove(a: Body) -> void:
	a.cool = COOL
	a.wave = 0.25
	news.append(["shove", a.p, a.id])
	mail.append(["shove", [a.id]])
	for c in alive():
		if c == a:
			continue
		var d := c.p - a.p
		if d.length() > REACH:
			continue
		var n := d.normalized() if d.length() > 0.001 else Vector2.RIGHT
		var f := clampf((d.length() - R * 2) / (REACH - R * 2), 0.0, 1.0)
		var run := maxf(0.0, a.v.dot(n) - RUN_FROM)
		var kick := lerpf(KNOCK.y, KNOCK.x, f) + run * RUN
		var stun := 0.32 + 0.3 * minf(1.0, run / (FAST - RUN_FROM))
		kicked(c, n * kick, stun)
		if not c.mine:
			c.owed += 1
			c.trust = 0.4
			mail.append(["kick", [c.id, n.x * kick, n.y * kick, stun]])

func kicked(c: Body, by: Vector2, stun: float) -> void:
	var n := by.normalized()
	var along := c.v.dot(n)
	if along < by.length():
		c.v += n * (by.length() - along)
	c.hit = stun
	news.append(["kick", c.p, by.length()])

func pack() -> Array:
	var out := []
	for b in bodies:
		if b.mine and b.fell < 0:
			out.append_array([b.id, b.p.x, b.p.y, b.v.x, b.v.y, b.push.x, b.push.y, b.hit, b.took])
	return out

func take(t: float, d: Array) -> void:
	for i in range(0, d.size() - 8, 9):
		var b := body(d[i])
		if not b or b.mine or b.fell >= 0:
			continue
		# Er weiß noch nichts von unserem Stoß: weiter der eigenen Rechnung trauen
		if int(d[i + 8]) < b.owed and b.trust > 0:
			continue
		b.owed = d[i + 8]
		var was := b.p
		b.p = Vector2(d[i + 1], d[i + 2])
		b.v = Vector2(d[i + 3], d[i + 4])
		b.push = Vector2(d[i + 5], d[i + 6])
		b.hit = d[i + 7]
		var w := b.wave
		var c := b.cool
		var late := clampf(time() - t, 0.0, 0.2)
		while late > 0:
			_move(b, minf(late, STEP))
			late -= STEP
		b.wave = w
		b.cool = c
		var off := was - b.p
		Meter.wrong(off.length())
		b.slip = (b.slip + off).limit_length(1.5)

func hear(what: String, d: Array) -> void:
	match what:
		"kick":
			var b := body(d[0])
			if b and b.mine:
				b.took += 1
				if b.fell < 0:
					kicked(b, Vector2(d[1], d[2]), d[3])
		"shove":
			var b := body(d[0])
			if b:
				b.wave = 0.25
				b.cool = COOL
				news.append(["shove", b.p, b.id])
		"fell":
			var b := body(d[0])
			if b:
				fall(b, d[1])

func over() -> bool:
	return time() >= TIME or alive().size() <= (1 if bodies.size() > 1 else 0)

func scores() -> Dictionary:
	var out := {}
	var last := 0.0
	for b in bodies:
		if b.fell >= 0:
			out[b.id] = snappedf(b.fell, 0.1)
			last = maxf(last, b.fell)
	for b in bodies:
		if b.fell < 0:
			out[b.id] = snappedf(maxf(minf(time(), TIME), last + 0.1), 0.1)
	return out

func _think(b: Body, t: float) -> void:
	b.think -= STEP
	if b.think > 0:
		return
	b.think = 0.22 * (0.6 + rng.next() * 0.8)
	var rad := radius(t + 0.5)
	var d := b.p.length()
	var w := Vector2.ZERO
	var best: Body = null
	var near := 0
	var good := false
	for o in alive():
		if o == b:
			continue
		if not best or o.p.distance_to(b.p) < best.p.distance_to(b.p):
			best = o
		if o.p.distance_to(b.p) < REACH - 0.25:
			near += 1
			good = good or o.p.length() > d - 0.4
	if best:
		w = (best.p - b.p).normalized()
		if d > best.p.length() + 0.5:
			w = w * 0.4 - b.p / maxf(d, 0.01) * 0.9
		b.want = b.cool <= 0 and near > 0 and (good or near > 1) and rng.chance(0.65)
		if not b.want and best.cool <= 0.3 and best.p.distance_to(b.p) < REACH + 0.3 and best.p.length() < d and rng.chance(0.35):
			var side := (b.p - best.p).normalized().orthogonal()
			w = -b.p / maxf(d, 0.01) * 1.2 + side * 0.6
			b.think = 0.3
	var edge := d - (rad - 1.7)
	if edge > 0:
		w -= b.p / maxf(d, 0.01) * minf(3.0, edge * 2.5) + b.v * 0.25
	b.push = w.rotated((rng.next() - 0.5) * 0.5).limit_length(1.0) * 0.9
