class_name Wuerfel
extends RefCounted
## Der Wurf: Wer dran ist, schüttelt den Würfel über dem Kopf und wirft ihn hoch. Er springt der Figur auf den Kopf, kippelt
## manchmal auf der Kante und bleibt dann liegen. Über den Feldern davor stehen die Zahlen, die dorthin führen.

const HEAD := 2.02
const HOLD := 2.45
## Flugbahn in Sekunden: hoch, erster Aufprall auf dem Kopf, zwei kleinere Hüpfer
const FLY := [0.82, 1.16, 1.38]
const TEASE := 0.62
const CHIP := {minus = Color("ff9db0"), plus = Color("a9cdff"), event = Color("a6ecc6"), item = Color("d9bcff"), duel = Color("ffc07a")}
const PIPS := {1: [[0, 0]], 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, 0], [1, -1]], 4: [[-1, 1], [1, 1], [-1, -1], [1, -1]], 5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], 6: [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]]}
const FACES := [[3, Vector3.RIGHT], [4, Vector3.LEFT], [1, Vector3.UP], [6, Vector3.DOWN], [2, Vector3.BACK], [5, Vector3.FORWARD]]
static var _meshes := {}

var to_: Node3D
var fx: Funken
var signs: Schilder
var mode := "off"
var squash := 1.0
var wiggle := 0.0
var _dice: Array[MeshInstance3D] = []
var _key := ""
var _since := 0.0
var _power := 0.4
var _want: Array[Quaternion] = []
var _tease: Variant = null
var _tease_val := 0
var _vals: Array[int] = []
var _bounces := 0
var _tick := 0.0
var _num := ""
var _marks: Array[Dictionary] = []
var _mark_key := ""
var _hit := 0
var _max := 6

static func face_value(v: int, most: int) -> int:
	return (v - 1) % 3 + 1 if most == 3 else v

static func normal(v: int, most := 6) -> Vector3:
	for f: Array in FACES:
		if face_value(f[0], most) == v:
			return f[1]
	return Vector3.RIGHT

## Runder Würfel mit Augen, alles in einem Netz
static func die(most: int, c: Color) -> MeshInstance3D:
	var key := [most, c]
	if not _meshes.has(key):
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		_part(st, Kit.rbox(Vector3.ONE * 0.72, 0.12), Transform3D(), c)
		var pip := Kit.INK if 0.3 * c.srgb_to_linear().r + 0.59 * c.srgb_to_linear().g + 0.11 * c.srgb_to_linear().b > 0.42 else Color.WHITE
		for f: Array in FACES:
			var v := face_value(f[0], most)
			var q := Basis(Quaternion(Vector3.BACK, f[1])) if absf((f[1] as Vector3).z) < 0.5 or f[1].z > 0 else Basis(Vector3.UP, PI)
			var r := 0.105 if v == 1 else 0.072
			for p: Array in PIPS[v]:
				_part(st, Kit.cyl(r, r * 0.88, 0.03, 14), Transform3D(q, Vector3()) * Transform3D(Basis(Vector3.RIGHT, PI / 2), Vector3(p[0] * 0.17, p[1] * (0.185 if v == 6 else 0.17), 0.362)), pip)
		_meshes[key] = st.commit()
	var i := MeshInstance3D.new()
	i.mesh = _meshes[key]
	i.material_override = _shiny()
	return i

static func _shiny() -> Material:
	if not _meshes.has("m"):
		var m := ShaderMaterial.new()
		m.shader = Kit.code("lack")
		_meshes["m"] = m
	return _meshes["m"]

static func _part(st: SurfaceTool, m: Mesh, xf: Transform3D, c: Color) -> void:
	var a := m.surface_get_arrays(0) if m is ArrayMesh else (m as PrimitiveMesh).get_mesh_arrays()
	for i: int in a[Mesh.ARRAY_INDEX]:
		st.set_color(c)
		st.set_normal((xf.basis * a[Mesh.ARRAY_NORMAL][i]).normalized())
		st.add_vertex(xf * a[Mesh.ARRAY_VERTEX][i])

## Nah dran, solange geschüttelt oder geworfen wird
func close() -> bool:
	return mode == "shake" or mode == "fly" or (mode == "rest" and _num == "")

func busy() -> bool:
	return mode != "off" or _mark_key != ""

func update(s: Dictionary, color: Color, now: float, b: Dictionary) -> void:
	var ph: Dictionary = s.phase
	if ph.k == "roll" or (ph.k == "turn" and ph.get("shake", false)):
		var key := "%s|%d|%d|%d" % [ph.pid, ph.dice, ph.max, s.round]
		if key != _key or mode == "off":
			clear()
			_key = key
			_max = int(ph.max)
			for i in int(ph.dice):
				var d := die(_max, color)
				to_.add_child(d)
				_dice.append(d)
			_go("shake", now)
		if ph.k == "roll":
			if mode == "shake":
				var p: Variant = ph.get("power")
				_power = 0.4 if p == null else float(p)
				_bounces = 0
				_go("fly", now)
			if ph.value != null and not _vals.size():
				var v := int(ph.value)
				_vals.assign([ceili(v / 2.0), v - ceili(v / 2.0)] if ph.dice == 2 else [v])
				_teaser(s, ph, v, b)
	elif mode != "off":
		clear()
	_reach(s, b)

func _go(m: String, now: float) -> void:
	mode = m
	_since = now

## Spannung nur, wenn es um etwas geht (oder ab und zu): Der Würfel kippelt erst auf der Nachbarzahl
func _teaser(s: Dictionary, ph: Dictionary, v: int, b: Dictionary) -> void:
	_tease_val = 0
	if ph.dice != 1:
		return
	var cup: int = 0 if s.get("trophyBack") else Brett.reach(b, s.players[ph.pid].pos, int(ph.max)).get(int(s.trophyAt), 0)
	if cup:
		_tease_val = cup - 1 if v >= cup else cup
	elif hash("%s%d%s%d" % [s.code, s.round, ph.pid, v]) % 3 == 0:
		_tease_val = v - 1 if v == int(ph.max) else v + 1
	if _tease_val == v:
		_tease_val = 0

## Zahlen über den Feldern vor der Figur; nach dem Wurf bleibt nur das Ziel
func _reach(s: Dictionary, b: Dictionary) -> void:
	var ph: Dictionary = s.phase
	var on: bool = ph.k in ["turn", "roll"] and s.players.has(ph.pid)
	var key := "%s|%d|%d|%d|%s|%s" % [ph.pid, s.players[ph.pid].pos, ph.dice, ph.max, s.trophyAt, s.get("trophyBack")] if on else ""
	if key != _mark_key:
		_mark_key = key
		for m in _marks:
			signs.drop("z%d" % m.id)
		_marks.clear()
		if on:
			var way := Brett.reach(b, s.players[ph.pid].pos, int(ph.max * ph.dice))
			for id: int in way:
				if way[id] < ph.dice:
					continue
				var cup: bool = id == s.trophyAt and not s.get("trophyBack")
				var taken: bool = s.players.values().any(func(p: Dictionary) -> bool: return p.pos == id)
				_marks.append({id = id, n = way[id], cup = cup, bg = Kit.SUN if cup else CHIP.get(b.spaces[id].type, Kit.CREAM), up = 2.1 if cup else 2.0 if taken else 0.95, k = 0.0})
	_hit = int(ph.value) if ph.k == "roll" and ph.value != null else 0

## Felder, zu denen der nächste Wurf führen kann (nach dem Wurf nur das Ziel)
func goals() -> Array[int]:
	var out: Array[int] = []
	for m in _marks:
		if m.n == _hit if _hit else m.n <= 6:
			out.append(m.id)
	return out

func frame(dt: float, now: float, at: Variant, cam: Camera3D, spot: Callable) -> void:
	squash = 1.0
	wiggle = 0.0
	var e := now - _since
	var settled := mode == "rest" and _num != ""
	for i in _marks.size():
		var m := _marks[i]
		var hit := _hit if settled else 0
		var want := (1.45 + sin(now * 7.7) * 0.12 if m.n == hit else 0.0) if hit else 1.0
		m.k += (want - m.k) * (1 - exp(-dt * (10.0 if hit else maxf(2, 9 - i))))
		signs.put("z%d" % m.id, "%d Pokal!" % m.n if m.cup else str(m.n), spot.call(m.id) + Vector3(0, m.up, 0), 0.6, m.bg, m.k)
	if mode == "off" or at == null:
		return
	var p: Vector3 = at
	match mode:
		"shake":
			var u := clampf(e / 1.3, 0, 1)
			wiggle = 0.3 + u * 0.7
			if now > _tick:
				_tick = now + 0.15 - u * 0.085
				Sfx.play("rattle", 0.35 + u * 0.3, 0.85 + u * 0.6 + randf() * 0.2)
			for i in _dice.size():
				var a := 0.05 + u * 0.2
				_dice[i].position = p + Vector3(_off(i) + sin(now * 43 + i) * a, HOLD + sin(now * 59 + i * 2) * a * 0.7, cos(now * 34) * a * 0.5)
				_dice[i].rotation += Vector3(dt * (6 + u * 16), dt * (5 + u * 13), 0)
				_dice[i].scale = Vector3.ONE * minf(1, 0.3 + e * 5) * (1 + u * 0.14)
		"fly":
			var top := 1.5 + _power * 2.4
			var hop := 0 if e < FLY[0] else 1 if e < FLY[1] else 2 if e < FLY[2] else 3
			var y := HEAD
			if hop == 0:
				var u: float = e / FLY[0]
				y = HOLD + (HEAD - HOLD) * u + 4 * top * u * (1 - u)
			elif hop < 3:
				var u: float = (e - FLY[hop - 1]) / (FLY[hop] - FLY[hop - 1])
				y = HEAD + 4 * (0.62 if hop == 1 else 0.24) * u * (1 - u)
			if hop > _bounces:
				_bounces = hop
				_tick = now
				Sfx.play("bonk", 0.8 / hop, 1.1 - hop * 0.1)
				Sfx.buzz(20 / hop, 0.6 / hop)
			if _bounces:
				squash = 1 - maxf(0, 0.32 / _bounces - (now - _tick) * 1.6)
			var slow: float = [1.0, 0.8, 0.55, 0.55][hop]
			for i in _dice.size():
				_dice[i].scale = Vector3.ONE
				_dice[i].position = p + Vector3(_off(i), y, 0)
				_dice[i].rotation += Vector3((9 + i) * slow * 1.6 * dt, (7 - i * 2) * slow * 1.6 * dt, 0)
			if hop == 3 and _vals.size():
				_want.clear()
				for i in _dice.size():
					_want.append(_face(_dice[i], _vals[i], cam))
				_tease = _face(_dice[0], _tease_val, cam) if _tease_val else null
				_go("rest", now)
		"rest":
			var wait := TEASE if _tease != null else 0.0
			var tip := e >= wait
			for i in _dice.size():
				var d := _dice[i]
				var q: Quaternion = _want[i] if tip or _tease == null else _tease
				var r := d.basis.get_rotation_quaternion().slerp(q, 1 - exp(-dt * (16 if tip else 11)))
				if not tip:
					r = r * Quaternion(Vector3.BACK, sin(e * 21) * 0.13 * (0.5 + e))
				var h := 0.8 * clampf((e - wait) / 0.24, 0, 1) * (1 - clampf((e - wait) / 0.24, 0, 1)) if tip else 0.0
				var pop := 1 + 0.3 * maxf(0, 1 - (now - _tick) / 0.26) if _num != "" else 1.0
				d.basis = Basis(r).scaled_local(Vector3.ONE * pop)
				d.position = p + Vector3(_off(i) + (0.0 if tip else sin(e * 21) * 0.05), HEAD + h + (sin(now * 3.8) * 0.03 if settled else 0.0), 0)
			if _num == "" and e > wait + 0.26:
				var sum := 0
				for v in _vals:
					sum += v
				_num = str(sum)
				_tick = now
				fx.burst(p + Vector3(0, HEAD, 0), [Color("ffd166"), Color("ef476f"), Color("3a86ff"), Color("2bb673"), Color.WHITE], 26, 3.2, 7, 0.8)
				Sfx.play("settle", 0.8, 0.8 + sum * 0.1)
				Sfx.buzz(35, 0.7)
			if _num != "":
				var u := clampf((now - _tick) / 0.22, 0, 1)
				signs.put("wurf", _num, p + Vector3(0, HEAD + 1.15, 0), 1.15, Kit.SUN, 0.4 + u * 0.85 if u < 1 else 1.25 - minf(0.25, (now - _tick - 0.22) / 0.7))

func _face(d: Node3D, v: int, cam: Camera3D) -> Quaternion:
	var dir := (cam.global_position - d.global_position).normalized()
	var n := normal(v, _max)
	return Quaternion(n, dir) if n.dot(dir) > -0.999 else Quaternion(Vector3.UP, PI)

func _off(i: int) -> float:
	return 0.0 if _dice.size() < 2 else 0.46 if i else -0.46

func clear() -> void:
	for d in _dice:
		d.queue_free()
	_dice.clear()
	if _num != "":
		signs.drop("wurf")
	_num = ""
	_vals.clear()
	_tease = null
	mode = "off"
