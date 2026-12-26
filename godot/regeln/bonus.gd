class_name Bonus
## Der eine Bonus-Pokal: Die Kategorie wird zu Beginn ausgelost und in der Eröffnung erklärt.
## text steht hinter „für“, rule ist der ganze Satz für die Ziehung, quip der Spruch von Mister Konfetti.
## space: kommt nur in den Hut, wenn es dieses Feld auf dem Brett gibt

const ALL := {
	mgWins = {title = "Minispiel-Ass", text = "die meisten Minispiel-Siege", rule = "Wer die meisten Minispiele gewinnt.", quip = "Für alle, deren Daumen einen Trainingsplan haben.", stat = "mgWins"},
	confetti = {title = "Sammelnase", text = "das meiste gesammelte Konfetti", rule = "Wer insgesamt das meiste Konfetti einsammelt. Ausgeben schadet nicht.", quip = "Ihr sammelt mich auf. Danke dafür.", stat = "confettiEarned"},
	reds = {title = "Pechvogel", text = "die meisten Landungen auf Rot", rule = "Wer am häufigsten auf Rot landet.", quip = "Endlich lohnt sich Pech!", stat = "reds", space = "minus"},
	events = {title = "Fragezeichen-Fan", text = "die meisten Ereignisfelder", rule = "Wer die meisten grünen Ereignisfelder erwischt.", quip = "Neugier ist eine Sportart.", stat = "events", space = "event"},
	duels = {title = "Duell-Held", text = "die meisten gewonnenen Duelle", rule = "Wer die meisten Duelle gewinnt.", quip = "Höflich bleiben. Dann gewinnen.", stat = "duelWins", space = "duel"},
	steps = {title = "Wandervogel", text = "die meisten gelaufenen Felder", rule = "Wer die meisten Felder läuft.", quip = "Zehntausend Schritte, aber lustig.", stat = "steps"},
}

static func pool(board: Dictionary) -> Array:
	return ALL.keys().filter(func(id: String) -> bool:
		return not ALL[id].has("space") or board.spaces.any(func(sp: Dictionary) -> bool: return sp.type == ALL[id].space))

static func value(p: Dictionary, id: String) -> int:
	return p.stats.get(ALL[id].stat, 0)

## Bei Gleichstand, wer weiter hinten liegt. Niemand (pid = ""), wenn alle bei 0 stehen
static func winner(s: Dictionary, id: String) -> Dictionary:
	var ps: Array = s.players.values()
	var most: int = ps.map(func(p: Dictionary) -> int: return value(p, id)).max()
	if most <= 0:
		return {pid = "", tie = false}
	var best := Bots.sorted(ps.filter(func(p: Dictionary) -> bool: return value(p, id) == most),
		func(a: Dictionary, b: Dictionary) -> int: return a.trophies - b.trophies if a.trophies != b.trophies else a.confetti - b.confetti)
	return {pid = best[0].id, tie = best.size() > 1}

## Woher Konfetti kommt: [Name, Bild]
const FROM := {field = ["Blaue Felder", "konfetti"], mg = ["Minispiele", "bonus_mgWins"], duel = ["Duelle", "bonus_duels"], event = ["Ereignisse", "bonus_events"], steal = ["Stibitzt", "item_magnet"]}
const EVENTS := {rain = "Konfetti-Regen", swap = "Wirbelwind", trophy = "Pokal-Wanderung", donate = "Spendierlaune", cannon = "Konfetti-Kanone"}
const DICE := ["Einsen", "Zweien", "Dreien", "Vieren", "Fünfen", "Sechsen"]

## Wie die Zahlen zustande kamen, in der Reihenfolge der Auflösung: [{title, pic oder die, add = {Spieler: Menge}, each}].
## each = Wert je Stück (bei Würfeln die Augenzahl). Zusammen ergeben die Schritte genau value()
static func tale(s: Dictionary, id: String) -> Array:
	var got: Dictionary = s.get("tale", {})
	var sum := func(k: String) -> int: return got[k].values().reduce(func(a: int, b: int) -> int: return a + b, 0)
	var keys: Array = got.keys()
	match id:
		"steps": keys.sort()
		"confetti", "events":
			# Das Größte zuletzt, dann bleibt es am längsten offen
			keys = Bots.sorted(keys, func(a: String, b: String) -> int: return sum.call(a) - sum.call(b))
	var out := []
	var rest := {}
	for pid: String in s.players:
		rest[pid] = value(s.players[pid], id)
	for k: String in keys:
		var one := {title = "", pic = "bonus_" + id, add = {}, each = 1}
		match id:
			"steps": one.merge({title = DICE[int(k) - 1], die = int(k), each = int(k)}, true)
			"confetti": one.merge({title = FROM[k][0], pic = FROM[k][1]}, true)
			"events": one.title = EVENTS.get(k, "Ereignis")
			"reds": one.title = "Runde %s" % k
			"mgWins", "duels":
				var game := k.get_slice("|", 1)
				one.merge({title = Spiele.by_id(game).name, pic = "game_" + game}, true)
		for pid: String in got[k]:
			if rest.has(pid):
				one.add[pid] = int(got[k][pid])
				rest[pid] -= int(got[k][pid])
		out.append(one)
	# Im Kaugummi oder auf der Fähre endet ein Zug früher als gewürfelt. Und Partien von früher haben nichts mitgeschrieben
	if rest.values().any(func(n: int) -> bool: return n != 0):
		var add := {}
		for pid: String in rest:
			if rest[pid]:
				add[pid] = rest[pid]
		var less: bool = add.values().all(func(n: int) -> bool: return n < 0)
		out.append({title = "Unterwegs stecken geblieben" if less else "Alles zusammen" if out.is_empty() else "Und noch dazu", pic = "item_gum" if less else "bonus_" + id, add = add, each = 1})
	return out
