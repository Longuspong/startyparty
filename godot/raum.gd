class_name Raum
extends Node
## Eine Partie per Code: Alle Geräte verbinden sich direkt (WebRTC), auch Browser auf iPhone und Fernseher.
## Der öffentliche PeerJS-Dienst, den auch die Web-Version nutzt, reicht nur die Adressen weiter.
## Klappt es damit, spricht net.gd ganz normal weiter: Für die Spiele ist es egal, wie die Verbindung zustande kam.

signal opened(code: String)
signal failed(why: String)

const BROKER := "wss://0.peerjs.com/peerjs"
## Eigene Vorsilbe, damit sich Godot- und Web-Version nicht in die Quere kommen
const PREFIX := "startyparty-g2-"
const LETTERS := "ABCDEFGHJKLMNPQRSTUVWXYZ"
const STUN := [{ urls = ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }]
## Kanäle 1 bis 4 wie in net.gd und buch.gd: Stände, Ereignisse, Uhr, Sammelbuch
const CHANNELS := [MultiplayerPeer.TRANSFER_MODE_UNRELIABLE_ORDERED, MultiplayerPeer.TRANSFER_MODE_RELIABLE, MultiplayerPeer.TRANSFER_MODE_UNRELIABLE, MultiplayerPeer.TRANSFER_MODE_RELIABLE]
## Zugang zur Umleitung, falls sich zwei Geräte nicht direkt erreichen (mobile Daten). Siehe api/turn.js
const RELAY := "https://startyparty-eight.vercel.app/api/turn"
const WAIT := 12.0

var rtc := WebRTCMultiplayerPeer.new()
var code := ""
var hosting := false
var broker := BROKER
var _ws: WebSocketPeer
var _id := ""
var _token := ""
## Absender beim Vermittler -> [Nummer in der Partie, Verbindung, Name des Gesprächs, eigenes Angebot oder eigene Antwort]
var _links := {}
var _early := {}
var _ice: Array = STUN
var _open := false
var _beat := 0.0
var _left := WAIT
var _tries := 5
var _again := 0.0
var _over := false
## Hat der Vermittler schon einmal geantwortet?
var _met := false
var _number := 0
var _shut := 0
var _born := Time.get_ticks_msec()

static func fresh_code() -> String:
	var c := ""
	for k in 4:
		c += LETTERS[randi() % LETTERS.length()]
	return c

static func clean(text: String) -> String:
	var c := ""
	for l in text.to_upper():
		c += l if LETTERS.contains(l) else ""
	return c.left(4)

func host(want := "") -> void:
	hosting = true
	_left = 5.0
	code = want if want != "" else fresh_code()
	await _relay()
	_dial(PREFIX + code)

func join(which: String) -> void:
	code = which
	await _relay()
	_dial("g2-" + Crypto.new().generate_random_bytes(12).hex_encode())

## Holt die Umleitung. Klappt das nicht, geht es ohne weiter: Im selben WLAN braucht sie niemand
func _relay() -> void:
	if broker != BROKER:
		return
	var http := HTTPRequest.new()
	http.timeout = 3.0
	add_child(http)
	if http.request(str(JavaScriptBridge.eval("location.origin")) + "/api/turn" if OS.has_feature("web") else RELAY) != OK:
		return
	var r: Array = await http.request_completed
	http.queue_free()
	var d: Variant = JSON.parse_string((r[3] as PackedByteArray).get_string_from_utf8()) if r[1] == 200 else null
	if d is Dictionary and d.get("iceServers") is Array:
		for s: Variant in d.iceServers:
			if not s is Dictionary:
				continue
			var urls: Array = s.urls if s.get("urls") is Array else [s.get("urls", "")]
			# Port 53 sperren Browser, und die App kann nur den einfachen Weg über UDP
			urls = urls.filter(func(u: Variant) -> bool: return str(u).begins_with("turn:") and not str(u).contains(":53") and not str(u).contains("transport=tcp"))
			if urls.size():
				_ice = _ice + [{ urls = urls, username = str(s.get("username", "")), credential = str(s.get("credential", "")) }]

func close() -> void:
	_over = true
	if _ws:
		_ws.close()
	_ws = null
	set_process(false)

func _dial(id: String) -> void:
	if _over:
		return
	_id = id
	if _token == "":
		_token = Crypto.new().generate_random_bytes(8).hex_encode()
	_ws = WebSocketPeer.new()
	if _ws.connect_to_url("%s?key=peerjs&id=%s&token=%s&version=1.5.5" % [broker, _id, _token]) != OK:
		_fail("Keine Verbindung ins Internet.")

func _fail(why: String) -> void:
	_note(why)
	close()
	failed.emit(why)

func _send(type: String, to: String, load: Dictionary) -> void:
	if _ws and _ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_ws.send_text(JSON.stringify({ type = type, dst = to, payload = load }))

func _process(dt: float) -> void:
	if not _open:
		_left -= dt
		if _left <= 0:
			_fail("Der Vermittlungsdienst antwortet nicht. Ist das Handy im Internet?" if hosting or not _met else "Die Partie %s antwortet nicht. Ist sie beim Gastgeber noch auf dem Bildschirm?" % code)
			return
	elif not hosting and _left > 0:
		# Adressen sind ausgetauscht, jetzt müssen sich die Geräte noch erreichen. Danach ist der Vermittler überflüssig
		_left -= dt
		if rtc.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED:
			_note("verbunden")
			close()
			return
		if _left <= 0:
			_fail("Die Geräte erreichen sich nicht. Am besten alle ins selbe WLAN.")
			return
	if _again > 0:
		_again -= dt
		if _again <= 0:
			_dial(_id)
	# Bis die Antwort da ist, kümmert sich noch niemand sonst um die Verbindung
	if not hosting and not _open and _links.size():
		rtc.poll()
	if not _ws:
		return
	_ws.poll()
	match _ws.get_ready_state():
		WebSocketPeer.STATE_OPEN:
			_beat -= dt
			if _beat <= 0:
				_beat = 5.0
				_ws.send_text("{\"type\":\"HEARTBEAT\"}")
			while _ws and _ws.get_available_packet_count() > 0:
				var m: Variant = JSON.parse_string(_ws.get_packet().get_string_from_utf8())
				if m is Dictionary:
					_hear(m)
		WebSocketPeer.STATE_CLOSED:
			if not _open or _shut != _ws.get_close_code():
				_shut = _ws.get_close_code()
				_note("Vermittler hat getrennt (%d %s)" % [_shut, _ws.get_close_reason()])
			_ws = null
			# Wer schon spielt, braucht den Vermittler nicht. Der Gastgeber meldet sich wieder an, damit weitere dazukommen können
			if hosting or not _open:
				_again = 1.5

func _hear(m: Dictionary) -> void:
	var from := str(m.get("src", ""))
	var load: Dictionary = m.payload if m.get("payload") is Dictionary else {}
	var sdp: String = str(load.sdp.get("sdp", "")) if load.get("sdp") is Dictionary else ""
	match str(m.get("type", "")):
		"OPEN":
			_met = true
			if not hosting:
				if _links.is_empty():
					# Wie bei PeerJS bietet an, wer dazukommt. Seine Nummer in der Partie sucht er sich selbst aus
					_number = rtc.generate_unique_id()
					rtc.create_client(_number, CHANNELS)
					_link(PREFIX + code, 1, "dc_" + Crypto.new().generate_random_bytes(6).hex_encode())[1].create_offer()
				else:
					_send_sdp(PREFIX + code)
			elif not _open:
				_open = true
				rtc.create_server(CHANNELS)
				opened.emit(code)
		"ID-TAKEN":
			_tries -= 1
			_ws = null
			if _open:
				# Läuft die Partie schon, bleibt sie offen. Es kann nur gerade niemand dazukommen
				_again = 3.0
			elif _tries <= 0:
				_fail("Gerade ist kein Code frei.")
			else:
				code = fresh_code()
				_dial(PREFIX + code)
		"EXPIRE":
			if not hosting and not _open:
				_fail("Eine Partie %s gibt es nicht." % code)
		"OFFER":
			if not hosting or sdp == "":
				return
			if _links.has(from):
				_send_sdp(from)
				return
			var meta: Variant = load.get("metadata")
			var id := int(meta.get("id", 0)) if meta is Dictionary else 0
			if id < 2 or id > 0x7fffffff or rtc.has_peer(id):
				return
			_note("ein Gerät meldet sich")
			_link(from, id, str(load.get("connectionId", "")))[1].set_remote_description("offer", sdp)
			_flush(from)
		"ANSWER":
			if not hosting and not _open and _links.has(from) and sdp != "":
				_open = true
				_left = WAIT
				_note("Antwort ist da")
				opened.emit(code)
				_links[from][1].set_remote_description("answer", sdp)
				_flush(from)
		"CANDIDATE":
			if load.get("candidate") is Dictionary and load.candidate.get("candidate") is String:
				if not _early.has(from):
					_early[from] = []
				if _early[from] is Array:
					if _early[from].size() < 40:
						_early[from].append(load.candidate)
				else:
					_reach(from, load.candidate)

## Adressen, die vor der Antwort eintrafen, werden jetzt nachgetragen
func _flush(from: String) -> void:
	for c: Dictionary in _early.get(from, []):
		_reach(from, c)
	_early[from] = true

func _reach(from: String, c: Dictionary) -> void:
	if _links.has(from):
		_links[from][1].add_ice_candidate(str(c.get("sdpMid", "0")), int(c.get("sdpMLineIndex", 0)), c.candidate)

func _link(from: String, id: int, talk: String) -> Array:
	var pc := WebRTCPeerConnection.new()
	pc.initialize({ iceServers = _ice })
	var l := [id, pc, talk, ""]
	_links[from] = l
	pc.session_description_created.connect(func(type: String, sdp: String) -> void:
		pc.set_local_description(type, sdp)
		l[3] = sdp
		_send_sdp(from))
	pc.ice_candidate_created.connect(func(mid: String, index: int, name_: String) -> void:
		_send("CANDIDATE", from, { candidate = { candidate = name_, sdpMid = mid, sdpMLineIndex = index }, type = "data", connectionId = talk }))
	rtc.add_peer(pc, id)
	return l

## Angebot oder Antwort, genau so gebaut wie bei PeerJS: Etwas anderes lässt der öffentliche Vermittler nicht durch
func _send_sdp(to: String) -> void:
	var l: Array = _links[to]
	if l[3] == "":
		return
	if hosting:
		_send("ANSWER", to, { sdp = { type = "answer", sdp = l[3] }, type = "data", connectionId = l[2] })
	else:
		_send("OFFER", to, { sdp = { type = "offer", sdp = l[3] }, type = "data", connectionId = l[2], metadata = { id = _number }, label = l[2], reliable = true, serialization = "binary" })

## Fürs Sammelbuch: Was beim Verbinden der Reihe nach geschah
func _note(what: String) -> void:
	Buch.add("Partie %s: %s, nach %.1f s" % [code, what, (Time.get_ticks_msec() - _born) / 1000.0])
