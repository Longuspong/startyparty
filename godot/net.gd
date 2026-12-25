extends Node
## Verbindung zwischen den Geräten: im WLAN oder Hotspot ganz ohne Internet, oder per Code (raum.gd). Dazu die gemeinsame Uhr.
## Wer mitspielt und was gerade dran ist, weiß party.gd. In einem Minispiel rechnet jeder sofort selbst, was er steuert.

signal found_changed
## Verbunden (oder die eigene Partie ist offen)
signal opened
signal closed(why: String)
signal joined(id: int)
signal left(id: int)
## Laufender Stand eines Mitspielers: gemeinsame Zeit und beliebige Werte
signal state(id: int, t: float, data: Array)
## Etwas Wichtiges, das sicher ankommt
signal event(id: int, what: String, data: Array)
## Das Minispiel des Gastgebers (oder die Übung) ist vorbei
signal done(scores: Dictionary)

const PORT := 47710
const FIND := 47711
## Mitspieler, Fernseher und Gäste
const MOST := 12
const ANIMALS := [["fox", "Fuchs"], ["frog", "Frosch"], ["penguin", "Pinguin"], ["bunny", "Hase"], ["bear", "Bär"], ["chick", "Küken"]]
## Künstlich schlechtes Netz: [Name, Verzögerung je Richtung (s), Schwankung (s), Verlust]
const BAD := [["normal", 0.0, 0.0, 0.0], ["mäßig", 0.03, 0.015, 0.01], ["schlecht", 0.08, 0.04, 0.05]]

## Wer im Minispiel dabei ist: id -> { char, slot, name }. Unter 0 rechnet der Gastgeber (Bots)
var players := {}
## Die Seiten im Minispiel als Listen von Nummern. Bei 1 gegen 3 steht der Einzelne vorn
var teams: Array = []
var hosting := false
var online := false
## Übung: nur auf diesem Gerät, die anderen bekommen nichts davon mit
var alone := false
## none, lobby (verbunden), play (Minispiel läuft)
var phase := "none"
var game := ""
var game_seed := 1
## Gemeinsame Zeit, zu der das Spiel losgeht
var start_at := 0.0
## Für die Suche im Funknetz: So viele sitzen am Tisch, und kann noch jemand dazu? (party.gd)
var seats := 1
var open := false
var bad := 0
var found := {}
## Partie per Code, auch mit Browsern (raum.gd). Leer: nur im WLAN
var code := ""
var room: Raum
## Anderer Vermittler und fester Code zum Prüfen
var _broker := ""
var _code := ""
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
	return multiplayer.get_unique_id() if online and not alone else 1

## Nur zum Prüfen: eigene Uhr, damit eine Runde so schnell laufen kann wie der Rechner
var fake := -1.0

func clock() -> float:
	return fake if fake >= 0 else Time.get_ticks_usec() / 1000000.0

## Auf allen Handys (fast) dieselbe Zeit
func now() -> float:
	return clock() + _offset

func ids() -> Array:
	var k := players.keys()
	k.sort_custom(func(a: int, b: int) -> bool: return players[a].slot < players[b].slot)
	return k

## [Figur, Name]
func animal(id: int) -> Array:
	return [ANIMALS[players[id].char][0], players[id].name] if players.has(id) else ANIMALS[0]

static func char_index(kind: String) -> int:
	for k in ANIMALS.size():
		if ANIMALS[k][0] == kind:
			return k
	return 0

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("port="):
			_shift = a.substr(5).to_int()
		elif a.begins_with("peer="):
			_broker = "ws://%s/peerjs" % a.substr(5)
		elif a.begins_with("code="):
			_code = a.substr(5)
	multiplayer.peer_connected.connect(_joined)
	multiplayer.peer_disconnected.connect(_left)
	multiplayer.connection_failed.connect(func() -> void: leave("Verbinden hat nicht geklappt."))
	multiplayer.server_disconnected.connect(func() -> void: leave("Der Gastgeber ist weg."))

## Allein auf diesem Gerät
func solo() -> void:
	leave()
	hosting = true
	phase = "lobby"

## Dieses Minispiel steht an: wer mitspielt, Startwert, und wann es losgeht (0 = noch nicht)
func stage(who: Dictionary, which: String, sd: int, at: float, sides: Array = []) -> void:
	players = who
	teams = sides
	game = which
	game_seed = sd
	start_at = at
	phase = "play" if at > 0 else "lobby"

func host() -> String:
	leave()
	var p := ENetMultiplayerPeer.new()
	if p.create_server(PORT + _shift, MOST - 1) != OK:
		return "Die Partie lässt sich nicht öffnen."
	multiplayer.multiplayer_peer = p
	hosting = true
	online = true
	phase = "lobby"
	_udp = PacketPeerUDP.new()
	_udp.bind(FIND + _shift)
	opened.emit()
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
	opened.emit()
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
		phase = "lobby"
		if not OS.has_feature("web"):
			_udp = PacketPeerUDP.new()
			_udp.bind(FIND + _shift)
		opened.emit())
	room.host(want if want != "" else _code)

func join_room(which: String) -> void:
	leave()
	_room()
	room.failed.connect(func(why: String) -> void: leave(why))
	room.opened.connect(func(c: String) -> void:
		multiplayer.multiplayer_peer = room.rtc
		code = c
		online = true
		phase = "lobby"
		opened.emit())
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
	alone = false
	open = false
	# players bleibt stehen: Reißt die Verbindung mitten im Spiel ab, stimmen die Namen weiter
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
	if online and phase == "play" and not alone:
		_state.rpc(now(), data)

## Nur an einen (1 = Gastgeber)
func send_to(id: int, data: Array) -> void:
	if online and phase == "play" and not alone:
		_state.rpc_id(id, now(), data)

## Alle verbundenen Geräte
func others() -> Array:
	return multiplayer.get_peers() if online and not alone else PackedInt32Array()

@rpc("any_peer", "unreliable_ordered", "call_remote", 1)
func _state(t: float, data: Array) -> void:
	var id := multiplayer.get_remote_sender_id()
	Meter.packet(id, t, now())
	if alone or (bad and randf() < BAD[bad][3]):
		return
	_later(func() -> void: state.emit(id, t, data))

func tell(what: String, data: Array = []) -> void:
	if online and phase == "play" and not alone:
		_event.rpc(what, data)

@rpc("any_peer", "reliable", "call_remote", 2)
func _event(what: String, data: Array) -> void:
	var id := multiplayer.get_remote_sender_id()
	if not alone:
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

## Vom Spiel: vorbei. Es zählt nur, was der Gastgeber meldet (in der Übung das eigene Gerät)
func finish(sc: Dictionary) -> void:
	if (hosting or alone) and phase == "play":
		done.emit(sc)

func set_bad(k: int) -> void:
	bad = clampi(k, 0, BAD.size() - 1)

func _joined(id: int) -> void:
	if hosting and multiplayer.get_peers().size() > MOST:
		multiplayer.multiplayer_peer.disconnect_peer(id)
		return
	joined.emit(id)

func _left(id: int) -> void:
	left.emit(id)
	# Das laufende Spiel lässt ab jetzt einen Bot übernehmen
	if hosting and phase == "play" and players.has(id):
		event.emit(id, "left", [])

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
				_udp.put_packet(("PARTY!%d|%d|%s" % [seats, 1 if open else 0, code]).to_utf8_buffer())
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
