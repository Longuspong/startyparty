class_name FoamSim
extends Rt
## Schaumstoff-Duell, Regeln wie src/minigames/rt/foamSim.ts: Stich schlägt offene Deckung, Abwehr schlägt Stich, Finte schlägt Abwehr.

const STEPS := 4
const NEED := 2
const WIND := 0.3
const GRACE := 0.08
const GUARD := 0.3
const FALL := 1.9
const GOLDEN := 12000.0
enum {IDLE, WINDS, RESTS, GUARDS, OPEN, HURT, STUN, FALLS, WINS, FAKE}
## So lange dauert ein Zustand, danach steht man wieder bereit
const LAST := {OPEN: 0.75, RESTS: 0.42, HURT: 0.4, STUN: 0.7, FAKE: 0.1}

var f: Array = []
## Stand in Schritten, positiv = Spieler 0 vorn
var pos := 0
var dunks := [0, 0]
## Sieger des laufenden Durchgangs, solange der andere im Wasser liegt
var over := -1
var end := false
var over_t := 0.0
## Letztes Ereignis: 1 Treffer, 2 Abwehr, 3 Zusammenprall, 4 Volltreffer, dazu die Nummer und wer es war
var ev := 0
var ev_seq := 0
var ev_who := 0

func start() -> void:
	# Die Spielzeit aus spiele.json enthält die Verlängerung
	duration -= GOLDEN
	for id: int in ids:
		f.append({st = IDLE, t = 0.0, seen = 0, want = 0, want_t = 0.0, next = 0.8 + rng.next(), react = -1.0, fake = 0.0, hit = -1.0, saw = -1, cut = 9.0, lures = 0.3, guards = 0.4})

func _go(i: int, st: int) -> void:
	f[i].st = st
	f[i].t = 0.0

func _event(k: int, who: int) -> void:
	ev = k
	if who >= 0:
		ev_who = who
	ev_seq += 1

## Schiebt i um n Schritte nach hinten
func _push(i: int, n: int) -> void:
	pos = clampi(pos + (n if i else -n), -STEPS, STEPS)
	if absi(pos) < STEPS:
		return
	over = 0 if pos > 0 else 1
	over_t = 0.0
	dunks[over] += 1
	_go(1 - over, FALLS)
	_go(over, WINS)

func _act(i: int, stab: bool) -> bool:
	if f[i].st == IDLE:
		_go(i, WINDS if stab else GUARDS)
	elif not stab and f[i].st == WINDS:
		_go(i, FAKE)
		f[i].cut = 0.0
	else:
		return false
	return true

func _bot(i: int, dt: float) -> void:
	var me: Dictionary = f[i]
	var ot: Dictionary = f[1 - i]
	var id: int = ids[i]
	me.next -= dt
	# Etwas Neues beim anderen: einmal entscheiden, was man tut, und wie lange man dafür braucht
	if ot.st != me.saw:
		var was: int = me.saw
		me.saw = ot.st
		if ot.st == WINDS:
			# Wer oft antäuscht, dem glaubt man weniger
			me.react = maxf(0.08, rng.gauss(by(id, 0.4, 0.36, 0.31), by(id, 0.09, 0.07, 0.05))) if rng.chance(by(id, 0.3, 0.52, 0.76) * (1.15 - me.lures * 0.75)) else -1.0
		if was == WINDS:
			me.lures += ((1 if ot.st == FAKE else 0) - me.lures) * 0.3
		if ot.st == GUARDS and (me.st == WINDS or me.cut < 0.4):
			me.guards += (1 - me.guards) * 0.3
		# Deckung daneben oder ins Taumeln gebracht: gleich zustechen
		if ot.st == GUARDS or ot.st == STUN:
			me.hit = maxf(0.06, rng.gauss(by(id, 0.38, 0.33, 0.24), 0.06)) if rng.chance(by(id, 0.2, 0.45, 0.8)) else -1.0
	if me.react >= 0:
		me.react -= dt
		# Eine Finte erkennt man erst mit etwas Verzögerung: Bis dahin fällt man darauf herein
		if me.react < 0 and (ot.st == WINDS or ot.cut < by(id, 0.26, 0.19, 0.12)):
			_act(i, false)
			return
	if me.st == WINDS and me.fake > 0 and me.t > me.fake:
		_act(i, false)
		me.next = 0.35 + rng.next() * 0.5
		return
	if me.hit >= 0:
		me.hit -= dt
		if me.hit < 0:
			if _act(i, true):
				me.fake = 0.0
				return
			# Noch nicht bereit: gleich noch einmal versuchen, solange es sich lohnt
			if ot.st in [GUARDS, OPEN, STUN]:
				me.hit = 0.0
	if me.st != IDLE or me.next > 0 or me.react >= 0:
		return
	_act(i, true)
	# Wer viel abwehrt, wird öfter mit einer Finte gelockt
	me.fake = 0.15 + rng.next() * 0.1 if rng.chance(by(id, 0.06, 0.16, 0.22) + me.guards * by(id, 0.0, 0.25, 0.4)) else 0.0
	me.guards *= 0.96
	me.next = by(id, 2.2, 1.75, 1.1) * (0.35 + rng.next() * 1.2)

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	if end:
		return
	for k: Dictionary in f:
		if over >= 0:
			k.t += dt
	if over >= 0:
		over_t += dt
		if over_t < FALL:
			return
		if dunks[over] >= NEED:
			end = true
			return
		# Raus aus dem Wasser, zurück in die Mitte
		over = -1
		pos = 0
		for i in 2:
			_go(i, IDLE)
			f[i].next = 0.9 + rng.next()
			f[i].react = -1.0
			f[i].hit = -1.0
			f[i].want = 0
	for k: Dictionary in f:
		k.t += dt
		k.cut += dt
	for i in 2:
		var me: Dictionary = f[i]
		if bots.has(ids[i]):
			_bot(i, dt)
			continue
		var q: Array = inp[ids[i]]
		var n := int(r(q[1] * 100))
		if q[2] and n != me.seen:
			me.seen = n
			me.want = 1 if q[0] > 0 else 2
			me.want_t = 0.22
		# Ein etwas zu früher Druck gilt noch, sobald man wieder kann
		if me.want:
			if _act(i, me.want == 1):
				me.want = 0
			else:
				me.want_t -= dt
				if me.want_t <= 0:
					me.want = 0
	# Stiche kommen an
	var land := [0, 1].filter(func(i: int) -> bool: return f[i].st == WINDS and f[i].t >= WIND + GRACE)
	if land.size() == 2:
		_event(3, -1)
		_go(0, RESTS)
		_go(1, RESTS)
	elif land.size():
		var i: int = land[0]
		if f[1 - i].st == GUARDS:
			_event(2, 1 - i)
			_go(i, STUN)
			_go(1 - i, IDLE)
		else:
			var full: bool = f[1 - i].st == OPEN
			_event(4 if full else 1, i)
			_go(i, RESTS)
			_go(1 - i, HURT)
			_push(1 - i, 2 if full else 1)
	if over >= 0:
		return
	for i in 2:
		if f[i].st == GUARDS and f[i].t >= GUARD + GRACE:
			_go(i, OPEN)
		elif LAST.has(f[i].st) and f[i].t >= LAST[f[i].st]:
			_go(i, IDLE)
	# Zeit um: Steht es ganz gleich, entscheidet der nächste Treffer
	if ms >= duration and (dunks[0] != dunks[1] or pos != 0):
		end = true

func snap() -> Dictionary:
	var p := {}
	for i in 2:
		p[ids[i]] = [f[i].st, r2(f[i].t), 0, i, dunks[i]]
	return {p = p, w = [pos, over, ev, ev_seq, ev_who]}

func done() -> bool:
	return end or ms >= duration + GOLDEN

## 20 je Bad des anderen, dazu 10 plus Vorsprung in Schritten (nur, wenn die Zeit ausging)
func scores() -> Dictionary:
	var lead := 0 if over >= 0 else pos
	return {ids[0]: dunks[0] * 20 + 10 + lead, ids[1]: dunks[1] * 20 + 10 - lead}
