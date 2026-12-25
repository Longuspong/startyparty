extends Node3D
## Nur zum Prüfen: eine Partie aus lauter Bots, und von jeder Phase ein Bild. -- <brett> <ordner> [ereignis] [quer]
var brett: Spielbrett
var signs := Schilder.new()
var p: Partie
var got := {}
var since := 0.0
var was := ""
var dir := ""
var want := {"order" = 1.2, "order.show" = 1.5, "roundIntro" = 2.5, "turn" = 1.4, "roll" = 0.55, "roll.rest" = 1.2, "branch" = 1.4, "shop" = 1.7, "trophy" = 1.6, "bee" = 1.6, "ferry" = 1.3, "ferry.ride" = 2.6, "plant" = 1.5, "move" = 0.35, "event.trophy.announce" = 2.0, "event.trophy.result" = 1.3, "event.cannon.announce" = 2.9, "event.cannon.result" = 0.7, "event.swap.announce" = 2.6, "event.swap.result" = 0.5, "event.rain.announce" = 1.8, "event.donate.announce" = 1.4, "event.donate.result" = 0.6, "event.whoopee.announce" = 1.3, "event.gum.announce" = 1.4, "event.bee.announce" = 2.0, "event.bee.result" = 1.0, "event.cherry.announce" = 0.5, "event.cherry.result" = 0.9}

func _ready() -> void:
	var a := OS.get_cmdline_user_args()
	dir = a[1]
	Spielbrett.fake = 10.0
	seed(7)
	Ui.fonts()
	for m: Dictionary in Spiele.all():
		var q := RegelTest.Pretend.new()
		q.dur = m.duration
		Spiele.parts[m.id] = q
	var env := Environment.new()
	env.sky = Sky.new()
	env.sky.sky_material = ProceduralSkyMaterial.new()
	env.background_mode = Environment.BG_SKY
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
	add_child(sun)
	var ui := CanvasLayer.new()
	add_child(ui)
	ui.add_child(signs)
	brett = Spielbrett.new()
	add_child(brett)
	brett.build(a[0], env, sun, signs)
	brett.inset = Vector4(150, 330, 0, 0) if not a.has("quer") else Vector4(120, 60, 0, 420)
	p = Partie.new("TEST", "player", 5)
	p.add_local("h", "Ronny", "fox")
	p.dispatch("h", {t = "settings", patch = {board = a[0], bots = 3, rounds = 5}}, true)
	p.changed.connect(_new)
	p.dispatch("h", {t = "start"}, true)
	p.set_connected("h", false)
	for i in 40:
		p.advance(0)
	var quick := a.size() > 2 and a[2] != "quer"
	if quick:
		p.debug = {space = "event", event = a[2]}
	var games := 0
	for k in 30 * 900:
		var ph: Dictionary = p.s.phase
		if ph.k == "mgPlay":
			games += 1
			p.rt_done({})
			p.advance(20000)
			continue
		if ph.k == "over":
			break
		Spielbrett.fake += 1 / 30.0
		since += 1 / 30.0
		p.advance(1000 / 30.0)
		brett.frame(1 / 30.0)
		var key := _key()
		if key != was:
			was = key
			since = 0
		if want.has(key) and since >= want[key] and not got.has(key) and (not quick or key.begins_with("event")):
			got[key] = true
			await _shot(key)
		if quick and got.size() >= 2:
			break
	if not quick:
		brett.toggle_overview()
		for k in 60:
			Spielbrett.fake += 1 / 30.0
			brett.frame(1 / 30.0)
		await _shot("uebersicht")
	print(a[0], " ", got.keys())
	get_tree().quit()

func _key() -> String:
	var ph: Dictionary = p.s.phase
	match ph.k:
		"event":
			return "event.%s.%s" % [ph.get("kind", ""), ph.get("stage", "result")]
		"order":
			return "order.show" if ph.get("ranking") else "order"
		"roll":
			return "roll.rest" if brett.dice.mode == "rest" else "roll"
		"ferry":
			return "ferry.ride" if ph.get("ride", false) else "ferry"
	return ph.k

func _new() -> void:
	brett.update(Partie.visible_to(p.s, "h"), "h")
	for f: Dictionary in p.s.get("fx", []):
		pass

func _shot(name_: String) -> void:
	for k in 2:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png("%s/%s_%s.png" % [dir, OS.get_cmdline_user_args()[0], name_])
	print(name_, " Zeichenaufrufe ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), ", Dreiecke ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
