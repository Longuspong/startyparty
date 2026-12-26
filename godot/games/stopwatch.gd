extends SoloGame
## Punktlandung: die Uhr genau bei der Zielzeit anhalten. Nach kurzer Zeit verschwindet sie in einer Wolke.

const ROUNDS := 3
const VISIBLE := 1500.0
const MAXOVER := 3000.0
const LEAD := 1200.0
const GAP := 1700.0
## Eine Umdrehung des Zeigers
const LAP := 10000.0
var goals: Array = []
var watch_: Node3D
var hand: Node3D
var target: Node3D
var knob: Node3D
var fog: Node3D
var digits: Label3D
## Schild mit der Zielzeit, hängt groß neben der Uhr
var sign_: Node3D
var aim_text: Label3D
var round_ := 0
var total := 0
var running := false
## Wann die Uhr losläuft oder loslief (ms seit dem Start)
var from := LEAD
var shown := 0.0
var press := 0.0
var presses := 0

static func targets(sd: int) -> Array:
	var rng := Rng.new(sd)
	return range(ROUNDS).map(func(_i: int) -> float: return rng.whole(6, 12) * 500.0)

static func trace(d: String, sd: int, id: String) -> Dictionary:
	var rng := sim_rng(sd, "watch:" + id)
	var bias := rng.gauss(0, skill(d, 0.09, 0.055, 0.03))
	var sg: float = skill(d, 0.11, 0.07, 0.04)
	var steps := []
	var t := 0.0
	var sum := 0.0
	for tg: float in targets(sd):
		t += LEAD
		var el := maxf(300, minf(tg + MAXOVER, tg * (1 + bias + rng.gauss(0, sg))))
		t += el
		sum += r(absf(el - tg))
		steps.append([r(t), sum])
		t += GAP
	return {score = sum, fin = steps[-1][0], steps = steps}

static func sec(ms: float) -> String:
	return ("%.2f" % (ms / 1000)).replace(".", ",")

func scene() -> void:
	goals = targets(Net.game_seed)
	# Sonst könnte man die Sekunden am Takt abzählen
	silent = true
	Kulisse.side(self, "zelt", {back = -0.5, tall = 11, front = 2.6})
	watch_ = Node3D.new()
	watch_.position.y = 2.6
	add_child(watch_)
	var b := Bau.new().m(Bau.cyl(2, 2, 0.5, 48), "ff5d8f", 0, 0, 0, {rx = PI / 2}).m(Bau.cyl(1.75, 1.75, 0.52, 48), "fffaf0", 0, 0, 0, {rx = PI / 2, lit = 0.6}).m(Bau.cyl(0.25, 0.3, 0.4, 14), "ffd166", 0, 2.2)
	for i in 10:
		var a := i / 10.0 * TAU
		b.m(Bau.box(0.08, 0.18 if i % 5 else 0.32, 0.04), "2b2340", sin(a) * 1.5, cos(a) * 1.5, 0.28, {rz = -a})
	b.m(Bau.cyl(0.14, 0.14, 0.1, 14), "2b2340", 0, 0, 0.34, {rx = PI / 2}).node(watch_)
	knob = Bau.one(Bau.cyl(0.4, 0.4, 0.22, 16), "ef476f").node(watch_, 0, 2.5)
	target = Bau.new().m(Bau.rbox(0.18, 0.55, 0.05, 0.02), "2bb673", 0, 1.38, 0.3, {lit = 0.3}).node(watch_)
	hand = Bau.new().m(Bau.rbox(0.1, 1.45, 0.05, 0.02), "2b2340", 0, 0.65, 0.33).node(watch_)
	var c := Bau.new().m(Bau.ico(1.2, 2), "ffffff", 0, 0, 0.7, {lit = 0.3})
	for i in 9:
		var a := i / 9.0 * TAU
		c.m(Bau.ico(0.7 + (i % 3) * 0.2, 2), "ffffff" if i % 2 else "eef3fb", sin(a) * 1.1, cos(a) * 1.1, 0.6 + (i % 2) * 0.2, {lit = 0.3})
	fog = c.node(self, 0, 2.6)
	fog.scale = Vector3.ONE * 0.01
	digits = name_tag("0,00", 0.02)
	digits.position = Vector3(0, -0.1, 1.6)
	var s := Bau.new().m(Bau.rbox(3.3, 0.95, 0.16, 0.08), "2bb673", 0, 0, 0, {lit = 0.35}).m(Bau.rbox(3.5, 1.15, 0.1, 0.05), "fffaf0", 0, 0, -0.08, {lit = 0.5})
	for x: float in [-1.3, 1.3]:
		s.m(Bau.cyl(0.03, 0.03, 9, 6), "ffd166", x, 5, -0.1)
	sign_ = s.node(self)
	aim_text = name_tag("", 0.0098)
	hang(sign_, aim_text, Vector3(0, 0, 0.2))

func look(snap: bool) -> void:
	# Hochkant hängt das Schild über der Uhr, quer daneben
	var tall: bool = main.upright()
	sign_.position = Vector3(0, 6.2, 0) if tall else Vector3(-4.6, 3.2, 0)
	main.aim(Vector3(0, 2.4, 0), 5, 0, [Vector3(-2.5, 1, 0), Vector3(2.5, 1, 0), Vector3(0, 6.9 if tall else 5.4, 0), Vector3(0, -0.8, 1.6)] + ([] if tall else [Vector3(-6.4, 3, 0)]), 0.17, 0.1, snap)

func my_score() -> float:
	return total + (ROUNDS - round_) * MAXOVER
func fmt(v: float) -> String:
	return ("%d ms" if ids.size() < 3 else "%d") % roundi(v)

## Hier läuft nirgends eine Uhr mit, an der man abzählen könnte
func seconds_left(_t: float) -> float:
	return INF
## Auch nicht an den anderen: Ihre Punkte springen, wenn sie stoppen. Darum stehen sie still, solange die eigene Uhr läuft
var _pts := {}
func points() -> Dictionary:
	if not (plays and running) or _pts.is_empty():
		_pts = super()
	return _pts

func touch(_i: int, _at: Vector2, down: bool, _t: float) -> void:
	if down and running and plays and not over.has(me):
		_stop(clock() * 1000)
func _unhandled_key_input(e: InputEvent) -> void:
	if e.pressed and not e.is_echo() and e.physical_keycode in [KEY_SPACE, KEY_ENTER]:
		touch(0, Vector2.ZERO, true, 0)

func _stop(t: float) -> void:
	running = false
	press = 0.25
	presses += 1
	shown = minf(t - from, goals[round_] + MAXOVER)
	var off := int(r(absf(shown - goals[round_])))
	total += off
	Sfx.play("good" if off < 100 else "tap")
	Sfx.buzz(25)
	main.say("Volltreffer!" if off < 100 else "%d ms daneben" % off, 1.6)
	if off < 100:
		puff(watch_.position + Vector3(0, 0, 0.6), Bau.CONF, 24, 4, 7)
	round_ += 1
	from = t + GAP + LEAD
	tally(total)
	_tell()
	if round_ >= ROUNDS:
		done(total)

func _tell() -> void:
	mirror([round_, running, from, shown, presses], true)

func draw(dt: float, t_: float) -> void:
	var t := t_ * 1000
	if plays and t_ > 0 and not over.has(me):
		if not running and t >= from - LEAD and shown > 0 and t < from:
			shown = 0.0
			_tell()
		if not running and t >= from:
			running = true
			Sfx.play("go")
			_tell()
		if running:
			shown = t - from
			if shown > goals[round_] + MAXOVER:
				_stop(t)
	elif not plays and seen.has(who):
		var s: Array = seen[who][1]
		round_ = s[0]
		running = s[1]
		from = s[2]
		shown = t - from if running else s[3]
		if s[4] != presses:
			presses = s[4]
			press = 0.25
	var k := mini(round_, ROUNDS - 1)
	var ready := round_ < ROUNDS and (running or shown == 0)
	var goal: float = goals[k if ready or round_ == 0 else round_ - 1]
	main.info("Versuch %d/%d" % [(k if ready or round_ == 0 else round_ - 1) + 1, ROUNDS])
	aim_text.text = "Ziel  %s s" % sec(goal)
	target.rotation.z = -goal / LAP * TAU
	# Auch wer zuschaut, sieht nur die Wolke: Sonst liest man die Zeit am Fernseher oder nebenan ab
	var hidden: bool = running and shown >= VISIBLE
	digits.text = "?,??" if hidden else sec(shown)
	hand.rotation.z = -shown / LAP * TAU
	var f := lerpf(fog.scale.x, 1.0 if hidden else 0.01, minf(1, dt * 8))
	fog.scale = Vector3.ONE * f
	fog.visible = f > 0.03
	fog.rotation.z = time * 0.3
	press = maxf(0, press - dt)
	knob.position.y = 2.5 - press * 0.6
	watch_.rotation.y = sin(time * 0.8) * 0.12
