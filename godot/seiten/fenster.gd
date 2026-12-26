class_name Fenster
extends SubViewportContainer
## Ein kleines Fenster beim Zuschauen: eine eigene Bühne mit der Runde eines Spielers.

class Buehne extends Buehne3D:
	func _process(_dt: float) -> void:
		_look()

var stage: Buehne
var game: Game
var id := 0
var _view: SubViewport

func _init(which: String, id_: int) -> void:
	id = id_
	stretch = true
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_view = SubViewport.new()
	_view.own_world_3d = true
	_view.msaa_3d = Viewport.MSAA_2X
	_view.handle_input_locally = false
	_view.audio_listener_enable_3d = false
	add_child(_view)
	stage = Buehne.new()
	game = Spiele.script_of(which).new()

func _ready() -> void:
	_view.add_child(stage)
	stage.small = true
	stage.setup()
	game.main = stage
	game.ids = Net.ids()
	game.me = Net.me()
	game.host = false
	game.plays = false
	game.watch = id
	stage.add_child(game)
	game.build()
	stage.cam.current = true
	game.look(true)

func frame(dt: float, t: float) -> void:
	stage.time += dt
	game.frame(dt, t)
	game.look(false)
	game.gathered()
