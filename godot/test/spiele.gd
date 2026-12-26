class_name SpieleTest
## Rechnet die Runden aus test/spiele.json nach: Jedes Echtzeit-Spiel muss sich genau wie festgehalten entwickeln (ursprünglich aus der Web-Version).

## Runden zum Nachrechnen. only: ein Spiel, oder „1/4“ = das zweite Viertel der Spiele
static func _list(file: String, only: String) -> Array:
	var all: Array = JSON.parse_string(FileAccess.get_file_as_string(file))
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
	var all := _list(file, only)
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
		preload("res://test/sims.gd").save(file, all)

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
