extends Node
## Das Sammelbuch: schreibt alles mit, was passiert, über Starts, Tage und Versionen hinweg. Handys, die im WLAN zusammen
## spielen, geben sich ihre Bücher von selbst weiter. Ein Bericht reicht also für alle.

signal changed
const MOST := 60000
const FRIENDS := 5
## Liegt nur da, während Android das Teilen öffnet. Stürzt es dabei ab, wird künftig nur noch kopiert
const TRY := "teilen-versuch"
var dir := "user://"
## Zufälliger Name dieses Handys, damit sich die Bücher nicht vermischen
var key := ""
var lines: Array[String] = []
## Bücher der anderen: Name -> { phone, at, text }
var friends := {}
var _size := 0
var _file: FileAccess
var _errors: Errors
var _told := {}
var _soon := 0.0
var _clean := true

## Fehler aus Skripten und Engine landen mit im Buch. Sie kommen auch aus anderen Threads
class Errors extends Logger:
	var lock := Mutex.new()
	var got: Array[String] = []
	func _log_error(function: String, file: String, line: int, code: String, why: String, _edit: bool, type: int, _traces: Array[ScriptBacktrace]) -> void:
		if type == ERROR_TYPE_WARNING:
			return
		lock.lock()
		if got.size() < 20:
			got.append(("%s (%s:%d %s)" % [why if why != "" else code, file.get_file(), line, function]).left(300))
		lock.unlock()
	func take() -> Array[String]:
		lock.lock()
		var out := got
		got = []
		lock.unlock()
		return out

func _ready() -> void:
	var test := false
	for a in OS.get_cmdline_user_args():
		# Beim Prüfen laufen mehrere Programme auf einem Rechner, jedes mit eigenem Ordner
		if a.begins_with("handy="):
			dir = "user://pruef-%s/" % a.substr(6).validate_filename()
			test = true
		elif a.begins_with("demo=") and not test:
			dir = "user://pruef/"
	DirAccess.make_dir_recursive_absolute(dir)
	key = _read("handy.txt").strip_edges()
	if not _fits(key):
		key = Crypto.new().generate_random_bytes(4).hex_encode()
		_write("handy.txt", key)
	for l in _read("buch.txt").split("\n", false):
		lines.append(l)
	for f in DirAccess.get_files_at(dir):
		if f.begins_with("freund-") and f.ends_with(".txt"):
			_friend(f.trim_prefix("freund-").trim_suffix(".txt"), _read(f))
	_trim()
	_errors = Errors.new()
	OS.add_logger(_errors)
	var last: String = lines[-1] if lines.size() else ""
	add("=== Start %s | %s" % [_day(), _me()])
	# Beim Schließen rutscht manchmal noch eine Zeile hinterher
	if last != "" and not lines.slice(-4, -1).any(func(l: String) -> bool: return l.contains("[zu]")):
		add("Das letzte Mal endete die App unerwartet, zuletzt: " + last.left(160))
	_old()
	multiplayer.peer_connected.connect(func(_id: int) -> void: hand_over(0.6))
	multiplayer.peer_disconnected.connect(func(_id: int) -> void: add("Ein Mitspieler ist weg"))

func _me() -> String:
	return "Version %s | %s, %s %s" % [ProjectSettings.get_setting("application/config/version"), OS.get_model_name(), OS.get_name(), OS.get_version()]

## Berichte aus Probe 5 und davor lagen einzeln herum
func _old() -> void:
	if dir == "user://" and FileAccess.file_exists(Meter.FILE):
		for l in FileAccess.get_file_as_string(Meter.FILE).split("\n", false):
			add("Von früher: " + l)
		DirAccess.remove_absolute(Meter.FILE)

func _fits(k: String) -> bool:
	return k.length() == 8 and k.is_valid_hex_number()

func _read(name_: String) -> String:
	return FileAccess.get_file_as_string(dir + name_) if FileAccess.file_exists(dir + name_) else ""

func _write(name_: String, text: String) -> void:
	var f := FileAccess.open(dir + name_, FileAccess.WRITE)
	if f:
		f.store_string(text)

func _day() -> String:
	var t := Time.get_datetime_dict_from_system()
	return "%02d.%02d.%d %02d:%02d" % [t.day, t.month, t.year, t.hour, t.minute]

## Schreibt eine Zeile sofort weg: Auch wenn die App gleich abstürzt, steht noch da, was zuletzt war
func add(what: String) -> void:
	var t := Time.get_datetime_dict_from_system()
	var l := "%02d:%02d:%02d %s" % [t.hour, t.minute, t.second, what.replace("\n", " / ")]
	lines.append(l)
	_size += l.length() + 1
	if _size > MOST * 1.3:
		_trim()
	elif _file:
		var from := Time.get_ticks_usec()
		_file.store_line(l)
		_file.flush()
		Meter.took("Buch", from)
	changed.emit()

## Ist das Buch voll, fallen die ältesten Seiten heraus
func _trim() -> void:
	_size = 0
	for l in lines:
		_size += l.length() + 1
	while _size > MOST and lines.size() > 1:
		_size -= lines.pop_front().length() + 1
	_file = null
	_write("buch.txt", "\n".join(lines) + ("\n" if lines.size() else ""))
	_file = FileAccess.open(dir + "buch.txt", FileAccess.READ_WRITE)
	if _file:
		_file.seek_end()

func _process(dt: float) -> void:
	for e in _errors.take():
		# Derselbe Fehler in jedem Bild soll das Buch nicht füllen
		_told[e] = _told.get(e, 0) + 1
		if _told[e] == 1 and _told.size() <= 40:
			add("FEHLER " + e)
	if _soon > 0:
		_soon -= dt
		if _soon <= 0 and Net.online and multiplayer.multiplayer_peer.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED and Net.phase != "play":
			var raw := "\n".join(lines).to_utf8_buffer()
			_take.rpc(key, _me(), raw.size(), raw.compress(FileAccess.COMPRESSION_DEFLATE))

func _notification(what: int) -> void:
	# Erst nach dieser Zeile darf Android die App wegräumen, ohne dass es nach einem Absturz aussieht
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_WM_CLOSE_REQUEST or (what == NOTIFICATION_EXIT_TREE and _clean):
		_clean = false
		add("App im Hintergrund oder geschlossen [zu]")
	if what == NOTIFICATION_EXIT_TREE:
		OS.remove_logger(_errors)
	if what == NOTIFICATION_APPLICATION_RESUMED:
		_clean = true
		if lines.size() and lines[-1].contains("[zu]"):
			add("App wieder offen, " + Takt.brief())

# ---------- Bücher austauschen ----------

## Gleich, aber nie mitten in einem Spiel: das eigene Buch an alle geben
func hand_over(delay := 1.2) -> void:
	_soon = delay if Net.online else 0.0

@rpc("any_peer", "reliable", "call_remote", 4)
func _take(k: String, phone: String, size: int, data: PackedByteArray) -> void:
	# Kommt von einem anderen Gerät: nur glauben, was die richtige Form hat
	if not _fits(k) or k == key or size <= 0 or size > MOST * 6 or data.size() > size + 4096:
		return
	var raw := data.decompress(size, FileAccess.COMPRESSION_DEFLATE)
	if raw.size() != size:
		return
	var text := raw.get_string_from_utf8().right(MOST * 2)
	var whole := "%s\n%s\n%s" % [phone.left(120).replace("\n", " "), _day(), text]
	if not friends.has(k):
		add("Buch bekommen von " + phone.left(120).replace("\n", " "))
	_friend(k, whole)
	_write("freund-%s.txt" % k, whole)
	while friends.size() > FRIENDS:
		var old: String = friends.keys()[0]
		friends.erase(old)
		DirAccess.remove_absolute(dir + "freund-%s.txt" % old)
	changed.emit()

func _friend(k: String, whole: String) -> void:
	var part := whole.split("\n", true, 2)
	if _fits(k) and part.size() == 3:
		friends.erase(k)
		friends[k] = { phone = part[0], at = part[1], text = part[2] }

# ---------- Der Bericht ----------

func report() -> String:
	var out := PackedStringArray(["StartyParty: Sammelbericht vom %s, %d %s" % [_day(), friends.size() + 1, "Handy" if friends.is_empty() else "Handys"], "",
		"########## Dieses Handy: %s ##########" % _me(), Meter.head(), "", "\n".join(lines)])
	for k: String in friends:
		var f: Dictionary = friends[k]
		out.append_array(PackedStringArray(["", "########## Mitspieler: %s (Stand %s) ##########" % [f.phone, f.at], "", f.text]))
	return "\n".join(out)

## Öffnet das Teilen von Android mit dem Bericht als Datei. Geht das nicht, landet er in der Zwischenablage
func share() -> String:
	var text := report()
	var name_ := "startyparty-%s.txt" % Time.get_datetime_string_from_system().substr(0, 16).replace(":", "-")
	if OS.has_feature("web"):
		JavaScriptBridge.download_buffer(text.to_utf8_buffer(), name_, "text/plain")
		_mark()
		return "Gespeichert. Die Datei liegt bei deinen Downloads."
	if Takt.android and not FileAccess.file_exists(dir + TRY):
		for f in DirAccess.get_files_at(dir):
			if f.begins_with("startyparty-"):
				DirAccess.remove_absolute(dir + f)
		_write(name_, text)
		_write(TRY, "x")
		var ok: Variant = _open(ProjectSettings.globalize_path(dir + name_))
		DirAccess.remove_absolute(dir + TRY)
		if ok:
			_mark()
			return ""
	DisplayServer.clipboard_set(text)
	_mark()
	return "Kopiert! Jetzt in den Chat einfügen."

func copy() -> void:
	DisplayServer.clipboard_set(report())
	_mark()

func _mark() -> void:
	add("---------- bis hier geteilt ----------")

func _open(path: String) -> bool:
	var app: Variant = Engine.get_singleton("AndroidRuntime").getActivity()
	var File: Variant = JavaClassWrapper.wrap("java.io.File")
	var Provider: Variant = JavaClassWrapper.wrap("androidx.core.content.FileProvider")
	if not app or not File or not Provider:
		return false
	var uri: Variant = Provider.getUriForFile(app, app.getPackageName() + ".fileprovider", File.File(path))
	return uri != null and _choose(app, "Bericht teilen", {"android.intent.extra.STREAM": uri, "android.intent.extra.SUBJECT": path.get_file()})

## Kurzen Text verschicken, etwa die Einladung
func send_text(text: String) -> bool:
	var app: Variant = Engine.get_singleton("AndroidRuntime").getActivity()
	return app != null and _choose(app, "Einladung verschicken", {"android.intent.extra.TEXT": text})

func _choose(app: Variant, title: String, extra: Dictionary) -> bool:
	var Intent: Variant = JavaClassWrapper.wrap("android.content.Intent")
	if not Intent:
		return false
	var send: Variant = Intent.Intent("android.intent.action.SEND")
	send.setType("text/plain")
	for k: String in extra:
		send.putExtra(k, extra[k])
	# 1 = die gewählte App darf die Datei lesen
	send.addFlags(1)
	app.startActivity(Intent.createChooser(send, title))
	return JavaClassWrapper.get_exception() == null

func clear() -> void:
	lines.clear()
	for k: String in friends:
		DirAccess.remove_absolute(dir + "freund-%s.txt" % k)
	friends.clear()
	_trim()
	add("=== Neu angefangen %s | %s" % [_day(), _me()])
