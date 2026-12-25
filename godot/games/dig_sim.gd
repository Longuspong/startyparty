class_name DigSim
extends Rt
## Buddel-Duell, Regeln wie src/minigames/rt/digSim.ts: Jedes Loch zeigt, wie viele Schritte es bis zum Schatz sind. Wer zuerst zwei hat, gewinnt.

const COLS := 5
const ROWS := 7
const N := COLS * ROWS
const NEED := 2
const THINK := 8.0
const LOOK := 0.8
const FOUND := 2.6
enum {PICK, LOOKS, FOUNDS, OVER}

var wins := [0, 0]
## Feld -> Schritte bis zum Schatz, Feld -> wer dort grub
var dug := {}
var dug_by := {}
var chest := 0
var turn := 0
var seq := 0
var beach := 0
var pt := 0.0
var phase := PICK
var last := -1
var who := -1
var bot_at := 1.5

func rate() -> int:
	return 30

static func steps_to(a: int, b: int) -> int:
	return absi(a % COLS - b % COLS) + absi(a / COLS - b / COLS)

func start() -> void:
	chest = rng.whole(0, N - 1)
	turn = rng.whole(0, 1)

func _go(p: int) -> void:
	phase = p
	pt = 0.0

func _free() -> Array:
	return range(N).filter(func(i: int) -> bool: return not dug.has(i))

func _bot() -> int:
	var id: int = ids[turn]
	var all := _free()
	# Felder, die zu allen bisherigen Zahlen passen
	var fit := all.filter(func(c: int) -> bool: return dug.keys().all(func(d: int) -> bool: return steps_to(c, d) == dug[d]))
	# Schwache Bots graben manchmal einfach irgendwo
	if rng.chance(by(id, 0.45, 0.14, 0.0)):
		return rng.pick(fit if fit.size() and rng.chance(0.4) else all)
	if diffs.get(id, "medium") != "hard" or fit.size() > 20:
		return rng.pick(fit if fit.size() else all)
	# Starke Bots wägen ab: selbst treffen, aber dem anderen möglichst wenig verraten
	var best := -1
	var most := -INF
	for c: int in all:
		var groups := {}
		for f: int in fit:
			if f != c:
				groups[steps_to(f, c)] = true
		var v := (1.0 if c in fit else 0.0) - 0.9 * groups.size() + rng.next() * 0.01
		if v > most:
			most = v
			best = c
	return best

func _dig(c: int) -> void:
	seq += 1
	last = c
	who = turn
	dug[c] = steps_to(c, chest)
	dug_by[c] = turn
	if c == chest:
		wins[turn] += 1
	_go(FOUNDS if c == chest else LOOKS)

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if phase == OVER:
		return
	ms += dt * 1000
	pt += dt
	if phase == PICK:
		var id: int = ids[turn]
		if bots.has(id):
			if pt >= bot_at:
				_dig(_bot())
			return
		var c := int(r(inp[id][0] * 50)) - 1
		if inp[id][2] and int(r(inp[id][1] * 100)) == seq % 50 and c >= 0 and c < N and not dug.has(c):
			_dig(c)
		elif pt >= THINK:
			_dig(rng.pick(_free()))
	elif phase == LOOKS and pt >= LOOK:
		turn = 1 - turn
		bot_at = 0.8 + rng.next() * 1.1
		_go(PICK)
	elif phase == FOUNDS and pt >= FOUND:
		if wins[who] >= NEED:
			_go(OVER)
			return
		# Neuer Schatz, neuer Strand. Wer eben leer ausging, fängt an
		turn = 1 - who
		dug = {}
		dug_by = {}
		chest = rng.whole(0, N - 1)
		beach += 1
		last = -1
		who = -1
		bot_at = 1.4
		_go(PICK)

## w: Zustand, wer dran ist, Zugnummer, Restzeit, letztes Feld, wer dort grub, Schatzfeld (nur wenn gefunden), Runde,
## dann je Feld: -1 = unberührt, sonst Schritte bis zum Schatz, + 20, wenn Spieler 1 dort gegraben hat
func snap() -> Dictionary:
	var p := {}
	for i in 2:
		p[ids[i]] = [wins[i], 0, 0, 1 if i == turn else 0, 0]
	var w := [phase, turn, seq, maxf(0, r(THINK - pt, 10)) if phase == PICK else 0.0, last, who, last if phase >= FOUNDS else -1, beach]
	for c in N:
		w.append(dug[c] + dug_by[c] * 20 if dug.has(c) else -1)
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration or phase == OVER

func scores() -> Dictionary:
	return {ids[0]: wins[0], ids[1]: wins[1]}
