class_name CurlingSim
extends Rt
## Eisstock, Regeln wie src/minigames/rt/curlingSim.ts: Alle schießen reihum, gezählt wird, wenn alle Steine liegen. Wer hinten liegt, schießt zuletzt.

const W := 2.4
const L := 7.0
const R := 0.34
const START_Z := 6.2
const HOG_Z := 1.8
const TARGET_Z := -3.9
const RINGS := [[0.5, 5], [1.05, 3], [1.6, 2], [2.15, 1]]
const BOUNCE := 0.35
const DEC := 2.2
const TOP := 8.6
const MAX_ANG := 1.1
const MIN_POW := 0.12
const AIM := 15.0
const PAUSE := 0.7
const END := 2.2
enum {WAIT, ICE, GONE}

var team_of: Array = []
var first: Array = []
var rounds := 2
## Steine: owner (Platz in ids, -1 = noch offen), x, z, vx, vz, st
var stones: Array = []
var turn := 0
## 0 = zielen, 1 = Steine rutschen, 2 = kurze Pause, 3 = Schluss
var phase := 0
var pt := 0.0
var hits := 0
var aim := [0.0, 0.0]
## Erst wenn in diesem Zug einmal „nicht losgelassen“ ankam, zählt das Loslassen
var armed := false
var plan := {}

func fixed() -> Array:
	return ["team_of", "rounds"]

static func points_at(x: float, z: float) -> int:
	var d := hyp(x, z - TARGET_Z)
	for q: Array in RINGS:
		if d <= q[0]:
			return q[1]
	return 0

## Punkte, dahinter als Nachkommastellen der beste Abstand zur Mitte (entscheidet bei Gleichstand)
static func score(points_: int, dist: float) -> float:
	return float(points_) if dist < 0 else r(points_ + (999 - minf(998, r(dist * 100))) / 1000, 1000)

func start() -> void:
	for id: int in ids:
		for k in teams.size():
			if id in teams[k]:
				team_of.append(k)
	first = rng.shuffle(range(ids.size()))
	rounds = 3 if ids.size() <= 2 else 2
	for k in ids.size() * rounds:
		stones.append({owner = first[k] if k < first.size() else -1, x = 0.0, z = START_Z, vx = 0.0, vz = 0.0, st = WAIT})

static func _moves(s: Dictionary) -> bool:
	return s.st == ICE and (s.vx != 0 or s.vz != 0)

static func slide(list: Array, dt: float, sub := 6) -> int:
	var h := dt / sub
	var n := 0
	var on := list.filter(func(s: Dictionary) -> bool: return s.st == ICE)
	for k in sub:
		for s: Dictionary in on:
			if s.vx == 0 and s.vz == 0:
				continue
			var v := hyp(s.vx, s.vz)
			var nv := v - DEC * h
			if nv <= 0:
				s.vx = 0.0
				s.vz = 0.0
				continue
			s.vx *= nv / v
			s.vz *= nv / v
			s.x += s.vx * h
			s.z += s.vz * h
			if absf(s.x) > W - R:
				s.x = signf(s.x) * (W - R)
				s.vx *= -0.5
			# Vorne und hinten schluckt die Bande viel Schwung
			if absf(s.z) > L - R:
				s.z = signf(s.z) * (L - R)
				s.vz *= -0.35
		for i in on.size():
			var a: Dictionary = on[i]
			var am: bool = a.vx != 0 or a.vz != 0
			for j in range(i + 1, on.size()):
				var b: Dictionary = on[j]
				if not am and b.vx == 0 and b.vz == 0:
					continue
				var dx: float = b.x - a.x
				var dz: float = b.z - a.z
				if absf(dx) >= R * 2 or absf(dz) >= R * 2:
					continue
				var d := hyp(dx, dz)
				if d >= R * 2 or d == 0:
					continue
				var nx := dx / d
				var nz := dz / d
				var over := (R * 2 - d) / 2
				a.x -= nx * over
				a.z -= nz * over
				b.x += nx * over
				b.z += nz * over
				var vr: float = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz
				if vr >= 0:
					continue
				var p := -(1 + BOUNCE) * vr / 2
				a.vx -= p * nx
				a.vz -= p * nz
				b.vx += p * nx
				b.vz += p * nz
				am = true
				if vr < -0.25:
					n += 1
	return n

func points(o: int, list := stones) -> int:
	var n := 0
	for s: Dictionary in list:
		if s.owner == o and s.st == ICE:
			n += points_at(s.x, s.z)
	return n

func nearest(o: int, list := stones) -> float:
	var d := -1.0
	for s: Dictionary in list:
		if s.owner == o and s.st == ICE:
			var q := hyp(s.x, s.z - TARGET_Z)
			d = q if d < 0 else minf(d, q)
	return d

static func _clear(list: Array) -> void:
	for s: Dictionary in list:
		if s.st == ICE and s.z > HOG_Z:
			s.st = GONE

static func _launch(s: Dictionary, ang: float, pow_: float) -> void:
	s.st = ICE
	s.x = 0.0
	s.z = START_Z
	s.vx = sin(ang) * pow_ * TOP
	s.vz = -cos(ang) * pow_ * TOP

## Wie gut wäre dieser Schuss für den Spieler?
func _judge(me: int, ang: float, pow_: float) -> float:
	var c := stones.duplicate(true)
	_launch(c[turn], ang, pow_)
	for k in 200:
		if not c.any(_moves):
			break
		slide(c, 1 / 30.0, 3)
	_clear(c)
	var mine := 0.0
	var foe := 0.0
	for o in ids.size():
		var d := nearest(o, c)
		var p := points(o, c) + 0.3 / (1 + (9.0 if d < 0 else d))
		if team_of[o] == team_of[me]:
			mine += p
		else:
			foe = maxf(foe, p)
	return mine - foe * 0.7

func _bot(o: int) -> void:
	var id: int = ids[o]
	var tries: int = by(id, 5, 14, 30)
	var straight := sqrt(2 * DEC * (START_Z - TARGET_Z)) / TOP
	if plan.is_empty():
		var wob := [rng.gauss(0, by(id, 0.06, 0.032, 0.014)), rng.gauss(0, by(id, 0.06, 0.034, 0.016))]
		plan = {left = tries, best = -INF, ang = 0.0, pow = straight, wob = wob}
	# Je Schritt nur ein Versuch, sonst ruckelt es
	if plan.left > 0:
		var foes := stones.filter(func(s: Dictionary) -> bool: return s.st == ICE and team_of[s.owner] != team_of[o] and points_at(s.x, s.z) > 0)
		var ang := 0.0
		var pw := straight
		if plan.left != tries:
			if foes.size() and rng.chance(0.5):
				var f: Dictionary = rng.pick(foes)
				ang = atan2(f.x, START_Z - f.z) + rng.gauss(0, 0.03)
				pw = minf(1, straight * (1 + rng.next() * 0.5))
			else:
				var a := rng.next() * TAU
				var q := sqrt(rng.next()) * 1.2
				var z := START_Z - TARGET_Z + sin(a) * q
				ang = atan2(cos(a) * q, z)
				pw = sqrt(2 * DEC * hyp(cos(a) * q, z)) / TOP
		var v := _judge(o, ang, pw)
		if v > plan.best:
			plan.best = v
			plan.ang = ang
			plan.pow = pw
		plan.left -= 1
	var ang: float = plan.ang + plan.wob[0]
	var pw: float = clampf(plan.pow + plan.wob[1], MIN_POW, 1)
	var k := clampf((pt - 0.6) / 0.9, 0, 1)
	aim = [sin(ang) * pw * k, cos(ang) * pw * k]
	if pt > 1.8 and plan.left <= 0:
		_shoot(ang, pw)

func _shoot(ang: float, pw: float) -> void:
	_launch(stones[turn], ang, pw)
	phase = 1
	pt = 0.0
	aim = [0.0, 0.0]

## Neue Runde: Wer vorne liegt, schießt zuerst, wer hinten liegt, hat den wertvollen letzten Schuss
func _next() -> void:
	turn += 1
	if turn < stones.size() and turn % ids.size() == 0:
		var list := []
		for k in first.size():
			var o: int = first[-1 - k]
			list.append([-score(points(o), nearest(o)), k, o])
		list.sort()
		for k in list.size():
			stones[turn + k].owner = list[k][2]
	pt = 0.0
	armed = false
	plan = {}
	phase = 3 if turn >= stones.size() else 0

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	ms += dt * 1000
	pt += dt
	if phase == 0:
		var o: int = stones[turn].owner
		var id: int = ids[o]
		if bots.has(id):
			_bot(o)
			return
		plan = {}
		var i: Array = inp[id]
		if not i[2]:
			armed = true
			aim = [i[0], i[1]]
		var pw := minf(1, hyp(i[0], i[1]))
		if i[2] and armed and pw >= MIN_POW:
			_shoot(clampf(atan2(i[0], i[1]), -MAX_ANG, MAX_ANG), pw)
		elif pt >= AIM:
			# Zeit um: Der Stein ist verloren
			stones[turn].st = GONE
			aim = [0.0, 0.0]
			phase = 2
			pt = 0.0
	elif phase == 1:
		hits += slide(stones, dt)
		if not stones.any(_moves):
			_clear(stones)
			phase = 2
			pt = 0.0
	elif phase == 2 and pt >= PAUSE:
		_next()

## p: Punkte, übrige Steine. w: Zustand, Stein dran, Restzeit, Zielen x, y, Zusammenstöße, dann je Stein: wem, x, z, Zustand
func snap() -> Dictionary:
	var p := {}
	for o in ids.size():
		var used := 0
		for k in stones.size():
			if stones[k].owner == o and (k < turn or stones[k].st != WAIT):
				used += 1
		p[ids[o]] = [points(o), rounds - used, 0, 0, 0]
	var w := [phase, mini(turn, stones.size() - 1), r2(AIM - pt if phase == 0 else 0.0), r2(aim[0]), r2(aim[1]), hits]
	for s: Dictionary in stones:
		w.append_array([s.owner, r2(s.x), r2(s.z), s.st])
	return {p = p, w = w}

func done() -> bool:
	return ms >= duration or (phase == 3 and pt >= END)

func scores() -> Dictionary:
	var out := {}
	for o in ids.size():
		out[ids[o]] = score(points(o), nearest(o))
	return out
