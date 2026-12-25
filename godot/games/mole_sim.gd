class_name MoleSim
extends Rt
## Maulwurf-Jagd, Regeln wie src/minigames/rt/moleSim.ts: Oben sammeln die Maulwürfe Konfetti, der Hammer haut mit kurzer Vorwarnung zu.

const GAP := 2.3
const WINDUP := 0.46
const RECOVER := 0.3
const TRAVEL := 0.35
const POP := 0.12
const STUN := 2.2
const RATE := 3.0
const LOSS := 4.0
const GOAL := 48

var ham_id := 0
var goal := 0
## Maulwürfe: st 0 = unten, 1 = oben, 2 = benommen, 3 = unterwegs
var moles: Array = []
## Hammer: st 0 = bereit, 1 = holt aus, 2 = erholt sich
var ham := {hole = 4, st = 0, timer = 0.0, hits = 0, seq = -1, slam = 0.0, think = 1.0}
var total := 0.0
var won := false

static func hole(i: int) -> Vector2:
	return Vector2(i % 3 - 1, i / 3 - 1) * GAP

func fixed() -> Array:
	return ["ham_id", "goal"]

func start() -> void:
	ham_id = teams[0][0]
	for id: int in ids.slice(1):
		var i := moles.size()
		var h: int = [0, 2, 6, 8, 4][i % 5]
		moles.append({id = id, hole = h, st = 0, timer = 0.0, pts = 0.0, want = h, think = 0.6 + i * 0.2})
	goal = GOAL * moles.size()

func _taken(h: int, me: Dictionary) -> bool:
	return moles.any(func(m: Dictionary) -> bool: return m.id != me.id and (m.hole == h or (m.st == 3 and m.want == h)))

func _move(m: Dictionary, own: bool) -> void:
	var free := range(9).filter(func(h: int) -> bool: return (not own or h != m.hole) and h != ham.hole and not _taken(h, m))
	if free.size():
		m.want = rng.pick(free)

func _bot_mole(m: Dictionary, dt: float) -> void:
	var react: float = by(m.id, 0.55, 0.36, 0.24)
	m.think -= dt
	# Schatten über mir? In ein anderes Loch flüchten (mit Reaktionszeit)
	if ham.st == 1 and ham.hole == m.hole and m.st == 1 and m.want == m.hole:
		if ham.timer < WINDUP - react * 0.6 and rng.chance(by(m.id, 0.3, 0.55, 0.7) * dt * 8):
			m.think = 0.4 + rng.next() * 0.5
			_move(m, true)
		return
	if m.think > 0:
		return
	m.think = react + rng.next() * 0.6
	if rng.chance(0.6 if m.hole == ham.hole else 0.12):
		_move(m, false)

func _bot_ham(dt: float) -> int:
	ham.think -= dt
	if ham.st != 0 or ham.think > 0:
		return -1
	ham.think = by(ham_id, 0.55, 0.36, 0.24) * (0.5 + rng.next())
	var up := moles.filter(func(m: Dictionary) -> bool: return m.st == 1)
	if up.is_empty():
		return rng.whole(0, 8) if rng.chance(0.3) else -1
	var h: int = rng.pick(up).hole
	if rng.chance(by(ham_id, 0.6, 0.8, 0.95)):
		return h
	return rng.pick([h - 1, h + 1, h - 3, h + 3].filter(func(q: int) -> bool: return q >= 0 and q <= 8))

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	var swing := -1
	if bots.has(ham_id):
		swing = _bot_ham(dt)
	elif inp[ham_id][2]:
		var seq := int(r(inp[ham_id][1] * 100))
		var h := int(r(inp[ham_id][0] * 10)) - 1
		if seq != ham.seq and h >= 0 and h <= 8 and ham.st == 0:
			ham.seq = seq
			swing = h
	ham.slam = maxf(0, ham.slam - dt)
	if ham.st == 0 and swing >= 0:
		ham.hole = swing
		ham.st = 1
		ham.timer = WINDUP
	elif ham.st == 1:
		ham.timer -= dt
		if ham.timer <= 0:
			# Zack!
			ham.slam = 0.25
			for m: Dictionary in moles:
				if m.hole == ham.hole and (m.st == 1 or (m.st == 0 and m.timer > 0)):
					m.st = 2
					m.timer = STUN
					m.pts = maxf(0, m.pts - LOSS)
					ham.hits += 1
			ham.st = 2
			ham.timer = RECOVER
	elif ham.st == 2:
		ham.timer -= dt
		if ham.timer <= 0:
			ham.st = 0
	for m: Dictionary in moles:
		if bots.has(m.id):
			_bot_mole(m, dt)
		else:
			var h := int(r(inp[m.id][0] * 10)) - 1
			if h >= 0 and h <= 8:
				m.want = h
		if m.st >= 2:
			m.timer -= dt
			if m.timer <= 0:
				if m.st == 3:
					m.hole = m.want
				m.st = 0
				m.timer = 0.0
		elif m.want != m.hole and not _taken(m.want, m):
			m.st = 3
			m.timer = TRAVEL
		else:
			if m.st == 0:
				# Kurz hochkommen, dann oben
				m.timer += dt
				if m.timer >= POP:
					m.st = 1
					m.timer = 0.0
			if m.st == 1 and ms > 1000:
				m.pts += RATE * dt
	total = 0.0
	for m: Dictionary in moles:
		total += m.pts
	if total >= goal:
		won = true

func snap() -> Dictionary:
	var h := hole(ham.hole)
	var p := {ham_id: [h.x, h.y, ham.hits, ham.st, r2(1 - ham.timer / WINDUP if ham.st == 1 else 1.0 if ham.slam > 0 else 0.0)]}
	for m: Dictionary in moles:
		var q := hole(m.want if m.st == 3 else m.hole)
		p[m.id] = [q.x, q.y, m.hole, m.st, r2(m.pts)]
	return {p = p, w = [r2(minf(total, goal)), goal, ham.hits, ham.hole, 1 if ham.slam > 0 else 0]}

func done() -> bool:
	return won or ms >= duration

func scores() -> Dictionary:
	var out := {ham_id: (1000 if won else 2000) + mini(999, ham.hits)}
	for m: Dictionary in moles:
		out[m.id] = (3000 if won else 0) + minf(999, r(m.pts))
	return out
