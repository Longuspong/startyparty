class_name DigSim
extends Rt
## Buddel-Duell: Jedes Loch zeigt, wie viele Schritte es bis zum Schatz sind. Wer zuerst zwei hat, gewinnt.

const COLS := 5
const ROWS := 7
const N := COLS * ROWS
const NEED := 2
## Für einen Zug ist Zeit zum Überlegen. Erst wer so lange gar nichts macht, setzt einmal aus (gegraben wird nie von allein)
## Wer mehrmals hintereinander aussetzt, ist wohl nicht da und bekommt immer weniger
const PATIENCE := [60.0, 30.0, 10.0]
## So lange vor Schluss läuft die Uhr sichtbar mit
const HURRY := 10.0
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
## Zeit ohne das Überlegen, in ms: Nur sie zählt für die Spieldauer
var spent := 0.0
## So oft hintereinander ausgesetzt
var idle := [0, 0]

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

## Wie Menschen übersehen Bots beim Zug auch mal eine Zahl, leichte öfter als starke
func _bot() -> int:
	var id: int = ids[turn]
	var all := _free()
	if rng.chance(by(id, 0.12, 0.05, 0.0)):
		return rng.pick(all)
	var clues := dug.keys().filter(func(_d: int) -> bool: return rng.chance(by(id, 0.4, 0.6, 0.85)))
	var fit := all.filter(func(c: int) -> bool: return clues.all(func(d: int) -> bool: return steps_to(c, d) == dug[d]))
	return rng.pick(fit if fit.size() else all)

func limit() -> float:
	return PATIENCE[mini(idle[turn], 2)]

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
	if phase != PICK or bots.has(ids[turn]) or idle[turn]:
		spent += dt * 1000
	if phase == PICK:
		var id: int = ids[turn]
		if bots.has(id):
			if pt >= bot_at:
				_dig(_bot())
			return
		var c := int(r(inp[id][0] * 50)) - 1
		if inp[id][2] and int(r(inp[id][1] * 100)) == seq % 50 and c >= 0 and c < N and not dug.has(c):
			idle[turn] = 0
			_dig(c)
		elif pt >= limit():
			idle[turn] += 1
			seq += 1
			turn = 1 - turn
			bot_at = 0.8 + rng.next() * 1.1
			_go(PICK)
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
	var w := [phase, turn, seq, maxf(0, r(limit() - pt, 10)) if phase == PICK else 0.0, last, who, last if phase >= FOUNDS else -1, beach]
	for c in N:
		w.append(dug[c] + dug_by[c] * 20 if dug.has(c) else -1)
	return {p = p, w = w}

func done() -> bool:
	return spent >= duration or phase == OVER

func scores() -> Dictionary:
	return {ids[0]: wins[0], ids[1]: wins[1]}
