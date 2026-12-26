extends Node
## Alle Geräusche entstehen beim Start aus Rechnung, ohne Dateien. Dazu die Musik und das Vibrieren.

const RATE := 32000
var _s := {}
var _pool: Array[AudioStreamPlayer] = []
var _next := 0
var _roll: AudioStreamPlayer
var _wind: AudioStreamPlayer
var _bird := 3.0
## Vögel und Wind nur draußen
var nature := false:
	set(v):
		nature = v
		_wind.stream_paused = not v


# ---------- Ton-Einstellung und Musik ----------

## Songs aus ton/: Länge eines Takts in Sekunden, Vorlauf und Ende in Takten (wie im Song), Lautstärke. Gespielt wird von vorn,
## wiederholt ab dem Vorlauf. Jede Datei läuft zwei Takte und HOP Sekunden über das Ende hinaus: Dort klingt alles wie eine Runde
## vorher, den Sprung zurück hört man nicht
const HOP := 0.23
const SONGS := {
	start = [240.0 / 132, 10, 94, 0.5],
	lobby = [240.0 / 132, 0, 32, 0.4],
	# Bretter
	insel = [2.143, 2, 50, 0.25],
	konfetti = [2.069, 2, 50, 0.25],
	torte = [2.118, 2, 50, 0.25],
	# Kulissen der Minispiele
	wiese = [1.9355, 2, 42, 0.25],
	zelt = [1.7143, 2, 42, 0.25],
	hafen = [2.06925, 2, 34, 0.25],
	winter = [1.8182, 2, 42, 0.25],
	back = [1.3635, 2, 50, 0.25],
	neon = [2.1818, 2, 42, 0.25],
}
## Diese Kulissen haben keinen eigenen Song: Luft-Hockey schwebt im All, die Eisscholle in der Winterbucht, und im Keller ist es dunkel
const LIKE := {halle = "neon", keller = "neon", eis = "winter"}
## 2 = alles, 1 = ohne Musik, 0 = aus
var level := 2:
	set(v):
		level = v
		AudioServer.set_bus_mute(0, v == 0)
		var f := FileAccess.open(Buch.dir + "ton.txt", FileAccess.WRITE)
		if f:
			f.store_string(str(v))
		_music()
var _want := ""
var _on := ""
var _song: AudioStreamPlayer
var _rise: Tween
## Wo der Song des Bretts aufgehört hat: Nach dem Minispiel geht er dort weiter
var _left := {}

## Welches Stück läuft: ein Name aus SONGS, eine Kulisse oder leer für Ruhe
func song(key: String) -> void:
	key = LIKE.get(key, key)
	if not SONGS.has(key):
		key = ""
	if key != _want:
		_want = key
		_music()

## Beginn und Ende der Schleife in Sekunden
func _loop_of(key: String) -> Array:
	var q: Array = SONGS[key]
	return [(q[1] + 2) * q[0] + HOP, (q[2] + 2) * q[0] + HOP]

func stream(key: String) -> AudioStreamMP3:
	var m: AudioStreamMP3 = load("res://ton/%s.mp3" % key)
	m.loop = true
	m.loop_offset = _loop_of(key)[0]
	# Godot springt nach einer Zahl von Schlägen zurück: Hier ist alles bis dahin ein einziger
	m.beat_count = 1
	m.bpm = 60.0 / _loop_of(key)[1]
	return m

func _music() -> void:
	var key := _want if level == 2 else ""
	if key == _on:
		return
	var web := OS.has_feature("web")
	var was := _on
	_on = key
	if key in ["start", "lobby"]:
		_left.clear()
	var at: float = _left.get(key, 0.0)
	var stop := 0.0
	if web:
		# Im Browser spielt die Seite selbst (werkzeug/seite.html): Die Musik lädt dort erst nach dem Spiel und ruckelt nie.
		# Sie springt etwas früher: Je nach Browser liegt alles ein paar Hundertstel später in der Datei
		var args := [key]
		if key != "":
			args += [_loop_of(key)[0] - 0.05, _loop_of(key)[1] - 0.05, SONGS[key][3], at]
		var got: Variant = JavaScriptBridge.eval("window.musik ? musik(...%s) : 0" % JSON.stringify(args))
		stop = got if got is float else 0.0
	elif _song:
		if _rise:
			_rise.kill()
		var old := _song
		_song = null
		stop = old.get_playback_position()
		var tw := create_tween()
		tw.tween_property(old, "volume_db", -50.0, 0.5)
		tw.tween_callback(old.queue_free)
	if Brett.all().has(was):
		_left[was] = stop
	if not web and key != "":
		var loud := linear_to_db(SONGS[key][3])
		_song = AudioStreamPlayer.new()
		_song.stream = stream(key)
		_song.volume_db = loud
		add_child(_song)
		_song.play(at)
		if at > 0:
			_song.volume_db = -40
			_rise = create_tween()
			_rise.tween_property(_song, "volume_db", loud, 0.4)

func _ready() -> void:
	if not OS.has_feature("web"):
		_shaker.start(_shaking)
	seed(5)
	_s.hit = _make(0.16, func(t: float) -> float: return sin(TAU * (950.0 - 1800.0 * t) * t) * exp(-t * 55) * 0.7 + randf_range(-1, 1) * exp(-t * 260) * 0.8 + sin(TAU * 310 * t) * exp(-t * 34) * 0.45)
	_s.wall = _make(0.18, func(t: float) -> float: return sin(TAU * 520 * t) * exp(-t * 38) * 0.6 + sin(TAU * 1180 * t) * exp(-t * 70) * 0.35 + randf_range(-1, 1) * exp(-t * 300) * 0.4)
	_s.sail = _make(0.22, func(t: float) -> float: return sin(TAU * 240 * t) * exp(-t * 26) * 0.7 + sin(TAU * 655 * t) * exp(-t * 48) * 0.35)
	_s.shroom = _make(0.34, func(t: float) -> float: return sin(TAU * (210 * t + 620 * t * t) + 2.2 * sin(TAU * 26 * t)) * exp(-t * 9) * 0.75)
	_s.cup = _make(0.62, func(t: float) -> float:
		var v := 0.0
		for q: Array in [[0.0, 1.0, 760.0], [0.085, 0.75, 690.0], [0.15, 0.5, 730.0], [0.2, 0.36, 700.0], [0.24, 0.22, 715.0]]:
			var u: float = t - q[0]
			if u > 0:
				v += (sin(TAU * q[2] * u) * 0.6 + sin(TAU * 330 * u) * 0.5) * exp(-u * 30) * q[1]
		return v * 0.8)
	_s.splash = _make(0.75, func(t: float) -> float: return randf_range(-1, 1) * exp(-t * 7) * (0.35 + 0.25 * sin(TAU * 9 * t)) + sin(TAU * (260 - 180 * t) * t) * exp(-t * 14) * 0.5, 0.35)
	_s.tick = _make(0.03, func(t: float) -> float: return sin(TAU * 1500 * t) * exp(-t * 190) * 0.4)
	_s.tap = _make(0.09, func(t: float) -> float: return sin(TAU * (500 + 900 * t) * t) * exp(-t * 48) * 0.6)
	_s.grass = _make(0.2, func(t: float) -> float: return randf_range(-1, 1) * exp(-t * 26) * 0.6, 0.25)
	_s.win = _make(1.3, func(t: float) -> float:
		var v := 0.0
		for q: Array in [[0.0, 523.25], [0.11, 659.25], [0.22, 783.99], [0.35, 1046.5]]:
			var u: float = t - q[0]
			if u > 0:
				v += (sin(TAU * q[1] * u) + 0.35 * sin(TAU * q[1] * 2 * u) + 0.15 * sin(TAU * q[1] * 3 * u)) * exp(-u * 4.2) * minf(1.0, u * 200)
		return v * 0.28)
	_s.puck = _make(0.14, func(t: float) -> float: return sin(TAU * 1350 * t) * exp(-t * 60) * 0.55 + sin(TAU * 2740 * t) * exp(-t * 95) * 0.35 + randf_range(-1, 1) * exp(-t * 420) * 0.7)
	_s.rail = _make(0.16, func(t: float) -> float: return sin(TAU * 430 * t) * exp(-t * 42) * 0.6 + sin(TAU * 910 * t) * exp(-t * 80) * 0.3 + randf_range(-1, 1) * exp(-t * 380) * 0.4)
	_s.goal = _make(0.95, func(t: float) -> float: return (sin(TAU * 392 * t) + sin(TAU * 494 * t) + sin(TAU * 588 * t) + 0.4 * sin(TAU * 784 * t)) * minf(1.0, t * 60) * exp(-t * 3.2) * 0.24 * (0.75 + 0.25 * sin(TAU * 14 * t)))
	_s.whoosh = _make(0.32, func(t: float) -> float: return randf_range(-1, 1) * sin(PI * minf(1.0, t / 0.32)) ** 2 * 0.9, 0.16)
	_s.shove = _make(0.3, func(t: float) -> float: return sin(TAU * (190 - 260 * t) * t) * exp(-t * 14) * 0.9 + randf_range(-1, 1) * exp(-t * 22) * 0.35, 0.5)
	_s.bump = _make(0.14, func(t: float) -> float: return sin(TAU * (260 - 400 * t) * t) * exp(-t * 32) * 0.8 + randf_range(-1, 1) * exp(-t * 160) * 0.3)
	_s.crack = _make(0.55, func(t: float) -> float: return randf_range(-1, 1) * (exp(-t * 30) + 0.7 * exp(-absf(t - 0.09) * 60) + 0.5 * exp(-absf(t - 0.2) * 50)) * 0.8 + sin(TAU * (120 - 70 * t) * t) * exp(-t * 9) * 0.6, 0.55)
	_s.chain = _make(0.6, func(t: float) -> float:
		var v := 0.0
		for q: Array in [[0.0, 2300.0], [0.03, 3150.0], [0.07, 2720.0], [0.12, 3600.0], [0.18, 2480.0]]:
			var u: float = t - q[0]
			if u > 0:
				v += (sin(TAU * q[1] * u) + 0.5 * sin(TAU * q[1] * 1.51 * u)) * exp(-u * 17)
		return v * 0.24)
	_s.count = _make(0.16, func(t: float) -> float: return sin(TAU * 620 * t) * exp(-t * 18) * 0.5)
	_s.go = _make(0.4, func(t: float) -> float: return (sin(TAU * 930 * t) + 0.4 * sin(TAU * 1860 * t)) * exp(-t * 9) * 0.45)
	# Brett: Würfel klappert, springt auf den Kopf und liegt; Münzen, Items, Pokal, Hummel, Streiche
	_s.rattle = _make(0.05, func(t: float) -> float: return (sin(TAU * 480 * t) + 0.5 * sin(TAU * 1270 * t)) * exp(-t * 90) * 0.4 + randf_range(-1, 1) * exp(-t * 300) * 0.35)
	_s.bonk = _make(0.2, func(t: float) -> float: return sin(TAU * (290 + 420 * t) * t) * exp(-t * 22) * 0.75 + sin(TAU * 120 * t) * exp(-t * 34) * 0.4)
	_s.settle = _tune([[0.0, 440.0], [0.07, 660.0]], 0.4, 9.0)
	_s.step = _make(0.09, func(t: float) -> float: return sin(TAU * (330 + 700 * t) * t) * exp(-t * 46) * 0.6 + randf_range(-1, 1) * exp(-t * 240) * 0.15)
	_s.plus = _tune([[0.0, 880.0], [0.08, 1210.0]], 0.4, 11.0)
	_s.minus = _make(0.42, func(t: float) -> float: return sin(TAU * (300 * t - 190 * t * t)) * exp(-t * 6) * 0.45 + sin(TAU * (450 * t - 285 * t * t)) * exp(-t * 9) * 0.2)
	_s.item = _tune([[0.0, 600.0], [0.07, 800.0], [0.14, 1000.0]], 0.45, 12.0)
	_s.trophy = _tune([[0.0, 523.0], [0.12, 659.0], [0.24, 784.0], [0.36, 1046.0]], 1.1, 5.0)
	_s.turn = _tune([[0.0, 523.0], [0.1, 783.0]], 0.4, 10.0)
	_s.hum = _make(0.6, func(t: float) -> float: return (sin(TAU * 158 * t + 1.6 * sin(TAU * 22 * t)) + 0.4 * sin(TAU * 316 * t)) * sin(PI * minf(1.0, t / 0.6)) * 0.4)
	_s.pups = _make(0.85, func(t: float) -> float: return signf(sin(TAU * (150 * t - 45 * t * t))) * (0.55 + 0.45 * sin(TAU * 17 * t)) * exp(-t * 2.2) * minf(1.0, (0.85 - t) * 8) * 0.4, 0.4)
	_s.gum = _make(0.45, func(t: float) -> float: return sin(TAU * (210 * t + 330 * t * t)) * minf(1.0, t * 9) * exp(-maxf(0.0, t - 0.3) * 60) * 0.55 + (sin(TAU * 700 * t) * exp(-(t - 0.33) * 50) * 0.7 if t > 0.33 else 0.0))
	_s.good = _tune([[0.0, 1046.0]], 0.2, 16.0)
	_s.bad = _make(0.24, func(t: float) -> float: return sin(TAU * (190 - 160 * t) * t) * exp(-t * 11) * 0.7)
	_s.thud = _make(0.24, func(t: float) -> float: return (sin(TAU * (150 - 120 * t) * t) + 0.6 * sin(TAU * 88 * t)) * exp(-t * 17) * 0.6)
	_s.boom = _make(0.8, func(t: float) -> float: return randf_range(-1, 1) * exp(-t * 7) * 0.7 + sin(TAU * (90 - 45 * t) * t) * exp(-t * 6) * 0.9, 0.3)
	# Trommelwirbel, wird alle halbe Sekunde neu angestoßen
	_s.wirbel = _make(0.6, func(t: float) -> float:
		var u := fmod(t, 0.05)
		return (randf_range(-1, 1) * exp(-u * 75) * (1.0 if int(t / 0.05) % 2 else 0.8) + sin(TAU * 185 * u) * exp(-u * 60) * 0.5) * minf(1.0, minf(t, 0.6 - t) * 10) * 0.8, 0.6)
	# Mister Konfetti brabbelt: ein kurzer Laut je Silbe
	for v in 3:
		var f := [300.0, 390.0, 500.0][v] as float
		_s["babble%d" % v] = _make(0.085, func(t: float) -> float: return (sin(TAU * (f * t + 300 * t * t * (1 if v % 2 else -1))) + 0.3 * sin(TAU * f * 2.02 * t)) * sin(PI * minf(1.0, t / 0.085)) * 0.4)
	for k in 3:
		var f0 := 2600.0 + k * 420
		_s["bird%d" % k] = _make(0.16 * (2 + k), func(t: float) -> float:
			var u := fmod(t, 0.16)
			return sin(TAU * (f0 * u + 2600 * u * u * (1 if k % 2 else -1))) * sin(PI * minf(1.0, u / 0.11)) * 0.5 * (1.0 if u < 0.11 else 0.0))
	for k in 14:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_pool.append(p)
	_roll = _loop(1.6, 0.10)
	_wind = _loop(4.0, 0.012)
	# Nur die Klänge sollen immer gleich sein, die Partien nicht
	randomize()
	# Erst wenn auch das Buch seinen Ordner kennt
	(func() -> void:
		var kept := FileAccess.get_file_as_string(Buch.dir + "ton.txt") if FileAccess.file_exists(Buch.dir + "ton.txt") else ""
		if kept in ["0", "1"]:
			level = int(kept)).call_deferred()
	_wind.volume_db = -20
	_wind.play()

func _make(dur: float, f: Callable, soft := 1.0) -> AudioStreamWAV:
	var n := int(dur * RATE)
	var b := PackedByteArray()
	b.resize(n * 2)
	var last := 0.0
	for i in n:
		last += (f.call(i / float(RATE)) - last) * soft
		b.encode_s16(i * 2, int(clampf(last * (1.0 if soft >= 1.0 else 1.8), -1, 1) * 30000 * minf(1.0, (n - i) / 300.0)))
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	w.data = b
	return w

## Kleine Tonfolge: [Beginn, Tonhöhe]
func _tune(notes: Array, dur: float, fade: float) -> AudioStreamWAV:
	return _make(dur, func(t: float) -> float:
		var v := 0.0
		for q: Array in notes:
			var u: float = t - q[0]
			if u > 0:
				v += (sin(TAU * q[1] * u) + 0.3 * sin(TAU * q[1] * 2 * u) + 0.12 * sin(TAU * q[1] * 3 * u)) * exp(-u * fade) * minf(1.0, u * 200)
		return v * 0.34)

func _loop(dur: float, soft: float) -> AudioStreamPlayer:
	var n := int(dur * RATE)
	var v := PackedFloat32Array()
	v.resize(n)
	var a := 0.0
	var c := 0.0
	for i in n:
		a += (randf_range(-1, 1) - a) * soft
		c += (a - c) * soft * 2.0
		v[i] = c
	# Anfang und Ende überblenden, damit man die Naht nicht hört
	var m := n / 8
	var len_ := n - m
	var peak := 0.001
	for i in m:
		v[i] = lerpf(v[len_ + i], v[i], i / float(m))
	for i in len_:
		peak = maxf(peak, absf(v[i]))
	var b := PackedByteArray()
	b.resize(len_ * 2)
	for i in len_:
		b.encode_s16(i * 2, int(v[i] / peak * 24000))
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	w.data = b
	w.loop_mode = AudioStreamWAV.LOOP_FORWARD
	w.loop_end = len_
	var p := AudioStreamPlayer.new()
	p.stream = w
	add_child(p)
	return p

## Die Fanfare zum Schluss: nur, wenn sie nicht gerade eben schon kam. Der große Moment im Spiel und das Ergebnis danach melden sie beide
var _won := -INF
func fanfare(vol := 1.0) -> void:
	if Time.get_ticks_msec() / 1000.0 - _won > 7.0:
		play("win", vol)

func play(key: String, vol := 1.0, pitch := 1.0) -> void:
	if key == "win":
		_won = Time.get_ticks_msec() / 1000.0
	var p := _pool[_next]
	_next = (_next + 1) % _pool.size()
	p.stream = _s[key]
	p.volume_db = linear_to_db(clampf(vol, 0.02, 1.0))
	p.pitch_scale = pitch
	var t := Time.get_ticks_usec()
	p.play()
	Meter.took("Klang", t)
	Meter.heard(key)

## Manche Handys brauchen für jedes Vibrieren bis zu 100 ms. Deshalb läuft es nebenher, sonst stünde so lange das Spiel.
## Kommt inzwischen mehr dazu, zählt nur das Kräftigste davon
func buzz(ms: int, strength := 0.5) -> void:
	if not _shaker.is_started():
		# Im Browser gibt es kein Nebenher, dort geht es schnell
		vibrate.call(ms, clampf(strength, 0.05, 1.0))
		return
	_shake_lock.lock()
	if ms * strength > _shake.x * _shake.y:
		_shake = Vector2(ms, strength)
	_shake_lock.unlock()
	_shake_go.post()

var _shake := Vector2.ZERO
var _shake_lock := Mutex.new()
var _shake_go := Semaphore.new()
var _shaker := Thread.new()
var _bye := false

func _shaking() -> void:
	while true:
		_shake_go.wait()
		_shake_lock.lock()
		var q := _shake
		_shake = Vector2.ZERO
		var stop := _bye
		_shake_lock.unlock()
		if stop:
			return
		if q.x > 0:
			vibrate.call(int(q.x), clampf(q.y, 0.05, 1.0))

## Die Prüfung stellt hier ein langsames Handy nach
var vibrate := func(ms: int, strength: float) -> void: Input.vibrate_handheld(ms, strength)

func _exit_tree() -> void:
	_shake_lock.lock()
	_bye = true
	_shake_lock.unlock()
	_shake_go.post()
	if _shaker.is_started():
		_shaker.wait_to_finish()

## Rollgeräusch: lauter und heller mit dem Tempo
func roll(speed: float, on: bool) -> void:
	var want := clampf(speed / 6.0, 0.0, 1.0) * 0.5 if on else 0.0
	if want > 0.004:
		if not _roll.playing:
			_roll.play()
		_roll.volume_db = linear_to_db(want)
		_roll.pitch_scale = 0.7 + speed * 0.10
	elif _roll.playing:
		_roll.stop()

func _process(dt: float) -> void:
	if not nature:
		return
	_bird -= dt
	if _bird < 0:
		_bird = randf_range(2.5, 7.0)
		_chirp()

func _chirp() -> void:
	play("bird%d" % (randi() % 3), randf_range(0.03, 0.09), randf_range(0.9, 1.15))
