class_name Brett
## Die drei Spielbretter (bretter.json) und Wege darauf. Koordinaten der Felder: 0 bis 1000, Welt = (x - 500) / 50.

const DEFAULT := "konfetti"
## Kein Weg dorthin
const FAR := 1 << 30
## Rundenzahl: in 5er-Schritten ab 10. Nur Minispiele darf kürzer sein
const ROUNDS := {step = 5, min = 10, min_mg = 5, max = 50}

static var _all := {}

static func all() -> Dictionary:
	if not _all.size():
		for b: Dictionary in (load("res://regeln/bretter.json") as JSON).data:
			_all[b.id] = _whole(b)
	return _all

static func by_id(id: String) -> Dictionary:
	return all().get(id, all()[DEFAULT])

## Aus der Datei kommt jede Zahl mit Komma: Nummern und Zähler wieder ganz machen
static func _whole(b: Dictionary) -> Dictionary:
	for k: String in ["rounds", "start", "fixedTrophy"]:
		if b.has(k):
			b[k] = int(b[k])
	for sp: Dictionary in b.spaces:
		sp.id = int(sp.id)
		sp.next = sp.next.map(func(n: float) -> int: return int(n))
		for k: String in ["ferry", "area"]:
			if sp.has(k):
				sp[k] = int(sp[k])
	for k: String in ["shop", "bee"]:
		if b.has(k):
			for n: String in ["from", "to", "hop"]:
				b[k][n] = int(b[k][n])
	for l: Dictionary in b.lands:
		l.area = int(l.area)
	return b

static func min_rounds(mg_only: bool) -> int:
	return ROUNDS.min_mg if mg_only else ROUNDS.min

static func fit_rounds(n: int, mg_only: bool) -> int:
	return clampi(int(floorf(float(n) / ROUNDS.step + 0.5)) * ROUNDS.step, min_rounds(mg_only), ROUNDS.max)

## Rundenzahl nach einer Änderung im Menü: Wer die Empfehlung eingestellt hat, bekommt beim Brettwechsel die des neuen
## Bretts. Eine selbst gewählte Zahl bleibt stehen
static func rounds_after(cur: Dictionary, patch: Dictionary) -> int:
	var next := cur.merged(patch, true)
	var follow: bool = not patch.has("rounds") and next.board != cur.board and cur.rounds == by_id(cur.board).rounds
	return fit_rounds(by_id(next.board).rounds if follow else next.rounds, next.mgOnly)

## Felder, auf denen man nach n Schritten steht (bis most, an Abzweigungen alle Wege; das nächste n zählt): Feld -> n
static func reach(b: Dictionary, from: int, most: int) -> Dictionary:
	var out := {}
	var ids := [from]
	for n in range(1, most + 1):
		var on := {}
		for id: int in ids:
			for x: int in b.spaces[id].next:
				on[x] = true
		ids = on.keys()
		for id: int in ids:
			if not out.has(id) and id != from:
				out[id] = n
	return out

## Kürzeste Schrittzahl entlang der Pfeile. Mit ferry zählt die Fähre als kostenloser Sprung zum Steg gegenüber
static func distance(b: Dictionary, from: int, to: int, ferry := false) -> int:
	if from == to:
		return 0
	var dist := {from: 0}
	var q := [from]
	while q.size():
		var cur: int = q.pop_front()
		var d: int = dist[cur]
		if cur == to:
			return d
		var sp: Dictionary = b.spaces[cur]
		if ferry and sp.has("ferry") and dist.get(sp.ferry, FAR) > d:
			dist[sp.ferry] = d
			q.push_front(sp.ferry)
		for n: int in sp.next:
			if dist.get(n, FAR) <= d + 1:
				continue
			dist[n] = d + 1
			q.append(n)
	return FAR

## Höhe des Bodens in Weltkoordinaten: auf einer Tortenetage deren Höhe, auf einer Treppe anteilig, sonst 0
static func level_at(b: Dictionary, x: float, z: float) -> float:
	if not b.has("cake"):
		return 0.0
	var c: Dictionary = b.cake
	var d := sqrt((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z))
	var best := 0.0
	for t: Dictionary in c.tiers:
		if d <= t.r + 0.02:
			best = maxf(best, t.h)
	for r: Array in c.ramps:
		var dx: float = r[2] - r[0]
		var dz: float = r[3] - r[1]
		var len2 := dx * dx + dz * dz
		var t: float = ((x - r[0]) * dx + (z - r[1]) * dz) / len2
		if t < -0.05 or t > 1.02:
			continue
		if absf((x - r[0]) * dz - (z - r[1]) * dx) / sqrt(len2) < 0.85:
			best = maxf(best, r[4] + (r[5] - r[4]) * clampf(t, 0.0, 1.0))
	return best

static func space_level(b: Dictionary, id: int) -> float:
	var sp: Dictionary = b.spaces[id]
	return level_at(b, (sp.x - 500.0) / 50.0, (sp.y - 500.0) / 50.0)
