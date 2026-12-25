class_name Funken
extends MultiMeshInstance3D
## Konfettischnipsel: ein einziges Netz für alle, die Bewegung rechnet das Handy selbst

const MOST := 320
const LOUD: Array[Color] = [Color("ff5d8f"), Color("ffd166"), Color("3a86ff"), Color("2bd46f"), Color("9b5de5")]
const GOLD: Array[Color] = [Color("ffd166"), Color("fff3b0"), Color.WHITE]

var _p := PackedVector3Array()
var _v := PackedVector3Array()
var _life := PackedFloat32Array()
var _g := PackedFloat32Array()
var _s := PackedFloat32Array()
var _next := 0
var _busy := 0

func _init() -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	var box := BoxMesh.new()
	box.size = Vector3(0.12, 0.12, 0.03)
	mm.mesh = box
	mm.instance_count = MOST
	multimesh = mm
	var m := ShaderMaterial.new()
	m.shader = Kit.code("fig")
	material_override = m
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	custom_aabb = AABB(Vector3(-60, -10, -60), Vector3(120, 60, 120))
	_p.resize(MOST)
	_v.resize(MOST)
	_life.resize(MOST)
	_g.resize(MOST)
	_s.resize(MOST)
	for i in MOST:
		mm.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ZERO), Vector3.ZERO))
	visible = false

func burst(at: Vector3, colors: Array, n := 24, speed := 4.0, gravity := 9.0, size := 1.0) -> void:
	for k in n:
		var i := _next
		_next = (_next + 1) % MOST
		var a := randf() * TAU
		var up := 0.4 + randf() * 0.9
		_p[i] = at
		_v[i] = Vector3(cos(a) * (1 - up * 0.5), up, sin(a) * (1 - up * 0.5)) * speed * (0.5 + randf() * 0.7)
		_life[i] = 1.2 + randf() * 0.8
		_g[i] = gravity
		_s[i] = size
		multimesh.set_instance_color(i, colors[k % colors.size()])
	_busy = MOST
	visible = true

func frame(dt: float, t: float) -> void:
	if not _busy:
		return
	_busy = 0
	var drag := exp(-dt * 1.2)
	for i in MOST:
		if _life[i] <= 0:
			continue
		_life[i] -= dt
		var v := _v[i]
		v.y -= _g[i] * dt
		v *= drag
		_v[i] = v
		_p[i] += v * dt
		var s := _s[i] * clampf(_life[i] / 0.3, 0, 1)
		multimesh.set_instance_transform(i, Transform3D(Basis.from_euler(Vector3(t * (3 + i % 7), t * (2 + i % 5), 0)).scaled_local(Vector3.ONE * s), _p[i]))
		_busy += 1
	visible = _busy > 0
