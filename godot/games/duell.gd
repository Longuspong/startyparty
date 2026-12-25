class_name Duell
extends RtGame
## Grundlage für die Duelle: zwei Plätze, und Ziele zum Antippen.

const SIDE: Array[Color] = [Color("ff9550"), Color("3a9bff")]
## Mein Platz, -1 = ich schaue zu
var mi := -1
var men: Array = []
## Ziel unter dem Finger
var hover := -1
var _finger := -1

func make() -> Rt:
	var q := sim_()
	mi = q.ids.find(me) if plays else -1
	men = q.ids
	return q
func sim_() -> Rt:
	return null

func nam(i: int) -> String:
	return Net.animal(men[i])[1]

# ---------- Ziele antippen: Auflegen markiert das nächste, erst das Loslassen wählt es ----------

## Orte der Ziele, null = nicht wählbar
func targets() -> Array:
	return []
## So weit daneben zählt noch, gemessen an der kurzen Seite des Bildschirms
func reach() -> float:
	return 0.17
func may() -> bool:
	return false
func chosen(_i: int) -> void:
	pass

func _near(at: Vector2) -> int:
	var v: Vector2 = main.size()
	var near := minf(v.x, v.y) * reach()
	var best := -1
	var l := targets()
	for i in l.size():
		if l[i] == null:
			continue
		var d: float = main.cam.unproject_position(l[i]).distance_to(at)
		if d < near:
			near = d
			best = i
	return best

func touch(i: int, at: Vector2, down: bool, _t: float) -> void:
	if mi < 0:
		return
	if down:
		if may() and _finger < 0:
			_finger = i
			hover = _near(at)
	elif i == _finger:
		_finger = -1
		var k := _near(at) if may() else -1
		hover = -1
		if k >= 0:
			Sfx.play("tap")
			Sfx.buzz(12)
			chosen(k)

func drag(i: int, at: Vector2, _t: float) -> void:
	if i == _finger:
		hover = _near(at) if may() else -1

func ending() -> void:
	var sc := sim.scores()
	for id: int in figs:
		if sc[id] == sc.values().max():
			figs[id].set_meta("joy", 9.0)
	Sfx.play("win", 0.8)

func points() -> Dictionary:
	var out := {}
	for i in men.size():
		out[men[i]] = str(raw.p[men[i]][4 if self_counts() else 0])
	return out
## Stehen die Punkte an letzter Stelle im Spielstand?
func self_counts() -> bool:
	return false
