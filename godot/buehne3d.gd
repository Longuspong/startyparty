class_name Buehne3D
extends Node3D
## Bühne für ein Spiel: Himmel, Licht, Kamera. main.gd ist eine, beim Zuschauen bekommt jedes Fenster eine eigene (seiten/fenster.gd)

var cam: Camera3D
var env: Environment
var sun: DirectionalLight3D
var shake := 0.0
var _cam := Transform3D()
var time := 0.0
## So viel vom Bild ist oben verdeckt (Kamera des Handys)
var top_ := 0.0
var low_ := 0.0
var pad: Pad
var tasten: Tasten
## Kleines Fenster beim Zuschauen
var small := false

## Bühne ohne Anzeige: Knöpfe und Texte gibt es hier nicht
func setup() -> void:
	_world()
	pad = Pad.new()
	tasten = Tasten.new()

func _exit_tree() -> void:
	if small:
		pad.free()
		tasten.free()

func say(_text: String, _sec: float) -> void:
	pass

func size() -> Vector2:
	return get_viewport().get_visible_rect().size

func upright() -> bool:
	var v := size()
	return v.y >= v.x

func _world() -> void:
	env = Environment.new()
	var sky := Sky.new()
	sky.sky_material = ProceduralSkyMaterial.new()
	sky.radiance_size = Sky.RADIANCE_SIZE_128
	# Neue Stimmung sofort, nicht über Sekunden eingeblendet
	sky.process_mode = Sky.PROCESS_MODE_QUALITY
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_white = 1.6
	env.glow_enabled = true
	env.glow_intensity = 0.5
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.1
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.14
	env.adjustment_contrast = 1.04
	env.fog_enabled = true
	env.fog_density = 0.0009
	env.fog_sky_affect = 0.0
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, 34, 0)
	sun.light_angular_distance = 1.2
	sun.shadow_enabled = true
	sun.shadow_blur = 1.3
	sun.shadow_bias = 0.03
	sun.shadow_normal_bias = 1.2
	sun.shadow_opacity = 0.82
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 40
	add_child(sun)
	cam = Camera3D.new()
	cam.keep_aspect = Camera3D.KEEP_HEIGHT
	cam.fov = 30
	cam.near = 0.5
	cam.far = 120
	add_child(cam)

## Stimmungen: Himmel oben, Himmel unten, Umgebungslicht, Sonne, Sonnenfarbe, Dunst
const MOODS := {
	halle = [Color("7a6cc4"), Color("b9a4ee"), 0.85, 1.15, Color("fff3e0"), Color("3a2a66")],
	eis = [Color("3f9be6"), Color("d6f1fb"), 0.5, 1.08, Color("fff4e0"), Color("cfeefa")],
	wiese = [Color("4aa9ec"), Color("cdeefb"), 0.5, 1.12, Color("fff1d6"), Color("cfeefa")],
	zelt = [Color("4a1838"), Color("8f4a6c"), 1.0, 1.1, Color("fff0d0"), Color("6a2a50")],
	hafen = [Color("5aa7e8"), Color("ffe0ae"), 0.55, 1.14, Color("ffe6bd"), Color("ffe3b8")],
	back = [Color("e9c79c"), Color("fff0dc"), 0.62, 0.95, Color("fff1da"), Color("f6dcb8")],
	neon = [Color("2a1a63"), Color("6a4fc4"), 1.05, 0.95, Color("ffe9ff"), Color("2a1a63")],
	keller = [Color("0c0a1c"), Color("1c1838"), 0.35, 0.18, Color("b8c4ff"), Color("0c0a1c")],
}

func mood(k: String) -> void:
	var m: Array = MOODS[k]
	var s: ProceduralSkyMaterial = env.sky.sky_material
	s.sky_top_color = m[0]
	s.sky_horizon_color = m[1]
	s.ground_horizon_color = m[1]
	s.ground_bottom_color = m[0]
	# Im Browser zeichnet Godot mit einem einfacheren Verfahren, dort wird es sonst zu grell
	var simple := RenderingServer.get_current_rendering_method() == "gl_compatibility"
	env.ambient_light_energy = m[2] * (0.75 if simple else 1.0)
	env.adjustment_saturation = 0.95 if simple else 1.14
	env.adjustment_contrast = 1.0 if simple else 1.04
	sun.light_energy = m[3] * (0.72 if simple else 1.0)
	sun.light_color = m[4]
	# Das Brett stellt Sonne und Abendglühen selbst ein, hier gilt wieder der Tag
	sun.rotation_degrees = Vector3(-52, 34, 0)
	sun.directional_shadow_max_distance = 40
	RenderingServer.global_shader_parameter_set("glut", 0.0)
	env.fog_light_color = m[5]
	if get_viewport() == get_tree().root:
		Sfx.nature = k in ["eis", "wiese", "hafen"]

# ---------- Kamera ----------

## Kamera so weit weg, dass alle Punkte im Bild sind. top und bottom: so viel vom Bild bleibt dort frei
func aim(center: Vector3, pitch: float, yaw: float, points: Array, top: float, bottom: float, snap: bool) -> void:
	var view := get_viewport().get_visible_rect().size
	var a := deg_to_rad(pitch)
	var back := Vector3(sin(yaw) * cos(a), sin(a), cos(yaw) * cos(a))
	var b := Basis.looking_at(-back, Vector3.UP)
	var ty := tan(deg_to_rad(cam.fov) / 2)
	var tx := ty * view.x / view.y * 0.97
	# Oben ist Platz für die Anzeige, unten für die Daumen: Die Mitte rückt entsprechend
	var up := ty * (1 - 2 * (top + top_ / view.y))
	var low := ty * (1 - 2 * bottom)
	var mid := (up - low) / 2
	var half := (up + low) / 2
	# Die Mitte liegt genau auf der Höhe mid. e schiebt sie noch dorthin, wo die Punkte am besten hineinpassen
	var need := func(e: float) -> float:
		var n := 1.0
		for p: Vector3 in points:
			var q := p - center
			var z := q.dot(back)
			n = maxf(n, maxf(absf(q.dot(b.x)) / tx, absf(q.dot(b.y) - e + mid * z) / half) + z)
		return n
	var lo := -12.0
	var hi := 12.0
	for k in 24:
		var m := (hi - lo) / 3
		if need.call(lo + m) <= need.call(hi - m):
			hi -= m
		else:
			lo += m
	# Ist die Breite entscheidend, ist oben und unten Luft: dann genau in die Mitte
	var e := (lo + hi) / 2
	var d: float = need.call(e)
	var low_y := INF
	var top_y := -INF
	for p: Vector3 in points:
		var q := p - center
		var v := (q.dot(b.y) - e + mid * d) / (d - q.dot(back)) - mid
		low_y = minf(low_y, v)
		top_y = maxf(top_y, v)
	e += (low_y + top_y) / 2 * d
	d = maxf(d, need.call(e))
	var want := Transform3D(b, center + back * d + b.y * (e - mid * d))
	_cam = want if snap else _cam.interpolate_with(want, 0.08)

func _look() -> void:
	shake = maxf(0.0, shake - get_process_delta_time() * 0.9)
	var t := _cam
	t.origin += t.basis * Vector3(randf_range(-1, 1), randf_range(-1, 1), 0) * shake * 0.3
	cam.transform = t

## Punkt auf dem Bildschirm → Punkt in dieser Höhe
func under(at: Vector2, y: float) -> Vector3:
	var o := cam.project_ray_origin(at)
	var d := cam.project_ray_normal(at)
	if d.y > -0.05:
		return Vector3(o.x, y, o.z - 40)
	return o + d * ((y - o.y) / d.y)
