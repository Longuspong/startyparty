class_name Game
extends Node3D
## Grundlage für jedes Spiel: Uhr, Figuren, Blitze und Bänder. main ist der Rahmen mit Kamera und Anzeige.

var main: Node3D
var ids: Array = []
var me := 1
var host := false
## Spielt man selbst, oder schaut man nur zu (Fernseher, Gäste)?
var plays := true
## Hier läuft beim Spielen keine Musik
var silent := false
## Fenster beim Zuschauen: nur die Runde dieses Spielers zeigen
var watch := 0
var figs := {}
## Namensschilder aus tag()
var signs := {}
var closing := -1.0
var time := 0.0
## Gleiche Teile, die zusammen gezeichnet werden (gather)
var flock: Schwarm

## Aufbauen, sobald die Regeln zu sehen sind. Gespielt wird erst, wenn alle „Bereit“ getippt haben
func build() -> void:
	pass
## Während 3, 2, 1 kurz oben zu lesen: wer man ist, nicht die Regeln. Beim „Los!“ ist es weg
func role() -> String:
	return ""
## t = Sekunden seit dem Start, davor negativ
func frame(_dt: float, _t: float) -> void:
	pass
func touch(_i: int, _at: Vector2, _down: bool, _t: float) -> void:
	pass
func drag(_i: int, _at: Vector2, _t: float) -> void:
	pass
func heard(_id: int, _what: String, _d: Array) -> void:
	pass
func stated(_id: int, _t: float, _d: Array) -> void:
	pass
## Kamera passend zum Bildschirm
func look(_snap: bool) -> void:
	pass
func points() -> Dictionary:
	return {}
## Schon ausgeschieden? Dann wird der Kopf oben blass
func gone_out(_id: int) -> bool:
	return false
func seconds_left(_t: float) -> float:
	return -1.0
## Nach jedem Bild, wenn alles an seinem Platz ist
func gathered() -> void:
	if flock:
		flock.frame()
## Zahlen für den Bericht
func extra() -> String:
	return ""

## Jeden Effekt einmal winzig zeigen, solange noch die Regeln zu sehen sind. Das Handy lädt ihn sonst erst beim ersten Tor,
## und dann steht das Bild bis zu einer halben Sekunde
func warm(at: Vector3) -> void:
	# Das erste Bild nach dem Aufbau dauert lang, danach wäre alles schon wieder abgelaufen
	for k in 3:
		await get_tree().process_frame
	# Auch die jubelnden Figuren einmal zeigen, sonst sieht das Handy sie erst mitten im Spiel zum ersten Mal
	for id: int in figs:
		figs[id].set_meta("joy", 0.4)
	burst(at, [Color.WHITE], 2, 0.01, 0.002, 0.0, 34.0, 3.0)
	pulse(at, Color(1, 1, 1, 0.02), 0.002, 3.0)
	pop(at, "0", Color(1, 1, 1, 0.02), 0.00001)
	var band := Kit.Ribbon.new(Color(1, 1, 1, 0.02), 0.002, 4)
	add_child(band)
	for k in 4:
		band.push(at + Vector3(k * 0.01, 0, 0))
	if flock:
		flock.warm = true
	var ball := Kit.ball(0.002, 8)
	var bits: Array[Node3D] = [band]
	for top: bool in [false, true]:
		bits.append(Kit.add(self, ball, Kit.glow(Color(1, 1, 1, 0.02), false, top), at))
	# Gezeichnete Oberfläche (Zielhilfe, Anzeigen) braucht eigene Programme
	var brush: Pinsel = null if main.small else Pinsel.new()
	if brush:
		overlay(brush)
		var pane := ColorRect.new()
		pane.material = Ergebnis.glas()
		pane.size = Vector2(2, 2)
		pane.mouse_filter = Control.MOUSE_FILTER_IGNORE
		brush.add_child(pane)
	# Nach Bildern aufräumen, nicht nach Zeit: Auf langsamen Handys wäre sonst noch gar nichts gezeichnet
	for k in 12:
		await get_tree().process_frame
	for b in bits:
		if is_instance_valid(b):
			b.queue_free()
	if brush:
		brush.queue_free()
	if flock:
		flock.warm = false

## Von allem, womit Control._draw() malen kann, ein kaum sichtbarer Punkt
class Pinsel extends Control:
	func _draw() -> void:
		var c := Color(1, 1, 1, 0.01)
		var p := Vector2(30, 30)
		var three := PackedVector2Array([p, p + Vector2(3, 0), p + Vector2(0, 3)])
		for soft: bool in [false, true]:
			draw_line(p, p + Vector2(3, 3), c, 2, soft)
			draw_arc(p, 3, 0, TAU, 8, c, 2, soft)
			draw_polyline(three, c, 2, soft)
			draw_circle(p, 3, c, true, -1.0, soft)
			draw_circle(p, 3, c, false, 1.0, soft)
			draw_rect(Rect2(p, Vector2(3, 3)), c, false, 1, soft)
		draw_rect(Rect2(p, Vector2(3, 3)), c)
		draw_colored_polygon(three, c)
		draw_polygon(three, PackedColorArray([c, c, c]))
		draw_string(Ui.head, p, "0", HORIZONTAL_ALIGNMENT_LEFT, -1, 8, c)
		draw_string_outline(Ui.head, p, "0", HORIZONTAL_ALIGNMENT_LEFT, -1, 8, 4, c)

## Ein Teil von vielen gleichen: wird mit den anderen in einem Rutsch gezeichnet statt einzeln, sonst ändert sich nichts
func gather(p: MeshInstance3D) -> MeshInstance3D:
	if not flock:
		flock = Schwarm.new()
		add_child(flock)
	return flock.take(p)

func tint(id: int) -> Color:
	return Kit.COLORS[Net.players[id].char] if Net.players.has(id) else Color.GRAY

func fig(id: int, size: float) -> Node3D:
	var f := Node3D.new()
	add_child(f)
	var kind: String = Net.animal(id)[0]
	for act: String in ["idle", "cheer"]:
		var m := Kit.figure("%s_%s" % [kind, act])
		m.scale = Vector3.ONE * size
		m.name = act
		m.visible = act == "idle"
		f.add_child(m)
	f.set_meta("joy", 0.0)
	f.set_meta("off", figs.size() * 1.3)
	f.set_meta("id", id)
	figs[id] = f
	return f

## Atmen, und beim Jubeln hüpfen. Gibt die Höhe zurück, much = wie hoch.
## Was die Figur trägt oder was über ihr schwebt, muss mit: Das Namensschild geht von allein mit
func breathe(f: Node3D, dt: float, much := 1.0) -> float:
	var joy: float = maxf(0.0, float(f.get_meta("joy")) - dt)
	f.set_meta("joy", joy)
	var t: float = time + f.get_meta("off")
	f.get_node("idle").visible = joy <= 0
	f.get_node("cheer").visible = joy > 0
	var sq := 1.0 + (0.10 * sin(t * 14.0) if joy > 0 else 0.022 * sin(t * 2.4))
	f.scale = Vector3(1.0 / sqrt(sq), sq, 1.0 / sqrt(sq))
	var hop := absf(sin(t * 7.0)) * 0.42 * much if joy > 0 else 0.0
	_lift(signs.get(f.get_meta("id", 0)), f, hop)
	return hop

## Schild über dem Kopf mit hochnehmen, sonst springt die Figur hinein
func _lift(l: Label3D, f: Node3D, hop: float) -> void:
	if not l or (hop == 0.0 and l.offset.y == 0.0) or f.is_ancestor_of(l):
		return
	# Schilder unter den Füßen bleiben, wo sie sind. Von oben gesehen geht es weniger hoch
	var over := l.global_position.y > f.global_position.y + 0.6
	l.offset.y = hop / l.pixel_size * absf(main.cam.global_basis.y.y) if over else 0.0

## Freut sich, solange das jedes Bild gerufen wird
func cheer(f: Node3D) -> void:
	f.set_meta("joy", maxf(0.1, f.get_meta("joy")))

func name_tag(text: String, size := 0.0035) -> Label3D:
	var l := Label3D.new()
	l.text = text
	l.font = Ui.head
	l.font_size = 64
	l.outline_size = 18
	l.outline_modulate = Kit.INK
	l.pixel_size = size
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	add_child(l)
	return l

## Kurzer Ring, der sich öffnet. Mit up steht er aufrecht, für Spiele von der Seite
func pulse(at: Vector3, c: Color, r: float, sec := 0.35, thick := 0.06, up := false) -> void:
	var m := Kit.glow(c)
	var g := Kit.ring(1.0, thick, m)
	g.position = at
	g.scale = Vector3(0.2, 0.3, 0.2)
	g.rotation.x = PI / 2 if up else 0.0
	add_child(g)
	var t := create_tween().set_parallel()
	t.tween_property(g, "scale", Vector3(r, 0.3, r), sec).set_trans(Tween.TRANS_QUART).set_ease(Tween.EASE_OUT)
	t.tween_property(m, "albedo_color:a", 0.0, sec).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	t.chain().tween_callback(g.queue_free)

## Text, der hochsteigt
func pop(at: Vector3, text: String, c: Color, size := 0.006) -> void:
	var l := name_tag(text, size)
	l.modulate = c
	l.position = at
	l.scale = Vector3.ONE * 0.3
	var t := create_tween()
	t.tween_property(l, "scale", Vector3.ONE, 0.18).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.parallel().tween_property(l, "position:y", at.y + 0.5, 1.1)
	t.tween_property(l, "modulate:a", 0.0, 0.2)
	t.parallel().tween_property(l, "outline_modulate:a", 0.0, 0.2)
	t.tween_callback(l.queue_free)

## Schnipsel: Konfetti, Schnee, Funken
func burst(at: Vector3, colors: Array, n: int, force: float, size := 0.09, fall := 6.0, spread := 34.0, sec := 2.2, dir := Vector3.UP) -> void:
	var p := CPUParticles3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(size, size * 0.7)
	q.material = Kit.toy(Color.WHITE, 0.6, 0.0, true, true)
	p.mesh = q
	p.position = at
	p.amount = n
	p.one_shot = true
	p.explosiveness = 0.95
	p.lifetime = sec
	p.direction = dir
	p.spread = spread
	p.initial_velocity_min = force * 0.4
	p.initial_velocity_max = force
	p.gravity = Vector3(0, -fall, 0)
	p.damping_min = 0.6
	p.damping_max = 1.6
	p.angular_velocity_min = -500
	p.angular_velocity_max = 500
	p.particle_flag_rotate_y = true
	p.angle_max = 360
	p.scale_amount_min = 0.6
	p.scale_amount_max = 1.3
	var g := Gradient.new()
	g.interpolation_mode = Gradient.GRADIENT_INTERPOLATE_CONSTANT
	var off := PackedFloat32Array()
	var cs := PackedColorArray()
	for k in colors.size():
		off.append(k / float(colors.size()))
		cs.append(colors[k])
	g.offsets = off
	g.colors = cs
	p.color_initial_ramp = g
	add_child(p)
	p.emitting = true
	get_tree().create_timer(sec + 0.6).timeout.connect(p.queue_free)

## Schnipsel nach allen Seiten
func puff(at: Vector3, colors: Array, n := 24, speed := 4.0, fall := 9.0, size := 1.0) -> void:
	burst(at, colors.map(func(c: Variant) -> Color: return Color(c) if c is String else c), n, speed * 1.15, 0.13 * size, fall, 62.0, 1.7)

## Schwebendes Schild mit Rand in der Farbe des Spielers
func tag(id: int, size := 0.0055) -> Label3D:
	# Lange Namen kleiner, sonst stoßen sie an den Nachbarn
	var text: String = "Du" if id == me else Net.animal(id)[1]
	var l := name_tag(text, size * (1.2 if id == me else clampf(8.0 / maxi(1, text.length()), 0.6, 1.0)))
	l.modulate = Kit.SUN if id == me else Color.WHITE
	signs[id] = l
	return l

## Eigene Anzeige über der Szene. Verschwindet mit dem Spiel
func overlay(c: Control) -> void:
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if main.small:
		c.visible = false
		add_child(c)
		return
	main.ui.add_child(c)
	main.ui.move_child(c, 0)
	tree_exiting.connect(c.queue_free)

## Laufende Figur: hüpfen, je nachdem wie weit sie gerade gekommen ist
func trot(f: Node3D, moved: float, k := 3.0, high := 0.12) -> float:
	var p: float = f.get_meta("trot", 0.0) + moved * k
	f.set_meta("trot", p)
	return absf(sin(p)) * high

## Weicher Lichtschein, immer zur Kamera gedreht. Stärke später: x.material_override.albedo_color.a
static var _soft: GradientTexture2D
func halo(c: Color, size: float, a := 0.8) -> MeshInstance3D:
	if not _soft:
		_soft = GradientTexture2D.new()
		_soft.width = 64
		_soft.height = 64
		_soft.fill = GradientTexture2D.FILL_RADIAL
		_soft.fill_from = Vector2(0.5, 0.5)
		_soft.fill_to = Vector2(1, 0.5)
		_soft.gradient = Gradient.new()
		_soft.gradient.set_color(0, Color.WHITE)
		_soft.gradient.set_color(1, Color(1, 1, 1, 0))
		_soft.gradient.add_point(0.3, Color(1, 1, 1, 0.8))
	var m := Kit.glow(Color(c, a))
	m.albedo_texture = _soft
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.billboard_keep_scale = true
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	var q := QuadMesh.new()
	q.size = Vector2(size, size)
	var g := Kit.add(self, q, m)
	g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return g

## Knoten umhängen, Lage bleibt die eigene
func hang(parent: Node3D, n: Node3D, at := Vector3.ZERO) -> Node3D:
	n.reparent(parent, false)
	n.position = at
	return n

## Flacher Kreis am Boden in der Farbe des Spielers
func mark(id: int, r: float, thick := 0.04) -> MeshInstance3D:
	var g := Kit.ring(r, thick * (1.5 if id == me else 1.0), Kit.glow(Color(tint(id), 0.95 if id == me else 0.6)))
	add_child(g)
	return g

## Dunkler runder Schatten für Dinge in der Luft
func blot(r: float, a := 0.3) -> MeshInstance3D:
	var g := Kit.add(self, Kit.cyl(r, r, 0.004, 24), Kit.glow(Color(Color("1d1b26"), a)))
	g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return g

## Gastgeber: Spiel aus, nach einem Moment zum Ergebnis
func close(dt: float, sc: Dictionary, wait := 1.6) -> void:
	# Am Ende bleibt es bei 0 stehen. Unter 0 hieße „noch nicht zu Ende“: Dann finge der Schluss samt Fanfare immer wieder von vorn an
	closing = maxf(0.0, (wait if closing < 0 else closing) - dt)
	if closing <= 0 and host:
		Net.finish(sc)
