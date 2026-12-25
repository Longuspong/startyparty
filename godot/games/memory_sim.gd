class_name MemorySim
extends Rt
## Memory, Regeln wie src/minigames/rt/memorySim.ts: Neun Paare. Wer eins findet, darf gleich noch einmal.

const COLS := 3
const ROWS := 6
const PAIRS := 9
const THINK := 7.0
const MISS := 1.3
const MATCH := 0.9
## Zustand: erste Karte wählen, zweite wählen, falsches Paar, richtiges Paar, Schluss
enum {FIRST, SECOND, WRONG, RIGHT, OVER}

var deck: Array = []
var own: Array = []
var pairs := [0, 0]
var pt := 0.0
var turn := 0
var seq := 0
var phase := FIRST
var a := -1
var b := -1
## Was ein Bot sich gemerkt hat: Karte -> Motiv
var mind := [{}, {}]
var bot_at := 1.2

func rate() -> int:
	return 30
func fixed() -> Array:
	return ["deck"]

func start() -> void:
	deck = rng.shuffle(range(PAIRS * 2).map(func(i: int) -> int: return i / 2))
	own.resize(PAIRS * 2)
	own.fill(-1)
	turn = rng.whole(0, 1)

func _go(p: int) -> void:
	phase = p
	pt = 0.0
	bot_at = 0.55 + rng.next() * 0.7

func _open(c: int) -> void:
	seq += 1
	for i in 2:
		if rng.chance(by(ids[i], 0.42, 0.66, 0.9)):
			mind[i][c] = deck[c]
	if phase == FIRST:
		a = c
		_go(SECOND)
		return
	b = c
	if deck[a] == deck[b]:
		own[a] = turn
		own[b] = turn
		pairs[turn] += 1
		_go(RIGHT)
	else:
		_go(WRONG)

func _bot() -> int:
	var know: Dictionary = mind[turn]
	var all := range(deck.size()).filter(func(i: int) -> bool: return own[i] < 0 and i != a)
	if phase == SECOND:
		for i: int in all:
			if know.get(i, -1) == deck[a]:
				return i
	else:
		for i: int in all:
			if know.has(i) and all.any(func(j: int) -> bool: return j != i and know.get(j, -1) == know[i]):
				return i
	var fresh := all.filter(func(i: int) -> bool: return not know.has(i))
	return rng.pick(fresh if fresh.size() else all)

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if phase == OVER:
		return
	ms += dt * 1000
	pt += dt
	if phase <= SECOND:
		var id: int = ids[turn]
		if bots.has(id):
			if pt >= bot_at:
				_open(_bot())
			return
		var c := int(r(inp[id][0] * 25)) - 1
		if inp[id][2] and int(r(inp[id][1] * 100)) == seq % 50 and c >= 0 and c < deck.size() and own[c] < 0 and c != a:
			_open(c)
		elif pt >= THINK:
			# Zu lange überlegt: Der andere ist dran
			seq += 1
			a = -1
			b = -1
			turn = 1 - turn
			_go(FIRST)
		return
	if pt < (MATCH if phase == RIGHT else MISS):
		return
	if phase == WRONG:
		turn = 1 - turn
	# Nach jedem Zug vergisst ein Bot auch mal etwas
	for i in 2:
		for k: int in mind[i].keys():
			if rng.chance(by(ids[i], 0.12, 0.05, 0.015)):
				mind[i].erase(k)
	a = -1
	b = -1
	_go(OVER if pairs[0] + pairs[1] == PAIRS else FIRST)

## w: Zustand, wer dran ist, Züge, Restzeit, die offenen Karten, dann je Karte: -1 = verdeckt, 0–8 = offen, ab 20 = gehört Spieler 0, ab 40 = Spieler 1
func snap() -> Dictionary:
	var p := {}
	for i in 2:
		p[ids[i]] = [pairs[i], 0, 0, 1 if i == turn else 0, 0]
	var w := [phase, turn, seq, maxf(0, r(THINK - pt, 10)) if phase <= SECOND else 0.0, a, b]
	for i in deck.size():
		w.append(20 + own[i] * 20 + deck[i] if own[i] >= 0 else deck[i] if i == a or i == b else -1)
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration or phase == OVER

func scores() -> Dictionary:
	return {ids[0]: pairs[0], ids[1]: pairs[1]}
