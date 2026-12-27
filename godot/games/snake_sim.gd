class_name SnakeSim
extends Rt
## Nimmersatt: Streusel fressen macht länger. Wer mit dem Kopf gegen eine andere Schlange stößt, platzt.

const W := 6.6
const D := 10.6
const SPEED := 3.6
## Lange Schlangen sind träger: so viel langsamer je Happen, höchstens ein Viertel
const HEAVY := 0.0035
const DASH := 1.75
const DASH_COST := 2.2
const TURN := 6.6
const R := 0.42
const START := 8.0
const UNIT := 0.3
const MORE := 0.12
## Alle so viele Schritte kommt ein neuer Streusel dazu
const GROW := 8
const GAP := 0.15
const DEAD := 0.15
const FOOD := 26
const SLOTS := 110
const EAT := 0.62
const STAR := 5
const STAR_PAUSE := 5.0
const BACK := 1.7
const SAFE := 1.6
## So viel weiter auseinander zählt es noch als Kopf gegen Kopf
const HEADS := 0.12
## Der Kopf ist etwas dicker als der Körper
const HEAD := 1.2
## So tief dürfen sich Kopf und fremder Körper überlappen, bevor es zählt
const SLACK := 0.26
## Der Tisch wächst mit den Schlangen: so viel je gefressenem Streusel (alle zusammen), so weit höchstens, so schnell je Sekunde
const WIDER := 0.004
const WIDEST := 1.45
const WIDEN := 0.05
## So viele Wegpunkte reichen für die längste Schlange
const PATH := 260
const SPOT := [[-4.0, 7.5, PI], [4.0, -7.5, 0.0], [4.0, 7.5, PI], [-4.0, -7.5, 0.0]]
enum {GO, DASHES, SAFES, OUT}

## Spielzeit in Sekunden
var t := 0.0
var tick := 0
## Schlangen: x, z, h, xs, zs (Weg des Kopfes, neuester Punkt zuletzt), len, st, t, want, think, dash
var worms: Array = []
## Futter: [x, z, Wert], Wert 0 = Platz frei. Platz 0 ist der Stern
var food: Array = []
var star_at := 3.0
var bursts := 0
var who := -1
var killer := -1
## Wo es zuletzt geplatzt ist
var at := [0.0, 0.0]
## So viel größer als am Anfang ist der Tisch
var big := 1.0

func rate() -> int:
	return 30

## Wie lang der Körper auf dem Tisch ist
static func body(len_: float) -> float:
	return START * UNIT + (len_ - START) * MORE
static func thick(len_: float) -> float:
	return R * (1 + minf(0.35, (len_ - START) * 0.007))
## Dicke an einer Stelle des Körpers (d = Weg bis zum Schwanzende): hinten läuft er spitz zu
static func taper(d: float) -> float:
	return minf(1, maxf(0, d) / 1.4 + 0.35)
static func turn(h: float, want: float, dt: float) -> float:
	return h + clampf(bend(want - h), -TURN * dt, TURN * dt)
static func pace(len_: float, dash: bool) -> float:
	return SPEED * (1 - minf(0.25, (len_ - START) * HEAVY)) * (DASH if dash else 1.0)

func start() -> void:
	var from := rng.whole(0, 3)
	for i in ids.size():
		var p: Array = SPOT[(i + (from if ids.size() > 2 else (from % 2) * 2)) % 4]
		worms.append({id = ids[i], x = p[0], z = p[1], h = p[2], xs = PackedFloat64Array(), zs = PackedFloat64Array(), len = START, st = SAFES, t = 0.0, want = p[2], think = 0.0, dash = false})
		_lay(worms[i])
	for i in SLOTS:
		food.append([0.0, 0.0, 0])
	for i in FOOD:
		_scatter()

## Beim Erscheinen liegt der Körper gerade hinter dem Kopf
func _lay(w: Dictionary) -> void:
	w.xs = PackedFloat64Array()
	w.zs = PackedFloat64Array()
	for i in range(int(ceilf(body(w.len) / GAP)) - 1, -1, -1):
		w.xs.append(w.x - sin(w.h) * i * GAP)
		w.zs.append(w.z - cos(w.h) * i * GAP)

func _put(x: float, z: float, v: int) -> void:
	for i in ([0] if v > 1 else range(1, SLOTS)):
		if not food[i][2]:
			food[i] = [clampf(x, 0.4 - W * big, W * big - 0.4), clampf(z, 0.4 - D * big, D * big - 0.4), v]
			return

func _scatter() -> void:
	var x := (rng.next() * 2 - 1) * (W * big - 0.5)
	_put(x, (rng.next() * 2 - 1) * (D * big - 0.5), 1)

static func _solid(w: Dictionary) -> bool:
	return w.st <= DASHES

## So viele Wegpunkte gehören zum Körper
static func tail(w: Dictionary) -> int:
	return mini(w.xs.size(), int(ceilf(body(w.len) / GAP)))

## Trifft ein Kopf an dieser Stelle einen fremden Körper? -1 = nein
func _touch(me: int, x: float, z: float, pad: float) -> int:
	var mine := thick(worms[me].len) * HEAD - SLACK + pad
	for k in worms.size():
		var o: Dictionary = worms[k]
		if k == me or not _solid(o):
			continue
		var b := thick(o.len)
		if pow(o.x - x, 2) + pow(o.z - z, 2) < pow(mine + b * HEAD, 2):
			return k
		var long := body(o.len)
		var xs: PackedFloat64Array = o.xs
		var zs: PackedFloat64Array = o.zs
		var last := xs.size() - 1
		# Nur so weit, wie der Körper zu sehen ist
		var rest := hyp(o.x - xs[last], o.z - zs[last])
		var i := 1
		while i <= last and rest + i * GAP < long - GAP:
			var d := sqrt(pow(xs[last - i] - x, 2) + pow(zs[last - i] - z, 2))
			if d < mine + b * taper(long - rest - i * GAP):
				return k
			# Die nächsten Punkte können so weit weg noch gar nicht treffen
			i += maxi(1, int((d - mine - b) / GAP))
	return -1

func _burst(k: int, by_: int) -> void:
	var w: Dictionary = worms[k]
	var lose := maxi(3, int(w.len / 2))
	var n := tail(w)
	for i in lose:
		var j: int = w.xs.size() - 1 - mini(n - 1, int(i / float(lose) * n))
		var x: float = w.xs[j] + (rng.next() - 0.5) * 0.7
		_put(x, w.zs[j] + (rng.next() - 0.5) * 0.7, 1)
	w.len = maxf(START, w.len - lose)
	w.st = OUT
	w.t = 0.0
	bursts += 1
	who = k
	killer = by_
	at = [w.x, w.z]

func _bot(k: int, dt: float) -> void:
	var w: Dictionary = worms[k]
	w.think -= dt
	if w.think > 0:
		return
	w.think = by(w.id, 0.32, 0.2, 0.11) * (0.7 + rng.next() * 0.6)
	# Lohnendstes Futter: viel, nah und möglichst voraus
	var goal := INF
	var gv := 0.0
	var on := food.filter(func(f: Array) -> bool: return f[2] > 0)
	for f: Array in on:
		var dx: float = f[0] - w.x
		var dz: float = f[1] - w.z
		var a := atan2(dx, dz)
		var far := sqrt(dx * dx + dz * dz) + 0.6 + absf(bend(a - w.h)) * 0.9
		var near := 0
		for q: Array in on:
			var ex: float = q[0] - f[0]
			var ez: float = q[1] - f[1]
			if ex * ex + ez * ez < 1.69:
				near += q[2]
		if near / far > gv:
			gv = near / far
			goal = a
	var look: float = by(w.id, 1.2, 1.9, 2.8)
	var best: float = w.want
	var most := -INF
	for q in range(-6, 7):
		var h: float = w.h + q * 0.4
		var free := look
		var x: float = w.x
		var z: float = w.z
		var a: float = w.h
		var d := 0.3
		while d <= look:
			a += clampf(bend(h - a), -0.45, 0.45)
			x += sin(a) * 0.3
			z += cos(a) * 0.3
			if _touch(k, x, z, 0.14) >= 0:
				free = d
				break
			d += 0.3
		var v: float = free / look * 5 - (0.0 if goal == INF else absf(bend(h - goal))) + (rng.next() - 0.5) * by(w.id, 1.3, 0.5, 0.15)
		if v > most:
			most = v
			best = h
	w.want = best
	w.dash = w.len > START + 6 and gv > 1.6 and rng.chance(by(w.id, 0.0, 0.12, 0.3))

func _return(k: int) -> void:
	# Zurück an der freiesten der vier Ecken
	var w: Dictionary = worms[k]
	var most := -1.0
	var p: Array = SPOT[0]
	for q: Array in SPOT:
		var d := 99.0
		for o: Dictionary in worms:
			if o.id == w.id or o.st == OUT:
				continue
			for i in range(o.xs.size() - tail(o), o.xs.size()):
				d = minf(d, hyp(o.xs[i] - q[0] * big, o.zs[i] - q[1] * big))
		if d > most:
			most = d
			p = q
	w.x = p[0] * big
	w.z = p[1] * big
	w.h = p[2]
	w.want = w.h
	w.st = SAFES
	w.t = 0.0
	_lay(w)

func _glide(k: int, dash: bool, dt: float) -> void:
	var w: Dictionary = worms[k]
	# Der Schutz endet erst, wenn man niemanden mehr berührt: Sonst platzt man, ohne etwas getan zu haben
	if w.st == SAFES and w.t >= SAFE and (w.t > SAFE * 2.5 or _touch(k, w.x, w.z, 0.1) < 0):
		w.st = GO
	if w.st != SAFES:
		dash = dash and w.len > START
		w.st = DASHES if dash else GO
		if dash:
			w.len = maxf(START, w.len - DASH_COST * dt)
	w.h = turn(w.h, w.want, dt)
	var v := pace(w.len, w.st == DASHES) * dt
	# Am Rand entlanggleiten statt platzen
	w.x = clampf(w.x + sin(w.h) * v, R - W * big, W * big - R)
	w.z = clampf(w.z + cos(w.h) * v, R - D * big, D * big - R)
	# Die Punkte liegen genau GAP auseinander, sonst ist der Körper beim Zusammenstoß länger, als er aussieht
	var gone := hyp(w.x - w.xs[-1], w.z - w.zs[-1])
	while gone >= GAP:
		var ax: float = w.xs[-1]
		var az: float = w.zs[-1]
		w.xs.append(ax + (w.x - ax) * GAP / gone)
		w.zs.append(az + (w.z - az) * GAP / gone)
		gone -= GAP
	if w.xs.size() > PATH + 40:
		w.xs = w.xs.slice(40)
		w.zs = w.zs.slice(40)
	for i in SLOTS:
		var f: Array = food[i]
		if f[2] and hyp(f[0] - w.x, f[1] - w.z) <= EAT + (0.0 if i else 0.2):
			w.len += f[2]
			f[2] = 0
			if i == 0:
				star_at = t + STAR_PAUSE

func step(dt: float, inp: Dictionary, bots: Dictionary) -> void:
	if t * 1000 >= duration:
		return
	t += dt
	tick += 1
	for k in worms.size():
		var w: Dictionary = worms[k]
		w.t += dt
		if w.st == OUT:
			if w.t >= BACK:
				_return(k)
			continue
		if bots.has(w.id):
			_bot(k, dt)
			_glide(k, w.dash, dt)
		else:
			var i: Array = inp[w.id]
			if hyp(i[0], i[1]) > DEAD:
				w.want = atan2(i[0], -i[1])
			_glide(k, i[2], dt)
	var into := []
	for k in worms.size():
		into.append(_touch(k, worms[k].x, worms[k].z, 0) if _solid(worms[k]) else -1)
	# Stoßen zwei Köpfe zusammen oder treffen sich beide zugleich, platzt nur der Kürzere. Beide platzen nur, wenn sie gleich lang sind
	var hit := []
	for k in worms.size():
		var j: int = into[k]
		if j < 0:
			continue
		var w: Dictionary = worms[k]
		var o: Dictionary = worms[j]
		if into[j] == k or hyp(o.x - w.x, o.z - w.z) < (thick(w.len) + thick(o.len)) * HEAD - SLACK + HEADS:
			if r(w.len, 10) <= r(o.len, 10):
				hit.append([k, j])
			if r(o.len, 10) <= r(w.len, 10):
				hit.append([j, k])
		else:
			hit.append([k, j])
	for q: Array in hit:
		if _solid(worms[q[0]]):
			_burst(q[0], q[1])
	# Je länger alle sind, desto größer der Tisch. Kleiner wird er nicht mehr
	var sum := 0.0
	for w: Dictionary in worms:
		sum += w.len - START
	big = maxf(big, minf(big + WIDEN * dt, minf(WIDEST, 1 + sum * WIDER)))
	if tick % GROW == 0:
		var n := 0
		for i in range(1, SLOTS):
			if food[i][2]:
				n += 1
		if n < FOOD * big * big:
			_scatter()
	if not food[0][2] and t >= star_at:
		var x := (rng.next() * 2 - 1) * (W * big - 1.5)
		_put(x, (rng.next() * 2 - 1) * (D * big - 2.5), STAR)

## p: x, z, Blick, Zustand, Länge. w: wie oft geplatzt, wer zuletzt, durch wen. Körper und Futter liest das Spiel direkt
func snap() -> Dictionary:
	var p := {}
	for w: Dictionary in worms:
		p[w.id] = [r2(w.x), r2(w.z), r2(w.h), w.st, r(w.len, 10)]
	return {p = p, w = [bursts, who, killer]}

func done() -> bool:
	return t * 1000 >= duration

func scores() -> Dictionary:
	var out := {}
	for w: Dictionary in worms:
		out[w.id] = r(w.len)
	return out
