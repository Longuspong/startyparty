class_name SoloGame
extends Game
## Grundlage für Spiele, die jeder für sich auf dem eigenen Gerät spielt (gleicher Startwert, gleiche Aufgabe).
## Gemessen wird dort, wo gespielt wird. Den anderen schickt man nur den Zwischenstand und zum Schluss das Ergebnis.
## Bots spielen wirklich mit: bot() rechnet ihre Runde vorher durch, auf allen Geräten gleich.

## Wessen Runde zu sehen ist: die eigene, oder beim Zuschauen die eines anderen
var who := 1
## Fertige: Spieler -> [Ergebnis, Sekunde]
var over := {}
## Zwischenstand der Menschen
var live := {}
## Bots: Spieler -> {score, fin (ms), steps, …}
var traces := {}
## Letzter geschickter Spielstand der anderen: Spieler -> [Zeit, Daten]
var seen := {}
var now := -9.0
var def := {}
var _sent := 0.0
var _last_live := -INF
var _said := false

func scene() -> void:
	pass
func draw(_dt: float, _t: float) -> void:
	pass
## Eine ganze Runde eines Bots: {score, fin (ms), steps = [[ms, Stand], …], extra}. Rechnet auf allen Geräten dasselbe
static func trace(_diff: String, _sd: int, _id: String) -> Dictionary:
	return {score = 0.0, fin = 0.0, steps = []}
static var _kept := {}
func bot(id: int) -> Dictionary:
	var key := "%s|%s|%d|%d" % [Net.game, diff(id), Net.game_seed, id]
	if not _kept.has(key):
		if _kept.size() > 32:
			_kept.clear()
		_kept[key] = get_script().trace(diff(id), Net.game_seed, str(id))
	return _kept[key]
## Der eigene Stand, falls die Zeit abläuft
func my_score() -> float:
	return live.get(me, float(def.get("worst", 0)))
## Text im Kopf
func fmt(v: float) -> String:
	return str(roundi(v))
## Einmal, wenn für alle Schluss ist
func ending() -> void:
	Sfx.play("win", 0.8)
	var low: bool = not def.get("higherBetter", true)
	var best: float = ids.map(func(id: int) -> float: return -value(id) if low else value(id)).max()
	for id: int in figs:
		if (-value(id) if low else value(id)) >= best:
			figs[id].set_meta("joy", 9.0)

func diff(id: int) -> String:
	return Net.players[id].get("diff", "medium") if Net.players.has(id) else "medium"

static func skill(d: String, easy: Variant, medium: Variant, hard: Variant) -> Variant:
	return easy if d == "easy" else medium if d == "medium" else hard

## Runden wie im Browser: halbe immer nach oben
static func r(v: float, k := 1.0) -> float:
	return floorf(v * k + 0.5) / k

## Sekunden seit dem Start, genau jetzt (nicht erst beim nächsten Bild)
func clock() -> float:
	return Net.now() - Net.start_at

static func sim_rng(sd: int, salt: String) -> Rng:
	var h := 2166136261
	for i in salt.length():
		h = Rng._imul(h ^ salt.unicode_at(i), 16777619)
	return Rng.new((sd ^ h) & 0xFFFFFFFF)

## Zufall der Bots in Kescher und Parcours: Dort zählt die Web-Version die Zeichen anders zusammen
static func old_rng(sd: int, salt: String) -> Rng:
	var h := 7
	for i in salt.length():
		h = (h * 31 + salt.unicode_at(i)) & 0xFFFFFFFF
	return Rng.new((sd ^ h) & 0xFFFFFFFF)

func build() -> void:
	def = Spiele.by_id(Net.game)
	who = watch if watch else me
	for id: int in ids:
		if id < 0:
			traces[id] = bot(id)
	scene()
	draw(0.0, -9.0)

func dur() -> float:
	return float(def.get("duration", 30000)) / 1000.0

## Ende für alle: die Spielzeit, oder beim Wettlauf eine Frist nach dem Ersten
func end_at() -> float:
	var e := dur()
	if def.has("race"):
		for id: int in ids:
			if over.has(id):
				e = minf(e, over[id][1] + float(def.race) / 1000)
			elif traces.has(id) and traces[id].fin < dur() * 1000 - 1:
				e = minf(e, (traces[id].fin + float(def.race)) / 1000)
	return e

func seconds_left(t: float) -> float:
	return maxf(0.0, end_at() - maxf(0.0, t))

func value(id: int) -> float:
	if over.has(id):
		return over[id][0]
	if traces.has(id):
		return Spiele.trace_at(traces[id], now * 1000)
	return live.get(id, 0.0)

func finished(id: int) -> bool:
	return over.has(id) or (traces.has(id) and now * 1000 >= traces[id].fin)

func points() -> Dictionary:
	var out := {}
	for id: int in ids:
		out[id] = fmt(value(id))
	return out

## Zwischenstand für die Köpfe
func tally(v: float) -> void:
	if not plays or over.has(me):
		return
	live[me] = v
	if v != _last_live and Net.clock() - _sent > 0.1:
		_push()

## Wie das eigene Spiel aussieht, für alle, die zuschauen
var _view: Array = []
func mirror(d: Array, at_once := false) -> void:
	_view = d
	if plays and (at_once or Net.clock() - _sent > 0.1):
		_push()

func _push() -> void:
	_sent = Net.clock()
	_last_live = live.get(me, 0.0)
	Net.send([_last_live, _view])

func done(score: float) -> void:
	if not plays or over.has(me):
		return
	live[me] = score
	over[me] = [score, now]
	_push()
	Net.tell("done", [score, now])

func stated(id: int, t: float, d: Array) -> void:
	if d.size() == 2:
		live[id] = d[0]
		if d[1].size():
			seen[id] = [t, d[1]]

func heard(id: int, what: String, d: Array) -> void:
	if what == "done":
		over[id] = [d[0], d[1]]
	elif what == "left" and host and not over.has(id):
		traces[id] = bot(id)

func frame(dt: float, t: float) -> void:
	time += dt
	now = t
	draw(dt, t)
	if t <= 0 or watch:
		return
	var end := end_at()
	if plays and t >= end:
		done(my_score())
	var all := ids.all(func(id: int) -> bool: return finished(id))
	if (all or t > end) and not _said:
		_said = true
		main.pad.visible = false
		main.tasten.visible = false
		ending()
	if host and (all or t > end + 1.5):
		var sc := {}
		for id: int in ids:
			sc[id] = traces[id].score if traces.has(id) and not over.has(id) and (all or end >= dur()) else value(id)
		close(dt, settle(sc), hold())

func hold() -> float:
	return 1.6
func settle(sc: Dictionary) -> Dictionary:
	return sc
