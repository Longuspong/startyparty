class_name Bogen
extends MeshInstance3D
## Flacher Ring am Boden, der sich füllt (Auftauen, Ausbrüten, Zeit)

var _im := ImmediateMesh.new()
var _mat: StandardMaterial3D
var _was := []

func _init(c: Color) -> void:
	_mat = Kit.glow(c)
	mesh = _im
	material_override = _mat
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func tint(c: Color) -> void:
	_mat.albedo_color = c

func show_part(part: float, r: float, wide: float) -> void:
	visible = part > 0.01
	var n := ceili(clampf(part, 0, 1) * 40)
	if not visible or _was == [n, r, wide]:
		return
	_was = [n, r, wide]
	_im.clear_surfaces()
	_im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	for i in n + 1:
		var a := i / 40.0 * TAU
		for q: float in [r - wide / 2, r + wide / 2]:
			_im.surface_add_vertex(Vector3(sin(a) * q, 0, -cos(a) * q))
	_im.surface_end()
