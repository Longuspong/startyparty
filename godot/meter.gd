extends Node
## Misst mit, während gespielt wird: Bildzeiten, Arbeit von Grafik und Prozessor, Netz, und wie weit die Vorhersage danebenlag.
## Jede Runde wird eine Zeile im Sammelbuch (buch.gd).

## Hier lag der Bericht bis Probe 5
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
## Wo man gerade ist, für die Hänger. Setzt main.gd
var spot: Callable
var _since := 0
var _stuck := 0
## Wohin die Zeit des letzten Bildes ging: Beginn und Ende des Zeichnens, Beginn des nächsten Bildes
var _draws := 0
var _drawn := 0
var _woke := 0
## Der längste einzelne Handgriff in diesem Bild, und der letzte Klang: Er verrät, was gerade geschah
var _long := ["", 0.0]
var _heard := ["", 0]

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
	get_tree().physics_frame.connect(_step)
	RenderingServer.frame_pre_draw.connect(func() -> void: _draws = Time.get_ticks_usec())
	RenderingServer.frame_post_draw.connect(func() -> void: _drawn = Time.get_ticks_usec())
	RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true)

class Stop extends Node:
	func _process(_dt: float) -> void:
		Meter.stop()

## Die Physik läuft vor dem Bild, manchmal mehrmals: vom ersten Schritt bis zum Bild zählt alles
func _step() -> void:
	if _steps == 0:
		_steps = Time.get_ticks_usec()
		_woke = _steps

func _process(_dt: float) -> void:
	var t := Time.get_ticks_usec()
	physics_ms = (t - _steps) / 1000.0 if _steps else 0.0
	if _steps == 0:
		_woke = t
	_steps = 0
	frame_ms = (t - _last) / 1000.0 if _last else 16.0
	_last = t
	var v := get_viewport().get_viewport_rid()
	gpu_ms = RenderingServer.viewport_get_measured_render_time_gpu(v)
	# Das erste Bild nach einer Pause der App ist so lang wie die Pause und zählt nicht mit
	if _on and _since > 0:
		_span.push()
	# Steht das Bild, gehört auch das ins Buch, mit Ort und Zeit
	if frame_ms > 150 and _since > 5 and _stuck < 60:
		_stuck += 1
		Buch.add("Hänger %d ms: %s (%s)" % [frame_ms, spot.call() if spot.is_valid() else "?", _why(t)])
	_long = ["", 0.0]
	_script = t
	_since += 1

## Welcher Teil hat gebremst: das Spiel selbst, das Zeichnen (mit Warten auf die Grafik) oder das Handy drumherum
func _why(t: int) -> String:
	var out := "Spiel %d, Zeichnen %d, davon Vorbereiten %d, Handy %d, Physik und Netz %d" % [(_draws - _script) / 1000, (_drawn - _draws) / 1000, RenderingServer.get_frame_setup_time_cpu() + RenderingServer.viewport_get_measured_render_time_cpu(get_viewport().get_viewport_rid()), (_woke - _drawn) / 1000, physics_ms]
	if _long[1] > 3:
		out += "; am längsten %s %d" % _long
	if _heard[1]:
		out += "; zuletzt Klang %s vor %d" % [_heard[0], (t - _heard[1]) / 1000]
	return out

## Ein Handgriff, der stocken könnte, meldet hier, wann er angefangen hat
func took(what: String, from: int) -> void:
	var ms := (Time.get_ticks_usec() - from) / 1000.0
	if ms > _long[1]:
		_long = [what, ms]

func heard(key: String) -> void:
	_heard = [key, Time.get_ticks_usec()]

## Beim Aufbau einer Szene und nach einer Pause der App darf das erste Bild lang sein
func fresh() -> void:
	_since = 0

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_RESUMED:
		fresh()

## Alles, was der Prozessor je Bild tut: Spiel, Physik und Zeichnen vorbereiten
func stop() -> void:
	cpu_ms = physics_ms + (Time.get_ticks_usec() - _script) / 1000.0 + RenderingServer.get_frame_setup_time_cpu() + RenderingServer.viewport_get_measured_render_time_cpu(get_viewport().get_viewport_rid())

func add(line: String) -> void:
	rounds.append(line)
	while rounds.size() > KEEP:
		rounds.pop_front()
	Buch.add(line)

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

## Zustand des Handys in einer Zeile
func head() -> String:
	var hz := DisplayServer.screen_get_refresh_rate()
	var size := DisplayServer.window_get_size()
	var t := "%s | Bildschirm %s, %d × %d" % [RenderingServer.get_video_adapter_name(), "%d Hz" % roundi(hz) if hz > 1 and hz < 1000 else "ohne Angabe", size.x, size.y]
	var more := phone()
	return t + (" | " + more if more != "" else "")
