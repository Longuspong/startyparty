extends SoloGame
## Keks-Ausstecher: eine Form freihand nachziehen, möglichst genau auf dem gestrichelten Umriss.

const R := 2.2
const N := 140
const LONG := 40000.0
const NEED := 0.99
const SCALE := 1.55
## So nah muss die Linie am Umriss sein, damit er dort ausgestochen ist. Ab ACC zählt ein Punkt 0 %
const TOL := 0.13
const NEAR := 0.32
const JOIN := 0.18
const ACC := 0.18
const TOP := 0.131
var name_ := ""
var pts := PackedVector2Array()
var work: Work
var strokes: Array = []
var ready_ := false
var whole := false
var needle: Node3D
var line_: MeshInstance3D
var piece: MeshInstance3D
var piece_t := -1.0
var last := Vector2.INF
var cutting := false
var dirty := true
var tick := 0
var pushed := 0.0

## Zählt mit, was schon ausgestochen ist und wie genau
class Work:
	var pts: PackedVector2Array
	var cut := PackedByteArray()
	var cut_n := 0
	var passed := PackedByteArray()
	var passed_n := 0
	var sum := 0.0
	var n := 0
	func _init(p: PackedVector2Array) -> void:
		pts = p
		cut.resize(N)
		passed.resize(N)
	func progress() -> float:
		return minf(1, cut_n / float(N) / NEED)
	func precision() -> float:
		return 0.0 if n == 0 else clampf(100 * (1 - sum / n / ACC), 0, 100)
	## Abstand eines Punkts zur Umrisslinie
	func far(p: Vector2) -> float:
		var best := INF
		for i in N:
			var a := pts[i]
			var d := pts[(i + 1) % N] - a
			var l := d.length_squared()
			var t := clampf((p - a).dot(d) / (l if l > 0 else 1.0), 0, 1)
			best = minf(best, (a + d * t - p).length_squared())
		return sqrt(best)
	func add(p: Vector2, d: float) -> bool:
		sum += minf(d, ACC)
		n += 1
		return d < TOL
	func stamp(p: Vector2) -> bool:
		var got := false
		for i in N:
			if not cut[i] and pts[i].distance_to(p) < TOL * 1.2:
				cut[i] = 1
				cut_n += 1
				got = true
		return got
	## Ist die Linie einmal herum und trifft sich selbst wieder?
	func closed(p: Vector2, lines: Array) -> bool:
		if passed_n < N:
			for i in N:
				if not passed[i] and pts[i].distance_to(p) < NEAR:
					passed[i] = 1
					passed_n += 1
			if passed_n < N:
				return false
		for k in lines.size():
			# Das gerade erst gezogene Stück zählt nicht als Treffer
			for i in lines[k].size() - (22 if k == lines.size() - 1 else 0):
				if lines[k][i].distance_to(p) < JOIN:
					return true
		return false

static func _raw(which: String) -> Array:
	var out := []
	match which:
		"Stern":
			for i in 10:
				var a := i / 10.0 * TAU
				var q := 0.48 if i % 2 else 1.02
				out.append([sin(a) * q, -cos(a) * q])
		"Herz":
			for i in 80:
				var t := i / 80.0 * TAU
				out.append([16 * pow(sin(t), 3) / 16.5, -(13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t)) / 16.5 + 0.1])
		"Tanne":
			out = [[0, -1.05], [0.45, -0.45], [0.25, -0.45], [0.75, 0.15], [0.45, 0.15], [0.95, 0.75], [0.2, 0.75], [0.2, 1.05], [-0.2, 1.05], [-0.2, 0.75], [-0.95, 0.75], [-0.45, 0.15], [-0.75, 0.15], [-0.25, -0.45], [-0.45, -0.45]]
		"Mond":
			# Sichel: großer Kreis minus versetzter Kreis, etwas schräg gestellt
			const R2 := 0.8
			const D := 0.52
			var ix := (1 - R2 * R2 + D * D) / (2 * D)
			var iy := sqrt(1 - ix * ix)
			var a0 := atan2(iy, ix)
			for i in 61:
				var a := a0 + i / 60.0 * (TAU - 2 * a0)
				out.append([cos(a), sin(a)])
			var b0 := atan2(iy, ix - D)
			for i in 51:
				var a := TAU - b0 - i / 50.0 * (TAU - 2 * b0)
				out.append([D + cos(a) * R2, sin(a) * R2])
			var c := cos(-0.35)
			var s := sin(-0.35)
			out = out.map(func(p: Array) -> Array: return [(p[0] + 0.2) * c - p[1] * s, (p[0] + 0.2) * s + p[1] * c])
		"Blume":
			for i in 90:
				var a := i / 90.0 * TAU
				var q := 0.72 + 0.28 * cos(a * 6)
				out.append([sin(a) * q, -cos(a) * q])
	return out

## Der Keks dieser Runde: [Name, Punkte], gleichmäßig verteilt
static func shape(sd: int) -> Array:
	var which: String = Rng.new(sd).pick(["Stern", "Herz", "Tanne", "Mond", "Blume"])
	var p := _raw(which)
	p.append(p[0])
	var seg := []
	var total := 0.0
	for i in range(1, p.size()):
		var d := sqrt(pow(p[i][0] - p[i - 1][0], 2) + pow(p[i][1] - p[i - 1][1], 2))
		seg.append(d)
		total += d
	var out := PackedVector2Array()
	var i := 0
	var acc := 0.0
	for k in N:
		var want := k / float(N) * total
		while i < seg.size() - 1 and acc + seg[i] < want:
			acc += seg[i]
			i += 1
		var f: float = (want - acc) / seg[i] if seg[i] else 0.0
		out.append(Vector2(p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f) * SCALE)
	return [which, out]

## Ein Bot fährt den Umriss mit wackelnder Hand nach und wird genauso gewertet wie Menschen
static func trace(d_: String, sd: int, id: String) -> Dictionary:
	var s: PackedVector2Array = shape(sd)[1]
	var w := Work.new(s)
	var rng := sim_rng(sd, "cookie:" + id)
	var sg: float = skill(d_, 0.12, 0.085, 0.06)
	var tau_: float = skill(d_, 0.7, 0.85, 1.0)
	var speed: float = skill(d_, 0.00053, 0.00067, 0.00081) * (0.9 + rng.next() * 0.2)
	var bias := rng.gauss(0, sg * 0.35)
	var steps := []
	var lines := []
	var times := []
	var lift := true
	var t := 700 + rng.next() * 700
	var o := 0.0
	var last_ := -1000.0
	const STEP := 0.05
	var i := rng.whole(0, N - 1)
	var u := 0.0
	var worth := func() -> float: return r(w.precision() * w.progress(), 10)
	for lap in 3:
		var walked := 0
		while walked < N:
			u += STEP
			while u >= s[i].distance_to(s[(i + 1) % N]):
				u -= s[i].distance_to(s[(i + 1) % N])
				i = (i + 1) % N
				walked += 1
			var a := s[i]
			var e := s[(i + 1) % N] - a
			var l := e.length()
			var f := u / l if l else 0.0
			var side := Vector2(-e.y, e.x) / (l if l else 1.0)
			# Seitliches Wackeln: zieht zur Mitte zurück, bekommt immer neue kleine Stöße
			o += (-o * STEP) / tau_ + sg * sqrt((2 * STEP) / tau_) * rng.gauss(0, 1)
			var p := a + e * f + side * (o + bias)
			t += STEP / speed
			# In der zweiten Runde nur offene Stellen nachfahren
			if lap > 0 and w.cut[i]:
				lift = true
				continue
			if lift:
				lines.append([])
				times.append([])
				lift = false
			var line: Array = lines[-1]
			var d := w.far(p)
			var hit := w.add(p, d)
			if line.is_empty() or line[-1].distance_to(p) >= 0.04:
				line.append(p)
				times[-1].append(r(t))
			if hit:
				w.stamp(p)
			if t - last_ >= 200:
				last_ = t
				steps.append([r(t), worth.call()])
			if t >= LONG:
				return {score = worth.call(), fin = LONG, steps = steps, extra = lines, times = times}
			if w.closed(p, lines) or w.progress() >= 1:
				var v := r(w.precision(), 10)
				steps.append([r(t), v])
				return {score = v, fin = r(t), steps = steps, extra = lines, times = times}
	return {score = worth.call(), fin = LONG, steps = steps, extra = lines, times = times}

func scene() -> void:
	var sh := shape(Net.game_seed)
	name_ = sh[0]
	pts = sh[1]
	work = Work.new(pts)
	Kulisse.around(self, "cookie", "back", -0.25)
	var b := Bau.new().m(Bau.cyl(R + 0.45, R + 0.5, 0.12, 48), "fff6e6", 0, -0.2).m(Bau.cyl(R, R, 0.26, 56), "e8b878").m(Bau.cyl(R + 0.02, R - 0.03, 0.18, 56), "d9a25f", 0, -0.02)
	# Streusel, fest pro Runde
	var rr := Rng.new(Net.game_seed * 7)
	for i in 60:
		var c: String = rr.pick(["ffd166", "ef476f", "06d6a0", "3a86ff", "ffffff"])
		var a := rr.next() * TAU
		var d := sqrt(rr.next()) * R * 0.94
		b.m(Bau.rbox(0.105, 0.03, 0.036, 0.012), c, cos(a) * d, TOP, sin(a) * d, {ry = rr.next() * 3})
	# Vorlage gestrichelt
	for i in range(0, N, 2):
		var p := pts[i]
		var e := pts[(i + 1) % N] - p
		var m := p + e / 2
		b.m(Bau.box(e.length() * 1.15, 0.012, 0.045), "a86f3e", m.x, TOP + 0.004, m.y, {ry = -e.angle()})
	b.node(self)
	line_ = Kit.add(self, ArrayMesh.new(), Bau.mat())
	needle = Bau.new().m(Bau.cone(0.06, 0.5, 10), "c9c4d6", 0, 0.25, 0, {rx = PI}).m(Bau.cyl(0.11, 0.11, 0.7, 12), "ef476f", 0, 0.85).node(self)
	needle.visible = false

func look(snap: bool) -> void:
	var f := R + 0.5
	main.aim(Vector3(0, 0, 0.1), 83, 0, [Vector3(-f, 0, 0), Vector3(f, 0, 0), Vector3(0, 0, -f), Vector3(0, 0, f)], 0.13, 0.04, snap)

func my_score() -> float:
	return r(work.precision() * work.progress(), 10)
func fmt(v: float) -> String:
	return "%d %%" % roundi(v)

## Die eigene Linie als flaches Band
func _line() -> void:
	var b := Bau.new()
	for l: Array in strokes:
		var v := PackedVector3Array()
		var n := PackedVector3Array()
		var ix := PackedInt32Array()
		for i in l.size():
			var a: Vector2 = l[maxi(0, i - 1)]
			var c: Vector2 = l[mini(l.size() - 1, i + 1)]
			var d := (c - a).normalized() if a != c else Vector2.RIGHT
			var q := Vector2(-d.y, d.x) * 0.032
			var p: Vector2 = l[i]
			v.append_array([Vector3(p.x - q.x, TOP + 0.02, p.y - q.y), Vector3(p.x + q.x, TOP + 0.02, p.y + q.y)])
			n.append_array([Vector3.UP, Vector3.UP])
			if i:
				var k := i * 2
				ix.append_array([k - 2, k - 1, k, k, k - 1, k + 1, k - 2, k, k - 1, k, k + 1, k - 1])
		if ix.size():
			b.m([v, n, ix], "5a3418")
	line_.mesh = b.mesh()

func touch(_i: int, at: Vector2, down: bool, _t: float) -> void:
	last = Vector2.INF
	if down:
		_trace(at)
	else:
		cutting = false
		needle.visible = false
func drag(_i: int, at: Vector2, _t: float) -> void:
	_trace(at)

func _trace(at: Vector2) -> void:
	if ready_ or not plays or now <= 0 or over.has(me):
		return
	var g: Vector3 = main.under(at, TOP)
	# Auf dem Handy: Nadel etwas über dem Finger, damit man die Linie sieht
	var p := Vector2(g.x, g.z - (0.35 if DisplayServer.is_touchscreen_available() else 0.0))
	needle.visible = true
	needle.position = Vector3(p.x, TOP, p.y)
	if p.length() > R + 0.1:
		last = Vector2.INF
		cutting = false
		return
	if not cutting:
		# Ansetzen geht nur auf der Linie
		if work.far(p) > TOL * 1.6:
			last = Vector2.INF
			return
		cutting = true
		last = Vector2.INF
		strokes.append([])
	var first := last == Vector2.INF
	var from := p if first else last
	var n := maxi(1, ceili(p.distance_to(from) / 0.05))
	var l: Array = strokes[-1]
	var closed := false
	for k in range(0 if first else 1, n + 1):
		var q := from.lerp(p, k / float(n))
		var hit := work.add(q, work.far(q))
		if l.is_empty() or l[-1].distance_to(q) >= 0.04:
			l.append(q)
			dirty = true
		if work.closed(q, strokes):
			closed = true
		if hit and work.stamp(q):
			dirty = true
	last = p
	if dirty:
		tick += 1
		if tick % 4 == 0:
			Sfx.play("tap")
	if closed or work.progress() >= 1:
		_end(true)

func _end(full: bool) -> void:
	ready_ = true
	whole = full
	needle.visible = false
	var v := r(work.precision(), 10) if full else my_score()
	if full:
		_pop()
		Sfx.play("good")
		Sfx.buzz(120)
		main.say("%s ausgestochen: %d %% genau!" % [name_, roundi(v)], 2.0)
	else:
		Sfx.play("minus")
		main.say("Zeit um! %d %% vom Umriss geschafft" % floori(work.progress() * 100), 2.0)
	live[me] = v
	_tell(true)
	done(v)

## Das ausgestochene Stück springt heraus
func _pop() -> void:
	piece = Bau.one(Bau.shape(Array(pts).map(func(p: Vector2) -> Vector2: return Vector2(p.x, -p.y)), 0.26), "f2c98f", {rx = -PI / 2}).node(self)
	piece_t = 0.0
	puff(Vector3(0, 0.6, 0), ["ffd166", "ff5d8f", "3a86ff", "2bd46f"], 30, 4, 6)

func _tell(at_once := false) -> void:
	if not at_once and time - pushed < 0.25:
		return
	pushed = time
	# Je Punkt zwei Byte, das reicht zum Zuschauen
	var pack := strokes.map(func(l: Array) -> PackedByteArray:
		var b := PackedByteArray()
		for p: Vector2 in l:
			b.append(clampi(int((p.x / 2.4 + 1) * 127.5), 0, 255))
			b.append(clampi(int((p.y / 2.4 + 1) * 127.5), 0, 255))
		return b)
	mirror([pack, work.progress(), work.precision(), whole], true)

static func _lines(packed: Array) -> Array:
	return packed.map(func(b: PackedByteArray) -> Array: return range(b.size() / 2).map(func(i: int) -> Vector2: return (Vector2(b[i * 2], b[i * 2 + 1]) / 127.5 - Vector2.ONE) * 2.4))

## Alle Kekse für die Ergebnisseite: Spieler -> gezogene Linien
func gallery() -> Dictionary:
	var out := {}
	for id: int in ids:
		if id == me and plays:
			out[id] = strokes
		elif seen.has(id):
			out[id] = _lines(seen[id][1][0])
		elif traces.has(id):
			# Kam das Ende dazwischen, nur was bis dahin gezogen war
			var till: float = traces[id].fin if now * 1000 >= traces[id].fin else now * 1000
			var l := []
			for k in traces[id].extra.size():
				l.append(range(traces[id].extra[k].size()).filter(func(i: int) -> bool: return traces[id].times[k][i] <= till).map(func(i: int) -> Vector2: return traces[id].extra[k][i]))
			out[id] = l
	return out

## Ein Keks von oben
class Bild extends Control:
	var pts: PackedVector2Array
	var lines: Array
	func _init(pts_: PackedVector2Array, lines_: Array, side: float) -> void:
		pts = pts_
		lines = lines_
		custom_minimum_size = Vector2(side, side)
		mouse_filter = Control.MOUSE_FILTER_IGNORE
	func _draw() -> void:
		var q := minf(size.x, size.y) / 2 / (R + 0.15)
		# Selbst vergrößert statt mit draw_set_transform, sonst verschwimmen die geglätteten Ränder
		draw_set_transform(size / 2)
		draw_circle(Vector2.ZERO, (R + 0.13) * q, Kit.INK, true, -1, true)
		draw_circle(Vector2.ZERO, R * q, Color("e8b878"), true, -1, true)
		for i in range(0, N, 4):
			draw_line(pts[i] * q, pts[(i + 2) % N] * q, Color("a86f3e"), 0.07 * q, true)
		for l: Array in lines:
			if l.size() > 1:
				draw_polyline(PackedVector2Array(l.map(func(p: Vector2) -> Vector2: return p * q)), Color("5a3418"), 0.11 * q, true)

func draw(dt: float, t: float) -> void:
	if plays and t > 0 and not over.has(me):
		live[me] = my_score()
		_tell()
		if t >= end_at():
			_end(false)
	var part := work.progress()
	var fine := work.precision()
	if not plays and seen.has(who):
		var s: Array = seen[who][1]
		part = s[1]
		fine = s[2]
		if s[0].size() != strokes.size() or (s[0].size() and s[0][-1].size() / 2 != strokes[-1].size()):
			strokes = _lines(s[0])
			dirty = true
		if s[3] and not whole:
			whole = true
			_pop()
	if dirty:
		dirty = false
		_line()
	if piece:
		piece_t += dt
		piece.position = Vector3(piece_t * 4, sin(minf(1, piece_t / 0.7) * PI) * 1.4 - maxf(0, piece_t - 0.7) * 6, 0)
		piece.rotation.z = piece_t * 3
		if piece_t > 1.6:
			piece.queue_free()
			piece = null
	# Ist jemand fertig, laufen für alle anderen noch fünf Sekunden
	var quick := 0
	var at := INF
	for id: int in ids:
		var f: float = over[id][1] if over.has(id) else traces[id].fin / 1000 if traces.has(id) and traces[id].fin < LONG else INF
		if f <= t and f < at:
			at = f
			quick = id
	if quick and plays and quick != me and not over.has(me):
		main.info("%s ist fertig! Noch %d s" % [Net.animal(quick)[1], ceili(maxf(0, end_at() - t))], 1 - (t - at) / 5.0, Color("ff8fab"))
	elif t > 0:
		main.info("Umriss %d %%  ·  genau %s" % [floori(part * 100), "%d %%" % roundi(fine) if part > 0 else "–"], part)
