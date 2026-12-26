class_name MusikTest
## Die Musik: Jedes Brett hat seinen Song, und den Sprung am Schleifenende hört man nicht.

static func _loud(a: PackedVector2Array) -> float:
	var s := 0.0
	for v in a:
		s += v.length_squared()
	return sqrt(s / a.size())

## 0 = dasselbe, 1 = der Unterschied ist so laut wie die Musik
static func _off(a: PackedVector2Array, b: PackedVector2Array, loud: float, n: int) -> float:
	var d := PackedVector2Array()
	for i in n:
		d.append(a[i] - b[i])
	return _loud(d) / maxf(loud, 0.001)

static func run(ok: Callable) -> void:
	for id: String in Brett.all():
		ok.call(Sfx.SONGS.has(id), "Brett %s hat keinen Song" % id)
	for key: String in Sfx.SONGS:
		if not ResourceLoader.exists("res://ton/%s.mp3" % key):
			ok.call(false, "ton/%s.mp3 fehlt" % key)
			continue
		var m := Sfx.stream(key)
		var n := int(AudioServer.get_mix_rate() * 0.15)
		var p := m.instantiate_playback()
		p.start(60.0 / m.bpm - 0.15)
		var before := p.mix_audio(1.0, n)
		var after := p.mix_audio(1.0, n)
		ok.call(p.get_loop_count() == 1, "Song %s springt nicht zurück" % key)
		# So klingt es am Anfang der Schleife
		p.start(m.loop_offset - 0.15)
		var loud := _loud(before)
		var q := [_off(before, p.mix_audio(1.0, n), loud, n)]
		var there := p.mix_audio(1.0, n)
		q += [_off(after, there, loud, 256), _off(after, there, loud, n)]
		print("Musik %s: Schleife %.1f s, Unterschied vor dem Sprung %.2f, gleich danach %.2f, danach %.2f" % ([key, 60.0 / m.bpm - m.loop_offset] + q))
		ok.call(loud > 0.01 and q.max() < 0.3, "Song %s: Den Sprung hört man. Stimmen Takt und Länge, und ist hinter dem Ende Stille?" % key)
