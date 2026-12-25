class_name Raum
extends Node
## Eine Partie per Code: Alle Geräte verbinden sich direkt (WebRTC), auch Browser auf iPhone und Fernseher.
## Der öffentliche PeerJS-Dienst, den auch die Web-Version nutzt, reicht nur die Adressen weiter.
## Klappt es damit, spricht net.gd ganz normal weiter: Für die Spiele ist es egal, wie die Verbindung zustande kam.

signal opened(code: String)
signal failed(why: String)

const BROKER := "wss://0.peerjs.com/peerjs"
## Eigene Vorsilbe, damit sich Godot- und Web-Version nicht in die Quere kommen
const PREFIX := "startyparty-g1-"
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
## Absender beim Vermittler -> [Nummer in der Partie, Verbindung]
var _links := {}
var _early := {}
var _ice: Array = STUN
var _open := false
var _beat := 0.0
var _left := WAIT
var _tries := 5
var _again := 0.0
var _over := false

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
	_dial("g1-" + Crypto.new().generate_random_bytes(12).hex_encode())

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
	close()
	failed.emit(why)

func _send(type: String, to: String, load: Dictionary) -> void:
	if _ws and _ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_ws.send_text(JSON.stringify({ type = type, dst = to, payload = load }))

func _process(dt: float) -> void:
	if not _open:
		_left -= dt
		if _left <= 0:
			_fail("Der Vermittlungsdienst antwortet nicht." if hosting else "Keine Antwort von der Partie %s." % code)
			return
	elif not hosting and _left > 0:
		# Adressen sind ausgetauscht, jetzt müssen sich die Geräte noch erreichen. Danach ist der Vermittler überflüssig
		_left -= dt
		if rtc.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED:
			close()
			return
		if _left <= 0:
			_fail("Die Geräte erreichen sich nicht. Am besten alle ins selbe WLAN.")
			return
	if _again > 0:
		_again -= dt
		if _again <= 0:
			_dial(_id)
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
			_ws = null
			# Wer schon spielt, braucht den Vermittler nicht. Der Gastgeber meldet sich wieder an, damit weitere dazukommen können
			if hosting or not _open:
				_again = 1.5

func _hear(m: Dictionary) -> void:
	var from := str(m.get("src", ""))
	var load: Dictionary = m.payload if m.get("payload") is Dictionary else {}
	match str(m.get("type", "")):
		"OPEN":
			if not hosting:
				_send("OFFER", PREFIX + code, { hi = 1 })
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
			if not hosting:
				_fail("Eine Partie %s gibt es nicht." % code)
		"OFFER":
			if hosting and load.has("hi"):
				_link(from, rtc.generate_unique_id()).create_offer()
			elif not hosting and from == PREFIX + code and load.get("sdp") is String and _links.is_empty():
				rtc.create_client(int(load.get("id", 2)), CHANNELS)
				_link(from, 1).set_remote_description("offer", load.sdp)
				_open = true
				_left = WAIT
				opened.emit(code)
				_flush(from)
		"ANSWER":
			if hosting and _links.has(from) and load.get("sdp") is String:
				_links[from][1].set_remote_description("answer", load.sdp)
				_flush(from)
		"CANDIDATE":
			if load.get("name") is String:
				if not _early.has(from):
					_early[from] = []
				if _early[from] is Array:
					if _early[from].size() < 40:
						_early[from].append(load)
				else:
					_reach(from, load)

## Adressen, die vor der Antwort eintrafen, werden jetzt nachgetragen
func _flush(from: String) -> void:
	for load: Dictionary in _early.get(from, []):
		_reach(from, load)
	_early[from] = true

func _reach(from: String, load: Dictionary) -> void:
	if _links.has(from):
		_links[from][1].add_ice_candidate(str(load.get("mid", "0")), int(load.get("index", 0)), load.name)

func _link(from: String, id: int) -> WebRTCPeerConnection:
	var pc := WebRTCPeerConnection.new()
	pc.initialize({ iceServers = _ice })
	pc.session_description_created.connect(func(type: String, sdp: String) -> void:
		pc.set_local_description(type, sdp)
		_send("OFFER" if hosting else "ANSWER", from, { id = id, sdp = sdp }))
	pc.ice_candidate_created.connect(func(mid: String, index: int, name_: String) -> void: _send("CANDIDATE", from, { mid = mid, index = index, name = name_ }))
	rtc.add_peer(pc, id)
	_links[from] = [id, pc]
	return pc
