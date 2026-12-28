extends Node
## Führt die Partie auf jedem Gerät. Der Gastgeber hält die Regeln (regeln/partie.gd) und schickt jedem genau den Spielstand,
## den er sehen darf. Alle anderen zeigen ihn an und schicken zurück, was sie tun möchten.
## Rollen: solo (allein gegen Bots), host (eröffnet die Partie, auch der Fernseher), client (macht mit).

## Neuer Spielstand in s
signal changed
## Die Partie ist zu Ende oder weg. why ist leer, wenn man selbst gegangen ist
signal closed(why: String)
## Verbindung verloren oder wieder da (lost)
signal link

## Nur Geräte mit derselben Zahl verstehen sich
const V := 16
## Gespeicherte Partien ab dieser Zahl lassen sich noch öffnen
const V_SAVE := 15
const SAVE := "partie.dat"
const TRIES := 25

var role := ""
## Gastgeber ohne eigenen Platz: zeigt nur das Brett
var tv := false
## Eigener Platz am Tisch. Leer beim Fernseher
var me := ""
var my_id := ""
var my_name := ""
var my_char := "fox"
## Spielstand, wie ich ihn sehen darf. Leer: noch keiner da
var s := {}
## Das anstehende Minispiel: key, game, ids (Spieler -> Nummer im Netz), seed, at (gemeinsame Zeit, 0 = noch nicht)
var mg := {}
var lost := false
## Nur beim Gastgeber
var p: Partie
## Zum Prüfen: Uhr schneller laufen lassen
var speed := 1.0

var _dirty := false
## Gerät -> Platz ("" = schaut nur zu)
var _peers := {}
var _old := {}
var _saved := 0.0
var _save_soon := false
var _way := ""
var _by_code := true
var _tries := 0
var _again := 0.0

func _ready() -> void:
	var f := FileAccess.get_file_as_string(Buch.dir + "ich.json") if FileAccess.file_exists(Buch.dir + "ich.json") else ""
	var d: Variant = JSON.parse_string(f) if f != "" else null
	if d is Dictionary:
		my_id = str(d.get("id", ""))
		my_name = Partie.clean_name(str(d.get("name", ""))) if str(d.get("name", "")) != "" else ""
		my_char = str(d.get("char", "fox"))
	if my_id.length() != 16:
		my_id = Crypto.new().generate_random_bytes(8).hex_encode()
		keep_me()
	Net.opened.connect(_opened)
	Net.closed.connect(_closed)
	Net.joined.connect(func(id: int) -> void:
		if role == "client" and id == 1:
			_hello.rpc_id(1, V, me, called(), my_char))
	Net.left.connect(_left)
	Net.done.connect(func(sc: Dictionary) -> void:
		if p and not Net.alone:
			var out := {}
			for pid: String in mg.ids:
				if sc.has(mg.ids[pid]):
					out[pid] = float(sc[mg.ids[pid]])
			p.rt_done(out))

func keep_me() -> void:
	var f := FileAccess.open(Buch.dir + "ich.json", FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify({id = my_id, name = my_name, char = my_char}))

func set_me(name_: String, ch: String) -> void:
	my_name = Partie.clean_name(name_) if name_.strip_edges() != "" else ""
	my_char = ch
	keep_me()

func called() -> String:
	if my_name != "":
		return my_name
	for c: Dictionary in Partie.CHARS:
		if c.id == my_char:
			return c.name
	return "Gast"

func is_host() -> bool:
	return role == "host" or role == "solo"

## Verbunden, aber ohne eigenen Platz
func guest() -> bool:
	return role == "client" and s.size() > 0 and not s.players.has(me)

# ---------- Anfangen und aufhören ----------

func open(as_tv := false, old := {}) -> void:
	_reset()
	role = "host"
	tv = as_tv
	me = "" if tv else my_id
	_old = old
	Net.host_room(str(old.get("code", "")))

func solo(old := {}) -> void:
	_reset()
	role = "solo"
	me = my_id
	_old = old
	Net.solo()
	_start()

## Per Code oder an eine Adresse im Funknetz
func join(way: String, by_code := true) -> void:
	_reset()
	role = "client"
	me = my_id
	_way = way
	_by_code = by_code
	_call()

func _call() -> void:
	if _by_code:
		Net.join_room(_way)
	else:
		var bad := Net.join(_way)
		if bad != "":
			_closed(bad)

## Selbst gehen
func quit() -> void:
	if role == "client" and Net.online and not lost:
		act({t = "leave"})
	_reset()
	Net.leave()
	closed.emit("")

func _reset() -> void:
	role = ""
	if p:
		p.close()
		p = null
	s = {}
	mg = {}
	_peers = {}
	_old = {}
	lost = false
	tv = false
	me = ""
	_tries = 0
	_again = 0

func _opened() -> void:
	if role == "host":
		_start()

func _start() -> void:
	# In Godot rechnet der Gastgeber jedes Spiel zu Ende, auch die Bots
	for m: Dictionary in Spiele.all():
		m.rt = true
	p = Partie.new(Net.code if role == "host" else "", "tv" if tv else "player", -1, _old)
	p.s.code = Net.code
	p.changed.connect(func() -> void: _dirty = true)
	if me != "":
		p.add_local(me, called(), my_char)
	if _old.is_empty():
		_last_rules()
	_old = {}
	_dirty = true

func _closed(why: String) -> void:
	if role == "client" and s.size() and s.phase.k != "over" and _tries < TRIES:
		_tries += 1
		_again = 2.0
		if not lost:
			lost = true
			Net.alone = false
			link.emit()
		return
	if role == "":
		return
	_reset()
	closed.emit(why)

func _process(dt: float) -> void:
	if _again > 0:
		_again -= dt
		if _again <= 0:
			_call()
	if p:
		p.advance(minf(dt, 0.5) * 1000 * speed)
	if _dirty and p:
		_spread()
	if _save_soon and p and Time.get_ticks_msec() - _saved > 1500:
		_save_soon = false
		_saved = Time.get_ticks_msec()
		_save()

# ---------- Gastgeber: Stand verteilen ----------

func _spread() -> void:
	_dirty = false
	var ph: Dictionary = p.s.phase
	if ph.k == "lobby":
		# Wer nur zuschaut, rückt nach, sobald etwas frei ist
		for id: int in _peers:
			if _peers[id].pid == "" and p.humans().size() < 4 and not p.s.players.has(_peers[id].want):
				_seat(id)
	_plan_mg(ph)
	Net.seats = p.humans().size()
	Net.open = ph.k == "lobby" and Net.seats < 4
	for id: int in _peers:
		var raw := var_to_bytes([Partie.visible_to(p.s, _peers[id].pid), mg])
		_state.rpc_id(id, raw.size(), raw.compress(FileAccess.COMPRESSION_DEFLATE))
	# Auch die eigene Anzeige bekommt nur eine Kopie, die sich nicht mehr verändert
	_take(var_to_bytes([Partie.visible_to(p.s, me), mg]))
	_save_soon = ph.k != "lobby"

func _plan_mg(ph: Dictionary) -> void:
	if ph.k not in ["mgIntro", "mgPlay"]:
		return
	var key := "%d|%d|%s" % [p.s.round, p.s.turnIdx, ph.game]
	if ph.k == "mgIntro" or mg.get("key", "") != key:
		var order: Array = Spiele.flat(ph.teams)
		# 2 gegen 2: abwechselnd, so verteilen auch die Spiele ihre Seiten
		if ph.teams.size() == 2 and order.size() == 4 and ph.teams[0].size() == 2:
			order = [ph.teams[0][0], ph.teams[1][0], ph.teams[0][1], ph.teams[1][1]]
		var ids := {}
		for i in order.size():
			ids[order[i]] = _number(order[i], i)
		if mg.get("key", "") != key or mg.ids != ids:
			mg = {key = key, game = ph.game, ids = ids, seed = mg.seed if mg.get("key", "") == key else randi() & 0x3fffffff, at = 0.0}
	if ph.k == "mgPlay" and mg.at == 0.0:
		mg.at = Net.now() + Spiele.COUNTDOWN / 1000 + 0.3

func _number(pid: String, i: int) -> int:
	if pid == me:
		return 1
	for id: int in _peers:
		if _peers[id].pid == pid:
			return id
	return -1 - i

func _seat(id: int) -> void:
	var q: Dictionary = _peers[id]
	if p.s.players.has(q.want) or (p.s.phase.k == "lobby" and p.humans().size() < 4):
		q.pid = q.want
		p.dispatch(q.want, {t = "join", name = q.name, char = q.char})
		p.set_connected(q.want, true)

func _left(id: int) -> void:
	if not p or not _peers.has(id):
		return
	var pid: String = _peers[id].pid
	_peers.erase(id)
	if pid != "":
		p.dispatch(pid, {t = "leave"})

@rpc("any_peer", "reliable")
func _hello(v: int, pid: String, name_: String, ch: String) -> void:
	var id := multiplayer.get_remote_sender_id()
	if not p:
		return
	if v != V:
		_no.rpc_id(id, "Eure Apps sind verschieden alt. Bitte überall die neueste laden.")
		return
	if pid.length() != 16 or not pid.is_valid_hex_number() or pid == me:
		_no.rpc_id(id, "Das hat nicht geklappt. Bitte noch einmal.")
		return
	# Dasselbe Handy kommt nach einem Funkloch neu herein: Die alte Verbindung zählt nicht mehr
	for old: int in _peers.keys():
		if _peers[old].want == pid and old != id:
			_peers.erase(old)
			multiplayer.multiplayer_peer.disconnect_peer(old)
	_peers[id] = {pid = "", want = pid, name = name_.left(40), char = ch}
	_seat(id)
	_dirty = true

@rpc("any_peer", "reliable")
func _act(a: Dictionary) -> void:
	var from: Dictionary = _peers.get(multiplayer.get_remote_sender_id(), {})
	if p and from.size() and from.pid != "" and str(a.get("t", "")) != "join":
		p.dispatch(from.pid, a, false)

@rpc("authority", "reliable")
func _no(why: String) -> void:
	s = {}
	Net.leave(why)

@rpc("authority", "reliable")
func _state(size: int, data: PackedByteArray) -> void:
	if role != "client" or size <= 0 or size > 400000:
		return
	if lost or _tries:
		lost = false
		_tries = 0
		link.emit()
	_take(data.decompress(size, FileAccess.COMPRESSION_DEFLATE))

func _take(raw: PackedByteArray) -> void:
	var d: Variant = bytes_to_var(raw)
	if d is Array and d.size() == 2:
		s = d[0]
		mg = d[1] if not p else mg
		changed.emit()

# ---------- Mitmachen ----------

func act(a: Dictionary) -> void:
	if p:
		p.dispatch(me, a, true)
	elif role == "client" and Net.online and not lost and multiplayer.multiplayer_peer.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED:
		_act.rpc_id(1, a)

## Wer im anstehenden Minispiel mitmacht, so wie es die Spiele brauchen
func cast() -> Dictionary:
	var out := {}
	for pid: String in mg.get("ids", {}):
		var q: Dictionary = s.players[pid]
		out[mg.ids[pid]] = {char = Net.char_index(q.char), slot = out.size(), name = q.name, bot = q.bot, diff = Bots.diff_of(s, pid)}
	return out

## Die Seiten des anstehenden Minispiels als Nummern
func sides() -> Array:
	return s.phase.get("teams", []).map(func(t: Array) -> Array: return t.map(func(pid: String) -> int: return mg.ids[pid]))

# ---------- Regeln vom letzten Mal ----------

const RULES := ["board", "mode", "total", "botDiff", "mgOnly", "rounds", "mgCat", "mgPick"]
func _rules_file() -> String:
	return Buch.dir + ("regeln-allein.dat" if role == "solo" else "regeln-party.dat")

func keep_rules() -> void:
	var f := FileAccess.open(_rules_file(), FileAccess.WRITE)
	if f and p:
		var out := {}
		for k: String in RULES:
			out[k] = p.s.settings[k]
		f.store_var(out)

func _last_rules() -> void:
	var f := FileAccess.open(_rules_file(), FileAccess.READ) if FileAccess.file_exists(_rules_file()) else null
	var d: Variant = f.get_var() if f else null
	if d is Dictionary:
		p.dispatch(me, {t = "settings", patch = d}, true)

# ---------- Letzte Partie fortsetzen ----------

func _save() -> void:
	if p.s.phase.k in ["lobby", "over"]:
		forget()
		return
	var f := FileAccess.open(Buch.dir + SAVE, FileAccess.WRITE)
	if f:
		f.store_var({v = V, tv = tv, solo = role == "solo", at = Time.get_unix_time_from_system(), s = p.s})

func forget() -> void:
	if FileAccess.file_exists(Buch.dir + SAVE):
		DirAccess.remove_absolute(Buch.dir + SAVE)

## Die letzte eigene Partie, wenn sie nicht zu Ende und höchstens einen Tag alt ist
func last() -> Dictionary:
	if not FileAccess.file_exists(Buch.dir + SAVE):
		return {}
	var f := FileAccess.open(Buch.dir + SAVE, FileAccess.READ)
	var d: Variant = f.get_var() if f else null
	if d is Dictionary and d.get("v", 0) >= V_SAVE and d.v <= V and d.get("s") is Dictionary and Time.get_unix_time_from_system() - d.at < 86400:
		return d
	return {}

func resume() -> void:
	var d := last()
	if d.size():
		if d.solo:
			solo(d.s)
		else:
			open(d.tv, d.s)
