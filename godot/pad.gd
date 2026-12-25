class_name Pad
extends Control
## Daumen-Steuerung: Knüppel dort, wo der Finger aufsetzt, und ein großer Knopf rechts unten

var stick := Vector2.ZERO
var from := Vector2.ZERO
var on := false
var button := ""
var load_ := 1.0
var down := 0.0
const R := 105.0
const BIG := 118.0

func spot() -> Vector2:
	return Vector2(size.x - 165, size.y - 230)

func hits(at: Vector2) -> bool:
	return button != "" and at.distance_to(spot()) < BIG + 34

func _init() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func _process(dt: float) -> void:
	down = maxf(0, down - dt * 5)
	queue_redraw()

func _draw() -> void:
	var c := from if on else Vector2(175, size.y - 230)
	var a := 1.0 if on else 0.55
	draw_circle(c, R + 8, Color(Kit.INK, 0.35 * a))
	draw_circle(c, R, Color(1, 1, 1, 0.28 * a))
	var k := c + (stick * R if on else Vector2.ZERO)
	draw_circle(k, 58, Color(Kit.INK, a))
	draw_circle(k, 51, Color(Kit.CREAM, a))
	if button == "":
		return
	var s := spot()
	var r := BIG * (1.0 - down * 0.1)
	draw_circle(s + Vector2(0, 9), r + 7, Color(0, 0, 0, 0.3))
	draw_circle(s, r + 7, Kit.INK)
	draw_circle(s, r, Color("ef476f") if load_ >= 1 else Color("b9adb8"))
	if load_ < 1:
		draw_arc(s, r - 11, -PI / 2, -PI / 2 + TAU * load_, 48, Color("ffd166"), 16, true)
	var w := Ui.head.get_string_size(button, HORIZONTAL_ALIGNMENT_LEFT, -1, 50).x
	draw_string_outline(Ui.head, s + Vector2(-w / 2, 17), button, HORIZONTAL_ALIGNMENT_LEFT, -1, 50, 14, Kit.INK)
	draw_string(Ui.head, s + Vector2(-w / 2, 17), button, HORIZONTAL_ALIGNMENT_LEFT, -1, 50, Color.WHITE)
