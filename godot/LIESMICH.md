# StartyParty in Godot 4.8

Das ganze Spiel: drei Bretter, 39 Minispiele, Bots, Mister Konfetti, allein, im WLAN oder per Code, als Android-App und im Browser. Wie es hierher kam, steht in `UMZUG.md`.

Dazu der **Stresstest**: erst ein Grafik-Vergleich (dieselbe Szene, jedes Mal eine Sache abgeschaltet), dann Stufe für Stufe mehr Bälle, Figuren und Konfetti.

## Aufbau

- `main.gd` Rahmen: Kamera, Licht, Menü, Pause, und welche Seite gerade zu sehen ist (`_sync()` bei jedem neuen Spielstand).
- `party.gd` führt die Partie: Der Gastgeber hält die Regeln und schickt jedem nur, was er sehen darf (`Partie.visible_to()`). Alle anderen zeigen `Party.s` an und schicken mit `Party.act()` zurück, was sie tun möchten. Der Fernseher ist Gastgeber ohne eigenen Platz (`Party.tv`). Wer die Verbindung verliert, kommt von selbst zurück; so lange spielt ein Bot. `Party.V` erhöhen, wenn sich alte und neue Apps nicht mehr verstehen.
- `net.gd` Verbindung, gemeinsame Uhr, Suche im WLAN. `raum.gd` Partie per Code, auch mit Browsern (die Erweiterung `addons/webrtc_native` aus dem Godot-Store, nur Android und Linux; im Browser ist WebRTC eingebaut). Der öffentliche PeerJS-Dienst trennt jeden, der keine echten PeerJS-Nachrichten schickt: Am Aufbau der Nachrichten nichts ändern, ohne es mit ihm zu prüfen.
- `regeln/` ist das Brettspiel ohne Bild und Netz: `partie.gd` der Ablauf (Spielstand `s`, Eingaben `dispatch()`, Zeit `advance()`), `bots.gd`, `bonus.gd`, `brett.gd`, `spiele.gd` (welches Minispiel wann, Wertung). Spiele, die der Gastgeber rechnet, melden ihr Ergebnis mit `rt_done()`. Die Texte zum Ergebnis macht `Spiele.text_of()`.
- `seiten/` je eine Seite: Start, Code, Warteraum, Eröffnung, Tisch (Brett mit Karten und Knöpfen), Ansage, Ergebnis, Ehrung. `zuschauen.gd` zeigt die Szenen der anderen, auf dem Fernseher und bei allen, die früher fertig sind. Grundlage ist `seite.gd`: hochkant eine Spalte, quer zwei (`hero` links, `body` rechts).
- `brett/` das Brett in 3D, `mister.gd` Mister Konfetti, `ui.gd` Knöpfe, Karten, Sprechblasen.
- `games/*_sim.gd` nur Rechnung, `games/<spiel>.gd` Bild und Eingabe, Grundlage ist `games/game.gd`; spielt jeder für sich (Keks, Turm, Minigolf …), ist es `games/solo_game.gd`, dort rechnet auch jedes Gerät die Bots aus demselben Startwert. `me` kann fehlen: Fernseher und Gäste schauen nur zu.
- `sfx.gd` Töne und Musik (`ton/`), `qr.gd` der QR-Code im Warteraum, `buch.gd` der Bericht. Einstellungen und Notiz stehen in `main.gd`.
- `art/zeichen.woff2` ist ein Auszug aus DejaVu Sans Bold für Zeichen, die den Spielschriften fehlen: Im Browser gibt es keine Schriften des Geräts.
- Lichtabhängige Materialien immer über `Kit.mat()` oder `Kit.toy()`: Das eingebaute Standard-Material verlor beim Prüfen im Handy-Modus das Sonnenlicht.

## Aus der Web-Version geholt

Nicht von Hand ändern, sondern neu holen (im Hauptordner, braucht `npm install`):

- `node godot/test/partien.mjs`: Bretter, Minispiel-Liste und alle Sprüche (`regeln/*.json`)
- `node godot/werkzeug/modelle.mjs`: Inseln, Figuren, Würfel, Mister Konfetti (`art/welt/*.scn`)
- `node godot/werkzeug/bilder.mjs`: Bilder und Zeichen für die Anzeige (`art/bild/`)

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

    GODOT=/pfad/zu/godot test/pruefen.sh                         # alles ohne Bild, auch ganze Partien übers Netz
    godot --path . -- demo=seiten:/tmp/bilder                    # Bilder machen: seiten, menue, hockey, ice, disc, stress
    godot --path . -- demo=tv:tv:cookie:/tmp/bilder:3,9            # Fernseher schaut zu, die Handys dazu: demo=tv:eins:… und demo=tv:zwei:…
    godot --path . --fixed-fps 30 -- demo=partie:/tmp/bilder:torte:4   # ganze Partie im Zeitraffer, ein Bild je neuer Lage

- `test/bots.mjs` und `test/spiele.mjs` holen Vergleichswerte aus der Web-Version, `test/pruefen.sh` rechnet sie nach.
- **Web:** `GODOT=… werkzeug/webexport.sh` baut nach `../public/` (Hauptadresse). Läuft ohne Threads, die Seite drumherum ist `werkzeug/seite.html`. Im Browser gibt es keine WLAN-Partien, nur Partien per Code. Die Musik spielt dort die Seite selbst ab.
- **App:** `werkzeug/app.sh` baut und signiert die APK, der Aufruf steht oben in der Datei. Neue Fassungen lassen sich nur mit demselben Schlüssel über die alte installieren. Er gehört nicht ins Repo.
- Verstehen sich alte und neue Fassungen nicht mehr, `Party.V` erhöhen. Dann müssen alle die neue App laden, der Browser holt sie von selbst.

Mit `peer=127.0.0.1:9000` nimmt die App zum Prüfen einen eigenen Vermittler (`test/vermittler.mjs`) statt des öffentlichen. Mit dem öffentlichen: auf einem Gerät `demo=lan:host:ice:0 code=ABCD`, auf dem anderen `demo=lan:join:ice:0 code=ABCD`.
