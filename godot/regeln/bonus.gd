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
