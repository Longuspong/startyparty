class_name RegelTest
## Spielt die Partien aus der Web-Version nach (test/partien.json, erzeugt von test/partien.mjs). Jeder Spielstand muss gleich sein.
## Dazu die Regeln, die nie wieder kaputtgehen dürfen („Bereit“).

## Ergebnisse zum Schein, dieselben wie in partien.ts
class Pretend:
	func bot_run(diff: String, sd: int, id: String, _teams: Array, _players: Dictionary) -> Dictionary:
		var sum := 0
		for c in id.to_ascii_buffer():
			sum += c
		var r := Rng.new(sd + sum * 7919 + diff.length())
		var score := r.whole(0, 40)
		var fin := r.whole(4000, dur)
		var steps := []
		for i in [1, 2, 3, 4]:
			steps.append([floorf(fin * i / 5.0), floorf(score * i / 5.0)])
		return {score = score, fin = fin, steps = steps}
	func bot_tick(diff: String, rng: Rng, dt: float) -> float:
		return dt / 1000.0 * {easy = 4.6, medium = 6.3, hard = 7.7}[diff] * (0.75 + rng.next() * 0.5)
	var dur := 0

## Zwischenstände haben Nachkommastellen: auf Hundertstel
static func canon(s: Dictionary) -> String:
	var ph: Dictionary = s.phase.duplicate()
	ph.erase("power")
	for k: String in ["live", "scores", "bots"]:
		if ph.has(k):
			var d := {}
			for id: String in ph[k]:
				d[id] = floori(ph[k][id] * 100.0 + 0.5)
			ph[k] = d
	var out := s.duplicate()
	out.phase = ph
	return JSON.stringify(out, "", true)

## Partien part, part + of, part + 2 of … (mehrere Programme teilen sich die Arbeit). full = Ordner mit allen Spielständen
static func replay(ok: Callable, part := 0, of := 1, full := "") -> void:
	for m: Dictionary in Spiele.all():
		var p := Pretend.new()
		p.dur = m.duration
		Spiele.parts[m.id] = p
	var games: Array = JSON.parse_string(FileAccess.get_file_as_string(full.path_join("partien.json") if full != "" else "res://test/partien.json"))
	var states := 0
	var kinds := {}
	for i in range(part, games.size(), of):
		var g: Dictionary = games[i]
		var want: PackedStringArray = FileAccess.get_file_as_string("%s/%d.txt" % [full, i]).split("\n") if full != "" else PackedStringArray()
		var log := {n = 0, hash = "", bad = ""}
		var box := [Partie.new("TEST", g.display, int(g.seed))]
		var seen := func() -> void:
			var s: Dictionary = box[0].s
			log.n += 1
			kinds[s.phase.get("kind", s.phase.k)] = true
			var text := canon(s)
			if log.n % 7 == 0:
				text += canon(Partie.visible_to(s, "h1")) + canon(Partie.visible_to(s, ""))
			log.hash = (log.hash + text).md5_text()
			if log.bad == "" and want.size() and (log.n > want.size() or want[log.n - 1] != text):
				log.bad = _first(want[log.n - 1] if log.n <= want.size() else "", text)
				log.at = log.n
			if log.bad == "" and log.n % 25 == 0 and g.checks.size() >= log.n / 25 and log.hash.left(6) != g.checks[log.n / 25 - 1]:
				log.bad = "anderer Spielstand"
				log.at = log.n
		box[0].changed.connect(seen)
		var wall := 0.0
		for a: Array in g.acts:
			var p: Partie = box[0]
			p.advance(a[0] - wall)
			wall = a[0]
			var from: String = a[1] if a[1] != null else ""
			var act: Dictionary = a[2]
			match act.t:
				"rt":
					p.rt_done(act.scores)
				"local":
					p.add_local(from, act.name, act.char)
				"reload":
					# Wie im Speicher des Handys: einmal zu Bytes und zurück
					p.changed.disconnect(seen)
					p.close()
					p = Partie.new("TEST", g.display, int(act.seed), bytes_to_var(var_to_bytes(p.s)))
					box[0] = p
					p.changed.connect(seen)
				_:
					p.dispatch(from, act, a[3] == 1)
			if log.bad != "":
				break
		if log.bad == "":
			box[0].advance(600000)
		box[0].changed.disconnect(seen)
		box[0].close()
		states += log.n
		ok.call(log.bad == "" and log.hash == g.hash and log.n == int(g.emits), "Partie %d (%d) weicht ab bei Spielstand %s von %d: %s" % [i, g.seed, log.get("at", log.n), g.emits, log.bad])
	print("Regeln: %d Spielstände wie in der Web-Version, gesehen: %s" % [states, " ".join(kinds.keys())])
	Spiele.parts.clear()

static func _first(a: String, b: String) -> String:
	var i := 0
	while i < mini(a.length(), b.length()) and a[i] == b[i]:
		i += 1
	return "\n  Web:   …%s\n  Godot: …%s" % [a.substr(maxi(0, i - 90), 200), b.substr(maxi(0, i - 90), 200)]

# ---------- „Bereit“: Ein Minispiel startet nie von allein ----------

const HOUR := 3600000.0

## Partie „Nur Minispiele“ bis zur Erklärung des ersten Spiels, Glücksrad fertig gedreht
static func _intro(names: Array, game := "tower", away := "") -> Partie:
	var p := Partie.new("TEST", "tv", 5)
	for n: String in names:
		p.dispatch(n, {t = "join", name = n, char = "fox"})
	p.dispatch("", {t = "settings", patch = {total = 4, mgOnly = true, mgPick = game, rounds = 3}}, true)
	p.dispatch("", {t = "start"}, true)
	if away != "":
		p.set_connected(away, false)
	p.advance(5000)
	return p

## Zeit vergehen lassen. Was passiert danach gerade?
static func _later(p: Partie, ms: float) -> String:
	p.advance(ms)
	return p.s.phase.k

static func ready(ok: Callable) -> void:
	for m: Dictionary in Spiele.all():
		Spiele.parts[m.id] = Pretend.new()
		Spiele.parts[m.id].dur = m.duration
	var all: Array[Partie] = []
	for names: Array in [["h1"], ["h1", "h2"]]:
		all.append(_intro(names))
		ok.call(_later(all[-1], HOUR) == "mgIntro", "Niemand tippt: Es muss auch nach einer Stunde noch warten")
	var p := _intro(["h1", "h2"])
	all.append(p)
	p.dispatch("h1", {t = "ready"})
	ok.call(_later(p, HOUR) == "mgIntro", "Einer fehlt noch: Es muss warten")
	p.dispatch("h1", {t = "practice", on = true})
	p.dispatch("h2", {t = "ready"})
	ok.call(_later(p, HOUR) == "mgIntro", "Üben hebt „Bereit“ auf")
	p.dispatch("h1", {t = "practice", on = false})
	ok.call(_later(p, HOUR) == "mgIntro", "Nach dem Üben startet nichts ohne neues „Bereit“")
	p.dispatch("h1", {t = "ready"})
	ok.call(_later(p, 2000) == "mgPlay", "Mit dem letzten „Bereit“ geht es los")
	p = _intro(["h1", "h2"])
	all.append(p)
	p.dispatch("h1", {t = "ready"})
	for a: Dictionary in [{t = "hurry"}, {t = "skip"}, {t = "ready"}, {t = "ok"}]:
		p.dispatch("", a, true)
	ok.call(_later(p, 60000) == "mgIntro", "Zu früh gedrängelt: Es muss warten")
	p.dispatch("h1", {t = "hurry"})
	ok.call(_later(p, 60000) == "mgIntro", "Nur der Gastgeber darf drängeln")
	p.dispatch("", {t = "hurry"}, true)
	ok.call(p.s.phase.hurry == "on" and _later(p, 9000) == "mgIntro" and _later(p, 2000) == "mgPlay", "Der Gastgeber drängelt: erst Countdown, dann los")
	p = _intro(["h1", "h2"])
	all.append(p)
	p.dispatch("h1", {t = "ready"})
	p.set_connected("h2", false)
	ok.call(_later(p, 5000) == "mgIntro", "Kurz weg zählt nicht als bereit")
	p.set_connected("h2", true)
	ok.call(_later(p, HOUR) == "mgIntro", "Wer zurückkommt, tippt selbst")
	p.set_connected("h2", false)
	ok.call(_later(p, 20000) == "mgPlay", "Länger weg: Der Bot springt ein")
	p = _intro(["h1", "h2"], "tower", "h2")
	all.append(p)
	p.set_connected("h2", true)
	p.dispatch("h1", {t = "ready"})
	ok.call(_later(p, 60000) == "mgIntro", "Beim Erklären zurück: Das Spiel wartet auf ihn")
	p.dispatch("h2", {t = "ready"})
	p = Partie.new("TEST", "tv", 6, bytes_to_var(var_to_bytes(p.s)))
	all.append(p)
	for h: String in ["h1", "h2"]:
		p.set_connected(h, true)
	ok.call(_later(p, 60000) == "mgIntro", "Nach einem Neustart beim Gastgeber tippen alle noch einmal")
	# Beim 3-2-1 sind alle weg: Das Spiel läuft trotzdem ordentlich zu Ende
	p = _intro(["h1"], "ice")
	all.append(p)
	p.dispatch("h1", {t = "ready"})
	p.advance(1000)
	p.set_connected("h1", false)
	ok.call(_later(p, 30000) == "mgPlay", "Alle weg beim 3-2-1: Das Spiel darf nicht abbrechen")
	p.rt_done({h1 = 3, bot1 = 9, bot2 = 1, bot3 = 2})
	ok.call(_later(p, 2000) == "mgResult" and p.s.phase.winners == ["bot1"], "Ergebnis kommt vom Spiel")
	# Unsinn von einem anderen Gerät darf nichts durcheinanderbringen
	for a: Dictionary in [{}, {t = 5}, {t = "join"}, {t = "settings", patch = 3}, {t = "branch", to = "x"}, {t = "score", value = "viel"}, {t = "shop", items = 7}, {t = "bee", pid = 4}, {t = "setTeam", pid = 3}, {t = "live", value = NAN}, {t = "setChar"}, {t = "roll", power = "voll"}]:
		p.dispatch("h1", a, true)
	ok.call(p.s.phase.k == "mgResult", "Unsinnige Eingaben werden übergangen")
	for x in all:
		x.close()
	Spiele.parts.clear()
	print("„Bereit“ geprüft")
