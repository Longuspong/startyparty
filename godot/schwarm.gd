class_name Schwarm
extends Node3D
## Zeichnet gleiche Teile gemeinsam: ein Aufruf für alle statt einer (und noch einer für den Schatten) je Teil.
## Die Teile bleiben gewöhnliche MeshInstance3D, die das Spiel bewegt, dreht, versteckt und löscht wie immer. Hier werden nur jedes Bild
## ihre Lagen eingesammelt. Lohnt sich ab etwa vier gleichen Teilen (Netz und Material gleich). In den Spielen: many.take(teil)

class Lot:
	var parts: Array[MeshInstance3D] = []
	var multi: MultiMesh
	var node: MultiMeshInstance3D
	var data := PackedFloat32Array()
	## So groß ist der Schwarm. Was außerhalb der Kamera liegt, zeichnet Godot nicht
	var box := AABB(Vector3(-30, -10, -30), Vector3(60, 40, 60))

## Für einen Moment jede Sorte mindestens einmal winzig zeigen, damit das Handy sie schon kennt (Game.warm)
var warm := false
var _lots := {}

func take(p: MeshInstance3D) -> MeshInstance3D:
	# Ohne Ebene zeichnet Godot das Teil selbst nicht mehr, auch keinen Schatten
	p.layers = 0
	var key := [p.mesh, p.material_override, p.cast_shadow]
	if not _lots.has(key):
		var l := Lot.new()
		l.multi = MultiMesh.new()
		l.multi.transform_format = MultiMesh.TRANSFORM_3D
		l.multi.mesh = p.mesh
		l.node = MultiMeshInstance3D.new()
		l.node.multimesh = l.multi
		l.node.material_override = p.material_override
		l.node.cast_shadow = p.cast_shadow
		l.node.top_level = true
		# Fest, sonst rechnet Godot die Größe jedes Bild neu aus. Wächst nur, wenn ein Teil weiter draußen liegt
		l.node.custom_aabb = l.box
		add_child(l.node)
		_lots[key] = l
	_lots[key].parts.append(p)
	return p

## Nach jedem Bild des Spiels, wenn alles an seinem Platz ist
func frame() -> void:
	for l: Lot in _lots.values():
		if l.multi.instance_count < l.parts.size():
			l.multi.instance_count = l.parts.size() + 8
			l.data.resize(l.multi.instance_count * 12)
		var n := 0
		var gone := false
		for p in l.parts:
			if not is_instance_valid(p) or p.is_queued_for_deletion():
				gone = true
				continue
			if not p.is_visible_in_tree():
				continue
			var t := p.global_transform
			var b := t.basis
			var o := t.origin
			if not l.box.has_point(o) and o.is_finite():
				l.box = l.box.expand(o).grow(6)
				l.node.custom_aabb = l.box
			var k := n * 12
			l.data[k] = b.x.x
			l.data[k + 1] = b.y.x
			l.data[k + 2] = b.z.x
			l.data[k + 3] = o.x
			l.data[k + 4] = b.x.y
			l.data[k + 5] = b.y.y
			l.data[k + 6] = b.z.y
			l.data[k + 7] = o.y
			l.data[k + 8] = b.x.z
			l.data[k + 9] = b.y.z
			l.data[k + 10] = b.z.z
			l.data[k + 11] = o.z
			n += 1
		if gone:
			l.parts = l.parts.filter(func(p: Variant) -> bool: return is_instance_valid(p) and not p.is_queued_for_deletion())
		if n == 0 and warm:
			for i in 12:
				l.data[i] = 0.0001 if i % 5 == 0 else 0.0
			n = 1
		if n:
			l.multi.buffer = l.data
		l.multi.visible_instance_count = n
		l.node.visible = n > 0
