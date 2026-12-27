class_name Bahnen
## Minigolf: Bahnen und Ballphysik ohne Grafik, damit Menschen, Bots und Tests dieselbe benutzen.
## x nach rechts, z nach unten auf dem Bildschirm (Abschlag unten, Loch oben).

const HOLES := 3
const MOST := 6
const GIVE_UP := 7
const BALL := 0.11
const CUP := 0.16
const WALL := BALL + 0.06
const BAR := BALL + 0.07
const V_MAX := 8.5
const PIPE := 0.26
const BELT := 6.0
const FINE := 1.0 / 240
const ROUGH := 1.0 / 120
## Hang: So zieht es den Ball hinunter. Fall: So schnell kommt er aus der Luft
const SLOPE := 7.0
const FALL := 9.0
## Höher als das ist es keine Rampe mehr, sondern eine Wand
const LEDGE := 0.07
## So viel stärker bremst Sand als Filz
const DRAG := 5.5
enum {NIX, WAND, PILZ, KANTE, BAND, ROHR, WASSER, DRIN}

const _BOX := [[-1.6, 5.0], [1.6, 5.0], [1.6, -5.0], [-1.6, -5.0]]
const _MID := [[-1.8, 5.0], [1.8, 5.0], [1.8, -5.0], [-1.8, -5.0]]
const _BIG := [[-2.0, 5.0], [2.0, 5.0], [2.0, -5.0], [-2.0, -5.0]]
const ALL := [
	{name = "Pilzwald", par = 3, poly = _BOX, tee = [0.0, 4.0], cup = [0.0, -4.0],
		bumpers = [[-0.95, 2.1, 0.3], [0.95, 2.1, 0.3], [-0.75, 0.2, 0.33], [0.75, 0.2, 0.33], [0.0, -1.9, 0.3]],
		sand = [[-1.6, -3.15, -0.38, -2.6], [0.38, -3.15, 1.6, -2.6]],
		route = [[0.0, 4.0], [0.0, 0.2], [-0.7, -1.9], [0.0, -4.0]]},
	{name = "Knick", par = 3, poly = [[-1.5, 5.0], [1.5, 5.0], [1.5, -4.0], [-4.6, -4.0], [-4.6, -1.0], [-1.5, -1.0]], tee = [0.0, 4.0], cup = [-3.7, -2.5],
		bumpers = [[0.4, -3.0, 0.35], [-2.6, -1.9, 0.26]],
		sand = [[-1.5, -4.0, 0.2, -3.25]], water = [[-4.6, -1.45, -4.0, -1.0]],
		route = [[0.0, 4.0], [0.0, -2.4], [-3.7, -2.5]]},
	{name = "Drehmühle", par = 2, poly = _BOX, tee = [0.0, 4.0], cup = [0.0, -3.8],
		walls = [[-1.6, 0.0, -0.62, 0.0], [0.62, 0.0, 1.6, 0.0]],
		sand = [[-1.6, -2.7, -0.25, -2.0]],
		spinner = [0.0, 0.0, 0.54, 2.3],
		route = [[0.0, 4.0], [0.0, -3.8]]},
	{name = "Sandbank", par = 3, poly = _BIG, tee = [0.0, 4.0], cup = [0.0, -4.0],
		walls = [[-2.0, 0.6, 0.4, -0.5]], bumpers = [[1.2, -1.9, 0.33]],
		sand = [[-1.2, -3.4, 1.2, -2.2], [0.6, 1.4, 2.0, 2.6]],
		route = [[0.0, 4.0], [1.2, 0.6], [0.3, -2.0], [0.0, -4.0]]},
	{name = "Ententeich", par = 3, poly = _BIG, tee = [-1.2, 4.0], cup = [1.2, -3.8],
		water = [[-2.0, -1.2, -0.45, 0.6], [0.45, -1.2, 2.0, 0.6], [0.6, -3.1, 2.0, -2.6]],
		route = [[-1.2, 4.0], [0.0, 1.4], [0.0, -2.0], [1.2, -3.8]]},
	{name = "Bande", par = 3, poly = _BIG, tee = [-1.2, 4.0], cup = [-1.2, -3.6],
		walls = [[-2.0, -1.5, 0.9, -1.5]], bumpers = [[-0.3, 1.6, 0.35], [0.3, -2.7, 0.26]],
		sand = [[0.9, 0.9, 2.0, 2.0]],
		route = [[-1.2, 4.0], [1.45, 0.0], [1.45, -2.6], [-1.2, -3.6]]},
	# Windmühle: Häuschen quer über der Bahn mit Tunnel. Mitte x/z, Breite, Tiefe, Tunnel, Tempo der Flügel
	{name = "Windmühle", par = 3, poly = _BOX, tee = [0.0, 4.0], cup = [0.4, -3.9],
		sand = [[-1.6, -3.0, -0.5, -2.2]], mill = [0.0, 0.0, 3.2, 0.9, 0.56, 1.15],
		route = [[0.0, 4.0], [0.0, 0.8], [0.0, -0.8], [0.4, -3.9]]},
	{name = "Schlangenweg", par = 4, poly = _MID, tee = [-1.0, 4.0], cup = [-1.0, -4.2],
		walls = [[-1.8, 2.2, 0.75, 2.2], [-0.75, -0.3, 1.8, -0.3], [-1.8, -2.8, 0.75, -2.8]],
		sand = [[-1.8, -1.6, -0.6, -0.3]],
		route = [[-1.0, 4.0], [1.3, 2.2], [1.0, 1.0], [-1.3, -0.3], [-1.0, -1.6], [1.3, -2.8], [-1.0, -4.2]]},
	{name = "Inselgrün", par = 3, poly = _BIG, tee = [0.0, 4.0], cup = [0.0, -3.1],
		bumpers = [[0.0, 0.9, 0.28]], sand = [[-0.9, -4.4, 0.9, -3.7]],
		water = [[-2.0, -1.6, -0.36, -1.0], [0.36, -1.6, 2.0, -1.0], [-2.0, -4.4, -1.2, -1.6], [1.2, -4.4, 2.0, -1.6]],
		route = [[0.0, 4.0], [-0.7, 1.6], [0.0, -0.4], [0.0, -3.1]]},
	{name = "Trichter", par = 3, poly = _BIG, tee = [0.0, 4.2], cup = [0.0, -3.9],
		walls = [[-2.0, -0.8, -0.42, -2.1], [2.0, -0.8, 0.42, -2.1]],
		bumpers = [[-0.95, 1.2, 0.3], [0.95, 1.2, 0.3], [0.0, 2.5, 0.3]],
		sand = [[-2.0, -5.0, -0.7, -3.2], [0.7, -5.0, 2.0, -3.2]],
		route = [[0.0, 4.2], [-0.6, 2.4], [0.0, 0.0], [0.0, -3.9]]},
	# Rohr: Eingang, Ausgang, Richtung. Wer es trifft, spart sich den ganzen Umweg
	{name = "Rohrpost", par = 3, poly = _BIG, tee = [0.7, 4.1], cup = [1.2, -3.7],
		walls = [[-2.0, 0.4, 0.9, 0.4], [-0.9, -1.7, 2.0, -1.7]], bumpers = [[-0.1, 2.1, 0.28], [0.1, -3.5, 0.26]],
		sand = [[0.9, -1.0, 2.0, 0.0]], pipe = [[-1.35, 1.1], [-1.2, -2.3], [0.0, -1.0]],
		route = [[0.7, 4.1], [-1.35, 1.1], [-1.2, -2.3], [1.2, -3.7]]},
	# Schnellband: nimmt den Ball in Pfeilrichtung mit, daneben liegt tiefer Sand
	{name = "Schnellband", par = 2, poly = _MID, tee = [-1.0, 4.1], cup = [1.15, -2.7],
		bumpers = [[-1.0, 2.2, 0.28], [-0.3, -3.6, 0.3]],
		sand = [[-1.8, -1.6, -0.45, 1.2], [0.45, -1.6, 1.8, 1.2]], belt = [[-0.45, -1.6, 0.45, 1.2], [0.0, -1.0]],
		route = [[-1.0, 4.1], [0.0, 1.3], [0.1, -1.6], [1.15, -2.7]]},
]
## Bahnen mit mehreren Ebenen, eine davon kommt immer als letzte dran.
## hills: Rechteck, Höhe hinten und Höhe vorn (verschieden = Rampe), das Letzte zählt. Von unten ist eine Kante eine Wand, von oben fällt man hinunter.
## cone: runder Berg, Mitte, Halbmesser oben und unten, Höhe
const HIGH := [
	{name = "Terrassen", par = 3, poly = _BIG, tee = [-1.1, 4.0], cup = [-0.3, -3.8],
		hills = [[-2.0, -5.0, 2.0, 0.9, 0.3, 0.3], [-2.0, 0.9, -0.3, 2.1, 0.3, 0.0], [-2.0, -5.0, 2.0, -2.2, 0.6, 0.6], [0.3, -2.2, 2.0, -1.0, 0.6, 0.3]],
		walls = [[-0.3, 0.9, 2.0, 0.9]], sand = [[0.6, 1.4, 2.0, 2.4]],
		route = [[-1.1, 4.0], [-1.1, 1.0], [0.0, -0.2], [1.15, -1.0], [1.1, -2.5], [-0.3, -3.8]]},
	{name = "Sprungschanze", par = 3, poly = _BIG, tee = [0.4, 4.1], cup = [0.4, -3.5],
		hills = [[-0.1, 0.9, 0.9, 2.0, 0.42, 0.0]],
		water = [[-0.9, -1.5, 2.0, 0.6]], sand = [[1.1, -5.0, 2.0, -3.9]],
		route = [[0.4, 4.1], [-1.45, 1.4], [-1.45, -1.9], [0.4, -3.5]]},
	{name = "Vulkan", par = 3, poly = _BIG, tee = [0.0, 4.1], cup = [0.0, -1.9],
		cone = [0.0, -1.9, 0.46, 1.6, 0.48], bumpers = [[-1.0, 1.4, 0.3], [1.0, 1.4, 0.3], [0.0, -4.3, 0.3]],
		route = [[0.0, 4.1], [0.0, -1.9]]},
	{name = "Große Reise", par = 5, poly = [[-2.4, 8.4], [2.4, 8.4], [2.4, -8.4], [-2.4, -8.4]], tee = [-0.9, 7.6], cup = [-1.3, -7.0],
		hills = [[-1.5, 3.4, -0.4, 4.6, 0.42, 0.0], [-2.4, -5.0, 2.4, -1.0, 0.4, 0.4], [-1.9, -1.0, -0.7, 0.3, 0.4, 0.0]],
		water = [[-2.4, 1.3, 1.1, 3.1]], walls = [[-2.4, -3.2, 0.9, -3.2]],
		bumpers = [[0.6, 5.6, 0.3], [1.0, -1.9, 0.3], [0.2, -6.4, 0.3]], sand = [[1.1, 1.3, 2.4, 1.9], [0.9, -8.4, 2.4, -6.9]],
		route = [[-0.9, 7.6], [1.7, 3.4], [1.6, 1.2], [-1.3, 0.4], [-1.3, -1.8], [1.6, -3.0], [1.4, -4.6], [-1.3, -7.0]]},
]

class Ball:
	var x := 0.0
	var z := 0.0
	var vx := 0.0
	var vz := 0.0
	## Höhe über dem Rasen ganz unten, und wie schnell sie sich ändert
	var y := 0.0
	var vy := 0.0
	var air := false
	func _init(at: Array, high := 0.0) -> void:
		x = at[0]
		z = at[1]
		y = high
	func rolls() -> bool:
		return vx != 0 or vz != 0 or air

## Eine Bahn, vorbereitet für schnelles Rechnen: Ein Raster merkt sich, was in der Nähe überhaupt zu treffen ist
class Hole:
	const CELL := 0.25
	var d: Dictionary
	var walls: Array = []
	var bumpers: Array
	var sand: Array
	var water: Array
	var poly: Array
	var cup: Array
	var spinner: Array
	var mill: Array
	var belt: Array
	var pipe: Array
	var hills: Array
	var cone: Array
	var hilly := false
	var _x0 := INF
	var _z0 := INF
	var _nx := 0
	var _nz := 0
	## Je Feld die Wände in Reichweite als x0, z0, x1, z1, …
	var _near: Array[PackedFloat64Array] = []
	var _pilz: Array = []
	var _sandy := PackedByteArray()
	var _wet := PackedByteArray()

	func _init(h: Dictionary) -> void:
		d = h
		poly = h.poly
		cup = h.cup
		bumpers = h.get("bumpers", [])
		sand = h.get("sand", [])
		water = h.get("water", [])
		spinner = h.get("spinner", [])
		mill = h.get("mill", [])
		belt = h.get("belt", [])
		pipe = h.get("pipe", [])
		hills = h.get("hills", [])
		cone = h.get("cone", [])
		hilly = hills.size() > 0 or cone.size() > 0
		for i in poly.size():
			var a: Array = poly[i]
			var b: Array = poly[(i + 1) % poly.size()]
			walls.append([a[0], a[1], b[0], b[1]])
		walls.append_array(h.get("walls", []))
		if mill.size():
			walls.append_array(house(mill))
		_grid()

	## Wände des Mühlenhäuschens, links und rechts vom Tunnel
	static func house(m: Array) -> Array:
		var x0: float = m[0] - m[2] / 2
		var x1: float = m[0] + m[2] / 2
		var g0: float = m[0] - m[4] / 2
		var g1: float = m[0] + m[4] / 2
		var f: float = m[1] + m[3] / 2
		var b: float = m[1] - m[3] / 2
		return [[x0, f, g0, f], [g0, f, g0, b], [g0, b, x0, b], [g1, f, x1, f], [g1, f, g1, b], [x1, b, g1, b]]

	## Ein Ball, der an dieser Stelle liegt
	func put(at: Array) -> Ball:
		return Ball.new(at, level(at[0], at[1]))

	## So hoch ist die Bahn an dieser Stelle
	func level(x: float, z: float) -> float:
		if cone.size():
			var far := sqrt((x - cone[0]) * (x - cone[0]) + (z - cone[1]) * (z - cone[1]))
			return cone[4] * clampf((cone[3] - far) / (cone[3] - cone[2]), 0, 1)
		for i in range(hills.size() - 1, -1, -1):
			var q: Array = hills[i]
			if x >= q[0] and x <= q[2] and z >= q[1] and z <= q[3]:
				return q[4] if q[4] == q[5] else q[4] + (q[5] - q[4]) * (z - q[1]) / (q[3] - q[1])
		return 0.0

	## Und so steil: wie viel höher es je Meter nach rechts und nach vorn wird
	func steep(x: float, z: float) -> Array:
		if cone.size():
			var dx: float = x - cone[0]
			var dz: float = z - cone[1]
			var far := sqrt(dx * dx + dz * dz)
			if far <= cone[2] or far >= cone[3]:
				return [0.0, 0.0]
			var k: float = -cone[4] / (cone[3] - cone[2]) / far
			return [dx * k, dz * k]
		for i in range(hills.size() - 1, -1, -1):
			var q: Array = hills[i]
			if x >= q[0] and x <= q[2] and z >= q[1] and z <= q[3]:
				return [0.0, (q[5] - q[4]) / (q[3] - q[1])]
		return [0.0, 0.0]

	func box() -> Rect2:
		var out := Rect2(poly[0][0], poly[0][1], 0, 0)
		for p: Array in poly:
			out = out.expand(Vector2(p[0], p[1]))
		return out

	func _grid() -> void:
		var b := box().grow(1)
		_x0 = b.position.x
		_z0 = b.position.y
		_nx = ceili(b.size.x / CELL)
		_nz = ceili(b.size.y / CELL)
		var far := CELL * 0.71 + 0.45
		for j in _nz:
			for i in _nx:
				var x := _x0 + (i + 0.5) * CELL
				var z := _z0 + (j + 0.5) * CELL
				var n := PackedFloat64Array()
				for w: Array in walls:
					var dx: float = w[2] - w[0]
					var dz: float = w[3] - w[1]
					var l := dx * dx + dz * dz
					var u := clampf(((x - w[0]) * dx + (z - w[1]) * dz) / (l if l else 1e-9), 0, 1)
					if Vector2(w[0] + dx * u - x, w[1] + dz * u - z).length() < far:
						n.append_array([w[0], w[1], w[2], w[3]])
				_near.append(n)
				_pilz.append(bumpers.filter(func(p: Array) -> bool: return Vector2(p[0] - x, p[1] - z).length() < p[2] + far))
				var hit := func(q: Array) -> bool: return x > q[0] - CELL and x < q[2] + CELL and z > q[1] - CELL and z < q[3] + CELL
				_sandy.append(1 if sand.any(hit) else 0)
				_wet.append(1 if water.any(hit) else 0)

	func inside(x: float, z: float) -> bool:
		var c := false
		var j := poly.size() - 1
		for i in poly.size():
			var a: Array = poly[i]
			var b: Array = poly[j]
			if (a[1] > z) != (b[1] > z) and x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]:
				c = not c
			j = i
		return c

	static func in_rect(q: Array, x: float, z: float) -> bool:
		return x >= q[0] and x <= q[2] and z >= q[1] and z <= q[3]

	## Tunnel der Windmühle zu? Dann zeigt ein Flügel (fast) senkrecht nach unten
	func shut(t: float) -> bool:
		var q := PI / 2
		var a := fposmod(t * mill[5], q)
		return minf(a, q - a) < 0.36

	## Ball um dt weiterbewegen, in kleinen Schritten. t = Spielzeit in s (für die Mühlen). Gibt das wichtigste Ereignis zurück
	func roll(o: Ball, dt: float, t: float, sub := FINE) -> int:
		var ev := NIX
		var tt := t
		var left := dt
		var x := o.x
		var z := o.z
		var vx := o.vx
		var vz := o.vz
		var cx: float = cup[0]
		var cz: float = cup[1]
		var y := o.y
		var vy := o.vy
		var air := o.air
		var slant := false
		while left > 1e-9:
			var e := minf(sub, left)
			left -= sub
			tt += e
			var sp := sqrt(vx * vx + vz * vz)
			if sp < 1e-6 and not air:
				continue
			var lx := x
			var lz := z
			x += vx * e
			z += vz * e
			if hilly:
				# Kanten sind von unten eine Wand. Gefragt wird am Rand des Balls, nicht in seiner Mitte
				if level(x + (BALL if vx > 0 else -BALL), lz) > y + LEDGE:
					x = lx
					vx *= -0.75
					if absf(vx) > 0.6 and ev == NIX:
						ev = WAND
				if level(lx, z + (BALL if vz > 0 else -BALL)) > y + LEDGE:
					z = lz
					vz *= -0.75
					if absf(vz) > 0.6 and ev == NIX:
						ev = WAND
				var floor_ := level(x, z)
				if floor_ > y + LEDGE:
					x = lx
					z = lz
					vx *= -0.75
					vz *= -0.75
					floor_ = level(x, z)
				if air or y - floor_ > 0.03:
					# In der Luft: Von der Schanze nimmt er den Schwung nach oben mit
					air = true
					vy -= FALL * e
					y += vy * e
					if y <= floor_:
						y = floor_
						if vy < -1.4:
							vy *= -0.3
						else:
							vy = 0.0
							air = false
				else:
					vy = clampf((floor_ - y) / e, -3.5, 3.5)
					y = floor_
				slant = false
				if not air:
					var g := steep(x, z)
					slant = g[0] != 0 or g[1] != 0
					if slant:
						vx -= g[0] * SLOPE * e
						vz -= g[1] * SLOPE * e
						sp = maxf(1e-6, sqrt(vx * vx + vz * vz))
			var cell := clampi(int((z - _z0) / CELL), 0, _nz - 1) * _nx + clampi(int((x - _x0) / CELL), 0, _nx - 1)
			# Reibung: fester Teil und mit dem Tempo wachsend, im Sand viel stärker
			var dec := 0.0 if air else (0.75 + 0.5 * sp) * e
			if _sandy[cell] and not air:
				for q: Array in sand:
					if x >= q[0] and x <= q[2] and z >= q[1] and z <= q[3]:
						dec = (0.75 + 0.5 * sp) * DRAG * e
						break
			var ns := maxf(0, sp - dec)
			if sp > 0:
				vx *= ns / sp
				vz *= ns / sp
			var near := _near[cell]
			for i in range(0, near.size(), 4):
				var ax := near[i]
				var az := near[i + 1]
				var bx := near[i + 2] - ax
				var bz := near[i + 3] - az
				var l := bx * bx + bz * bz
				var u := clampf(((x - ax) * bx + (z - az) * bz) / (l if l else 1e-9), 0, 1)
				var px := ax + bx * u
				var pz := az + bz * u
				var dx := x - px
				var dz := z - pz
				var dd := sqrt(dx * dx + dz * dz)
				if dd < WALL and dd > 1e-9:
					var nx := dx / dd
					var nz := dz / dd
					var vn := vx * nx + vz * nz
					if vn < 0:
						vx -= 1.75 * vn * nx
						vz -= 1.75 * vn * nz
						if -vn > 0.6 and ev == NIX:
							ev = WAND
					x = px + nx * WALL
					z = pz + nz * WALL
			# Pilze federn kräftig zurück
			for q: Array in _pilz[cell]:
				var dx: float = x - q[0]
				var dz: float = z - q[1]
				var dd := sqrt(dx * dx + dz * dz)
				var far: float = q[2] + BALL
				if dd < far and dd > 1e-9:
					var nx := dx / dd
					var nz := dz / dd
					var vn := vx * nx + vz * nz
					if vn < 0:
						vx -= 2.05 * vn * nx
						vz -= 2.05 * vn * nz
						ev = PILZ
					x = q[0] + nx * far
					z = q[1] + nz * far
			if spinner.size():
				# Wie eine Wand, die sich bewegt
				var a: float = tt * spinner[3]
				var c: float = cos(a) * spinner[2]
				var s: float = sin(a) * spinner[2]
				var ax: float = spinner[0] - c
				var az: float = spinner[1] - s
				var bx := 2 * c
				var bz := 2 * s
				var u := clampf(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1)
				var px := ax + bx * u
				var pz := az + bz * u
				var dx := x - px
				var dz := z - pz
				var dd := sqrt(dx * dx + dz * dz)
				if dd < BAR and dd > 1e-9:
					var nx := dx / dd
					var nz := dz / dd
					var wx: float = -(pz - spinner[1]) * spinner[3]
					var wz: float = (px - spinner[0]) * spinner[3]
					var rx := vx - wx
					var rz := vz - wz
					var vn := rx * nx + rz * nz
					if vn < 0:
						vx = rx - 1.8 * vn * nx + wx
						vz = rz - 1.8 * vn * nz + wz
						if ev == NIX:
							ev = WAND
					x = px + nx * BAR
					z = pz + nz * BAR
			if mill.size() and shut(tt):
				# Ein Flügel vor dem Tunnel wirkt wie eine Bande, nur von vorn
				var gz: float = mill[1] + mill[3] / 2 + 0.04
				if absf(x - mill[0]) < mill[4] / 2 + BALL and z > gz - 0.02 and z < gz + BALL:
					if vz < 0:
						vz = -vz * 0.75
						if ev == NIX:
							ev = WAND
					z = gz + BALL
			if belt.size() and not air and in_rect(belt[0], x, z):
				var ax: float = belt[1][0]
				var az: float = belt[1][1]
				if vx * ax + vz * az < BELT:
					vx += ax * 13 * e
					vz += az * 13 * e
				# und zieht ihn zur Mitte, damit er nicht gleich wieder herunterkullert
				var side: float = ((belt[0][0] + belt[0][2]) / 2 - x) * -az + ((belt[0][1] + belt[0][3]) / 2 - z) * ax
				vx += -az * side * 5 * e
				vz += ax * side * 5 * e
				if ev == NIX:
					ev = BAND
			if pipe.size() and not air and sqrt((x - pipe[0][0]) * (x - pipe[0][0]) + (z - pipe[0][1]) * (z - pipe[0][1])) < PIPE:
				var v := clampf(sqrt(vx * vx + vz * vz), 2.4, 4.4)
				o.x = pipe[1][0]
				o.z = pipe[1][1]
				o.vx = pipe[2][0] * v
				o.vz = pipe[2][1] * v
				return ROHR
			# Sicherheitsnetz: nie aus der Bahn fallen
			if near.size() and not inside(x, z):
				x = lx
				z = lz
				vx *= -0.6
				vz *= -0.6
			if _wet[cell] and not air:
				for q: Array in water:
					if x >= q[0] and x <= q[2] and z >= q[1] and z <= q[3]:
						o.x = x
						o.z = z
						o.vx = 0.0
						o.vz = 0.0
						o.y = 0.0
						return WASSER
			# Loch: langsam genug = drin, zu schnell = drüber hinweg
			var hx := cx - x
			var hz := cz - z
			var far := hx * hx + hz * hz
			if far < 0.17 and not air:
				var cd := sqrt(far)
				var s2 := sqrt(vx * vx + vz * vz)
				if cd < CUP:
					if s2 < 3.6:
						o.x = cx
						o.z = cz
						o.vx = 0.0
						o.vz = 0.0
						return DRIN
					vx *= 0.985
					vz *= 0.985
					if ev == NIX:
						ev = KANTE
				elif cd < 0.4 and s2 < 1.4:
					# leichte Mulde ums Loch
					vx += (hx / cd) * 1.6 * e
					vz += (hz / cd) * 1.6 * e
			if not slant and not air and sqrt(vx * vx + vz * vz) < 0.05:
				vx = 0.0
				vz = 0.0
		o.x = x
		o.z = z
		o.y = y
		o.vy = vy
		o.air = air
		o.vx = vx
		o.vz = vz
		return ev

	## Schlag im Kopf, bis der Ball liegt (gröber gerechnet): [Ereignis, Ball]
	func imagine(x: float, z: float, ang: float, pw: float, t: float) -> Array:
		var b := put([x, z])
		b.vx = cos(ang) * pw * V_MAX
		b.vz = sin(ang) * pw * V_MAX
		for k in 540:
			var ev := roll(b, 1 / 60.0, t, ROUGH)
			t += 1 / 60.0
			if ev == DRIN or ev == WASSER:
				return [ev, b]
			if not b.rolls():
				break
		return [NIX, b]

	## Zielhilfe: der Weg bis zum ersten Anstoß und ein kleines Stück danach. Mühlen bewegen sich weiter und zählen nicht mit
	func preview(x: float, z: float, ang: float, pw: float, most := 4.8, every := 0.3) -> PackedVector3Array:
		var keep := [spinner, mill]
		spinner = []
		mill = []
		var b := put([x, z])
		b.vx = cos(ang) * pw * V_MAX
		b.vz = sin(ang) * pw * V_MAX
		var out := PackedVector3Array()
		var long := 0.0
		var next := every
		var end := most
		for k in 480:
			if long >= end or not b.rolls():
				break
			var p := Vector2(b.x, b.z)
			var ev := roll(b, 1 / 60.0, 0, ROUGH)
			if ev == ROHR or ev == WASSER:
				break
			long += p.distance_to(Vector2(b.x, b.z))
			if (ev == WAND or ev == PILZ) and end == most:
				end = minf(most, long + 0.75)
			while long >= next and next <= end:
				out.append(Vector3(b.x, b.y, b.z))
				next += every
			if ev == DRIN:
				break
		spinner = keep[0]
		mill = keep[1]
		return out

	## Restweg bis zum Loch entlang der Bot-Linie (Abkürzungen durch Wände zählen nicht)
	func rest(x: float, z: float) -> float:
		var best := INF
		var after := 0.0
		var way: Array = d.route
		var here := level(x, z)
		for i in range(way.size() - 2, -1, -1):
			var ax: float = way[i][0]
			var az: float = way[i][1]
			var dx: float = way[i + 1][0] - ax
			var dz: float = way[i + 1][1] - az
			var l2 := dx * dx + dz * dz
			var l := sqrt(l2)
			var u := clampf(((x - ax) * dx + (z - az) * dz) / (l2 if l2 else 1e-9), 0, 1)
			var qx := x - ax - dx * u
			var qz := z - az - dz * u
			# Liegt die Linie dort höher, ist es noch ein Umweg
			var up := 10 * maxf(0, level(ax + dx * u, az + dz * u) - here) if hilly else 0.0
			best = minf(best, sqrt(qx * qx + qz * qz) * 1.6 + (1 - u) * l + after + up)
			after += l
		return best

## Drei Bahnen für eine Partie, für alle gleich: zwei klassische und zum Schluss eine mit mehreren Ebenen
static func course(sd: int) -> Array:
	var rng := Rng.new(sd)
	var l: Array = rng.shuffle(range(ALL.size())).slice(0, HOLES - 1).map(func(i: int) -> Hole: return Hole.new(ALL[i]))
	l.append(Hole.new(rng.pick(HIGH)))
	return l

## Schläge gesamt, offene Löcher zählen 7
static func score(strokes: Array) -> float:
	return float(strokes.reduce(func(a: int, b: int) -> int: return a + b, 0) + (HOLES - strokes.size()) * GIVE_UP)

## Ein Bot spielt die drei Bahnen wirklich: plant jeden Schlag, zittert etwas, und der Ball rollt wie bei allen.
## Das Planen dauert. Darum rechnet er häppchenweise: more() macht ein kleines Stück und sagt, ob noch etwas fehlt.
class Spieler:
	const SHOW := 2.3
	const WET := 0.9
	const LONG := 120.0
	## Ergebnis wie bei den anderen Solo-Spielen, wächst beim Rechnen. fin steht erst fest, wenn er fertig ist
	var tr := {score = 0.0, fin = INF, steps = [], t = PackedFloat64Array(), h = PackedByteArray(), x = PackedFloat64Array(), z = PackedFloat64Array(), y = PackedFloat64Array(), v = PackedByteArray(), done = []}
	var t := 0.0
	var _diff := ""
	var _rng: Rng
	var _holes: Array
	var _k := 0
	var _s := 0
	var _b: Ball
	var _strokes: Array = []
	var _todo: Array = []
	var _fine := false
	var _best := [0.0, 0.5, INF]

	func _init(diff: String, sd: int, id: String, holes: Array) -> void:
		_diff = diff
		_holes = holes
		_rng = SoloGame.sim_rng(sd, "golf:" + id)
		_tee()

	func _skill(a: Variant, b: Variant, c: Variant) -> Variant:
		return SoloGame.skill(_diff, a, b, c)
	func _mark(vis: bool) -> void:
		tr.t.append(SoloGame.r(t * 1000))
		tr.h.append(_k)
		tr.x.append(SoloGame.r(_b.x, 100))
		tr.z.append(SoloGame.r(_b.z, 100))
		tr.y.append(SoloGame.r(_b.y, 100))
		tr.v.append(1 if vis else 0)
	func _step(s: int) -> void:
		tr.steps.append([SoloGame.r(t * 1000), float(_strokes.reduce(func(a: int, b: int) -> int: return a + b, 0) + s)])
	func _end(at: float) -> bool:
		tr.score = Bahnen.score(_strokes)
		tr.fin = SoloGame.r(minf(LONG, at) * 1000)
		return false

	func _tee() -> void:
		_b = _holes[_k].put(_holes[_k].d.tee)
		_s = 0
		_mark(true)
		_think()

	func _think() -> void:
		t += _skill(2.4, 1.8, 1.4) * (0.75 + _rng.next() * 0.5)
		if t >= LONG:
			return
		_mark(true)
		var h: Hole = _holes[_k]
		var to_cup := atan2(h.cup[1] - _b.z, h.cup[0] - _b.x)
		# Richtungen: zum Loch und zu den nächsten Punkten der Bot-Linie, die noch vor ihm liegen
		var here := h.rest(_b.x, _b.z)
		var aims := [to_cup]
		for i in range(1, h.d.route.size()):
			if aims.size() >= _skill(2, 3, 3):
				break
			var p: Array = h.d.route[i]
			if h.rest(p[0], p[1]) < here - 0.3:
				aims.append(atan2(p[1] - _b.z, p[0] - _b.x))
		_todo = []
		for a: float in aims:
			for da: float in _skill([-0.15, 0.0, 0.15], [-0.25, 0.0, 0.25], [-0.3, -0.15, 0.0, 0.15, 0.3]):
				for pw: float in _skill([0.35, 0.6, 0.85], [0.25, 0.45, 0.65, 0.9], [0.2, 0.38, 0.56, 0.74, 0.95]):
					_todo.append([a + da, pw])
		_best = [to_cup, 0.5, INF]
		_fine = _diff == "easy"

	func more() -> bool:
		if tr.fin < INF:
			return false
		if t >= LONG:
			return _end(LONG)
		if _todo.size():
			var q: Array = _todo.pop_front()
			if q[1] > 0.05 and q[1] <= 1:
				var h: Hole = _holes[_k]
				var out := h.imagine(_b.x, _b.z, q[0], q[1], t)
				var v: float = -10 + q[1] if out[0] == DRIN else 50.0 if out[0] == WASSER else h.rest(out[1].x, out[1].z)
				if v < _best[2]:
					_best = [q[0], q[1], v]
			return true
		if not _fine:
			# um den besten Versuch herum noch etwas feiner
			_fine = true
			for da: float in [-0.06, 0.0, 0.06]:
				for dp: float in [-0.07, 0.0, 0.07]:
					if da or dp:
						_todo.append([_best[0] + da, _best[1] + dp])
			return true
		return _shoot()

	func _shoot() -> bool:
		var h: Hole = _holes[_k]
		# Der Schlag kommt nicht ganz im geplanten Moment (zählt bei Mühlen)
		t += absf(_rng.gauss(0, _skill(0.35, 0.2, 0.1)))
		var ang: float = _best[0] + _rng.gauss(0, _skill(0.075, 0.045, 0.03))
		var pw := clampf(_best[1] * (1 + _rng.gauss(0, _skill(0.16, 0.1, 0.07))), 0.08, 1)
		var last := [_b.x, _b.z]
		_b.vx = cos(ang) * pw * V_MAX
		_b.vz = sin(ang) * pw * V_MAX
		_s += 1
		_step(_s)
		var ev := NIX
		for n in 1200:
			if not _b.rolls():
				break
			ev = h.roll(_b, 1 / 60.0, t)
			t += 1 / 60.0
			if n % 6 == 5:
				_mark(true)
			if ev == DRIN or ev == WASSER:
				break
		_mark(ev != WASSER)
		if ev == DRIN:
			return _next(_s)
		if ev == WASSER:
			_s += 1
			_step(_s)
			t += WET
			_b = h.put(last)
			_mark(true)
		if _s >= MOST:
			return _next(GIVE_UP)
		if t >= LONG:
			return _end(LONG)
		_think()
		return true

	func _next(n: int) -> bool:
		_strokes.append(n)
		tr.done.append([SoloGame.r(t * 1000), n])
		_step(0)
		t += SHOW
		_mark(false)
		_k += 1
		if _k >= HOLES:
			return _end(t)
		_tee()
		return true

	## Wo der Ball zur Zeit ms ist: [Bahn, x, z, sichtbar, Höhe]
	static func at(q: Dictionary, ms: float) -> Array:
		var n: int = q.t.size()
		if ms <= q.t[0]:
			return [q.h[0], q.x[0], q.z[0], true, q.y[0]]
		var i: int = q.t.bsearch(ms, false) - 1
		if i >= n - 1:
			return [q.h[n - 1], q.x[n - 1], q.z[n - 1], q.fin == INF and q.v[n - 1] > 0, q.y[n - 1]]
		var f := 0.0
		if q.h[i] == q.h[i + 1] and q.v[i] and q.v[i + 1] and q.t[i + 1] > q.t[i]:
			f = (ms - q.t[i]) / (q.t[i + 1] - q.t[i])
		return [q.h[i], lerpf(q.x[i], q.x[i + 1], f), lerpf(q.z[i], q.z[i + 1], f), q.v[i] > 0, lerpf(q.y[i], q.y[i + 1], f)]
