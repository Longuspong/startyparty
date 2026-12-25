class_name Rt
## Rechenteil eines Echtzeit-Spiels, ohne Bild. Gleiche Regeln wie src/minigames/rt/ in der Web-Version.
## Alle Geräte rechnen dasselbe Spiel mit (games/lauf.gd). Darum gilt hier:
## - Alles, was sich ändert, steht in Variablen aus Zahlen, Listen und Tabellen, nie als Verweis auf ein anderes Teil
## - Zufall nur aus rng

var ids: Array = []
var teams: Array = []
var diffs := {}
## Dauer in ms
var duration := 0.0
var rng: Rng
## Spielzeit in ms
var ms := 0.0
var _names: Array = []

const SKILL := {
	easy = {react = 0.45, noise = 0.55, speed = 0.75},
	medium = {react = 0.22, noise = 0.28, speed = 0.9},
	hard = {react = 0.08, noise = 0.1, speed = 1.0},
}

func _init(teams_: Array, sd: int, diffs_: Dictionary, dur: float) -> void:
	teams = teams_
	for t: Array in teams:
		ids.append_array(t)
	diffs = diffs_
	duration = dur
	rng = Rng.new(sd)
	start()
	var fix := ["ids", "teams", "diffs", "duration", "_names"] + fixed()
	for q: Dictionary in get_property_list():
		if q.usage & PROPERTY_USAGE_SCRIPT_VARIABLE and q.name not in fix:
			_names.append(q.name)

func start() -> void:
	pass
## Was sich nach start() nie mehr ändert und darum nicht mitgeschickt wird
func fixed() -> Array:
	return []
## So oft je Sekunde wird gerechnet
func rate() -> int:
	return 60
## So genau reist die Eingabe durchs Netz
func grain() -> float:
	return 0.01
## inp: Spieler -> [x, y, Knopf]. bots: Spieler, für die der Rechner spielt
func step(_dt: float, _inp: Dictionary, _bots: Dictionary) -> void:
	pass
## Was zu sehen ist: {p = {Spieler: [x, z, Blick, Zustand, Zusatz]}, w = [Zahlen]}
func snap() -> Dictionary:
	return {p = {}, w = []}
func done() -> bool:
	return false
func scores() -> Dictionary:
	return {}

func skill(id: int) -> Dictionary:
	return SKILL[diffs.get(id, "medium")]

func by(id: int, easy: Variant, medium: Variant, hard: Variant) -> Variant:
	var d: String = diffs.get(id, "medium")
	return easy if d == "easy" else medium if d == "medium" else hard

func pack() -> PackedByteArray:
	var out := []
	for n: String in _names:
		var v: Variant = get(n)
		out.append((v as Rng).a if v is Rng else v)
	return var_to_bytes(out)

func unpack(b: PackedByteArray) -> void:
	var d: Array = bytes_to_var(b)
	for i in _names.size():
		var v: Variant = get(_names[i])
		if v is Rng:
			(v as Rng).a = d[i]
		else:
			set(_names[i], d[i])

static func hyp(x: float, y: float) -> float:
	return sqrt(x * x + y * y)

static func clip(x: float, y: float, most := 1.0) -> Array:
	var l := hyp(x, y)
	return [x / l * most, y / l * most] if l > most else [x, y]

## Winkel zwischen -PI und PI
static func bend(a: float) -> float:
	return atan2(sin(a), cos(a))

## Rundet wie Math.round in der Web-Version
static func r(v: float, k := 1.0) -> float:
	return floorf(v * k + 0.5) / k

static func r2(v: float) -> float:
	return floorf(v * 100.0 + 0.5) / 100.0
