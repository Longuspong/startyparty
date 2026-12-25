extends Node
## Partie im WLAN oder Hotspot, ganz ohne Internet.
## Der Gastgeber öffnet ENet, antwortet auf Suchrufe und führt durch die Partie. Die Spiele selbst laufen auf allen Handys
## gleichzeitig: Jeder rechnet, was er steuert, sofort selbst. Dafür haben alle dieselbe Uhr (now).

signal roster_changed
signal found_changed
signal phase_changed
signal closed(why: String)
## Laufender Stand eines Mitspielers: gemeinsame Zeit und beliebige Werte
signal state(id: int, t: float, data: Array)
## Etwas Wichtiges, das sicher ankommt
signal event(id: int, what: String, data: Array)

const PORT := 47710
const FIND := 47711
const MOST := 4
const ANIMALS := [["fox", "Fuchs"], ["frog", "Frosch"], ["penguin", "Pinguin"], ["bunny", "Hase"], ["bear", "Bär"], ["chick", "Küken"]]
const GAMES := ["hockey", "ice", "disc"]
## Künstlich schlechtes Netz: [Name, Verzögerung je Richtung (s), Schwankung (s), Verlust]
const BAD := [["normal", 0.0, 0.0, 0.0], ["mäßig", 0.03, 0.015, 0.01], ["schlecht", 0.08, 0.04, 0.05]]

## id -> { char, ready, wins }. Mitspieler unter 0 sind Bots
var players := {}
var hosting := false
var online := false
## lobby, intro, play, result
var phase := "none"
var game := ""
var game_seed := 1
## Gemeinsame Zeit, zu der das Spiel losgeht
var start_at := 0.0
var scores := {}
## Reihenfolge der Spiele, und welches dran ist
var list: Array = []
var turn := 0
var bad := 0
var found := {}
## Partie per Code, auch mit Browsern (raum.gd). Leer: nur im WLAN
var code := ""
var room: Raum
## Anderer Vermittler zum Prüfen
var _broker := ""
var _udp: PacketPeerUDP
## Zum Prüfen lassen sich mehrere Partien auf einem Rechner trennen
var _shift := 0
var _ask := 0.0
## Adressen, die reihum einzeln gerufen werden, und die Zeit bis zur nächsten
var _round: Array[String] = []
var _next := 0.0

# Uhr und Verbindung
var _offset := 0.0
var _ping := 0.0
var rtt := 0.0
var _rtts: Array = []
## Künstlich verzögerte Nachrichten: [wann, was]
var _late: Array = []

func me() -> int:
	return multiplayer.get_unique_id() if online else 1

func clock() -> float:
	return Time.get_ticks_usec() / 1000000.0

## Auf allen Handys (fast) dieselbe Zeit
func now() -> float:
	return clock() + _offset

func ids() -> Array:
	var k := players.keys()
	k.sort_custom(func(a: int, b: int) -> bool: return players[a].slot < players[b].slot)
	return k

func animal(id: int) -> Array:
	return ANIMALS[players[id].char] if players.has(id) else ANIMALS[0]

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("port="):
			_shift = a.substr(5).to_int()
		elif a.begins_with("peer="):
			_broker = "ws://%s/peerjs" % a.substr(5)
	multiplayer.peer_connected.connect(_joined)
	multiplayer.peer_disconnected.connect(_left)
	multiplayer.connected_to_server.connect(func() -> void: roster_changed.emit())
	multiplayer.connection_failed.connect(func() -> void: leave("Verbinden hat nicht geklappt."))
	multiplayer.server_disconnected.connect(func() -> void: leave("Der Gastgeber ist weg."))

func _new(c: int) -> Dictionary:
	return { char = c, slot = c, ready = false, wins = 0 }

func solo(which: String) -> void:
	leave()
	hosting = true
	players = { 1: _new(0) }
	for k in (3 if which == "ice" else 1):
		players[-1 - k] = _new(k + 1)
	list = [which]
	turn = 0
	_to("intro", which, randi(), 0.0, {}, 0)

func host() -> String:
	leave()
	var p := ENetMultiplayerPeer.new()
	if p.create_server(PORT + _shift, MOST - 1) != OK:
		return "Die Partie lässt sich nicht öffnen."
	multiplayer.multiplayer_peer = p
	hosting = true
	online = true
	players = { 1: _new(0) }
	list = GAMES.duplicate()
	phase = "lobby"
	_udp = PacketPeerUDP.new()
	_udp.bind(FIND + _shift)
	phase_changed.emit()
	return ""

func join(address: String) -> String:
	if found.has(address) and found[address].code != "":
		join_room(found[address].code)
		return ""
	leave()
	var p := ENetMultiplayerPeer.new()
	if p.create_client(address, PORT + _shift) != OK:
		return "Verbinden hat nicht geklappt."
	multiplayer.multiplayer_peer = p
	online = true
	phase = "lobby"
	phase_changed.emit()
	return ""

## Partie mit Code eröffnen: Handys mit App, iPhones und Fernseher im Browser kommen alle darüber herein
func host_room(want := "") -> void:
	leave()
	_room()
	room.failed.connect(func(why: String) -> void:
		leave()
		# Ohne Internet geht es in der App trotzdem, dann nur im selben Funknetz
		var bad_ := why if OS.has_feature("web") else host()
		if bad_ != "":
			closed.emit(bad_))
	room.opened.connect(func(c: String) -> void:
		multiplayer.multiplayer_peer = room.rtc
		code = c
		hosting = true
		online = true
		players = { 1: _new(0) }
		list = GAMES.duplicate()
		phase = "lobby"
		if not OS.has_feature("web"):
			_udp = PacketPeerUDP.new()
			_udp.bind(FIND + _shift)
		phase_changed.emit())
	room.host(want)

func join_room(which: String) -> void:
	leave()
	_room()
	room.failed.connect(func(why: String) -> void: leave(why))
	room.opened.connect(func(c: String) -> void:
		multiplayer.multiplayer_peer = room.rtc
		code = c
		online = true
		phase = "lobby"
		phase_changed.emit())
	room.join(which)

func _room() -> void:
	room = Raum.new()
	if _broker != "":
		room.broker = _broker
	add_child(room)

func search() -> void:
	found = {}
	if OS.has_feature("web"):
		return
	_udp = PacketPeerUDP.new()
	_udp.bind(0)
	_udp.set_broadcast_enabled(true)
	_ask = 0.0
	_round = []
	_next = 0.5

func leave(why := "") -> void:
	if _udp:
		_udp.close()
		_udp = null
	if online:
		multiplayer.multiplayer_peer.close()
		multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	if room:
		room.close()
		room.queue_free()
		room = null
	code = ""
	online = false
	hosting = false
	players = {}
	scores = {}
	phase = "none"
	_offset = 0.0
	rtt = 0.0
	_rtts = []
	_late = []
	bad = 0
	if why != "":
		closed.emit(why)

# ---------- Spiele: laufende Stände und Ereignisse ----------

func send(data: Array) -> void:
	if online and phase == "play":
		_state.rpc(now(), data)

@rpc("any_peer", "unreliable_ordered", "call_remote", 1)
func _state(t: float, data: Array) -> void:
	var id := multiplayer.get_remote_sender_id()
	Meter.packet(id, t, now())
	if bad and randf() < BAD[bad][3]:
		return
	_later(func() -> void: state.emit(id, t, data))

func tell(what: String, data: Array = []) -> void:
	if online:
		_event.rpc(what, data)

@rpc("any_peer", "reliable", "call_remote", 2)
func _event(what: String, data: Array) -> void:
	var id := multiplayer.get_remote_sender_id()
	_later(func() -> void: event.emit(id, what, data))

func _later(f: Callable) -> void:
	if not bad:
		f.call()
		return
	_late.append([clock() + BAD[bad][1] + randf() * BAD[bad][2], f])

# ---------- Uhr ----------

@rpc("any_peer", "unreliable", "call_remote", 3)
func _ask_time(t: float) -> void:
	if hosting:
		_tell_time.rpc_id(multiplayer.get_remote_sender_id(), t, clock())

@rpc("authority", "unreliable", "call_remote", 3)
func _tell_time(sent: float, there: float) -> void:
	var c := clock()
	var r := c - sent
	_rtts.append([r, there + r * 0.5 - c])
	if _rtts.size() > 40:
		_rtts.pop_front()
	# Die schnellste Antwort verrät die Uhr am genauesten
	var best: Array = _rtts[0]
	for q: Array in _rtts:
		if q[0] < best[0]:
			best = q
	# Einmal gestellt, wird sie nur noch sanft nachgezogen
	_offset = best[1] if _rtts.size() < 8 or absf(best[1] - _offset) > 0.05 else lerpf(_offset, best[1], 0.1)
	rtt = r
	Meter.ping(r)

# ---------- Ablauf: Nur der Gastgeber schaltet weiter, und nur, wenn alle „Bereit“ getippt haben ----------

func set_ready(on: bool) -> void:
	if hosting:
		_ready_up(me(), on)
	else:
		_ask_ready.rpc_id(1, on)

@rpc("any_peer", "reliable")
func _ask_ready(on: bool) -> void:
	if hosting:
		_ready_up(multiplayer.get_remote_sender_id(), on)

func _ready_up(id: int, on: bool) -> void:
	if not players.has(id) or phase == "play":
		return
	players[id].ready = on
	_share()
	_check()

func _check() -> void:
	if not hosting or phase == "play" or phase == "none":
		return
	for id: int in players:
		if id > 0 and not players[id].ready:
			return
	match phase:
		"lobby":
			if players.size() > 1:
				turn = 0
				_go("intro", list[0], randi())
		"intro":
			_go("play", game, game_seed, now() + 3.3)
		"result":
			turn += 1
			if turn < list.size():
				_go("intro", list[turn], randi())
			elif online:
				turn = 0
				_go("lobby", "", 1)
			else:
				turn = 0
				_go("intro", list[0], randi())

func _go(p: String, g: String, sd: int, at := 0.0, sc := {}) -> void:
	for id: int in players:
		players[id].ready = false
	if online:
		_share()
		_to.rpc(p, g, sd, at, sc, bad)
	else:
		_to(p, g, sd, at, sc, bad)

@rpc("authority", "reliable", "call_local")
func _to(p: String, g: String, sd: int, at: float, sc: Dictionary, b: int) -> void:
	phase = p
	game = g
	game_seed = sd
	start_at = at
	scores = sc
	bad = b
	phase_changed.emit()

## Vom Spiel des Gastgebers: vorbei, höchster Wert gewinnt
func finish(sc: Dictionary) -> void:
	if not hosting or phase != "play":
		return
	var top: float = sc.values().max()
	for id: int in sc:
		if players.has(id) and is_equal_approx(sc[id], top) and sc.values().count(top) == 1:
			players[id].wins += 1
	_go("result", game, game_seed, 0.0, sc)

func set_bad(k: int) -> void:
	if hosting:
		bad = k
		if online:
			_bad.rpc(k)
		roster_changed.emit()

@rpc("authority", "reliable")
func _bad(k: int) -> void:
	bad = k
	roster_changed.emit()

func set_list(l: Array) -> void:
	list = l
	if online:
		_list.rpc(l)
	roster_changed.emit()

@rpc("authority", "reliable")
func _list(l: Array) -> void:
	list = l
	roster_changed.emit()

func _joined(id: int) -> void:
	if not hosting:
		return
	if phase != "lobby" or players.size() >= MOST:
		multiplayer.multiplayer_peer.disconnect_peer(id)
		return
	var used := players.values().map(func(p: Dictionary) -> int: return p.char)
	for c in ANIMALS.size():
		if not used.has(c):
			players[id] = _new(c)
			break
	_share()
	_list.rpc_id(id, list)
	_bad.rpc_id(id, bad)

func _left(id: int) -> void:
	players.erase(id)
	if hosting:
		_share()
		event.emit(id, "left", [])
		if players.size() < 2 and phase != "lobby":
			_go("lobby", "", 1)
		else:
			_check()

func _share() -> void:
	if online:
		_roster.rpc(players)
	roster_changed.emit()

@rpc("authority", "reliable")
func _roster(p: Dictionary) -> void:
	players = p
	roster_changed.emit()

# ---------- Finden im Funknetz ----------

## Die eigenen Adressen, nur aus echten Funk- und Kabelnetzen, nie aus dem Mobilfunknetz
func own_nets() -> Array[String]:
	var out: Array[String] = []
	# Nur zum Prüfen: zwei Programme auf demselben Rechner
	if OS.get_cmdline_user_args().has("lo"):
		return ["127.0.0.1"]
	for n: Dictionary in IP.get_local_interfaces():
		var name_ := str(n.name).to_lower()
		var fine := false
		for s: String in ["wlan", "swlan", "ap", "softap", "eth", "en", "wl", "p2p"]:
			fine = fine or name_.begins_with(s)
		if not fine:
			continue
		for a: String in n.addresses:
			if a.count(".") == 3 and (a.begins_with("192.168.") or a.begins_with("10.") or a.begins_with("172.")):
				out.append(a)
	return out

func _process(dt: float) -> void:
	if online and not hosting and multiplayer.multiplayer_peer.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED:
		_ping -= dt
		if _ping <= 0:
			_ping = 0.05 if _rtts.size() < 12 else 0.2
			_ask_time.rpc_id(1, clock())
	while _late.size() and _late[0][0] <= clock():
		var q: Array = _late.pop_front()
		(q[1] as Callable).call()
	if _udp and hosting:
		while _udp.get_available_packet_count() > 0:
			var q := _udp.get_packet().get_string_from_utf8()
			var ip := _udp.get_packet_ip()
			var port := _udp.get_packet_port()
			if q == "PARTY?":
				_udp.set_dest_address(ip, port)
				_udp.put_packet(("PARTY!%d|%d|%s" % [players.size(), 1 if phase == "lobby" and players.size() < MOST else 0, code]).to_utf8_buffer())
	elif _udp:
		while _udp.get_available_packet_count() > 0:
			var q := _udp.get_packet().get_string_from_utf8()
			if q.begins_with("PARTY!"):
				var v := q.substr(6).split("|")
				if v.size() >= 2:
					found[_udp.get_packet_ip()] = { n = v[0].to_int(), open = v[1] == "1", code = Raum.clean(v[2]) if v.size() > 2 else "", at = Time.get_ticks_msec() }
					found_changed.emit()
		for ip: String in found.keys():
			if Time.get_ticks_msec() - int(found[ip].at) > 4500:
				found.erase(ip)
				found_changed.emit()
		_ask -= dt
		if _ask <= 0:
			_ask = 1.0
			_knock()
		_next -= dt
		if _next <= 0:
			_next = STEP
			_knock_one()

func _call_out(ip: String) -> void:
	_udp.set_dest_address(ip, FIND + _shift)
	_udp.put_packet("PARTY?".to_utf8_buffer())

## Jede Sekunde: ein Ruf an alle, und einer an jede Partie, die schon in der Liste steht
func _knock() -> void:
	for own in own_nets():
		_call_out("255.255.255.255")
		_call_out(own.substr(0, own.rfind(".") + 1) + "255")
	for ip: String in found:
		_call_out(ip)

## Manche Geräte verschlucken Rufe an alle. Darum dazu reihum jede Adresse einzeln, die nächstliegenden zuerst.
## Bewusst langsam: Rufe an Adressen, die es nicht gibt, hebt das System drei Sekunden auf. Sind es zu viele, steht das Bild
const STEP := 0.03
func _knock_one() -> void:
	if _round.is_empty():
		for own in own_nets():
			var dot := own.rfind(".") + 1
			var mine := own.substr(dot).to_int()
			var ends := range(1, 255)
			# Die 1 ist meist der Hotspot
			ends.sort_custom(func(a: int, b: int) -> bool: return (0 if a == 1 else absi(a - mine)) < (0 if b == 1 else absi(b - mine)))
			for k: int in ends:
				if k != mine or own == "127.0.0.1":
					_round.append(own.substr(0, dot) + str(k))
	if _round.size():
		_call_out(_round.pop_front())
