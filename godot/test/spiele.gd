class_name SpieleTest
## Rechnet die Runden aus test/spiele.json nach: Jedes Echtzeit-Spiel muss sich genau wie festgehalten entwickeln (ursprünglich aus der Web-Version).

## Runden zum Nachrechnen. only: ein Spiel, oder „1/4“ = das zweite Viertel der Spiele
static func _list(file: String, only: String) -> Array:
	return _some(JSON.parse_string(FileAccess.get_file_as_string(file)), only)

static func _some(all: Array, only: String) -> Array:
	if only == "":
		return all
	if not only.contains("/"):
		return all.filter(func(g: Dictionary) -> bool: return g.game == only)
	var names := []
	for g: Dictionary in all:
		if not names.has(g.game):
			names.append(g.game)
	return all.filter(func(g: Dictionary) -> bool: return names.find(g.game) % int(only.get_slice("/", 1)) == int(only.get_slice("/", 0)))

static func run(ok: Callable, only := "", file := "res://test/spiele.json", fresh := false) -> void:
	var seen := {}
	var whole: Array = JSON.parse_string(FileAccess.get_file_as_string(file))
	var all := _some(whole, only)
	for g: Dictionary in all:
		if not (load("res://games/%s_sim.gd" % g.game) as GDScript).can_instantiate():
			ok.call(false, "%s lädt nicht" % g.game)
			continue
		var teams: Array = g.teams.map(func(t: Array) -> Array: return t.map(func(i: float) -> int: return int(i)))
		var ids := []
		for t: Array in teams:
			ids.append_array(t)
		var diffs := {}
		for i in ids.size():
			diffs[ids[i]] = g.diffs[i]
		var bots := {}
		for i: float in g.bots:
			bots[int(i)] = true
		var t0 := Time.get_ticks_usec()
		var sim: Rt = load("res://games/%s_sim.gd" % g.game).new(teams, int(g.seed), diffs, float(g.dur))
		var inp := {}
		for id: int in ids:
			inp[id] = [0.0, 0.0, false]
		var name_ := "%s (Startwert %d, %d Spieler)" % [g.game, g.seed, ids.size()]
		if fresh:
			_record(g, load("res://games/%s_sim.gd" % g.game).new(teams, int(g.seed), diffs, float(g.dur)), inp.duplicate(true), bots)
		var bad := _far(_web(sim), g.snaps[0])
		var at := 0
		if bad.size():
			ok.call(false, "%s: Anfang %s" % [name_, bad])
			continue
		var n := 1
		var j := 0
		for k in range(1, int(g.steps) + 1):
			while j < g.log.size() and g.log[j][0] == k:
				inp[int(g.log[j][1])] = [float(g.log[j][2]), float(g.log[j][3]), g.log[j][4] == 1.0]
				j += 1
			sim.step(1.0 / 30, inp, bots)
			# Zwischendurch einpacken und wieder auspacken: Es darf sich nichts ändern
			if k % 50 == 0:
				var raw := sim.pack()
				sim.unpack(raw)
				if not seen.has(g.game):
					seen[g.game] = [raw.size(), 0, 0.0]
				seen[g.game][0] = maxi(seen[g.game][0], raw.size())
			if k % 45 == 0:
				bad = _far(_web(sim), g.snaps[n])
				n += 1
				if bad.size():
					at = k
					break
			if sim.done() and k < g.steps:
				bad = ["zu früh vorbei"]
				at = k
				break
		if bad.size():
			ok.call(false, "%s: nach %.1f s anders: %s" % [name_, at / 30.0, bad])
			continue
		ok.call(sim.done(), "%s: zur selben Zeit vorbei" % name_)
		var sc := sim.scores()
		for i in ids.size():
			ok.call(absf(sc.get(ids[i], -1e9) - g.scores[i]) < 1e-6, "%s: Ergebnis %s statt %s" % [name_, sc, g.scores])
		if seen.has(g.game):
			seen[g.game][1] += 1
			seen[g.game][2] += (Time.get_ticks_usec() - t0) / 1000.0 / g.steps
	for k: String in seen:
		print("%s: %d Runden wie festgehalten, Stand %d Byte, %.2f ms je Schritt" % [k, seen[k][1], seen[k][0], seen[k][2] / maxf(1, seen[k][1])])
	if fresh:
		preload("res://test/sims.gd").save(file, whole, only)

## Nimmersatt: Der gefährliche Körper ist nie länger als der sichtbare, und wer platzt, hat sichtbar jemanden berührt
static func schlange(ok: Callable) -> void:
	var all := {1: true, 2: true, 3: true, 4: true}
	var bursts := 0
	for q in 6:
		var z := SnakeSim.new([[1], [2], [3], [4]], 1000 + q * 77, {1: "medium", 2: "hard", 3: "medium", 4: "easy"}, 60000)
		var last := 0
		var long := 0.0
		var air := 0
		while not z.done():
			var was := z.worms.map(func(w: Dictionary) -> float: return w.len)
			z.step(1 / 30.0, {}, all)
			for w: Dictionary in z.worms:
				ok.call(absf(w.x) <= SnakeSim.W * z.big and absf(w.z) <= SnakeSim.D * z.big, "Nimmersatt: Schlange neben dem Tisch")
			if z.bursts == last:
				continue
			last = z.bursts
			bursts += 1
			var o: Dictionary = z.worms[z.killer]
			var at := Vector2(z.at[0], z.at[1])
			var p := Vector2(o.x, o.z)
			var fat := SnakeSim.thick(was[z.killer])
			var near := at.distance_to(p) - fat * SnakeSim.HEAD
			var way := 0.0
			for i in range(o.xs.size() - 1, -1, -1):
				var n := Vector2(o.xs[i], o.zs[i])
				way += p.distance_to(n)
				var rest := SnakeSim.body(was[z.killer]) - way
				if rest <= 0:
					break
				near = minf(near, at.distance_to(n) - fat * SnakeSim.taper(rest))
				p = n
			air += int(near > SnakeSim.thick(was[z.who]) * SnakeSim.HEAD - 0.1)
		for w: Dictionary in z.worms:
			var n := SnakeSim.tail(w)
			for i in range(w.xs.size() - n + 1, w.xs.size()):
				long = maxf(long, Vector2(w.xs[i], w.zs[i]).distance_to(Vector2(w.xs[i - 1], w.zs[i - 1])))
		ok.call(long < SnakeSim.GAP * 1.01, "Nimmersatt: Wegpunkte %.2f auseinander, der Körper wäre unsichtbar länger" % long)
		ok.call(air == 0, "Nimmersatt: %d-mal geplatzt ohne sichtbare Berührung" % air)
		ok.call(z.big > 1.1, "Nimmersatt: Der Tisch ist nicht gewachsen")
	# Kopf gegen Kopf aus jedem Winkel, dünn und dick: Es platzt nur der Kürzere, beide nur bei gleicher Länge
	for much: Array in [[9.0, 30.0], [30.0, 9.0], [60.0, 90.0], [90.0, 60.0], [40.0, 41.0], [20.0, 20.0]]:
		for q in 9:
			var z := SnakeSim.new([[1], [2]], 5, {}, 60000)
			var h := PI - 1.2 + q * 0.3
			for k in 2:
				var w: Dictionary = z.worms[k]
				w.len = much[k]
				w.st = SnakeSim.GO
				w.h = 0.0 if k == 0 else h
				w.want = w.h
				w.x = 0.0 if k == 0 else -sin(h) * 2.2
				w.z = -2.2 if k == 0 else -cos(h) * 2.2
				z._lay(w)
			for i in 40:
				if z.bursts == 0:
					z.step(1 / 30.0, {1: [0.0, 0.0, false], 2: [0.0, 0.0, false]}, {})
			var out: Array = z.worms.map(func(w: Dictionary) -> bool: return w.st == SnakeSim.OUT)
			ok.call(out == [much[0] <= much[1], much[1] <= much[0]], "Nimmersatt: Kopf an Kopf mit %s aus Winkel %.1f platzten %s" % [much, h, out])
	print("Nimmersatt: %d-mal geplatzt, immer mit sichtbarer Berührung. Kopf an Kopf platzt nur der Kürzere" % bursts)

## Minigolf mit Ebenen: Jeder Schlag kommt zur Ruhe, und zwar auf der Bahn und nie in einer Kante. Bergauf geht es nur über die Rampe,
## und über die Schanze kommt man trocken ans andere Ufer
static func golf(ok: Callable) -> void:
	var rng := Rng.new(9)
	var shots := 0
	for d: Dictionary in Bahnen.HIGH:
		var h := Bahnen.Hole.new(d)
		var b := h.put(d.tee)
		for n in 90:
			var from := [b.x, b.z]
			var ang := rng.next() * TAU
			var pw := 0.3 + rng.next() * 0.7
			b.vx = cos(ang) * pw * Bahnen.V_MAX
			b.vz = sin(ang) * pw * Bahnen.V_MAX
			var ev := Bahnen.NIX
			var k := 0
			while b.rolls() and k < 1200 and ev != Bahnen.DRIN and ev != Bahnen.WASSER:
				k += 1
				ev = h.roll(b, 1 / 60.0, k / 60.0)
				ok.call(b.y >= h.level(b.x, b.z) - 0.02 or ev == Bahnen.WASSER, "Minigolf, %s: Ball steckt im Boden (%.2f, %.2f)" % [d.name, b.x, b.z])
			shots += 1
			ok.call(k < 1200, "Minigolf, %s: Ball rollt ewig" % d.name)
			ok.call(h.inside(b.x, b.z), "Minigolf, %s: Ball neben der Bahn" % d.name)
			if ev == Bahnen.DRIN or n % 6 == 5:
				b = h.put(d.tee)
			elif ev == Bahnen.WASSER:
				b = h.put(from)
	var jump := Bahnen.Hole.new(Bahnen.HIGH[1])
	var wet := jump.imagine(jump.d.tee[0], jump.d.tee[1], -PI / 2, 0.6, 0)
	var dry := jump.imagine(jump.d.tee[0], jump.d.tee[1], -PI / 2, 0.8, 0)
	ok.call(wet[0] == Bahnen.WASSER and dry[0] != Bahnen.WASSER and dry[1].z < -1.5, "Minigolf: Die Schanze trägt nicht, wie sie soll (%s, %s)" % [wet[0], dry[0]])
	var step := Bahnen.Hole.new(Bahnen.HIGH[0])
	ok.call(step.imagine(-1.1, 4.0, -PI / 2, 0.6, 0)[1].y > 0.2 and step.imagine(1.2, 1.2, -PI / 2, 1.0, 0)[1].y == 0.0, "Minigolf: Auf die Terrasse geht es nur über die Rampe")
	print("Minigolf: %d Schläge auf Bahnen mit Ebenen, alle ordentlich liegen geblieben" % shots)

## Rollschuh-Disco: Podeste bleiben ihrem Besitzer, jeder Riss hat eine sichtbare Linie getroffen, und eingerahmt ist genau,
## was man von außen nicht mehr erreicht. Treffen sich zwei aus einem Team, zählen beide Linien zusammen
static func disco(ok: Callable) -> void:
	var cuts := 0
	var looks := 0
	for q in 6:
		var teams: Array = [[[1], [2], [3], [4]], [[1, 2], [3, 4]], [[1], [2], [3]]][q % 3]
		var z := DiscoSim.new(teams, 400 + q, {1: "hard", 2: "medium", 3: "easy", 4: "hard"}, 60000)
		var all := {1: true, 2: true, 3: true, 4: true}
		var last := 0
		var full := 0
		while not z.done():
			var was := z.line.duplicate()
			z.step(1 / 30.0, {}, all)
			if z.cuts > last:
				cuts += z.cuts - last
				last = z.cuts
				ok.call(was[z.f[z.cut[1]].cell] == z.cut[0] + 1 and z.side[z.cut[0]] != z.side[z.cut[1]], "Rollschuh-Disco: gerissen, ohne dass dort eine fremde Linie lag")
			for i in z.f.size():
				ok.call(z.f[i].st != DiscoSim.OUT or z.trails[i].is_empty(), "Rollschuh-Disco: Nach dem Riss bleibt keine Linie liegen")
			if z.fills > full + 24:
				full = z.fills
				looks += 1
				var k: int = z.side[z.fill[0]]
				ok.call(_holes(z, k) == 0, "Rollschuh-Disco: Eingerahmter Boden blieb übrig")
		var sums: Array = z.area.map(func(_n: int) -> int: return 0)
		for c in z.land.size():
			if z.stage[c] and z.land[c] != z.stage[c]:
				ok.call(false, "Rollschuh-Disco: Ein Podest wurde weggenommen")
			if z.land[c]:
				sums[z.land[c] - 1] += 1
			for k in z.masks.size():
				if (z.masks[k][c] == 255) != (z.land[c] == k + 1):
					ok.call(false, "Rollschuh-Disco: Bild und Boden sind verschieden")
		ok.call(sums == z.area, "Rollschuh-Disco: Die Flächen stimmen nicht mit dem Boden überein")
	# Allein eine Runde fahren: Danach muss auch die Mitte der Schleife der eigenen Seite gehören
	var z := DiscoSim.new([[1], [2]], 3, {}, 60000)
	var had: int = z.area[0]
	var way := signf(-z.f[0].z)
	for leg: Array in [[0.0, way, 1.2], [1.0, 0.0, 0.8], [0.0, -way, 1.3], [-1.0, 0.0, 1.0]]:
		for k in int(leg[2] * 30):
			z.step(1 / 30.0, {1: [leg[0], -leg[1], false], 2: [0.0, -way, false]}, {})
	ok.call(z.fills > 0 and z.area[0] > had * 1.4, "Rollschuh-Disco: Die Schleife hat nichts eingebracht (%d statt mehr als %d)" % [z.area[0], had * 1.4])
	# Zwei aus einem Team treffen sich draußen, der Boden zwischen ihren Podesten hängt schon zusammen
	z = DiscoSim.new([[1, 2], [3, 4]], 3, {}, 60000)
	var row := DiscoSim.cell_of(0, z.spots[0][1]) / DiscoSim.NX * DiscoSim.NX
	z._own(row + DiscoSim.cell_of(z.spots[0][0], 0) % DiscoSim.NX, row + DiscoSim.cell_of(z.spots[1][0], 0) % DiscoSim.NX, 0)
	had = z.area[0]
	for k in 200:
		var inp := {3: [0.0, 1.0, false], 4: [0.0, 1.0, false]}
		for i in 2:
			var out := absf(z.f[i].z - z.spots[i][1]) > 4
			inp[z.ids[i]] = [signf(-z.f[i].x), 0.0, false] if out else [0.0, 1.0, false]
		z.step(1 / 30.0, inp, {})
		if z.fill[4] >= 0:
			break
	ok.call(z.fill[4] >= 0 and z.area[0] > had + 1500, "Rollschuh-Disco: Das Team hat gemeinsam nichts eingerahmt (%d statt mehr als %d)" % [z.area[0], had + 1500])
	# Kein Boden, der als dünner Haken im Nichts endet. Der Partner ist schon weiter gefahren, wenn der andere seine Linie trifft
	z = DiscoSim.new([[1, 2], [3, 4]], 3, {}, 60000)
	var mid: int = DiscoSim.NZ / 2 * DiscoSim.NX
	z._own(mid, mid + DiscoSim.NX * 6, 0)
	had = z.area[0]
	var up := range(1, 40).map(func(n: int) -> int: return mid - n * DiscoSim.NX + 60)
	_lay(z, 1, up)
	_lay(z, 0, range(1, 16).map(func(n: int) -> int: return mid - n * DiscoSim.NX + 45) + range(46, 60).map(func(x: int) -> int: return mid - 15 * DiscoSim.NX + x))
	z.f[0].cell = mid - 15 * DiscoSim.NX + 59
	z._close(0, 1)
	ok.call(z.land[mid - 8 * DiscoSim.NX + 52] == 1 and z.land[mid - 15 * DiscoSim.NX + 60] == 1, "Rollschuh-Disco: Gemeinsam eingerahmt, aber nicht gefüllt")
	ok.call(z.land[up[-1]] == 0 and z.land[up[25]] == 0 and z.line[up[25]] == 2 and z.trails[1].size() > 20 and z.trails[1][-1] == up[-1], "Rollschuh-Disco: Hinter dem Treffpunkt muss die Linie des Partners offen bleiben")
	# Der Boden, auf dem die Linie begann, gehört inzwischen den anderen: Von dort bleibt kein Strich zurück
	z = DiscoSim.new([[1], [2]], 3, {}, 60000)
	z._own(mid, mid + DiscoSim.NX * 6, 0)
	z._own(mid - DiscoSim.NX * 60, mid - DiscoSim.NX * 20, 1)
	had = z.area[0]
	var sum_: int = z.area[1]
	_lay(z, 0, range(50, 0, -1).map(func(n: int) -> int: return mid - n * DiscoSim.NX + 50))
	z.f[0].cell = mid + 50
	z._close(0)
	# Nur wo sie den eigenen Boden berührt, bleibt eine Spur
	ok.call(z.area[0] <= had + 12 and z.area[1] == sum_, "Rollschuh-Disco: Eine Linie aus dem Nichts hinterlässt einen Haken (%d Punkte)" % (z.area[0] - had))
	print("Rollschuh-Disco: %d Risse, immer auf einer fremden Linie. %d-mal nachgesehen: Eingerahmtes ist lückenlos gefüllt" % [cuts, looks])

static func _lay(z: DiscoSim, i: int, cells: Array) -> void:
	for c: int in cells:
		z.trails[i].append(c)
		z._draw_line(i, c)

## Wie viele Punkte, die nicht Seite k gehören, erreicht man vom Rand aus nicht? Fremde Podeste dürfen das
static func _holes(z: DiscoSim, k: int) -> int:
	const X := DiscoSim.NX
	const Z := DiscoSim.NZ
	var seen := PackedByteArray()
	seen.resize(X * Z)
	var todo := PackedInt32Array()
	for x in X:
		todo.append_array([x, (Z - 1) * X + x])
	for y in Z:
		todo.append_array([y * X, y * X + X - 1])
	while todo.size():
		var c := todo[-1]
		todo.resize(todo.size() - 1)
		if seen[c] or z.land[c] == k + 1:
			continue
		seen[c] = 1
		for n: int in [c - 1 if c % X else c, c + 1 if c % X < X - 1 else c, c - X if c >= X else c, c + X if c < X * (Z - 1) else c]:
			if not seen[n]:
				todo.append(n)
	var out := 0
	for c in seen.size():
		out += 1 if not seen[c] and z.land[c] != k + 1 and not z.stage[c] else 0
	return out

## Schaschlik: Wer den Wind mitrechnet und im richtigen Moment zusticht, bekommt fast volle Punkte. Falsches kostet nur seine Stelle,
## und wer zu früh, zu spät oder daneben sticht, verliert nur Zeit
static func skewer(ok: Callable) -> void:
	for sd in 12:
		var z := SkewerSim.new([[1, 2], [3, 4]], sd + 1, {1: "easy", 2: "hard", 3: "medium", 4: "easy"}, 60000)
		ok.call(z.order.size() == 5 and range(4).all(func(k: int) -> bool: return k in z.order), "Schaschlik: Nicht jede Zutat ist bestellt")
		var o: Dictionary = z.ts[0]
		var wrong := sd % 5 if sd >= 6 else -1
		var n := 0
		var code := 0.0
		var aim := 0.0
		var stabs := 0
		var x := 0.0
		# Den ersten Wurf verpatzt der Fänger auf jede Art einmal
		var slip: Array = [[-0.3, 0.0, SkewerSim.EARLY], [0.3, 0.0, SkewerSim.LATE], [0.0, 0.6, SkewerSim.BESIDE]]
		var last := 0
		while not z.done():
			# Team 1 wird genau gespielt: auf die Mitte zielen, den Wind abziehen, und zustechen, wenn die Zutat über dem Spieß ist
			var i: int = o.spit.size()
			if o.items.is_empty() and o.cool <= 0 and i < 5 and n == o.count:
				var kind: int = z.wanted(0) if i != wrong else (z.wanted(0) + 1) % 4
				aim = -z.wind(0) * SkewerSim.BLOW * SkewerSim.LIGHT[kind]
				code = SkewerSim.code(kind, n)
				n += 1
			if o.items.size() and last != o.items[0][6]:
				var q: Array = o.items[0]
				var bad: Array = slip[0] if slip.size() else [0.0, 0.0, -1]
				x = SkewerSim.lands(q[0], q[2], q[3]) + bad[1]
				if q[4] >= SkewerSim.FLY[q[0]] + bad[0] - 0.01:
					last = q[6]
					stabs += 1
					slip.pop_front()
			var pins: int = o.spit.size()
			var was := z.misses
			z.step(1 / 60.0, {o.thrower: [aim / SkewerSim.AIM, code, true], o.catcher: [x / SkewerSim.WIDE, stabs / 100.0, true]}, {3: true, 4: true})
			if stabs <= 3 and z.misses > was and z.miss[0] == 0:
				ok.call(z.miss[1] == [SkewerSim.EARLY, SkewerSim.LATE, SkewerSim.BESIDE][stabs - 1] and o.spit.size() == pins, "Schaschlik: Ein Stich daneben zählt falsch")
		var most := 100 if wrong < 0 else 90
		ok.call(stabs == 8 and o.count == 8, "Schaschlik: %d Würfe und %d Stiche statt je 8" % [o.count, stabs])
		ok.call(z.points_of(0) >= most - 5 and z.points_of(0) <= most, "Schaschlik: Sauber gespielt gibt es %d statt %d Punkte" % [z.points_of(0), most])
		ok.call(z.ts.all(func(q: Dictionary) -> bool: return q.spit.size() <= 5 and q.spit.all(func(e: Array) -> bool: return absf(e[1]) < SkewerSim.REACH + 0.01 and absf(e[2]) < SkewerSim.SOON + 0.01)), "Schaschlik: Es steckt etwas, das danebenging")
	print("Schaschlik: Sauber gespielt gibt es fast volle Punkte, eine falsche Zutat kostet 10, ein Stich daneben nur Zeit")

## Sandburg-Schlacht: Steht der Schirm richtig, kommt nichts durch und alles fliegt zurück. Sand wird nie mehr, und steile Krater rutschen nach
static func sand(ok: Callable) -> void:
	var z := SandSim.new([[1, 2], [3, 4]], 5, {}, 50000)
	var last := [100.0, 100.0]
	while not z.done():
		var inp := {}
		for k in 2:
			var o: Dictionary = z.ts[k]
			# Team 0 schützt perfekt, Team 1 gar nicht. Geworfen wird reihum auf die ganze Breite
			var x := 0.0
			var soon := INF
			for b: Array in z.bombs:
				var u: float = (SandSim.side(k) * SandSim.FRONT - b[2]) / (b[4] - b[2])
				if b[0] != k and u * b[6] > b[5] and u * b[6] - b[5] < soon:
					soon = u * b[6] - b[5]
					x = lerpf(b[1], b[3], u)
			inp[o.thrower] = [sin(z.ms / 900) * 0.8, cos(z.ms / 1700) * 0.6, true]
			inp[o.holder] = [x / SandSim.W if k == 0 else 1.0, 0.0, true]
		z.step(1 / 30.0, inp, {})
		for k in 2:
			ok.call(z.ts[k].left <= last[k] + 0.05, "Sandburg-Schlacht: Die Burg ist gewachsen")
			last[k] = z.ts[k].left
	ok.call(z.saves > 20 and z.ts[0].left == 100.0, "Sandburg-Schlacht: Trotz Schirm kam etwas durch (%d %% stehen, %d abgewehrt)" % [z.ts[0].left, z.saves])
	ok.call(z.hits > 20 and z.ts[1].left < 60, "Sandburg-Schlacht: Ohne Schirm steht noch zu viel (%d %%)" % z.ts[1].left)
	print("Sandburg-Schlacht: %d-mal abgewehrt, nichts kam durch. Ohne Schirm stehen am Ende %d %%" % [z.saves, z.ts[1].left])

## Strandball: Ein Schmetterball geht von überall über das Netz und landet im Feld, und eine Partie dauert nie ewig
static func strand(ok: Callable) -> void:
	for side in 2:
		for far in 9:
			var z := VolleySim.new([[1], [2]], 5, {}, 80000)
			var way := -1 if side else 1
			var x := -way * (0.62 + far * 0.28)
			z.s.merge({x = [x if side == 0 else -99.0, x if side else 99.0], bx = x, by = 3.2, vy = -3.0, phase = VolleySim.PLAYS, touches = 2}, true)
			z.s.y[side] = 0.9
			z.s.u[side] = 0.5
			var to := [z.s.x[0], z.s.x[1]]
			var got := ""
			var net := false
			for k in 200:
				var ev := VolleySim.move(z.s, to, 1 / 60.0)
				net = net or (z.s.smash > 0 and ev == "net")
				if ev in ["smash", "sand"]:
					got = ev
				if ev == "sand":
					break
			ok.call(z.s.smash == 1 and got == "sand" and not net and z.s.bx * way > 0.3, "Strandball: Schmetterball von %.2f landet bei %.2f, Netz %s, %d-mal geschmettert" % [x, z.s.bx, net, z.s.smash])
	var most := 0.0
	for q in 20:
		var z := VolleySim.new([[1], [2]], 500 + q * 31, {1: "hard", 2: "hard"}, 80000)
		while not z.done():
			z.step(1 / 60.0, {}, {1: true, 2: true})
		most = maxf(most, z.ms / 1000)
	ok.call(most < 60, "Strandball: Eine Partie dauert %.0f s" % most)
	print("Strandball: Schmetterbälle gehen von überall übers Netz, längste Partie %.0f s" % most)

## Flipper-Trio: Die Kugel pendelt nirgends lange hin und her, und niemand kann sie auf seinem Arm festhalten.
## Mal spielen nur Bots, mal hält jemand seinen Arm die ganze Zeit gedrückt
static func flipper(ok: Callable) -> void:
	var most := 0.0
	for q in 36:
		var d: String = ["easy", "medium", "hard"][q % 3]
		var z := PinballSim.new([[1], [2, 3, 4]], 900 + q * 17, {1: d, 2: d, 3: d, 4: d}, 60000)
		var inp := {}
		var bots := {1: true, 2: true, 3: true, 4: true}
		if q % 4:
			bots.erase(1 + q % 4)
		for id in 4:
			inp[id + 1] = [0.0, 0.0, true]
		var at := Vector2()
		var since := 0.0
		while not z.done():
			z.step(1 / 60.0, inp, bots)
			var p := Vector2(z.ball.x, z.ball.z)
			if z.ball.wait > 0 or p.distance_to(at) > 1.3:
				at = p
				since = z.ms / 1000
			most = maxf(most, z.ms / 1000 - since)
	ok.call(most < 8, "Flipper-Trio: Die Kugel bleibt %.1f s an einer Stelle" % most)
	print("Flipper-Trio: Die Kugel bleibt höchstens %.1f s an einer Stelle" % most)

## Dieselben Eingaben noch einmal spielen und festhalten, was herauskommt
static func _record(g: Dictionary, sim: Rt, inp: Dictionary, bots: Dictionary) -> void:
	var keep := func() -> Array:
		var a := _web(sim)
		var cut := func(v: Variant) -> Variant: return snappedf(v, 0.00001) if v is float else int(v)
		return [a.p.keys().map(func(id: int) -> Array: return [id] + a.p[id].map(cut)), a.w.map(cut)]
	g.snaps = [keep.call()]
	var j := 0
	var k := 0
	while not sim.done() and k < 6000:
		k += 1
		while j < g.log.size() and g.log[j][0] == k:
			inp[int(g.log[j][1])] = [float(g.log[j][2]), float(g.log[j][3]), g.log[j][4] == 1.0]
			j += 1
		sim.step(1.0 / 30, inp, bots)
		if k % 45 == 0:
			g.snaps.append(keep.call())
	g.snaps.append(keep.call())
	g.steps = k
	var sc := sim.scores()
	g.scores = sim.ids.map(func(id: int) -> float: return sc.get(id, 0))

## Manche Spiele hat die Web-Version für das Netz zusammengepackt. So stehen sie auch in der Datei
static func _web(sim: Rt) -> Dictionary:
	var a := sim.snap()
	if sim is PassSim:
		var q := func(v: float) -> int: return clampi(int(Rt.r((v + 5) * 100)), 0, 1023)
		var w := []
		for o: Dictionary in sim.ps:
			w.append(o.items.size())
			for b: Dictionary in o.items:
				w.append((((q.call(b.x) * 1024 + q.call(b.y)) * 1024 + q.call(b.z)) * 64 + b.id) * 32 + b.shape * 8 + b.from * 2 + (1 if b.out else 0))
		a.w = w
	elif sim is SnakeSim:
		var xz := func(x: float, z: float) -> float: return Rt.r((x + 15) * 20) * 1000 + Rt.r((z + 15) * 20)
		var kind := 2 if sim.tick % 15 == 0 else 1 if sim.tick % 3 == 0 or sim.done() else 0
		var w := [kind, sim.bursts, sim.who, sim.killer, xz.call(sim.at[0], sim.at[1]) if sim.bursts else -1]
		if kind:
			for f: Array in sim.food:
				w.append(xz.call(f[0], f[1]) if f[2] else -1)
		if kind == 2:
			for o: Dictionary in sim.worms:
				var n := 0 if o.st == SnakeSim.OUT else SnakeSim.tail(o)
				w.append((n + 1) / 2)
				for i in range(0, n, 2):
					w.append(xz.call(o.xs[-1 - i], o.zs[-1 - i]))
		a.w = w
	elif sim is PaintSim:
		var w: Array = a.w + [sim.nails.size()]
		for q: Array in sim.nails:
			w.append_array([q[0], Rt.r(q[1], 1000), Rt.r(q[2], 1000), Rt.r(q[3])])
		w.append(sim.balls.size())
		for b: Dictionary in sim.balls:
			w.append_array([b.who, Rt.r(b.x, 1000), Rt.r(b.y, 1000), Rt.r2(b.size), Rt.r(b.at), b.st])
		if sim.tick % 45 == 0 or sim.ms >= sim.PLAY:
			for i in range(0, sim.cells.size(), 22):
				var v := 0
				for k in range(mini(sim.cells.size(), i + 22) - 1, i - 1, -1):
					v = v * 5 + sim.cells[k]
				w.append(v)
		a.w = w
	return a

static func _far(a: Dictionary, b: Array) -> Array:
	if a.p.size() != b[0].size():
		return ["Spieler", a.p.size(), b[0].size()]
	for e: Array in b[0]:
		var m: Array = a.p[int(e[0])]
		for i in m.size():
			if not _near(float(m[i]), float(e[i + 1])):
				return ["Spieler %d, Wert %d" % [e[0], i], m, e.slice(1)]
	if a.w.size() != b[1].size():
		return ["w hat %d statt %d" % [a.w.size(), b[1].size()], a.w.slice(0, 40), b[1].slice(0, 40)]
	for i in a.w.size():
		if not _near(float(a.w[i]), float(b[1][i])):
			return ["w[%d]" % i, a.w[i], b[1][i]]
	return []

static func _near(a: float, b: float) -> bool:
	return absf(a - b) <= 1e-4 + absf(b) * 1e-6

## Zwei Handys und gedachtes Netz: Läuft auf beiden dasselbe Spiel, auch wenn Eingaben spät kommen oder verloren gehen?
## Mit fremd = true rechnet das zweite Gerät minimal anders, wie es zwischen Handy und Browser vorkommt
static func lauf(ok: Callable, wire: Callable, nets: Array, only := "") -> void:
	var games := {}
	for g: Dictionary in _list("res://test/spiele.json", only):
		if not games.has(g.game):
			games[g.game] = g
	for game: String in games:
		var g: Dictionary = games[game]
		var line := game
		for n in nets.size() + 1:
			var net: Array = nets[mini(n, nets.size() - 1)]
			var foreign := n == nets.size()
			var teams: Array = g.teams.map(func(t: Array) -> Array: return t.map(func(i: float) -> int: return int(i) if i < 3 else -int(i)))
			var ls: Array[Lauf] = []
			for me in [1, 2]:
				ls.append(Lauf.new(load("res://games/%s_sim.gd" % game).new(teams, 77 + n, {}, float(g.dur)), me, me == 1, true))
			var ways := [wire.call(net), wire.call(net)]
			var r := Rng.new(n + 5)
			var t := 0.0
			var slow := 0
			var wrong := 0.0
			var looks := 0
			var end := 25.0
			while t < end + 1.5:
				t += 1.0 / 60
				for i in 2:
					if r.next() < 0.08 and t < end:
						ls[i].steer(r.next() * 1.6 - 0.8, r.next() * 1.6 - 0.8, r.next() < 0.5)
					for m: Array in ways[1 - i].get_(t):
						ls[i].take(2 - i, m)
					var t0 := Time.get_ticks_usec()
					ls[i].run_to(t)
					for m: Array in ls[i].mail([2]):
						ways[i].put(t, m[1])
					slow = maxi(slow, Time.get_ticks_usec() - t0)
				if foreign and "ms" in ls[1].sim:
					ls[1].sim.ms += 1e-9
				if t < end and ls[0].cur.p.has(2):
					looks += 1
					var a: Array = ls[0].cur.p[2]
					var b: Array = ls[1].cur.p[2]
					wrong += 1.0 if Vector2(a[0] - b[0], a[1] - b[1]).length() > 0.5 else 0.0
			# Zum Schluss, wenn alles angekommen ist, muss es überall gleich stehen
			var same := ls[0].k == ls[1].k and SpieleTest._far(ls[0].cur, [ls[1].cur.p.keys().map(func(id: int) -> Array: return [id] + ls[1].cur.p[id]), ls[1].cur.w]).is_empty()
			ok.call(same, "%s, %s%s: Am Ende steht es verschieden" % [game, net[0], ", fremdes Gerät" if foreign else ""])
			line += " | %d Korr. %.1f KB/s %d %% weg %.0f ms" % [ls[1].fixes, ls[0].bytes / 1024.0 / end, wrong / looks * 100, slow / 1000.0]
		print(line)
