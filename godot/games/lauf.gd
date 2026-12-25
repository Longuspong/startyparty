class_name Lauf
## Lässt den Rechenteil (rt.gd) auf allen Geräten zugleich laufen. Die eigene Eingabe wirkt sofort, der Gastgeber entscheidet:
## - Jede Eingabe trägt den Rechenschritt, zu dem sie gehört. Kommt sie beim Gastgeber später an, rechnet er ab dort neu.
## - Der Gastgeber schickt jedem, was die anderen taten, und eine Prüfzahl für seinen Stand zu dem Schritt, bis zu dem er
##   dessen Eingaben kennt. Weicht das Gerät ab, bekommt es den ganzen Stand, setzt darauf auf und rechnet bis jetzt nach vorn.
##   Kleine Abweichungen gleitet die Anzeige weg.

## So lange zurück merkt sich jeder den Stand, und so spät darf eine Eingabe höchstens kommen (Sekunden)
const KEEP := 0.8
const LATE := 0.35

var sim: Rt
var hz := 60
var _grain := 0.01
var k := 0
var me := 1
var host := false
var shared := false
var bots := {}
## Spieler -> Eingaben [Schritt, x, y, Knopf], aufsteigend
var logs := {}
var past := {}
var prev := {}
var cur := {}
var _heard := {}
var _dirty := 0x7fffffff
var _base := -1
var _sent := 0
## Gast: Bis zu diesem Schritt weiß der Gastgeber von den eigenen Eingaben
var _posted := -1
## Gast: braucht den ganzen Stand. Gastgeber: wer ihn braucht, ab wann er wieder geht, und bis zu welchem Schritt jeder Bescheid weiß
var _ask := false
var _full := {}
var _next := {}
var _told := {}
var _slip := {}
var _slip_w := {}
var _was := [0.0, 0.0, false]
## Für den Bericht
var fixes := 0
var bytes := 0

func _init(sim_: Rt, me_: int, host_: bool, shared_: bool) -> void:
	sim = sim_
	hz = sim.rate()
	_grain = sim.grain()
	me = me_
	host = host_
	shared = shared_
	for id: int in sim.ids:
		logs[id] = [[0, 0.0, 0.0, false]]
		if id < 0:
			bots[id] = true
	cur = sim.snap()
	prev = cur
	if shared:
		past[0] = sim.pack()

## Eigene Eingabe, gilt ab dem nächsten Schritt
func steer(x: float, y: float, b: bool) -> void:
	var now := [snappedf(x, _grain), snappedf(y, _grain), b]
	if now == _was or not logs.has(me) or bots.has(me):
		return
	_was = now
	var l: Array = logs[me]
	# Noch nicht verschickt und Knopf wie vorher: ersetzen. Sonst einen Schritt später, ein kurzer Tipp darf nicht verloren gehen
	if l[-1][0] > maxi(_posted, k) and l[-1][3] == b:
		l[-1] = [l[-1][0], now[0], now[1], b]
	else:
		l.append([maxi(k, l[-1][0]) + 1, now[0], now[1], b])

func run_to(t: float) -> void:
	var to := int(t * hz)
	if host and _dirty <= k:
		_back(_dirty - 1, past.get(_dirty - 1))
	_dirty = 0x7fffffff
	# War das Handy weg, wird nicht alles nachgeholt
	if to - k > hz * 3 and not host:
		k = to - 1
	_forward(to)

func _forward(to: int) -> void:
	while k < to:
		if sim.done():
			# Vorbei: Der Stand bleibt stehen
			k = to
			prev = cur
			cur = sim.snap()
			return
		k += 1
		var inp := {}
		for id: int in sim.ids:
			inp[id] = _in(logs[id], k)
		sim.step(1.0 / hz, inp, bots)
		if shared:
			past[k] = sim.pack()
			past.erase(k - int(KEEP * hz))
		if k >= to - 1:
			prev = cur
			cur = sim.snap()

## Zurück zu einem früheren Stand und von dort wieder bis jetzt. Der Unterschied gleitet weg, statt zu springen
func _back(step: int, state: Variant) -> void:
	if state == null:
		return
	var to := k
	var old := cur
	sim.unpack(state)
	k = step
	past[k] = sim.pack()
	if to > k:
		_forward(to)
	else:
		cur = sim.snap()
		prev = cur
	fixes += 1
	var most := 0.0
	for id: int in cur.p:
		if old.p.has(id):
			var d := Vector2(old.p[id][0] - cur.p[id][0], old.p[id][1] - cur.p[id][1])
			most = maxf(most, d.length())
			var s: Vector2 = _slip.get(id, Vector2.ZERO) + d
			_slip[id] = s if s.length() < 1.6 else Vector2.ZERO
	if old.w.size() == cur.w.size():
		for i in cur.w.size():
			var d: float = old.w[i] - cur.w[i]
			if d != 0.0:
				var s: float = _slip_w.get(i, 0.0) + d
				_slip_w[i] = s if absf(s) < 0.99 and absf(d) < 0.99 else 0.0
	Meter.wrong(most)

## Was gerade zu sehen ist, weich zwischen zwei Schritten
func view(t: float, dt: float) -> Dictionary:
	var u := clampf(t * hz - k, 0.0, 1.0)
	var soft := exp(-dt * 13)
	var p := {}
	for id: int in cur.p:
		var b: Array = cur.p[id]
		var a: Array = prev.p.get(id, b)
		var s: Vector2 = _slip.get(id, Vector2.ZERO)
		if s != Vector2.ZERO:
			s = s * soft if s.length_squared() > 0.000004 else Vector2.ZERO
			_slip[id] = s
		var q := b.duplicate()
		q[0] = lerpf(a[0], b[0], u) + s.x
		q[1] = lerpf(a[1], b[1], u) + s.y
		q[2] = lerp_angle(a[2], b[2], u)
		p[id] = q
	var w: Array = cur.w.duplicate()
	if prev.w.size() == w.size():
		for i in w.size():
			if prev.w[i] != w[i]:
				w[i] = lerpf(prev.w[i], w[i], u)
	for i: int in _slip_w.keys():
		var s: float = _slip_w[i] * soft
		if absf(s) < 0.002 or i >= w.size():
			_slip_w.erase(i)
		else:
			_slip_w[i] = s
			w[i] += s
	return {p = p, w = w}

# ---------- Netz ----------

## Was gerade zu verschicken ist: [an wen, Daten]
func mail(peers: Array) -> Array:
	if not shared or k <= _sent or (k - _sent < hz / 20 and (host or not logs.has(me) or logs[me][-1][0] <= _posted)):
		return []
	_sent = k
	if not host:
		var own: Array = _since(me, k - int(LATE * hz)) if logs.has(me) else []
		var out := [[1, ["in", k, own, _ask]]]
		_ask = false
		_posted = logs[me][-1][0] if own.size() else -1
		return out
	var out := []
	for id: int in peers:
		var from := clampi(_heard.get(id, k) if logs.has(id) else k, maxi(0, k - int(KEEP * hz) + 2), k)
		if not past.has(from):
			continue
		var l := {}
		for o: int in sim.ids:
			if o != id and o > 0:
				l[o] = _since(o, from)
		# Der ganze Stand reist nur, wenn ein Gerät abweicht oder eine späte Eingabe Vergangenes geändert hat. Große Stände seltener
		var raw: PackedByteArray = past[from]
		var z := PackedByteArray()
		if _full.get(id, true) and k >= _next.get(id, 0):
			z = raw.compress(FileAccess.COMPRESSION_DEFLATE)
			_next[id] = k + hz * z.size() / 24000
			_full[id] = false
		_told[id] = from
		bytes += z.size() + 60
		out.append([id, ["st", from, hash(raw), l, bots.keys(), raw.size(), z]])
	return out

## Eingaben ab einem Schritt, dazu die, die dort gerade galt
func _since(id: int, step: int) -> Array:
	var l: Array = logs[id]
	var i := l.size() - 1
	while i > 0 and l[i][0] > step:
		i -= 1
	return l.slice(i)

func take(from: int, d: Array) -> void:
	if d.size() == 4 and d[0] == "in" and host:
		_from_guest(from, d)
	elif d.size() == 7 and d[0] == "st" and not host and int(d[1]) > _base:
		_from_host(d)

func _from_guest(from: int, d: Array) -> void:
	if d[3]:
		_full[from] = true
	if not logs.has(from) or bots.has(from):
		return
	_heard[from] = maxi(_heard.get(from, 0), mini(int(d[1]), k + hz))
	var l: Array = logs[from]
	for e: Array in d[2]:
		if e.size() != 4 or int(e[0]) <= l[-1][0]:
			continue
		var at := maxi(maxi(int(e[0]), k - int(LATE * hz) + 1), l[-1][0] + 1)
		if at != int(e[0]):
			_full[from] = true
		l.append([at, snappedf(clampf(float(e[1]), -1, 1), _grain), snappedf(clampf(float(e[2]), -1, 1), _grain), bool(e[3])])
		_dirty = mini(_dirty, at)
		for id: int in _told:
			if id != from and _told[id] >= at:
				_full[id] = true
	while l.size() > 2 and l[1][0] < k - hz:
		l.pop_front()

func _from_host(d: Array) -> void:
	_base = d[1]
	var raw := PackedByteArray()
	if d[6].size() and int(d[5]) > 0 and int(d[5]) < 400000:
		raw = (d[6] as PackedByteArray).decompress(int(d[5]), FileAccess.COMPRESSION_DEFLATE)
	# Ab wo stimmt nicht mehr, was wir von den anderen angenommen haben?
	var wrong := k + 1
	for id: int in d[3]:
		if not logs.has(id) or id == me:
			continue
		var new: Array = d[3][id]
		if logs[id] != new:
			for q in range(_base + 1, wrong):
				if _in(new, q) != _in(logs[id], q):
					wrong = q
					break
			# Was vor _base war, steckt schon im Stand
			logs[id] = new
	bots = {}
	for id: int in d[4]:
		bots[id] = true
	if logs.has(me):
		var l: Array = logs[me]
		while l.size() > 2 and l[1][0] < _base - hz:
			l.pop_front()
	var mine: Variant = past.get(_base)
	if mine != null and hash(mine) == int(d[2]):
		if wrong <= k:
			_back(wrong - 1, past.get(wrong - 1))
	elif raw.size():
		if _base > k:
			# Die eigene Uhr geht etwas nach
			sim.unpack(raw)
			k = _base
			past[k] = raw
			prev = cur
			cur = sim.snap()
		else:
			_back(_base, raw)
	elif _base <= k:
		# Hier läuft es anders als beim Gastgeber. Bis der ganze Stand kommt, wenigstens die Eingaben übernehmen
		_ask = true
		if wrong <= k:
			_back(wrong - 1, past.get(wrong - 1))

static func _in(l: Array, step: int) -> Array:
	for i in range(l.size() - 1, -1, -1):
		if l[i][0] <= step:
			return [l[i][1], l[i][2], l[i][3]]
	return [0.0, 0.0, false]

## Jemand ist weg: Ab jetzt spielt der Rechner für ihn
func left(id: int) -> void:
	if logs.has(id):
		bots[id] = true
		for o: int in _told:
			_full[o] = true
