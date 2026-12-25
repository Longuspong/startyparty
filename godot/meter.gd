extends Node
## Misst mit, während gespielt wird: Bildzeiten, Arbeit von Grafik und Prozessor, Netz, und wie weit die Vorhersage danebenlag.
## Daraus wird der Bericht. Er bleibt auch nach dem Schließen der App erhalten.

const FILE := "user://bericht.txt"
## Liegt nur da, während das Handy nach Akku und Wärme gefragt wird. Stürzt es dabei ab, fragt die App nie wieder
const ASK := "user://frage"
const KEEP := 24

## Zahlen einer kurzen Strecke: Bildzeiten, Grafik, Prozessor, Bildtakt (alles in ms, Takt in Hz)
class Span:
	var frames := PackedFloat32Array()
	var gpu := PackedFloat32Array()
	var cpu := PackedFloat32Array()
	var physics := PackedFloat32Array()
	var hz := PackedFloat32Array()
	func push() -> void:
		frames.append(Meter.frame_ms)
		gpu.append(Meter.gpu_ms)
		cpu.append(Meter.cpu_ms)
		physics.append(Meter.physics_ms)
		if frames.size() % 20 == 1:
			hz.append(DisplayServer.screen_get_refresh_rate())
	func fps() -> float:
		return 1000.0 / maxf(0.1, Meter.avg(frames))
	func work() -> String:
		var g := Meter.pick(gpu, 0.5)
		var t := "Grafik %s, Rechnen %s ms" % [Meter.de(g) if g > 0.05 else "ohne Angabe", Meter.de(Meter.pick(cpu, 0.5))]
		if Meter.pick(physics, 0.95) > 1:
			t += ", davon Physik %s, höchstens %s" % [Meter.de(Meter.pick(physics, 0.5)), Meter.de(Meter.pick(physics, 1.0))]
		var top := Meter.pick(hz, 1.0)
		if top > 1 and top < 1000:
			var low := Meter.pick(hz, 0.0)
			t += ", %d Hz" % roundi(top) if absf(top - low) < 2 else ", %d–%d Hz" % [roundi(low), roundi(top)]
		return t

var frame_ms := 0.0
var gpu_ms := 0.0
var cpu_ms := 0.0
var physics_ms := 0.0
var _steps := 0
var rounds: Array[String] = []
var _script := 0
var _span := Span.new()
var _on := false
var _name := ""
var _last := 0
var _pings: PackedFloat32Array = []
var _age: PackedFloat32Array = []
var _gap: PackedFloat32Array = []
var _seen := {}
var _wrong: PackedFloat32Array = []
var _began := 0
var _built := 0

## So viele Grafikprogramme hat das Handy bisher gebaut. Kommt mitten im Spiel eines dazu, steht das Bild kurz
func _programs() -> int:
	var n := 0
	for k in [RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_CANVAS, RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_MESH, RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_SURFACE, RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_DRAW]:
		n += RenderingServer.get_rendering_info(k)
	return n

func begin(name_: String) -> void:
	_on = true
	_name = name_
	_span = Span.new()
	_pings = []
	_age = []
	_gap = []
	_seen = {}
	_wrong = []
	_began = Time.get_ticks_msec()
	_built = _programs()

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

func _ready() -> void:
	# Läuft vor allen anderen, die Stoppuhr am Ende nach allen anderen
	process_priority = -1000
	var stop := Stop.new()
	stop.process_priority = 1000
	add_child(stop)
	RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true)
	var f := FileAccess.open(FILE, FileAccess.READ)
	if f and f.get_line() == _version():
		while not f.eof_reached():
			var l := f.get_line()
			if l != "":
				rounds.append(l)

class Stop extends Node:
	func _process(_dt: float) -> void:
		Meter.stop()

## Die Physik läuft vor dem Bild, manchmal mehrmals: vom ersten Schritt bis zum Bild zählt alles
func _physics_process(_dt: float) -> void:
	if _steps == 0:
		_steps = Time.get_ticks_usec()

func _process(_dt: float) -> void:
	var t := Time.get_ticks_usec()
	physics_ms = (t - _steps) / 1000.0 if _steps else 0.0
	_steps = 0
	frame_ms = (t - _last) / 1000.0 if _last else 16.0
	_last = t
	_script = t
	var v := get_viewport().get_viewport_rid()
	gpu_ms = RenderingServer.viewport_get_measured_render_time_gpu(v)
	if _on:
		_span.push()

## Alles, was der Prozessor je Bild tut: Spiel, Physik und Zeichnen vorbereiten
func stop() -> void:
	cpu_ms = physics_ms + (Time.get_ticks_usec() - _script) / 1000.0 + RenderingServer.get_frame_setup_time_cpu() + RenderingServer.viewport_get_measured_render_time_cpu(get_viewport().get_viewport_rid())

func _version() -> String:
	return "Probe " + str(ProjectSettings.get_setting("application/config/version"))

func add(line: String) -> void:
	rounds.append(line)
	while rounds.size() > KEEP:
		rounds.pop_front()
	_save()

func _save() -> void:
	var f := FileAccess.open(FILE, FileAccess.WRITE)
	if f:
		f.store_string("\n".join([_version()] + rounds))

func clear() -> void:
	rounds.clear()
	_save()

static func de(v: float) -> String:
	return ("%.1f" % v).replace(".", ",")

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
	var sum := 0.0
	var top := 0.0
	var at := 0.0
	for f in _span.frames:
		sum += f
		if f > top:
			top = f
			at = sum / 1000.0
		slow += 1 if f > 25 else 0
		stuck += 1 if f > 50 else 0
	var line := "%s (%d s): %d Bilder/s, 99 %% unter %.0f ms, längstes %.0f ms (Sekunde %.0f), über 25 ms: %d, über 50 ms: %d" % [_name, (Time.get_ticks_msec() - _began) / 1000, roundi(_span.fps()), pick(_span.frames, 0.99), top, at, slow, stuck]
	line += ", nachgeladen %d | %s" % [_programs() - _built, _span.work()]
	if Net.online:
		var b: Array = Net.BAD[Net.bad]
		line += " | Netz (%s%s): " % [b[0], ", künstlich %d–%d ms dazu" % [b[1] * 1000, (b[1] + b[2]) * 1000] if Net.bad else ""]
		if _pings.size():
			line += "hin und zurück %.0f ms, 95 %% unter %.0f, " % [pick(_pings, 0.5), pick(_pings, 0.95)]
		line += "Alter %.0f/%.0f ms, Lücken 99 %% unter %.0f ms, längste %.0f" % [pick(_age, 0.5), pick(_age, 0.95), pick(_gap, 0.99), pick(_gap, 1.0)]
	if _wrong.size():
		line += " | Korrektur Mitte %.1f cm, 95 %% unter %.1f cm, höchstens %.0f cm" % [pick(_wrong, 0.5), pick(_wrong, 0.95), pick(_wrong, 1.0)]
	if extra != "":
		line += " | " + extra
	add(line)
	return line

func note(text: String) -> void:
	if rounds.size():
		rounds[-1] += " | " + text
		_save()

## Fragt Android nach Akkusparmodus, Wärme und Spielmodus: Alle drei können die Bildrate drücken
func phone() -> String:
	if OS.get_name() != "Android" or not Engine.has_singleton("AndroidRuntime") or FileAccess.file_exists(ASK):
		return ""
	FileAccess.open(ASK, FileAccess.WRITE).store_string("x")
	var out := PackedStringArray()
	_ask(out)
	DirAccess.remove_absolute(ASK)
	return ", ".join(out)

func _ask(out: PackedStringArray) -> void:
	out.append(Takt.screen())
	out.append("Bitte %s" % Takt.note)
	var android := OS.get_version().to_int()
	var app: Variant = Engine.get_singleton("AndroidRuntime").getApplicationContext()
	if not app:
		return
	var power: Variant = app.getSystemService("power")
	if power:
		out.append("Akkusparmodus " + ("an" if power.isPowerSaveMode() else "aus"))
		if android >= 29:
			out.append("Wärme %d von 6" % power.getCurrentThermalStatus())
	if android >= 31:
		var play: Variant = app.getSystemService("game")
		if play:
			out.append("Spielmodus " + ["ohne", "Standard", "Leistung", "Akku", "eigener"][clampi(play.getGameMode(), 0, 4)])

func report() -> String:
	var hz := DisplayServer.screen_get_refresh_rate()
	var size := DisplayServer.window_get_size()
	var head := "StartyParty-%s | %s, %s %s | %s | Bildschirm %s, %d × %d" % [_version(), OS.get_model_name(), OS.get_name(), OS.get_version(), RenderingServer.get_video_adapter_name(), "%d Hz" % roundi(hz) if hz > 1 and hz < 1000 else "ohne Angabe", size.x, size.y]
	var more := phone()
	if more != "":
		head += " | " + more
	return head + "\n" + ("\n".join(rounds) if rounds.size() else "Noch nichts gespielt.")
