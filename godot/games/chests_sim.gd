class_name ChestsSim
extends Rt
## Schatztruhen, Regeln wie src/minigames/rt/chestSim.ts: Jeder wählt heimlich eine Truhe. Wer allein dort steht, bekommt die Münzen.

const MOST := 5
const SAME := 0.25
const ROUNDS := 5
const EXTRA := 3
const CHOOSE := 15.0
const HOLD := 1.2
const REVEAL := 4.2

var total := {}
var pick := {}
var gain := {}
var bot_at := {}
var values: Array = []
var turn := 0
var pt := 0.0
var all_since := -1.0
## 0 = wählen, 1 = aufdecken, 2 = Schluss
var phase := 0

func rate() -> int:
	return 30

func start() -> void:
	for id: int in ids:
		total[id] = 0
	_round()

func _round() -> void:
	var n := ids.size()
	values = []
	if n > 2 and rng.next() < SAME:
		values.resize(n)
		values.fill(rng.whole(2, MOST))
	else:
		while values.is_empty() or values.all(func(v: int) -> bool: return v == values[0]):
			values = range(n).map(func(_i: int) -> int: return rng.whole(1, MOST))
	for id: int in ids:
		pick[id] = -1
		gain[id] = 0
		bot_at[id] = 1 + rng.next() * 3
	all_since = -1.0
	phase = 0
	pt = 0.0

## Mischung, bei der jede Truhe gleich viel lohnt, wenn alle so wählen
func _even() -> Array:
	var n := maxi(1, ids.size() - 1)
	var probs := func(c: float) -> Array: return values.map(func(v: int) -> float: return 0.0 if v <= c else 1 - pow(c / v, 1.0 / n))
	var lo := 0.0
	var hi := float(values.max())
	for k in 40:
		var c := (lo + hi) / 2
		if probs.call(c).reduce(func(a: float, b: float) -> float: return a + b, 0.0) > 1:
			lo = c
		else:
			hi = c
	return probs.call((lo + hi) / 2)

func _bot(id: int) -> int:
	var n := ids.size()
	var norm := func(w: Array) -> Array:
		var sum: float = w.reduce(func(a: float, b: float) -> float: return a + b, 0.0)
		return w.map(func(x: float) -> float: return x / sum)
	# Leichte sind gierig (und stehen sich im Weg), mittlere mischen das mit kluger Verteilung
	var greedy: Array = norm.call(values.map(func(v: int) -> float: return pow(v, 3)))
	var w := greedy
	if n == 2:
		# Zu zweit zählt nur der Abstand: Je mutiger zur vollen Truhe, desto besser
		w = norm.call(values.map(func(v: int) -> float: return pow(v, by(id, 0.3, 1.0, 1.8))))
	elif diffs.get(id, "medium") != "easy":
		var mix := _even()
		var blend := range(n).map(func(i: int) -> float: return (mix[i] + greedy[i]) / 2)
		w = blend
		if diffs.get(id) == "hard":
			# Schwere rechnen damit, dass die anderen eher gierig sind
			w = norm.call(range(n).map(func(i: int) -> float: return pow(values[i] * pow(1 - (blend[i] + greedy[i]) / 2, n - 1), 4)))
	var q := rng.next()
	for i in n:
		q -= w[i]
		if q <= 0:
			return i
	return values.find(values.max())

func _reveal() -> void:
	phase = 1
	pt = 0.0
	for id: int in ids:
		var c: int = pick[id]
		if c >= 0 and pick.values().count(c) == 1:
			gain[id] = values[c]
			total[id] += values[c]

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	pt += dt
	if phase == 0:
		for id: int in ids:
			if bots.has(id):
				if pick[id] < 0 and pt >= bot_at[id]:
					pick[id] = _bot(id)
			elif inp[id][2] and int(r(inp[id][1] * 10)) - 1 == turn:
				var c := int(r(inp[id][0] * 10)) - 1
				if c >= 0 and c < ids.size():
					pick[id] = c
		if all_since < 0 and pick.values().min() >= 0:
			all_since = pt
		if pt >= CHOOSE or (all_since >= 0 and pt - all_since >= HOLD):
			_reveal()
	elif phase == 1 and pt >= REVEAL:
		if turn + 1 < ROUNDS or (ids.size() == 2 and total[ids[0]] == total[ids[1]] and turn + 1 < ROUNDS + EXTRA):
			turn += 1
			_round()
		else:
			phase = 2

## p: Münzen, schon gewählt, Truhe (-1, solange gewählt wird), Gewinn. w: Zustand, Runde, Restzeit, Runden, dann die Münzen je Truhe
func snap() -> Dictionary:
	var p := {}
	for id: int in ids:
		p[id] = [total[id], 1 if pick[id] >= 0 else 0, -1 if phase == 0 else pick[id], gain[id], 0]
	return {p = p, w = [phase, turn, maxf(0, r(CHOOSE - pt if phase == 0 else 0.0, 10)), maxi(ROUNDS, turn + 1)] + values}

func done() -> bool:
	return ms >= duration or phase == 2

func scores() -> Dictionary:
	return total.duplicate()
