class_name SkewerSim
extends Rt
## Schaschlik: Einer wirft die Zutaten der Bestellung, der andere fängt sie mit dem Spieß auf. Jede Zutat bringt
## Punkte, wenn sie an der richtigen Stelle sitzt, und Punkte, wenn sie gerade sitzt. Fünf Stück, dann ist der Spieß voll.
## Jedes Team rechnet in seinem eigenen Stand: x von links nach rechts, y ist die Höhe

const MEAT := 0
const TOMATO := 1
const SALAD := 2
const PEPPER := 3
## Zutaten je Spieß
const FULL := 5
## Hier fliegen sie los
const HX := -2.55
const HY := 1.45
## Spitze des Spießes, und wie weit er hin und her kann
const TIP := 3.25
const LEFT := -1.25
const RIGHT := 3.05
const SPEED := 5.2
const PULL := 11.0
## So weit daneben geht es gerade noch auf den Spieß
const REACH := 0.38
## Der lange Spieß schwingt nach, wenn man ihn schnell bewegt, und mit jeder Zutat wird er träger
const SWING := 7.6
const HEAVY := 0.45
const CALM := 0.2
const KICK := 0.36
## So lange hält man von ganz nah bis ganz weit. Danach wandert das Ziel zurück
const SWEEP := 1.25
const COOL := 0.45
const G := 9.0
## Flugzeit je Zutat: Fleisch ist schwer, das Salatblatt segelt
const FLY := [1.0, 1.15, 1.75, 1.15]
## So weit schaukelt das Salatblatt
const SWAY := 0.55
## Ist ein Spieß fertig, bleibt den anderen noch so lange
const LAST := 12.0
const RIGHT_POINTS := 10
const STRAIGHT_POINTS := 10

var order: Array = []
## Je Team: thrower, catcher, x, v (Spieß), lean, lv (wie weit die Spitze ausschwingt), hold (hält seit, -1 = nicht), kind (was in der Hand liegt), cool,
## items (Zutaten in der Luft), spit (steckt schon: [Zutat, daneben, Neigung, Punkte, richtig]) und die Gedanken der Bots
var ts: Array = []
## Wann der erste Spieß voll war (ms)
var first := -1.0
## Zähler für Bild und Ton, dazu das Letzte: pin = [Team, Stelle], drop = [Team, Zutat, x]
var throws := 0
var pins := 0
var pin := [-1, 0]
var drops := 0
var drop := [-1, 0, 0.0]

func fixed() -> Array:
	return ["order"]

func start() -> void:
	# Alle vier kommen vor, eine doppelt, und nie zweimal dasselbe hintereinander
	while order.is_empty() or range(FULL - 1).any(func(i: int) -> bool: return order[i] == order[i + 1]):
		order = rng.pick([[MEAT, TOMATO, SALAD, PEPPER, MEAT], [MEAT, TOMATO, SALAD, PEPPER, TOMATO], [MEAT, TOMATO, SALAD, PEPPER, PEPPER]]).duplicate()
		for i in range(FULL - 1, 0, -1):
			var k := rng.whole(0, i)
			var was: int = order[i]
			order[i] = order[k]
			order[k] = was
	for t: Array in teams:
		var k := rng.whole(0, 1) if t.size() > 1 else 0
		ts.append({thrower = t[k], catcher = t[1 - k if t.size() > 1 else 0], x = 1.0, v = 0.0, lean = 0.0, lv = 0.0, hold = -1.0, kind = 0, cool = 0.0, items = [], spit = [], full = -1.0,
			wait = 0.6 + rng.next(), aim = 0.0, plan = -1, off = 0.0, seen = 0, count = 0, dodge = false})

## Wo das Ziel nach so langem Halten steht
static func aim_at(hold: float) -> float:
	var u := fposmod(hold / SWEEP, 2.0)
	return lerpf(LEFT, RIGHT, u if u <= 1 else 2 - u)

## Ort einer Zutat nach t Sekunden. Nach genau FLY Sekunden ist sie an der Spitze über dem Ziel
static func place(kind: int, to: float, t: float, sway := SWAY) -> Array:
	var all: float = FLY[kind]
	var u := t / all
	var g := G if kind != SALAD else G * 0.42
	var x := lerpf(HX, to, u)
	if kind == SALAD:
		x += sin(u * TAU * 1.5) * sway * u if u < 1 else 0.0
	return [x, HY + ((TIP - HY) / all + g * all / 2) * t - g * t * t / 2]

func points_of(k: int) -> int:
	return ts[k].spit.reduce(func(a: int, q: Array) -> int: return a + q[3], 0)

## Diese Zutat fehlt als Nächstes
func wanted(k: int, ahead := 0) -> int:
	var n: int = ts[k].spit.size() + ahead
	return order[n] if n < FULL else -1

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	for k in ts.size():
		var o: Dictionary = ts[k]
		var full: bool = o.spit.size() >= FULL
		# Werfen: Taste halten, das Ziel wandert, loslassen
		o.cool = maxf(0, o.cool - dt)
		var kind := -1
		if not full:
			if bots.has(o.thrower):
				kind = _bot_throw(o, k, dt)
			elif inp.has(o.thrower) and inp[o.thrower][2]:
				kind = clampi(int(r(inp[o.thrower][0] * 10)) - 1, 0, 3)
		if kind >= 0 and o.cool <= 0:
			o.hold = 0.0 if o.hold < 0 or kind != o.kind else o.hold + dt
			o.kind = kind
		elif o.hold >= 0:
			if not full:
				_throw(o)
			o.hold = -1.0
		# Fangen
		var to: float = o.x
		if bots.has(o.catcher):
			to = _bot_catch(o, k)
		elif inp.has(o.catcher) and inp[o.catcher][2]:
			to = lerpf(LEFT, RIGHT, clampf(inp[o.catcher][0] * 0.5 + 0.5, 0, 1))
		if full:
			to = 1.0
		var v: float = clampf((clampf(to, LEFT, RIGHT) - o.x) * PULL, -SPEED, SPEED)
		var w: float = SWING - HEAVY * o.spit.size()
		o.lv += -w * w * o.lean * dt - 2 * CALM * w * o.lv * dt - (v - o.v) * KICK
		o.lean = clampf(o.lean + o.lv * dt, -0.7, 0.7)
		o.v = v
		o.x += v * dt
		for q: Array in o.items:
			var was: float = q[2]
			q[2] += dt
			var all: float = FLY[q[0]]
			if was < all and q[2] >= all and o.spit.size() < FULL and absf(q[1] - o.x - o.lean) < REACH:
				_pin(o, k, q)
			elif place(q[0], q[1], q[2])[1] < 0.12:
				q[3] = 1
				drops += 1
				drop = [k, q[0], q[1] + (q[1] - HX) / all * (q[2] - all)]
		o.items = o.items.filter(func(q: Array) -> bool: return q[3] == 0)

func _throw(o: Dictionary) -> void:
	o.cool = COOL
	o.count += 1
	throws += 1
	# [Zutat, Ziel, wie lange schon in der Luft, weg?, Nummer]
	o.items.append([o.kind, aim_at(o.hold), 0.0, 0, o.count])

func _pin(o: Dictionary, k: int, q: Array) -> void:
	var off: float = q[1] - o.x - o.lean
	var right: bool = q[0] == order[o.spit.size()]
	# Gerade heißt: mittig getroffen und den Spieß dabei ruhig gehalten
	var straight := clampf(1.02 - maxf(0, absf(off) - 0.03) / REACH - absf(o.lean) * 0.9, 0, 1)
	o.spit.append([q[0], r2(off), r2(o.lean), int(r(straight * STRAIGHT_POINTS)) + (RIGHT_POINTS if right else 0), 1 if right else 0])
	q[3] = 1
	pins += 1
	pin = [k, o.spit.size() - 1]
	if o.spit.size() >= FULL:
		o.full = ms
		o.items = []
		if first < 0:
			first = ms

## Nimmt die nächste Zutat der Bestellung und zielt ungefähr auf den Spieß
func _bot_throw(o: Dictionary, k: int, dt: float) -> int:
	var id: int = o.thrower
	if o.plan < 0:
		if not o.items.is_empty():
			return -1
		o.wait -= dt
		if o.wait > 0:
			return -1
		o.plan = wanted(k)
		if rng.chance(by(id, 0.14, 0.06, 0.015)):
			o.plan = rng.whole(0, 3)
		var spread: float = by(id, 1.1, 0.75, 0.45)
		o.aim = clampf(o.x + (rng.next() + rng.next() - 1) * spread, LEFT + 0.1, RIGHT - 0.1)
		o.wait = by(id, 1.7, 1.3, 0.95) * (0.7 + rng.next() * 0.6)
	if o.hold >= 0 and aim_at(o.hold) >= o.aim:
		o.plan = -1
		return -1
	return o.plan

## Läuft dorthin, wo er die Zutat erwartet. Erst grob, je näher sie kommt, desto genauer. Falsches lässt er meist fallen
func _bot_catch(o: Dictionary, k: int) -> float:
	var id: int = o.catcher
	if o.items.is_empty():
		return o.x
	var q: Array = o.items[0]
	if q[4] != o.seen:
		o.seen = q[4]
		o.off = (rng.next() + rng.next() - 1) * by(id, 0.62, 0.42, 0.26)
		o.dodge = q[0] != wanted(k) and rng.chance(by(id, 0.35, 0.7, 0.95))
	var u: float = q[2] / FLY[q[0]]
	if u < by(id, 0.45, 0.32, 0.2):
		return o.x
	if o.dodge:
		return q[1] + (0.9 if q[1] < 0.9 else -0.9)
	return q[1] + o.off * (1 + maxf(0, 0.8 - u) * 2)

func snap() -> Dictionary:
	var p := {}
	var w := [throws, pins, drops, r(first)]
	for k in ts.size():
		var o: Dictionary = ts[k]
		p[o.catcher] = [r(o.x, 1000), 0, 0, 1, o.spit.size()]
		if o.thrower != o.catcher:
			p[o.thrower] = [HX, 0, 0, 0, r2(maxf(-1, o.hold))]
		w.append_array([points_of(k), o.items.size(), r(o.lean, 1000)])
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration or ts.all(func(o: Dictionary) -> bool: return o.spit.size() >= FULL) or (first >= 0 and ms >= first + LAST * 1000)

func scores() -> Dictionary:
	var out := {}
	for k in ts.size():
		for id: int in teams[k]:
			out[id] = points_of(k)
	return out
