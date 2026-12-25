extends Node
## Bittet Android um einen Bildschirm-Takt. Ohne Bitte wählt das Handy selbst, und manche Geräte halten ein Spiel dann
## zum Beispiel bei 45 Bildern fest, obwohl es kaum etwas zu tun hat. Außerhalb von Android passiert hier nichts.

## Liegt nur da, während die App ihre Zeichenfläche sucht. Stürzt sie dabei ab, versucht sie es nie wieder
const TRY := "user://takt"
var android := OS.get_name() == "Android" and Engine.has_singleton("AndroidRuntime")
var sdk := OS.get_version().to_int() if android else 0
var wish := 0.0
## Was dabei herauskam, für den Bericht
var note := ""
var _dead := false
var _again := 0.0
var _tries := 5

func _ready() -> void:
	_dead = not android or sdk < 30 or FileAccess.file_exists(TRY)
	if android and FileAccess.file_exists(TRY):
		note = "abgeschaltet"

## 0 heißt: keine Bitte mehr
func ask(hz: float) -> void:
	wish = hz
	if _dead:
		return
	var first := note == ""
	if first:
		FileAccess.open(TRY, FileAccess.WRITE).store_string("x")
	var ok: Variant = _send(hz)
	if first:
		DirAccess.remove_absolute(TRY)
	note = "ok" if ok else "ging nicht"
	if not ok and _tries > 0:
		_tries -= 1
		_again = 1.0

func _send(hz: float) -> bool:
	var app: Variant = Engine.get_singleton("AndroidRuntime").getActivity()
	if not app:
		return false
	var view: Variant = app.getGodot().getRenderView().getView()
	var face: Variant = view.getHolder().getSurface()
	if not face or not face.isValid():
		return false
	# 0 = der Takt ist für ein Spiel, 1 = auch umschalten, wenn der Bildschirm dabei kurz zuckt
	if sdk >= 31:
		face.setFrameRate(hz, 0, 1)
	else:
		face.setFrameRate(hz, 0)
	return true

## Nach dem Zurückkommen in die App ist die Zeichenfläche neu, die Bitte muss noch einmal raus
func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_RESUMED:
		_again = 0.7
		_tries = 5

func _process(dt: float) -> void:
	if _again > 0:
		_again -= dt
		if _again <= 0 and wish > 0:
			ask(wish)

## Was das Handy gerade gibt
func hz() -> float:
	var t := Time.get_ticks_usec()
	var v := DisplayServer.screen_get_refresh_rate()
	Meter.took("Takt lesen", t)
	return v if v > 1 and v < 1000 else 0.0

## Bildschirm und App getrennt: Gibt Android der App weniger, als der Bildschirm zeigt, bremst das System die App
func brief() -> String:
	var d: Variant = _display()
	return "Bildschirm %d, App %d Hz" % [roundi(d.getMode().getRefreshRate()), roundi(d.getRefreshRate())] if d else "%d Hz" % roundi(hz())

func _display() -> Variant:
	var app: Variant = Engine.get_singleton("AndroidRuntime").getActivity() if android else null
	return app.getWindowManager().getDefaultDisplay() if app else null

## Welche Takte der Bildschirm kann, und worauf er gerade steht
func screen() -> String:
	var d: Variant = _display()
	if not d:
		return ""
	var can := {}
	for r: float in d.getSupportedRefreshRates():
		can[roundi(r)] = true
	var l := can.keys()
	l.sort()
	return "kann %s Hz, jetzt %s" % ["/".join(l.map(func(q: int) -> String: return str(q))), brief()]
