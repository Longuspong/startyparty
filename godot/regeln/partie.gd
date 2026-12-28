class_name Partie
extends RefCounted
## Ablauf einer ganzen Partie auf dem Gerät des Gastgebers: Runden, Felder, Laden, Streiche, Minispiele, Finale.
## Kennt weder Bild noch Netz. s ist der Spielstand (lauter einfache Werte, so geht er übers Netz und in den Speicher),
## s.phase sagt, was gerade passiert. Eingaben kommen über dispatch(), die Zeit über advance().
## test/regeln.gd spielt festgehaltene Partien nach.

## Der Spielstand hat sich geändert
signal changed

const TROPHY_PRICE := 20
const START_CONFETTI := 10
const MAX_ITEMS := 6
## Angebot im Souvenirladen: jedes Teil höchstens einmal pro Besuch
const SHOP: Array[Dictionary] = [
	{item = "mini", price = 10}, {item = "big", price = 10}, {item = "double", price = 15}, {item = "whoopee", price = 8},
	{item = "gum", price = 6}, {item = "itch", price = 8}, {item = "umbrella", price = 8}]
const ITEMS := {
	double = {name = "Doppelwürfel", text = "Würfle mit zwei Würfeln (2–12)."},
	mini = {name = "Mini-Würfel", text = "Würfle nur 1–3, perfekt zum Zielen."},
	big = {name = "Großer Würfel", text = "Würfle nur 4–6, damit kommst du sicher voran."},
	magnet = {name = "Konfetti-Magnet", text = "Klaut dem reichsten Gegner 5 Konfetti."},
	whoopee = {name = "Pupskissen", text = "Leg es heimlich auf dein Feld. Wer darauf landet, zahlt dir 10 Konfetti."},
	gum = {name = "Kaugummi", text = "Leg ihn heimlich auf dein Feld. Wer darüber läuft, bleibt kleben."},
	itch = {name = "Juckpulver", text = "Such dir jemanden aus: Der nächste Wurf zählt nur 1 bis 3."},
	umbrella = {name = "Regenschirm", text = "Fängt von allein die nächste Falle, das Juckpulver oder den Magneten ab."},
	gift = {name = "Päckchen", text = "Was da wohl drin ist?"},
}
## Was auf einem Item-Feld liegen kann
const FINDS := ["double", "mini", "big", "magnet", "whoopee", "gum", "itch", "umbrella"]
## Souvenirs sind geheim: Die anderen sehen nur ein Päckchen
const SECRET := ["whoopee", "gum", "itch", "umbrella"]
const WHOOPEE_FINE := 10
const SHOPKEEPER := "Papagei Pepe"
## Die Schummelhummel klaut für BEE_PRICE einen Pokal oder für BEE_SNACK Konfetti (zufällig zwischen den beiden Mengen)
const BEE_PRICE := 20
const BEE_SNACK := 5
const BEE_LOOT := [6, 14]
## Schnapp-Kirsche: Preis, höchstens so viele je Spieler, Ersatz in Konfetti, wenn das Opfer keinen Pokal hat
const CHERRY_PRICE := 10
const CHERRY_MAX := 2
const CHERRY_FINE := 10
const FERRY_PRICE := 10
## Einsatz-Rad beim Duell (w = Gewicht für die Ziehung)
const DUEL_STAKES := [{label = "10 Konfetti", stake = 10, w = 45}, {label = "20 Konfetti", stake = 20, w = 35}, {label = "Pokal", stake = 20, trophy = true, w = 20}]
const CHARS := [
	{id = "fox", name = "Funki", color = "f2762e", animal = "Fuchs"}, {id = "frog", name = "Quabbel", color = "43b649", animal = "Frosch"},
	{id = "penguin", name = "Pingo", color = "3d5a9e", animal = "Pinguin"}, {id = "bunny", name = "Hoppla", color = "ef7fb3", animal = "Hase"},
	{id = "bear", name = "Brummbo", color = "9b6a42", animal = "Bär"}, {id = "chick", name = "Piepsi", color = "e9b81c", animal = "Küken"}]
const DIFFS := {easy = "Leicht", medium = "Mittel", hard = "Schwer"}

## Wartezeiten in ms
const T := {
	round_intro = 4200, first_intro = 7500,
	# Eröffnung: so lange höchstens, falls jemand das Handy weggelegt hat; ohne Menschen am Tisch nur kurz
	show_max = 120000, show_bots = 1500,
	# Startwürfeln: Pause nach dem letzten Wurf, Anzeige der Reihenfolge
	order_reveal = 1400, order_show = 4600,
	# Schütteln eines Bots, Wurf bis zum letzten Hüpfer, danach Kippeln und Ablesen
	shake = 800, roll_spin = 1350, roll_show = 2000,
	# Ein Feld weiter; hop = jeder weitere Hüpfer auf einem langen Weg zwischen zwei Feldern
	step = 650, hop = 470, land_pause = 1000,
	event_short = 3000, event_announce = 2800, event_cannon = 5200, event_swap = 3400, event_long = 4200, trophy_info = 3400,
	bee_steal = 2600, ferry_ride = 4600, cherry_snap = 2600, whoopee = 2600, gum = 2800,
	# Einfache Meldungen (blaues oder rotes Feld) schließen sich selbst
	quick_info = 2200, bot_think = 2000,
	# Nach dem Juckpulver eines Bots: bis die Dose gestreut hat und alle gesehen haben, wen es juckt
	itch = 3600,
	# Menschen haben kein Zeitlimit: Erst danach darf der Gastgeber drängeln, dann bleibt noch der Countdown
	hurry = 15000, rush = 10000,
	# Notbremse, falls bei Textboxen niemand tippt
	afk_read = 90000,
	# So lange wartet der Start eines Minispiels auf jemanden, dessen Verbindung gerade abgerissen ist
	mg_away = 15000,
	# Mister Konfetti zieht das Spiel aus dem Hut (seiten/hutzug.gd), davor bei wheel2 noch das Modus-Rad; Einsatz-Rad beim Duell
	wheel = 6800, wheel2 = 9800, duel_wheel = 4000,
	mg_grace = 9000, mg_done_hold = 1600, mg_result = 15000, final = 50000, live_tick = 200,
	# Pause nach dem Ende eines Spiels, das der Gastgeber rechnet
	rt_hold = 1200,
}

var s: Dictionary
var rng: Rng
## Eigene Uhr in ms. In der Pause steht sie still
var now := 0.0
var board: Dictionary
## Nur zum Ausprobieren: {space = "event", event = "cannon"} – jedes Feld wirkt wie dieses
var debug := {}

## Wartende Dinge: {at, n, run}
var _wait: Array[Dictionary] = []
var _n := 0
var _bot_runs := {}
var _live := 0.0
var _mg_start := 0.0
## Wann (ms Spielzeit) die Ergebnisse der Menschen ankamen (für Wettläufe)
var _score_at := {}
var _rt: Variant = null
var _wheel_done := false
## Gerade erst weg (Handy kurz gesperrt, Funkloch): zählt vor einem Minispiel noch nicht als abwesend
var _just_left := {}
## Was passiert, wenn der Countdown nach dem Drängeln abläuft
var _rush := Callable()
## Hüpfer des letzten Schritts (für die Wartezeit bis zum nächsten)
var _hops := 1
## In diesem Zug schon gepflanzt (höchstens eine Kirsche pro Zug)
var _planted := false
var _step_id := 0

func _init(code: String, display: String, sd := -1, restore := {}) -> void:
	rng = Rng.new(sd if sd >= 0 else randi())
	s = restore if restore.size() else {
		code = code, display = display, hostPid = null,
		settings = {mode = "ffa", rounds = Brett.by_id(Brett.DEFAULT).rounds, total = 4, botDiff = "medium", mgOnly = false, mgPick = "", mgCat = "", board = Brett.DEFAULT},
		round = 0, order = [], turnIdx = 0, players = {}, trophyAt = 0, phase = {k = "lobby"}, fx = [], lastGames = [], rev = 0,
	}
	if not Brett.all().has(s.settings.board):
		s.settings.board = Brett.DEFAULT
	board = Brett.by_id(s.settings.board)
	if restore.size():
		_resume()

# ---------- Zeit ----------

## Lässt die Uhr weiterlaufen und führt aus, was fällig wird
func advance(ms: float) -> void:
	var to := now + ms
	while not s.get("paused", false):
		var next: Variant = null
		for w in _wait:
			if w.at <= to and (next == null or w.at < next.at or (w.at == next.at and w.n < next.n)):
				next = w
		if next == null:
			now = to
			return
		_wait.erase(next)
		now = next.at
		next.run.call()

## Partie vorbei: Wartendes loslassen, sonst hält es die Partie im Speicher
func close() -> void:
	_wait.clear()
	_rush = Callable()

func _after(ms: float, run: Callable) -> void:
	_n += 1
	_wait.append({at = now + ms, n = _n, run = run})

func _emit() -> void:
	s.rev += 1
	changed.emit()

func _set_phase(p: Dictionary) -> void:
	_wait.clear()
	s.phase = p
	_emit()
	_drive()
	# Während des Minispiels gewünschte Pause greift jetzt
	if s.get("pauseNext", false) and p.k != "mgPlay":
		_pause()

func _pause() -> void:
	s.pauseNext = false
	if not s.get("paused", false):
		s.paused = true
		_emit()

func _unpause() -> void:
	s.pauseNext = false
	if not s.get("paused", false):
		_emit()
		return
	s.paused = false
	_emit()
	# Wer in der Pause gegangen ist, wird jetzt vertreten
	for p in humans():
		if not p.connected:
			_cover_absent(p.id)
	_someone_missing()

# ---------- Kleine Helfer ----------

func _fx(kind: String, pid: Variant, amount: int, text: String, more := {}) -> void:
	s.fx.append(_with({id = (s.fx[-1].id if s.fx.size() else 0) + 1, kind = kind, pid = pid, amount = amount, text = text}, more))
	if s.fx.size() > 12:
		s.fx.pop_front()

## Setzt der Spieler gerade aus (oder ist ein Bot)? Dann entscheidet das Spiel
func bot_like(pid: String) -> bool:
	var p: Variant = s.players.get(pid)
	return p == null or p.bot or not p.connected

## Konfetti dazu oder weg (nie unter 0). Gibt zurück, was sich wirklich geändert hat
## from = woher es kommt (Bonus.FROM), für die Auflösung am Ende
func _gain(p: Dictionary, n: int, from := "field") -> int:
	n = maxi(n, -p.confetti)
	p.confetti += n
	if n > 0:
		p.stats.confettiEarned += n
		_note("confetti", from, p.id, n)
	if n != 0:
		_fx("confetti", p.id, n, "%+d" % n)
	return n

## Mitschreiben, wie die Zahlen für den Bonus-Pokal zusammenkommen: {Schlüssel: {Spieler: Menge}}. Daraus macht Bonus.tale() am Ende
## die Auflösung Schritt für Schritt. Nur für die gezogene Kategorie, der Spielstand geht ja ständig an alle Handys
func _note(bonus: String, key: String, pid: String, n: int) -> void:
	if s.get("bonus", "") != bonus:
		return
	if not s.has("tale"):
		s.tale = {}
	if not s.tale.has(key):
		s.tale[key] = {}
	s.tale[key][pid] = s.tale[key].get(pid, 0) + n

func _pay(p: Dictionary, price: int) -> void:
	p.confetti -= price
	_fx("confetti", p.id, -price, "-%d" % price)

func humans() -> Array:
	return s.players.values().filter(func(p: Dictionary) -> bool: return not p.bot)

func _humans_on() -> Array:
	return humans().filter(func(p: Dictionary) -> bool: return p.connected).map(func(p: Dictionary) -> String: return p.id)

func _teams_mode() -> bool:
	return s.settings.mode == "teams"

## Kopie mit Änderungen. null = Eintrag weglassen
static func _with(d: Dictionary, more: Dictionary) -> Dictionary:
	var out := d.duplicate()
	for k: String in more:
		if more[k] == null:
			out.erase(k)
		else:
			out[k] = more[k]
	return out

# ---------- Eingaben ----------

## Eine Eingabe. from = Spieler ("" = der Fernseher), host = kommt vom Gastgeber. Was gerade nicht erlaubt ist, passiert nicht
func dispatch(from: String, a: Dictionary, host := false) -> void:
	var ph: Dictionary = s.phase
	var me: Variant = s.players.get(from)
	var t := str(a.get("t", ""))
	# In der Pause geht nur Weitermachen (und Kommen und Gehen)
	if s.get("paused", false) and t not in ["pause", "join", "leave"]:
		return
	var mine: bool = from != "" and ph.get("pid", "") == from
	var playing: bool = from != "" and ph.k in ["mgIntro", "mgPlay"] and from in Spiele.flat(ph.teams)
	match t:
		"pause":
			if not host or ph.k in ["lobby", "over"]:
				return
			if not a.get("on", false):
				_unpause()
			elif ph.k == "mgPlay":
				s.pauseNext = true
				_emit()
			else:
				_pause()
		"join":
			_join(from, me, str(a.get("name", "")), str(a.get("char", "")))
		"leave":
			if me != null and ph.k == "lobby":
				s.players.erase(from)
				_emit()
			else:
				set_connected(from, false)
		"setChar":
			if me != null and ph.k == "lobby" and _is_char(a.get("char")) and not _taken(a.char, from):
				me.char = a.char
				_emit()
		"settings":
			if host and ph.k == "lobby" and a.get("patch") is Dictionary:
				_settings(a.patch)
		"setTeam":
			if host and ph.k == "lobby" and s.players.has(a.get("pid", "")):
				s.players[a.pid].team = 1 if _int(a.get("team")) == 1 else 0
				_emit()
		"start":
			if host and ph.k == "lobby" and humans().size() >= 1:
				_start_game()
		"roll":
			if ph.k == "turn" and mine:
				_do_roll(_num(a.get("power"), 0.4))
			elif ph.k == "order":
				_order_roll(from)
		"shake":
			var on: bool = a.get("on") == true
			if ph.k == "turn" and mine and ph.get("shake", false) != on:
				ph.shake = on
				_emit()
		"item":
			if ph.k == "turn" and mine:
				_use_item(str(a.get("item", "")), str(a.get("pid", "")))
		"branch":
			if ph.k == "branch" and mine and _int(a.get("to")) in ph.options:
				_go(ph.pid, _int(a.to), ph.left)
		"buy":
			if ph.k == "trophy" and mine:
				_resolve_trophy(a.get("yes") == true)
		"shop":
			if ph.k == "shop" and mine:
				_resolve_shop(a.items if a.get("items") is Array else [])
		"hurry":
			if host and ph.get("hurry", "") == "can" and _rush.is_valid():
				ph.hurry = "on"
				_emit()
				_after(T.rush, _rush)
		"bee":
			if ph.k == "bee" and mine:
				_resolve_bee(str(a.pid) if a.get("pid") != null else "", "confetti" if a.get("what", "") == "confetti" else "trophy")
		"plant":
			if ph.k == "plant" and mine:
				_resolve_plant(a.get("yes") == true)
		"ferry":
			if ph.k == "ferry" and not ph.get("ride", false) and mine:
				_resolve_ferry(a.get("yes") == true)
		"duel":
			if ph.k == "duel" and ph.get("spun", false) and mine and a.get("pid", "") in ph.options:
				_start_duel(ph.pid, a.pid)
		"practice":
			if ph.k == "mgIntro" and playing:
				var list: Array = ph.get("practicing", []).filter(func(i: String) -> bool: return i != from)
				if a.get("on") == true:
					# Wer übt, ist nicht (mehr) bereit: Nach dem Üben tippt er selbst auf „Bereit“
					list.append(from)
					ph.ready = ph.ready.filter(func(i: String) -> bool: return i != from)
				ph.practicing = list
				_emit()
		"ready":
			if ph.k == "mgIntro" and from != "" and from not in ph.ready:
				ph.ready.append(from)
				_emit()
				_check_ready()
		"score":
			if ph.k == "mgPlay" and playing and not ph.scores.has(from):
				var v := _num(a.get("value"), NAN)
				ph.scores[from] = clampf(v, 0.0, 1e6) if is_finite(v) else float(Spiele.by_id(ph.game).worst)
				_score_at[from] = now - _mg_start - Spiele.COUNTDOWN
				_emit()
				_check_mg_done()
		"live":
			if ph.k == "mgPlay" and playing and is_finite(_num(a.get("value"), NAN)):
				ph.live[from] = clampf(_num(a.value, 0.0), 0.0, 1000.0)
		"ok":
			_ok(from, host)
		"skip":
			if not host:
				return
			match ph.k:
				"mgResult":
					_after_mg()
				"final":
					_finish_game()
				"show":
					_set_phase({k = "roundIntro"})
		"lobby":
			if host and ph.k in ["over", "final"]:
				_back_to_lobby()

## Zahlen von anderen Geräten können alles Mögliche sein
static func _num(v: Variant, other: float) -> float:
	return float(v) if v is float or v is int else other

static func _int(v: Variant) -> int:
	return int(v) if (v is float and is_finite(v)) or v is int else -1

static func _is_char(v: Variant) -> bool:
	return CHARS.any(func(c: Dictionary) -> bool: return c.id == v)

func _join(from: String, me: Variant, name: String, ch: String) -> void:
	if from == "":
		return
	if not _is_char(ch):
		ch = "fox"
	if me != null:
		me.connected = true
		_just_left.erase(from)
		if s.phase.k == "lobby":
			me.name = clean_name(name)
			if not _taken(ch, from):
				me.char = ch
		_emit()
		return
	var hs := humans()
	if s.phase.k != "lobby" or hs.size() >= 4:
		return
	var team := 0 if hs.filter(func(h: Dictionary) -> bool: return h.team == 0).size() < 2 else 1
	s.players[from] = _new_player(from, clean_name(name), _free_char() if _taken(ch) else ch, false, team)
	s.settings.total = maxi(s.settings.total, humans().size())
	_emit()

func _settings(patch: Dictionary) -> void:
	var st: Dictionary = s.settings.duplicate()
	for k: String in ["mode", "botDiff", "mgCat", "mgPick", "board"]:
		if patch.has(k):
			st[k] = str(patch[k])
	st.rounds = clampi(_int(patch.get("rounds", st.rounds)), 3, Brett.ROUNDS.max)
	st.total = clampi(_int(patch.get("total", st.total)), maxi(2, humans().size()), 4)
	st.mgOnly = patch.get("mgOnly", st.mgOnly) == true
	if st.mode != "teams":
		st.mode = "ffa"
	else:
		st.total = 4
	if not DIFFS.has(st.botDiff):
		st.botDiff = "medium"
	if st.mgCat != "" and not Spiele.NEED.has(st.mgCat):
		st.mgCat = ""
	# Ein gewähltes Spiel muss es geben, zur Kategorie und zur Zahl der Spieler passen
	var m := Spiele.by_id(st.mgPick)
	if not m.size() or (st.mgCat != "" and st.mgCat not in m.slots) or not Spiele.fits(m, st.total):
		st.mgPick = ""
	if not Brett.all().has(st.board):
		st.board = Brett.DEFAULT
	s.settings = st
	board = Brett.by_id(st.board)
	_emit()

## Verbindung weg oder wieder da
func set_connected(pid: String, c: bool) -> void:
	var p: Variant = s.players.get(pid)
	if p == null or p.bot or p.connected == c:
		return
	p.connected = c
	_emit()
	_just_left.erase(pid)
	if c:
		return
	_just_left[pid] = true
	var ph: Dictionary = s.phase
	if ph.k == "mgIntro":
		_wait_away(pid)
	# In der Pause übernimmt der Bot erst danach
	if s.get("paused", false):
		return
	_cover_absent(pid)
	_someone_missing()
	if ph.k == "mgPlay":
		var def := Spiele.by_id(ph.game)
		if not def.get("live", false) and not def.rt and not _bot_runs.has(pid):
			_bot_runs[pid] = _bot_run(def, pid)
		_check_mg_done()

## Ein Bot übernimmt die Entscheidungen, bis der Spieler zurück ist (es gibt ja kein Zeitlimit)
func _cover_absent(pid: String) -> void:
	var ph: Dictionary = s.phase
	if ph.k in ["turn", "branch", "trophy", "shop", "ferry", "bee", "plant", "duel"] and ph.pid == pid:
		_drive()
	# Startwürfeln: Für Abwesende würfelt der Bot gleich
	if ph.k == "order" and not ph.has("ranking") and pid in ph.need:
		_after(900, func() -> void: _order_roll(pid))

## Es fehlt jemand: Vielleicht waren alle anderen schon fertig
func _someone_missing() -> void:
	var ph: Dictionary = s.phase
	if ph.k == "mgIntro":
		_check_ready()
	if ph.get("ok", []).size():
		if ph.k == "mgResult":
			_mg_check_ok()
		if ph.k == "show":
			_show_check_ok()
		_final_check_ok()

# ---------- Lobby ----------

## Das Handy des Gastgebers spielt selbst mit
func add_local(pid: String, name: String, ch: String) -> void:
	s.hostPid = pid
	dispatch(pid, {t = "join", name = name, char = ch})

func _taken(ch: String, but := "") -> bool:
	return s.players.values().any(func(p: Dictionary) -> bool: return p.char == ch and p.id != but)

func _free_char() -> String:
	for c: Dictionary in CHARS:
		if not _taken(c.id):
			return c.id
	return "fox"

static func clean_name(n: String) -> String:
	var t := " ".join(n.replace("\t", " ").replace("\n", " ").split(" ", false)).left(14)
	return t if t != "" else "Spieler"

func _new_player(id: String, name: String, ch: String, bot: bool, team: int) -> Dictionary:
	return {id = id, name = name, char = ch, bot = bot, diff = "medium", connected = true, team = team, pos = board.start,
		confetti = START_CONFETTI, trophies = 0, items = [], color = null, stats = _new_stats()}

static func _new_stats() -> Dictionary:
	return {mgWins = 0, confettiEarned = 0, events = 0, reds = 0, duelWins = 0, steps = 0}

func _drop_bots() -> void:
	for id: String in s.players.keys():
		if s.players[id].bot:
			s.players.erase(id)

func _team_size(t: int) -> int:
	return s.players.values().filter(func(p: Dictionary) -> bool: return p.team == t).size()

func _start_game() -> void:
	board = Brett.by_id(s.settings.board)
	_drop_bots()
	var total := maxi(s.settings.total, humans().size())
	if _teams_mode():
		# Teams ausgleichen: höchstens zwei pro Team
		for p: Dictionary in humans():
			if _team_size(p.team) > 2:
				p.team = 1 - p.team
	var n := 0
	while s.players.size() < total:
		n += 1
		var ch := _free_char()
		var name: String = CHARS.filter(func(c: Dictionary) -> bool: return c.id == ch)[0].name
		var b := _new_player("bot%d" % n, name, ch, true, 0 if _team_size(0) <= _team_size(1) else 1)
		b.diff = s.settings.botDiff
		s.players[b.id] = b
	for p: Dictionary in s.players.values():
		p.merge({pos = board.start, confetti = START_CONFETTI, trophies = 0, items = [], itch = false, color = null, stats = _new_stats()}, true)
	s.order = rng.shuffle(s.players.keys())
	s.round = 1
	s.turnIdx = 0
	s.fx = []
	if board.has("fixedTrophy"):
		s.trophyAt = board.fixedTrophy
	else:
		s.trophyAt = rng.pick(board.spaces.filter(func(sp: Dictionary) -> bool: return sp.get("trophy", false) and sp.id > 3 and sp.id < 13)).id
	s.erase("trophyBack")
	s.cherries = {}
	s.traps = {}
	s.modesLeft = []
	# Ohne Brett gibt es keine Rundenansage: dann zählen einfach die Minispiel-Siege
	s.bonus = "mgWins" if s.settings.mgOnly else rng.pick(Bonus.pool(board))
	s.tale = {}
	if s.settings.mgOnly:
		_start_mg_intro()
		return
	var rolls := {}
	for id: String in s.order:
		rolls[id] = []
	_set_phase({k = "order", rolls = rolls, need = s.order.duplicate()})

func _back_to_lobby() -> void:
	_drop_bots()
	s.order = []
	s.round = 0
	_set_phase({k = "lobby"})

# ---------- Ablauf ----------

## Ein Mensch entscheidet: kein Zeitlimit. Nach einer Weile darf der Gastgeber drängeln, dann läuft ein Countdown,
## und danach entscheidet fallback
func _wait_human(ph: Dictionary, fallback: Callable) -> void:
	_rush = fallback
	if ph.get("hurry", "") == "on":
		_after(T.rush, fallback)
	elif not ph.has("hurry"):
		_after(T.hurry, func() -> void:
			ph.hurry = "can"
			_emit())

## Bot: kurz nachdenken, dann bot(). Mensch: warten, notfalls human()
func _ask(ph: Dictionary, bot: Callable, human: Callable) -> void:
	if bot_like(ph.pid):
		_after(T.bot_think, bot)
	else:
		_wait_human(ph, human)

## Startet Wartezeiten und Bot-Entscheidungen für die aktuelle Phase
func _drive() -> void:
	_rush = Callable()
	var ph: Dictionary = s.phase
	match ph.k:
		"order":
			if ph.has("ranking"):
				_after(T.order_show, func() -> void:
					s.order = ph.ranking
					_set_phase({k = "roundIntro" if s.settings.mgOnly else "show"}))
				return
			for i: int in ph.need.size():
				var id: String = ph.need[i]
				if bot_like(id):
					_after((1800 if ph.get("tie", false) else 900) + i * 450 + rng.whole(0, 500), func() -> void: _order_roll(id))
			if not ph.need.all(bot_like):
				_wait_human(ph, func() -> void:
					for id: String in ph.need.duplicate():
						_order_roll(id))
		"show":
			_after(T.show_max if _humans_on().size() else T.show_bots, func() -> void: _set_phase({k = "roundIntro"}))
		"roundIntro":
			_after(T.first_intro if s.round == 1 and s.settings.mgOnly else T.round_intro, func() -> void:
				s.turnIdx = 0
				_start_turn())
		"turn":
			_ask(ph, _bot_turn, _do_roll)
		"move":
			# Auf langen Wegen hüpft die Figur mehrmals: so lange warten
			var extra: int = (_hops - 1) * T.hop
			_hops = 1
			if ph.has("ask"):
				_after(T.step + extra, func() -> void: _set_phase(ph.ask))
			elif ph.left <= 0:
				_after(T.land_pause + extra, func() -> void: _land(ph.pid))
			else:
				_after(T.step + extra, _step)
		"branch":
			_ask(ph, func() -> void: _go(ph.pid, Bots.branch(s, board, ph.pid, Bots.avoid_cherries(s, board, ph.pid, ph.options, ph.left, rng), rng), ph.left),
				func() -> void: _go(ph.pid, ph.options[0], ph.left))
		"trophy":
			if not ph.canBuy:
				_after(T.quick_info if _humans_on().size() else T.trophy_info, func() -> void: _resolve_trophy(false))
			else:
				_ask(ph, func() -> void: _resolve_trophy(Bots.buy(s, ph.pid, rng)), func() -> void: _resolve_trophy(true))
		"shop":
			_ask(ph, func() -> void: _resolve_shop(Bots.shop(s, board, ph.pid, rng)), func() -> void: _resolve_shop([]))
		"ferry":
			if ph.get("ride", false):
				_after(T.ferry_ride, _arrive_ferry)
			else:
				_ask(ph, func() -> void: _resolve_ferry(Bots.ferry(s, board, ph.pid, ph.to, rng)), func() -> void: _resolve_ferry(false))
		"bee":
			_ask(ph, func() -> void:
				var c := Bots.bee(s, ph.pid, ph.options, ph.loot, rng)
				_resolve_bee(c.get("pid", ""), c.get("what", "trophy")), func() -> void: _resolve_bee(""))
		"plant":
			_ask(ph, func() -> void: _resolve_plant(Bots.plant(s, board, ph.pid, rng)), func() -> void: _resolve_plant(false))
		"event":
			# Ankündigung: Der Effekt folgt von selbst, erst das Ergebnis beendet den Zug.
			# Mit Menschen am Tisch geht es erst weiter, wenn getippt wurde (Zeit zum Lesen)
			if ph.get("stage", "") == "announce":
				return
			if ph.get("quick", false):
				_after(T.quick_info, _after_event)
			elif _humans_on().size():
				_after(T.afk_read, _after_event)
			else:
				_after(T.event_long if ph.tone == "green" else T.event_short, _after_event)
		"duel":
			# Erst dreht das Einsatz-Rad, dann wird der Gegner gewählt
			if not ph.get("spun", false):
				_after(T.duel_wheel, func() -> void: _set_phase(_with(ph, {spun = true})))
			else:
				_ask(ph, func() -> void: _start_duel(ph.pid, Bots.duel(s, ph.pid, ph.options, rng, ph.get("trophy", false))),
					func() -> void: _start_duel(ph.pid, rng.pick(ph.options)))
		"mgIntro":
			# Erst dreht das Glücksrad, dann darf gestartet werden. Von allein geht es nie los:
			# Alle tippen auf „Bereit“, oder der Gastgeber drängelt (sichtbarer Countdown für alle)
			_wheel_done = false
			for id: String in _just_left:
				_wait_away(id)
			_after(T.wheel2 if ph.get("modes", []).size() > 1 else (T.wheel if ph.pool.size() > 1 else 0), func() -> void:
				_wheel_done = true
				_wait_human(ph, _start_mg)
				_check_ready())
		"mgPlay":
			_prepare_mg()
		"mgResult":
			if _humans_on().size():
				_mg_fallback()
			else:
				_after(T.mg_result, _after_mg)
		"final":
			# Die Auflösung läuft auf jedem Gerät von selbst, danach tippen alle
			_after(T.afk_read if _humans_on().size() else T.final, _finish_game)

## Nach einem Neustart beim Gastgeber: in einen sicheren Zustand zurückspringen (eine Pause endet dabei)
func _resume() -> void:
	s.paused = false
	s.pauseNext = false
	var ph: Dictionary = s.phase
	for p in humans():
		if p.id != s.hostPid:
			p.connected = false
	match ph.k:
		"event":
			_set_phase(_with(ph, {stage = "result"}))
		"turn", "roll", "move", "branch", "trophy", "shop", "ferry", "bee", "plant":
			_set_phase(_turn_phase())
		"mgPlay":
			_set_phase(_with({k = "mgIntro", game = ph.game, teams = ph.teams, ready = _bots_of(ph.teams), pool = [ph.game]}, {duel = ph.get("duel"), trophy = ph.get("trophy")}))
		"mgIntro":
			# Die anderen verbinden sich erst wieder: Alle tippen noch einmal auf „Bereit“
			_set_phase(_with(ph, {ready = _bots_of(ph.teams), practicing = [], hurry = null}))
		"lobby", "over":
			pass
		_:
			_set_phase(ph)

func _start_turn() -> void:
	_planted = false
	_set_phase(_turn_phase())

## Zug von vorn: Mit Juckpulver im Fell zählt der Würfel nur bis 3
func _turn_phase() -> Dictionary:
	var pid: String = s.order[s.turnIdx]
	return {k = "turn", pid = pid, usedItem = false, dice = 1, min = 1, max = 3 if s.players[pid].get("itch", false) else 6}

func _use_item(item: String, target: String) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "turn" or ph.usedItem or ph.get("shake", false):
		return
	var p: Dictionary = s.players[ph.pid]
	# Der Regenschirm geht von allein auf, Fallen brauchen einen freien Platz, Juckpulver ein Opfer
	if item not in p.items or item in ["umbrella", "gift"]:
		return
	if item in ["whoopee", "gum"] and not Bots.trap_ok(s, board, p.id):
		return
	if item == "itch" and target not in Bots.foes(s, p.id):
		return
	p.items.remove_at(p.items.find(item))
	ph.usedItem = true
	match item:
		"double":
			ph.dice = 2
			_fx("item", p.id, 0, "Doppelwürfel!")
		"mini":
			ph.max = 3
			_fx("item", p.id, 0, "Mini-Würfel!")
		"big":
			# Gegen Juckpulver hebt es sich auf: ein ganz gewöhnlicher Wurf
			if p.get("itch", false):
				p.itch = false
				_fx("item", p.id, 0, "Wieder 1 bis 6!")
			else:
				ph.min = 4
				_fx("item", p.id, 0, "Großer Würfel!")
			ph.max = 6
		"whoopee", "gum":
			# Fallen liegen heimlich: keine Meldung an die anderen
			_traps()[p.pos] = {kind = item, by = p.id}
		"itch":
			# Die Streudose fliegt von from zu pid (brett/spielbrett.gd), wen es trifft, sagt Mister Konfetti (seiten/tisch.gd)
			var o: Dictionary = s.players[target]
			if _shielded(o, false):
				_fx("itch", o.id, 0, "Nichts juckt!", {from = p.id, shield = true})
			else:
				o.itch = true
				_fx("itch", o.id, 0, "Juckt!", {from = p.id})
		"magnet":
			var foes := Bots.sorted(Bots.foes(s, p.id), func(a: String, b: String) -> int: return s.players[b].confetti - s.players[a].confetti)
			if foes.size():
				var o: Dictionary = s.players[foes[0]]
				if _shielded(o):
					_fx("info", p.id, 0, "Magnet abgewehrt!")
				else:
					var got := -_gain(o, -5)
					_gain(p, got, "steal")
					_fx("info", p.id, 0, "Magnet: %d von %s" % [got, o.name])
	_emit()

## Regenschirm dabei? Dann fängt er den Streich ab und ist verbraucht
func _shielded(p: Dictionary, tell := true) -> bool:
	if "umbrella" not in p.items:
		return false
	p.items.remove_at(p.items.find("umbrella"))
	if tell:
		_fx("info", p.id, 0, "Regenschirm auf!")
	return true

## Startwürfeln: Wer die höchste Zahl hat, beginnt. Bei Gleichstand würfeln die Betroffenen nach
func _order_roll(pid: String) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "order" or ph.has("ranking") or pid not in ph.need:
		return
	ph.rolls[pid].append(rng.whole(1, 6))
	ph.need = ph.need.filter(func(id: String) -> bool: return id != pid)
	_emit()
	if ph.need.size():
		return
	_after(T.order_reveal, func() -> void:
		var ids: Array = ph.rolls.keys()
		var tied := ids.filter(func(id: String) -> bool: return ids.any(func(o: String) -> bool: return o != id and ph.rolls[o] == ph.rolls[id]))
		if tied.size():
			_set_phase({k = "order", rolls = ph.rolls, need = tied, tie = true})
			return
		_set_phase({k = "order", rolls = ph.rolls, need = [], ranking = Bots.sorted(ids, func(a: String, b: String) -> int:
			var x: Array = ph.rolls[a]
			var y: Array = ph.rolls[b]
			for i in mini(x.size(), y.size()):
				if x[i] != y[i]:
					return y[i] - x[i]
			return y.size() - x.size())}))

func _bot_turn() -> void:
	var ph: Dictionary = s.phase
	var it := Bots.item(s, board, ph.pid, rng)
	if it.size() and not ph.usedItem:
		_use_item(it.item, it.pid)
		_after(T.itch if it.item == "itch" else T.bot_think, _bot_roll)
	else:
		_bot_roll()

## Auch Bots schütteln erst: So sieht man allen an, dass gleich gewürfelt wird
func _bot_roll() -> void:
	if s.phase.k != "turn":
		return
	s.phase.shake = true
	_emit()
	_after(T.shake, func() -> void: _do_roll(randf_range(0.3, 1.0)))

## power = Schwung beim Loslassen (0 bis 1, nur fürs Auge)
func _do_roll(power := 0.4) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "turn":
		return
	s.players[ph.pid].itch = false
	_set_phase({k = "roll", pid = ph.pid, value = null, dice = ph.dice, min = ph.min, max = ph.max, power = clampf(power, 0.0, 1.0)})
	_after(T.roll_spin, func() -> void:
		var v := 0
		for i: int in ph.dice:
			v += rng.whole(ph.min, ph.max)
		# Zwei Würfel zeigen die Summe so verteilt wie auf dem Brett
		for f: int in split(v, ph.dice):
			_note("steps", str(f), ph.pid, f)
		s.phase.value = v
		_emit()
		_after(T.roll_show, func() -> void: _set_phase({k = "move", pid = ph.pid, left = v})))

## So verteilt sich ein Wurf auf ein oder zwei Würfel
static func split(v: int, dice: int) -> Array[int]:
	return [ceili(v / 2.0), v - ceili(v / 2.0)] if dice == 2 else [v]

func _step() -> void:
	var ph: Dictionary = s.phase
	if ph.k != "move" or ph.left <= 0:
		return
	var next: Array = board.spaces[s.players[ph.pid].pos].next
	if next.size() > 1:
		_set_phase({k = "branch", pid = ph.pid, left = ph.left, options = next.duplicate()})
	else:
		_go(ph.pid, next[0], ph.left)

## Ein Schritt zum Feld to. Liegt auf dem Weg dorthin ein Stand, hält man vorher dort an
func _go(pid: String, to: int, left: int) -> void:
	var p: Dictionary = s.players[pid]
	if _passes("shop", p, to) and p.items.size() < MAX_ITEMS and SHOP.any(func(o: Dictionary) -> bool: return p.confetti >= o.price):
		_set_phase({k = "shop", pid = pid, left = left, to = to})
	elif _passes("bee", p, to) and _bee_open(p):
		_set_phase({k = "bee", pid = pid, left = left, to = to, options = bee_targets(pid) if p.confetti >= BEE_PRICE else [], loot = bee_loot(pid)})
	else:
		_advance_to(pid, to, left)

func _passes(what: String, p: Dictionary, to: int) -> bool:
	return board.has(what) and p.pos == board[what].from and to == board[what].to

func _advance_to(pid: String, to: int, left: int) -> void:
	var p: Dictionary = s.players[pid]
	var from: Dictionary = board.spaces[p.pos]
	var way: int = from.next.find(to)
	_hops = (from.via[way].size() if from.has("via") and from.via.size() > way and from.via[way] != null else 0) + 1
	p.pos = to
	p.stats.steps += 1
	left -= 1
	var by := _trap_for(p, "gum")
	# Kaugummi: Wer darüberläuft, klebt fest und bleibt hier stehen
	if by.size() and left > 0:
		_traps().erase(to)
		if not _shielded(p):
			_set_phase({k = "event", pid = pid, title = "Kaugummi!", text = "%s klebt fest! Schöne Grüße von %s." % [p.name, by.name], tone = "red", kind = "gum", other = by.id, stage = "announce"})
			_after(T.gum + (_hops - 1) * T.hop, func() -> void: _arrive(pid, to, 0))
			return
	_arrive(pid, to, left)

## Ein Schritt auf ein Feld: Pokal, Fähre oder Sahnetupfer, sonst weiter.
## Gefragt wird erst, wenn die Figur dort steht: Bis dahin hüpft sie noch (ask = was danach kommt)
func _arrive(pid: String, to: int, left: int) -> void:
	var p: Dictionary = s.players[pid]
	var sp: Dictionary = board.spaces[to]
	var ask: Variant = null
	if to == s.trophyAt and not s.has("trophyBack"):
		ask = {k = "trophy", pid = pid, left = left, canBuy = p.confetti >= TROPHY_PRICE}
	elif sp.has("ferry") and p.confetti >= FERRY_PRICE:
		ask = {k = "ferry", pid = pid, left = maxi(0, left), from = to, to = sp.ferry}
	elif left > 0 and _can_plant(p, to):
		# Beim Vorbeilaufen an einem freien Sahnetupfer: Kirsche pflanzen? (Beim Landen fragt _land())
		ask = {k = "plant", pid = pid, left = left}
	_set_phase(_with({k = "move", pid = pid, left = maxi(0, left)}, {ask = ask}))

# ---------- Heimliche Fallen ----------

func _traps() -> Dictionary:
	if not s.has("traps"):
		s.traps = {}
	return s.traps

## Liegt hier eine fremde Falle dieser Art? Gibt den Besitzer zurück (eigene und die vom Team schnappen nicht zu)
func _trap_for(p: Dictionary, kind: String) -> Dictionary:
	var t: Variant = _traps().get(p.pos)
	if t == null or t.kind != kind:
		return {}
	return _enemy(p, t.by)

## Der Spieler by, falls er p einen Streich spielen darf
func _enemy(p: Dictionary, by: String) -> Dictionary:
	var o: Variant = s.players.get(by)
	if o == null or o.id == p.id or (_teams_mode() and o.team == p.team):
		return {}
	return o

## Auf ein Pupskissen gesetzt: Schweigegeld an den Besitzer
func _whoopee(p: Dictionary, o: Dictionary) -> void:
	p.color = "red"
	var n := -_gain(p, -WHOOPEE_FINE)
	_gain(o, n, "steal")
	var base := {k = "event", pid = p.id, title = "Pfffffft!", tone = "red", kind = "whoopee", other = o.id}
	_set_phase(_with(base, {text = "%s sitzt auf einem Pupskissen …" % p.name, stage = "announce"}))
	var text := "Wie peinlich! %s zahlt %s %d Konfetti Schweigegeld." % [p.name, o.name, n] if n > 0 else "Wie peinlich! Aber %s hat kein Konfetti dabei." % p.name
	_after(T.whoopee, func() -> void: _set_phase(_with(base, {text = text, stage = "result"})))

# ---------- Schnapp-Kirschen ----------

func _cherries() -> Dictionary:
	if not s.has("cherries"):
		s.cherries = {}
	return s.cherries

func cherry_count(pid: String) -> int:
	return _cherries().values().count(pid)

func _can_plant(p: Dictionary, at: int) -> bool:
	return board.spaces[at].type == "cream" and not _cherries().has(at) and p.confetti >= CHERRY_PRICE and cherry_count(p.id) < CHERRY_MAX and not _planted

func _resolve_plant(yes: bool) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "plant":
		return
	var p: Dictionary = s.players[ph.pid]
	var planted := false
	# Noch einmal prüfen: Feld frei, genug Konfetti, Grenze nicht erreicht
	if yes and _can_plant(p, p.pos):
		_cherries()[p.pos] = p.id
		_planted = true
		planted = true
		_pay(p, CHERRY_PRICE)
	if ph.left > 0:
		_set_phase({k = "move", pid = p.id, left = ph.left})
		return
	# Gelandet: Die +3 vom Sahnetupfer gab es schon
	p.color = "blue"
	var n := 3 * _mult()
	_set_phase({k = "event", pid = p.id, text = "Schnapp-Kirsche gepflanzt! (+%d Konfetti)" % n if planted else "+%d Konfetti" % n, tone = "blue", quick = true})

## Gelandet auf der Kirsche eines anderen: Sie schnappt zu und der Pokal (oder Konfetti) geht an den Besitzer
func _snap(p: Dictionary, o: Dictionary) -> void:
	p.color = "red"
	_cherries().erase(p.pos)
	# Alles wechselt sofort (sicher bei einem Neustart), die Anzeige folgt nach dem Zuschnappen
	var text: String
	var trophy: bool = p.trophies > 0
	if trophy:
		p.trophies -= 1
		o.trophies += 1
		text = "%s gibt %s einen Pokal!" % [p.name, o.name]
	else:
		var n := -_gain(p, -CHERRY_FINE)
		_gain(o, n, "steal")
		text = "%s hat keinen Pokal und gibt %s %d Konfetti." % [p.name, o.name, n] if n > 0 else "%s hat nichts dabei. Die Kirsche welkt beleidigt." % p.name
	var base := _with({k = "event", pid = p.id, title = "Schnapp-Kirsche!", tone = "red", kind = "cherry", other = o.id}, {loot = "trophy" if trophy else null})
	_set_phase(_with(base, {text = "%ss Kirsche schnappt zu …" % o.name, stage = "announce"}))
	_after(T.cherry_snap, func() -> void:
		if trophy:
			_trophy_moves(p, o)
		_set_phase(_with(base, {text = text, stage = "result"})))

func _trophy_moves(from: Dictionary, to: Dictionary) -> void:
	_fx("trophy", from.id, -1, "−1 Pokal")
	_fx("trophy", to.id, 1, "+1 Pokal")

# ---------- Fähre ----------

func _resolve_ferry(yes: bool) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "ferry" or ph.get("ride", false):
		return
	var p: Dictionary = s.players[ph.pid]
	if yes and p.confetti >= FERRY_PRICE:
		# Bezahlen und übersetzen passieren sofort (sicher bei einem Neustart), das Boot fährt danach sichtbar hinüber
		_pay(p, FERRY_PRICE)
		p.pos = ph.to
		_set_phase(_with(ph, {ride = true}))
	else:
		_ferry_over(p, ph.left, "Am Steg: heute keine Überfahrt.")

func _arrive_ferry() -> void:
	var ph: Dictionary = s.phase
	if ph.k == "ferry" and ph.get("ride", false):
		_ferry_over(s.players[ph.pid], ph.left, "Angekommen: %s" % board.areas[board.spaces[ph.to].get("area", 0)].name)

func _ferry_over(p: Dictionary, left: int, text: String) -> void:
	if left > 0:
		_set_phase({k = "move", pid = p.id, left = left})
		return
	p.color = "green"
	_set_phase({k = "event", pid = p.id, text = text, tone = "green", quick = true})

# ---------- Souvenirladen ----------

## Alles aus der Tüte bezahlen: jedes Teil höchstens einmal, solange Konfetti und Platz reichen
func _resolve_shop(items: Array) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "shop":
		return
	var p: Dictionary = s.players[ph.pid]
	var gifts := 0
	for o in SHOP:
		if o.item not in items or p.confetti < o.price or p.items.size() >= MAX_ITEMS:
			continue
		p.confetti -= o.price
		p.items.append(o.item)
		# Souvenirs bleiben geheim, Würfel darf jeder sehen
		if o.item in SECRET:
			gifts += 1
		else:
			_fx("item", p.id, 0, ITEMS[o.item].name)
	if gifts:
		_fx("item", p.id, 0, "Ein Päckchen" if gifts == 1 else "%d Päckchen" % gifts)
	# Weiter auf dem Weg: Erst jetzt zählt der Schritt zum nächsten Feld
	_advance_to(p.id, ph.to, ph.left)

# ---------- Schummelhummel ----------

## Wem darf die Hummel einen Pokal klauen? Nur wer mehr Pokale hat und mindestens zwei (der letzte ist sicher)
func bee_targets(pid: String) -> Array:
	return Bots.foes(s, pid).filter(func(id: String) -> bool: return s.players[id].trophies >= 2 and s.players[id].trophies > s.players[pid].trophies)

## Wem kann sie Konfetti stibitzen?
func bee_loot(pid: String) -> Array:
	return Bots.foes(s, pid).filter(func(id: String) -> bool: return s.players[id].confetti >= BEE_LOOT[0])

## Lohnt sich der Halt an ihrem Stand?
func _bee_open(p: Dictionary) -> bool:
	return (p.confetti >= BEE_PRICE and bee_targets(p.id).size() > 0) or (p.confetti >= BEE_SNACK and bee_loot(p.id).size() > 0)

func _resolve_bee(victim: String, what := "trophy") -> void:
	var ph: Dictionary = s.phase
	if ph.k != "bee":
		return
	var p: Dictionary = s.players[ph.pid]
	var cup := what == "trophy"
	var price := BEE_PRICE if cup else BEE_SNACK
	# Alles noch einmal prüfen: Preis und Ziel müssen jetzt noch gelten
	if p.confetti < price or victim not in (bee_targets(p.id) if cup else bee_loot(p.id)):
		_advance_to(p.id, ph.to, ph.left)
		return
	var o: Dictionary = s.players[victim]
	# Bezahlung und Beute wechseln sofort (ein Neustart kann nichts halb erledigen), die Anzeige folgt nach dem Flug
	_pay(p, price)
	var base := _with({k = "event", pid = p.id, title = "Schummelhummel", tone = "green", kind = "bee", other = o.id, then = {to = ph.to, left = ph.left}}, {loot = "trophy" if cup else null})
	var got := 0
	if cup:
		o.trophies -= 1
		p.trophies += 1
	else:
		got = mini(o.confetti, rng.whole(BEE_LOOT[0], BEE_LOOT[1]))
	_set_phase(_with(base, {text = "Die Hummel schwirrt zu %s …" % o.name, stage = "announce"}))
	if not cup:
		_gain(o, -got)
		_gain(p, got, "steal")
	_after(T.bee_steal, func() -> void:
		if cup:
			_trophy_moves(o, p)
		var text := "Die Hummel klaut %s einen Pokal und bringt ihn %s!" % [o.name, p.name] if cup else "Die Hummel stibitzt %s %d Konfetti für %s." % [o.name, got, p.name]
		_set_phase(_with(base, {text = text, stage = "result"})))

# ---------- Pokal ----------

func _move_trophy() -> void:
	# Fester Pokal (Riesentorte): eine volle Runde ohne Pokal, zu Beginn der übernächsten Runde steht ein neuer da
	if board.has("fixedTrophy"):
		s.trophyAt = board.fixedTrophy
		s.trophyBack = s.round + 2
		return
	s.trophyAt = rng.pick(board.spaces.filter(func(sp: Dictionary) -> bool: return sp.get("trophy", false) and sp.id != s.trophyAt)).id

func _resolve_trophy(yes: bool) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "trophy":
		return
	var p: Dictionary = s.players[ph.pid]
	var bought: bool = yes and p.confetti >= TROPHY_PRICE
	if bought:
		p.confetti -= TROPHY_PRICE
		p.trophies += 1
		_fx("trophy", p.id, 1, "Pokal!")
		_move_trophy()
	if ph.left > 0:
		_set_phase({k = "move", pid = p.id, left = ph.left})
		return
	p.color = "green"
	var text := "Gelandet am Pokal."
	if bought:
		text = "%s schnappt sich den Pokal!" % p.name
		if s.has("trophyBack"):
			text += " Ein neuer kommt in Runde %d." % s.trophyBack
	_set_phase({k = "event", pid = p.id, text = text, tone = "green", quick = not bought})

# ---------- Felder ----------

## In den letzten drei Runden zählen die Felder doppelt
func finale() -> bool:
	return s.round > s.settings.rounds - 3

func _mult() -> int:
	return 2 if finale() else 1

func _land(pid: String) -> void:
	var p: Dictionary = s.players[pid]
	var sp: Dictionary = board.spaces[p.pos]
	var plus := 3 * _mult()
	var text := ""
	var tone := "green"
	# Heimliches Pupskissen? Dann passiert nur das (der Regenschirm fängt es ab)
	var prank := _trap_for(p, "whoopee")
	if prank.size():
		_traps().erase(p.pos)
		if not _shielded(p):
			_whoopee(p, prank)
			return
	match debug.get("space", sp.type):
		"start", "plus":
			_gain(p, plus)
			text = "+%d Konfetti" % plus
			tone = "blue"
		"minus":
			var lost := -_gain(p, -plus)
			p.stats.reds += 1
			_note("reds", str(s.round), pid, 1)
			text = "−%d Konfetti" % lost
			tone = "red"
		"item":
			if p.items.size() < MAX_ITEMS:
				var it: String = rng.pick(FINDS)
				p.items.append(it)
				_fx("item", p.id, 0, "Ein Päckchen" if it in SECRET else ITEMS[it].name)
				text = "Ein Päckchen gefunden! Was drin ist, bleibt geheim." if it in SECRET else "Item gefunden: %s" % ITEMS[it].name
			else:
				_gain(p, 3)
				text = "Tasche voll: +3 Konfetti"
		"event":
			p.stats.events += 1
			p.color = "green"
			_event(p)
			return
		"cream":
			var o := _enemy(p, _cherries().get(sp.id, ""))
			if o.size() and _shielded(p):
				_cherries().erase(sp.id)
			elif o.size():
				_snap(p, o)
				return
			# Freier Sahnetupfer oder eigene Kirsche: wie ein blaues Feld, dazu darf man pflanzen
			_gain(p, plus)
			if _can_plant(p, sp.id):
				p.color = "blue"
				_set_phase({k = "plant", pid = pid, left = 0})
				return
			text = "+%d Konfetti" % plus
			if _cherries().has(sp.id):
				text += " · hier wartet %s Kirsche" % ("deine" if s.cherries[sp.id] == pid else "eine befreundete")
			tone = "blue"
		"ferry":
			if sp.has("ferry") and p.confetti >= FERRY_PRICE:
				_set_phase({k = "ferry", pid = pid, left = 0, from = sp.id, to = sp.ferry})
				return
			text = "Am Steg: Die Fähre kostet %d Konfetti." % FERRY_PRICE
		"duel":
			p.color = "green"
			var options := Bots.foes(s, pid)
			if options.size():
				_duel(pid, options)
				return
			text = "Niemand zum Duellieren da."
	p.color = tone
	# Hier landen nur schlichte Feld-Meldungen
	_set_phase({k = "event", pid = pid, text = text, tone = tone, quick = true})

func _duel(pid: String, options: Array) -> void:
	# Der Pokal kommt nur aufs Rad, wenn überhaupt jemand Beteiligtes einen hat
	var any: bool = ([pid] + options).any(func(id: String) -> bool: return s.players[id].trophies > 0)
	var wheel := DUEL_STAKES.filter(func(d: Dictionary) -> bool: return any or not d.has("trophy"))
	var r: float = rng.next() * wheel.reduce(func(n: int, d: Dictionary) -> int: return n + d.w, 0)
	var got: Dictionary = wheel[0]
	for d: Dictionary in wheel:
		r -= d.w
		if r < 0.0:
			got = d
			break
	_set_phase(_with({k = "duel", pid = pid, options = options, stake = got.stake, stakes = wheel.map(func(d: Dictionary) -> String: return d.label)}, {trophy = got.get("trophy")}))

## Ereignis auswählen und ankündigen. Der Effekt passiert erst danach
func _event(p: Dictionary) -> void:
	var others: Array = s.players.values().filter(func(o: Dictionary) -> bool: return o.id != p.id)
	# Fester Pokal: keine Pokal-Wanderung
	var what: String = debug.get("event", "")
	if what == "":
		what = rng.pick(["rain", "swap", "donate", "cannon"] if board.has("fixedTrophy") else ["rain", "swap", "trophy", "donate", "cannon"])
	var base := {k = "event", pid = p.id, tone = "green", kind = what}
	var say := ""
	var wait: int = T.event_announce
	var act: Callable
	match what:
		"rain":
			base.title = "Konfetti-Regen!"
			say = "Über %s ziehen bunte Wolken auf…" % p.name
			act = func() -> String:
				_gain(p, 6, "event")
				return "+6 Konfetti für %s!" % p.name
		"swap":
			var o: Dictionary = rng.pick(others)
			base.title = "Wirbelwind!"
			base.other = o.id
			say = "Ein Wirbelwind erfasst %s…" % p.name
			wait = T.event_swap
			act = func() -> String:
				var at: int = p.pos
				p.pos = o.pos
				o.pos = at
				_fx("info", p.id, 0, "Platztausch!")
				return "%s tauscht den Platz mit %s." % [p.name, o.name]
		"trophy":
			base.title = "Pokal-Wanderung!"
			say = "Der Pokal wird unruhig…"
			act = func() -> String:
				_move_trophy()
				_fx("info", null, 0, "Der Pokal zieht um")
				return "Der Pokal fliegt an einen neuen Ort."
		"donate":
			var o: Dictionary = Bots.sorted(others, func(a: Dictionary, b: Dictionary) -> int: return a.confetti - b.confetti)[0]
			base.title = "Spendierlaune!"
			base.other = o.id
			say = "%s fühlt sich heute großzügig…" % p.name
			act = func() -> String:
				var n := -_gain(p, -4)
				_gain(o, n, "event")
				return "%s schenkt %s %d Konfetti." % [p.name, o.name, n]
		_:
			base.title = "Konfetti-Kanone!"
			say = "Eine Konfetti-Kanone fährt aus dem Boden. %s klettert hinein…" % p.name
			wait = T.event_cannon
			act = func() -> String:
				p.pos = rng.pick(board.spaces.filter(func(sp: Dictionary) -> bool: return sp.id != p.pos)).id
				_fx("info", p.id, 0, "WUMMS!")
				return "WUMMS! %s fliegt quer über die Insel." % p.name
	_note("events", what, p.id, 1)
	_set_phase(_with(base, {text = say, stage = "announce"}))
	_after(wait, func() -> void:
		var text: String = act.call()
		_set_phase(_with(base, {text = text, stage = "result"})))

## Meldung gelesen: Zug zu Ende, oder nach dem Stand der Hummel weiter auf dem Weg
func _after_event() -> void:
	var ph: Dictionary = s.phase
	if ph.k == "event" and ph.has("then"):
		_advance_to(ph.pid, ph.then.to, ph.then.left)
	else:
		_end_turn()

func _end_turn() -> void:
	s.turnIdx += 1
	if s.turnIdx < s.order.size():
		_start_turn()
	else:
		_start_mg_intro()

# ---------- Minispiele ----------

func _team(t: int, ids: Array = s.order) -> Array:
	return ids.filter(func(i: String) -> bool: return s.players[i].team == t)

## Nur Minispiele: passende Aufstellung zum Spiel (nach seinen Kategorien)
func _teams_for(def: Dictionary) -> Array:
	var sh := rng.shuffle(s.order.duplicate())
	var n := sh.size()
	if n <= 2:
		return sh.map(func(i: String) -> Array: return [i])
	if _teams_mode() and ("2v2" in def.slots or "1v3" in def.slots):
		return [_team(0, sh), _team(1, sh)]
	if "ffa" in def.slots:
		return sh.map(func(i: String) -> Array: return [i])
	if "2v2" in def.slots and n == 4:
		return [sh.slice(0, 2), sh.slice(2)]
	if "1v3" in def.slots:
		return [[sh[0]], sh.slice(1)]
	# Nur-Duell-Spiele (z. B. Schnick-Schnack): zwei spielen, die anderen schauen zu
	if "duel" in def.slots:
		return [[sh[0]], [sh[1]]]
	return [sh.slice(0, ceili(n / 2.0)), sh.slice(ceili(n / 2.0))]

## Aufstellung für eine fest gewählte Kategorie, leer bei zu wenigen Spielern
func _teams_for_slot(slot: String) -> Array:
	var sh := rng.shuffle(s.order.duplicate())
	var n := sh.size()
	if slot == "ffa":
		return sh.map(func(i: String) -> Array: return [i])
	if n < Spiele.NEED[slot]:
		return []
	if slot == "duel":
		return [[sh[0]], [sh[1]]]
	if slot == "2v2":
		return [_team(0), _team(1)] if _teams_mode() else [sh.slice(0, 2), sh.slice(2, 4)]
	return [[sh[0]], sh.slice(1)]

func _start_mg_intro() -> void:
	var n: int = s.order.size()
	var teams: Array
	var def: Dictionary
	var pool: Array
	var modes: Array
	var mode: String
	if s.settings.mgOnly:
		# Gewähltes Spiel oder alle (der gewählten Kategorie) der Reihe nach
		var cat: String = s.settings.mgCat
		pool = Spiele.all().filter(func(m: Dictionary) -> bool: return (not m.get("needsTwoTeams", false) or n >= 2) and Spiele.fits(m, n))
		var fit := pool.filter(func(m: Dictionary) -> bool: return cat in m.slots)
		if fit.size():
			pool = fit
		def = Spiele.by_id(s.settings.mgPick) if s.settings.mgPick != "" else pool[(s.round - 1) % pool.size()]
		if s.settings.mgPick != "":
			pool = [def]
		teams = _teams_for_slot(cat) if cat != "" else []
		if teams.size():
			mode = Spiele.SLOT_LABEL[cat]
		else:
			teams = _teams_for(def)
			var c := Spiele.count(teams)
			mode = mode_label(Spiele.cat_of(teams, c), c, _teams_mode() and teams.size() == 2 and n > 2)
		modes = [mode]
	elif _teams_mode():
		# Immer Team gegen Team
		teams = [_team(0), _team(1)]
		pool = Spiele.pool(teams)
		def = Spiele.choose(pool, s.lastGames, rng)
		mode = "Team gegen Team"
		modes = [mode]
	else:
		# Erstes Slot-Rad: der Modus. Je fünf Minispiele bilden einen Block, in dem jedes Feld des Rads genau einmal
		# drankommt, die Reihenfolge ist Zufall: 60 % „Jeder gegen jeden“, und Teamspiele häufen sich nicht
		var cats := ["ffa"]
		if n >= 4:
			cats = ["ffa", "ffa", "ffa", "2v2", "1v3"]
		elif n == 3:
			cats = ["ffa", "ffa", "ffa", "1v3", "1v3"]
		# Was im Block noch fehlt. Partien von vor Version 24 haben das noch nicht gespeichert
		var left: Array = s.get("modesLeft", [])
		if left.is_empty():
			left = cats.duplicate()
		var cat: String = rng.pick(left)
		left.erase(cat)
		s.modesLeft = left
		teams = _split_teams(cat)
		pool = Spiele.pool(teams)
		def = Spiele.choose(pool, s.lastGames, rng)
		modes = cats.map(func(c: String) -> String: return mode_label(c, n, false))
		mode = mode_label(cat, n, false)
	_played(def.id)
	_set_phase({k = "mgIntro", game = def.id, teams = teams, ready = _bots_of(teams), pool = _wheel_pool(pool, def), modes = modes, mode = mode})

## Teams zum gezogenen Modus. Die Feldfarben (blau, rot) entscheiden mit, wenn sie passen:
## Bei 1 gegen 3 spielt bevorzugt allein, wer als Einziger auf seiner Farbe steht
func _split_teams(cat: String) -> Array:
	var ids: Array = s.order.duplicate()
	if cat == "ffa":
		return ids.map(func(i: String) -> Array: return [i])
	var blue := ids.filter(func(i: String) -> bool: return s.players[i].color == "blue")
	var red := ids.filter(func(i: String) -> bool: return s.players[i].color == "red")
	var colored := blue.size() + red.size() == ids.size()
	if cat == "2v2":
		if colored and blue.size() == 2:
			return [blue, red]
		var sh := rng.shuffle(ids)
		return [sh.slice(0, 2), sh.slice(2)]
	if colored and blue.size() == 1:
		return [blue, red]
	if colored and red.size() == 1:
		return [red, blue]
	var solo: String = rng.pick(ids)
	return [[solo], ids.filter(func(i: String) -> bool: return i != solo)]

func _start_duel(pid: String, opp: String) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "duel" or ph.pid != pid or not s.players.has(opp):
		return
	var teams := [[pid], [opp]]
	var pool := Spiele.pool(teams)
	var def := Spiele.choose(pool, s.lastGames, rng)
	_played(def.id)
	_set_phase(_with({k = "mgIntro", game = def.id, teams = teams, ready = _bots_of(teams), pool = _wheel_pool(pool, def), modes = ["Duell"], mode = "Duell", duel = ph.stake}, {trophy = ph.get("trophy")}))

## Merkt sich, was schon dran war, auch Duelle und über die Partie hinaus. Jedes Spiel steht nur einmal da
func _played(id: String) -> void:
	s.lastGames = [id] + s.lastGames.filter(func(i: String) -> bool: return i != id)

## Spiele fürs Glücksrad: das gewählte und bis zu fünf weitere, gemischt
func _wheel_pool(pool: Array, def: Dictionary) -> Array:
	var others := rng.shuffle(pool.filter(func(m: Dictionary) -> bool: return m.id != def.id)).slice(0, 5)
	return rng.shuffle([def] + others).map(func(m: Dictionary) -> String: return m.id)

static func mode_label(cat: String, players: int, teams: bool) -> String:
	if teams:
		return "Team gegen Team"
	if cat == "ffa":
		return "1 gegen 1" if players == 2 else "Jeder gegen jeden"
	if cat == "2v2":
		return "2 gegen 2"
	return "1 gegen 2" if players == 3 else "1 gegen 3"

func _all_ready(ph: Dictionary) -> bool:
	return Spiele.flat(ph.teams).all(func(i: String) -> bool: return i in ph.ready or (bot_like(i) and not _just_left.has(i)))

func _check_ready() -> void:
	var ph: Dictionary = s.phase
	if ph.k != "mgIntro" or not _wheel_done or not _all_ready(ph):
		return
	# Kurz warten: Wer in der Zwischenzeit doch noch üben will, hält den Start an
	_after(600, func() -> void:
		if is_same(s.phase, ph) and _all_ready(ph):
			_start_mg())

## Wer gerade erst weg ist, bekommt etwas Zeit zum Zurückkommen, dann springt der Bot ein
func _wait_away(pid: String) -> void:
	_after(T.mg_away, func() -> void:
		if _just_left.erase(pid):
			_check_ready())

## Bots sind immer bereit. Wer nur weg ist, tippt nach dem Zurückkommen selbst auf „Bereit“
func _bots_of(teams: Array) -> Array:
	return Spiele.flat(teams).filter(func(i: String) -> bool: return s.players.has(i) and s.players[i].bot)

func _start_mg() -> void:
	var ph: Dictionary = s.phase
	if ph.k == "mgIntro":
		_set_phase(_with({k = "mgPlay", game = ph.game, teams = ph.teams, seed = rng.whole(1, 1 << 31), scores = {}, live = {}}, {duel = ph.get("duel"), trophy = ph.get("trophy")}))

func _prepare_mg() -> void:
	var ph: Dictionary = s.phase
	var def := Spiele.by_id(ph.game)
	var ids := Spiele.flat(ph.teams)
	_bot_runs = {}
	_score_at = {}
	_live = 0.0
	_mg_start = now
	_rt = null
	# Hier rechnet das Spiel selbst auf dem Gerät des Gastgebers und meldet sich mit rt_done()
	if def.rt:
		return
	if not def.get("live", false):
		for id: String in ids:
			if bot_like(id):
				_bot_runs[id] = _bot_run(def, id)
	ph.bots = {}
	for id: String in _bot_runs:
		ph.bots[id] = _bot_runs[id].score
	_emit()
	var total: float = Spiele.COUNTDOWN + def.duration
	if def.get("live", false):
		_after(T.live_tick, _live_tick.bind(def, ph, total))
	_after(total if ids.all(bot_like) else total + T.mg_grace, _finish_mg)

func _live_tick(def: Dictionary, ph: Dictionary, total: float) -> void:
	_live += T.live_tick
	if _live > Spiele.COUNTDOWN:
		for id: String in Spiele.flat(ph.teams):
			if bot_like(id):
				ph.live[id] = ph.live.get(id, 0.0) + _bot_tick(def, id, T.live_tick)
	_emit()
	if _live < total:
		_after(T.live_tick, _live_tick.bind(def, ph, total))

func _bot_tick(def: Dictionary, id: String, dt: float) -> float:
	return Spiele.parts[def.id].bot_tick(Bots.diff_of(s, id), rng, dt)

## Ergebnis und Verlauf eines Bots (gleicher Startwert wie alle)
func _bot_run(def: Dictionary, id: String) -> Dictionary:
	return Spiele.parts[def.id].bot_run(Bots.diff_of(s, id), s.phase.seed, id, s.phase.teams, s.players)

## Ein Spiel, das der Gastgeber rechnet, ist zu Ende
func rt_done(scores: Dictionary) -> void:
	if s.phase.k == "mgPlay" and _rt == null:
		_rt = scores
		_after(T.rt_hold, _finish_mg)

func _check_mg_done() -> void:
	var ph: Dictionary = s.phase
	if ph.k != "mgPlay":
		return
	var def := Spiele.by_id(ph.game)
	var ids := Spiele.flat(ph.teams)
	if def.rt or not ids.all(func(i: String) -> bool: return bot_like(i) or ph.scores.has(i)):
		return
	# Kurz durchatmen, und Bots, die laut Anzeige noch spielen, erst fertig werden lassen
	var wait: float = T.mg_done_hold
	if not def.get("live", false):
		var el := now - _mg_start - Spiele.COUNTDOWN
		for id: String in ids:
			if ph.bots.has(id) and bot_like(id) and _bot_runs[id].has("fin"):
				wait = maxf(wait, _bot_fin(def, id) - el + 900.0)
		# Wettlauf: Nach der Frist ist für alle Schluss
		var cut := _race_cut(ph, def)
		if is_finite(cut):
			wait = minf(wait, maxf(T.mg_done_hold, cut - el + 900.0))
	_after(minf(wait, def.duration), _finish_mg)

## Wann (ms Spielzeit) ein Bot laut seinem Verlauf fertig ist
func _bot_fin(def: Dictionary, id: String) -> float:
	return minf(def.duration, _bot_runs[id].get("fin", INF))

## Wettlauf: Ende der Frist (ms Spielzeit) = erster Fertiger + race, sonst INF
func _race_cut(ph: Dictionary, def: Dictionary) -> float:
	if not def.has("race"):
		return INF
	var first := INF
	for id: String in Spiele.flat(ph.teams):
		if _score_at.has(id):
			first = minf(first, _score_at[id])
		elif bot_like(id) and ph.bots.has(id):
			var f := _bot_fin(def, id)
			if f < def.duration:
				first = minf(first, f)
	return first + def.race

func _finish_mg() -> void:
	var ph: Dictionary = s.phase
	if ph.k != "mgPlay":
		return
	var def := Spiele.by_id(ph.game)
	var live: bool = def.get("live", false)
	var scores: Dictionary = ph.scores.duplicate()
	if def.rt:
		scores = _rt if _rt != null else {}
		_rt = null
	for id: String in Spiele.flat(ph.teams):
		if scores.has(id):
			continue
		if not bot_like(id):
			# War zwischendurch weg und kam zurück: Der Ersatz-Bot hat schon gespielt, sein Wert zählt. Sonst fehlt der Wert
			if not live and _bot_runs.has(id):
				scores[id] = _bot_runs[id].score
			continue
		if live:
			var v: float = ph.live.get(id, 0.0)
			var rest := maxf(0.0, Spiele.COUNTDOWN + def.duration - maxf(Spiele.COUNTDOWN, _live))
			if rest > 0.0:
				v += _bot_tick(def, id, rest)
			scores[id] = floorf(v + 0.5)
		elif _bot_runs.has(id):
			scores[id] = _bot_runs[id].score
			# Wettlauf: Wer bis zum Ende der Frist nicht fertig war, bekommt seinen Zwischenstand
			var cut := _race_cut(ph, def)
			if is_finite(cut) and _bot_fin(def, id) > cut:
				scores[id] = Spiele.trace_at(_bot_runs[id], cut)
		else:
			scores[id] = def.worst
	var part: Variant = Spiele.parts.get(def.id)
	if part != null and part.has_method("settle"):
		scores = part.settle(scores, ph.teams, bot_like)
	var out := Spiele.evaluate(def, ph.teams, scores)
	var rewards: Dictionary = out.rewards
	var move: Variant = null
	if ph.has("duel"):
		# Duell: Der Sieger nimmt dem Verlierer den Einsatz ab (Pokal, sonst Konfetti)
		rewards = {}
		if out.winners.size() == 1:
			var w: Dictionary = s.players[out.winners[0]]
			var l: Dictionary = s.players[Spiele.flat(ph.teams).filter(func(i: String) -> bool: return i != w.id)[0]]
			if ph.has("trophy") and l.trophies > 0:
				l.trophies -= 1
				w.trophies += 1
				move = {from = l.id, to = w.id}
				_fx("trophy", w.id, 1, "+1 Pokal")
			else:
				var n := -_gain(l, -ph.duel)
				_gain(w, n, "duel")
				rewards[w.id] = n
				rewards[l.id] = -n
	else:
		for pid: String in rewards:
			_gain(s.players[pid], rewards[pid], "mg")
	var no: String = "%d|%s" % [s.get("tale", {}).size(), ph.game]
	for pid: String in Spiele.flat(ph.teams):
		_note("mgWins", no, pid, 1 if pid in out.winners else 0)
		if ph.has("duel"):
			_note("duels", no, pid, 1 if pid in out.winners else 0)
	for pid: String in out.winners:
		s.players[pid].stats.mgWins += 1
		if ph.has("duel"):
			s.players[pid].stats.duelWins += 1
	_set_phase(_with({k = "mgResult", game = ph.game, seed = ph.seed, teams = ph.teams, scores = scores, winners = out.winners, rewards = rewards},
		{duel = ph.get("duel"), trophy = ph.get("trophy"), trophyMove = move}))

## Darf from die Textbox von pid wegtippen? Der Spieler selbst; bei Bots jeder Mensch; der Fernseher immer
func _may_ok(pid: String, from: String, host: bool) -> bool:
	if from == "":
		return host
	return from == pid or (bot_like(pid) and from in _humans_on())

func _ok(from: String, host: bool) -> void:
	var ph: Dictionary = s.phase
	match ph.k:
		"event":
			if ph.get("stage", "") != "announce" and _may_ok(ph.pid, from, host):
				_after_event()
		"trophy":
			if not ph.canBuy and _may_ok(ph.pid, from, host):
				_resolve_trophy(false)
		"show", "mgResult", "final":
			if from == "":
				# Der Fernseher führt die Eröffnung vor und meldet, wenn sie zu Ende ist
				if host and ph.k == "show":
					_set_phase({k = "roundIntro"})
				elif host and ph.k == "final":
					_finish_game()
				elif host:
					_mg_next()
				return
			if not ph.has("ok"):
				ph.ok = []
			if from not in _humans_on() or from in ph.ok:
				return
			ph.ok.append(from)
			_emit()
			if ph.k == "show":
				_show_check_ok()
			elif ph.k == "final":
				_final_check_ok()
			else:
				_mg_check_ok()

func _all_ok() -> bool:
	return _humans_on().all(func(h: String) -> bool: return h in s.phase.get("ok", []))

## Eröffnung: weiter, sobald alle Menschen fertig geschaut (oder übersprungen) haben
func _show_check_ok() -> void:
	if s.phase.k == "show" and _all_ok():
		_set_phase({k = "roundIntro"})

func _final_check_ok() -> void:
	if s.phase.k == "final" and _all_ok():
		_finish_game()

func _mg_check_ok() -> void:
	if s.phase.k == "mgResult" and _all_ok():
		_mg_next()

## Ergebnis, dann Zwischenstand, dann weiter
func _mg_next() -> void:
	var ph: Dictionary = s.phase
	if ph.k != "mgResult":
		return
	if ph.get("step", "") == "stand":
		_after_mg()
		return
	ph.step = "stand"
	ph.ok = []
	_emit()
	_mg_fallback()

func _mg_fallback() -> void:
	_step_id += 1
	var id := _step_id
	_after(T.afk_read, func() -> void:
		if id == _step_id:
			_mg_next())

func _after_mg() -> void:
	if s.phase.has("duel"):
		_end_turn()
	else:
		_next_round()

func _next_round() -> void:
	s.round += 1
	if s.has("trophyBack") and s.round >= s.trophyBack:
		s.erase("trophyBack")
		_fx("info", null, 0, "Ein neuer Pokal steht auf der Torte!")
	if s.round > s.settings.rounds:
		_start_final()
	elif s.settings.mgOnly:
		_start_mg_intro()
	else:
		_set_phase({k = "roundIntro"})

# ---------- Finale ----------

func _start_final() -> void:
	var id: String = s.get("bonus", "mgWins")
	var w := Bonus.winner(s, id)
	if w.pid != "":
		s.players[w.pid].trophies += 1
		_fx("trophy", w.pid, 1, "Bonus-Pokal!")
	# text zeigen nur Apps bis Version 13, neuere führen die Auflösung vor (seiten/finale.gd)
	var text := "Für %s." % Bonus.ALL[id].text
	if w.tie:
		text += " Gleichstand: Der Pokal geht an die Figur, die weiter hinten liegt."
	_set_phase({k = "final", awards = [{title = Bonus.ALL[id].title, text = text, pids = [w.pid] if w.pid != "" else []}]})

func _finish_game() -> void:
	_set_phase({k = "over", ranking = ranking(s)})

static func ranking(st: Dictionary) -> Array:
	var key := func(p: Dictionary) -> int: return p.trophies * 10000 + p.confetti
	var team := [0, 0]
	for p: Dictionary in st.players.values():
		team[p.team] += key.call(p)
	var by_team: bool = st.settings.mode == "teams"
	return Bots.sorted(st.players.values(), func(a: Dictionary, b: Dictionary) -> int:
		if by_team and team[a.team] != team[b.team]:
			return team[b.team] - team[a.team]
		return key.call(b) - key.call(a)).map(func(p: Dictionary) -> String: return p.id)

## Der Spielstand, wie ihn ein bestimmter Spieler sehen darf ("" = Fernseher oder Gast): Fallen sieht nur, wer sie gelegt
## hat, fremde Souvenirs sind verpackt. Gilt für alles, was der Gastgeber verschickt, und für die eigene Anzeige
static func visible_to(st: Dictionary, me: String) -> Dictionary:
	var out := st.duplicate()
	if st.has("traps"):
		out.traps = {}
		for at: int in st.traps:
			if st.traps[at].by == me:
				out.traps[at] = st.traps[at]
	out.players = {}
	for id: String in st.players:
		var p: Dictionary = st.players[id]
		if id != me and p.items.any(func(i: String) -> bool: return i in SECRET):
			p = p.duplicate()
			p.items = p.items.map(func(i: String) -> String: return "gift" if i in SECRET else i)
		out.players[id] = p
	return out
