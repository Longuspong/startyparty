extends Node
## Misst mit, während gespielt wird: Bildzeiten, Netz, und wie weit die Vorhersage danebenlag. Daraus wird der Bericht.

var rounds: Array[String] = []
var _on := false
var _name := ""
var _frames: PackedFloat32Array = []
var _last := 0
var _pings: PackedFloat32Array = []
var _age: PackedFloat32Array = []
var _gap: PackedFloat32Array = []
var _seen := {}
var _wrong: PackedFloat32Array = []
var _began := 0

func begin(name_: String) -> void:
	_on = true
	_name = name_
	_frames = []
	_pings = []
	_age = []
	_gap = []
	_seen = {}
	_wrong = []
	_last = 0
	_began = Time.get_ticks_msec()

func ping(r: float) -> void:
	if _on:
		_pings.append(r * 1000.0)

func packet(id: int, sent: float, now: float) -> void:
	if not _on:
		return
	_age.append((now - sent) * 1000.0)
	if _seen.has(id):
		_gap.append((now - float(_seen[id])) * 1000.0)
	_seen[id] = now

## So weit musste etwas zurechtgerückt werden (Zentimeter auf dem Spielfeld, Figur = 1 m)
func wrong(d: float) -> void:
	if _on:
		_wrong.append(d * 100.0)

func _process(_dt: float) -> void:
	var t := Time.get_ticks_usec()
	if _on and _last:
		_frames.append((t - _last) / 1000.0)
	_last = t

static func pick(a: PackedFloat32Array, k: float) -> float:
	if a.is_empty():
		return 0.0
	var b := a.duplicate()
	b.sort()
	return b[mini(b.size() - 1, int(b.size() * k))]

static func avg(a: PackedFloat32Array) -> float:
	var s := 0.0
	for v in a:
		s += v
	return s / maxf(1, a.size())

func end(extra := "") -> String:
	if not _on:
		return ""
	_on = false
	var slow := 0
	var stuck := 0
	for f in _frames:
		slow += 1 if f > 25 else 0
		stuck += 1 if f > 50 else 0
	var line := "%s (%d s): %d Bilder/s, 99 %% unter %.0f ms, längstes %.0f ms, über 25 ms: %d, über 50 ms: %d" % [_name, (Time.get_ticks_msec() - _began) / 1000, roundi(1000.0 / maxf(0.1, avg(_frames))), pick(_frames, 0.99), pick(_frames, 1.0), slow, stuck]
	if Net.online:
		line += " | Netz (%s): " % Net.BAD[Net.bad][0]
		if _pings.size():
			line += "hin und zurück %.0f ms, 95 %% unter %.0f, " % [pick(_pings, 0.5), pick(_pings, 0.95)]
		line += "Alter %.0f/%.0f ms, Lücken 99 %% unter %.0f ms, längste %.0f" % [pick(_age, 0.5), pick(_age, 0.95), pick(_gap, 0.99), pick(_gap, 1.0)]
	if _wrong.size():
		line += " | Korrektur Mitte %.1f cm, 95 %% unter %.1f cm, höchstens %.0f cm" % [pick(_wrong, 0.5), pick(_wrong, 0.95), pick(_wrong, 1.0)]
	if extra != "":
		line += " | " + extra
	rounds.append(line)
	return line

func note(text: String) -> void:
	if rounds.size():
		rounds[-1] += " | " + text

func report() -> String:
	var hz := DisplayServer.screen_get_refresh_rate()
	var size := DisplayServer.window_get_size()
	var head := "StartyParty-Probe %s | %s, %s %s | %s | Bildschirm %s, %d × %d" % [ProjectSettings.get_setting("application/config/version"), OS.get_model_name(), OS.get_name(), OS.get_version(), RenderingServer.get_video_adapter_name(), "%d Hz" % roundi(hz) if hz > 1 and hz < 1000 else "ohne Angabe", size.x, size.y]
	return head + "\n" + ("\n".join(rounds) if rounds.size() else "Noch nichts gespielt.")
