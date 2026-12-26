class_name Qr
extends Control
## QR-Code zum Beitreten: Kamera draufhalten, schon ist man in der Partie. Reicht für Adressen bis 106 Zeichen.
## Wenig Fehlerkorrektur (Stufe L), dafür große Kästchen. Der Rand von 4 Kästchen ist vorgeschrieben.

## Je Größe 1 bis 5: Bytes für den Inhalt, Bytes zur Fehlerkorrektur
const SIZES := [[19, 7], [34, 10], [55, 15], [80, 20], [108, 26]]
var _m: Array[PackedByteArray] = []

func _init(text: String, side: float) -> void:
	_m = make(text)
	custom_minimum_size = Vector2(side, side)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color.WHITE)
	var n := _m.size()
	if n == 0:
		return
	# Ganze Bildpunkte, sonst entstehen feine Linien zwischen den Kästchen
	var q := floorf(minf(size.x, size.y) / (n + 8))
	var at := ((size - Vector2(n, n) * q) / 2).floor()
	for y in n:
		for x in n:
			if _m[y][x] & 1:
				draw_rect(Rect2(at + Vector2(x, y) * q, Vector2(q, q)), Color.BLACK)

## Das Muster, Zeile für Zeile: 1 = schwarz. Leer, wenn der Text zu lang ist
static func make(text: String) -> Array[PackedByteArray]:
	var raw := text.to_utf8_buffer()
	var v := 0
	while v < SIZES.size() and raw.size() + 2 > SIZES[v][0]:
		v += 1
	if v == SIZES.size():
		return []
	# Art (Bytes), Länge, Inhalt, Ende. Alles um vier Bit versetzt, danach auffüllen
	var b := PackedByteArray([0x40 | raw.size() >> 4])
	var last := raw.size() & 15
	for c in raw:
		b.append(last << 4 | c >> 4)
		last = c & 15
	b.append(last << 4)
	var fill := 0xec
	while b.size() < SIZES[v][0]:
		b.append(fill)
		fill ^= 0xec ^ 0x11
	b.append_array(_check(b, SIZES[v][1]))
	var best: Array[PackedByteArray] = []
	var least := INF
	for mask in 8:
		var m := _place(b, v + 1, mask)
		var bad := _cost(m)
		if bad < least:
			least = bad
			best = m
	return best

static func _mul(a: int, b: int) -> int:
	var r := 0
	while b:
		if b & 1:
			r ^= a
		a = a << 1 ^ (0x11d if a & 128 else 0)
		b >>= 1
	return r

## Fehlerkorrektur nach Reed-Solomon
static func _check(data: PackedByteArray, n: int) -> PackedByteArray:
	var gen := PackedByteArray()
	gen.resize(n)
	gen[n - 1] = 1
	var root := 1
	for i in n:
		for j in n:
			gen[j] = _mul(gen[j], root) ^ (gen[j + 1] if j + 1 < n else 0)
		root = _mul(root, 2)
	var out := PackedByteArray()
	out.resize(n)
	for d in data:
		var f := d ^ out[0]
		out.remove_at(0)
		out.append(0)
		for j in n:
			out[j] ^= _mul(gen[j], f)
	return out

## Bit 1 = schwarz, Bit 2 = festes Muster, das nicht maskiert wird
static func _place(b: PackedByteArray, v: int, mask: int) -> Array[PackedByteArray]:
	var n := 17 + 4 * v
	var m: Array[PackedByteArray] = []
	for y in n:
		var row := PackedByteArray()
		row.resize(n)
		m.append(row)
	# Taktlinien, drei Ecken, ab Größe 2 das kleine Quadrat
	for i in n:
		m[6][i] = 2 | int(i % 2 == 0)
		m[i][6] = 2 | int(i % 2 == 0)
	for c: Vector2i in [Vector2i(3, 3), Vector2i(n - 4, 3), Vector2i(3, n - 4)]:
		for y in range(maxi(0, c.y - 4), mini(n, c.y + 5)):
			for x in range(maxi(0, c.x - 4), mini(n, c.x + 5)):
				var d := maxi(absi(x - c.x), absi(y - c.y))
				m[y][x] = 2 | int(d != 2 and d != 4)
	if v > 1:
		for y in range(-2, 3):
			for x in range(-2, 3):
				m[n - 7 + y][n - 7 + x] = 2 | int(maxi(absi(x), absi(y)) != 1)
	# Stufe L und Maske, doppelt vorhanden
	var info := 1 << 3 | mask
	var rest := info
	for i in 10:
		rest = rest << 1 ^ (rest >> 9) * 0x537
	var bits := (info << 10 | rest) ^ 0x5412
	for i in 15:
		var on := 2 | (bits >> i & 1)
		if i < 6: m[i][8] = on
		elif i < 8: m[i + 1][8] = on
		elif i == 8: m[8][7] = on
		else: m[8][14 - i] = on
		if i < 8: m[8][n - 1 - i] = on
		else: m[n - 15 + i][8] = on
	m[n - 8][8] = 3
	# Der Inhalt läuft in Zweierspalten von rechts unten hoch und runter
	var k := 0
	var right := n - 1
	while right > 0:
		if right == 6:
			right = 5
		for i in n:
			for j in 2:
				var x := right - j
				var y := n - 1 - i if ((right + 1) & 2) == 0 else i
				if m[y][x] & 2:
					continue
				var on := b[k >> 3] >> (7 - (k & 7)) & 1 if k < b.size() * 8 else 0
				k += 1
				var flip: bool = [(x + y) % 2, y % 2, x % 3, (x + y) % 3, (x / 3 + y / 2) % 2, x * y % 2 + x * y % 3, (x * y % 2 + x * y % 3) % 2, ((x + y) % 2 + x * y % 3) % 2][mask] == 0
				m[y][x] = on ^ int(flip)
		right -= 2
	return m

## Wie schlecht lässt sich das Muster lesen? Lange Reihen und große Flächen zählen, dazu das Verhältnis von Schwarz zu Weiß
static func _cost(m: Array[PackedByteArray]) -> float:
	var n := m.size()
	var bad := 0.0
	var dark := 0
	for turn in 2:
		for y in n:
			var run := 0
			var last := -1
			for x in n:
				var c := (m[y][x] if turn == 0 else m[x][y]) & 1
				run = run + 1 if c == last else 1
				last = c
				if run >= 5:
					bad += 3 if run == 5 else 1
				if turn == 0:
					dark += c
					if x and y and c == m[y - 1][x] & 1 and c == m[y][x - 1] & 1 and c == m[y - 1][x - 1] & 1:
						bad += 3
	return bad + floorf(absf(dark * 20.0 / (n * n) - 10)) * 10
