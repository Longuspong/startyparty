extends Node
## Prüfung ohne Bild und ohne echtes Netz: zwei Handys mit gedachter Verzögerung. -- hockey | ice | disc

class Wire:
	var delay := 0.0
	var jitter := 0.0
	var loss := 0.0
	var q: Array = []
	func put(t: float, m: Variant, sure := false) -> void:
		if not sure and randf() < loss:
			return
		q.append([t + delay + randf() * jitter, m])
		q.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	func get_(t: float) -> Array:
		var out := []
		while q.size() and q[0][0] <= t:
			out.append(q.pop_front()[1])
		return out

const NETS := [["ohne Verzögerung", 0.0, 0.0, 0.0], ["WLAN 5-10 ms", 0.005, 0.005, 0.0], ["mäßig 30-45 ms", 0.03, 0.015, 0.01], ["schlecht 80-120 ms", 0.08, 0.04, 0.05]]
var fails := 0

func ok(c: bool, text: String) -> void:
	if not c:
		fails += 1
		print("FEHLER: ", text)

func _ready() -> void:
	seed(4)
	var a := OS.get_cmdline_user_args()
	var what := a[0] if a.size() else "alle"
	if what in ["hockey", "alle"]:
		_hockey()
	if what in ["ice", "alle"]:
		_ice()
	if what in ["disc", "alle"]:
		_disc(a[1] if a.size() > 1 else "")
	print("%s: %s" % [what, "alles gut" if fails == 0 else "%d Fehler" % fails])
	get_tree().quit(1 if fails else 0)

func _hockey() -> void:
	for net: Array in NETS:
		var wrong: PackedFloat32Array = []
		var same := 0
		var sum := [0, 0]
		var len_ := 0.0
		var stuck := 0.0
		var again := 0
		for g in 8:
			var s: Array[HockeySim] = [HockeySim.new([1, 2], 1, true, g), HockeySim.new([1, 2], 2, false, g)]
			s[0].mallet(1).bot = true
			s[1].mallet(2).bot = true
			var w: Array[Wire] = [Wire.new(), Wire.new()]
			for x in w:
				x.delay = net[1]
				x.jitter = net[2]
				x.loss = net[3]
			var t := 0.0
			Meter._on = true
			Meter._wrong = []
			while t < 90 and not (s[0].over() and s[1].over()):
				t += 1.0 / 60
				for i in 2:
					var me := s[i]
					for m: Array in w[1 - i].get_(t):
						if m[0] == "s":
							me.take(m[1], m[2])
						elif m[0] == "a":
							me.again(m[1], m[2])
						else:
							me.score(m[1], m[2], m[3])
					me.run_to(t)
					for e: Array in me.news:
						if e[0] == "goal":
							w[i].put(t, ["g", e[1], me.goals[e[1]], e[2]], true)
						elif e[0] == "again":
							w[i].put(t, ["a", e[1], e[2]], true)
							again += 1
					stuck = maxf(stuck, me.time() - me.rest_t)
					me.news.clear()
					w[i].put(t, ["s", me.time(), me.pack()])
					ok(absf(me.p.x) <= HockeySim.W and absf(me.p.y) <= HockeySim.L + 0.5 and me.p.is_finite(), "Puck auf dem Tisch %s" % me.p)
			wrong.append_array(Meter._wrong)
			same += 1 if s[0].goals == s[1].goals else 0
			sum[0] += s[0].goals[0]
			sum[1] += s[0].goals[1]
			len_ += t
		ok(stuck < 6.5, "Puck liegt nie lange fest (%.1f s)" % stuck)
		ok(same == 8, "%s: gleicher Endstand auf beiden Handys (%d von 8)" % [net[0], same])
		print("Hockey, %s: gleicher Endstand %d/8, Tore %s, neu eingeworfen %d, im Schnitt %.0f s, Korrektur Mitte %.1f cm, 95 %% unter %.1f, 99 %% unter %.1f cm" % [net[0], same, sum, again, len_ / 8, Meter.pick(wrong, 0.5), Meter.pick(wrong, 0.95), Meter.pick(wrong, 0.99)])

func _ice() -> void:
	for net: Array in NETS:
		var wrong: PackedFloat32Array = []
		var same := 0
		var len_ := 0.0
		var wins := [0, 0, 0, 0]
		for g in 10:
			var ids := [1, 2, -1, -2]
			var s: Array[IceSim] = [IceSim.new(ids, 1, true, g), IceSim.new(ids, 2, false, g)]
			s[0].body(1).bot = true
			s[1].body(2).bot = true
			var w: Array[Wire] = [Wire.new(), Wire.new()]
			for x in w:
				x.delay = net[1]
				x.jitter = net[2]
				x.loss = net[3]
			var t := 0.0
			Meter._on = true
			Meter._wrong = []
			var extra := 0.0
			while t < 70 and extra < 0.4:
				t += 1.0 / 60
				if s[0].over():
					extra += 1.0 / 60
				for i in 2:
					var me := s[i]
					for m: Array in w[1 - i].get_(t):
						if m[0] == "s":
							me.take(m[1], m[2])
						else:
							me.hear(m[1], m[2])
					me.run_to(t)
					me.news.clear()
					for m: Array in me.mail:
						w[i].put(t, ["e", m[0], m[1]], true)
					me.mail.clear()
					w[i].put(t, ["s", me.time(), me.pack()])
			wrong.append_array(Meter._wrong)
			len_ += t
			var a := s[0].scores()
			var b := s[1].scores()
			same += 1 if a == b or _order(a) == _order(b) else 0
			wins[ids.find(_order(a)[0])] += 1
		ok(same >= 9, "%s: gleiche Reihenfolge auf beiden Handys (%d von 10)" % [net[0], same])
		print("Eisscholle, %s: gleiche Reihenfolge %d/10, Siege %s, im Schnitt %.0f s, Korrektur Mitte %.1f cm, 95 %% unter %.1f, 99 %% unter %.1f cm" % [net[0], same, wins, len_ / 10, Meter.pick(wrong, 0.5), Meter.pick(wrong, 0.95), Meter.pick(wrong, 0.99)])

func _order(sc: Dictionary) -> Array:
	var k := sc.keys()
	k.sort_custom(func(a: int, b: int) -> bool: return sc[a] > sc[b])
	return k

## Vergleicht mit Zahlen aus der Web-Version (test/disc.json, gebaut von test/disc.test.ts)
func _disc(_x: String) -> void:
	var data: Array = JSON.parse_string(FileAccess.get_file_as_string("res://test/disc.json"))
	var far := 0.0
	var flights := 0
	for g: Dictionary in data:
		var c := DiscSim.course(int(g.seed))
		for i in 5:
			var a: Dictionary = c[i]
			var b: Dictionary = g.lanes[i]
			ok(a.kind == b.kind, "Bahn %s statt %s" % [a.kind, b.kind])
			far = maxf(far, maxf(absf(a.basket[0] - b.basket[0]), absf(a.basket[1] - b.basket[1])))
			ok(a.trees.size() == b.trees.size() and a.best.size() == b.best.size(), "Bäume und Würfe gleich viele")
			for q in a.trees.size():
				far = maxf(far, absf(a.trees[q][0] - b.trees[q][0]) + absf(a.trees[q][1] - b.trees[q][1]))
			for f: Dictionary in b.flights:
				var r := DiscSim.fly(a, f.w)
				flights += 1
				ok(r.hit == f.hit and r.tree == f.tree and r.path.size() == int(f.n) and absf(r.sec * 1000 - f.ms) < 1.5, "Flug gleich: %s" % [f])
	ok(far < 1e-6, "Bahnen gleich, größter Abstand %f" % far)
	for q: Dictionary in JSON.parse_string(FileAccess.get_file_as_string("res://test/strokes.json")):
		var k := DiscSim.stroke_of(q.pts, q.loaded, q.circled)
		if q.k == null:
			ok(k.is_empty(), "kein Wurf")
		else:
			ok(not k.is_empty() and k.tight == q.k.tight and absf(k.bow - q.k.bow) < 1e-6 and absf(k.du - q.k.du) < 1e-6 and absf(k.dv - q.k.dv) < 1e-6, "Zug gleich: %s / %s" % [k, q.k])
	print("Kreiselwurf: %d Spiele, %d Flüge gleich wie in der Web-Version, größte Abweichung der Bahnen %.10f" % [data.size(), flights, far])
	var ends := []
	for g in 40:
		var b := DiscSim.bot(DiscSim.course(g), g)
		ends.append(b[-1][0] if b[-1][1] == 4 and b[-1][3].hit else 80.0)
	ends.sort()
	print("  Bot fertig nach %.0f / %.0f / %.0f s (schnell, mittel, langsam)" % [ends[4], ends[20], ends[36]])
