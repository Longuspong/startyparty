class_name RegelTest
## Spielt festgehaltene Partien nach (test/partien.json). Jeder Spielstand muss gleich sein.
## Dazu die Regeln, die nie wieder kaputtgehen dürfen („Bereit“).

## Ergebnisse zum Schein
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
	# Mitschrift für den Bonus-Pokal: geprüft wird sie in tale()
	out.erase("tale")
	return JSON.stringify(out, "", true)

## Der Bonus-Pokal wird Schritt für Schritt aufgelöst: Zusammen müssen die Schritte genau die Endwerte ergeben,
## und bis auf die gezählten Ausnahmen darf kein Rest übrig bleiben, den niemand erklären kann
static func tale(ok: Callable, s: Dictionary, had: Dictionary) -> void:
	var id: String = s.bonus
	var sum := {}
	var steps := Bonus.tale(s, id)
	for q: Dictionary in steps:
		ok.call(q.title != "" and ResourceLoader.exists("res://art/bild/%s.webp" % q.get("pic", "")), "Bonus-Pokal %s: Schritt ohne Name oder Bild: %s" % [id, q])
		for pid: String in q.add:
			sum[pid] = sum.get(pid, 0) + q.add[pid]
			ok.call(q.add[pid] % int(q.each) == 0, "Bonus-Pokal %s: krumme Zahl in %s" % [id, q])
	for pid: String in s.players:
		ok.call(sum.get(pid, 0) == Bonus.value(s.players[pid], id), "Bonus-Pokal %s: %s hat %d, die Schritte ergeben %d" % [id, pid, Bonus.value(s.players[pid], id), sum.get(pid, 0)])
	ok.call(not steps.any(func(q: Dictionary) -> bool: return q.title in ["Alles zusammen", "Und noch dazu"]), "Bonus-Pokal %s: nicht alles mitgeschrieben" % id)
	had[id] = had.get(id, 0) + 1

## Eine Eingabe ausführen: [Zeit, wer (null = Fernseher), was, vom Gastgeber?]
static func _act(box: Array, a: Array, display: String, seen: Callable) -> void:
	var p: Partie = box[0]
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
			box[0] = Partie.new("TEST", display, int(act.seed), bytes_to_var(var_to_bytes(p.s)))
			box[0].changed.connect(seen)
		_:
			p.dispatch(from, act, a[3] == 1)

## Was tippt gerade jemand? Meistens das, was passt, manchmal Unfug, dazu Kommen und Gehen, Pause und Neustart.
## gone = wer schon in der Lobby gegangen ist, bleibt weg. Leer = niemand tippt
static func _tap(p: Partie, r: Rng, gone: Array) -> Array:
	var s := p.s
	var ph: Dictionary = s.phase
	var boss: Variant = s.hostPid if s.get("hostPid") else null
	var all: Array = p.humans().map(func(h: Dictionary) -> String: return h.id).filter(func(id: String) -> bool: return id not in gone)
	var on := all.filter(func(id: String) -> bool: return s.players[id].connected)
	if s.get("paused", false):
		return [boss, {t = "pause", on = false}, 1] if r.next() < 0.5 else []
	for id: String in all:
		if id not in on and r.next() < 0.25:
			return [id, {t = "join", name = id, char = "fox"}, 0]
	var who: Variant = r.pick(on) if on.size() else null
	var luck := r.next()
	if who != null:
		if luck < 0.02 and who != boss:
			return [who, {t = "leave"}, 0]
		if luck < 0.03:
			return [null, {t = "reload", seed = r.whole(1, 999999)}, 0]
		if luck < 0.05:
			return [boss, {t = "pause", on = true}, 1]
		if luck < 0.09:
			# Unfug: falsche Phase, nicht an der Reihe, nicht der Gastgeber
			return [who, r.pick([{t = "start"}, {t = "setChar", char = "bear"}, {t = "roll"}, {t = "score", value = 7}, {t = "live", value = 3}, {t = "duel", pid = who},
				{t = "pause", on = true}, {t = "skip"}, {t = "hurry"}, {t = "buy", yes = true}, {t = "shop", items = ["big"]}, {t = "branch", to = 3}, {t = "ready"}]), 0]
	if ph.get("hurry", "") == "can" and r.next() < 0.4:
		return [boss, {t = "hurry"}, 1]
	if ph.k in ["show", "mgResult", "final"] and r.next() < 0.06:
		return [boss, {t = "skip"}, 1]
	var yes := r.next() < 0.75
	var me: String = ph.get("pid", "")
	if me in on:
		match ph.k:
			"turn":
				var bag: Array = s.players[me].items
				if bag.size() and not ph.usedItem and r.next() < 0.6:
					return [me, {t = "item", item = r.pick(bag), pid = r.pick(s.order)}, 0]
				return [me, {t = "shake", on = true}, 0] if not ph.get("shake", false) and yes else [me, {t = "roll", power = 0.5}, 0]
			"branch":
				return [me, {t = "branch", to = float(r.pick(ph.options))}, 0]
			"trophy":
				return [me, {t = "buy", yes = yes} if ph.canBuy else {t = "ok"}, 0]
			"shop":
				return [me, {t = "shop", items = Partie.SHOP.map(func(o: Dictionary) -> String: return o.item).filter(func(_o: String) -> bool: return r.next() < 0.5)}, 0]
			"ferry", "plant":
				return [me, {t = ph.k, yes = yes}, 0]
			"bee":
				var cup: bool = ph.options.size() and (yes or ph.loot.is_empty())
				return [me, {t = "bee", pid = r.pick(ph.options if cup else ph.loot), what = "trophy" if cup else "confetti"}, 0]
			"duel":
				return [me, {t = "duel", pid = r.pick(ph.options)}, 0]
	match ph.k:
		"order":
			return [who, {t = "roll"}, 0] if who != null else []
		"event", "show", "mgResult", "final":
			return [who, {t = "ok"}, 0] if who != null else ([null, {t = "ok"}, 1] if boss == null and yes else [])
		"mgIntro":
			if who == null or who in ph.ready:
				return []
			if who in ph.get("practicing", []):
				return [who, {t = "practice", on = false}, 0]
			return [who, {t = "ready"} if yes else {t = "practice", on = true}, 0]
		"mgPlay":
			var def := Spiele.by_id(ph.game)
			var ids := Spiele.flat(ph.teams)
			if def.rt:
				var got := {}
				for id: String in ids:
					got[id] = float(r.whole(0, 12))
				return [null, {t = "rt", scores = got}, 0] if r.next() < 0.3 else []
			if who == null or who not in ids:
				return []
			if def.get("live", false) and yes:
				return [who, {t = "live", value = float(r.whole(0, 40))}, 0]
			return [who, {t = "score", value = float(r.whole(0, 40))}, 0] if r.next() < 0.5 else []
	return []

## Partien part, part + of, part + 2 of … (mehrere Programme teilen sich die Arbeit). full = Ordner, in den jeder Spielstand geschrieben wird (<Nummer>.txt).
## Weicht etwas ab: einmal vor und einmal nach der Änderung schreiben lassen und vergleichen. fresh = neu aufnehmen (die Leute tippen dann passend zum neuen Ablauf)
static func replay(ok: Callable, part := 0, of := 1, full := "", fresh := false) -> void:
	for m: Dictionary in Spiele.all():
		var p := Pretend.new()
		p.dur = m.duration
		Spiele.parts[m.id] = p
	var games: Array = JSON.parse_string(FileAccess.get_file_as_string("res://test/partien.json"))
	if full != "":
		DirAccess.make_dir_recursive_absolute(full)
	var states := 0
	var kinds := {}
	var tales := {}
	for i in range(part, games.size(), of):
		var g: Dictionary = games[i]
		var out := FileAccess.open("%s/%d.txt" % [full, i], FileAccess.WRITE) if full != "" else null
		var log := {n = 0, hash = "", bad = ""}
		if fresh:
			g.checks = []
			# Nur der Aufbau bleibt (alles zur Zeit null). Danach tippen gedachte Leute, was gerade passt
			g.acts = g.acts.filter(func(a: Array) -> bool: return a[0] == 0)
		var box := [Partie.new("TEST", g.display, int(g.seed))]
		var seen := func() -> void:
			var s: Dictionary = box[0].s
			log.n += 1
			kinds[s.phase.get("kind", s.phase.k)] = true
			if s.phase.k == "final" and not s.phase.has("ok"):
				tale(ok, s, tales)
			var text := canon(s)
			if log.n % 7 == 0:
				text += canon(Partie.visible_to(s, "h1")) + canon(Partie.visible_to(s, ""))
			log.hash = (log.hash + text).md5_text()
			if out:
				out.store_line(text)
			if fresh and log.n % 25 == 0:
				g.checks.append(log.hash.left(6))
			if log.bad == "" and log.n % 25 == 0 and g.checks.size() >= log.n / 25 and log.hash.left(6) != g.checks[log.n / 25 - 1]:
				log.bad = "anderer Spielstand"
				log.at = log.n
		box[0].changed.connect(seen)
		var wall := 0.0
		for a: Array in g.acts:
			box[0].advance(a[0] - wall)
			wall = a[0]
			_act(box, a, g.display, seen)
			if log.bad != "" and not out:
				break
		if fresh:
			var r := Rng.new(int(g.seed) * 31 + 7)
			var gone: Array = g.acts.filter(func(a: Array) -> bool: return a[2].t == "leave").map(func(a: Array) -> String: return a[1])
			while box[0].s.phase.k != "over" and g.acts.size() < 900:
				var idle := r.next()
				var ms := float(r.whole(200, 5000) if idle < 0.88 else (r.whole(15000, 40000) if idle < 0.995 else 200000))
				box[0].advance(ms)
				wall += ms
				var a := _tap(box[0], r, gone)
				if a.size():
					g.acts.append([wall] + a)
					_act(box, g.acts[-1], g.display, seen)
		if log.bad == "" or out:
			box[0].advance(600000)
		box[0].changed.disconnect(seen)
		box[0].close()
		states += log.n
		if fresh:
			g.merge({hash = log.hash, emits = log.n}, true)
			for old: String in ["minutes", "ranking"]:
				g.erase(old)
		ok.call(log.bad == "" and log.hash == g.hash and log.n == int(g.emits), "Partie %d (%d) weicht ab bei Spielstand %s von %d: %s" % [i, g.seed, log.get("at", log.n), g.emits, log.bad])
	print("Regeln: %d Spielstände wie festgehalten, gesehen: %s" % [states, " ".join(kinds.keys())])
	print("Bonus-Pokale aufgelöst: ", tales)
	Spiele.parts.clear()
	if fresh:
		preload("res://test/sims.gd").save("res://test/partien.json", games)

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

## Kommt lange nichts doppelt? Gemischt wie in einer Partie: jeder gegen jeden, zwei gegen zwei, einer gegen drei, Duelle
static func variety(ok: Callable) -> void:
	var p := Partie.new("TEST", "", 9)
	var kinds := [[["a"], ["b"], ["c"], ["d"]], [["a", "b"], ["c", "d"]], [["a"], ["b", "c", "d"]], [["a"], ["b"]]]
	var last := {}
	var came := {}
	for i in 2000:
		var k := p.rng.whole(0, 3)
		var pool := Spiele.pool(kinds[k])
		var id: String = Spiele.choose(pool, p.s.lastGames, p.rng).id
		p._played(id)
		# So viele andere Spiele aus demselben Topf müssen dazwischen gelegen haben
		var between := {}
		for j in range(last.get(id, -1) + 1, i):
			if came.get(j) in pool.map(func(m: Dictionary) -> String: return m.id):
				between[came[j]] = true
		if last.has(id):
			ok.call(between.size() >= pool.size() - ceili(pool.size() / 3.0), "%s kommt nach nur %d anderen von %d wieder" % [id, between.size(), pool.size()])
		last[id] = i
		came[i] = id
	ok.call(last.size() == Spiele.all().size(), "Jedes Minispiel kommt dran (%d von %d)" % [last.size(), Spiele.all().size()])

## Modus-Rad: In jedem Block aus fünf Minispielen kommt „Jeder gegen jeden“ dreimal, auch über einen Neustart hinweg.
## Zu viert dazu je einmal 2 gegen 2 und 1 gegen 3, zu dritt zweimal 1 gegen 2. In welcher Reihenfolge, ist offen
static func modes(ok: Callable) -> void:
	for q: Array in [[4, {"ffa": 3, "2v2": 1, "1v3": 1}], [3, {"ffa": 3, "1v3": 2}], [2, {"ffa": 5}]]:
		var orders := {}
		for sd in 60:
			var p := Partie.new("TEST", "tv", sd + 1)
			for i: int in q[0]:
				p.dispatch("h%d" % i, {t = "join", name = "h%d" % i, char = Partie.CHARS[i].id})
			p.dispatch("", {t = "settings", patch = {total = q[0]}}, true)
			p.dispatch("", {t = "start"}, true)
			for block in 3:
				var got := {}
				var order := ""
				for i in 5:
					p._start_mg_intro()
					var ph: Dictionary = p.s.phase
					var cat := Spiele.cat_of(ph.teams, Spiele.count(ph.teams))
					got[cat] = got.get(cat, 0) + 1
					order += cat + " "
					ok.call(Spiele.count(ph.teams) == q[0] and ph.mode in ph.modes, "Modus-Rad zu %d: %s passt nicht zu %s" % [q[0], ph.mode, ph.modes])
					if i == block:
						var old := p
						p = Partie.new("TEST", "tv", sd + 99, bytes_to_var(var_to_bytes(old.s)))
						old.close()
				ok.call(got == q[1], "Modus-Rad zu %d: Block %s statt %s" % [q[0], got, q[1]])
				orders[order] = true
			# Eine Partie, die vor Version 24 gespeichert wurde
			p.s.erase("modesLeft")
			p._start_mg_intro()
			ok.call(p.s.phase.k == "mgIntro" and p.s.modesLeft.size() == (4 if q[0] > 2 else 0), "Modus-Rad zu %d: Alte Partie geht nicht weiter" % q[0])
			p.close()
		# Zu viert gibt es 20 Reihenfolgen, zu dritt 10
		ok.call(orders.size() == {4: 20, 3: 10, 2: 1}[q[0]], "Modus-Rad zu %d: nur %d Reihenfolgen" % [q[0], orders.size()])
	print("Modus-Rad geprüft")

## Pokal, Fähre und Sahnetupfer fragen erst, wenn die Figur auf dem Feld steht. So lange hüpft sie (brett/spielbrett.gd)
static func arrive(ok: Callable) -> void:
	var seen := {}
	for which: String in Brett.all():
		var b := Brett.by_id(which)
		for from: Dictionary in b.spaces:
			for way: int in from.next.size():
				var to: int = from.next[way]
				var sp: Dictionary = b.spaces[to]
				for want: String in ["trophy"] + (["ferry"] if sp.has("ferry") else []) + (["plant"] if sp.type == "cream" else []):
					var p := Partie.new("TEST", "tv", 7)
					for n: String in ["h1", "h2"]:
						p.dispatch(n, {t = "join", name = n, char = "fox" if n == "h1" else "frog"})
					p.dispatch("", {t = "settings", patch = {total = 2, board = which}}, true)
					p.dispatch("", {t = "start"}, true)
					p.s.erase("trophyBack")
					p.s.trophyAt = to if want == "trophy" else -1
					p.s.players.h1.merge({pos = int(from.id), confetti = 99}, true)
					p._advance_to("h1", to, 3)
					var hops: int = (from.via[way].size() if from.has("via") and from.via.size() > way and from.via[way] != null else 0) + 1
					var walk := 560.0 if hops == 1 else hops * Spielbrett.HOP * 1000
					p.advance(walk)
					ok.call(p.s.phase.k == "move" and p.s.phase.left == 2, "%s, Feld %d: Die Frage (%s) kommt, bevor die Figur da ist" % [which, to, want])
					p.advance(200 + hops * 30)
					ok.call(p.s.phase.k == want and p.s.phase.pid == "h1" and p.s.phase.left == 2, "%s, Feld %d: Es kommt %s statt %s" % [which, to, p.s.phase.k, want])
					seen[want] = seen.get(want, 0) + 1
					p.close()
	ok.call(seen.size() == 3, "Ankommen: nicht jede Frage kam vor: %s" % seen)
	print("Erst ankommen, dann fragen: ", seen)

## Juckpulver: Die Meldung nennt, wen es trifft und wer es war (danach richtet sich die Animation), mit und ohne Regenschirm.
## Setzt es ein Bot ein, würfelt er erst, wenn alle es gesehen haben
static func itch(ok: Callable) -> void:
	for shield: bool in [false, true]:
		var p := Partie.new("TEST", "tv", 7)
		for n: String in ["h1", "h2"]:
			p.dispatch(n, {t = "join", name = n, char = "fox" if n == "h1" else "frog"})
		p.dispatch("", {t = "settings", patch = {total = 2}}, true)
		p.dispatch("", {t = "start"}, true)
		p.s.order = ["h1", "h2"]
		p.s.turnIdx = 0
		p.s.players.h1.items = ["itch"]
		p.s.players.h2.items = ["umbrella"] if shield else []
		p._set_phase(p._turn_phase())
		p.dispatch("h1", {t = "item", item = "itch", pid = "h2"})
		var f: Dictionary = p.s.fx[-1]
		ok.call(f.kind == "itch" and f.pid == "h2" and f.from == "h1" and f.get("shield", false) == shield and f.text.length() < 16, "Juckpulver: Meldung %s" % f)
		ok.call(p.s.players.h2.get("itch", false) != shield and p.s.players.h2.items.is_empty() and p.s.phase.k == "turn" and p.s.phase.pid == "h1", "Juckpulver mit Schirm %s: danach %s" % [shield, p.s.players.h2])
		p.close()
	ok.call(Partie.T.itch / 1000.0 >= Spielbrett.TIN_UP + Spielbrett.TIN_FLY + Spielbrett.TIN_POUR + 1.0, "Juckpulver: Ein Bot würfelt, bevor es zu Ende gestreut ist")

## Würfel aus der Tasche: Jeder trifft genau seine Zahlen, und Juckpulver hebt sich mit dem großen Würfel auf
static func dice(ok: Callable) -> void:
	for q: Array in [["", false, 1, 6], ["mini", false, 1, 3], ["big", false, 4, 6], ["double", false, 2, 12], ["", true, 1, 3], ["big", true, 1, 6], ["mini", true, 1, 3]]:
		var seen := {}
		for sd in 60:
			var p := Partie.new("TEST", "tv", sd + 1)
			for n: String in ["h1", "h2"]:
				p.dispatch(n, {t = "join", name = n, char = "fox" if n == "h1" else "frog"})
			p.dispatch("", {t = "start"}, true)
			p.s.players.h1.merge({items = [q[0]] if q[0] != "" else [], itch = q[1]}, true)
			p.s.order = ["h1", "h2"]
			p.s.turnIdx = 0
			p._set_phase(p._turn_phase())
			if q[0] != "":
				p.dispatch("h1", {t = "item", item = q[0]})
			p.dispatch("h1", {t = "roll"})
			for k in 100:
				if p.s.phase.k != "roll" or p.s.phase.value != null:
					break
				p.advance(100)
			ok.call(p.s.phase.k == "roll" and not p.s.players.h1.itch and not p.s.players.h1.items.size(), "Wurf mit „%s“: Gegenstand und Juckpulver sind danach verbraucht" % q[0])
			seen[p.s.phase.value] = true
			p.close()
		ok.call(seen.keys().min() == q[2] and seen.keys().max() == q[3] and seen.size() == q[3] - q[2] + 1, "Wurf mit „%s“%s: %s statt %d bis %d" % [q[0], " und Juckpulver" if q[1] else "", seen.keys(), q[2], q[3]])
	print("Würfel aus der Tasche geprüft")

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
