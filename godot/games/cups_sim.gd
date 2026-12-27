class_name CupsSim
extends Rt
## Hütchenspieler: Einer vertauscht die Hüte, der andere verfolgt den Stern. Danach wird getauscht.

const ROUNDS := 3
const EXTRA := 2
const SHOW := 1.7
const MIX := 6.5
const PICK := 6.0
const REVEAL := 2.1
## So lange dauert ein Tausch, je Runde
const SWAP := [0.33, 0.26, 0.21, 0.18, 0.16]
## Tippt der Mischer schneller, werden es die Hüte auch: so schnell höchstens, je Runde
const FAST := [0.17, 0.15, 0.135, 0.12, 0.11]
const RUSH := 0.68
const QUEUE := 5
const IDLE := 0.7
const PAIRS := [[0, 1], [1, 2], [0, 2]]
enum {SHOWS, MIXES, PICKS, REVEALS, OVER}

var first := 0
var found := [0, 0]
## Letzte angenommene Anfrage je Spieler
var seen := [-1, -1]
var order := [0, 1, 2]
var star := 0
var half := 0
var phase := SHOWS
var pt := 0.0
## Laufender Tausch: [Paar, Beginn ms, Dauer ms], leer = keiner
var swap: Array = []
var queue: Array = []
var count := 0
var quiet := 0.0
var last := -1
var pick := -1
## Hut, dem ein zeigender Bot gerade folgt
var eye := 0
var bot_at := 0.0

func fixed() -> Array:
	return ["first"]

func start() -> void:
	first = rng.whole(0, 1)
	_begin()

func mixer() -> int:
	return (first + half) % 2

func _go(p: int) -> void:
	phase = p
	pt = 0.0

func _begin() -> void:
	star = rng.whole(0, 2)
	eye = star
	swap = []
	queue = []
	pick = -1
	quiet = 0.0
	count = 0
	_go(SHOWS)

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if phase == OVER:
		return
	ms += dt * 1000
	pt += dt
	var m := mixer()
	var g := 1 - m
	if phase == SHOWS and pt >= SHOW:
		_go(MIXES)
	elif phase == MIXES:
		_mix(dt, m, g, inp, bots)
	elif phase == PICKS:
		if bots.has(ids[g]):
			if pt >= bot_at:
				pick = order.find(eye)
		else:
			var i: Array = inp[ids[g]]
			var s := int(r(i[0] * 10)) - 1
			if not i[2] and s >= 0 and s < 3 and int(r(i[1] * 100)) == half % 50:
				pick = s
		if pick >= 0 or pt >= PICK:
			if pick >= 0 and order[pick] == star:
				found[g] += 1
			_go(REVEALS)
	elif phase == REVEALS and pt >= REVEAL:
		half += 1
		# Schluss nach drei Runden, sobald jemand vorn liegt, oder früher, wenn es nicht mehr aufzuholen ist
		var n := half / 2
		var gap := absi(found[0] - found[1])
		if half % 2 == 0 and (gap > 0 or n >= ROUNDS + EXTRA if n >= ROUNDS else gap > ROUNDS - n):
			_go(OVER)
			return
		bot_at = 0.2
		order = [0, 1, 2]
		_begin()

func _mix(dt: float, m: int, g: int, inp: Dictionary, bots: Dictionary) -> void:
	# Beim Mischen wird es schneller
	var d: float = SWAP[mini(half / 2, 4)] * (1.25 - 0.45 * minf(1, pt / MIX))
	if bots.has(ids[m]):
		if swap.is_empty() and queue.is_empty() and pt >= bot_at:
			var q := rng.whole(0, 2)
			if q == last and rng.chance(0.7):
				q = (q + 1 + rng.whole(0, 1)) % 3
			queue.append(q)
			bot_at = pt + d + by(ids[m], 0.28, 0.12, 0.03) * (0.5 + rng.next())
	else:
		var i: Array = inp[ids[m]]
		var req := int(r(i[1] * 100))
		var q := int(r(i[0] * 10)) - 1
		if i[2] and req != seen[m] and q >= 0 and q < 3 and queue.size() < QUEUE:
			seen[m] = req
			queue.append(q)
		quiet = 0.0 if swap.size() or queue.size() else quiet + dt
		# Trödelt der Mischer, vertauscht das Spiel selbst zwei Hüte
		if quiet > IDLE:
			queue.append(rng.whole(0, 2))
	if swap.size() and ms >= swap[1] + swap[2]:
		var a: int = PAIRS[swap[0]][0]
		var b: int = PAIRS[swap[0]][1]
		var x: int = order[a]
		order[a] = order[b]
		order[b] = x
		# Ein Bot verliert den Hut beim Kreuzen auch mal aus den Augen, bei schnellen Hüten öfter
		var two := [order[a], order[b]]
		if eye in two and rng.chance(by(ids[g], 0.08, 0.045, 0.018) * pow(330.0 / swap[2], 1.0)):
			eye = rng.pick(two)
		last = swap[0]
		swap = []
	if swap.is_empty() and queue.size() and pt < MIX:
		# Je mehr Tipps schon warten, desto flotter
		swap = [queue.pop_front(), ms, maxf(minf(d, FAST[mini(half / 2, 4)]), d * pow(RUSH, queue.size())) * 1000]
		count += 1
	if swap.is_empty() and pt >= MIX:
		queue = []
		bot_at = 0.5 + rng.next() * 0.9
		_go(PICKS)

## w: Zustand, Durchgang, wer mischt, Restzeit, Tausch (Platz a, b, Beginn ms, Dauer ms), Zahl der Tausche, Stern-Platz, gezeigter Platz, Reihenfolge der Hüte
func snap() -> Dictionary:
	var p := {}
	for i in 2:
		p[ids[i]] = [found[i], 0, 0, 1 if i == mixer() else 0, 0]
	var two: Array = PAIRS[swap[0]] if swap.size() else [-1, -1]
	var left := MIX - pt if phase == MIXES else PICK - pt if phase == PICKS else 0.0
	var known := phase in [SHOWS, REVEALS, OVER]
	var w := [phase, half, mixer(), maxf(0, r(left, 10)), two[0], two[1], r(swap[1]) if swap.size() else 0.0, r(swap[2]) if swap.size() else 0.0, count, order.find(star) if known else -1, pick if phase >= REVEALS else -1]
	return {p = p, w = w + order}

func done() -> bool:
	return ms >= duration or phase == OVER

func scores() -> Dictionary:
	return {ids[0]: found[0], ids[1]: found[1]}
