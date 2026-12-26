class_name RtGame
extends Game
## Grundlage für die Echtzeit-Spiele: Alle Geräte rechnen gemeinsam (lauf.gd), das Spiel selbst zeichnet nur, was in s steht.

var sim: Rt
var lauf: Lauf
## Weich zwischen zwei Schritten (für Orte) und genau (für Zustände und Zähler)
var s := {}
var raw := {}
var now := -9.0
var _ended := false
## Eigene Eingabe
var ix := 0.0
var iy := 0.0
var ib := false

## Der Rechenteil: return XySim.new(Net.teams, Net.game_seed, diffs(), 1000.0 * seconds)
func make() -> Rt:
	return null
func scene() -> void:
	pass
func draw(_dt: float, _t: float) -> void:
	pass
## Kurz vor Schluss, einmal auf jedem Gerät
func ending() -> void:
	Sfx.play("win", 0.8)

func diffs() -> Dictionary:
	var out := {}
	for id: int in Net.players:
		out[id] = Net.players[id].get("diff", "medium")
	return out

func secs() -> float:
	return float(Spiele.by_id(Net.game).get("duration", 60000)) / 1000.0

func build() -> void:
	sim = make()
	lauf = Lauf.new(sim, me, host, Net.online and not Net.alone)
	raw = lauf.cur
	s = lauf.view(0.0, 0.0)
	scene()
	draw(0.0, -9.0)

func steer(x: float, y: float, b: bool) -> void:
	ix = x
	iy = y
	ib = b

func seconds_left(t: float) -> float:
	return maxf(0.0, secs() - maxf(0.0, t))

func stated(id: int, _t: float, d: Array) -> void:
	lauf.take(id, d)

func heard(id: int, what: String, _d: Array) -> void:
	if what == "left" and host:
		lauf.left(id)

func frame(dt: float, t: float) -> void:
	time += dt
	now = t
	if main.pad.auto and main.pad.knob:
		steer(main.pad.stick.x, -main.pad.stick.y, main.pad.held)
	if t > 0 and not (_ended and closing < 0 and not host):
		if plays and not _ended:
			lauf.steer(ix, iy, ib)
		lauf.run_to(t)
		for q: Array in lauf.mail(Net.others()):
			Net.send_to(q[0], q[1])
	raw = lauf.cur
	s = lauf.view(t, dt)
	draw(dt, t)
	if t > 0 and sim.done():
		if not _ended and (host or t > 1.0):
			_ended = true
			main.pad.visible = false
			main.tasten.visible = false
			ending()
		if host:
			close(dt, sim.scores(), hold())

## So lange bleibt das Ende noch zu sehen
func hold() -> float:
	return 1.6

func extra() -> String:
	return "%d Korrekturen, %d KB verschickt" % [lauf.fixes, lauf.bytes / 1024]

## Hat sich eine Zahl erhöht? Merkt sich den höchsten Stand, damit nach einer Korrektur nichts doppelt klingt
var _max := {}
func rose(key: Variant, v: float) -> bool:
	var old: float = _max.get(key, 0.0)
	if not _max.has(key) and now < 0.05:
		_max[key] = v
		return false
	if v > old:
		_max[key] = v
		return true
	return false

## Hat sich ein Zustand geändert? Gibt den alten zurück, sonst null
var _last := {}
func turned(key: Variant, v: Variant) -> Variant:
	var old: Variant = _last.get(key)
	_last[key] = v
	return old if old != v and old != null else null
