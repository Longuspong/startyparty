extends Node3D
## Nur zum Prüfen: Bilder der drei Bretter. -- <brett> <ordner> [abend]
func _ready() -> void:
	var a := OS.get_cmdline_user_args()
	var env := Environment.new()
	var sky := Sky.new()
	sky.sky_material = ProceduralSkyMaterial.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_white = 1.6
	env.glow_enabled = true
	env.glow_intensity = 0.5
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.1
	env.adjustment_enabled = true
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var sun := DirectionalLight3D.new()
	sun.light_angular_distance = 1.2
	sun.shadow_enabled = true
	sun.shadow_blur = 1.3
	sun.shadow_opacity = 0.82
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 60
	add_child(sun)
	var w := Welt.new()
	add_child(w)
	w.build(a[0], env, sun)
	var cam := Camera3D.new()
	cam.fov = 40
	add_child(cam)
	var shots := [["oben", Vector3(0, 0, 0), 1.45, 34.0 if a[0] != "konfetti" else 62.0], ["nah", w.spot(4), 0.915, 15.0], ["nah2", w.spot(int(w.b.spaces.size() * 0.6)), 0.915, 15.0], ["laden", Vector3(w.b.shop.x, 0.4, w.b.shop.z), 0.915, 10.0]]
	if a.size() > 2:
		w.finale(true, true)
	var t := 0.0
	for q: Array in shots:
		var p: Vector3 = q[1]
		var az := atan2(p.x, p.z) if p.length() > 1 else 0.0
		cam.position = p + Vector3(sin(az) * cos(q[2]), sin(q[2]), cos(az) * cos(q[2])) * q[3]
		cam.look_at(p)
		sun.directional_shadow_max_distance = q[3] * 1.5 + 4
		w.fields(1.0, az)
		RenderingServer.global_shader_parameter_set("blick_von", cam.position)
		RenderingServer.global_shader_parameter_set("blick_auf", p + Vector3(0, 0.6, 0))
		for k in 3:
			t += 0.5
			w.frame(0.033, t, cam)
			await get_tree().process_frame
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png("%s/%s%s_%s.png" % [a[1], a[0], "_abend" if a.size() > 2 else "", q[0]])
	print(a[0], " Zeichenaufrufe ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), ", Dreiecke ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
	get_tree().quit()
