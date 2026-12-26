class_name Aktuell
extends Node
## Neue Fassung der Android-App finden, laden und einspielen. Unter GitHub Releases liegt neben der App stand.json mit Nummer, Größe und
## Prüfsumme (macht werkzeug/app.sh), die Webseite leitet beides dorthin um. Im Browser braucht es das nicht, der lädt immer die neueste.

signal changed
## Beim Laden jedes Bild: wie weit, von 0 bis 1
signal moved(share: float)
enum {IDLE, ASKING, OFFLINE, CURRENT, THERE, LOADING, READY, BROKEN}
const SITE := "https://startyparty-eight.vercel.app/download/"
const FILE := "user://StartyParty.apk"
## Nur die Android-App kann sich selbst erneuern. Zum Prüfen auch am Rechner: -- stand=http://…/
static var able := OS.has_feature("android")
static var site := SITE
## Öffnet eine Datei oder Seite. Die Prüfung schaut hier nur zu
static var opener := func(at: String) -> void: OS.shell_open(at)

var state := IDLE
## {version, groesse, sha256, datum, neu}
var info := {}
var _http: HTTPRequest
var _asked := -1e9

static func mine() -> int:
	return int(str(ProjectSettings.get_setting("application/config/version")))

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("stand="):
			site = a.substr(6)
			able = true
	set_process(false)
	# Von der letzten Erneuerung übrig
	if FileAccess.file_exists(FILE):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(FILE))

func _set_state(to: int) -> void:
	state = to
	set_process(to == LOADING)
	changed.emit()

func _call(what: String, file := "") -> Array:
	if _http:
		_http.queue_free()
	_http = HTTPRequest.new()
	_http.accept_gzip = file == ""
	_http.timeout = 8.0 if file == "" else 0.0
	_http.download_file = file
	_http.download_chunk_size = 65536 if file == "" else 1 << 20
	_http.use_threads = true
	add_child(_http)
	if _http.request(site + what) != OK:
		return [HTTPRequest.RESULT_CANT_CONNECT, 0, [], PackedByteArray()]
	var r: Array = await _http.request_completed
	return r

## Gibt es etwas Neues? Von allein höchstens alle zehn Minuten
func ask(now := false) -> void:
	if not able or state in [ASKING, LOADING, READY] or not now and Time.get_ticks_msec() - _asked < 600000:
		return
	_asked = Time.get_ticks_msec()
	_set_state(ASKING)
	var r: Array = await _call("stand.json")
	var d: Variant = JSON.parse_string((r[3] as PackedByteArray).get_string_from_utf8()) if r[0] == OK and r[1] == 200 else null
	if d is Dictionary and d.get("version") is float and d.get("groesse") is float and d.get("sha256") is String:
		info = d
		_set_state(THERE if d.version > mine() else CURRENT)
	else:
		_set_state(OFFLINE)

func fetch() -> void:
	if state == LOADING:
		return
	_set_state(LOADING)
	var r: Array = await _call("StartyParty.apk", FILE)
	if state != LOADING:
		return
	if r[0] != OK or r[1] != 200 or FileAccess.get_sha256(FILE) != info.sha256:
		_set_state(BROKEN)
		return
	_set_state(READY)
	install()

func _process(_dt: float) -> void:
	moved.emit(clampf(_http.get_downloaded_bytes() / float(info.groesse), 0, 1))

func stop() -> void:
	if state == LOADING:
		_http.cancel_request()
		_set_state(THERE)

## Android fragt nach und spielt die neue Fassung über die alte. Name, Einstellungen und Bericht bleiben
func install() -> void:
	opener.call(ProjectSettings.globalize_path(FILE))

## Falls es so nicht klappt: die Seite im Browser
func page() -> void:
	opener.call(site)
