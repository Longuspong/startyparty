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
## Nur Spiele, die schon umgezogen sind. Leer = alle (Prüfung der Regeln)
static var moved: Array = []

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
	return _all.filter(func(m: Dictionary) -> bool: return m.id in moved) if moved.size() else _all

static func by_id(id: String) -> Dictionary:
	if not _all.size():
		_load()
	return _by.get(id, {})

## Die Szene dazu
static func script_of(id: String) -> GDScript:
	return load("res://games/%s.gd" % id)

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

## Zieht eins aus dem Topf und vermeidet kürzlich gespielte
static func choose(from: Array, recent: Array, rng: Rng) -> Dictionary:
	var fresh := from.filter(func(m: Dictionary) -> bool: return m.id not in recent)
	return rng.pick(fresh if fresh.size() else from)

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
