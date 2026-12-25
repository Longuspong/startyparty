class_name PaintSim
extends Rt
## Schleuderklecks, Regeln wie src/minigames/rt/paintSim.ts: Farbballons auf die Nägel einer Drehscheibe werfen, am Ende zählt die Fläche.
## Gezielt wird auf eine Stelle der Scheibe, nicht der Wiese. Das Blatt ist ein rundes Raster aus RINGS mal SPOKES Feldern.

const RINGS := 26
const SPOKES := 120
const PLAY := 40000.0
## Drehung (Bogenmaß je Sekunde) ab diesen Zeiten (ms), dazwischen wird weich gewechselt
const TURNS := [[0.0, 0.75], [14000.0, -0.95], [28000.0, 1.25]]
const EASE := 900.0
const WARN := 1600.0
const FLY := 650.0
const RELOAD := 350.0
## Der Ballon ist nach so vielen Sekunden voll, wackelt, und platzt dann in der Hand
const FULL := 1.2
const SHAKY := 2.1
const POP := 3.0
const MESS := 1300.0
const HIT := 0.075
const NAILS := 2
const EXTRA := 3
const BACK := 800.0
const RISE := 260.0
enum {IDLE, HOLD, MESSY}
enum {FLIES, SPLAT, BOING}

var f: Array = []
var tick := 0
var next_id := 0
## Nägel [Nummer, x, y, steht seit (ms)] auf der Scheibe: x nach rechts, y nach oben, 1 = Rand
var nails: Array = []
## Ballons: who, x, y, size, at (Abwurf in ms), st
var balls: Array = []
var due: Array = []
var last := 0.0
## Farbe je Feld (0 = leer), wie weit sie noch läuft, und welche Felder gerade laufen
var cells := PackedByteArray()
var flow := PackedByteArray()
var wet := PackedInt32Array()
## Fläche je Farbe, Ringe weiter außen sind größer
var area := [0, 0, 0, 0, 0]
static var _hash := {}

func rate() -> int:
	return 30
func grain() -> float:
	return 1 / 512.0

## Wie weit sich die Scheibe gedreht hat (Bogenmaß)
static func turn_at(t: float) -> float:
	var a := 0.0
	var was := 0.0
	for q: Array in TURNS + [[PLAY, 0.0]]:
		if q[0] == 0:
			a += q[1] * t / 1000
		else:
			var len_ := 700.0 if q[0] == PLAY else EASE
			var d: float = t - q[0]
			if d > 0:
				a += (q[1] - was) * (d * d / (2 * len_) if d < len_ else d - len_ / 2) / 1000
		was = q[1]
	return a

## So voll ist ein Ballon nach s Sekunden Halten
static func size_of(s: float) -> float:
	return minf(1, s / FULL)
## So weit darf er neben dem Nagel landen
static func reach(size: float) -> float:
	return HIT + 0.075 * size

func start() -> void:
	cells.resize(RINGS * SPOKES)
	flow.resize(RINGS * SPOKES)
	area[0] = RINGS * RINGS * SPOKES
	for id: int in ids:
		f.append({st = IDLE, held = 0.0, free = 0.0, was = false, nail = -1, want = 0.0, wait = 300 + rng.next() * 900})
	for i in NAILS + ids.size():
		_grow(-1000)

func _grow(t: float) -> void:
	var best := [0.5, 0.0]
	var most := -1.0
	# Möglichst weit weg von den anderen
	for k in 14:
		if most >= 0.42:
			break
		var q := sqrt(0.03 + rng.next() * 0.68)
		var a := rng.next() * TAU
		var v := 9.0
		for n: Array in nails:
			v = minf(v, hyp(n[1] - cos(a) * q, n[2] - sin(a) * q))
		if v > most:
			most = v
			best = [cos(a) * q, sin(a) * q]
	nails.append([next_id, best[0], best[1], t])
	next_id += 1

## Fester Zufall je Speiche: Dort läuft die Farbe etwas weiter oder kürzer, das gibt Fransen
static func _wild(n: int) -> float:
	if not _hash.has(n):
		var s := sin(n * 127.1 + 11.7) * 43758.5453
		_hash[n] = s - floorf(s)
	return _hash[n]

func _set_cell(i: int, who: int) -> void:
	var w := 2 * (i / SPOKES) + 1
	area[cells[i]] -= w
	area[who] += w
	cells[i] = who

## Ein runder Klecks (q = Abstand zur Mitte, a = Winkel, b = Halbmesser), der am äußeren Rand weiterläuft
func _blob(q: float, a: float, b: float, who: int, run := 0.0) -> void:
	for k in range(maxi(0, int(ceilf((q - b) * RINGS - 0.5))), mini(RINGS - 1, int(floorf((q + b) * RINGS - 0.5))) + 1):
		var m := (k + 0.5) / RINGS
		var c := (m * m + q * q - b * b) / (2 * m * q)
		if c >= 1:
			continue
		var w := PI if c <= -1 else acos(c)
		for j in range(int(ceilf((a - w) / TAU * SPOKES - 0.5)), int(floorf((a + w) / TAU * SPOKES - 0.5)) + 1):
			var i := k * SPOKES + posmod(j, SPOKES)
			_set_cell(i, who)
			flow[i] = 0
	if not run:
		return
	var w := PI if q <= b else asin(b / q) * 0.95
	for j in range(int(ceilf((a - w) / TAU * SPOKES - 0.5)), int(floorf((a + w) / TAU * SPOKES - 0.5)) + 1):
		var d := (j + 0.5) / SPOKES * TAU - a
		var k := int(floorf((q * cos(d) + sqrt(maxf(0, b * b - pow(q * sin(d), 2)))) * RINGS - 0.5))
		var n := posmod(j, SPOKES)
		if k >= 0 and k < RINGS and cells[k * SPOKES + n] == who:
			flow[k * SPOKES + n] = int(r(run * pow(_wild(n + who * 7), 1.7)))
			wet.append(k * SPOKES + n)

## Ein Ballon platzt: großer Klecks, dazu Spritzer, die die Drehung nach außen und nach hinten zieht
func _splat(q: float, a: float, size: float, who: int, way: float) -> void:
	var b := 0.095 + 0.125 * size
	for i in 4 + int(r(size * 6)):
		var out := b * (1 + rng.next() * 1.1)
		var w := (rng.next() - 0.5) * 2.4
		var x := q + cos(w) * out
		var y := sin(w) * out - way * out * 0.35
		var m := hyp(x, y)
		if m < 0.98:
			_blob(m, a + atan2(y, x), 0.022 + rng.next() * 0.03, who)
	_blob(q, a, b, who, 3 + size * 5)

## Frische Farbe rückt einen Ring nach außen und bleibt dabei etwas hinter der Drehung zurück
func _creep(way: float) -> void:
	if wet.is_empty():
		return
	# Von außen nach innen, sonst liefe manches zweimal
	wet.sort()
	wet.reverse()
	var next := PackedInt32Array()
	for i in wet:
		var n := flow[i]
		if not n:
			continue
		flow[i] = 0
		var k := i / SPOKES
		if k == RINGS - 1:
			continue
		var j := i % SPOKES
		var o := (k + 1) * SPOKES + (j if k % 2 else posmod(j - int(signf(way)), SPOKES))
		_set_cell(o, cells[i])
		flow[o] = n - 1
		if n > 1:
			next.append(o)
	wet = next

func _color(x: float, y: float) -> int:
	return cells[mini(RINGS - 1, int(hyp(x, y) * RINGS)) * SPOKES + posmod(int(floorf(atan2(y, x) / TAU * SPOKES)), SPOKES)]

func _nail(id: int) -> Array:
	for q: Array in nails:
		if q[0] == id:
			return q
	return []

## Bot: sucht sich einen Nagel, bläst auf und wirft. Er zielt nie ganz genau
func _bot(i: int) -> Array:
	var me: Dictionary = f[i]
	var id: int = ids[i]
	if me.st == IDLE:
		if ms < me.free + me.wait:
			return [0.0, 0.0, false]
		var most := -1.0
		for q: Array in nails:
			# Lieber dort, wo noch nicht die eigene Farbe liegt, und wo keiner schneller ist
			var v := rng.next() + (0.0 if _color(q[1], q[2]) == i + 1 else 0.5) + hyp(q[1], q[2]) * 0.4
			if balls.any(func(b: Dictionary) -> bool: return b.st == FLIES and hyp(b.x - q[1], b.y - q[2]) < 0.15):
				v -= 2
			if v > most:
				most = v
				me.nail = q[0]
		me.want = by(id, 0.35, 0.6, 0.95) + rng.next() * by(id, 0.7, 0.5, 0.3)
		# Manchmal vergisst er sich beim Aufblasen
		if rng.chance(by(id, 0.07, 0.03, 0.0)):
			me.want = 9.0
		return [0.0, 0.0, true]
	var q := _nail(me.nail)
	if me.held < me.want and q.size():
		return [0.0, 0.0, true]
	me.wait = rng.next() * by(id, 1300, 750, 300)
	if q.is_empty():
		# Jemand war schneller: Er sucht sich gleich den nächsten und bläst weiter
		if nails.is_empty() or me.held > SHAKY:
			var x := rng.next() - 0.5
			return [x, rng.next() - 0.5, false]
		me.nail = rng.pick(nails)[0]
		me.want = me.held + by(id, 0.6, 0.4, 0.25)
		return [0.0, 0.0, true]
	var sd: float = by(id, 0.135, 0.095, 0.06)
	var x: float = q[1] + rng.gauss(0, sd)
	return [x, q[2] + rng.gauss(0, sd), false]

func _off(b: Dictionary) -> float:
	var d := 9.0
	for q: Array in nails:
		d = minf(d, hyp(q[1] - b.x, q[2] - b.y))
	return d

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if ms >= duration:
		return
	ms += dt * 1000
	tick += 1
	var way := signf(turn_at(ms + 20) - turn_at(ms))
	way = way if way else 1.0
	if tick % 2 == 0:
		_creep(way)
	if ms < PLAY:
		# Reihum anfangen, damit niemand immer zuerst dran ist
		for q in ids.size():
			_hand((q + tick) % ids.size(), dt, inp, bots)
	else:
		for me: Dictionary in f:
			me.st = IDLE
			me.held = 0.0
	# Landen zwei im selben Moment, bekommt der den Nagel, der genauer gezielt hat
	var down := balls.filter(func(b: Dictionary) -> bool: return b.st == FLIES and ms >= b.at + FLY)
	if down.size() > 1:
		var list := []
		for k in down.size():
			list.append([_off(down[k]), k])
		list.sort()
		down = list.map(func(q: Array) -> Dictionary: return down[q[1]])
	for b: Dictionary in down:
		var near := reach(b.size)
		var hit := -1
		for k in nails.size():
			var d := hyp(nails[k][1] - b.x, nails[k][2] - b.y)
			if d < near and ms - nails[k][3] > RISE * 0.5:
				near = d
				hit = k
		b.st = BOING if hit < 0 or ms > PLAY + FLY else SPLAT
		if hit < 0:
			continue
		var q: Array = nails[hit]
		b.x = q[1]
		b.y = q[2]
		nails.remove_at(hit)
		_splat(maxf(0.02, hyp(q[1], q[2])), atan2(q[2], q[1]), b.size, b.who + 1, way)
		due.append(ms + BACK)
	balls = balls.filter(func(b: Dictionary) -> bool: return ms < b.at + FLY + 700)
	# Zum Schluss kommen mehr Nägel
	if last < TURNS[2][0] and ms >= TURNS[2][0]:
		for k in EXTRA:
			due.append(ms + k * 250)
	last = ms
	while due.size() and due[0] <= ms:
		due.pop_front()
		if ms < PLAY - 600:
			_grow(ms)

func _hand(i: int, dt: float, inp: Dictionary, bots: Dictionary) -> void:
	var me: Dictionary = f[i]
	var p: Array = _bot(i) if bots.has(ids[i]) else inp[ids[i]]
	if me.st == MESSY and ms >= me.free:
		me.st = IDLE
	# Nach dem Abwischen muss der Finger erst einmal weg
	if me.st == IDLE and p[2] and not me.was and ms >= me.free:
		me.st = HOLD
	if me.st == IDLE and not p[2]:
		me.was = false
	if me.st != HOLD:
		return
	me.was = true
	if p[2]:
		me.held += dt
		if me.held >= POP:
			me.st = MESSY
			me.held = 0.0
			me.free = ms + MESS
		return
	me.was = false
	var l := maxf(1, hyp(p[0], p[1]))
	balls.append({who = i, x = p[0] / l, y = p[1] / l, size = size_of(me.held), at = ms, st = FLIES})
	me.st = IDLE
	me.held = 0.0
	me.free = ms + RELOAD

## Anteil der Fläche in Prozent
func percent(i: int) -> float:
	return r(area[i + 1] / float(RINGS * RINGS * SPOKES) * 1000) / 10

## p: 0, 0, 0, Zustand, gehalten (s). w: Fläche je Farbe in Prozent. Nägel, Ballons und Blatt liest das Spiel direkt
func snap() -> Dictionary:
	var p := {}
	for i in ids.size():
		p[ids[i]] = [0, 0, 0, f[i].st, r2(f[i].held)]
	return {p = p, w = [percent(0), percent(1), percent(2), percent(3)]}

func done() -> bool:
	return ms >= duration

func scores() -> Dictionary:
	var out := {}
	for i in ids.size():
		out[ids[i]] = percent(i)
	return out
