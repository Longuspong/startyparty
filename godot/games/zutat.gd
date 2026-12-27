class_name Zutat
## Zutaten und Spieß für Schaschlik, auch für die Bilder auf den Tasten

## Eine Zutat, um die Mitte gebaut
static func food(kind: int) -> Bau:
	var b := Bau.new()
	match kind:
		SkewerSim.MEAT:
			b.m(Bau.rbox(0.68, 0.36, 0.56, 0.12), "a65a30", 0, 0, 0, {lit = 0.12})
			for x: float in [-0.2, 0.0, 0.2]:
				b.m(Bau.rbox(0.06, 0.38, 0.58, 0.02), "5a2c14", x, 0, 0, {rz = 0.35})
		SkewerSim.TOMATO:
			b.m(Bau.ball(0.34, 22), "ee3f2c", 0, 0, 0, {sy = 0.62, lit = 0.2}).m(Bau.star(0.2, 0.4, 0.05), "4fae3a", 0, 0.2, 0, {rx = -PI / 2, lit = 0.2})
			b.m(Bau.ball(0.07, 10), "ffd9d0", -0.15, 0.08, 0.27, {lit = 0.5})
		SkewerSim.SALAD:
			b.m(Bau.ball(0.3, 18), "a6e05c", 0, 0, 0, {sy = 0.42, lit = 0.25})
			for k in 9:
				var a := k * TAU / 9
				b.m(Bau.ball(0.14, 10), "5fb52e" if k % 2 else "7fcf3f", cos(a) * 0.31, sin(a * 2 + 0.6) * 0.06, sin(a) * 0.31, {sy = 0.62, lit = 0.2})
		SkewerSim.PEPPER:
			b.m(Bau.rbox(0.56, 0.38, 0.44, 0.16), "ffc21f", 0, 0, 0, {lit = 0.25}).m(Bau.rbox(0.2, 0.4, 0.46, 0.08), "ffdf73", 0, 0, 0, {lit = 0.3}).m(Bau.cyl(0.05, 0.07, 0.1, 8), "4fae3a", 0, 0.2)
	return b

## Leerer Spieß: Griff unten, Spitze oben. y = 0 ist die Hand
static func stick(length: float) -> Bau:
	return Bau.new().m(Bau.cyl(0.035, 0.035, length, 8), "dfe6ee", 0, length / 2 - 0.1, 0, {lit = 0.3}).m(Bau.cone(0.045, 0.18, 8), "ffffff", 0, length - 0.06, 0, {lit = 0.5}).m(Bau.cyl(0.075, 0.09, 0.34, 10), "7a4a26", 0, -0.14).m(Bau.ball(0.1, 10), Bau.SUN, 0, -0.33, 0, {lit = 0.3})
