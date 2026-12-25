class_name StatueSim
extends Rt
## Ochs am Berg, Regeln wie src/minigames/rt/statueSim.ts: Schleichen, solange der Ochs wegschaut. Wer sich dann noch bewegt, muss zurück.

const DIST := 19.2
const MORE := 0.9
const SPEED := 1.6
const ACC := 3.6
const BRAKE := 6.0
const STILL := 0.12
const TURN := 0.75
const LOOK := 1.1
const BACK := 0.35
const REST := 0.8
const FEINT := 0.38
const STUN := 1.0
const REVEAL := 0.9
## Der Ochs: Rücken zu uns, dreht sich um, schaut, dreht sich zurück, täuscht an
enum {AWAY, TURNS, LOOKS, BACKS, FEINTS}

var ox_id := 0
var dist := 0.0
var rs: Array = []
var ox := {st = 0, k = 0.0, rest = 1.0, seq = 0, caught = 0, think = 1.6}
## 0 = läuft, 1 = Ochs gewinnt, 2 = Läufer gewinnen
var over := 0
var end := 0.0
var first := 0

func fixed() -> Array:
	return ["ox_id", "dist"]

func start() -> void:
	ox_id = teams[0][0]
	for id: int in ids.slice(1):
		rs.append({id = id, d = 0.0, best = 0.0, v = 0.0, stun = 0.0, falls = 0, hold = false, lag = 0.0, seen = false, wait = 0.2 + rng.next() * 0.5})
	dist = DIST + MORE * (rs.size() - 1)

func _bot_ox(dt: float) -> int:
	ox.think -= dt
	if ox.st != 0 or ox.rest > 0 or ox.think > 0:
		return 0
	var near := 0.0
	for q: Dictionary in rs:
		near = maxf(near, q.d / dist)
	# Je näher jemand ist, desto hektischer wird er
	ox.think = by(ox_id, 1.3, 1.0, 0.75) * (0.4 + rng.next()) * (1.15 - near * 0.7)
	return 2 if rng.chance(by(ox_id, 0.15, 0.26, 0.34)) else 1

func _bot(q: Dictionary, dt: float) -> void:
	# Merkt jede Bewegung des Ochsen erst nach einer Schrecksekunde
	var danger: bool = ox.st in [TURNS, LOOKS, FEINTS]
	if danger != q.seen:
		q.lag -= dt
		if q.lag <= 0:
			q.seen = danger
			if danger:
				q.lag = 0.2 + rng.next() * 0.35
			else:
				q.lag = maxf(0.12, rng.gauss(by(q.id, 0.46, 0.45, 0.44), by(q.id, 0.14, 0.12, 0.115)))
				q.wait = 0.0
	q.wait -= dt
	# Vorsichtige laufen in kurzen Stücken: Dann stehen sie schneller
	if q.seen:
		q.hold = false
	elif q.wait <= 0:
		q.hold = not q.hold or q.d > dist * 0.85
		q.wait = 0.7 + rng.next() * 0.8 if q.hold else by(q.id, 0.4, 0.3, 0.2) * rng.next()

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	if over:
		end -= dt
		return
	var act := 0
	if bots.has(ox_id):
		act = _bot_ox(dt)
	elif inp[ox_id][2]:
		var seq := int(r(inp[ox_id][1] * 100))
		if seq != ox.seq:
			# Zu früh gedrückt: merken, bis er darf
			if ox.st == 0 and ox.rest <= 0:
				ox.seq = seq
				act = 2 if inp[ox_id][0] < 0 else 1
			elif (ox.rest > 0.35 if ox.st == 0 else ox.st != BACKS):
				ox.seq = seq
	if ox.st == 0:
		ox.rest -= dt
		if act:
			ox.st = TURNS if act == 1 else FEINTS
			ox.k = 0.0
	else:
		ox.k += dt / [1.0, TURN, LOOK, BACK, FEINT * 2][ox.st]
		if ox.k >= 1:
			ox.k = 0.0
			ox.rest = 0.45 if ox.st == FEINTS else REST
			ox.st = LOOKS if ox.st == TURNS else BACKS if ox.st == LOOKS else AWAY
	for q: Dictionary in rs:
		if q.stun > 0:
			q.stun -= dt
			q.v = 0.0
			q.d = 0.0 if q.stun <= 0 else maxf(0, q.d - dt * dist * 2.2)
			q.hold = false
			continue
		if bots.has(q.id):
			_bot(q, dt)
		else:
			q.hold = inp[q.id][2]
		q.v = minf(SPEED, q.v + ACC * dt) if q.hold else maxf(0, q.v - BRAKE * dt)
		q.d = minf(dist, q.d + q.v * dt)
		q.best = maxf(q.best, q.d)
		if ox.st == LOOKS and q.v > STILL:
			q.stun = STUN
			q.falls += 1
			ox.caught += 1
		elif q.d >= dist and not over:
			over = 2
			first = q.id
	if not over and ms >= duration:
		over = 1
	if over:
		end = REVEAL

func snap() -> Dictionary:
	var p := {ox_id: [ox.st, r2(ox.k), 0, ox.st, ox.caught]}
	var at := -1
	for i in rs.size():
		var q: Dictionary = rs[i]
		p[q.id] = [r(q.d / dist, 1000), r2(q.v), q.falls, 2 if q.stun > 0 else 1 if q.v > STILL else 0, r(q.best / dist, 1000)]
		if q.id == first and first:
			at = i
	return {p = p, w = [over, ox.st, r2(ox.k), r2(maxf(0, ox.rest)), at]}

func done() -> bool:
	return over > 0 and end <= 0

func scores() -> Dictionary:
	var out := {ox_id: (1000 if over == 2 else 2000) + mini(999, ox.caught)}
	for q: Dictionary in rs:
		out[q.id] = 3999.0 if first and q.id == first else (3000 if over == 2 else 0) + r(q.best / dist * 100)
	return out
