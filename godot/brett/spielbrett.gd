class_name Spielbrett
extends Node3D
## Das Brett mit allem, was sich darauf bewegt: Figuren, Würfel, Pokal, Fähren, Schummelhummel, Ereignisse. Dazu die Kamera.
## Es zeigt nur den Spielstand (regeln/partie.gd) an und entscheidet selbst nichts.

signal chosen(to: int)
signal looked

const P := Welt.PLATEAU
## Dauer eines Zwischenhüpfers; passt zu HOP in partie.gd
const HOP := 0.44
const OFFS := [[Vector2()], [Vector2(-0.32, 0), Vector2(0.32, 0)], [Vector2(-0.34, 0.15), Vector2(0.34, 0.15), Vector2(0, -0.3)], [Vector2(-0.34, 0.2), Vector2(0.34, 0.2), Vector2(-0.34, -0.3), Vector2(0.34, -0.3)]]
## Etwas kräftiger als das Fell, damit die Augen gut zu lesen sind
const DIE := {fox = Color("f0702a"), frog = Color("2f9e3c"), penguin = Color("3d5a9e"), bunny = Color("ee6fab"), bear = Color("9b6239"), chick = Color("ffcf33")}
const TINT := {fox = Color("f2762e"), frog = Color("43b649"), penguin = Color("3d5a9e"), bunny = Color("ef7fb3"), bear = Color("9b6a42"), chick = Color("e9b81c")}
const TEAM := [Color("3a86ff"), Color("ef476f")]
## Neigung der Kamera beim Spielen (52 Grad), in der Übersicht fast senkrecht
const NEAR_EL := 0.915
const TOP_EL := 1.5
const FOV := 40.0
## Nach so vielen Sekunden ohne Berührung kehrt die freie Kamera zum Spiel zurück
const FREE_BACK := 4.0
const POWDER: Array[Color] = [Color("ef3b5d"), Color("1fa35b"), Color("ffd84d")]
const WALK := ["move", "branch", "trophy", "shop", "bee", "ferry", "plant"]

class Tok:
	var obj := Node3D.new()
	var body: MeshInstance3D
	var hopping := false
	var still := 0.0
	var mode := "slide"
	var from: Vector3
	var to: Vector3
	var t := 1.0
	var start := 0.0
	var dur := 0.3
	var h := 0.0
	var facing := 0.0
	var key := ""
	var spin := false
	## Steuert gerade ein Ereignis die Figur? Bekommt die Zeit und gibt den Ort (oder null)
	var hold := Callable()
	var launch: Variant = null
	var queue: Array[Vector3] = []
	var space := 0
	var at_shop := false
	var look: Variant = null
	## Hat Juckpulver im Fell, bis zum nächsten Wurf
	var itch := false

var welt: Welt
var cam: Camera3D
var fx := Funken.new()
var signs: Schilder
var dice := Wuerfel.new()
var b: Dictionary
var me := ""
var time := 0.0
var toks := {}
## Ganzes Brett von oben
var overview := false
## Freier Platz neben den Anzeigen (Bildpunkte): oben, unten, links, rechts
var inset := Vector4()
var _inset := Vector4(-1, 0, 0, 0)
var _size_k := 1.0
var _ring: MeshInstance3D
var _active := ""
var _trophy: Node3D
var _tro_to := Vector3()
var _tro_at := -1
var _tro := {}
var _tro_gone := false
var _tro_shake := false
var _tro_up := 0.35
var _at_trophy := {}
var _slots: Array[String] = []
var _order := {}
var _left := -1
var _choices: Array[Dictionary] = []
var _choice_key := ""
var _bee: Node3D
var _bee_home := Vector3()
var _bee_to := {}
var _bee_loot: Array[Node3D] = []
var _bee_gone := false
var _bee_back := 1.0
var _bee_talk := false
var _traps := {}
var _keeper: Node3D
var _shop_on := false
var _ferries := {}
var _rider := ""
var _cherries := {}
var _loot := {}
var _loot_done := ""
var _ev := {}
var _ev_key := ""
var _gift_hold: Variant = null
## Juckpulver unterwegs: from, to, start, tin (Streudose), umbrella
var _itch := {}
# Kamera
var _look := Vector3()
var _az := 0.0
var _el := NEAR_EL
var _dist := 30.0
var free := {}
var _free_at := 0.0
var _view := {k = "board", key = "", since = 0.0, pts = [], min = 12.0, max = 20.0, lift = 0.0, side = 0.0}
var _turn_key := ""
var _fit := {}
var _fingers := {}
var _drag := {}
var _aspect := 0.5
var _tan := tan(deg_to_rad(FOV / 2))
var _shadow := 0.0

## Nur zum Prüfen: eigene Uhr, damit Bilder immer denselben Moment zeigen
static var fake := -1.0
static func now() -> float:
	return fake if fake >= 0 else Time.get_ticks_usec() / 1000000.0

static func out_back(x: float) -> float:
	return 1 + 2.4 * pow(x - 1, 3) + 1.4 * pow(x - 1, 2)

static func turn_to(a: float, want: float, k: float) -> float:
	return a + angle_difference(a, want) * minf(1, k)

static func color_of(s: Dictionary, pid: String, die := false) -> Color:
	var p: Variant = s.players.get(pid)
	if p == null:
		return Color("d81e5b")
	if s.settings.mode == "teams":
		return TEAM[int(p.team)]
	return (DIE if die else TINT)[p.char]

func spot(i: int) -> Vector3:
	return welt.spot(i)

func build(which: String, env: Environment, sun: DirectionalLight3D, signs_: Schilder) -> void:
	signs = signs_
	welt = Welt.new()
	add_child(welt)
	welt.build(which, env, sun)
	b = welt.b
	cam = Camera3D.new()
	cam.near = 0.5
	cam.far = 260
	add_child(cam)
	signs.cam = cam
	signs.clear()
	add_child(fx)
	dice.to_ = self
	dice.fx = fx
	dice.signs = signs
	_trophy = Welt.piece("pokal")
	add_child(_trophy)
	_ring = Kit.ring(0.62, 0.06, Kit.glow(Color("ffd166")))
	_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_ring)
	_ring.visible = false
	var info := welt.info
	for i in info.ferries.size():
		var f: Dictionary = info.ferries[i]
		var boat := Welt.piece("faehre%d" % (i % 4))
		add_child(boat)
		var home := Vector3(f.home[0], f.home[1], f.home[2])
		boat.position = home
		boat.rotation.y = f.rot
		_ferries[int(f.id)] = {boat = boat, home = home, dock = Vector3(f.dock[0], f.dock[1], f.dock[2]), rot = f.rot, ride = {}}
	if info.keeper:
		_keeper = Welt.piece("papagei")
		_keeper.scale = Vector3.ONE * 0.85
		_keeper.position = Vector3(info.keeper[0], info.keeper[1], info.keeper[2])
		_keeper.rotation.y = info.keeper[3]
		add_child(_keeper)
	if info.bee and b.has("bee"):
		_bee_home = Vector3(info.bee[0], info.bee[1], info.bee[2])
		_bee = Welt.piece("hummel")
		_bee.position = _bee_home
		add_child(_bee)
		for n: String in ["pokal", "beutel"]:
			var o := Welt.piece(n)
			o.position = Vector3(0, -0.62, 0.25)
			o.scale = Vector3.ONE * (0.45 if n == "pokal" else 1.0)
			o.visible = false
			_bee.add_child(o)
			_bee_loot.append(o)
	_look = _center()
	_dist = minf(_top_dist(), 44)

## Was erst später auftaucht, einmal winzig zeigen, eins nach dem anderen: Sonst lädt das Handy es genau dann, wenn es erscheint,
## und das Bild steht (Wirbelwind: 0,7 Sekunden)
func warm() -> void:
	for n: String in ["kanone", "wirbel", "regen", "geschenk", "pups", "wolke_pups", "kaugummi", "marke", "kirsche"]:
		if not Welt.has(n):
			continue
		var o := Welt.piece(n)
		o.position.z = -4
		o.scale = Vector3.ONE * 0.0005
		cam.add_child(o)
		for k in 4:
			await Engine.get_main_loop().process_frame
		if not is_inside_tree():
			return
		o.queue_free()
	fx.burst(cam.global_position - cam.global_basis.z * 4, [Color.WHITE], 1, 0.0, 0.0, 0.001)

## Von außen auf die Mitte des Bretts geschaut
func _az_of(p: Vector3) -> float:
	var c := _center()
	return _az if Vector2(p.x - c.x, p.z - c.z).length() < 1 else atan2(p.x - c.x, p.z - c.z)

func _center() -> Vector3:
	return Vector3(b.cake.x, P, b.cake.z) if b.has("cake") else Vector3(0, P, 0)

func _stand(which: Dictionary) -> Vector3:
	var x: float = (which.at[0] - 500.0) / 50.0
	var z: float = (which.at[1] - 500.0) / 50.0
	return Vector3(x, welt.ground(x, z), z)

# ---------- Spielstand übernehmen ----------

func update(s: Dictionary, me_: String) -> void:
	me = me_
	var ph: Dictionary = s.phase
	var t := now()
	if ph.k != "event":
		_gift_hold = null
	var who: String = ph.pid if ph.has("pid") else ""
	welt.finale(s.round > 0 and s.round > s.settings.rounds - 3, not toks.size())
	# Wer sich gerade selbst umschaut, wird zum eigenen Zug zurückgeholt
	if ph.k == "turn":
		var k := "%d:%d:%s" % [s.round, s.turnIdx, ph.pid]
		if k != _turn_key and ph.pid == me and free.size():
			follow()
		_turn_key = k
	_update_cherries(s, t)
	_update_traps(s)
	if b.has("fixedTrophy"):
		# Nach dem Kauf wird der Pokal eingesammelt und wächst später an derselben Stelle neu
		if ph.k == "trophy":
			_at_trophy = {pid = ph.pid, n = s.players[ph.pid].trophies}
		elif _at_trophy.size():
			var a := _at_trophy
			_at_trophy = {}
			if toks.has(a.pid) and s.players.has(a.pid) and s.players[a.pid].trophies > a.n:
				_tro = {mode = "collect", from = _trophy.position, via = toks[a.pid].obj.position, start = t, dur = 2.4}
	var gone: bool = true if s.get("trophyBack") else false
	if _tro_gone and not gone:
		_tro = {mode = "grow", from = _tro_to, start = t, dur = 1.6}
	_tro_gone = gone
	_update_event(s, t)
	if s.trophyAt != _tro_at and s.trophyAt >= 0:
		var first := _tro_at < 0
		_tro_at = s.trophyAt
		var to := spot(_tro_at)
		if first:
			_trophy.position = to
		elif ph.k == "event" and ph.get("kind", "") == "trophy":
			_tro = {mode = "fly", from = _trophy.position, start = t, dur = 2.6}
		else:
			_tro = {mode = "collect", from = _trophy.position, via = toks[who].obj.position if toks.has(who) else to, start = t, dur = 2.4}
		_tro_to = to
	# Wer würfelt, hat die Kamera wieder für sich
	if _itch.size() and (ph.k != "turn" or ph.get("shake", false)):
		_itch.see = false
	_tro_shake = ph.k == "event" and ph.get("kind", "") == "trophy" and ph.get("stage", "") == "announce"
	_update_bee(ph)
	_update_ferry(ph, t)
	_update_order(s, t)
	_update_tokens(s, ph, t)
	_active = who if ph.k in ["turn", "roll", "move", "branch", "trophy", "shop", "ferry", "bee", "plant", "event", "duel"] else ""
	_ring.visible = _active != ""
	if dice.busy() or ph.k in ["turn", "roll"]:
		dice.update(s, color_of(s, who, true) if who != "" else Color.WHITE, t, b)
	_plan(s, t)
	# Schrittzähler über der Figur. Am Laden spricht der Händler, dort käme er seiner Blase in die Quere
	_left = int(ph.left) if ph.k in ["move", "branch", "plant"] or (ph.k == "ferry" and not ph.get("ride", false)) else -1
	if _left <= 0:
		signs.drop("schritte")
	_update_choices(ph)

func _update_tokens(s: Dictionary, ph: Dictionary, t: float) -> void:
	# Beim Startwürfeln stehen alle nebeneinander am Start
	var lineup := {}
	if ph.k == "order":
		var ids: Array = ph.rolls.keys()
		var a := _az_of(spot(b.start))
		for i in ids.size():
			lineup[ids[i]] = spot(b.start) + Vector3(cos(a), 0, -sin(a)) * (i - (ids.size() - 1) / 2.0) * 1.05 + Vector3(sin(a), 0, cos(a)) * 0.35
	_slots = _slots.filter(func(id: String) -> bool: return s.players.has(id))
	for id: String in s.order:
		if not _slots.has(id):
			_slots.append(id)
	var by := {}
	for id in _slots:
		var at: int = s.players[id].pos
		if not by.has(at):
			by[at] = []
		by[at].append(id)
	var walking: bool = ph.k in WALK or (ph.k == "event" and ph.get("kind", "") == "gum")
	# Wer am Laden oder bei der Hummel hält, steht auf dem Weg davor und schaut zum Händler
	var at_bee: bool = ph.k == "bee" or (ph.k == "event" and ph.get("then") != null)
	var stall: Dictionary = b.get("bee" if at_bee else "shop", {})
	var shopper: String = ph.pid if stall.size() and (ph.k == "shop" or at_bee) else ""
	_shop_on = shopper != "" and not at_bee
	for at: int in by:
		var ids: Array = by[at]
		for i in ids.size():
			var id: String = ids[i]
			if id == _rider:
				continue
			var o: Vector2 = OFFS[mini(3, ids.size() - 1)][mini(3, i)]
			var goal := spot(at) + Vector3(o.x, 0, o.y)
			var here := id == shopper
			if here:
				goal = _stand(stall)
			elif lineup.has(id):
				goal = lineup[id]
			_token(id, s).itch = s.players[id].get("itch", false)
			_move(_token(id, s), id, goal, at, here, stall, walking and ph.pid == id, ph, t)
	# Hielt ein Ereignis jemanden fest, ohne dass er das Feld wechselt: sanft absetzen
	if _ev.size() and _ev.result > 0 and _ev.kind != "cannon":
		for id: String in toks:
			var k: Tok = toks[id]
			if k.hold.is_valid() and id != _rider:
				k.hold = Callable()
				k.from = k.obj.position
				k.t = 0
				k.start = t
				k.mode = "fly"
				k.dur = 0.7
				k.h = 0.3
	for id: String in toks.keys():
		if not s.players.has(id):
			toks[id].obj.queue_free()
			toks.erase(id)

func _move(k: Tok, _id: String, goal: Vector3, at: int, here: bool, stall: Dictionary, walks: bool, ph: Dictionary, t: float) -> void:
	var was := k.at_shop
	k.at_shop = here
	k.look = atan2(stall.x - goal.x, stall.z - goal.z) if here else null
	k.hopping = walks
	var prev := k.space
	k.space = at
	if (k.queue[-1] if k.queue.size() else k.to).distance_to(goal) <= 0.01:
		return
	k.queue.clear()
	var p := k.obj.position
	var far := Vector2(p.x - goal.x, p.z - goal.z).length()
	# Start immer am Boden, nie mitten in der Luft (sonst schrauben sich Sprünge hoch)
	k.from = Vector3(p.x, welt.ground(p.x, p.z), p.z)
	k.to = goal
	k.t = 0
	k.start = t
	k.spin = ph.k == "event" and ph.get("kind", "") == "swap"
	if k.launch != null:
		# Aus der Kanone geschossen: hoher Bogen quer über die Insel
		k.from = k.launch
		k.launch = null
		k.hold = Callable()
		k.mode = "fly"
		k.dur = minf(2.2, 1.2 + far * 0.07)
		k.h = 4 + far * 0.12
	elif k.hold.is_valid():
		k.from = p
		k.hold = Callable()
		k.mode = "fly"
		k.dur = minf(2, 1.1 + far * 0.06)
		k.h = 1.6
	elif walks and far > 0.8:
		k.mode = "hop"
		k.dur = 0.56
		k.h = 0.55
		var way: int = b.spaces[prev].next.find(at)
		var via: Array = b.spaces[prev].via[way] if way >= 0 and b.spaces[prev].has("via") and b.spaces[prev].via.size() > way and b.spaces[prev].via[way] else []
		for q: String in ["shop", "bee"]:
			if b.has(q) and b[q].from == prev and (here or was):
				# Zum Stand nur die Zwischenhüpfer davor, danach nur die dahinter
				var all: Array = b.spaces[prev].via[0] if b.spaces[prev].has("via") and b.spaces[prev].via.size() and b.spaces[prev].via[0] else []
				var hop: int = b[q].hop
				var cut := hop if hop >= 0 else all.size() / 2
				via = all.slice(0, cut) if here else all.slice(hop + 1 if hop >= 0 else cut)
				break
		if via.size():
			for v: Array in via:
				var x: float = (v[0] - 500.0) / 50.0
				var z: float = (v[1] - 500.0) / 50.0
				k.queue.append(Vector3(x, P + 0.3 + v[2] if v.size() > 2 and v[2] != null else welt.ground(x, z), z))
			k.queue.append(goal)
			k.to = k.queue.pop_front()
			k.dur = HOP
			k.h = 0.45
		Sfx.play("step", 0.35, 0.95 + randf() * 0.1)
	elif k.spin:
		k.mode = "fly"
		k.dur = 1
		k.h = 1.1
	elif far < 1.6:
		k.mode = "slide"
		k.dur = 0.3
		k.h = 0.05
	else:
		k.mode = "fly"
		k.dur = minf(1.8, 0.8 + far * 0.07)
		k.h = minf(2.2, 0.6 + far * 0.12)
	if far > 0.05:
		k.facing = atan2(k.to.x - k.from.x, k.to.z - k.from.z)

func _token(id: String, s: Dictionary) -> Tok:
	var p: Dictionary = s.players[id]
	var key := "%s%d%s" % [p.char, p.team, s.settings.mode]
	if toks.has(id) and toks[id].key == key:
		return toks[id]
	if toks.has(id):
		toks[id].obj.queue_free()
	var k := Tok.new()
	k.key = key
	Kit.add(k.obj, Kit.cyl(0.36, 0.4, 0.08, 20), Kit.mat(color_of(s, id), 0.5), Vector3(0, 0.04, 0)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	k.body = Kit.figure(p.char + "_idle")
	k.body.scale = Vector3.ONE * 0.85
	k.obj.add_child(k.body)
	k.space = p.pos
	k.from = spot(p.pos)
	k.to = k.from
	k.obj.position = k.from
	add_child(k.obj)
	toks[id] = k
	return k

# ---------- Startwürfeln, Abzweigung, Fallen ----------

func _update_order(s: Dictionary, t: float) -> void:
	var ph: Dictionary = s.phase
	if ph.k != "order":
		for id: String in _order:
			_order[id].die.queue_free()
			signs.drop("platz" + id)
		_order.clear()
		return
	for id: String in ph.rolls:
		if not _order.has(id):
			var d := Wuerfel.die(6, color_of(s, id, true))
			add_child(d)
			_order[id] = {die = d, val = 0, n = -1, since = 0.0, rank = -1}
		var o: Dictionary = _order[id]
		var rolls: Array = ph.rolls[id]
		var val := 0 if ph.need.has(id) or not rolls.size() else int(rolls[-1])
		if val != o.val or rolls.size() != o.n:
			if val and val != o.val:
				Sfx.play("settle", 0.5, 0.8 + val * 0.1)
			o.val = val
			o.n = rolls.size()
			o.since = t
		o.rank = ph.ranking.find(id) if ph.get("ranking") else -1

func _update_choices(ph: Dictionary) -> void:
	var key := "%s%s" % [ph.options, ph.pid == me] if ph.k == "branch" else ""
	if key == _choice_key:
		return
	_choice_key = key
	for c in _choices:
		c.o.queue_free()
		signs.drop("weg%d" % c.to)
	_choices.clear()
	if key == "":
		return
	for to: int in ph.options:
		var o := Kit.add(self, Kit.cyl(0.36, 0.0, 0.62, 4), Kit.glow(Kit.SUN if ph.pid == me else Color.WHITE))
		o.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_choices.append({o = o, to = to, label = str(b.spaces[to].get("label", ""))})

func _update_traps(s: Dictionary) -> void:
	var want: Dictionary = s.get("traps", {})
	for at: int in _traps.keys():
		if not want.has(at) or _traps[at].key != want[at].kind:
			_traps[at].g.queue_free()
			_traps.erase(at)
	for at: int in want:
		if _traps.has(at):
			continue
		var g := Node3D.new()
		var thing := Welt.piece("pups" if want[at].kind == "whoopee" else "kaugummi")
		thing.scale = Vector3.ONE * 0.8
		thing.rotation.y = 0.5
		var mark := Welt.piece("marke")
		g.add_child(thing)
		g.add_child(mark)
		g.position = spot(at) + Vector3(0, 0.02, 0)
		add_child(g)
		_traps[at] = {g = g, key = want[at].kind, mark = mark}

# ---------- Hummel und Fähre ----------

func _update_bee(ph: Dictionary) -> void:
	if not _bee:
		return
	var to := {}
	if ph.k == "event" and ph.get("kind", "") == "bee":
		var other: String = ph.other if ph.get("other") != null else ""
		to = {pid = other, carry = false} if other != "" and ph.get("stage", "") == "announce" else {pid = ph.pid, carry = other != ""}
	if not to.size() and _bee_gone:
		_bee_gone = false
		_bee.position = _bee_home
		_bee_back = 0
	if to.get("carry", false) and not _bee_to.get("carry", false) and not _bee_gone:
		var cup: bool = ph.get("loot", "") == "trophy"
		_bee_loot[0].visible = cup
		_bee_loot[1].visible = not cup
	if to.size() and not _bee_to.size():
		Sfx.play("hum", 0.5)
	_bee_to = to
	_bee_talk = ph.k == "bee"

func _update_ferry(ph: Dictionary, t: float) -> void:
	var rides: bool = ph.k == "ferry" and ph.get("ride", false)
	if rides and _rider != ph.pid:
		_rider = ph.pid
		var f: Dictionary = _ferries.get(int(ph.from), {})
		var dest: Dictionary = _ferries.get(int(ph.to), {})
		if f.size() and dest.size() and toks.has(ph.pid):
			var k: Tok = toks[ph.pid]
			var from: Vector3 = f.boat.position
			# Fahrzeit nach Strecke, passt in die Überfahrt der Regeln (4,6 s)
			f.ride = {pid = ph.pid, from = from, to = dest.dock, start = t, wait = 0.7, dur = clampf(from.distance_to(dest.dock) / 3.6, 2.2, 3.6), back = false}
			var shore := k.obj.position
			var boat: Node3D = f.boat
			k.hold = func(q: float) -> Variant:
				var e := (q - t) / 0.55
				var deck := boat.position + Vector3(0, 0.16, 0)
				return deck if e >= 1 else shore.lerp(deck, e) + Vector3(0, sin(PI * e) * 0.7, 0)
			Sfx.play("splash", 0.4)
	if not rides:
		_rider = ""

# ---------- Ereignisse ----------

func _update_event(s: Dictionary, t: float) -> void:
	var ph: Dictionary = s.phase
	var kind: String = ph.get("kind", "") if ph.k == "event" and ph.get("kind") != null else ""
	var key := "%s|%s|%s" % [kind, ph.pid, ph.get("stage", "")] if kind != "" else ""
	if key == _ev_key:
		return
	_ev_key = key
	if key == "":
		return
	if ph.get("stage", "") == "announce" or not _ev.size() or _ev.pid != ph.pid or _ev.kind != kind:
		_clear_event()
		_start_event(kind, ph.pid, s, t)
	if ph.get("stage", "") == "result" and _ev.size() and not _ev.result:
		_event_result(s, ph, t)

func _clear_event() -> void:
	if not _ev.size():
		return
	for o: Node3D in _ev.objs:
		o.queue_free()
	signs.drop("ev")
	if toks.has(_ev.pid):
		toks[_ev.pid].hold = Callable()
	_ev = {}

func _start_event(kind: String, pid: String, s: Dictionary, t: float) -> void:
	var k := _token(pid, s)
	var at := k.to
	_ev = {kind = kind, pid = pid, start = t, result = 0.0, at = at, objs = [], count = 0, thing = null, puffs = [], text_at = 0.0, stuck = 0.0}
	var put := func(name_: String, off: Vector3, tiny := false) -> Node3D:
		var o := Welt.piece(name_)
		o.position = at + off
		if tiny:
			o.scale = Vector3.ONE * 0.01
		add_child(o)
		_ev.objs.append(o)
		_ev.thing = o
		return o
	match kind:
		"cannon":
			put.call("kanone", Vector3(0, -2, 0))
			var side := at + Vector3(0.15, 0, 0.9)
			var top := at + Vector3(0, 1.15, 0)
			k.hold = func(q: float) -> Variant:
				var e := q - t
				if e < 0.45:
					# zur Seite hüpfen, damit die Kanone Platz hat
					var u := e / 0.45
					var p := at.lerp(side, u)
					p.y = at.y + sin(PI * u) * 0.45
					return p
				if e < 1.5:
					return side
				if e < 2.2:
					var u := (e - 1.5) / 0.7
					var p := side.lerp(top, u)
					p.y = side.y + (top.y + 0.25 - side.y) * u + sin(PI * u) * 0.9
					return p
				return top + Vector3(0, 0.25 - clampf((e - 2.2) / 0.4, 0, 1) * 1.25, 0)
		"swap":
			put.call("wirbel", Vector3(), true)
			Sfx.play("whoosh", 0.7, 0.7)
			k.spin = true
			k.hold = func(q: float) -> Variant:
				var e := q - t
				if e < 0.9:
					return null
				var u := clampf((e - 0.9) / 1.6, 0, 1)
				return at + Vector3(sin(e * 7) * 0.3 * u, 1.7 * u + sin(e * 5) * 0.08, cos(e * 7) * 0.3 * u)
		"rain":
			put.call("regen", Vector3(0, 2.5, 0), true)
		"whoopee":
			put.call("pups", Vector3())
			_ev.thing.rotation.y = 0.4
			k.hold = func(q: float) -> Variant:
				var e := q - t
				if e < 0.7:
					return at + Vector3(0, 0.28, 0)
				if e < 1.5:
					return at + Vector3(sin(e * 60) * 0.05, 0.28 - (e - 0.7) * 0.25, 0)
				var u := clampf((e - 1.5) / 0.55, 0, 1)
				return at + Vector3(0, 0.08 * (1 - u) + sin(PI * u) * 1.2, 0)
		"gum":
			put.call("kaugummi", Vector3())
			_ev.thing.visible = false
		"donate":
			put.call("geschenk", Vector3(0, 1.9, 0), true)

func _event_text(text: String, at: Vector3, c: Color) -> void:
	_ev.text = text
	_ev.text_p = at
	_ev.text_at = now()
	_ev.text_c = c

func _event_result(s: Dictionary, ph: Dictionary, t: float) -> void:
	_ev.result = t
	var other: String = ph.other if ph.get("other") != null else ""
	match _ev.kind:
		"cannon":
			var rim: Vector3 = _ev.thing.position + Vector3(0, 1.45, 0)
			if toks.has(_ev.pid):
				toks[_ev.pid].launch = rim
			fx.burst(rim, Funken.LOUD, 60, 7, 7)
			_event_text("WUMMS!", rim + Vector3(0, 1, 0), Color("ff5d8f"))
			Sfx.play("boom")
			Sfx.buzz(120, 1.0)
		"rain":
			fx.burst(_ev.at + Vector3(0, 1.2, 0), Funken.LOUD, 40, 4, 6)
		"donate":
			if other != "":
				_ev.gift = (toks[other].to if toks.has(other) else spot(s.players[other].pos)) + Vector3(0, 0.9, 0)
		"swap":
			if toks.has(other):
				toks[other].spin = true
				# Stehen beide auf demselben Feld, tauschen sie dort wenigstens die Plätze
				if s.players[_ev.pid].pos == s.players[other].pos:
					var i := _slots.find(_ev.pid)
					var j := _slots.find(other)
					if i >= 0 and j >= 0:
						_slots[i] = other
						_slots[j] = _ev.pid

func _anim_event(t: float, dt: float) -> void:
	if not _ev.size():
		return
	var e: float = t - _ev.start
	var r: float = t - _ev.result if _ev.result else -1.0
	if _ev.get("text"):
		var u: float = t - _ev.text_at
		signs.put("ev", _ev.text, _ev.text_p + Vector3(0, u * 0.3, 0), 1.2, _ev.text_c, minf(1, u / 0.15))
	var done := r > 2.5 or e > 16
	var o: Node3D = _ev.thing
	var at: Vector3 = _ev.at
	match _ev.kind:
		"cannon":
			var out := at.y - 0.3
			if r < 0:
				o.position.y = at.y - 2 + (out - at.y + 2) * out_back(clampf((e - 0.5) / 0.9, 0, 1))
				# Drei, zwei, eins: die Kanone bebt immer stärker
				var n := 1 if e > 4.3 else 2 if e > 3.4 else 3 if e > 2.5 else 0
				if n and n != _ev.count:
					_ev.count = n
					_event_text(str(n), at + Vector3(0, 2.6, 0), Kit.SUN)
					Sfx.play("count", 0.8)
				o.position.x = at.x + sin(time * 40) * ((4 - n) * 0.02 if n else 0.0)
				o.scale = Vector3(1, 1 - (absf(sin(time * 9)) * 0.06 if n else 0.0), 1)
			else:
				var q := maxf(0, 0.25 - r)
				o.position.x = at.x
				o.scale = Vector3(1 + q * 0.8, 1 - q * 1.2, 1 + q * 0.8)
				if r > 1.4:
					o.position.y = out - (r - 1.4) * 2.4
				done = r > 2.4
		"swap":
			for c: Node3D in o.get_children():
				var i := c.get_index()
				if c.name.begins_with("blatt"):
					var a := i * 1.7 + time * 6
					c.position = Vector3(sin(a) * (0.5 + 0.12 * (i % 3)), 0.5 + (i % 4) * 0.42 + sin(time * 2 + i) * 0.2, cos(a) * (0.5 + 0.12 * (i % 3)))
					c.rotation = Vector3(time * 5, a, time * 3)
				else:
					c.rotation.y = time * (7 + i * 1.3)
					c.position.x = sin(time * 3 + i) * 0.06 * i
			o.scale = Vector3.ONE * maxf(0.01, clampf(e / 0.8, 0, 1) * (clampf(1 - (r - 1.6) / 0.6, 0, 1) if r > 1.6 else 1.0))
			if r > 0 and toks.has(_ev.pid):
				var p: Vector3 = toks[_ev.pid].obj.position
				o.position = Vector3(p.x, at.y, p.z)
		"rain":
			o.scale = Vector3.ONE * maxf(0.01, clampf(e / 0.6, 0, 1) * (clampf(1 - (r - 0.4) / 0.6, 0, 1) if r > 0.4 else 1.0))
			o.position.y = at.y + 2.5 + sin(time * 2) * 0.1
			o.rotation.y = time * 0.4
			if r < 0.4 and e > 0.5 and randf() < dt * 25:
				fx.burst(o.position + Vector3(randf() - 0.5, -0.4, randf() * 0.8 - 0.4), [Funken.LOUD[randi() % 4]], 1, 0.3, 3)
		"whoopee":
			var u := clampf((e - 0.7) / 0.8, 0, 1)
			var body: Node3D = o.get_node_or_null("koerper")
			if body:
				body.scale = Vector3(1 + u * 0.15, 1 - u * 0.7, 1 + u * 0.15)
			var n := mini(4, int((e - 0.7) / 0.18) + 1)
			while e > 0.7 and _ev.count < n:
				var i: int = _ev.count
				var p := Welt.piece("wolke_pups")
				p.position = at + Vector3(sin(i * 2.1) * 0.35, 0.3, 0.45 + (i % 2) * 0.2)
				p.scale = Vector3.ONE * 0.01
				add_child(p)
				_ev.objs.append(p)
				_ev.puffs.append([p, t])
				if not i:
					_event_text("PFFFFT!", at + Vector3(0, 2.3, 0), Color("6fae2a"))
					Sfx.play("pups")
					Sfx.buzz(180, 0.6)
				_ev.count += 1
			for q: Array in _ev.puffs:
				var a: float = t - q[1]
				q[0].position.y += dt * 0.55
				q[0].scale = Vector3.ONE * maxf(0.01, minf(1, a * 4) * clampf(2 - a, 0, 1))
			if r > 0.4:
				o.scale = Vector3.ONE * maxf(0.01, 1 - (r - 0.4) * 2)
		"gum":
			# Sichtbar, sobald die Figur darauf steht; Fäden ziehen beim vergeblichen Hüpfen
			var k: Tok = toks.get(_ev.pid)
			if k and k.t >= 1 and not k.queue.size() and not o.visible:
				o.visible = true
				_ev.stuck = t
				_event_text("Klebt!", at + Vector3(0, 2.3, 0), Color("e2479c"))
				Sfx.play("gum")
			if o.visible:
				var a: float = t - _ev.stuck
				var pull := absf(sin(a * 6)) if a < 1.8 else 0.0
				o.scale = Vector3(1 - pull * 0.12, 1 + pull * 1.4, 1 - pull * 0.12)
				if k and a < 1.8:
					k.obj.position.y = k.to.y + pull * 0.3
				done = done or _ev_key == ""
		"donate":
			o.rotation.y = time * 2
			if r < 0 or not _ev.has("gift"):
				o.scale = Vector3.ONE * clampf(e / 0.4, 0.01, 1)
				o.position.y = at.y + 1.9 + sin(time * 4) * 0.12
			elif o.visible:
				var u := clampf(r / 1.1, 0, 1)
				o.position = (at + Vector3(0, 1.9, 0)).lerp(_ev.gift, u) + Vector3(0, sin(PI * u) * 1.6, 0)
				if u >= 1:
					o.visible = false
					fx.burst(_ev.gift, [Color("3a86ff"), Color("ffd166"), Color.WHITE], 24, 3, 6)
					_gift_hold = _ev.gift
					Sfx.play("good", 0.7)
	if done:
		for q: Node3D in _ev.objs:
			q.queue_free()
		signs.drop("ev")
		for k: Tok in toks.values():
			k.spin = false
		_ev = {}

# ---------- Bewegung ----------

func frame(dt: float) -> void:
	time += dt
	var t := now()
	welt.frame(dt, time, cam)
	fx.frame(dt, time)
	# In der Übersicht wachsen Felder und Figuren, damit man sie auf dem Handy erkennt
	_size_k += ((1.5 if overview else 1.0) - _size_k) * minf(1, dt * 6)
	_anim_trophy(t, dt)
	_anim_event(t, dt)
	for id: String in toks:
		_anim_token(toks[id], id, t, dt)
	var act: Tok = toks.get(_active)
	if act:
		var held := act.hold.is_valid()
		var p := act.obj.position if held else act.to
		_ring.position = Vector3(p.x, p.y + (-0.05 if held else 0.02), p.z)
		_ring.scale = Vector3.ONE * (1 + sin(time * 5) * 0.06)
	dice.frame(dt, t, act.to if act else null, cam, spot)
	if act and act.t >= 1 and not act.hold.is_valid():
		var q := dice.squash
		if q < 1:
			act.body.scale *= Vector3(1 + (1 - q) * 0.6, q, 1 + (1 - q) * 0.6)
		if dice.close():
			act.obj.position.y = act.to.y
		act.body.rotation.z += sin(t * 32) * 0.07 * dice.wiggle
	_anim_order(t, dt)
	for at: int in _traps:
		_traps[at].mark.position.y = 1.0 + sin(time * 3) * 0.07
		_traps[at].mark.rotation.y = time * 1.5
	if act and _left > 0:
		signs.put("schritte", str(_left), act.obj.position + Vector3(0, 2.0, 0), 0.8, Kit.SUN)
	for i in _choices.size():
		var c := _choices[i]
		c.o.position = spot(c.to) + Vector3(0, 1.2 + sin(time * 5 + i) * 0.15, 0)
		c.o.rotation.y = _az
		if c.label != "":
			signs.put("weg%d" % c.to, c.label, spot(c.to) + Vector3(0, 2.0, 0), 0.6, Color.WHITE)
	var bee: Variant = _anim_bee(dt)
	_anim_ferries(t)
	_anim_keeper()
	var loot: Variant = _anim_cherries(t, dt)
	var powder: Variant = _anim_itch(t, dt)
	# Wohin schauen alle?
	var see: Variant = null
	if _order.size():
		see = spot(b.start)
	elif _tro_shake or _tro.get("mode", "") in ["fly", "grow"]:
		see = _trophy.position
	elif powder != null:
		see = powder
	elif _ev.get("kind", "") == "donate" and _ev.has("gift") and _ev.thing.visible:
		see = _ev.thing.position
	elif _gift_hold != null:
		see = _gift_hold
	elif bee != null:
		see = bee
	elif loot != null:
		see = loot
	_camera(dt, act, see, t)
	welt.fields(_size_k, _az)
	signs.quiet = powder != null
	signs.frame(dt)

func _anim_token(k: Tok, id: String, t: float, dt: float) -> void:
	var held: Variant = k.hold.call(t) if k.hold.is_valid() else null
	var sc := 0.85 * _size_k
	var itch := _itches(k, id, t)
	k.body.rotation.z = sin(t * 36) * 0.2 * itch
	if held == null and k.t >= 1 and k.queue.size():
		k.from = k.to
		k.to = k.queue.pop_front()
		k.t = 0
		k.start = t
		k.mode = "hop"
		k.dur = HOP
		k.h = 0.45
		k.facing = atan2(k.to.x - k.from.x, k.to.z - k.from.z)
		Sfx.play("step", 0.3, 0.95 + randf() * 0.1)
	if held != null:
		k.obj.position = held
		k.body.scale = Vector3.ONE * sc
	elif k.t < 1:
		# Echtzeit statt Bildtakt: auch auf langsamen Handys pünktlich fertig
		k.t = minf(1, (t - k.start) / k.dur)
		var e := k.t
		if k.mode == "hop":
			# Sackhüpfen: in die Knie gehen, hochschnellen, platt landen
			const A := 0.2
			const L := 0.84
			var u := clampf((e - A) / (L - A), 0, 1)
			var ease_ := u * u * (3 - 2 * u)
			k.obj.position = k.from.lerp(k.to, ease_) + Vector3(0, sin(PI * u) * k.h, 0)
			var sy := 1.0
			if e < A:
				sy = 1 - sin(e / A * PI * 0.5) * 0.24
			elif e < L:
				sy = 1 + sin(u * PI) * 0.16
			else:
				sy = 1 - sin((e - L) / (1 - L) * PI) * 0.2
			k.body.scale = Vector3(1 + (1 - sy) * 0.6, sy, 1 + (1 - sy) * 0.6) * sc
			k.body.rotation.x = sin(u * TAU) * 0.12 if e > A and e < L else 0.0
		else:
			k.obj.position = k.from.lerp(k.to, e) + Vector3(0, sin(PI * e) * k.h, 0)
			k.body.scale = Vector3(1, 1 + sin(PI * e) * 0.15, 1) * sc
			k.body.rotation.x = 0
			if e >= 1 and k.mode == "fly" and k.h > 3:
				fx.burst(k.to, [Color("fffaf0"), Color("e8dcc0")], 14, 3, 7)
				Sfx.play("thud", 0.8)
				Sfx.buzz(50, 0.8)
	else:
		# Zwischen den Hüpfern wartet man nicht still, sondern wippt
		var bob := absf(sin(time * 6)) * 0.08 if k.hopping else absf(sin(time * 4)) * 0.12 if id == _active else 0.0
		k.obj.position = Vector3(k.to.x, k.to.y + maxf(bob, absf(sin(t * 12)) * 0.22 * itch), k.to.z)
		if itch > 0 and randf() < dt * 14 * itch:
			fx.burst(k.obj.position + Vector3(0, 1.0, 0), [POWDER[randi() % 3]], 1, 1.6, 6, 0.8)
		var breath := sin(time * 2.4 + k.space) * 0.015
		k.body.scale = Vector3(1 - breath, 1 + breath, 1 - breath) * sc
		k.body.rotation.x = 0
	if k.spin and (k.t < 1 or held != null):
		k.obj.rotation.y += dt * 14
		return
	# Zwischen zwei Hüpfern weiter in Laufrichtung schauen, erst nach einer Pause zur Kamera drehen
	k.still = 0.0 if k.t < 1 or k.hopping else k.still + dt
	var to_cam := k.still > 1.2
	var want := k.facing
	if k.look != null and k.t >= 1 and not k.queue.size():
		want = k.look
	elif to_cam:
		want = atan2(cam.position.x - k.obj.position.x, cam.position.z - k.obj.position.z)
	k.obj.rotation.y = turn_to(k.obj.rotation.y, want, dt * (4 if to_cam else 10))

# ---------- Juckpulver ----------

const TIN_UP := 0.3
const TIN_FLY := 0.9
const TIN_POUR := 1.2

## Die Streudose fliegt von from zu to und streut dort. Mit Regenschirm (shield) prallt alles ab
func itch(from: String, to: String, text: String, shield: bool) -> void:
	if not toks.has(from) or not toks.has(to):
		return
	_end_itch()
	_itch = {from = from, to = to, start = now(), text = text, tin = _picture("item_itch"), umbrella = _picture("item_umbrella") if shield else null, see = true, shaken = 0, hit = false}
	Sfx.play("item", 0.6)

func _picture(name_: String) -> Sprite3D:
	var o := Sprite3D.new()
	o.texture = load("res://art/bild/%s.webp" % name_)
	o.pixel_size = 1.35 / o.texture.get_height()
	o.scale = Vector3.ONE * 0.01
	add_child(o)
	return o

func _end_itch() -> void:
	for q: String in ["tin", "umbrella"]:
		if _itch.get(q):
			_itch[q].queue_free()
	_itch = {}

## Wie heftig kratzt sich diese Figur gerade? Erst, wenn das Pulver da ist, später immer mal wieder
func _itches(k: Tok, id: String, t: float) -> float:
	if not k.itch or k.t < 1:
		return 0.0
	if _itch.size() and _itch.to == id:
		return clampf((t - _itch.start - TIN_UP - TIN_FLY - 0.25) / 0.2, 0, 1)
	return 0.6 if fmod(t + k.to.x * 0.7, 3.0) < 0.75 else 0.0

## Gibt den Ort zurück, auf den alle schauen sollen
func _anim_itch(t: float, dt: float) -> Variant:
	if not _itch.size():
		return null
	var a: Tok = toks.get(_itch.from)
	var z: Tok = toks.get(_itch.to)
	var e: float = t - _itch.start
	var there := TIN_UP + TIN_FLY
	if not a or not z or e > there + TIN_POUR + 1.0:
		_end_itch()
		return null
	var high := Vector3(0, 2.75 if _itch.umbrella else 2.3, 0)
	var u := smoothstep(0.0, 1.0, (e - TIN_UP) / TIN_FLY)
	var tin: Sprite3D = _itch.tin
	# Das Bild streut nach rechts unten: Die Dose steht links über dem Kopf
	var side := -cam.global_basis.x * 0.42
	var p := (a.to + Vector3(0, 2.2, 0)).lerp(z.to + high + side, u) + Vector3(0, sin(PI * u) * 1.5, 0)
	var pours := e > there and e < there + TIN_POUR
	var size_ := out_back(clampf(e / TIN_UP, 0, 1)) * clampf((there + TIN_POUR + 0.3 - e) / 0.3, 0, 1)
	tin.position = p + (Vector3(0, sin(t * 30) * 0.09, 0) if pours else Vector3())
	tin.basis = (cam.global_basis.orthonormalized() * Basis(Vector3.BACK, sin(t * 30) * 0.16 if pours else -u * TAU)).scaled_local(Vector3.ONE * maxf(0.01, size_ * _size_k))
	if e > TIN_UP and not _itch.has("off"):
		_itch.off = true
		Sfx.play("whoosh", 0.7)
	if pours:
		var n := int((e - there) / 0.13)
		if n >= _itch.shaken:
			_itch.shaken = n + 1
			Sfx.play("rattle", 0.5, 1.3 + (n % 2) * 0.25)
			# Rieselt nach unten, am Schirm prallt es zur Seite weg
			if _itch.umbrella:
				fx.burst(z.to + Vector3(0, 2.3, 0), POWDER, 6, 3.4, 9)
			else:
				fx.burst(p - side * 0.6 - Vector3(0, 0.3, 0), POWDER, 9, 0.8, 8)
	if _itch.umbrella:
		var o: Sprite3D = _itch.umbrella
		o.position = z.obj.position + Vector3(0, 1.75, 0)
		o.basis = cam.global_basis.orthonormalized().scaled_local(Vector3.ONE * maxf(0.01, 1.25 * _size_k * out_back(clampf((e - TIN_UP - 0.35) / 0.3, 0, 1)) * clampf((there + TIN_POUR + 0.9 - e) / 0.3, 0, 1)))
	if e > there + 0.3 and not _itch.hit:
		_itch.hit = true
		signs.say(_itch.text, z.to + Vector3(0, 3.1, 0), Color("8dffb8") if _itch.umbrella else Color("ffd84d"))
		if _itch.to == me:
			Sfx.buzz(180, 0.7)
	return p.lerp(z.obj.position, clampf((e - there) / 0.4 + 0.35 * u, 0, 1)) if _itch.see else null

func _anim_order(t: float, dt: float) -> void:
	for id: String in _order:
		var k: Tok = toks.get(id)
		if not k:
			continue
		var o: Dictionary = _order[id]
		var d: MeshInstance3D = o.die
		var p := Vector3(k.obj.position.x, k.to.y + 2.1, k.obj.position.z)
		if not o.val or t - o.since < 0.55:
			d.rotation += Vector3(dt * 9, dt * 7, 0)
			d.position = p + Vector3(0, absf(sin(time * 9 + p.x)) * 0.25, 0)
		else:
			d.position = p
			d.basis = Basis(d.basis.get_rotation_quaternion().slerp(Quaternion(Wuerfel.normal(o.val), (cam.global_position - p).normalized()), 1 - exp(-dt * 14)))
		if o.rank >= 0:
			signs.put("platz" + id, "%d." % (o.rank + 1), p + Vector3(0, 0.95 + sin(time * 4 + p.x) * 0.06, 0), 0.6 if o.rank else 0.8, Color.WHITE if o.rank else Kit.SUN)

func _anim_trophy(t: float, dt: float) -> void:
	var o := _trophy
	# Steht jemand auf dem Feld, schwebt der Pokal über dem Kopf
	var above := toks.values().any(func(k: Tok) -> bool: return k.space == _tro_at and k.obj.position.distance_to(_tro_to) < 1)
	_tro_up += ((1.75 if above else 0.35) - _tro_up) * minf(1, dt * 6)
	var hover := _tro_to + Vector3(0, _tro_up + sin(time * 2) * 0.12, 0)
	o.rotation.z = sin(time * 30) * 0.12 if _tro_shake else 0.0
	o.visible = _tro_at >= 0 and (not _tro_gone or _tro.size() > 0)
	if not _tro.size():
		o.position = hover
		o.rotation.y += dt * 1.2
		o.scale = Vector3.ONE * _size_k
		return
	var e: float = (t - _tro.start) / _tro.dur
	match _tro.mode:
		"grow":
			if not _tro.has("lit"):
				_tro.lit = true
				fx.burst(_tro_to + Vector3(0, 0.6, 0), Funken.GOLD, 36, 3.5, 5)
			o.position = hover
			o.scale = Vector3.ONE * maxf(0.011, out_back(clampf(e, 0, 1)))
		"fly":
			var u := clampf(e, 0, 1)
			o.position = (_tro.from as Vector3).lerp(hover, u * u * (3 - 2 * u)) + Vector3(0, sin(PI * u) * 4.5, 0)
			o.rotation.y += dt * 2
		"collect":
			# Schrumpft in die Figur, ein neuer Pokal wächst woanders aus dem Boden
			if e < 0.3:
				o.position = (_tro.from as Vector3).lerp(_tro.via + Vector3(0, 0.8, 0), e / 0.3)
				o.scale = Vector3.ONE * (1 - e / 0.3 * 0.9)
			elif e < 0.55 or _tro_gone:
				o.scale = Vector3.ONE * 0.001
			else:
				if not _tro.has("lit"):
					_tro.lit = true
					fx.burst(_tro_to + Vector3(0, 0.6, 0), Funken.GOLD, 30, 3.5, 5)
				o.position = hover
				o.scale = Vector3.ONE * maxf(0.011, out_back(clampf((e - 0.55) / 0.45, 0, 1)))
	o.rotation.y += dt * 6
	if e >= 1:
		if _tro.mode == "grow":
			Sfx.play("trophy", 0.8)
		_tro = {}
		o.scale = Vector3.ONE
		o.visible = not _tro_gone

func _anim_ferries(t: float) -> void:
	var i := 0
	for f: Dictionary in _ferries.values():
		var o: Node3D = f.boat
		i += 1
		var want: float = f.rot
		if f.ride.size():
			var r: Dictionary = f.ride
			var u := clampf((t - r.start - r.wait) / r.dur, 0, 1)
			var way: Vector3 = r.to - r.from
			want = atan2(way.x, way.z) if u > 0 and not (u >= 1 and r.back) else o.rotation.y
			if u > 0 and u < 1:
				o.position = (r.from as Vector3).lerp(r.to, u * u * (3 - 2 * u))
			if u >= 1:
				if r.back:
					f.ride = {}
				elif _rider != r.pid:
					# Ist die Figur ausgestiegen, fährt sie leer zurück
					f.ride = {pid = "", from = o.position, to = f.home, start = t, wait = 1.2, dur = 3.2, back = true}
		o.rotation.y = turn_to(o.rotation.y, want, 0.08)
		o.position.y = 0.05 + sin(time * 1.3 + i) * 0.04
		o.rotation.z = sin(time * 1.1 + i) * 0.04

## Papagei: wippt leicht, winkt mit dem Flügel und spricht, solange jemand am Laden steht
func _anim_keeper() -> void:
	if not _keeper:
		return
	var wing: Node3D = _keeper.get_node_or_null("winken")
	if wing:
		wing.rotation.z = 2.2 + sin(time * 10) * 0.45 if _shop_on else 0.0
	var y: float = welt.info.keeper[1]
	_keeper.position.y = y + (absf(sin(time * 5)) * 0.08 if _shop_on else absf(sin(time * 1.6)) * 0.02)
	if _shop_on:
		signs.put("papagei", "Möchtest du was kaufen?", Vector3(_keeper.position.x, y + 1.6 + sin(time * 3) * 0.05, _keeper.position.z), 0.45)
	else:
		signs.drop("papagei")

## Bewegt die Hummel; gibt ihren Ort zurück, wenn die Kamera ihr folgen soll
func _anim_bee(dt: float) -> Variant:
	if not _bee:
		return null
	if _bee_talk:
		signs.put("hummel", "Pssst …", _bee_home + Vector3(0, 1.15 + sin(time * 3) * 0.05, 0), 0.42, Color("ffc23d"))
	else:
		signs.drop("hummel")
	_bee.visible = not _bee_gone
	if _bee_gone:
		return null
	var flap := 0.6 + sin(time * 46) * 0.55
	for w: Array in [["fluegel_l", -1], ["fluegel_r", 1]]:
		var o: Node3D = _bee.find_child(w[0], true, false)
		if o:
			o.rotation.z = w[1] * flap
	var body: Node3D = _bee.get_node_or_null("koerper")
	if body:
		body.position.y = sin(time * 3) * 0.06
	_bee_back = minf(1, _bee_back + dt * 1.5)
	_bee.scale = Vector3.ONE * maxf(0.01, out_back(_bee_back)) * 1.3
	var k: Tok = toks.get(_bee_to.get("pid", ""))
	var goal := k.to + Vector3(0.55, 1.35, 0.25) if k else _bee_home + Vector3(sin(time * 0.7) * 0.5, 0, cos(time * 0.9) * 0.35)
	var prev := _bee.position
	var d := prev.distance_to(goal)
	_bee.position = prev.lerp(goal, 1 - exp(-dt * (2.2 if d > 3 else 3.2))) + Vector3(0, minf(1, d / 6) * dt * 2, 0)
	var v := _bee.position - prev
	_bee.rotation.y = turn_to(_bee.rotation.y, atan2(v.x, v.z) if v.length_squared() > 1e-6 and _bee_to.size() else atan2(cam.position.x - _bee.position.x, cam.position.z - _bee.position.z), dt * 6)
	if k and _bee_to.carry and d < 0.35:
		# Beute abgeben und in einer Konfettiwolke verschwinden
		for o in _bee_loot:
			o.visible = false
		_bee_gone = true
		fx.burst(_bee.position, [Color("ffc23d"), Color("2b2340"), Color("ff5d8f"), Color("ffd166"), Color.WHITE], 50, 4, 6)
		Sfx.play("trophy", 0.8)
		return null
	return _bee.position if _bee_to.size() and (_bee_to.pid != _active or _bee_to.carry) and d > 0.5 else null

# ---------- Schnapp-Kirschen ----------

func _update_cherries(s: Dictionary, t: float) -> void:
	var want: Dictionary = s.get("cherries", {})
	var ph: Dictionary = s.phase
	var snaps: bool = ph.k == "event" and ph.get("kind", "") == "cherry"
	for at: int in want:
		var owner_: String = want[at]
		if _cherries.has(at) and _cherries[at].owner == owner_ and not _cherries[at].gone:
			continue
		if _cherries.has(at):
			_cherries[at].g.queue_free()
		var g := Welt.piece("kirsche")
		var c := color_of(s, owner_)
		for q: MeshInstance3D in [g] + g.find_children("*", "MeshInstance3D", true, false) if g is MeshInstance3D else g.find_children("*", "MeshInstance3D", true, false):
			q.mesh = _dyed(q.mesh, c)
		# Am Feldrand nach außen (zur Kamera hin), damit Figuren auf dem Feld Platz haben
		var p := spot(at)
		var out := Vector3(p.x - _center().x, 0, p.z - _center().z)
		p += (out.normalized() if out.length() > 0.1 else Vector3.BACK) * 0.55 - Vector3(0, 0.28, 0)
		g.position = p
		g.scale = Vector3.ONE * 0.01
		add_child(g)
		_cherries[at] = {g = g, owner = owner_, born = t, snap = 0.0, gone = 0.0, at = p}
		fx.burst(p + Vector3(0, 0.5, 0), [Color("ff5d8f"), Color.WHITE, c, Color("3aa35b")], 26, 3, 4)
		Sfx.play("item", 0.6)
	for at: int in _cherries:
		var c: Dictionary = _cherries[at]
		if want.get(at, "") == c.owner or c.gone:
			continue
		if snaps and ph.get("stage", "") == "announce":
			c.snap = t
			Sfx.play("bonk", 0.9, 0.8)
		c.gone = t + (1.7 if c.snap else 0.0)
	# Pokal fliegt von der Kirsche zum Besitzer
	if snaps and ph.get("stage", "") == "result" and ph.get("loot", "") == "trophy" and ph.get("other") and not _loot.size() and _loot_done != "%s%s%d" % [ph.pid, ph.other, s.round]:
		_loot_done = "%s%s%d" % [ph.pid, ph.other, s.round]
		var g := Welt.piece("pokal")
		g.scale = Vector3.ONE * 0.5
		add_child(g)
		_loot = {g = g, from = ph.pid, to = ph.other, start = t}

static var _dye := {}
## Die Kirsche trägt die Farbe ihres Besitzers. Im Modell ist diese Stelle knallmagenta
static func _dyed(m: Mesh, c: Color) -> Mesh:
	var key := [m.get_rid(), c]
	if not _dye.has(key):
		var out := ArrayMesh.new()
		for k in m.get_surface_count():
			var a := m.surface_get_arrays(k)
			var cs: PackedColorArray = a[Mesh.ARRAY_COLOR]
			for i in cs.size():
				if cs[i].r > 0.8 and cs[i].b > 0.8 and cs[i].g < 0.2:
					cs[i] = Color(c, cs[i].a)
			a[Mesh.ARRAY_COLOR] = cs
			out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
			out.surface_set_material(k, m.surface_get_material(k))
		_dye[key] = out
	return _dye[key]

func _anim_cherries(t: float, dt: float) -> Variant:
	for at: int in _cherries.keys():
		var c: Dictionary = _cherries[at]
		var g: Node3D = c.g
		var body: Node3D = g.find_child("koerper", true, false)
		var mouth: Node3D = g.find_child("mund", true, false)
		var sc := maxf(0.01, out_back(clampf((t - c.born) / 0.6, 0, 1)))
		var up := absf(sin(time * 3 + at)) * 0.08
		var gape := 1.0
		if c.snap:
			var u := sin(minf(1, (t - c.snap) / 0.5) * PI)
			up = u * 0.7
			gape = 1 + absf(sin((t - c.snap) * 14)) * 3.5
			sc *= 1 + u * 0.35
		if c.gone and t >= c.gone:
			sc *= maxf(0.01, 1 - (t - c.gone) / 0.45)
			if t - c.gone >= 0.45:
				fx.burst(c.at + Vector3(0, 0.5, 0), [Color("ff5d8f"), Color.WHITE, Color("3aa35b")], 20, 2.5, 3)
				g.queue_free()
				_cherries.erase(at)
				continue
		if body:
			body.position.y = up
		if mouth:
			mouth.scale.y = gape
		g.scale = Vector3.ONE * sc
		g.rotation.y = turn_to(g.rotation.y, atan2(cam.position.x - g.position.x, cam.position.z - g.position.z), dt * 5)
	if not _loot.size():
		return null
	var a: Tok = toks.get(_loot.from)
	var z: Tok = toks.get(_loot.to)
	var e: float = (t - _loot.start) / 1.5
	if not a or not z or e >= 1:
		if z:
			fx.burst(z.obj.position + Vector3(0, 1.2, 0), Funken.GOLD, 30, 3.5, 5)
		_loot.g.queue_free()
		_loot = {}
		return null
	_loot.g.position = a.obj.position.lerp(z.obj.position, e * e * (3 - 2 * e)) + Vector3(0, 1.2 + sin(PI * e) * 2.5, 0)
	_loot.g.rotation.y += dt * 8
	return _loot.g.position

## Schwebender Text (+3, Pokal!) über einer Figur
func float_text(pid: Variant, text: String, c: Color) -> void:
	signs.say(text, toks[pid].to + Vector3(0, 1.8, 0) if pid != null and toks.has(pid) else _center() + Vector3(0, 2, 0), c)

# ---------- Kamera ----------

func _set_view(k: String, key: String, pts: Array, min_ := 0.0, max_ := 0.0, lift := 0.0, side := 0.0) -> void:
	if _view.key == key:
		_view.pts = pts
	else:
		_view = {k = k, key = key, since = now(), pts = pts, min = min_, max = max_, lift = lift, side = side}

## Regie: Jede Phase bekommt ihre Einstellung. So sehen auch die, die gerade warten, worum es geht
func _plan(s: Dictionary, _t: float) -> void:
	var ph: Dictionary = s.phase
	var pid: String = ph.pid if ph.has("pid") else ""
	var at: Vector3 = toks[pid].to if toks.has(pid) else _center()
	var id := "%d:%d:%s" % [s.round, s.turnIdx, pid]
	match ph.k:
		"order":
			_set_view("plan", "order", toks.values().map(func(k: Tok) -> Vector3: return k.to), 10, 16, 0.8)
		"show", "lobby":
			_set_view("board", ph.k, [])
		"roundIntro":
			# Rundenanfang: Da steht der Pokal!
			if s.get("trophyBack") or s.trophyAt < 0:
				_set_view("board", "r%d" % s.round, [])
			else:
				_set_view("spot", "r%d" % s.round, [spot(s.trophyAt)], 13, 13, 0.4)
		"turn", "roll":
			_set_view("plan", ph.k + id, [at] + dice.goals().map(spot), 11.5, 19)
		"branch":
			_set_view("plan", "branch%s%s" % [id, ph.options], [at] + ph.options.map(spot), 11.5, 18, 0.4)
		"shop", "bee":
			var st: Dictionary = b[ph.k]
			_set_view("plan", ph.k + id, [_stand(st), Vector3(st.x, P, st.z)], 9.5, 12, 0.7, 0.8)
		"trophy", "plant", "ferry":
			if ph.k == "ferry" and ph.get("ride", false):
				_set_view("follow", "ride" + id, [], 14, 14)
			else:
				_set_view("spot", ph.k + id, [at], 11.5, 11.5, 0.5)
		"event":
			# Ereignisse mit Weitblick (Kanone, Wirbelwind, Pokal-Wanderung) brauchen mehr Platz als Streiche
			_set_view("follow", "ev%s%s" % [id, ph.get("kind")], [], 15.0 if ph.get("kind") in ["cannon", "swap", "trophy"] else 11.5, 0, 0.6)
		_:
			_set_view("follow", ph.k + id, [], 12.5, 12.5, 0.2)

## Blickpunkt und Abstand, damit alle Punkte ins Bild passen
func _frame_of(pts: Array, az: float, el: float) -> Array:
	var r := Vector2(cos(az), -sin(az))
	var u := Vector2(-sin(az), -cos(az))
	var lo := Vector2(INF, INF)
	var hi := Vector2(-INF, -INF)
	for p: Vector3 in pts:
		var q := Vector2(p.x, p.z)
		var v := Vector2(q.dot(r), q.dot(u))
		lo = lo.min(v)
		hi = hi.max(v)
	var m := (lo + hi) / 2
	var half := (hi - lo) / 2
	var at := r * m.x + u * m.y
	# vorn im Bild ist alles größer, dafür ein kleiner Zuschlag
	return [Vector3(at.x, P, at.y), maxf((half.x + 1.3) / (_tan * _aspect), (half.y * sin(el) + 1.6) / _tan) + half.y * cos(el)]

func _camera(dt: float, act: Tok, see: Variant, t: float) -> void:
	_lens(dt)
	var mine: Tok = toks.get(me)
	var focus := act if act else mine
	var pos: Variant = see if see != null else focus.obj.position if focus else null
	var c := _center()
	var v := _view
	# Handy hochkant: etwas mehr Abstand
	var narrow := 1 / clampf(_aspect * 1.3, 0.6, 1.0)
	var goal: Vector3
	var dist: float
	var el := NEAR_EL
	var az := _az
	if free.size() and not _fingers.size() and t - _free_at > FREE_BACK:
		follow()
	var ease_ := 3.0
	if free.size():
		goal = free.look
		dist = free.dist
		az = free.az
		el = free.el
	elif overview:
		var f := _top_fit()
		goal = f.look
		dist = f.dist
		az = f.az
		el = TOP_EL
	elif (see == null and v.k == "board") or pos == null:
		goal = Vector3(c.x, 0, c.z)
		dist = minf(_top_dist(), 44)
	elif see != null:
		goal = pos
		# Beim Juckpulver näher heran: Man soll sehen, wen es trifft
		dist = (9.0 if _itch.size() and _itch.see else 13.5) * narrow
		az = _az_of(pos)
	elif dice.close() and focus:
		# Der Wurf: ganz nah ran
		goal = Vector3(focus.to.x, focus.to.y + 1.3, focus.to.z)
		dist = 9.6 * narrow
		el = 0.8
		az = _az_of(pos)
		ease_ = 4.5
	elif v.k != "follow" and v.pts.size():
		# An den Ständen von der Seite: So steht niemand vor dem anderen
		az = _az_of(v.pts[0] if v.k == "spot" else spot(b.start) if v.key == "order" else pos) + v.side
		var f := _frame_of(v.pts, az, el)
		goal = f[0]
		var most: float = v.max * narrow
		if v.k == "plan" and f[1] > most:
			goal = goal.lerp(v.pts[0], minf(0.75, (f[1] / most - 1) * 1.6))
		dist = clampf(f[1], v.min * narrow, most)
		# Wer dran ist, steht nie halb außerhalb
		var r := Vector3(cos(az), 0, -sin(az))
		var p0: Vector3 = v.pts[0]
		var near := dist + (p0 - goal).dot(Vector3(-sin(az), 0, -cos(az))) * cos(el)
		var room := maxf(0.5, near * _tan * _aspect - 1.5)
		var over := (p0 - goal).dot(r)
		goal += r * (over - clampf(over, -room, room))
		# Zugwechsel: erst kurz von weiter oben, dann heran
		if v.key.begins_with("turn") and t - v.since < 0.7:
			dist = maxf(dist, 20 * narrow)
	else:
		goal = pos
		# Beim Laufen schaut die Kamera ein Stück voraus
		if focus and focus.hopping:
			goal += Vector3(sin(focus.facing), 0, cos(focus.facing)) * 1.4
		dist = v.min * narrow
		az = _az_of(pos)
	if not free.size():
		if not dice.close() or overview or see != null:
			# Auf der Torte liegt das Geschehen höher
			goal.y = P if overview or pos == null or v.k == "board" else maxf(P, (pos as Vector3).y - 0.4 if see == null and focus and focus.t >= 1 else welt.ground(goal.x, goal.z) - 0.3)
		goal.y += 0.0 if overview else float(v.lift)
	var quick: bool = see != null or (focus and focus.t < 1)
	var is_free := free.size() > 0
	_look = _look.lerp(goal, 1 - exp(-dt * (14.0 if is_free else 6.0 if quick else ease_)))
	# Drehen langsamer als Folgen, damit einem nicht schwindlig wird
	_az += angle_difference(_az, az) * (1 - exp(-dt * (14.0 if is_free else 1.8)))
	var kd := 1 - exp(-dt * (14.0 if is_free else ease_ * 0.85))
	_el += (el - _el) * kd
	_dist += (dist - _dist) * kd
	cam.position = _look + Vector3(sin(_az) * cos(_el), sin(_el), cos(_az) * cos(_el)) * _dist
	cam.look_at(_look, Vector3(-sin(_az), 0, -cos(_az)) if _el > 1.4 else Vector3.UP)
	# Schatten nur so weit wie nötig, dann bleiben sie scharf. In Stufen, sonst flimmern sie beim Zoomen
	var want := 26.0 if _dist < 15 else 38.0 if _dist < 23 else 60.0 if _dist < 38 else 110.0
	if want != _shadow and is_inside_tree():
		_shadow = want
		welt.sun.directional_shadow_max_distance = want
	# Was zwischen Kamera und Figur steht, wird durchsichtig
	var show: Vector3 = (pos as Vector3) if pos != null and not overview else _look
	RenderingServer.global_shader_parameter_set("blick_von", cam.position)
	RenderingServer.global_shader_parameter_set("blick_auf", show + Vector3(0, 0.6, 0))
	RenderingServer.global_shader_parameter_set("blick_weite", 1.0 if v.side else 2.3 if pos != null and not overview and not (see == null and v.k == "board") else 0.01)

## Das Bild so verschieben, dass die Mitte zwischen den Anzeigen liegt
func _lens(dt: float) -> void:
	var view := get_viewport().get_visible_rect().size
	if _inset.x < 0:
		_inset = inset
	_inset = _inset.lerp(inset, 1 - exp(-dt * 6))
	var h := maxf(view.y * 0.35, view.y - _inset.x - _inset.y)
	var w := maxf(view.x * 0.4, view.x - _inset.z - _inset.w)
	_aspect = w / h
	var full := 2 * _tan * view.y / h * cam.near
	var up := ((_inset.y - _inset.x) / 2) / view.y * full
	var side := ((_inset.w - _inset.z) / 2) / view.y * full
	cam.set_frustum(full, Vector2(side, -up), cam.near, cam.far)

## Übersicht: das Brett so drehen, dass es den Bildschirm am besten ausfüllt
func _top_fit() -> Dictionary:
	var key := snappedf(_aspect, 0.01)
	if _fit.get("key", -1.0) == key:
		return _fit
	var best := INF
	for i in 36:
		var az := i / 36.0 * TAU
		var r := Vector2(cos(az), -sin(az))
		var u := Vector2(-sin(az), -cos(az))
		var lo := Vector2(INF, INF)
		var hi := Vector2(-INF, -INF)
		for k in b.spaces.size():
			var p := spot(k)
			var q := Vector2(Vector2(p.x, p.z).dot(r), Vector2(p.x, p.z).dot(u))
			lo = lo.min(q)
			hi = hi.max(q)
		var half := (hi - lo) / 2
		var d := maxf((half.x + 2.2) / (_tan * _aspect), (half.y + 2.6) / _tan)
		# ein kleiner Vorteil für die gewohnte Richtung, damit sich das Bild nicht ohne Grund dreht
		if d * (1.03 if i else 1.0) >= best:
			continue
		best = d
		var m := (lo + hi) / 2
		var at := r * m.x + u * m.y
		_fit = {key = key, look = Vector3(at.x, P, at.y), az = az, dist = d}
	return _fit

func _top_dist() -> float:
	return b.get("extent", 10.0) * 1.05 / (_tan * minf(1, _aspect))

# ---------- Selbst umschauen ----------

func follow() -> void:
	free = {}
	looked.emit()

func toggle_overview() -> void:
	overview = not overview
	free = {}
	looked.emit()

func _start_free() -> void:
	_free_at = now()
	if not free.size():
		free = {look = _look, az = _az, el = _el, dist = _dist}
		overview = false
		looked.emit()

func _hold_free() -> void:
	var c := _center()
	var off := Vector2(free.look.x - c.x, free.look.z - c.z).limit_length(b.get("extent", 10.0) * 1.05)
	free.look = Vector3(c.x + off.x, free.look.y, c.z + off.y)
	free.dist = clampf(free.dist, 4.5, _top_dist() * 1.15)
	free.el = clampf(free.el, 0.55, TOP_EL)

func _pan(d: Vector2) -> void:
	_start_free()
	var h := get_viewport().get_visible_rect().size.y - _inset.x - _inset.y
	var per: float = 2 * free.dist * _tan / h
	free.look += Vector3(cos(free.az), 0, -sin(free.az)) * -d.x * per + Vector3(-sin(free.az), 0, -cos(free.az)) * d.y * per / maxf(0.5, sin(free.el))
	_hold_free()

func _pinch() -> Array:
	var k := _fingers.values()
	return [k[0].distance_to(k[1]), (k[1] - k[0]).angle(), (k[0] + k[1]) / 2]

## Ein Finger verschiebt, zwei zoomen und drehen. Kurz antippen wählt an Abzweigungen den Weg
func touch(at: Vector2, down: bool, i: int) -> void:
	if down:
		_fingers[i] = at
		if _fingers.size() == 1:
			_drag = {moved = false, at = at}
		elif _fingers.size() == 2:
			_drag.moved = true
			_drag.pinch = _pinch()
		return
	if not _fingers.has(i):
		return
	var tap: bool = _fingers.size() == 1 and not _drag.get("moved", true)
	_fingers.erase(i)
	_drag.erase("pinch")
	if _fingers.size() == 1:
		_drag = {moved = true, at = _fingers.values()[0]}
	if tap:
		_pick(at)

func drag(at: Vector2, i: int) -> void:
	if not _fingers.has(i):
		return
	var d: Vector2 = at - _fingers[i]
	_fingers[i] = at
	if not _drag.moved and at.distance_to(_drag.at) < 16:
		return
	_drag.moved = true
	if _fingers.size() >= 2 and _drag.has("pinch"):
		var p := _pinch()
		_start_free()
		free.dist *= _drag.pinch[0] / maxf(20, p[0])
		free.az += angle_difference(_drag.pinch[1], p[1])
		_hold_free()
		_pan(p[2] - _drag.pinch[2])
		_drag.pinch = p
	elif _fingers.size() == 1:
		_pan(d)

func zoom(k: float) -> void:
	_start_free()
	free.dist *= k
	_hold_free()

func _pick(at: Vector2) -> void:
	var best := 150.0
	var to := -1
	for c in _choices:
		for h: float in [0.2, 1.2, 2.0]:
			var d := cam.unproject_position(spot(c.to) + Vector3(0, h, 0)).distance_to(at)
			if d < best:
				best = d
				to = c.to
	if to >= 0:
		chosen.emit(to)
