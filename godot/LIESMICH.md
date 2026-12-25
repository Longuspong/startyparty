# StartyParty-Probe (Godot 4.8)

Größerer Prototyp für die Frage, ob StartyParty nach Godot umzieht. Drei Spiele, die für ein Handyspiel heikel sind, dazu ein Stresstest:

- **Luft-Hockey**: Verzögerung im Netz. Jeder rechnet die eigenen Treffer sofort selbst, ein Tor erklärt nur, wer es kassiert.
- **Eisscholle**: vier Figuren, die sich gegenseitig wegstoßen. Wer stößt, sieht den Treffer im selben Moment.
- **Kreiselwurf**: Gefühl im Finger. Dieselbe Rechnung wie in der Web-Version (`src/minigames/sims/disc.ts`), Zahl für Zahl.
- **Stresstest**: erst ein Grafik-Vergleich (dieselbe Szene, jedes Mal eine Sache abgeschaltet), dann Stufe für Stufe mehr Bälle, Figuren und Konfetti, während man mitten hindurchschiebt.

Gespielt wird allein gegen Bots oder zu viert im WLAN oder Hotspot, ohne Internet. Ein Spiel startet erst, wenn alle „Bereit“ getippt haben.
Im Vorraum kann der Gastgeber das Netz künstlich verschlechtern. „Bericht“ zeigt Bilder je Sekunde, Netz und Korrekturen zum Kopieren.

## Aufbau

- `main.gd` Rahmen: Kamera, Licht, Menüs. `net.gd` Partie, gemeinsame Uhr, Suche im WLAN. `raum.gd` Partie per Code, auch mit Browsern (die Erweiterung `addons/webrtc_native` aus dem Godot-Store, nur Android und Linux; im Browser ist WebRTC eingebaut). `meter.gd` misst mit. `takt.gd` bittet um den Bildschirm-Takt. `buch.gd` sammelt alles für den Bericht.
- `regeln/` ist das Brettspiel ohne Bild und Netz: `partie.gd` der Ablauf (Spielstand `s`, Eingaben `dispatch()`, Zeit `advance()`), `bots.gd`, `bonus.gd`, `brett.gd`, `spiele.gd` (welches Minispiel wann, Wertung). Spiele, die der Gastgeber rechnet, melden ihr Ergebnis mit `rt_done()`; für die anderen gehört der Bot-Teil in `Spiele.parts`.
- `games/*_sim.gd` nur Rechnung, `games/<spiel>.gd` Bild und Eingabe, Grundlage ist `games/game.gd`.
- Lichtabhängige Materialien immer über `Kit.mat()` oder `Kit.toy()`: Das eingebaute Standard-Material verlor beim Prüfen im Handy-Modus das Sonnenlicht.

## Flüssig auf dem Handy

- Godots Bildtakt-Automatik (`frame_pacing/android`) ist aus: Sie regelt ein Spiel zwischen 40 und 60 Bildern von selbst auf 30 herunter. Stattdessen bittet `takt.gd` Android ausdrücklich um 120 oder 60 Bilder (`Surface.setFrameRate`). Ohne Bitte hielt ein Testhandy die App bei 45 fest, sogar mit leerem Bild.
- `main.gd` peilt je Szene 120 Bilder an und geht auf ruhige 60, wenn das nicht sicher klappt. Erst danach wird die Grafik leichter, und nur, wenn wirklich sie bremst. Umgestellt wird zwischen den Runden, mittendrin nur bei starkem Ruckeln. Was ein Handy braucht, merkt es sich bis zum nächsten Tag (`user://bild.txt`).
- Figuren über `Kit.figure()`: ein Netz statt zehn Einzelteilen. Viele gleiche Dinge über `Kit.multi()`, weit auseinanderliegende je Bahn getrennt.
- Neue Effekte in `Game.warm()` eintragen: Dort läuft jeder einmal winzig hinter der Regelseite. Sonst baut das Handy das Grafikprogramm beim ersten Tor, und das Bild steht bis zu einer halben Sekunde. Shader über `Kit.code()` laden und Leuchtfarben über `Kit.glow()`, beides bleibt im Speicher. Im Bericht muss „nachgeladen 0“ stehen.
- Der Stresstest beginnt auf dem Handy mit einer Takt-Suche: leeres Bild ohne Bitte, mit Bitte um 60 und um 120. „Bildschirm“ ist der Takt des Geräts, „App“ das, was Android der App davon gibt.
- Der Bericht nennt je Runde Grafik- und Rechenzeit in Millisekunden, den Bildtakt des Bildschirms, Akkusparmodus, Wärme und Spielmodus. Für 60 Bilder müssen Grafik und Rechnen jeweils unter 16 ms bleiben, für 120 unter 8 ms.

## Der Bericht

- `Buch.add("…")` schreibt eine Zeile ins Sammelbuch, sofort und über Starts und Versionen hinweg (höchstens etwa 60 000 Zeichen, das Älteste fällt heraus). Drin stehen Runden, Ergebnisse, Gefühl, Hänger ab 150 ms, Fehler, Abstürze und jedes Herunterregeln. Bei einem Hänger steht dabei, wer gebremst hat: „Spiel“ (eigener Code), „Zeichnen“ (Grafik, samt Warten darauf), „Handy“ (System drumherum) oder „Physik und Netz“, dazu der längste Handgriff und der letzte Klang.
- `net.gd`: `put_packet` wartet, bis Platz ist, und Rufe an unbenutzte Adressen hebt das System etwa 3 Sekunden auf. Darum ruft die Suche höchstens 33 Adressen je Sekunde einzeln, sonst steht das Bild bis zu 1,4 Sekunden.
- Handys, die im WLAN zusammen spielen, geben sich ihre Bücher von selbst weiter: beim Verbinden, im Warteraum und nach jeder Runde, nie mitten im Spiel. „Alles teilen“ auf einem Handy enthält also beide.
- Was von einem anderen Handy kommt, wird in `_take()` geprüft (Name, Größe). IP-Adressen gehören nicht ins Buch.

## Regeln und Web-Version

- `regeln/bretter.json`, `regeln/spiele.json` und `test/partien.json` kommen aus der Web-Version und werden nicht von Hand geändert. Nach einer Änderung an `src/core` oder `src/minigames/defs.ts`: im Hauptordner `node godot/test/partien.mjs`, dann die Regeln in `regeln/` nachziehen.
- `test/partien.json` enthält 29 Partien mit allen Eingaben. `test/regeln.gd` spielt sie nach, jeder Spielstand muss gleich sein. Weicht einer ab: `node godot/test/partien.mjs --voll=ORDNER`, dann `… res://test/sims.tscn -- regeln 0 1 ORDNER`, das zeigt die erste Stelle. Mit `--mehr=80:7` spielt es 80 andere Partien vor.
- Absichtlich anders: Sind beim 3-2-1 alle Menschen weg, spielt Godot das Minispiel zu Ende, die Web-Version bricht es ab.

## Prüfen und bauen

    GODOT=/pfad/zu/godot test/pruefen.sh        # alles ohne Bild, auch zwei Programme übers Netz
    godot --path . -- demo=hockey:/tmp/bilder   # Bilder machen: menu, hockey, ice, disc, stress

Export: Voreinstellungen „Android“ (APK) und „Web“ (ohne Threads, läuft auf jedem Webserver) liegen in `export_presets.cfg`.
Den Webexport nach `../public/probe/` legen (Adresse `/probe/`). Im Browser gibt es keine WLAN-Partien, nur Partien per Code.
Mit `peer=127.0.0.1:9000` nimmt die App zum Prüfen einen eigenen Vermittler statt des öffentlichen.
