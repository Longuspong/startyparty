extends RtGame
## Rüber damit!: Teile aus der Kiste zu den Nachbarn wischen, die eigene Form nach vorn. Gerechnet wird in pass_sim.gd.

const W := PassSim.W
const D := PassSim.D
const H := PassSim.H
const OWN_Z := 1.5
const BACK_Z := -4.1
const CHUTE_Z := OWN_Z + D + 1.15
var mi := -1
var boxes: Array = []
var own := {}
## Finger -> {item, from}
var drags := {}
## Losgeschickt, der Rechenteil hat es noch nicht bestätigt
var queue: Array = []
var seq := -1
var shapes: Array[Mesh] = []
var counts: Array = []
var last_over := 0.0
var ghosts: Array = []

func make() -> Rt:
	return PassSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

func scene() -> void:
	Kulisse.around(self, "pass", "back", -0.03)
	mi = ids.find(me) if plays else -1
	for i in 4:
		var geo: Array = [Bau.rbox(0.7, 0.7, 0.7, 0.08), Bau.cone(0.56, 0.86, 4), Bau.ball(0.45, 18), Bau.cyl(0.33, 0.33, 0.8, 16)][i]
		shapes.append(Bau.one(geo, tint(ids[i]) if i < ids.size() else Color.GRAY).mesh())
	for i in ids.size():
		counts.append(0)
	var n := ids.size()
	if mi >= 0:
		own = _box(mi, 0, OWN_Z, 1, true)
		var l: int = sim.neighbor(mi, 0)
		var r: int = sim.neighbor(mi, 1)
		_box(l, -2.35, BACK_Z + 0.5, 0.5, false)
		if r != l:
			_box(r, 2.35, BACK_Z + 0.5, 0.5, false)
		for k in n:
			if not k in [mi, l, r]:
				_box(k, 0, BACK_Z + 0.1, 0.5, false)
		# Ausgänge links und rechts: Farbe und Form des Nachbarn, bei dem es landet
		for q: Array in [[-1, l], [1, r]]:
			var sx: float = q[0]
			var g := Bau.new().m(Bau.rbox(0.85, 0.14, D * 2, 0.05), tint(ids[q[1]]), 0, 0.75, 0, {rz = sx * 0.35}).m(Bau.box(0.2, 0.8, 0.2), "a8743f", 0, 0.35).node(self, sx * (W + 0.68), 0, OWN_Z)
			_icon(g, q[1], 0.72, Vector3(0, 1.35, -0.55))
			_arrow(g, Vector3(sx * 0.1, 1.0, 0.5), Vector3(-0.3, 0, 0) if sx < 0 else Vector3(0.3, 0, 0))
		Bau.new().m(Bau.rbox(W * 2, 0.2, 1.3, 0.06), tint(me), 0, 0.06, CHUTE_Z).m(Bau.cyl(0.58, 0.58, 0.06, 28), "ffffff", 0, 0.19, CHUTE_Z).node(self)
		_icon(self, mi, 0.9, Vector3(0, 0.6, CHUTE_Z))
		for x: float in [-1.15, 1.15]:
			_arrow(self, Vector3(x, 0.2, CHUTE_Z), Vector3(0, 0, 0.3))
	else:
		for k in n:
			var last := n % 2 == 1 and k == n - 1
			_box(k, 0.0 if last else 2.3 if k % 2 else -2.3, -2.6 if k < 2 else 2.2, 0.95, false)

## Weißer Pfeil, flach liegend
func _arrow(to: Node3D, at: Vector3, dir: Vector3) -> void:
	var r := dir.length()
	Bau.one(Bau.shape([Vector2(0, r), Vector2(r, -r * 0.6), Vector2(-r, -r * 0.6)], 0.06), "ffffff", {rx = -PI / 2, lit = 0.4}).node(to, at.x, at.y, at.z, false).rotation.y = atan2(-dir.x, -dir.z)

## Form als Zeichen: leicht gekippt, damit man sie gut erkennt
func _icon(to: Node3D, i: int, size: float, at: Vector3) -> void:
	var m := gather(Kit.add(to, shapes[i], Bau.mat(), at))
	m.scale = Vector3.ONE * size
	m.rotation = Vector3(0.4 if i == 3 else 0.35, 0.6, 1.0 if i == 3 else 0.0)

func _box(i: int, x: float, z: float, size: float, mine: bool) -> Dictionary:
	var g := Node3D.new()
	g.position = Vector3(x, 0, z)
	g.scale = Vector3.ONE * size
	add_child(g)
	const T := 0.12
	var c := tint(ids[i])
	var b := Bau.new().m(Bau.box(W * 2 + T * 2, 0.1, D * 2 + T * 2), "e3cda0", 0, -0.03)
	for q: int in [-1, 1]:
		b.m(Bau.box(T, H, D * 2), "f1dfb8", q * (W + T / 2), H / 2)
		b.m(Bau.rbox(T * 1.8, 0.12, D * 2 + T * 3, 0.04), c, q * (W + T / 2), H)
		b.m(Bau.rbox(W * 2 + T * 3, 0.12, T * 1.8, 0.04), c, 0, H, q * (D + T / 2))
	b.m(Bau.box(W * 2 + T * 2, H, T), "f1dfb8", 0, H / 2, -D - T / 2).node(g)
	# Vorne Glas: Man sieht, was unten verschüttet liegt
	var glass := Kit.glow(Color("dff4ff", 0.24))
	glass.render_priority = 1
	Kit.add(g, Kit.rbox(Vector3(W * 2 + T * 2, H, T), 0.02), glass, Vector3(0, H / 2, D + T / 2)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var f: Node3D = null
	if not mine:
		f = fig(ids[i], 1.5)
		f.reparent(g, false)
		f.position = Vector3(-0.8, 0, -D - 1.3)
		_icon(g, i, 1.35, Vector3(1, 1.9, -D - 1.2))
	var o := {i = i, g = g, fig = f, hop = 0.0, items = {}}
	boxes.append(o)
	return o

func look(snap: bool) -> void:
	if mi >= 0:
		main.aim(Vector3(0, 0, -0.5), 54, 0, [Vector3(-3.1, 0, CHUTE_Z + 0.75), Vector3(3.1, 0, CHUTE_Z + 0.75), Vector3(-2.9, 1.7, OWN_Z - 1), Vector3(2.9, 1.7, OWN_Z - 1), Vector3(-3.2, 1.7, BACK_Z - 0.6), Vector3(3.2, 1.7, BACK_Z - 0.6)], 0.12, 0.06, snap)
	else:
		main.aim(Vector3(0, 0, -0.9), 54, 0, [Vector3(-4.1, 0, 3.6), Vector3(4.1, 0, 3.6), Vector3(-4.1, 2.6, -5), Vector3(4.1, 2.6, -5)], 0.12, 0.05, snap)

## Bildschirmpunkte je Meter an der eigenen Kiste
func _px() -> float:
	return maxf(1, main.cam.unproject_position(Vector3(1, 1, OWN_Z)).x - main.cam.unproject_position(Vector3(0, 1, OWN_Z)).x)

func touch(i: int, at: Vector2, down: bool, t: float) -> void:
	if mi < 0:
		return
	if not down:
		_drop(i, at, t)
		return
	if t <= 0 or sim.done():
		return
	var u := _px()
	var best := {}
	var near := u * 0.75
	var under := {}
	for it: Dictionary in own.items.values():
		if it.sent >= 0 or it.drag:
			continue
		var d: float = main.cam.unproject_position(it.g.global_position).distance_to(at)
		if it.covered:
			if d < u * 0.45:
				under = it
		elif d < near:
			near = d
			best = it
	if best.is_empty():
		# Verschüttet: erst freiräumen
		if under.size():
			Sfx.play("bad")
			under.o.y = 0.12
		return
	best.drag = true
	drags[i] = {item = best, from = at}

func drag(i: int, at: Vector2, _t: float) -> void:
	if drags.has(i):
		var d: Vector2 = (at - drags[i].from) / _px()
		drags[i].item.o.x = d.x
		drags[i].item.o.z = d.y * 1.15

func _drop(i: int, at: Vector2, _t: float) -> void:
	if not drags.has(i):
		return
	var it: Dictionary = drags[i].item
	var d: Vector2 = at - drags[i].from
	drags.erase(i)
	it.drag = false
	if sim.done() or d.length() < 46 or not is_same(own.items.get(it.id), it):
		return
	var side := absf(d.x) > absf(d.y)
	# Nach oben geht nichts: das Teil fällt zurück
	if not side and d.y < 0:
		return
	var dir := (0 if d.x < 0 else 1) if side else 2
	if dir == 2 and it.shape != mi:
		Sfx.play("bad")
		Sfx.buzz(40)
		return
	it.sent = dir
	seq = seq % 15 + 1
	queue.append({seq = seq, dir = dir, item = it})
	Sfx.play("tap")
	Sfx.buzz(10)

func draw(dt: float, t: float) -> void:
	var lists: Array = []
	var k := 0
	for i in ids.size():
		var n: int = raw.w[k]
		var l := []
		for q in n:
			var o := k + 1 + q * 7
			l.append({id = int(raw.w[o]), shape = int(raw.w[o + 1]), from = int(raw.w[o + 2]), out = raw.w[o + 3] == 1, x = raw.w[o + 4], y = raw.w[o + 5], z = raw.w[o + 6]})
		lists.append(l)
		k += 1 + n * 7
	if mi >= 0:
		var ack: int = raw.p[me][1]
		if seq < 0:
			seq = ack
		if queue.size() and queue[0].seq == ack:
			var a: Dictionary = queue.pop_front()
			# Teil liegt immer noch da: Es wurde inzwischen verschüttet
			if a.item.sent >= 0 and is_same(own.items.get(a.item.id), a.item) and lists[mi].any(func(c: Dictionary) -> bool: return c.id == a.item.id):
				a.item.sent = -1
				Sfx.play("bad")
		if queue.size():
			var a: Dictionary = queue[0]
			steer((a.item.id * 3 + a.dir + 1) / 256.0, a.seq / 32.0, true)
		else:
			steer(0, 0, false)
	for b: Dictionary in boxes:
		_show(b, lists[b.i], dt, t)
	for q in range(ghosts.size() - 1, -1, -1):
		var o: Dictionary = ghosts[q]
		o.t += dt / 0.4
		var e := 1 - exp(-dt * 12)
		var p: Vector3 = o.g.position
		o.g.position += Vector3(-p.x, 0.5 + sin(minf(1, o.t) * PI) * 1.4 - p.y, D + 1.1 - p.z) * e
		if o.t >= 1:
			puff(o.g.global_position, ["ffd166", "ffffff"], 8, 2.5, 6)
			o.g.queue_free()
			ghosts.remove_at(q)

func _show(b: Dictionary, list: Array, dt: float, t: float) -> void:
	var mine: bool = b.i == mi
	var seen := {}
	var under := PassSim.covers(list) if mine else PackedByteArray()
	for n in list.size():
		var c: Dictionary = list[n]
		seen[c.id] = true
		var it: Dictionary = b.items.get(c.id, {})
		if it.size() and it.shape != c.shape:
			it.g.queue_free()
			it = {}
		var at := Vector3(c.x, c.y, c.z)
		if it.is_empty():
			var g := gather(Kit.add(b.g, shapes[c.shape % 4], Bau.mat()))
			g.rotation = Vector3(randf() * 6, randf() * 6, randf() * 6)
			it = {g = g, id = c.id, shape = c.shape, o = Vector3.ZERO, sent = -1, drag = false, covered = false, out = false, fly = 0.0}
			if c.from:
				# Vom Nachbarn: fliegt sichtbar aus dessen Kiste herüber
				for src: Dictionary in boxes:
					if src.i == sim.neighbor(b.i, 0 if c.from == 1 else 1) and not is_same(src, b):
						it.o = (src.g.position - b.g.position) / b.g.scale.x - at
						it.o.y = 0
						it.fly = 0.55
						src.hop = 0.35
			g.position = at + it.o
			b.items[c.id] = it
			if mine and c.from and t > 0:
				Sfx.play("step")
				Sfx.buzz(15)
		it.out = c.out
		it.fly = maxf(0, it.fly - dt)
		it.covered = mine and under[n] == 1
		if it.sent >= 0:
			var to := Vector3(-c.x, 0.3, CHUTE_Z - OWN_Z - c.z) if it.sent == 2 else Vector3(5 if it.sent else -5, 1.2, -1.5)
			it.o += (to - it.o) * minf(1, dt * 9)
		elif it.drag:
			it.o.y += (maxf(0, H + 0.6 - c.y) - it.o.y) * minf(1, dt * 14)
		else:
			it.o *= 1 - minf(1, dt * (6 if it.fly > 0 else 11))
		# Weich zum neuesten Stand. Beim Rollen dreht sich das Teil mit
		var was: Vector3 = it.g.position
		it.g.position += (at + it.o - was) * (1 - exp(-dt * 22))
		var d: Vector3 = it.g.position - was
		if not it.drag and it.sent < 0 and d.length() > 0.0005:
			var axis := Vector3(d.z, 0, -d.x)
			if axis.length() > 0.0005:
				it.g.rotate(axis.normalized(), axis.length() / PassSim.R * 0.7)
		it.g.scale = Vector3.ONE * lerpf(it.g.scale.x, 1.15 if it.drag else 1.0, minf(1, dt * 14))
		if mine and c.out and time - last_over > 0.5:
			last_over = time
			Sfx.play("minus")
			Sfx.buzz(30)
	var got: int = raw.p[ids[b.i]][0]
	for id: int in b.items.keys():
		if seen.has(id):
			continue
		var it: Dictionary = b.items[id]
		b.items.erase(id)
		# Ein anderer hat seine Form eingesammelt: nach vorn herausfliegen lassen
		if not mine and got > counts[b.i] and it.shape == b.i and not it.out:
			b.hop = 0.35
			ghosts.append({g = it.g, t = 0.0})
		else:
			it.g.queue_free()
	b.hop = maxf(0, b.hop - dt)
	if b.fig:
		b.fig.position.y = sin(b.hop / 0.35 * PI) * 0.35 + breathe(b.fig, dt)
	if got > counts[b.i]:
		if mine:
			puff(Vector3(0, 0.6, CHUTE_Z), [Kit.SUN, Color.WHITE, tint(me)], 14, 3.5, 7)
			Sfx.play("good")
		counts[b.i] = got

func points() -> Dictionary:
	var out := {}
	for id: int in ids:
		out[id] = str(raw.p[id][0])
	return out

func ending() -> void:
	var sc := sim.scores()
	for id: int in figs:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)
