extends Node
## Prüfung ohne Bild und ohne echtes Netz: zwei Handys mit gedachter Verzögerung. -- laden | hockey | ecken | ice | schlange | disc | buch | regeln | spiele | bots | lauf | bretter | musik
## Mit „neu“ schreibt Godot die Vergleichszahlen selbst neu (test/*.json). Nur, wenn sich Regeln mit Absicht geändert haben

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
	if what in ["laden", "alle"]:
		_load("res://")
	if what in ["hockey", "alle"]:
		_hockey()
	if what in ["ecken", "alle"]:
		await _corners()
	if what in ["ice", "alle"]:
		_ice()
	if what in ["schlange", "alle"]:
		SpieleTest.schlange(ok)
		SpieleTest.strand(ok)
		SpieleTest.disco(ok)
		SpieleTest.skewer(ok)
		SpieleTest.sand(ok)
		SpieleTest.golf(ok)
		SpieleTest.flipper(ok)
	if what in ["disc", "alle"]:
		_disc("")
	if what in ["bretter", "alle"]:
		BretterTest.paths(ok)
		BretterTest.lines(ok)
		BretterTest.dice(ok)
	if what in ["musik", "alle"]:
		MusikTest.run(ok)
	if what == "neu" and a.size() > 1 and a[1] == "regeln":
		RegelTest.replay(ok, 0, 1, "", true)
	elif what == "neu" and a.size() > 1 and a[1] == "disc":
		_disc("neu")
	elif what == "neu" and a.size() > 1 and a[1] == "bots":
		BotsTest.run(ok, "", true)
	elif what == "neu" and a.size() > 2 and a[1] == "spiele":
		# Nur ein Spiel: neu spiele <Spiel>
		SpieleTest.run(ok, a[2], "res://test/spiele.json", true)
	elif what == "neu":
		RegelTest.replay(ok, 0, 1, "", true)
		SpieleTest.run(ok, "", "res://test/spiele.json", true)
		BotsTest.run(ok, "", true)
		_disc("neu")
	if what in ["buch", "alle"]:
		_buch()
	if what in ["regeln", "alle"]:
		RegelTest.ready(ok)
		RegelTest.dice(ok)
		RegelTest.variety(ok)
		RegelTest.modes(ok)
		RegelTest.arrive(ok)
		RegelTest.itch(ok)
		RegelTest.replay(ok, int(a[1]) if a.size() > 1 else 0, int(a[2]) if a.size() > 2 else 1, a[3] if a.size() > 3 else "")
	if what in ["spiele", "alle"]:
		SpieleTest.run(ok, a[1] if a.size() > 1 else "", a[2] if a.size() > 2 else "res://test/spiele.json")
	if what in ["bots", "alle"]:
		BotsTest.run(ok, a[1] if a.size() > 1 else "")
	if what in ["lauf", "alle"]:
		SpieleTest.lauf(ok, func(net: Array) -> Wire:
			var w := Wire.new()
			w.delay = net[1]
			w.jitter = net[2]
			w.loss = net[3]
			return w, [NETS[1], NETS[2], NETS[3]], a[1] if a.size() > 1 else "")
	print("%s: %s" % [what, "alles gut" if fails == 0 else "%d Fehler" % fails])
	get_tree().quit(1 if fails else 0)

## Eine Liste schreiben, je Eintrag eine Zeile
## only: nur Runden dieses Spiels neu schreiben, die anderen Zeilen bleiben Zeichen für Zeichen
static func save(file: String, list: Array, only := "") -> void:
	var old := FileAccess.get_file_as_string(file).split("\n") if only != "" else PackedStringArray()
	var whole := RegEx.create_from_string("(?<=\\d)\\.0(?=[,\\]}])")
	var f := FileAccess.open(file, FileAccess.WRITE)
	f.store_string("[\n" + ",\n".join(range(list.size()).map(func(i: int) -> String:
		if only != "" and list[i].game != only:
			return old[i + 1].trim_suffix(",")
		return whole.sub(JSON.stringify(list[i], "", false, true), "", true))) + "\n]\n")
	print("geschrieben: ", file)

## Lässt sich jedes Skript laden?
func _load(dir: String) -> void:
	for d in DirAccess.get_directories_at(dir):
		if not d.begins_with("."):
			_load(dir + d + "/")
	for f in DirAccess.get_files_at(dir):
		if f.ends_with(".gd"):
			var g := load(dir + f) as GDScript
			ok(g != null and g.can_instantiate(), "%s%s lädt nicht" % [dir, f])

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
			while t < 240 and not (s[0].over() and s[1].over()):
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

## Wo der Puck die Grundlinie erreicht, mit Banden
func _fly_x(p: Vector2, v: Vector2, side: float) -> float:
	for i in 2000:
		if p.y * side > HockeySim.L - HockeySim.PUCK:
			break
		p += v * HockeySim.STEP
		var q := HockeySim._within(p)
		if q != p:
			v = v.bounce((q - p).normalized())
			p = q
	return p.x

## Kein Tor neben dem Tor: Bots spielen viele Partien, danach drückt ein Schläger den Puck aus allen Richtungen in die Ecken
func _corners() -> void:
	const POST := HockeySim.GOAL / 2
	var tie := 0
	var late := 0
	var most := 0.0
	var beside := 0
	var own := 0
	var again := 0
	var sum := [0, 0]
	for g in 60:
		var s := HockeySim.new([1, 2] if g < 30 else [1, 2, -1, -2], 1, true, 500 + g)
		for m in s.mallets:
			m.bot = true
			m.mine = true
		var x := 0.0
		var by := 0
		# Wäre der Puck auch ohne die letzte Berührung ins Tor gegangen? Dann war es nur schlecht gehalten
		var aimed := false
		while not s.over() and s.time() < 600:
			var p := s.p
			var v := s.v
			s.step()
			if s.owner != by or s.n == 0:
				by = s.owner
				var side := HockeySim._side(s.mallet(by).team)
				aimed = v.y * side > 0.5 and absf(_fly_x(p, v, side)) < POST
			for e: Array in s.news:
				if e[0] == "goal":
					sum[e[1]] += 1
					beside += 1 if absf(x) > POST else 0
					own += 1 if s.mallet(by).team != e[1] and not aimed else 0
				again += 1 if e[0] == "again" else 0
			s.news.clear()
			x = s.p.x
			by = s.owner
		tie += int(s.goals[0] == s.goals[1])
		late += int(s.time() > HockeySim.TIME + 0.1)
		most = maxf(most, s.time() - HockeySim.TIME)
	print("Hockey, 60 Partien nur mit Bots: Tore %s, %d davon neben dem Tor, %d echte Eigentore, %d-mal neu eingeworfen, %d-mal Verlängerung (längste %.0f s)" % [sum, beside, own, again, late, most])
	ok(most < 90, "Die Verlängerung zieht sich nicht (%.0f s)" % most)
	ok(tie == 0, "Kein Hockey endet unentschieden (%d von 60)" % tie)
	ok(beside == 0, "Kein Puck geht neben dem Tor durch die Bande (%d)" % beside)
	ok(own * 5 < sum[0] + sum[1], "Bots schießen selten ins eigene Tor (%d)" % own)
	ok(again < 10, "Bots klemmen den Puck selten fest (%d-mal neu eingeworfen)" % again)
	var out := 0
	var deep := 0.0
	var pinned := 0
	var loud := 0
	var r := Rng.new(77)
	for g in 400:
		var s := HockeySim.new([1, 2], 1, false, g)
		var m := s.mallet(1)
		s.p = Vector2(-1.0 if g % 2 else 1.0, 1) * Vector2(1.1 + r.next() * 0.7, 2.2 + r.next() * 0.7)
		s.v = Vector2.ZERO
		m.p = s.p + Vector2.from_angle(r.next() * TAU) * 0.7
		var stay := 0.0
		var told := 0
		for k in 720:
			# Schiebt immer weiter auf den Puck zu, bis in die Ecke
			m.to = s.p + (s.p - m.p) * 0.6
			s.step()
			# Jede Meldung macht Ton, Funken und lässt das Handy zittern
			told = told * int(k % 240 > 0) + s.news.size()
			loud = maxi(loud, told)
			s.news.clear()
			if s.time() < s.live:
				break
			if absf(s.p.y) > HockeySim.L and absf(s.p.x) > POST:
				out += 1
				break
			deep = maxf(deep, HockeySim.PUCK + HockeySim.MALLET - s.p.distance_to(m.p))
			stay = stay + HockeySim.STEP if s.v.length() < 0.3 else 0.0
			if stay > 2:
				pinned += 1
				break
	print("Hockey, 400-mal in die Ecke gedrückt: %d-mal durch die Bande, %d-mal eingeklemmt, Schläger steckt höchstens %.1f cm im Puck" % [out, pinned, deep * 100])
	ok(out == 0, "Kein Puck lässt sich durch die Ecke drücken (%d von 400)" % out)
	ok(deep < 0.05, "Schläger und Puck stecken nicht ineinander (%.1f cm)" % (deep * 100))
	ok(loud <= 30, "Ein eingeklemmter Puck stößt nicht in jedem Schritt an (höchstens %d-mal in einer Sekunde)" % loud)
	await _shaking()

## Ein Handy, das für jedes Vibrieren 60 ms braucht, darf das Spiel nicht aufhalten
func _shaking() -> void:
	var did := [0]
	var real := Sfx.vibrate
	Sfx.vibrate = func(_ms: int, _strength: float) -> void:
		OS.delay_msec(60)
		did[0] += 1
	var t := Time.get_ticks_msec()
	for i in 100:
		Sfx.buzz(10 + i)
	t = Time.get_ticks_msec() - t
	await get_tree().create_timer(0.5).timeout
	Sfx.vibrate = real
	print("Vibrieren, 100 Wünsche auf einmal: %d ms Wartezeit, %d-mal vibriert" % [t, did[0]])
	ok(t < 50, "Vibrieren hält das Spiel nicht an (%d ms)" % t)
	ok(did[0] > 0 and did[0] < 8, "Vibrieren staut sich nicht auf (%d-mal)" % did[0])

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

## Vergleicht mit festgehaltenen Zahlen (test/disc.json, test/strokes.json)
func _disc(x: String) -> void:
	var data: Array = JSON.parse_string(FileAccess.get_file_as_string("res://test/disc.json"))
	var far := 0.0
	var flights := 0
	for g: Dictionary in data:
		var c := DiscSim.course(int(g.seed))
		if x == "neu":
			for i in 5:
				for k: String in ["kind", "basket", "trees", "movers", "best"]:
					g.lanes[i][k] = c[i][k]
				for f: Dictionary in g.lanes[i].flights:
					var r := DiscSim.fly(c[i], f.w)
					f.merge({hit = r.hit, tree = r.tree, n = r.path.size(), ms = r.sec * 1000}, true)
		for i in 5:
			var a: Dictionary = c[i]
			var b: Dictionary = g.lanes[i]
			ok(a.kind == b.kind, "Bahn %s statt %s" % [a.kind, b.kind])
			far = maxf(far, maxf(absf(a.basket[0] - b.basket[0]), absf(a.basket[1] - b.basket[1])))
			ok(a.trees.size() == b.trees.size() and a.best.size() == b.best.size() and a.movers.size() == b.movers.size(), "Bäume, Schafe und Würfe gleich viele")
			for q in a.trees.size():
				far = maxf(far, absf(a.trees[q][0] - b.trees[q][0]) + absf(a.trees[q][1] - b.trees[q][1]))
			for f: Dictionary in b.flights:
				var r := DiscSim.fly(a, f.w)
				flights += 1
				ok(r.hit == f.hit and r.tree == f.tree and r.path.size() == int(f.n) and absf(r.sec * 1000 - f.ms) < 1.5, "Flug gleich: %s" % [f])
	ok(far < 1e-6, "Bahnen gleich, größter Abstand %f" % far)
	var strokes: Array = JSON.parse_string(FileAccess.get_file_as_string("res://test/strokes.json"))
	for q: Dictionary in strokes:
		var k := DiscSim.stroke_of(q.pts)
		if x == "neu":
			q.k = null if k.is_empty() else {tight = k.tight, bow = k.bow, du = k.du, dv = k.dv}
		if q.k == null:
			ok(k.is_empty(), "kein Wurf")
		else:
			ok(not k.is_empty() and k.tight == q.k.tight and absf(k.bow - q.k.bow) < 1e-6 and absf(k.du - q.k.du) < 1e-6 and absf(k.dv - q.k.dv) < 1e-6, "Zug gleich: %s / %s" % [k, q.k])
	# Weiter Bogen, weite Kurve; mit zittriger Hand gerade gezogen bleibt gerade
	for b: float in [-1.8, -1.2, -0.6, 0.0, 0.6, 1.2, 1.8]:
		var pts := []
		for i in 21:
			var a := -b / 2 + b * i / 20.0
			var p := Vector2(0, i / 20.0) if b == 0 else Vector2(cos(b / 2) - cos(a), sin(a) + sin(b / 2)) / (2 * sin(b / 2))
			pts.append([p.x * 0.4 + sin(i * 2.1) * 0.004, p.y * 0.4])
		var k := DiscSim.stroke_of(pts)
		ok(absf(k.bow - b) < 0.12 and k.tight == (b == 0), "Bogen %.1f gezogen, %.2f geworfen" % [b, k.bow])
	if x == "neu":
		save("res://test/disc.json", data)
		save("res://test/strokes.json", strokes)
	print("Kreiselwurf: %d Spiele, %d Flüge wie festgehalten, größte Abweichung der Bahnen %.10f" % [data.size(), flights, far])
	var ends := []
	for g in 40:
		var b := DiscSim.bot(DiscSim.course(g), g)
		ends.append(b[-1][0] if b[-1][1] == 4 and b[-1][3].hit else 80.0)
	ends.sort()
	print("  Bot fertig nach %.0f / %.0f / %.0f s (schnell, mittel, langsam)" % [ends[4], ends[20], ends[36]])

## Das Sammelbuch: nichts geht verloren, nichts läuft voll, und von anderen Geräten kommt nur Brauchbares hinein
func _buch() -> void:
	var dir := "user://pruef-buch/"
	DirAccess.make_dir_recursive_absolute(dir)
	for f in DirAccess.get_files_at(dir):
		DirAccess.remove_absolute(dir + f)
	var start := func() -> Node:
		var b: Node = load("res://buch.gd").new()
		b.dir = dir
		add_child(b)
		return b
	var a: Node = start.call()
	var k: String = a.key
	a.add("Runde eins")
	a.add("zuletzt Hockey")
	# Absturz: Das Buch wird nicht zugemacht
	a._clean = false
	a.free()
	a = start.call()
	ok(a.key == k and "\n".join(a.lines).contains("Runde eins"), "Buch bleibt über einen Neustart erhalten")
	ok("\n".join(a.lines).contains("endete die App unerwartet, zuletzt: ") and "\n".join(a.lines).contains("zuletzt Hockey"), "Absturz wird bemerkt")
	a.free()
	a = start.call()
	ok("\n".join(a.lines).count("unerwartet") == 1, "ordentliches Ende ist kein Absturz")
	for i in 3000:
		a.add("Zeile %d, etwas länger, damit das Buch voll wird" % i)
	ok(FileAccess.get_file_as_string(dir + "buch.txt").length() < a.MOST * 1.4 and a.lines[-1].contains("Zeile 2999"), "Buch läuft nicht voll, das Neueste bleibt")
	var send := func(key: String, text: String, size := -1) -> void:
		var raw := text.to_utf8_buffer()
		a._take(key, "Probe 6 | Testhandy, Android 16", raw.size() if size < 0 else size, raw.compress(FileAccess.COMPRESSION_DEFLATE))
	send.call("0123abcd", "17:00:00 Größe und Äpfel\n17:00:01 zwei")
	ok(a.friends.size() == 1 and a.report().contains("Größe und Äpfel\n17:00:01 zwei") and a.report().contains("2 Handys"), "Buch des anderen steht im Bericht")
	send.call("0123abcd", "17:00:00 neuer Stand")
	ok(a.friends.size() == 1 and a.report().contains("neuer Stand") and not a.report().contains("Äpfel"), "neuer Stand ersetzt den alten")
	send.call(a.key, "eigener Name")
	send.call("../../ab", "fremder Weg")
	send.call("0123abce", "zu groß", 99999999)
	ok(a.friends.size() == 1, "Unbrauchbares bleibt draußen")
	for i in 9:
		send.call("0000000%d" % i, "Handy %d" % i)
	ok(a.friends.size() == a.FRIENDS and Array(DirAccess.get_files_at(dir)).filter(func(f: String) -> bool: return f.begins_with("freund-")).size() == a.FRIENDS, "höchstens fünf Bücher von anderen")
	a.clear()
	ok(a.friends.is_empty() and a.lines.size() == 1, "Löschen räumt alles weg")
	a.free()
