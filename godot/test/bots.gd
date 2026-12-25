class_name BotsTest
## Rechnet die Bot-Runden aus test/bots.json nach: Jeder Bot muss genauso spielen wie in der Web-Version.

static func run(ok: Callable, only := "") -> void:
	var sum := {}
	for g: Dictionary in JSON.parse_string(FileAccess.get_file_as_string("res://test/bots.json")):
		if g.has("texte"):
			for q: Array in g.texte:
				var is_ := Spiele.text_of(Spiele.by_id(q[0]), q[1]).replace("  ", " ")
				ok.call(is_ == q[2], "Ergebnistext %s, %s: „%s“ statt „%s“" % [q[0], q[1], is_, q[2]])
			continue
		if only != "" and g.game != only:
			continue
		var t0 := Time.get_ticks_usec()
		var tr: Dictionary = load("res://games/%s.gd" % g.game).trace(g.diff, int(g.seed), g.id)
		var ms := (Time.get_ticks_usec() - t0) / 1000.0
		var name_ := "%s (Startwert %d, %s)" % [g.game, g.seed, g.diff]
		ok.call(absf(tr.score - g.score) < 1e-6 and absf(tr.fin - g.fin) < 1e-6, "%s: %s nach %s statt %s nach %s" % [name_, tr.score, tr.fin, g.score, g.fin])
		ok.call(tr.steps.size() == g.n, "%s: %d Schritte statt %d" % [name_, tr.steps.size(), g.n])
		var every := maxi(1, int(g.n / 12))
		for i in g.steps.size():
			if i * every < tr.steps.size():
				var a: Array = tr.steps[i * every]
				if absf(a[0] - g.steps[i][0]) > 1e-6 or absf(a[1] - g.steps[i][1]) > 1e-6:
					ok.call(false, "%s: Schritt %d ist %s statt %s" % [name_, i * every, a, g.steps[i]])
					break
		if not sum.has(g.game):
			sum[g.game] = [0, 0.0]
		sum[g.game][0] += 1
		sum[g.game][1] = maxf(sum[g.game][1], ms)
	for k: String in sum:
		print("%s: %d Bots wie in der Web-Version, höchstens %.0f ms Rechenzeit" % [k, sum[k][0], sum[k][1]])
