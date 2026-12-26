class_name Rng
## Zufall mit Startwert: gleicher Startwert, gleiche Zahlen auf jedem Gerät. Nichts daran ändern, alle Bahnen und Bots hängen davon ab.
var a := 0

func _init(sd: int) -> void:
	a = sd & 0xFFFFFFFF

static func _imul(x: int, y: int) -> int:
	return (x * (y & 0xFFFF) + (((x * (y >> 16)) & 0xFFFF) << 16)) & 0xFFFFFFFF

func next() -> float:
	a = (a + 0x6D2B79F5) & 0xFFFFFFFF
	var t := a
	t = _imul(t ^ (t >> 15), t | 1)
	t = (t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
	return float((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

func chance(p: float) -> bool:
	return next() < p

func gauss(mean: float, sd: float) -> float:
	var u := maxf(1e-9, next())
	var v := next()
	return mean + sd * sqrt(-2.0 * log(u)) * cos(TAU * v)

## Ganze Zahl von lo bis hi, beide möglich
func whole(lo: int, hi: int) -> int:
	return lo + int(floorf(next() * (hi - lo + 1)))

func pick(list: Array) -> Variant:
	return list[int(floorf(next() * list.size()))]

## Mischt die Liste selbst und gibt sie zurück
func shuffle(list: Array) -> Array:
	for i in range(list.size() - 1, 0, -1):
		var j := int(floorf(next() * (i + 1)))
		var x: Variant = list[i]
		list[i] = list[j]
		list[j] = x
	return list
