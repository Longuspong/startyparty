class_name DiscSim
## Kreiselwurf ohne Bild: gleicher Startwert, gleiche Bahnen, gleicher Flug.
## Alles in einfachen Kommazahlen statt Vector2, damit wirklich dasselbe herauskommt.

const TIME := 80.0
const LANES := 5
const RACE := 6.0
const Z0 := 7.0
const ZOOM := 2.0
const FAR := 17.0
## Fast gerade gezogen: Mit dem Finger wird keine Linie ganz gerade
const STRAIGHT := 0.45
const SPEED := [10.0, 21.0]
const BASKET := 0.85
const TREE := 0.6
const W := 5.6
const AGAIN := 0.2
const NEXT := 1.0
## So weit zeigen die Punkte den Flug voraus, in Metern
const HINT := 8.5
const LEAST := 0.06
const STEP := 0.25
const SHOTS := [0.0, 0.8, -0.8, 1.3, -1.3, 1.8, -1.8]
const ROOM := {
	frei = [8.0, 9.5, 2.6, 0.14], baum = [10.0, 11.5, 2.0, 0.1], schneise = [13.6, 14.6, 1.6, 0.08],
	aussen = [11.0, 12.2, 1.0, 0.1], versteckt = [12.8, 14.0, 1.2, 0.08], nadel = [13.8, 14.8, 1.2, 0.08],
	schafe = [10.5, 12.0, 1.8, 0.1], ballen = [12.0, 13.4, 1.4, 0.08], karussell = [12.4, 13.6, 1.4, 0.1], wald = [13.0, 14.4, 1.6, 0.07],
}
## Aus jeder Reihe kommt eine Bahn dran. Mal hilft nur gerade, mal nur der Bogen, mal der richtige Moment
const KINDS := [["frei", "baum"], ["schafe", "ballen"], ["schneise", "nadel"], ["aussen", "versteckt", "schafe"], ["karussell", "wald"]]

## JavaScript rundet Hälften immer nach oben
static func js_round(x: float) -> float:
	return floorf(x + 0.5)

static func r3(x: float) -> float:
	return js_round(x * 1000.0) / 1000.0

## Wie weit der Zug sich biegt, im Bogenmaß. Punkte: [nach rechts, zum Ziel hin], 1 = ganze Wiese
static func bow_of(pts: Array, from: int) -> float:
	var a: Array = pts[from]
	var e: Array = pts[-1]
	var c2: float = (e[0] - a[0]) ** 2 + (e[1] - a[1]) ** 2
	if c2 < 1e-6:
		return 0.0
	var area := 0.0
	for i in range(from + 1, pts.size()):
		area += (pts[i - 1][0] - a[0]) * (pts[i][1] - a[1]) - (pts[i][0] - a[0]) * (pts[i - 1][1] - a[1])
	var q := absf(area) / 2 / c2
	var lo := 0.0
	var hi := 2.6
	for i in 16:
		var b := (lo + hi) / 2
		if (b - sin(b)) / (8 * sin(b / 2) ** 2) < q:
			lo = b
		else:
			hi = b
	return -signf(area) * lo

static func _chord(pts: Array, i: int) -> Dictionary:
	var u: float = pts[-1][0] - pts[i][0]
	var v: float = pts[-1][1] - pts[i][1]
	return { du = u, dv = v, len = sqrt(u * u + v * v) }

## Der Zug bis zum Finger: { du, dv, len, bow, tight } oder leer. Er beginnt dort, wo der Finger am tiefsten war
static func stroke_of(pts: Array) -> Dictionary:
	var n := pts.size() - 1
	if n < 1:
		return {}
	var i0 := n
	for i in range(n - 1, -1, -1):
		if pts[i][1] < pts[i0][1]:
			i0 = i
	var u: float = pts[n][0] - pts[i0][0]
	var v: float = pts[n][1] - pts[i0][1]
	var k := { du = u, dv = v, len = sqrt(u * u + v * v), bow = bow_of(pts, i0) }
	if k.len < LEAST:
		return {}
	k.tight = absf(k.bow) < STRAIGHT
	if k.tight:
		k.bow = 0.0
	return k

## Wurf: { a, r, b, s }
static func throw_of(k: Dictionary, a: float, r: float) -> Dictionary:
	if k.tight:
		return { a = r3(a), r = FAR, b = 0.0, s = 1.0 }
	return { a = r3(a), r = r3(minf(FAR, r)), b = r3(k.bow), s = 0.0 }

## Was sich bewegt: [Mitte x, z, Weg x, z, Querweg x, z, Umdrehungen je Sekunde, Anfang]. Ohne Querweg geht es hin und her, sonst im Kreis
static func spot(m: Array, t: float) -> Array:
	var a: float = TAU * (m[6] * t + m[7])
	return [m[0] + m[2] * sin(a) + m[4] * cos(a), m[1] + m[3] * sin(a) + m[5] * cos(a)]

## Flug ab der Sekunde t: { path: [[x, z]…], hit, tree, by (welches bewegte Ding, -1 = keins), sec }
static func fly(L: Dictionary, w: Dictionary, t := 0.0) -> Dictionary:
	var fast: float = SPEED[0] + (SPEED[1] - SPEED[0]) * w.s
	var movers: Array = L.get("movers", [])
	var by := -1
	var half: float = w.b / 2
	var long: float = w.r if absf(half) < 0.01 else (w.r * half) / sin(half)
	var steps := maxi(1, int(js_round(long / STEP)))
	var path := [[0.0, Z0]]
	var x := 0.0
	var z := Z0
	var hit := false
	var tree := false
	for i in range(1, steps + 1):
		var h: float = w.a - half + (w.b * (i - 0.5)) / steps
		x += (sin(h) * long) / steps
		z -= (cos(h) * long) / steps
		path.append([x, z])
		hit = (L.basket[0] - x) ** 2 + (L.basket[1] - z) ** 2 < BASKET ** 2
		if not hit:
			for b: Array in L.trees:
				if (b[0] - x) ** 2 + (b[1] - z) ** 2 < TREE ** 2:
					tree = true
					break
			for k in movers.size():
				var b := spot(movers[k], t + i * STEP / fast)
				if (b[0] - x) ** 2 + (b[1] - z) ** 2 < TREE ** 2:
					tree = true
					by = k
		if hit or tree or absf(x) > W:
			break
	return { path = path, hit = hit, tree = tree, by = by, sec = js_round((path.size() - 1) * STEP / fast * 1000) / 1000.0 }

static func plans(L: Dictionary) -> Array:
	var out := []
	var b: Array = L.basket
	var dir := atan2(b[0], Z0 - b[1])
	var d := sqrt(b[0] ** 2 + (Z0 - b[1]) ** 2)
	const S := 0.02
	for bow: float in SHOTS:
		var w := { a = 0.0, r = d, b = bow, s = 0.0 } if bow else { a = 0.0, r = FAR, b = 0.0, s = 1.0 }
		var from := 0.0
		var run := 0
		var best := w.duplicate()
		best.wide = 0.0
		for i in range(-9, 11):
			var a := dir + i * S
			w.a = a
			if i < 10 and fly(L, w).hit:
				if not run:
					from = a
				run += 1
			else:
				if run * S > best.wide:
					best = w.duplicate()
					best.a = from + ((run - 1) * S) / 2
					best.wide = run * S
				run = 0
		if best.wide > 0:
			out.append(best)
	# Stabil sortieren wie in JavaScript
	for i in out.size():
		out[i].i = i
	out.sort_custom(func(p: Dictionary, q: Dictionary) -> bool:
		var x: float = p.wide * (1.6 if p.s else 1.0)
		var y: float = q.wide * (1.6 if q.s else 1.0)
		return x > y if x != y else p.i < q.i)
	return out

static func _woods(kind: String, s: float, j: Callable) -> Array:
	var out := []
	var one := func(u: float, o: float) -> void: out.append([u + j.call(), o])
	match kind:
		"baum":
			for o: float in [-0.55, 0.55]:
				one.call(0.55, o)
		"schneise":
			for q: Array in [[0.3, 1.4], [0.44, 1.4], [0.44, 2.9], [0.58, 1.4], [0.72, 1.4]]:
				one.call(q[0], -q[1])
				one.call(q[0], q[1])
		"aussen":
			for o: float in [0.7, -0.4, -1.5, -2.6, -3.7]:
				one.call(0.52, o * s)
		"versteckt":
			for q: Array in [[0.42, 0.0], [0.7, -0.6], [0.7, 0.6]]:
				one.call(q[0], q[1])
		"nadel":
			for q: Array in [[0.36, -1.25], [0.36, 1.25], [0.6, -1.25], [0.6, 1.25], [0.6, -2.7], [0.6, 2.7]]:
				one.call(q[0], q[1])
		"ballen":
			for o: float in [-1.1, 0.0, 1.1]:
				one.call(0.6, o)
	return out

static func course(sd: int) -> Array:
	var rng := Rng.new(sd ^ 0x3d15c)
	var kinds := []
	for row: Array in KINDS:
		# Keine Bahn zweimal
		kinds.append(rng.pick(row.filter(func(k: String) -> bool: return not k in kinds)))
	var before := 0.0
	var out := []
	for kind: String in kinds:
		var room: Array = ROOM[kind]
		var spread: float = room[2]
		var keep := {}
		var tries := 0
		while tries < 60 and (keep.is_empty() or keep.best.is_empty() or keep.best[0].wide < room[3]):
			tries += 1
			var d: float = room[0] + rng.next() * (room[1] - room[0])
			var x: float = (rng.next() * 2 - 1) * spread
			if absf(x - before) < 0.9:
				x = maxf(-spread, before - 1.4) if before > 0 else minf(spread, before + 1.4)
			if kind == "aussen":
				x = (-1.0 if before > 0 else 1.0) * (0.3 + rng.next() * 0.7)
			var side := -1.0 if x > 0 else 1.0
			var bz := Z0 - sqrt(d * d - x * x)
			var nx := (Z0 - bz) / d
			var nz := x / d
			var trees := _woods(kind, side, func() -> float: return (rng.next() - 0.5) * 0.04).map(func(q: Array) -> Array: return [x * q[0] + nx * q[1], Z0 + (bz - Z0) * q[0] + nz * q[1]])
			if kind == "wald":
				# Bäume kreuz und quer, aber nie zwei zu dicht
				for i in 24:
					var u := 0.28 + rng.next() * 0.5
					var o := (rng.next() * 2 - 1) * 3.2
					var p := [x * u + nx * o, Z0 + (bz - Z0) * u + nz * o]
					if trees.size() < 8 and trees.all(func(q: Array) -> bool: return (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 > 2.6):
						trees.append(p)
			# Geplant wird ohne das, was sich bewegt: Dafür zählt der richtige Moment
			var L := { kind = kind, basket = [x, bz], trees = trees, movers = [] }
			L.best = plans(L)
			if kind == "schafe":
				for q: Array in [[0.4, 2.3, 0.22, 0.0], [0.7, 2.0, 0.28, 0.5]]:
					L.movers.append([x * q[0], Z0 + (bz - Z0) * q[0], nx * q[1], nz * q[1], 0.0, 0.0, q[2], q[3] + rng.next() * 0.2])
			elif kind == "karussell":
				var from := rng.next()
				for i in 3:
					L.movers.append([x, bz, 2.0, 0.0, 0.0, 2.0, 0.17 * side, from + i / 3.0])
			var w: float = L.best[0].wide if L.best.size() else 0.0
			if keep.is_empty() or w > (keep.best[0].wide if keep.best.size() else 0.0):
				keep = L
		before = keep.basket[0]
		out.append(keep)
	return out

## Ein mittelguter Bot: [[Zeitpunkt, Bahn, Wurf, Flug]…]
static func bot(lanes: Array, sd: int) -> Array:
	var rng := Rng.new(sd ^ 0x51f7)
	var out := []
	var lane := 0
	var sd_ := 0.18
	var t := 0.5
	while lane < LANES:
		var L: Dictionary = lanes[lane]
		var pick: Dictionary = L.best[0]
		var bv := -1.0
		for p: Dictionary in L.best.slice(0, 3):
			var v: float = minf(1.0, p.wide / (sd_ * 2)) * (0.9 if p.b else 1.0) * (0.7 + rng.next() * 0.6)
			if v > bv:
				bv = v
				pick = p
		t += 1.15 + (0.25 if pick.b else 1.1) + rng.next() * 0.5
		if t >= TIME:
			break
		var w := { a = r3(pick.a + rng.gauss(0, sd_ * 0.7)), r = r3(minf(FAR, pick.r * (1.04 + rng.gauss(0, sd_ * 0.6)))), b = r3(pick.b + rng.gauss(0, sd_ * 1.6)) if pick.b else 0.0, s = pick.s }
		# Läuft etwas durchs Bild, wartet er einen guten Moment ab, manchmal zu ungeduldig
		var till := t + rng.next() * 2.0
		while L.movers.size() and t < till and not fly(L, pick, t).hit:
			t += 0.1
		var f := fly(L, w, t)
		out.append([t, lane, w, f])
		t += f.sec
		if f.hit:
			lane += 1
			sd_ = 0.18
			t += NEXT
		else:
			sd_ *= 0.86
			t += AGAIN
	return out
