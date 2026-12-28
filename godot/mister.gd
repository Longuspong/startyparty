class_name Mister
extends TextureRect
## Mister Konfetti auf der Oberfläche: eine kleine 3D-Bühne mit durchsichtigem Hintergrund. Er schwebt, atmet, blinzelt,
## bewegt beim Reden den Mund und verliert dabei Konfetti. Füße hat er keine, und je Hand höchstens einen Finger oben.
## Launen: happy, talk, wink, wow, sad, sly, laugh, sleepy. Haltungen: siehe POSE.

const CY := 0.86
const RY := 0.68
## Sekunden je Buchstabe
const TEMPO := 0.03
## Handschuh: Ort, Drehung, Handform
const POSE := {
	hello = {l = [Vector3(-0.96, 0.56, 0.3), 0.3, "fist"], r = [Vector3(1.04, 1.3, 0.3), -0.05, "thumb"], lean = 0.0},
	show = {l = [Vector3(-1.02, 1.12, 0.35), 0.75, "index"], r = [Vector3(0.92, 0.52, 0.35), -0.3, "fist"], lean = 0.08},
	point = {l = [Vector3(-0.92, 0.5, 0.4), 0.2, "fist"], r = [Vector3(0.98, 1.02, 0.4), -1.1, "index"], lean = -0.06},
	mic = {l = [Vector3(-1.02, 0.92, 0.3), 0.2, "index"], r = [Vector3(0.56, 0.36, 0.95), -0.15, "fist"], lean = 0.0},
	shrug = {l = [Vector3(-1.08, 0.8, 0.25), 1.1, "fist"], r = [Vector3(1.08, 0.8, 0.25), -1.1, "fist"], lean = 0.0},
	cheer = {l = [Vector3(-1.0, 1.5, 0.2), 0.05, "thumb"], r = [Vector3(1.0, 1.5, 0.2), -0.05, "thumb"], lean = 0.0},
	hat = {l = [Vector3(-0.66, 0.5, 1.0), 0.5, "fist"], r = [Vector3(0.66, 0.5, 1.0), -0.5, "fist"], lean = 0.0},
	rest = {l = [Vector3(-0.9, 0.38, 0.3), 0.15, "fist"], r = [Vector3(0.9, 0.38, 0.3), -0.15, "fist"], lean = 0.0},
}

static var _texts := {}
## In dieser Partie schon gesagt
static var _used := {}
## viel, wenig oder stumm
static var talk := "":
	get:
		if talk == "":
			talk = FileAccess.get_file_as_string(Buch.dir + "redet.txt") if FileAccess.file_exists(Buch.dir + "redet.txt") else "viel"
		return talk
static func set_talk(v: String) -> void:
	talk = v
	var f := FileAccess.open(Buch.dir + "redet.txt", FileAccess.WRITE)
	if f:
		f.store_string(v)

var mood := "happy"
var pose := "hello"
var talking := false
## Mit dem Rücken zu uns, den Hut vor dem Bauch und darin wühlen: siehe seiten/hutzug.gd
var away := false
var hat_off := false
var dig := false
var _yaw := 0.0
var _off := 0.0
var _hat_home := Vector3()
var _cam: Camera3D
var _fig: Node3D
var _body: Node3D
var _faces := {}
var _hat: Node3D
var _micro: Node3D
var _hands := {}
var _bits: Array[Dictionary] = []
var _view := SubViewport.new()
var _t := 0.0
var _blink := 2.0
var _hop := 1.0
var _hat_y := 0.0
var _shed := 0.0
var _skip := false
# Reden
var _label: Label
var _text := ""
var _said := 0
var _next := 0.0
var _then := Callable()

func _init(size_: Vector2) -> void:
	custom_minimum_size = size_
	expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	stretch_mode = TextureRect.STRETCH_SCALE
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_view.transparent_bg = true
	_view.own_world_3d = true
	_view.msaa_3d = Viewport.MSAA_2X
	_view.positional_shadow_atlas_size = 0
	add_child(_view)
	texture = _view.get_texture()
	resized.connect(_fit)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0, 0, 0, 0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("f0e8ea")
	env.ambient_light_energy = 0.62
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var cam := Camera3D.new()
	cam.environment = env
	cam.fov = 26
	cam.near = 1
	cam.far = 20
	_view.add_child(cam)
	_cam = cam
	cam.look_at_from_position(Vector3(0, 1.35, 7.1), Vector3(0, 1.18, 0))
	for q: Array in [[Vector3(-3, 5, 6), Color("fff3dc"), 0.95], [Vector3(4, 3, -4), Color("cfe0ff"), 0.5]]:
		var l := DirectionalLight3D.new()
		l.light_color = q[1]
		l.light_energy = q[2]
		_view.add_child(l)
		l.look_at_from_position(q[0], Vector3.ZERO)
	_fig = Welt.piece("konfetti")
	_view.add_child(_fig)
	_body = _fig.get_node("koerper")
	_hat = _body.get_node("hut")
	_hat_home = _hat.position
	_micro = _fig.get_node("micro")
	for m: String in ["happy", "talk", "wink", "wow", "sad", "sly", "laugh", "sleepy"]:
		var g: Node3D = _body.get_node("gesicht_" + m)
		_faces[m] = {g = g, open = g.get_node_or_null("offen"), shut = g.get_node_or_null("zu"), mouth = g.get_node("mund"), pupils = g.get_node_or_null("offen/pupillen")}
		g.visible = m == mood
	for s: String in ["l", "r"]:
		var g: Node3D = _fig.get_node("hand_" + s)
		var now_: Array = POSE[pose][s]
		g.position = now_[0]
		for q: String in ["fist", "index", "thumb"]:
			(g.get_node(q) as Node3D).visible = q == now_[2]
		_hands[s] = {g = g, now = now_[2], pop = 1.0, a = now_[1]}
	for i in 6:
		var o: Node3D = _fig.get_node("schnipsel%d" % i)
		o.visible = false
		_bits.append({o = o, v = Vector3(), life = 0.0, spin = 3 + randf() * 6})

## Zum Prüfen: nicht zeichnen
static var still := false

## So viele Bildpunkte, wie der Bildschirm dort wirklich hat
func _fit() -> void:
	if is_inside_tree() and size.x >= 1:
		var k := get_viewport().get_screen_transform().get_scale().x
		_view.size = Vector2i((size * clampf(k, 0.5, 2.0)).ceil())

func _enter_tree() -> void:
	_fit.call_deferred()

func set_mood(m: String, p := "") -> void:
	if m == mood and (p == "" or p == pose):
		return
	mood = m
	if p != "":
		pose = p
	hop()

## Wo ein Punkt der Figur auf der Oberfläche liegt
func spot(p: Vector3) -> Vector2:
	return _cam.unproject_position(p) / Vector2(_view.size) * size

func hop() -> void:
	_hop = 0.0

func _process(dt: float) -> void:
	_talk()
	if still or not is_visible_in_tree():
		_view.render_target_update_mode = SubViewport.UPDATE_DISABLED
		return
	# Klein neben dem Brett reicht die halbe Bildrate
	_skip = not _skip and custom_minimum_size.y < 260
	_view.render_target_update_mode = SubViewport.UPDATE_DISABLED if _skip else SubViewport.UPDATE_ALWAYS
	dt = minf(dt, 0.06)
	_t += dt
	var t := _t
	for m: String in _faces:
		_faces[m].g.visible = m == mood
	var f: Dictionary = _faces[mood]
	# Redet: Silben statt gleichmäßigem Auf und Zu
	var syl := absf(sin(t * 13)) * (0.55 + 0.45 * sin(t * 5.3 + 1))
	var wide := mood in ["sad", "sly", "sleepy"]
	f.mouth.scale = Vector3(1 + syl * 0.15 if wide and talking else 1.0, (1 + syl * 1.2 if wide else 0.3 + syl * 0.95) if talking else 1.0, 1)
	if t > _blink + 0.14:
		_blink = t + 1.8 + randf() * 3.2
	var shut := t > _blink
	if f.open:
		f.open.visible = not shut
	if f.shut:
		f.shut.visible = shut
	if f.pupils:
		f.pupils.position = Vector3(sin(t * 0.7) * 0.02, sin(t * 0.43 + 2) * 0.012, 0)
	# Atmen, wippen, hüpfen (mit Quetschen beim Landen)
	_hop = minf(1, _hop + dt / 0.5)
	var h := _hop
	var jump := sin(minf(1, h / 0.7) * PI) * 0.28 if h < 1 else 0.0
	var land := sin((h - 0.7) / 0.3 * PI) * 0.1 if h > 0.7 and h < 1 else 0.0
	var laugh := absf(sin(t * 9)) * 0.05 if mood == "laugh" else 0.0
	var breath := sin(t * 2.2) * 0.012
	_fig.position.y = jump + sin(t * 1.7) * 0.045
	_body.scale = Vector3(1 - breath + land, 1 + breath - land + laugh * 0.4, 1 - breath + land)
	_body.position.y = 0.07 + laugh
	_body.rotation.z = lerpf(_body.rotation.z, POSE[pose].lean + sin(t * 1.4) * 0.025 + (sin(t * 6) * 0.03 if talking else 0.0), minf(1, dt * 8))
	_hat_y = lerpf(_hat_y, 0.32 + sin(t * 7) * 0.03 if mood == "wow" else jump * 0.35, minf(1, dt * 12))
	_hat.position = _hat_home
	_hat.position.y = CY + RY * 1.04 + _hat_y
	_hat.rotation = Vector3(0, 0, -0.2 + (sin(t * 6) * 0.08 if mood == "wow" else sin(t * 1.4 + 0.5) * 0.02))
	# Vom Kopf im Bogen nach vorn, mit der Öffnung nach oben
	_off = move_toward(_off, 1.0 if hat_off else 0.0, dt / 0.35)
	if _off > 0:
		var o := smoothstep(0.0, 1.0, _off)
		_hat.position = _hat.position.lerp(Vector3(0, 0.62, 1.12), o) + Vector3(0, sin(o * PI) * 0.55, sin(o * PI) * 0.35)
		_hat.rotation = _hat.rotation.lerp(Vector3(PI, 0, 0), o)
	_yaw = move_toward(_yaw, PI if away else 0.0, dt * PI / 0.42)
	_fig.rotation.y = smoothstep(0.0, PI, _yaw) * PI
	if dig:
		_body.rotation.z += sin(t * 17) * 0.07
		_body.position.y += absf(sin(t * 11)) * 0.06
		_hat.rotation.z += sin(t * 23) * 0.14
	_fig.position.x = sin(t * 9) * 0.05 if dig else lerpf(_fig.position.x, 0, minf(1, dt * 9))
	for k: String in _hands:
		var want: Array = POSE[pose][k]
		var s := -1.0 if k == "l" else 1.0
		var hd: Dictionary = _hands[k]
		if hd.now != want[2]:
			hd.g.get_node(hd.now).visible = false
			hd.g.get_node(want[2]).visible = true
			hd.now = want[2]
			hd.pop = 0.0
		hd.pop = minf(1, hd.pop + dt * 5)
		var e := minf(1, dt * 9)
		var gest := 0.07 if talking else 0.025
		var wave := sin(t * 5) * 0.14 if pose == "hello" and k == "r" else sin(t * 8 + s) * 0.14 if pose == "cheer" else 0.0
		hd.g.position = hd.g.position.lerp(want[0] + Vector3(sin(t * 3.1 + s) * gest * 0.6, jump * 0.4 + sin(t * 3.7 + s * 1.3) * gest, 0), e)
		hd.a = lerpf(hd.a, want[1] + wave, e)
		var sz: float = 1.12 * (1 + sin(hd.pop * PI) * 0.18)
		hd.g.basis = Basis(Vector3.BACK, hd.a) * Basis.from_scale(Vector3(sz * s, sz, sz))
	_micro.visible = pose == "mic"
	_micro.position = _hands.r.g.position + Vector3(-0.03, 0.12, 0.12)
	# Er verliert beim Reden, Lachen und Hüpfen ein paar Schnipsel
	_shed -= dt * (14.0 if h < 1 else 5.0 if mood == "laugh" else 2.0 if talking else 0.35)
	if _shed < 0:
		_shed = 0.6 + randf() * 0.5
		for b in _bits:
			if b.life <= 0:
				var an := randf() * TAU
				b.life = 1.5
				b.o.visible = true
				b.o.position = Vector3(cos(an) * 0.75, CY + 0.2 + randf() * 0.6, sin(an) * 0.5 + 0.2)
				b.v = Vector3(cos(an) * 0.5, 0.9 + randf() * 0.6, 0.2)
				break
	for b in _bits:
		if b.life <= 0:
			continue
		b.life -= dt
		b.v.y -= dt * 3
		b.v *= exp(-dt * 1.6)
		b.o.position += b.v * dt + Vector3(sin(t * 5 + b.spin) * dt * 0.25, 0, 0)
		b.o.basis = Basis.from_euler(Vector3(t * b.spin, t * b.spin * 0.7, 0)).scaled(Vector3.ONE * clampf(b.life * 3, 0.01, 1))
		b.o.visible = b.life > 0

# ---------- Reden ----------

## Schreibt den Text Buchstabe für Buchstabe, dazu Gebrabbel. Der Platz ist von Anfang an da, damit nichts springt
func say(l: Label, text: String, then := Callable()) -> void:
	_label = l
	_text = text
	_said = 0
	_next = 0.0
	_then = then
	l.text = text
	# Umbrechen wie mit dem ganzen Satz, sonst wächst die Blase mitten im Reden um eine Zeile
	l.visible_characters_behavior = TextServer.VC_CHARS_AFTER_SHAPING
	l.visible_characters = 0
	talking = true

## Redet er noch, steht der Text sofort ganz da
func finish() -> bool:
	if _label == null:
		return false
	if is_instance_valid(_label):
		_label.visible_characters = -1
	_label = null
	talking = false
	if _then.is_valid():
		_then.call()
	return true

func hush() -> void:
	_label = null
	talking = false

func _talk() -> void:
	if _label == null:
		return
	if not is_instance_valid(_label):
		hush()
		return
	_next += get_process_delta_time()
	var n := mini(int(_next / TEMPO), _text.length())
	while _said < n:
		var ch := _text[_said]
		_said += 1
		var letter := ch.to_upper() != ch.to_lower() or ch.is_valid_int()
		talking = letter or ch == " "
		if letter and _said % 3 == 1 and talk != "stumm":
			Sfx.play("babble%d" % (ch.unicode_at(0) % 3), 0.35, 0.9 + (ch.unicode_at(0) % 7) * 0.05)
	_label.visible_characters = _said
	if _said >= _text.length():
		finish()

# ---------- Drehbuch (regeln/texte.json) ----------

static func texts() -> Dictionary:
	if not _texts.size():
		_texts = (load("res://regeln/texte.json") as JSON).data
	return _texts

static func reset() -> void:
	_used.clear()

static func rare(o: String) -> bool:
	return o in texts().rare

## Zufälliger Satz für eine Ansage, auf allen Geräten derselbe
static func one(o: String, sd: int) -> String:
	var t: Array = texts().lines[o].t
	return t[absi(sd) % t.size()]

## Einer, der in dieser Partie noch nicht dran war. Leer: keiner passt
static func pick(o: String, sd: int, name_ := "") -> Dictionary:
	var l: Dictionary = texts().lines[o]
	var ok := range(l.t.size()).filter(func(i: int) -> bool: return name_ != "" or not l.t[i].contains("{n}"))
	if not ok.size():
		return {}
	var fresh := ok.filter(func(i: int) -> bool: return not _used.has(o + str(i)))
	if not fresh.size():
		for i: int in ok:
			_used.erase(o + str(i))
		fresh = ok
	var i: int = fresh[absi(hash(sd * 31 + 7)) % fresh.size()]
	_used[o + str(i)] = true
	return {text = l.t[i].replace("{n}", name_), mood = l.mood, pose = l.get("pose", "hello")}

static func quip(game: String, sd: int) -> String:
	var l: Array = texts().quips.get(game, ["Viel Spaß! Ich schaue zu."])
	return l[absi(sd) % l.size()]
