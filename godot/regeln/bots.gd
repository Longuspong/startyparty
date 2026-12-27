class_name Bots
## Entscheidungen der Bots auf dem Brett. s ist der Spielstand, b das Brett

## Sortieren, bei dem Gleiche ihre Reihenfolge behalten (Godots eigenes Sortieren tut das nicht).
## cmp gibt eine Zahl zurück, kleiner als 0 heißt: a zuerst
static func sorted(list: Array, cmp: Callable) -> Array:
	var out := []
	for x: Variant in list:
		var i := out.size()
		while i > 0 and cmp.call(out[i - 1], x) > 0:
			i -= 1
		out.insert(i, x)
	return out

static func diff_of(s: Dictionary, pid: String) -> String:
	var p: Dictionary = s.players[pid]
	return p.diff if p.bot else "medium"

## Wer kommt für einen Streich infrage? (alle außer mir und meinem Team)
static func foes(s: Dictionary, pid: String) -> Array:
	var me: Dictionary = s.players[pid]
	var out := []
	for o: Dictionary in s.players.values():
		if o.id != pid and (s.settings.mode == "ffa" or o.team != me.team):
			out.append(o.id)
	return out

## Meiste Pokale zuerst, dann meistes Konfetti
static func _leader(s: Dictionary) -> Callable:
	return func(a: String, b: String) -> int:
		var x: Dictionary = s.players[a]
		var y: Dictionary = s.players[b]
		return y.trophies - x.trophies if y.trophies != x.trophies else y.confetti - x.confetti

static func _richest(s: Dictionary) -> Callable:
	return func(a: String, b: String) -> int: return s.players[b].confetti - s.players[a].confetti

## Darf hier eine Falle liegen? (Start, Steg und Pokalfeld bleiben frei; eigene Fallen zählen als belegt)
static func trap_ok(s: Dictionary, b: Dictionary, pid: String) -> bool:
	var at: int = s.players[pid].pos
	var type: String = b.spaces[at].type
	if type in ["start", "ferry"] or at == s.trophyAt or s.get("cherries", {}).has(at):
		return false
	var t: Variant = s.get("traps", {}).get(at)
	return t == null or t.by != pid

## Vor dem Würfeln ein Item benutzen? {} = nein (pid = Ziel beim Juckpulver)
static func item(s: Dictionary, b: Dictionary, pid: String, rng: Rng) -> Dictionary:
	var p: Dictionary = s.players[pid]
	var diff := diff_of(s, pid)
	var lay := trap_ok(s, b, pid)
	var rivals := sorted(foes(s, pid).filter(func(id: String) -> bool: return not s.players[id].get("itch", false)), _leader(s))
	var can: Array = p.items.filter(func(i: String) -> bool:
		return i not in ["umbrella", "gift"] and (i not in ["whoopee", "gum"] or lay) and (i != "itch" or rivals.size() > 0))
	if not can.size():
		return {}
	var use := func(i: String) -> Dictionary: return {item = i, pid = rivals[0] if i == "itch" else ""}
	if diff == "easy":
		return use.call(rng.pick(can)) if rng.chance(0.35) else {}
	var smart := 1.0 if diff == "hard" else 0.65
	var d := Brett.distance(b, p.pos, s.trophyAt)
	var afford: bool = p.confetti >= Partie.TROPHY_PRICE
	var most := 0
	for o: Dictionary in s.players.values():
		if o.id != pid:
			most = maxi(most, o.confetti)
	if "magnet" in can and most >= 8 and rng.chance(smart):
		return use.call("magnet")
	if afford and "mini" in can and d <= 3 and rng.chance(smart):
		return use.call("mini")
	# Vier Felder schafft er sicher, bis sechs immer noch besser als der gewöhnliche Wurf
	if afford and "big" in can and d >= 4 and d <= (6 if "double" not in can else 4) and rng.chance(smart):
		return use.call("big")
	if afford and "double" in can and d >= 4 and d <= 12 and rng.chance(smart):
		return use.call("double")
	# Fallen und Streiche, solange man selbst nichts Besseres vorhat
	for i: String in ["whoopee", "gum", "itch"]:
		if i in can and rng.chance(smart * 0.6):
			return use.call(i)
	if p.items.size() >= Partie.MAX_ITEMS and rng.chance(0.5):
		return use.call(rng.pick(can))
	return {}

static func branch(s: Dictionary, b: Dictionary, pid: String, options: Array, rng: Rng) -> int:
	var diff := diff_of(s, pid)
	var p: Dictionary = s.players[pid]
	if diff == "easy" or (diff == "medium" and rng.chance(0.35)):
		return rng.pick(options)
	# Gerade erst abgeholt (Torte): Bis man oben ist, steht noch kein neuer Pokal da
	var wants: bool = p.confetti >= Partie.TROPHY_PRICE - 6 and not (s.has("trophyBack") and s.trophyBack > s.round + 1)
	if not wants:
		# Ohne Geld lieber den sicheren Weg (der erste Ausgang ist der Außenweg)
		return options[0] if diff == "hard" else rng.pick(options)
	var best: int = options[0]
	var best_d := Brett.FAR
	var ferry: bool = p.confetti >= Partie.FERRY_PRICE + Partie.TROPHY_PRICE - 6
	for o: int in options:
		var d := Brett.distance(b, o, s.trophyAt, ferry)
		if d < best_d:
			best_d = d
			best = o
	return best

static func buy(s: Dictionary, pid: String, rng: Rng) -> bool:
	return rng.chance(0.85) if diff_of(s, pid) == "easy" else true

## Wen fordert der Bot zum Duell? Am liebsten jemanden mit viel Konfetti, beim Pokal-Duell mit vielen Pokalen
static func duel(s: Dictionary, pid: String, options: Array, rng: Rng, trophy: bool) -> String:
	if diff_of(s, pid) == "easy":
		return rng.pick(options)
	if trophy:
		var best: String = sorted(options, _leader(s))[0]
		if s.players[best].trophies > 0:
			return best
	return sorted(options, _richest(s))[0]

## Souvenirladen: Der Bot behält genug Konfetti für den Pokal, wenn der nah ist
static func shop(s: Dictionary, b: Dictionary, pid: String, rng: Rng) -> Array:
	var p: Dictionary = s.players[pid]
	var diff := diff_of(s, pid)
	var near := Brett.distance(b, p.pos, s.trophyAt) <= 8
	var reserve := 0
	if diff != "easy":
		reserve = Partie.TROPHY_PRICE if near else (8 if diff == "hard" else 5)
	var keen: float = {easy = 0.25, medium = 0.55, hard = 0.75}[diff]
	var bag := []
	var left: int = p.confetti
	for o: Dictionary in rng.shuffle(Partie.SHOP.duplicate()):
		if p.items.size() + bag.size() >= Partie.MAX_ITEMS:
			break
		if o.item in p.items or left - o.price < reserve or not rng.chance(keen):
			continue
		bag.append(o.item)
		left -= o.price
	return bag

## Schummelhummel: Wen lässt der Bot bestehlen? {} = ablehnen. Pokale zuerst, sonst Konfetti
static func bee(s: Dictionary, pid: String, options: Array, loot: Array, rng: Rng) -> Dictionary:
	var diff := diff_of(s, pid)
	var p: Dictionary = s.players[pid]
	if options.size() and p.confetti >= Partie.BEE_PRICE and rng.chance({easy = 0.5, medium = 0.8, hard = 1.0}[diff]):
		return {pid = rng.pick(options) if diff == "easy" else sorted(options, _leader(s))[0], what = "trophy"}
	if loot.size() and p.confetti >= Partie.BEE_SNACK and rng.chance(0.4 if diff == "easy" else 0.7):
		return {pid = rng.pick(loot) if diff == "easy" else sorted(loot, _richest(s))[0], what = "confetti"}
	return {}

## Fähre: nur, wenn es zum Pokal kürzer ist und danach noch Geld für den Pokal bleibt
static func ferry(s: Dictionary, b: Dictionary, pid: String, to: int, rng: Rng) -> bool:
	var p: Dictionary = s.players[pid]
	var over: int = p.confetti - Partie.FERRY_PRICE
	if over < 0:
		return false
	var diff := diff_of(s, pid)
	if diff == "easy":
		return rng.chance(0.4)
	var stay: int = b.spaces[p.pos].next.map(func(n: int) -> int: return Brett.distance(b, n, s.trophyAt) + 1).min()
	if Brett.distance(b, to, s.trophyAt) + 2 >= stay:
		return false
	return over >= Partie.TROPHY_PRICE or (rng.chance(0.35) if diff == "medium" else over >= Partie.TROPHY_PRICE - 6)

## Abzweigung: Wege meiden, auf denen man genau auf einer fremden Schnapp-Kirsche landen würde
static func avoid_cherries(s: Dictionary, b: Dictionary, pid: String, options: Array, left: int, rng: Rng) -> Array:
	var diff := diff_of(s, pid)
	if diff == "easy" or (diff == "medium" and rng.chance(0.3)):
		return options
	var safe := options.filter(func(o: int) -> bool:
		var at := o
		for i in left - 1:
			at = b.spaces[at].next[0]
		var owner: String = s.get("cherries", {}).get(at, "")
		if owner in ["", pid]:
			return true
		return s.settings.mode == "teams" and s.players[owner].team == s.players[pid].team)
	return safe if safe.size() else options

## Schnapp-Kirsche pflanzen? Nur wenn danach genug für den nächsten Pokal übrig bleibt oder der Pokal weit weg ist
static func plant(s: Dictionary, b: Dictionary, pid: String, rng: Rng) -> bool:
	var p: Dictionary = s.players[pid]
	if p.confetti < Partie.CHERRY_PRICE:
		return false
	var diff := diff_of(s, pid)
	if diff == "easy":
		return rng.chance(0.45)
	var hard := diff == "hard"
	var near := Brett.distance(b, p.pos, s.trophyAt) <= 7
	if p.confetti - Partie.CHERRY_PRICE < (Partie.TROPHY_PRICE if near else (6 if hard else 3)):
		return false
	# Auf der Torte (am Pokal) lohnt es sich am meisten
	if Brett.space_level(b, p.pos) > 0.0:
		return rng.chance(0.95 if hard else 0.8)
	return rng.chance(0.6 if hard else 0.5)
