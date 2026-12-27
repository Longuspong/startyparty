class_name Spiele
## Liste der Minispiele (spiele.json), welches wann vorkommt, und die Wertung.

const COUNTDOWN := 3000.0
const SLOT_LABEL := {"ffa": "Jeder gegen jeden", "duel": "Duell", "2v2": "2 gegen 2", "1v3": "1 gegen 3"}
## So viele müssen mitspielen, auch bei „Nur Minispiele“
const NEED := {"duel": 2, "1v3": 3, "ffa": 3, "2v2": 4}
## Konfetti bei 1 gegen 3
const SOLO_PRIZE := {solo = 15, best = 10, rest = 4}
const SINGULAR := {"Punkte": "Punkt", "Züge": "Zug", "Sterne": "Stern", "Blöcke": "Block", "Reihen": "Reihe", "Paare": "Paar"}

## Rechenteil eines Spiels, sobald es umgezogen ist: id -> Objekt mit den Funktionen, die es braucht
##   bot_run(diff, seed, id, teams, players) -> {score, fin, steps}   Ergebnis und Verlauf eines Bots (alle auf ihrem eigenen Handy)
##   bot_tick(diff, rng, dt) -> float                                 Zuwachs je Schritt (Tauziehen)
##   settle(scores, teams, bot_like) -> Dictionary                    Ergebnisse am Ende angleichen
static var parts := {}

static var _all: Array = []
static var _by := {}

static func _load() -> void:
	for m: Dictionary in (load("res://regeln/spiele.json") as JSON).data:
		for k: String in ["worst", "race", "duration"]:
			if m.has(k):
				m[k] = int(m[k])
		_all.append(m)
		_by[m.id] = m

static func all() -> Array:
	if not _all.size():
		_load()
	return _all

static func by_id(id: String) -> Dictionary:
	if not _all.size():
		_load()
	return _by.get(id, {})

## Die Szene dazu
static func script_of(id: String) -> GDScript:
	return load("res://games/%s.gd" % id)

## Ergebnis als Text
static func text_of(m: Dictionary, x: Variant) -> String:
	if x == null:
		return "–"
	var v := float(x)
	var n := roundi(v)
	var pre := func(at: int, a: String, b: String) -> String: return "%s %d %s" % [a, n % 1000 if at else n, b]
	# Wer im Ziel ist, bekommt 1000 (oder 300) Punkte und die Restzeit in Zehnteln
	var need := 300 if m.id == "scratch" else 1000
	if v >= need and m.id in ["scratch", "cross", "row", "climb", "disc", "bike"]:
		return "%s %s s" % [{scratch = "alle frei in", cross = "im Ziel nach", row = "im Ziel nach", climb = "oben nach", disc = "alle Körbe in", bike = "im Ziel nach"}[m.id], tenth((float(m.duration) - (v - need) * 100) / 1000)]
	match m.id:
		"reaction": return "insgesamt %s ms" % num(v)
		"stopwatch": return "insgesamt %s ms daneben" % num(v)
		"cookie": return "%d %% genau" % floori(v + 0.5)
		"scratch": return "%d %% freigerubbelt" % floori(v / 3 + 0.5)
		"cross": return "%s geschafft" % many(v, "Reihe", "Reihen")
		"golf": return many(v, "Schlag", "Schläge")
		"rps": return "Duell gewonnen" if v >= 2 else "unentschieden" if v >= 1 else "Duell verloren"
		"hockey": return many(v, "Tor", "Tore")
		"row": return "%s m gerudert" % num(v)
		"climb": return "%s m geklettert" % num(v)
		"ice": return "%s s auf dem Eis" % tenth(v)
		"trail": return "%s s gefahren" % tenth(v)
		"curling":
			var p := floori(v + 1e-6)
			var rest := roundi((v - p) * 1000)
			return many(p, "Punkt", "Punkte") + ("  ·  bester Stein %s m neben der Mitte" % ("%.2f" % ((999 - rest) / 100.0)).replace(".", ",") if rest > 0 else "")
		"mole": return pre.call(1, "Maulwurf · Ziel geschafft · selbst", "gesammelt") if v >= 3000 else pre.call(1, "Hammer · Maulwürfe gestoppt ·", "Treffer") if v >= 2000 else pre.call(1, "Hammer · Maulwürfe am Ziel ·", "Treffer") if v >= 1000 else pre.call(0, "Maulwurf · Ziel verpasst · selbst", "gesammelt")
		"pillow": return "Kanone · alle getroffen!" if v >= 3 else "Am Ende noch dabei" if v >= 2 else "Raus, aber Team gewinnt" if v >= 1 else "verloren"
		"frost": return "Alle eingefroren!" if v >= 3 else "Am Ende frei" if v >= 2 else "Eingefroren, Team gewinnt" if v >= 1 else "verloren"
		"decoy": return "Hat die falsche Ente gefangen!" if v >= 3001 else "Team hat gewonnen" if v >= 3000 else pre.call(1, "Falsche Ente · unerkannt ·", "Krümel") if v >= 2000 else pre.call(1, "Falsche Ente · verloren ·", "Krümel") if v >= 1000 else "Nicht gefangen"
		"statue": return "Zuerst am Pokal!" if v >= 3999 else pre.call(1, "Team am Pokal · selbst", "%") if v >= 3000 else "Ochs · Pokal bewacht · %d× erwischt" % (n - 2000) if v >= 2000 else "Ochs · Pokal verloren · %d× erwischt" % (n - 1000) if v >= 1000 else pre.call(0, "Nicht angekommen ·", "%")
		"pinball":
			var k := n % 1000
			var star := many(k, "Stern", "Sterne") + " getroffen"
			var ball := many(k, "Kugel", "Kugeln") + " verschluckt"
			return "Alle Sterne leuchten · selbst " + star if v >= 3000 else "Kipper · gewonnen · " + ball if v >= 2000 else "Kipper · verloren · " + ball if v >= 1000 else "Nicht alle Sterne · selbst " + star
		"flap": return "%s m geflogen" % tenth(v)
		"snake": return "Länge %s" % num(v)
		"sand": return "%s %% der Burg stehen noch" % num(v)
		"disco": return "%s %% des Bodens" % num(v)
		"paint": return "%s %% bemalt" % num(v)
		"cups": return many(v, "Stern", "Sterne") + " gefunden"
		"foam":
			var on := n % 20 - 10
			return "%d× reingeschubst" % (n / 20) + (" · %s %s" % [many(absi(on), "Schritt", "Schritte"), "vorn" if on > 0 else "zurück"] if on else "")
		"bike": return "%s m geradelt" % num(v)
	return many(v, {disc = "Korb", dig = "Schatz"}.get(m.id, SINGULAR.get(m.unit, m.unit)), m.unit)

## Zahl mit Komma, ganze Zahlen ohne
static func num(v: float) -> String:
	return str(snappedf(v, 0.001)).trim_suffix(".0").replace(".", ",")
static func tenth(v: float) -> String:
	return ("%.1f" % (floorf(v * 10 + 0.5) / 10)).replace(".", ",")
static func many(v: float, one: String, more: String) -> String:
	return "%s %s" % [num(v), one if v == 1 else more]

static func fits(m: Dictionary, players: int) -> bool:
	return m.slots.any(func(s: String) -> bool: return players >= NEED[s])

static func count(teams: Array) -> int:
	return teams.reduce(func(n: int, t: Array) -> int: return n + t.size(), 0)

## Alle Mitspieler hintereinander
static func flat(teams: Array) -> Array:
	var out := []
	for t: Array in teams:
		out.append_array(t)
	return out

static func slot_of(teams: Array) -> String:
	if teams.size() == 2 and teams[0].size() == 1 and teams[1].size() == 1:
		return "duel"
	if teams.all(func(t: Array) -> bool: return t.size() == 1):
		return "ffa"
	return "2v2" if teams.size() == 2 and teams[0].size() == teams[1].size() else "1v3"

static func cat_of(teams: Array, players: int) -> String:
	if teams.size() == players:
		return "ffa"
	return "2v2" if teams.size() == 2 and teams[0].size() == teams[1].size() else "1v3"

## Alle Minispiele, die zu dieser Aufstellung passen
static func pool(teams: Array) -> Array:
	var slot := slot_of(teams)
	var good := func(m: Dictionary, s: String) -> bool: return (not m.get("needsTwoTeams", false) or teams.size() == 2) and s in m.slots
	var out := all().filter(func(m: Dictionary) -> bool: return good.call(m, slot))
	return out if out.size() else all().filter(func(m: Dictionary) -> bool: return good.call(m, "ffa"))

## Zieht eins aus dem Topf. Was zuletzt dran war (recent, das neueste vorn), fällt heraus,
## bis nur noch ein Drittel übrig ist: So kommt lange nichts doppelt, und die Auswahl bleibt trotzdem offen
static func choose(from: Array, recent: Array, rng: Rng) -> Dictionary:
	var fresh := from
	for id: String in recent:
		if fresh.size() <= ceili(from.size() / 3.0):
			break
		fresh = fresh.filter(func(m: Dictionary) -> bool: return m.id != id)
	return rng.pick(fresh)

## Team-Wert = Durchschnitt der Mitglieder, so ist 1 gegen 3 fair. Jeder gegen jeden: 10 / 5 / 2 / 0 Konfetti.
## 2 gegen 2: Sieger je 10. 1 gegen 3: Gewinnt der Einzelne, bekommt er 15. Gewinnen die drei, bekommen die Besten 10, der Rest 4
static func evaluate(def: Dictionary, teams: Array, scores: Dictionary) -> Dictionary:
	var val := func(pid: String) -> float: return float(scores.get(pid, def.worst))
	var better := func(a: float, b: float) -> bool: return a > b if def.higherBetter else a < b
	var team_score := teams.map(func(t: Array) -> float: return t.reduce(func(s: float, p: String) -> float: return s + val.call(p), 0.0) / t.size())
	var rank := team_score.map(func(s: float) -> int: return team_score.filter(func(o: float) -> bool: return better.call(o, s)).size())
	var rewards := {}
	var winners := []
	var prize := [10, 0]
	if teams.size() > 2 and teams.all(func(t: Array) -> bool: return t.size() == 1):
		prize = [10, 5, 0] if teams.size() == 3 else [10, 5, 2, 0]
	for i in teams.size():
		for p: String in teams[i]:
			rewards[p] = prize[mini(rank[i], prize.size() - 1)]
			if rank[i] == 0:
				winners.append(p)
	# Wenn alle gleich gut waren, gewinnt niemand
	if winners.size() == count(teams) and teams.size() > 1:
		for p: String in winners:
			rewards[p] = 3
		winners.clear()
	if teams.size() == 2 and teams[0].size() != teams[1].size() and winners.size():
		var wt: Array = teams[rank.find(0)]
		if wt.size() == 1:
			rewards[wt[0]] = SOLO_PRIZE.solo
		else:
			var best: float = val.call(wt[0])
			for p: String in wt:
				if better.call(val.call(p), best):
					best = val.call(p)
			winners.clear()
			for p: String in wt:
				var top: bool = val.call(p) == best
				rewards[p] = SOLO_PRIZE.best if top else SOLO_PRIZE.rest
				if top:
					winners.append(p)
	return {winners = winners, rewards = rewards, rank = rank, score = team_score}

## Stand eines Bots nach ms Spielzeit
static func trace_at(tr: Dictionary, ms: float) -> float:
	if ms >= tr.get("fin", INF):
		return tr.score
	var v := 0.0
	for st: Array in tr.get("steps", []):
		if st[0] > ms:
			break
		v = st[1]
	return v
