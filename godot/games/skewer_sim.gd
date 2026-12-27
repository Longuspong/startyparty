class_name SkewerSim
extends Rt
## Schaschlik: Zwei stehen sich gegenüber. Einer wirft die Zutaten der Bestellung, der Wind schiebt sie zur Seite. Der andere
## stellt den Spieß darunter und sticht im richtigen Moment zu. Jede Zutat bringt Punkte, wenn sie an der richtigen Stelle sitzt,
## und Punkte, wenn sie gerade sitzt. Fünf Stück, dann ist der Spieß voll.
## Jedes Team hat seine eigene Bahn: x nach rechts (aus Sicht des Fängers), y nach oben, z vom Stand (0) zum Spieß (FAR)

const MEAT := 0
const TOMATO := 1
const SALAD := 2
const PEPPER := 3
## Zutaten je Spieß
const FULL := 5
const FAR := 7.0
## Hier fliegen sie los, und so hoch sind sie über dem Spieß
const HY := 1.25
const HIGH := 3.5
## So weit kommt der Spieß nach links und rechts, und so weit daneben darf man zielen
const WIDE := 1.2
const AIM := 2.4
const SPEED := 5.0
const PULL := 14.0
## So weit daneben und so viel zu früh oder zu spät geht es gerade noch auf den Spieß
const REACH := 0.38
const SOON := 0.2
## Pause nach einem Stich und nach einem Wurf
const REST := 0.4
const COOL := 0.55
## Flugzeit, Schwerkraft und Wind je Zutat: Fleisch ist schwer, das Salatblatt segelt
const FLY := [1.45, 1.55, 2.0, 1.55]
const FALL := [5.4, 5.4, 3.0, 5.4]
const LIGHT := [0.75, 1.0, 1.4, 1.0]
## So weit schiebt eine Windstärke (1 bis 3)
const BLOW := 0.28
## Ist ein Spieß fertig, bleibt den anderen noch so lange
const LAST := 12.0
const RIGHT_POINTS := 10
const STRAIGHT_POINTS := 10
enum {EARLY, LATE, BESIDE, AIR}

var order: Array = []
## Wind bei der wievielten Zutat, für beide Teams gleich: -3 bis 3
var winds: Array = []
## Je Team: thrower, catcher, x, rest (Pause nach dem Stich), cool, items (Zutaten in der Luft: [Zutat, von x, Ziel x, Wind, wie lange
## schon, weg?, Nummer]), spit (steckt schon: [Zutat, daneben, zu spät, Punkte, richtig]), next (gleich zu werfen) und die Gedanken der Bots
var ts: Array = []
## Wann der erste Spieß voll war (ms)
var first := -1.0
## Zähler für Bild und Ton, dazu das Letzte: pin = [Team, Stelle], drop = [Team, Zutat, x, z], miss = [Team, warum]
var throws := 0
var pins := 0
var pin := [-1, 0]
var drops := 0
var drop := [-1, 0, 0.0, 0.0]
var misses := 0
var miss := [-1, 0]

func fixed() -> Array:
	return ["order", "winds"]

func start() -> void:
	# Alle vier kommen vor, eine doppelt, und nie zweimal dasselbe hintereinander
	while order.is_empty() or range(FULL - 1).any(func(i: int) -> bool: return order[i] == order[i + 1]):
		order = rng.pick([[MEAT, TOMATO, SALAD, PEPPER, MEAT], [MEAT, TOMATO, SALAD, PEPPER, TOMATO], [MEAT, TOMATO, SALAD, PEPPER, PEPPER]]).duplicate()
		for i in range(FULL - 1, 0, -1):
			var k := rng.whole(0, i)
			var was: int = order[i]
			order[i] = order[k]
			order[k] = was
	# Erst ein Lüftchen, danach dreht der Wind mit jeder Zutat
	for i in FULL:
		var w := rng.whole(1, 1 if i == 0 else 3) * (1 if rng.chance(0.5) else -1)
		winds.append(-w if i and w == winds[-1] else w)
	for t: Array in teams:
		var k := rng.whole(0, 1) if t.size() > 1 else 0
		ts.append({thrower = t[k], catcher = t[1 - k if t.size() > 1 else 0], x = 0.0, rest = 0.0, cool = 0.0, items = [], spit = [], full = -1.0, next = [], code = 0, seq = 0,
			wait = 0.6 + rng.next(), count = 0, off = 0.0, when = 0.0, seen = 0, dodge = false})

## Eingabe des Werfers: Ziel und, in einer Zahl, welche Zutat der wievielte Wurf ist (1 bis 11, dann von vorn)
static func code(kind: int, n: int) -> float:
	return ((n % 11 + 1) * 4 + kind) / 50.0

## Hier steht die Schüssel einer Zutat
static func bowl(kind: int) -> float:
	return (kind - 1.5) * 0.62

## Wo eine Zutat ankommt, wenn man so zielt
static func lands(kind: int, aim: float, wind: int) -> float:
	return aim + wind * BLOW * LIGHT[kind]

## Ort einer Zutat nach t Sekunden. Nach genau FLY Sekunden ist sie über dem Spieß, dann fällt sie davor zu Boden
static func place(q: Array, t: float) -> Vector3:
	var kind: int = q[0]
	var all: float = FLY[kind]
	var g: float = FALL[kind]
	var u := t / all
	var v := u if u < 1 else 1 + (u - 1) * 0.35
	var x: float = lerpf(q[1], q[2], v) + q[3] * BLOW * LIGHT[kind] * v * v
	if kind == SALAD and u < 1:
		x += sin(u * TAU * 1.5) * 0.3 * sin(u * PI)
	return Vector3(x, HY + ((HIGH - HY) / all + g * all / 2) * t - g * t * t / 2, FAR * v)

func points_of(k: int) -> int:
	return ts[k].spit.reduce(func(a: int, q: Array) -> int: return a + q[3], 0)

## Diese Zutat fehlt als Nächstes
func wanted(k: int) -> int:
	var n: int = ts[k].spit.size()
	return order[n] if n < FULL else -1

func wind(k: int) -> int:
	return winds[mini(ts[k].spit.size(), FULL - 1)]

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	for k in ts.size():
		var o: Dictionary = ts[k]
		var full: bool = o.spit.size() >= FULL
		# Werfen. Kommt der nächste Wurf zu schnell, fliegt er gleich danach
		o.cool = maxf(0, o.cool - dt)
		if bots.has(o.thrower):
			if o.next.is_empty() and not full:
				_bot_throw(o, k, dt)
		elif inp.has(o.thrower):
			var c := int(r(inp[o.thrower][1] * 50))
			if c != o.code and c >= 4:
				o.code = c
				o.next = [c % 4, inp[o.thrower][0] * AIM]
		if not o.next.is_empty() and o.cool <= 0 and o.items.size() < 2 and not full:
			o.cool = COOL
			o.count += 1
			throws += 1
			o.items.append([o.next[0], bowl(o.next[0]), o.next[1], wind(k), 0.0, 0, o.count])
			o.next = []
		# Spieß verschieben
		var to: float = o.x
		var stab := false
		o.rest = maxf(0, o.rest - dt)
		for q: Array in o.items:
			q[4] += dt
		if bots.has(o.catcher):
			var b := _bot_catch(o, k)
			to = b[0]
			stab = b[1]
		elif inp.has(o.catcher) and inp[o.catcher][2]:
			to = inp[o.catcher][0] * WIDE
			var n := int(r(inp[o.catcher][1] * 100))
			stab = n != o.seq
			o.seq = n
		o.x += clampf((clampf(0.0 if full else to, -WIDE, WIDE) - o.x) * PULL, -SPEED, SPEED) * dt
		if stab and o.rest <= 0 and not full:
			_stab(o, k)
		for q: Array in o.items:
			if q[5] == 0 and q[4] > FLY[q[0]]:
				var p := place(q, q[4])
				if p.y < 0.15:
					q[5] = 1
					drops += 1
					drop = [k, q[0], p.x, p.z]
		o.items = o.items.filter(func(q: Array) -> bool: return q[5] == 0)

## Zustechen: Es zählt die Zutat, die dem Spieß gerade am nächsten ist
func _stab(o: Dictionary, k: int) -> void:
	o.rest = REST
	var best: Array = []
	for q: Array in o.items:
		if best.is_empty() or absf(q[4] - FLY[q[0]]) < absf(best[4] - FLY[best[0]]):
			best = q
	var late: float = 9.0 if best.is_empty() else best[4] - FLY[best[0]]
	var off: float = 9.0 if best.is_empty() else place(best, best[4]).x - o.x
	if absf(late) > SOON or absf(off) > REACH:
		misses += 1
		miss = [k, AIR if best.is_empty() else BESIDE if absf(late) <= SOON else EARLY if late < 0 else LATE]
		return
	var right: bool = best[0] == order[o.spit.size()]
	# Gerade heißt: mittig und genau im richtigen Moment
	var straight := clampf(1 - 0.6 * maxf(0, absf(off) - 0.04) / REACH - 0.6 * maxf(0, absf(late) - 0.04) / SOON, 0, 1)
	o.spit.append([best[0], r2(off), r2(late), int(r(straight * STRAIGHT_POINTS)) + (RIGHT_POINTS if right else 0), 1 if right else 0])
	best[5] = 1
	pins += 1
	pin = [k, o.spit.size() - 1]
	if o.spit.size() >= FULL:
		o.full = ms
		if first < 0:
			first = ms

## Nimmt die nächste Zutat der Bestellung und rechnet den Wind ungefähr mit ein
func _bot_throw(o: Dictionary, k: int, dt: float) -> void:
	var id: int = o.thrower
	if not o.items.is_empty():
		return
	o.wait -= dt
	if o.wait > 0:
		return
	var kind := wanted(k)
	if rng.chance(by(id, 0.2, 0.1, 0.03)):
		kind = rng.whole(0, 3)
	var to: float = clampf(o.x, -0.6, 0.6) + (rng.next() + rng.next() - 1) * by(id, 1.0, 0.7, 0.4)
	o.next = [kind, clampf(to - wind(k) * BLOW * LIGHT[kind], -AIM, AIM)]
	o.wait = by(id, 2.2, 1.7, 1.2) * (0.7 + rng.next() * 0.6)

## Läuft dorthin, wo er die Zutat erwartet, je weiter, desto ungenauer, und sticht ungefähr im richtigen Moment zu. Falsches lässt er meist fallen
func _bot_catch(o: Dictionary, k: int) -> Array:
	var id: int = o.catcher
	if o.items.is_empty():
		return [o.x, false]
	var q: Array = o.items[0]
	var to := lands(q[0], q[2], q[3])
	if q[6] != o.seen:
		o.seen = q[6]
		o.off = (rng.next() + rng.next() - 1) * by(id, 0.7, 0.52, 0.34) * (0.6 + 0.5 * absf(to - o.x))
		o.when = (rng.next() + rng.next() - 1) * by(id, 0.36, 0.28, 0.18)
		o.dodge = q[0] != wanted(k) and rng.chance(by(id, 0.35, 0.7, 0.95))
	var u: float = q[4] / FLY[q[0]]
	if u < by(id, 0.4, 0.28, 0.18) or o.dodge:
		return [o.x, false]
	var now: bool = o.when < 9 and q[4] >= FLY[q[0]] + o.when
	if now:
		o.when = 9.0
	return [to + o.off * (1 + maxf(0, 0.8 - u) * 2), now]

func snap() -> Dictionary:
	var p := {}
	var w := [throws, pins, drops, r(first), misses]
	for k in ts.size():
		var o: Dictionary = ts[k]
		p[o.catcher] = [r(o.x, 1000), 0, 0, 1, o.spit.size()]
		if o.thrower != o.catcher:
			p[o.thrower] = [0, 0, 0, 0, o.count]
		w.append_array([points_of(k), o.items.size(), r(o.rest, 100)])
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration or ts.all(func(o: Dictionary) -> bool: return o.spit.size() >= FULL) or (first >= 0 and ms >= first + LAST * 1000)

func scores() -> Dictionary:
	var out := {}
	for k in ts.size():
		for id: int in teams[k]:
			out[id] = points_of(k)
	return out
