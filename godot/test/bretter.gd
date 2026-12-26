class_name BretterTest
## Die Bretter und das Drehbuch: Auf Feldern und Wegen steht nichts, und Mister Konfetti hält sich an seine Regeln.

## Punkte auf dem Weg, links und rechts davon und rund um jedes Feld: [x, z, Höhe des Wegs, wo]
static func _walkway(b: Dictionary) -> Array:
	var out := []
	for i in b.spaces.size():
		var s: Dictionary = b.spaces[i]
		var at := Vector2(s.x - 500.0, s.y - 500.0) / 50.0
		for k in 12:
			for r: float in [0.0, 0.35, 0.68]:
				out.append([at.x + cos(k / 12.0 * TAU) * r, at.y + sin(k / 12.0 * TAU) * r, Brett.space_level(b, i), "Feld %d" % i])
		for k in s.next.size():
			var to: Dictionary = b.spaces[int(s.next[k])]
			var pts := [at]
			if s.get("via") and s.via.size() > k and s.via[k]:
				for v: Array in s.via[k]:
					pts.append(Vector2(v[0] - 500.0, v[1] - 500.0) / 50.0)
			pts.append(Vector2(to.x - 500.0, to.y - 500.0) / 50.0)
			for j in range(1, pts.size()):
				var e: Vector2 = pts[j] - pts[j - 1]
				var n := e.normalized()
				var d := 0.0
				while d <= e.length():
					for w: float in [-0.42, 0.0, 0.42]:
						var p: Vector2 = pts[j - 1] + n * d + Vector2(-n.y, n.x) * w
						out.append([p.x, p.y, 9.0 if s.get("track") else Brett.level_at(b, p.x, p.y), "Weg %d-%d" % [i, to.id]])
					d += 0.12
	return out

static func _above(mesh: Mesh, xf: Transform3D, grid: Dictionary, name_: String, hits: Dictionary) -> void:
	for f in mesh.get_surface_count():
		var arr := mesh.surface_get_arrays(f)
		var v: PackedVector3Array = xf * (arr[Mesh.ARRAY_VERTEX] as PackedVector3Array)
		var ix: PackedInt32Array = arr[Mesh.ARRAY_INDEX] if arr[Mesh.ARRAY_INDEX] else PackedInt32Array(range(v.size()))
		for i in range(0, ix.size(), 3):
			var p := v[ix[i]]
			var q := v[ix[i + 1]]
			var r := v[ix[i + 2]]
			var det := (q.z - r.z) * (p.x - r.x) + (r.x - q.x) * (p.z - r.z)
			if absf(det) < 1e-9:
				continue
			for gx in range(floori(minf(p.x, minf(q.x, r.x))), floori(maxf(p.x, maxf(q.x, r.x))) + 1):
				for gz in range(floori(minf(p.z, minf(q.z, r.z))), floori(maxf(p.z, maxf(q.z, r.z))) + 1):
					for t: Array in grid.get(Vector2i(gx, gz), []):
						var a: float = ((q.z - r.z) * (t[0] - r.x) + (r.x - q.x) * (t[1] - r.z)) / det
						var c: float = ((r.z - p.z) * (t[0] - r.x) + (p.x - r.x) * (t[1] - r.z)) / det
						if a >= 0 and c >= 0 and a + c <= 1 and a * p.y + c * q.y + (1 - a - c) * r.y - Welt.PLATEAU - t[2] >= 0.2:
							hits["%s über %s" % [name_, t[3]]] = true

static func paths(ok: Callable) -> void:
	for id: String in Brett.all():
		var b := Brett.by_id(id)
		var grid := {}
		var pts := _walkway(b)
		for p: Array in pts:
			var key := Vector2i(floori(p[0]), floori(p[1]))
			if not grid.has(key):
				grid[key] = []
			grid[key].append(p)
		var hits := {}
		var info: Dictionary = (load(Welt.DIR + id + ".json") as JSON).data
		var list := [[Welt.piece(id + "_deko"), Transform3D(), "Deko"], [Welt.piece(id + "_finale"), Transform3D(), "Finale"]]
		for m: Dictionary in info.moving:
			# Die Torte selbst trägt den Weg
			if m.name == "torte":
				continue
			list.append([Welt.piece("%s_%s" % [id, m.name]), Transform3D(Basis(Vector3.UP, m.rot).scaled(Vector3.ONE * m.scale), Vector3(m.at[0], m.at[1], m.at[2])), m.name])
		_above(load(Welt.DIR + id + "_boden.res"), Transform3D(), grid, "Boden", hits)
		for q: Array in list:
			var o: Node3D = q[0]
			for c: Node in [o] + o.find_children("*", "MeshInstance3D", true, false):
				if c is MeshInstance3D and c.mesh:
					var xf := Transform3D()
					var up: Node = c
					while up != o:
						xf = (up as Node3D).transform * xf
						up = up.get_parent()
					_above(c.mesh, q[1] * xf, grid, q[2], hits)
			o.free()
		ok.call(hits.is_empty(), "%s: %s" % [b.name, ", ".join(hits.keys().slice(0, 8))])
		print("%s: %d Stellen auf Feldern und Wegen frei" % [b.name, pts.size()])

## Höchstens zwei kurze Sätze, keine Zaubersprüche, nichts doppelt, drei Sprüche und Regeln zu jedem Minispiel
static func lines(ok: Callable) -> void:
	var d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://regeln/texte.json"))
	var all := []
	for o: String in d.lines:
		all.append_array(d.lines[o].t)
	for g: String in d.quips:
		all.append_array(d.quips[g])
	var stop := RegEx.create_from_string("[.!?]+(?=\\s|$)")
	var magic := RegEx.create_from_string("(?i)hokus|pokus|simsala|abrakadabra|zauber|sesam")
	var had := {}
	for t: String in all:
		ok.call(Array(stop.sub(t, "|", true).split("|")).filter(func(x: String) -> bool: return x.strip_edges() != "").size() <= 2, "Mehr als zwei Sätze: „%s“" % t)
		ok.call(t.length() <= 76, "Zu lang: „%s“" % t)
		ok.call(magic.search(t) == null, "Zauberspruch: „%s“" % t)
		ok.call(not had.has(t), "Doppelt: „%s“" % t)
		had[t] = true
	for m: Dictionary in Spiele.all():
		ok.call(d.quips.get(m.id, []).size() == 3, "%s braucht drei Sprüche" % m.name)
		ok.call(d.steps.has(m.id), "%s hat keine Regeln zum Anzeigen" % m.name)
		ok.call(m.slots.size() > 0, "%s kommt nirgends vor" % m.name)
	print("%d Sprüche geprüft" % all.size())
