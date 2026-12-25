extends Duell
## Schaumstoff-Duell auf dem Steg: Stechen, Abwehren, Antäuschen. Gerechnet wird in foam_sim.gd.

const STEP := 0.6
## Abstand zur Mitte des Zweikampfs, halbe Länge und Höhe des Stegs
const APART := 1.2
const HALF := 3.35
const DECK := 1.52
const SIGNS := {warn = ["!", "ffd166", 0.018], open = ["Offen!", "8fe388", 0.011], good = ["Abgewehrt!", "ffffff", 0.011], hit = ["Treffer!", "ffd166", 0.011], full = ["Volltreffer!", "ff8fab", 0.013]}
var sgn := 1
var pals: Array = []
var press := 0
var shift := 0.0
var over := -1
var ev := -1

func sim_() -> Rt:
	return FoamSim.new(Net.teams, Net.game_seed, diffs(), secs() * 1000)

## Hand (vor, hoch), Neigung der Nudel (0 = senkrecht), Neigung der Figur nach hinten, Schritt nach vorn
static func pose(st: int, t: float) -> Array:
	match st:
		FoamSim.WINDS:
			# Erst sichtbar ausholen, dann zustechen
			var k := clampf((t - (FoamSim.WIND + FoamSim.GRACE - 0.14)) / 0.14, 0, 1)
			return [-0.35 + k * 1.05, 0.75, 1.5, 0.22 - k * 0.5, -0.12 + k * 0.4]
		FoamSim.FAKE: return [0.1, 0.7, 1.1, 0.1, 0.06]
		FoamSim.RESTS: return [0.45, 0.72, 1.6, -0.12, 0.12]
		FoamSim.GUARDS: return [0.62, 0.35, 0.12, 0.05, 0.0]
		FoamSim.OPEN: return [0.3, 0.6, 2.5, -0.15, 0.0]
		FoamSim.HURT: return [0.1, 0.7, 0.5, 0.45, 0.0]
		FoamSim.STUN: return [-0.1, 0.8, -0.7, 0.55, 0.0]
		FoamSim.FALLS: return [0.0, 1.1, -0.6, 1.3, 0.0]
		FoamSim.WINS: return [0.3, 1.2, 0.2, 0.0, 0.0]
	return [0.45, 0.6, 0.75, 0.0, 0.0]

func scene() -> void:
	Kulisse.side(self, "hafen", {back = 1.5})
	# Ich stehe immer links
	sgn = -1 if mi == 1 else 1
	var b := Bau.new().m(Bau.box(HALF * 2, 0.32, 1.5), "d99a5b", 0, DECK - 0.17)
	for i in 2 * FoamSim.STEPS - 1:
		b.m(Bau.box(0.05, 0.34, 1.52), "a86c34", (i - FoamSim.STEPS + 1) * STEP, DECK - 0.165)
	for x: float in [-2.6, 0.0, 2.6]:
		b.m(Bau.cyl(0.2, 0.24, 3, 10), "8a5a34", x, -0.1)
	for k: int in [-1, 1]:
		b.m(Bau.rbox(0.34, 0.37, 1.55, 0.05), Bau.PINK, k * (HALF - 0.16), DECK - 0.16, 0, {lit = 0.2})
	b.node(self)
	for i in 2:
		var d := (-1 if i == 0 else 1) * sgn
		var c: Color = Bau.BLUE if i else Bau.SUN
		var g := Node3D.new()
		add_child(g)
		var lean := Node3D.new()
		g.add_child(lean)
		var f := fig(men[i], 1.2)
		hang(lean, f)
		f.rotation.y = -d * 1.05
		var noodle := Bau.new().m(Bau.cyl(0.14, 0.14, 1.9, 14), c, 0, 0.95, 0, {lit = 0.3}).m(Bau.ball(0.15, 12), c, 0, 1.9, 0, {lit = 0.3}).m(Bau.cyl(0.17, 0.17, 0.36, 14), "ffffff", 0, 0.12).node(g)
		hang(g, tag(men[i], 0.009), Vector3(0, 2.4, 0.3))
		var word := name_tag("", 0.011)
		hang(g, word, Vector3(0, 3.0, 0.6))
		var shield := halo(Color.WHITE, 1.7, 0.5)
		hang(g, shield, Vector3(-d * 0.75, 1.15, 0.8))
		pals.append({g = g, d = -d, lean = lean, f = f, noodle = noodle, word = word, shield = shield, p = pose(0, 0), said = "", wait = 0.0, wet = false, y = 0.0, vy = 0.0, out = 0.0})
	if plays:
		main.tasten.setup([{label = "Abwehren", icon = "b_schild.svg", look = "white"}, {label = "Stechen", icon = "b_nudel.svg"}])
		main.tasten.pressed.connect(func(i: int) -> void:
			if now <= 0 or raw.w[1] >= 0:
				return
			press = press % 49 + 1
			steer(0.5 if i == 1 else -0.5, press / 100.0, true)
			Sfx.play("step"))

func look(snap: bool) -> void:
	main.aim(Vector3(0, 2, 0), 5, 0, [Vector3(-HALF - 0.4, 0.4, 0), Vector3(HALF + 0.4, 0.4, 0), Vector3(0, 5.0, 0)], 0.16 if main.upright() else 0.12, main.foot() if main.upright() else 0.06, snap)

func draw(dt: float, t: float) -> void:
	var w: Array = raw.w
	if ev < 0 or t < 0:
		ev = w[3]
	if w[3] > ev:
		ev = w[3]
		_hit(w[2], w[4])
	if w[1] < 0 and over >= 0:
		shift = 0.0
		if mi >= 0:
			main.say("Zurück in die Mitte!", 1.4)
	shift = lerpf(shift, w[0] * STEP * sgn, minf(1, dt * 11))
	if w[1] >= 0 and over < 0:
		main.say("%s schubst!" % nam(w[1]) if mi < 0 else "Platsch! Ein Bad für den anderen." if w[1] == mi else "Platsch! Du liegst im Wasser.", 1.8)
	over = w[1]
	for i in 2:
		_pal(i, dt)
	if plays and main.tasten.list.size():
		var st: int = raw.p[me][0]
		main.tasten.off(0, over >= 0 or not st in [FoamSim.IDLE, FoamSim.WINDS])
		main.tasten.off(1, over >= 0 or st != FoamSim.IDLE)
	if t > secs() and over < 0:
		main.say("Der nächste Treffer zählt!", 0.4)
	main.info("Bis %d× Platsch" % FoamSim.NEED)

func _hit(kind: int, who: int) -> void:
	var mid := Vector3((pals[0].g.position.x + pals[1].g.position.x) / 2, DECK + 1.2, 0.7)
	if kind == 3:
		Sfx.play("thud")
		puff(mid, ["ffffff", "ffd166", "3a86ff"], 12, 3, 8)
		return
	var word: String = {2: "good", 4: "full"}.get(kind, "hit")
	pals[who].said = word
	pals[who].wait = 0.9 if kind == 4 else 0.7
	puff(mid, {good = ["ffffff", "8fd3ff"], full = ["ffd166", "ef476f", "ffffff"], hit = ["ffd166", "ffffff"]}[word], 28 if kind == 4 else 13, 6 if kind == 4 else 3.6, 8)
	# Gut für mich: mein Treffer oder meine Abwehr
	var good := mi < 0 or who == mi
	Sfx.play(("win" if kind == 4 else "good" if kind == 1 else "item") if good else "thud")
	if mi >= 0:
		Sfx.buzz(20 if good else 90)

func _pal(i: int, dt: float) -> void:
	var f: Dictionary = pals[i]
	var st: int = raw.p[men[i]][0]
	var sec: float = raw.p[men[i]][1]
	var q := pose(st, sec)
	for k in 5:
		f.p[k] = lerpf(f.p[k], q[k], minf(1, dt * (26 if st == FoamSim.WINDS else 18)))
	# d = Blickrichtung: 1 = nach rechts
	var x: float = shift - f.d * APART + f.d * f.p[4]
	if st == FoamSim.FALLS:
		# Rückwärts vom Steg und platsch
		f.out += dt
		x -= f.d * minf(1.1, f.out * 2)
		f.vy -= dt * 14
		f.y += f.vy * dt
		if f.y < -2.6 and not f.wet:
			f.wet = true
			puff(Vector3(x, 0.1, 0.4), ["bfe9ff", "ffffff", "5cb8ea"], 34, 5, 9)
			Sfx.play("splash")
			if i == mi:
				Sfx.buzz(140)
	elif f.wet or f.out > 0:
		f.wet = false
		f.out = 0.0
		f.vy = 0.0
		f.y = 1.6
	else:
		f.vy = 0.0
		f.y = lerpf(f.y, 0, minf(1, dt * 9))
	f.g.visible = not (f.wet and f.out > 1.1)
	f.g.position = Vector3(x, DECK + f.y, 0)
	var idle := sin(time * 6 + i * 2) * 0.03 if st == FoamSim.IDLE else 0.0
	f.lean.rotation.z = f.d * (f.p[3] + idle) + (sin(time * 18) * 0.1 if st == FoamSim.STUN else sin(time * 22) * 0.06 if st == FoamSim.OPEN else 0.0)
	f.lean.position.y = absf(sin(time * 9)) * 0.5 if st == FoamSim.WINS else 0.0
	f.f.position.y = breathe(f.f, dt)
	f.noodle.position = Vector3(f.d * f.p[0], f.p[1] + f.lean.position.y, 0.55)
	f.noodle.rotation.z = -f.d * f.p[2]
	f.shield.visible = st == FoamSim.GUARDS
	f.wait -= dt
	var show_: String = "warn" if st == FoamSim.WINDS and sec < FoamSim.WIND + 0.05 and i != mi else f.said if f.wait > 0 else "open" if st == FoamSim.OPEN else ""
	f.word.visible = show_ != ""
	if show_ != "":
		f.word.text = SIGNS[show_][0]
		f.word.modulate = Color(SIGNS[show_][1])
		f.word.pixel_size = SIGNS[show_][2]

func self_counts() -> bool:
	return true
