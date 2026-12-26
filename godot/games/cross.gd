extends SoloGame
## Hüpf-Parcours: über Straßen und Flüsse zum Ziel. Alle laufen gleichzeitig, jeder auf seinem eigenen Feld.
## Tippen oder hoch wischen = vor, runter = zurück, links und rechts wischen = zur Seite.

const ROWS := 26
const LONG := 40.0
const COLS := 4
const WRAP := 9.0
const SPAN := 18.0
const HOP := 0.14
const STUN := 0.9
## So weit darf ein Bot auf einem Baumstamm abtreiben
const DRIFT := 3.0
const DT := 1.0 / 30
const TICKS := 1200
const CARS := ["ef476f", "3a86ff", "ffd166", "2bd46f", "9b5de5", "ff9f1c"]
var rows: Array = []
var goal := ROWS
var run := Runner.new(true)
var sim_t := 0.0
var queued := ""
var down_at := {}
var boats: Array = []
var body: Node3D
var face := PI
var cam := Vector2.ZERO
var shown := Vector2.ZERO
var bar: Bar
var last_row := 0
var stunned := false
var hop_t := 1.0

## Wer da läuft: Reihe, Spalte, Sprung [von x, von Reihe, nach Reihe, nach x, Anteil]
class Runner:
	var row := 0
	var x := 0.0
	var free_ := false
	var hop: Array = []
	var stun := 0.0
	var top := 0
	var fin := -1.0
	func _init(f: bool) -> void:
		free_ = f
	func score() -> float:
		return 1000 + SoloGame.r((LONG * 1000 - fin) / 100) if fin >= 0 and fin <= LONG * 1000 else float(mini(top, ROWS))

## Leiste am Rand: Ziel oben, jeder Spieler ein Punkt
class Bar extends Control:
	var dots: Array = []
	func _draw() -> void:
		var h := size.y * 0.42
		var x := size.x - 62
		var y := size.y * 0.27
		draw_rect(Rect2(x - 9, y, 18, h), Color(Kit.INK, 0.45))
		draw_rect(Rect2(x - 6, y + 3, 12, h - 6), Color(1, 1, 1, 0.5))
		for i in 6:
			draw_rect(Rect2(x - 24 + (i % 3) * 16, y - 34 + (i / 3) * 16, 16, 16), Kit.INK if i % 2 else Color.WHITE)
		for d: Array in dots:
			var at := Vector2(x + d[2], y + h * (1 - d[0]))
			draw_circle(at, 25 if d[4] else 20, Kit.INK)
			draw_circle(at, 21 if d[4] else 16, d[1])
			draw_string(Ui.head, at + Vector2(-20, 8), d[3], HORIZONTAL_ALIGNMENT_CENTER, 40, 20 if d[4] else 22, Color.WHITE if d[1].get_luminance() < 0.45 else Kit.INK)

# ---------- Strecke ----------

static func course(sd: int) -> Array:
	var rng := Rng.new(sd)
	var out := [{kind = "grass", v = 0.0, movers = [], block = []}]
	var dir := 1 if rng.chance(0.5) else -1
	var last := ""
	while out.size() < ROWS:
		# Abschnitt: Straße oder Fluss, danach eine sichere Wiese
		var kind := "road"
		if last == "road":
			kind = "river" if rng.chance(0.7) else "road"
		elif last == "":
			kind = "road" if rng.chance(0.5) else "river"
		last = kind
		for k in mini(ROWS - out.size(), rng.whole(2, 4)):
			dir = -dir
			var movers := []
			var v := 0.0
			if kind == "road":
				v = (1.6 + rng.next() * 2.4) * dir
				var x := -WRAP + rng.next() * 2
				while x < WRAP - 2:
					var l := 2 if rng.chance(0.25) else 1
					movers.append({x0 = x + l / 2.0, len = l, off = -1.0})
					x += l + 2.6 + rng.next() * 3.2
			else:
				v = (1.0 + rng.next() * 1.5) * dir
				var barrels := rng.chance(0.35)
				var x := -WRAP + rng.next() * 1.5
				while x < WRAP - 2.5:
					var l := rng.whole(2, 3) if barrels else rng.whole(2, 4)
					# off >= 0: Fässer, die regelmäßig abtauchen
					movers.append({x0 = x + l / 2.0, len = l, off = rng.next() * 4.2 if barrels else -1.0})
					x += l + 1.4 + rng.next() * 1.8
			out.append({kind = kind, v = v, movers = movers, block = []})
		if out.size() < ROWS:
			var block := []
			for k in rng.whole(1, 3):
				var c := rng.whole(-COLS, COLS)
				if not block.has(c):
					block.append(c)
			for c: int in [-COLS - 2, COLS + 2]:
				if rng.chance(0.4):
					block.append(c)
			out.append({kind = "grass", v = 0.0, movers = [], block = block})
	out.append({kind = "goal", v = 0.0, movers = [], block = []})
	return out

static func mover_x(row: Dictionary, m: Dictionary, t: float) -> float:
	return fmod(fmod(m.x0 + row.v * t + WRAP, SPAN) + SPAN, SPAN) - WRAP

## Fässer: 0 = oben, bis 1 = wackelt, 1 = unter Wasser
static func sunk(m: Dictionary, t: float) -> float:
	if m.off < 0:
		return 0.0
	var p := fmod(t + m.off, 4.2)
	return 1.0 if p >= 3.2 else (p - 2.6) / 0.6 if p >= 2.6 else 0.0

## Abstand auf dem Kreis (wegen des Umlaufens)
static func far(a: float, b: float) -> float:
	var d := fmod(a - b, SPAN)
	return d - SPAN if d > WRAP else d + SPAN if d < -WRAP else d

static func stands(row: Dictionary, x: float, t: float) -> bool:
	for m: Dictionary in row.movers:
		if sunk(m, t) < 1 and absf(far(x, mover_x(row, m, t))) <= m.len / 2.0 + 0.12:
			return true
	return false

static func hits(row: Dictionary, x: float, t: float) -> bool:
	for m: Dictionary in row.movers:
		if absf(far(x, mover_x(row, m, t))) < m.len / 2.0 + 0.32:
			return true
	return false

# ---------- Laufen, für Menschen und Bots gleich ----------

static func blocked(rs: Array, i: int, x: float) -> bool:
	return rs[i].kind in ["grass", "goal"] and rs[i].block.has(int(r(x)))

## Nächste freie Spalte auf einer Wiese
static func free_col(rs: Array, i: int, x: float) -> int:
	var c := clampi(int(r(x)), -COLS, COLS)
	var d := 0
	while d <= COLS * 2 and blocked(rs, i, c):
		c = clampi(c + (d if d % 2 else -d), -COLS, COLS)
		d += 1
	return c

static func can(rs: Array, q: Runner, t: float) -> bool:
	return q.hop.is_empty() and q.stun <= 0 and q.fin < 0 and t * 1000 <= LONG * 1000

## Freies Hüpfen: f, b, l, r. Rückgabe: "ok", "blocked" (Baum im Weg) oder ""
static func jump(rs: Array, q: Runner, d: String, t: float) -> String:
	if not can(rs, q, t):
		return ""
	var to := q.row + (1 if d == "f" else -1 if d == "b" else 0)
	# Auf dem Baumstamm hüpft man von da aus, wo man gerade steht
	var x := q.x + (-1 if d == "l" else 1 if d == "r" else 0)
	if to < 0 or to > rs.size() - 1:
		return ""
	if rs[to].kind != "river":
		x = r(x)
	x = clampf(x, -COLS, COLS)
	if absf(x - q.x) < 0.05 and to == q.row:
		return ""
	if blocked(rs, to, x):
		return "blocked"
	q.hop = [q.x, q.row, to, x, 0.0]
	return "ok"

static func _die(rs: Array, q: Runner, why: String) -> String:
	q.hop = []
	q.stun = STUN
	while q.row > 0 and rs[q.row].kind != "grass":
		q.row -= 1
	q.x = free_col(rs, q.row, q.x if q.free_ else 0.0)
	return why

## Ein Zeitschritt: "car", "water", "land", "goal" oder ""
static func step(rs: Array, q: Runner, t: float, dt: float) -> String:
	if q.fin >= 0:
		return ""
	if q.stun > 0:
		q.stun = maxf(0, q.stun - dt)
		return ""
	if q.hop.size():
		var from: Dictionary = rs[q.hop[1]]
		# Absprung vom Baumstamm: Man treibt während des Sprungs mit
		if q.free_ and from.kind == "river":
			q.hop[0] += from.v * dt
			if rs[q.hop[2]].kind == "river":
				q.hop[3] += from.v * dt
		q.hop[4] += dt / HOP
		var k := minf(1, q.hop[4])
		q.x = q.hop[0] + (q.hop[3] - q.hop[0]) * k
		if k < 1:
			return ""
		var tl := t + dt
		q.row = q.hop[2]
		q.x = q.hop[3]
		q.hop = []
		var on: Dictionary = rs[q.row]
		if on.kind == "river" and not stands(on, q.x, tl):
			return _die(rs, q, "water")
		if on.kind == "road" and hits(on, q.x, tl):
			return _die(rs, q, "car")
		q.top = maxi(q.top, q.row)
		if on.kind == "goal":
			q.fin = r(tl * 1000)
			return "goal"
		return "land"
	var row: Dictionary = rs[q.row]
	if row.kind == "river":
		if not stands(row, q.x, t):
			return _die(rs, q, "water")
		q.x += row.v * dt
		if absf(q.x) > (COLS + 0.6 if q.free_ else DRIFT):
			return _die(rs, q, "water")
	elif row.kind == "road" and hits(row, q.x, t):
		return _die(rs, q, "car")
	return ""

# ---------- Bots ----------

## Gibt es nach einer Landung in Reihe from zum Takt tl einen Weg bis zur nächsten Wiese?
static func _safe(rs: Array, from: int, tl: int) -> bool:
	const H := 5
	var end := mini(tl + 240, TICKS)
	# landed[t] = 1: Zu diesem Takt kann man in der Reihe ankommen
	var landed := PackedByteArray()
	landed.resize(end + 1 + H)
	if tl <= end:
		landed[tl] = 1
	for i in range(from, rs.size()):
		var row: Dictionary = rs[i]
		if row.kind == "grass" or row.kind == "goal":
			return true
		var next := PackedByteArray()
		next.resize(end + 1 + H)
		var any := false
		if row.kind == "road":
			if not row.has("hit"):
				var hit := PackedByteArray()
				hit.resize(TICKS + 1)
				for t in TICKS + 1:
					hit[t] = 1 if hits(row, 0, t * DT) else 0
				row.hit = hit
			var hit_: PackedByteArray = row.hit
			var alive := false
			for t in range(tl, end + 1):
				if landed[t]:
					alive = true
				if hit_[t]:
					alive = false
				elif alive and t + H <= end:
					next[t + H] = 1
					any = true
		else:
			# Auf dem Wasser treibt man mit: Entscheidend ist nur, worauf man landet und wann es abtaucht
			var stay := floori((DRIFT - 0.2) / (absf(row.v) * DT))
			var reach := -1
			for t in range(tl, end + 1):
				if landed[t]:
					for m: Dictionary in row.movers:
						if absf(far(0, mover_x(row, m, t * DT))) <= m.len / 2.0 + 0.12:
							reach = maxi(reach, mini(t + stay, _dive(m, t) - 1))
				if t <= reach and t + H <= end:
					next[t + H] = 1
					any = true
		if not any:
			return false
		landed = next
		tl += H
	return true

## Erster Takt ab t, zu dem die Fässer unter Wasser sind
static func _dive(m: Dictionary, t: int) -> int:
	if m.off < 0:
		return 1 << 30
	if not m.has("dive"):
		var d := PackedInt32Array()
		d.resize(TICKS + 1)
		var n := 1 << 30
		for i in range(TICKS, -1, -1):
			if sunk(m, i * DT) >= 1:
				n = i
			d[i] = n
		m.dive = d
	return m.dive[t]

static var _rows := {}
static func trace(d: String, sd: int, id: String) -> Dictionary:
	if not _rows.has(sd):
		_rows = {sd: course(sd)}
	var rs: Array = _rows[sd]
	var rng := old_rng(sd, id)
	var think: float = skill(d, 2.0, 1.75, 1.1)
	var fast: float = skill(d, 0.14, 0.12, 0.06)
	var err: float = skill(d, 0.05, 0.045, 0.015)
	var q := Runner.new(false)
	var t := 0.0
	var next := 0.25
	var steps := []
	var had := 0.0
	# Für Zuschauer: Reihe, Spalte, Sprunghöhe und ob benommen, in jedem Takt
	var zs := PackedFloat32Array()
	var xs := PackedFloat32Array()
	var ks := PackedFloat32Array()
	var st := PackedByteArray()
	while t + DT <= LONG + 1:
		if q.hop.is_empty() and q.stun <= 0 and q.fin < 0 and t >= next:
			var wait := (think if rs[q.row].kind == "grass" else fast) * (0.7 + 0.6 * rng.next())
			next = t + wait
			# Fehlerquote pro Sekunde, egal wie oft der Bot nachdenkt
			var blunder := rng.next() < err * wait
			if (blunder or _safe(rs, q.row + 1, int(r(t / DT)) + 5)) and can(rs, q, t) and q.row < rs.size() - 1:
				q.hop = [q.x, q.row, q.row + 1, free_col(rs, q.row + 1, 0), 0.0]
				next = t + HOP + (think * (0.5 + 0.5 * rng.next()) if rs[q.row + 1].kind == "grass" else fast)
		step(rs, q, t, DT)
		t += DT
		if q.score() != had:
			had = q.score()
			steps.append([r(t * 1000), had])
		zs.append(lerpf(q.hop[1], q.hop[2], minf(1, q.hop[4])) if q.hop.size() else float(q.row))
		xs.append(q.x)
		ks.append(minf(1, q.hop[4]) if q.hop.size() else 1.0)
		st.append(1 if q.stun > 0 else 0)
	return {score = q.score(), fin = q.fin if q.fin >= 0 else LONG * 1000, steps = steps, z = zs, x = xs, k = ks, s = st}

# ---------- Szene ----------

func scene() -> void:
	rows = course(Net.game_seed)
	goal = rows.size() - 1
	main.world("wiese")
	Kulisse.ground(self, "wiese", -0.45)
	const W := 34.0
	var b := Bau.new()
	var water := Kit.shader("wasser")
	water.set_shader_parameter("tief", Color("2288b4"))
	water.set_shader_parameter("flach", Color("3fb4d6"))
	var stream := PlaneMesh.new()
	stream.size = Vector2(W, 1)
	for i in rows.size():
		var row: Dictionary = rows[i]
		if row.kind == "river":
			var p := Kit.add(self, stream, water, Vector3(0, -0.2, -i))
			p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			gather(p)
		elif row.kind == "road":
			b.m(Bau.box(W, 0.4, 1), "565268", 0, -0.21, -i)
			if rows[i + 1].kind == "road":
				var x := -W / 2
				while x < W / 2:
					b.m(Bau.box(0.6, 0.02, 0.06), "ffffff", x, 0, -i - 0.5)
					x += 1.4
		else:
			b.m(Bau.box(W, 0.4, 1), "ffe08a" if row.kind == "goal" else "86cf6c" if i % 2 else "7cc464", 0, -0.2, -i)
			for c: int in row.block:
				if absi(c + i) % 3:
					b.put(Bau.tree(Color("3f9d56") if absi(c + i) % 2 else Color("5bb75b")), c, 0, -i, 0.82)
				else:
					b.m(Bau.ico(0.38, 0), "b3b0c0", c, 0.25, -i)
	# Hinter dem Start und hinter dem Ziel geht die Wiese weiter
	b.m(Bau.box(W, 0.4, 14), "7cc464", 0, -0.2, 7.5).m(Bau.box(W, 0.4, 14), "86cf6c", 0, -0.2, -goal - 7.5)
	for q: Array in [[-1.7, 5], [1.4, 3.4], [-5, 2.4], [5, 2.6], [0, 6.6], [-3, -goal - 3], [2.6, -goal - 2.4], [5.2, -goal - 4], [-5.4, -goal - 5]]:
		b.put(Bau.tree(), q[0], 0, q[1])
	for q: Array in [[-3.4, 3.8, Bau.PINK], [3.4, 4.4, Bau.BLUE], [-8.5, 3.4, Bau.VIOLET], [8.8, 3.6, Bau.ORANGE], [0.2, -goal - 5, Bau.SUN], [-8, -goal - 4, Bau.BLUE], [8.2, -goal - 4.4, Bau.PINK]]:
		b.put(Kulisse.tent(q[2]), q[0], 0, q[1], 0.95)
	Kulisse.meadow(b, 150, -10, 10, 0.9, 5)
	Kulisse.meadow(b, 130, -10, 10, -goal - 8, -goal - 1.2, 9)
	for k: int in [-1, 1]:
		b.m(Bau.rbox(0.2, 2.4, 0.2, 0.05), "ffffff", k * (COLS + 0.6), 1.2, -goal - 0.3)
	for i in 23:
		b.m(Bau.box(0.4, 0.44, 0.08), "1d1b26" if i % 2 else "ffffff", (i - 11) * 0.4, 2.3, -goal - 0.3, {lit = 0.2})
	b.node(self)
	# Neben dem Spielfeld ist es dunkler: Wer dort hintreibt, fällt ins Wasser
	var dim := StandardMaterial3D.new()
	dim.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	dim.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	dim.albedo_color = Color(Kit.INK, 0.2)
	for k: int in [-1, 1]:
		var q := QuadMesh.new()
		q.size = Vector2(12, rows.size() + 28)
		var d := Kit.add(self, q, dim, Vector3(k * (COLS + 0.5 + 6), 0.03, -goal / 2.0), Vector3(-PI / 2, 0, 0))
		d.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var kept := {}
	for i in rows.size():
		for k in rows[i].movers.size():
			var m: Dictionary = rows[i].movers[k]
			var way := 1 if rows[i].v > 0 else -1
			var col: String = CARS[(i * 3 + k) % CARS.size()]
			var key := "%s %d %d %s" % [col, m.len, way, m.off >= 0] if rows[i].kind == "road" else "%d %s" % [m.len, m.off >= 0]
			if not kept.has(key):
				kept[key] = (_car(m.len, way, col) if rows[i].kind == "road" else _boat(m.len, m.off >= 0)).mesh()
			boats.append([rows[i], m, gather(Kit.add(self, kept[key], Bau.mat(), Vector3(0, 0 if rows[i].kind == "road" else -0.12, -i)))])
	var id := _shown()
	body = Node3D.new()
	add_child(body)
	hang(body, fig(id, 0.5))
	hang(body, tag(id, 0.0055), Vector3(0, 1.3, 0))
	body.get_child(0).rotation.y = PI
	bar = Bar.new()
	overlay(bar)

## Auf dem Fernseher sieht man den Vordersten, sonst sich selbst oder den, dem man zuschaut
func _shown() -> int:
	return who if ids.has(who) else ids[0]

static func _car(l: int, way: int, col: String) -> Bau:
	var long := l * 0.92
	var big := l > 1
	var x := way * (long / 2 - 0.3) if big else 0.0
	var b := Bau.new().m(Bau.rbox(long, 0.38, 0.72, 0.1), col, 0, 0.32, 0, {lit = 0.1}).m(Bau.rbox(0.6 if big else long * 0.55, 0.3, 0.62, 0.07), col if big else "d8f1ff", x, 0.65, 0, {lit = 0.1})
	b.m(Bau.rbox(0.62 if big else long * 0.5, 0.07, 0.6, 0.03), col, x, 0.83, 0, {lit = 0.1})
	if big:
		b.m(Bau.rbox(long - 0.7, 0.55, 0.7, 0.05), "f3eee2", -way * 0.33, 0.7)
	for z: int in [-1, 1]:
		b.m(Bau.box(0.06, 0.12, 0.16), "fff2a8", way * long / 2, 0.34, z * 0.22, {lit = 0.8})
		for q: int in [-1, 1]:
			b.m(Bau.cyl(0.14, 0.14, 0.1, 12), "2b2340", q * (long / 2 - 0.2), 0.14, z * 0.36, {rx = PI / 2})
	return b

static func _boat(l: int, barrels: bool) -> Bau:
	var b := Bau.new()
	if barrels:
		for k in l:
			var x := k - (l - 1) / 2.0
			b.m(Bau.cyl(0.36, 0.36, 0.55, 16), "ef476f" if k % 2 else "ff7a59", x).m(Bau.cyl(0.37, 0.37, 0.08, 16), "2b2340", x).m(Bau.cyl(0.29, 0.29, 0.03, 16), "ffb199", x, 0.27)
	else:
		b.m(Bau.cyl(0.33, 0.33, l * 0.96, 14), "9a6a3d", 0, 0, 0, {rz = PI / 2})
		for k: int in [-1, 1]:
			b.m(Bau.cyl(0.28, 0.28, 0.02, 14), "e3c16f", k * (l * 0.48 + 0.01), 0, 0, {rz = PI / 2})
		for k in l:
			b.m(Bau.box(0.3, 0.02, 0.05), "7f5530", k - (l - 1) / 2.0 + 0.1, 0.32, 0.06 if k % 2 else -0.08)
	return b

func my_score() -> float:
	return run.score()
func fmt(v: float) -> String:
	return "im Ziel" if v >= 1000 else str(floori(v))

# ---------- Eingabe ----------

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if down:
		down_at[i] = at
	elif down_at.has(i):
		_swipe(i, at, true)
func drag(i: int, at: Vector2, _t: float) -> void:
	if down_at.has(i):
		_swipe(i, at, false)
## Ein Wischer zählt, sobald er lang genug ist, ein Tippen beim Loslassen
func _swipe(i: int, at: Vector2, up: bool) -> void:
	var d: Vector2 = at - down_at[i]
	var v: Vector2 = main.size()
	if maxf(absf(d.x), absf(d.y)) > minf(v.x, v.y) * 0.08:
		go(("l" if d.x < 0 else "r") if absf(d.x) > absf(d.y) else "f" if d.y < 0 else "b")
		down_at.erase(i)
	elif up:
		go("f")
		down_at.erase(i)
func _unhandled_key_input(e: InputEvent) -> void:
	if e.pressed and not e.is_echo():
		match e.physical_keycode:
			KEY_UP, KEY_W, KEY_SPACE: go("f")
			KEY_DOWN, KEY_S: go("b")
			KEY_LEFT, KEY_A: go("l")
			KEY_RIGHT, KEY_D: go("r")

func go(d: String) -> void:
	if not plays or now <= 0 or over.has(me):
		return
	if run.hop.size() or run.stun > 0:
		queued = d
	else:
		_hop(d)
func _hop(d: String) -> void:
	match jump(rows, run, d, sim_t):
		"blocked":
			Sfx.play("minus")
			Sfx.buzz(20)
		"ok":
			Sfx.play("step")
			face = {f = PI, b = 0.0, l = -PI / 2, r = PI / 2}[d]

# ---------- Ablauf ----------

func _me(t: float) -> void:
	while sim_t < t - 1e-6:
		var dt := minf(1 / 60.0, t - sim_t)
		var ev := step(rows, run, sim_t, dt)
		sim_t += dt
		if ev == "car" or ev == "water":
			_splat(Vector3(shown.x, 0.4, -shown.y), ev)
			Sfx.play("bad")
			Sfx.buzz(120 if ev == "car" else 60)
			main.say("Autsch! Zurück zur Wiese" if ev == "car" else "Platsch! Zurück zur Wiese", 0.9)
			queued = ""
		elif ev == "goal":
			Sfx.play("win")
			Sfx.buzz(160)
			puff(Vector3(run.x, 1, -run.row), ["ffd166", "ff5d8f", "3a86ff", "2bd46f"], 40, 5, 6)
			main.say("Im Ziel nach %s s!" % ("%.1f" % (run.fin / 1000)).replace(".", ","), 2.5)
			figs[me].set_meta("joy", 9.0)
			done(run.score())
		if ev != "":
			_tell(true)
		if queued != "" and run.hop.is_empty() and run.stun <= 0:
			var d := queued
			queued = ""
			_hop(d)
	_tell()

func _splat(at: Vector3, why: String) -> void:
	puff(at, ["ffffff", "ffd166"] if why == "car" else ["bfe6ff", "ffffff", "3f8fd0"], 14, 3, 7)

func _tell(at_once := false) -> void:
	tally(run.score())
	mirror([run.row, r(run.x, 100), run.stun > 0], at_once)

## Reihe (auch zwischendrin), Spalte, Sprung 0..1, benommen
func _state(id: int, t: float) -> Array:
	if traces.has(id):
		var tr: Dictionary = traces[id]
		var i := clampi(floori(t / DT), 0, tr.z.size() - 1)
		return [tr.z[i], tr.x[i], tr.k[i], tr.s[i] > 0]
	return [float(seen[id][1][0]), seen[id][1][1], -1.0, seen[id][1][2]] if seen.has(id) else [0.0, 0.0, 1.0, false]

func draw(dt: float, t: float) -> void:
	var tw := maxf(0, t)
	for q: Array in boats:
		var x := mover_x(q[0], q[1], tw)
		q[2].position.x = x
		# Am Ende der Bahn springen sie zurück: dort klein werden statt plötzlich verschwinden
		q[2].scale = Vector3.ONE * clampf((WRAP - absf(x)) / 0.7, 0.01, 1)
		if q[1].off >= 0:
			var s := sunk(q[1], tw)
			q[2].position.y = -0.12 - s * 0.55 + (sin(tw * 40) * 0.04 if s > 0 and s < 1 else 0.0)
	if plays and t > 0 and not over.has(me):
		_me(minf(t, LONG))
	var id := _shown()
	var f: Node3D = body.get_child(0)
	var y := 0.0
	var stun := false
	if plays:
		var k: float = minf(1, run.hop[4]) if run.hop.size() else 1.0
		shown = Vector2(run.x, lerpf(run.hop[1], run.hop[2], k) if run.hop.size() else float(run.row))
		y = sin(PI * k) * 0.45
		stun = run.stun > 0
	else:
		var s := _state(id, tw)
		stun = s[3]
		if stun and not stunned:
			_splat(Vector3(shown.x, 0.4, -shown.y), "water" if rows[roundi(shown.y)].kind == "river" else "car")
		if s[2] >= 0:
			shown = Vector2(s[1], s[0])
			y = sin(PI * s[2]) * 0.4
		else:
			# Andere Handys schicken nur ihre Reihe: Der Sprung dazwischen wird hier gemalt
			if s[0] != last_row:
				hop_t = 0.0
				last_row = s[0]
			hop_t = minf(1, hop_t + dt / HOP)
			var at := Vector2(s[1], s[0])
			shown = at if absf(at.y - shown.y) > 2.5 else shown.lerp(at, minf(1, dt * 14))
			y = sin(PI * hop_t) * 0.4
	stunned = stun
	var up := breathe(f, dt)
	f.position.y = y + (up if y < 0.01 else 0.0)
	f.rotation.y = lerp_angle(f.rotation.y, 0.0 if finished(id) else face if plays else PI, minf(1, dt * 18))
	body.position = Vector3(shown.x, 0, -shown.y)
	body.visible = not stun or fmod(time * 6, 1) > 0.5
	bar.dots = []
	for k in ids.size():
		var one: int = ids[k]
		var part: float = clampf((run.row if one == me and plays else _state(one, tw)[0]) / float(goal), 0, 1)
		bar.dots.append([part, tint(one), 0.0 if one == id else (1 if k % 2 else -1) * (10.0 + 10 * (k / 2)), "Du" if one == me and plays else Net.animal(one)[1].left(1), one == id])
	bar.dots.sort_custom(func(a: Array, c: Array) -> bool: return not a[4] and c[4])
	bar.queue_redraw()
	if t > 0:
		main.info("Im Ziel!" if finished(id) and value(id) >= 1000 else "Reihe %d von %d" % [roundi(shown.y), goal])
	# Kamera folgt der Figur
	cam += (Vector2(shown.x, -shown.y) - cam) * Vector2(minf(1, dt * 3), minf(1, dt * 4))
	var v: Vector2 = main.size()
	var back := 1 + (0.8 - v.x / v.y) * 1.1 if v.x / v.y < 0.8 else 1.1
	main.eye(Vector3(cam.x, 6.6 * back, cam.y + 5 * back), Vector3(cam.x, 0, cam.y - 2.4), 45)
