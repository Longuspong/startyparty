# StartyParty in Godot 4.8

Das ganze Spiel: drei Bretter, 38 Minispiele, Bots, Mister Konfetti, allein, im WLAN oder per Code, als Android-App und im Browser. Was als Nächstes kommt, steht in `IDEENWELT.md`.

Dazu der **Stresstest**: erst ein Grafik-Vergleich (dieselbe Szene, jedes Mal eine Sache abgeschaltet), dann Stufe für Stufe mehr Bälle, Figuren und Konfetti.

## Aufbau

- `main.gd` Rahmen: Kamera, Licht, Menü, Pause, und welche Seite gerade zu sehen ist (`_sync()` bei jedem neuen Spielstand).
- `party.gd` führt die Partie: Der Gastgeber hält die Regeln und schickt jedem nur, was er sehen darf (`Partie.visible_to()`). Alle anderen zeigen `Party.s` an und schicken mit `Party.act()` zurück, was sie tun möchten. Der Fernseher ist Gastgeber ohne eigenen Platz (`Party.tv`). Wer die Verbindung verliert, kommt von selbst zurück; so lange spielt ein Bot. `Party.V` erhöhen, wenn sich alte und neue Apps nicht mehr verstehen; das ist nicht die Nummer der App, die steht in `project.godot`.
- `net.gd` Verbindung, gemeinsame Uhr, Suche im WLAN. `raum.gd` Partie per Code, auch mit Browsern (die Erweiterung `addons/webrtc_native` aus dem Godot-Store, nur Android und Linux; im Browser ist WebRTC eingebaut). Der öffentliche PeerJS-Dienst trennt jeden, der keine echten PeerJS-Nachrichten schickt: Am Aufbau der Nachrichten nichts ändern, ohne es mit ihm zu prüfen.
- `regeln/` ist das Brettspiel ohne Bild und Netz: `partie.gd` der Ablauf (Spielstand `s`, Eingaben `dispatch()`, Zeit `advance()`), `bots.gd`, `bonus.gd`, `brett.gd`, `spiele.gd` (welches Minispiel wann, Wertung). Spiele, die der Gastgeber rechnet, melden ihr Ergebnis mit `rt_done()`. Die Texte zum Ergebnis macht `Spiele.text_of()`. Für den Bonus-Pokal schreibt `_note()` mit, woher jede Zahl kommt (`s.tale`), `Bonus.tale()` macht daraus die Schritte für `seiten/finale.gd`; `test/regeln.gd` prüft, dass sie genau die Endwerte ergeben.
- `seiten/` je eine Seite: Start, Code, Warteraum, Eröffnung, Tisch (Brett mit Karten und Knöpfen), Ansage (Ziehung aus dem Hut und Regelseite; die Szene baut sich verdeckt dahinter auf), Ergebnis, Ehrung. `zuschauen.gd` zeigt die Szenen der anderen, auf dem Fernseher und bei allen, die früher fertig sind. Grundlage ist `seite.gd`: hochkant eine Spalte, quer zwei (`hero` links, `body` rechts).
- `brett/` das Brett in 3D, `mister.gd` Mister Konfetti, `ui.gd` Knöpfe, Karten, Sprechblasen.
- `games/*_sim.gd` nur Rechnung, `games/<spiel>.gd` Bild und Eingabe, Grundlage ist `games/game.gd`; spielt jeder für sich (Keks, Turm, Minigolf …), ist es `games/solo_game.gd`, dort rechnet auch jedes Gerät die Bots aus demselben Startwert. `me` kann fehlen: Fernseher und Gäste schauen nur zu.
- Figuren hüpfen beim Jubeln (`breathe()` gibt die Höhe zurück). Was sie tragen, hängt an der Figur oder bekommt dieselbe Höhe dazu, sonst stößt der Kopf hinein. Namen aus `tag()` gehen von allein mit. Ansehen: `demo=szene:<Ordner>:<Spiel>:<Aufteilung>:<Sekunden>:jubel`, da jubeln alle ohne Pause.
- `aktuell.gd` findet, lädt und startet neue Fassungen der Android-App (Knopf auf der Startseite und in den Einstellungen). Es liest `/download/stand.json` (leitet wie die App selbst zu GitHub Releases um), prüft die Prüfsumme und übergibt die Datei Android. Dafür hat die App das Recht `REQUEST_INSTALL_PACKAGES`.
- `sfx.gd` Töne und Musik (`ton/`). Was gerade läuft, entscheidet `_tune()` in `main.gd`, im Minispiel nach der Kulisse. `qr.gd` der QR-Code im Warteraum, `buch.gd` der Bericht. Einstellungen und Notiz stehen in `main.gd`.
- `art/zeichen.woff2` ist ein Auszug aus DejaVu Sans Bold für Zeichen, die den Spielschriften fehlen: Im Browser gibt es keine Schriften des Geräts.
- Lichtabhängige Materialien immer über `Kit.mat()` oder `Kit.toy()`: Das eingebaute Standard-Material verlor beim Prüfen im Handy-Modus das Sonnenlicht.

## Daten

- `regeln/bretter.json` (Felder, Wege, Wahrzeichen), `regeln/spiele.json` (Liste der Minispiele, `slots` sagt, wo eins vorkommt) und `regeln/texte.json` (Sprüche, Regelschritte) werden direkt geändert. `test/bretter.gd` prüft freie Wege und die Regeln für Mister Konfetti.
- `art/welt/*.scn` sind Inseln, Figuren, Würfel, Kulissen und Mister Konfetti, `art/bild/` die Bilder der Anzeige. Beides entstand aus Code der alten Web-Version (letzter Stand siehe unten bei „Die alte Web-Version“), nur die Titelbilder nicht. Kleine Änderungen gehen im Godot-Editor.
- `art/bild/game_*.webp` sind die Titelbilder der Minispiele: echte Aufnahmen aus den Szenen, ohne Anzeigen und Namen. Sieht ein Spiel anders aus als vorher, neu aufnehmen: `werkzeug/titel.sh <Spiel>`. Moment und Ausschnitt stehen in `test/demo.gd` bei `TITEL`.

## Welches Gerät wie mitspielt

| Gerät | Wie | Rolle |
|---|---|---|
| Android-Handy | App (APK) von `/download`, der Hauptweg | eröffnet oder kommt dazu |
| iPhone | Browser, Godot-Webexport auf Vercel | kommt dazu |
| Fernseher, Fire TV | Browser, Godot-Webexport auf Vercel | nur Gastgeber und Spielbrett, die Handys kommen dazu |

- Partie per Code (`raum.gd`): direkte Verbindung (WebRTC) zwischen App und Browsern, der PeerJS-Dienst reicht nur die Adressen weiter.
- Ohne Internet eröffnet die App die Partie nur im WLAN oder Hotspot (ENet), dann ohne Browser.
- Der Fernseher zählt nicht als Mitspieler, er zeigt nur das Brett und schaut bei den Minispielen zu.
- Einen QR-Code scannt die Kamera-App des Handys und öffnet den Link, in der App tippt man den Code ein.

## Die alte Web-Version

Bis zum 26.12.2026 lief StartyParty als Web-Version. Sie ist gelöscht, ihr letzter Stand liegt in der Git-Geschichte: `git show 76cc8ab:src/…` oder `git checkout 76cc8ab`. Dort sind auch die Tandem-Tour (`src/minigames/`, vorerst aus dem Spiel genommen) und der Code, aus dem die 3D-Inseln entstanden. Kullerlift und Wippenflug, die in Godot schon gebaut waren: `git show 28643cb:godot/games/…`.

## Flüssig auf dem Handy

- Godots Bildtakt-Automatik (`frame_pacing/android`) ist aus: Sie regelt ein Spiel zwischen 40 und 60 Bildern von selbst auf 30 herunter. Stattdessen bittet `takt.gd` Android ausdrücklich um 120 oder 60 Bilder (`Surface.setFrameRate`). Ohne Bitte hielt ein Testhandy die App bei 45 fest, sogar mit leerem Bild.
- `main.gd` peilt je Szene 120 Bilder an und geht auf ruhige 60, wenn das nicht sicher klappt. Erst danach wird die Grafik leichter, und nur, wenn wirklich sie bremst. Umgestellt wird zwischen den Runden, mittendrin nur bei starkem Ruckeln. Was ein Handy braucht, merkt es sich bis zum nächsten Tag (`user://bild.txt`).
- Figuren über `Kit.figure()`: ein Netz statt zehn Einzelteilen. Viele gleiche Dinge, die stehen bleiben, über `Kit.multi()`, weit auseinanderliegende je Bahn getrennt.
- Gleiche Teile, die sich bewegen, durch `gather()` geben (`Game`, zeichnet `schwarm.gd`): Sie bleiben gewöhnliche Teile, werden aber in einem Rutsch gezeichnet statt einzeln. Netz und Material müssen dasselbe Objekt sein, also einmal vor der Schleife bauen. Jedes Teil kostet sonst zwei Aufrufe, einen fürs Bild und einen für den Schatten.
- Selbst gebaute Netze: Godot zeichnet eine Fläche nur von der Seite, von der ihre Ecken im Uhrzeigersinn liegen. Verkehrt herum sieht man in die Form hinein (so sahen beim Würfel 1 und 6 gleich aus). `demo=herum:x` prüft das für alle Minispiele und Bretter, `test/bretter.gd` für jede Würfelseite.
- Seiten: Text, der lang werden kann, bricht um (`Ui.label`) oder endet mit „…“ (`Ui.name_line`). `Ui.one_line` drückt sonst die ganze Seite aus dem Bild. `demo=breit:x` prüft alle Ergebnisse, den Bonus-Pokal und die Siegerehrung hochkant und quer, ansehen: `demo=schluss:<Ordner>:<Kategorie>:<Sekunden,…>[:teams]`.
- Zum Schluss einer Runde `Sfx.fanfare()` statt `Sfx.play("win")`: Kam die Fanfare gerade erst im Spiel, bleibt sie dann still. Punkte zwischendurch klingen kürzer (`goal`, `item`). Hinter dem Ergebnis läuft `frame()` weiter, dort darf nichts von vorn anfangen. `demo=fanfare:x` prüft das für alle Minispiele.
- Vibrieren (`Sfx.buzz()`) läuft in einem eigenen Faden, weil manche Handys dafür jedes Mal bis zu 100 ms brauchen. Meldungen, die in jedem Rechenschritt kommen können (eingeklemmter Puck), zeitlich begrenzen.
- Was erst mitten im Spiel auftaucht, lädt das Handy sonst genau dann, und das Bild steht. `Game.warm()` und `Spielbrett.warm()` zeigen es vorher einmal winzig. Neue Teile für Ereignisse und neue Arten zu zeichnen (`Pinsel`) dort eintragen. `demo=geladen:x:<Spiel>` zählt nach, braucht aber Vulkan.
- `demo=messen:x:<Spiel>` zählt Aufrufe, Dreiecke und Rechenzeit einer Runde und nennt gleiche Teile, die noch einzeln gezeichnet werden. Richtwert: unter 80 Aufrufe.
- Neue Effekte in `Game.warm()` eintragen: Dort läuft jeder einmal winzig hinter der Regelseite. Sonst baut das Handy das Grafikprogramm beim ersten Tor, und das Bild steht bis zu einer halben Sekunde. Shader über `Kit.code()` laden und Leuchtfarben über `Kit.glow()`, beides bleibt im Speicher. Im Bericht muss „nachgeladen 0“ stehen.
- Der Stresstest beginnt auf dem Handy mit einer Takt-Suche: leeres Bild ohne Bitte, mit Bitte um 60 und um 120. „Bildschirm“ ist der Takt des Geräts, „App“ das, was Android der App davon gibt.
- Der Bericht nennt je Runde Grafik- und Rechenzeit in Millisekunden, den Bildtakt des Bildschirms, Akkusparmodus, Wärme und Spielmodus. Für 60 Bilder müssen Grafik und Rechnen jeweils unter 16 ms bleiben, für 120 unter 8 ms.

## Der Bericht

- `Buch.add("…")` schreibt eine Zeile ins Sammelbuch, sofort und über Starts und Versionen hinweg (höchstens etwa 60 000 Zeichen, das Älteste fällt heraus). Drin stehen Runden, Ergebnisse, Gefühl, Hänger ab 150 ms, Fehler, Abstürze und jedes Herunterregeln. Bei einem Hänger steht dabei, wer gebremst hat: „Spiel“ (eigener Code), „Zeichnen“ (Grafik, samt Warten darauf), „Handy“ (System drumherum) oder „Physik und Netz“, dazu der längste Handgriff und der letzte Klang.
- `net.gd`: `put_packet` wartet, bis Platz ist, und Rufe an unbenutzte Adressen hebt das System etwa 3 Sekunden auf. Darum ruft die Suche höchstens 33 Adressen je Sekunde einzeln, sonst steht das Bild bis zu 1,4 Sekunden.
- Handys, die im WLAN zusammen spielen, geben sich ihre Bücher von selbst weiter: beim Verbinden, im Warteraum und nach jeder Runde, nie mitten im Spiel. „Alles teilen“ auf einem Handy enthält also beide.
- Was von einem anderen Handy kommt, wird in `_take()` geprüft (Name, Größe). IP-Adressen gehören nicht ins Buch.

## Festgehaltene Partien und Runden

- `test/partien.json` enthält 29 Partien mit allen Eingaben, `test/spiele.json`, `bots.json` und `disc.json` Runden der Minispiele. Die Prüfung spielt sie nach, jeder Stand muss gleich sein. So fällt auf, wenn eine Änderung Regeln, Bots oder Physik ungewollt verstellt.
- War die Änderung gewollt: `godot --headless --path . res://test/sims.tscn -- neu` schreibt die Zahlen neu, einzeln mit `neu regeln`, `neu spiele <Spiel>`, `neu bots` oder `neu disc`. Vorher ansehen, was abweicht. Bei `neu regeln` tippen gedachte Leute passend zum neuen Ablauf (`_tap` in `test/regeln.gd`), damit weiter jede Phase vorkommt.
- Wo genau weicht eine Partie ab? `… -- regeln 0 1 ORDNER` schreibt jeden Stand in den Ordner, einmal vorher und einmal nachher, dann vergleichen.

## Prüfen und bauen

    GODOT=/pfad/zu/godot test/pruefen.sh                         # alles ohne Bild, auch ganze Partien übers Netz
    godot --path . -- demo=seiten:/tmp/bilder                    # Bilder machen: seiten, menue, hockey, ice, disc, stress
    godot --path . -- demo=tv:tv:cookie:/tmp/bilder:3,9            # Fernseher schaut zu, die Handys dazu: demo=tv:eins:… und demo=tv:zwei:…
    godot --path . --fixed-fps 30 -- demo=partie:/tmp/bilder:torte:4   # ganze Partie im Zeitraffer, ein Bild je neuer Lage
    godot --path . --fixed-fps 30 -- demo=seiten3:/tmp/bilder:pillow:4:ueben   # Regeln (nach dem Üben), Spiel und Ergebnis eines Minispiels
    godot --path . --fixed-fps 30 -- demo=szene:/tmp/bilder:row:2v2:5,20   # Szene ohne Partie, Bilder nach so vielen Sekunden
    godot --path . --fixed-fps 30 -- demo=jucken:/tmp/bilder:0.9,1.9,2.6    # Juckpulver fliegt zu einem Mitspieler, mit :schirm dahinter prallt es ab
    godot --path . --headless -- demo=weiter:x handy=weiter    # eine unterbrochene Partie aus jedem Moment wieder öffnen
    godot --path . --fixed-fps 30 -- demo=hut:/tmp/bilder:3,4,6    # Mister Konfetti zieht das Spiel aus dem Hut, mit :bonus dahinter der Bonus-Pokal
    godot --path . --fixed-fps 30 -- demo=schnick:/tmp/bilder:01:0.4,1.2   # Schnick-Schnack mit festen Zeichen: Stein gegen Schere

Ohne Bildschirm, etwa in der Cloud, gehen die Bilder mit `xvfb-run -a -s "-screen 0 1280x1280x24" godot --path . --resolution 405x877 …`. Danach beendet sich Godot manchmal nicht von selbst, also `timeout` davor.

- **Web:** `GODOT=… werkzeug/webexport.sh` baut nach `../public/` (Hauptadresse), dazu mit `werkzeug/download.mjs` die Seite `/download` (Vorlage `werkzeug/web/index.html`). Läuft ohne Threads, die Seite drumherum ist `werkzeug/seite.html`. Im Browser gibt es keine WLAN-Partien, nur Partien per Code. Die Musik spielt dort die Seite selbst ab.
- **App:** Version in `project.godot` und `export_presets.cfg` hochzählen, Neues in `werkzeug/web/neu.txt` schreiben (höchstens vier kurze Zeilen: Bis Version 20 rollt das Fenster „Aktualisieren“ nicht, sonst liegt dort der Knopf zum Laden außerhalb des Bildschirms). Beim Zusammenführen baut GitHub sie und legt sie mit `stand.json` als Release ab (`../.github/workflows/app.yml`: holt Godot mit `werkzeug/godot_holen.sh`, baut mit `werkzeug/app.sh`). Zum Ausprobieren geht `werkzeug/app.sh` auch von Hand, der Aufruf steht oben in der Datei. Neue Fassungen lassen sich nur mit demselben Schlüssel über die alte installieren. Weder Schlüssel noch App gehören ins Repo.
- Verstehen sich alte und neue Fassungen nicht mehr, `Party.V` erhöhen. Dann müssen alle die neue App laden, der Browser holt sie von selbst.

Mit `peer=127.0.0.1:9000` nimmt die App zum Prüfen einen eigenen Vermittler (`test/vermittler.mjs`) statt des öffentlichen. Mit dem öffentlichen: auf einem Gerät `demo=lan:host:ice:0 code=ABCD`, auf dem anderen `demo=lan:join:ice:0 code=ABCD`.
