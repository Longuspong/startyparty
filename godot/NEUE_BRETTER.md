# Zwei neue Bretter: Konfetti-Partybörse und Steckis Uhrwerk

Stand 26.12.2026, passend zu PR 23 (Web-Version gelöscht, alles in Godot).

**Ronny, so benutzt du die Datei:** Erst PR 23 zusammenführen, denn alles hier baut darauf auf. Dann die Datei als `godot/NEUE_BRETTER.md` ins Repo legen und Claude Code nacheinander die Schritte geben, zum Beispiel: `Lies godot/NEUE_BRETTER.md und setze Schritt 1 um.` Nach Schritt 3 und Schritt 6 kannst du spielen und nachstellen.

| Schritt | Inhalt | Danach kannst du |
|---|---|---|
| 0 | Reste aufräumen (klein, kann warten) | – |
| **1** | **Finale anpassen (noch offen, nicht vergessen!)** | alte Bretter mit 30 Runden testen |
| 2 | Börse: Feldplan, Regeln, Bots, Tests | – |
| 3 | Börse spielbar: Landschaft, Bedienfeld, einfache Formen, Töpfe und Countdown lesbar | **spielen und Zahlen verstellen** |
| 4 | Börse schön: Gebäude, Makler, Ausschüttung, Finale, Sprüche | fertiges Brett |
| 5 | Uhrwerk: Feldplan, Regeln, Bots, Tests | – |
| 6 | Uhrwerk spielbar: drehende Räder als einfache Scheiben, Vorschau, Riemen | **spielen und Schritte austarieren** |
| 7 | Uhrwerk schön: Räder, Stecki, Finale, Sprüche | fertiges Brett |

Mit **(Vorschlag)** markiert ist alles, was Ronny noch nicht bestätigt hat. Was entschieden ist und was noch offen, steht ganz unten.

---

## Für Claude Code: So wird gearbeitet

- Lies zuerst `CLAUDE.md`, `godot/LIESMICH.md` und `godot/IDEENWELT.md`. Kommentare und Texte auf Deutsch, im Stil der vorhandenen Dateien.
- Alles entsteht in `godot/`. Regeln in `godot/regeln/`, Anzeige in `godot/brett/` und `godot/seiten/`. `public/` wird nur gebaut.
- Alle Zahlen als benannte Konstanten oben in `partie.gd` neben `TROPHY_PRICE`. Ronny will sie nach Testpartien verstellen.
- Koordinaten hier sind **Weltkoordinaten** (x nach rechts, z nach unten). In `bretter.json` stehen sie als `x * 50 + 500`. „Im Uhrzeigersinn“ heißt von oben gesehen.
- **Jeder Schritt endet mit** `GODOT=… godot/test/pruefen.sh` ohne Fehler, ab Schritt 3 dazu mit Bildern aus `demo=partie:<Ordner>:boerse:4` oder `…:uhrwerk:4` in Hoch- und Querformat. Nach Schritt 3 und 6 außerdem `werkzeug/webexport.sh`, damit Ronny auf dem Handy testen kann.
- **Vor dem Zusammenführen:** Version in `project.godot` und `export_presets.cfg` hochzählen, `werkzeug/web/neu.txt` anpassen und `Party.V` erhöhen (alte Apps kennen die neuen Phasen nicht).

---

## Schritt 0: Reste aufräumen

PR 23 hat die Web-Version schon komplett gelöscht: `src/`, Vite, TypeScript und die Umzugswerkzeuge sind weg. Übrig sind Kleinigkeiten:

| Was | Wo | Vorschlag |
|---|---|---|
| Alte Einladungen mit `?join=` | `main.gd`, `_ready()` | raus, `?code=` reicht |
| Umleitung `/probe/` | `vercel.json` | raus, wenn niemand mehr den alten Link nutzt |
| `zeichen_event.scn`, `zeichen_duel.scn` | `art/welt/` | raus, `Welt._fields()` schreibt „?“ und „VS“ selbst |
| Kommentar „Godot- und Web-Version nicht in die Quere kommen“ | `raum.gd` | nur den Kommentar ändern. **`PREFIX` selbst bleibt**, sonst finden sich alte und neue Apps nicht |
| Zwölf fertige `claude/…`-Zweige | GitHub | löschen, ihr Inhalt ist im Hauptzweig (geprüft). Nicht löschen: den Hauptzweig selbst und `cool-fermat-nia31r`, solange PR 23 offen ist |
| Der Hauptzweig heißt `claude/blissful-hawking-y8utw7` | GitHub, Vercel | in `main` umbenennen, bei Vercel den Produktionszweig mit umstellen. `app.yml` kennt `main` schon |

`_web()` in `test/spiele.gd` und die Texte zur Tandem-Tour bleiben: Das eine gehört zu den festgehaltenen Runden, das andere kommt vielleicht wieder.

---

## Schritt 1: Finale anpassen

**Noch nicht umgesetzt.** Heute sind es immer die letzten drei Runden. Gewollt ist:

- **Unter 30 Runden: die letzten 3. Ab 30 Runden: die letzten 5.**
- Eine einzige Hilfsfunktion statt der verstreuten `rounds - 3`: `Brett.finale_rounds(rounds)`.
- Ersetzen in: `partie.gd` (`finale()`), `tisch.gd` (`fin` in `update()` und die Ansage „Endspurt!“ in `_announce()`, die mit `rounds - 2` rechnet), `spielbrett.gd` (`welt.finale(…)` in `update()`).
- **Duelle im Finale mit mehr Einsatz.** Das Einsatz-Rad bekommt dort eigene Gewichte:

| | 10 Konfetti | 20 Konfetti | 30 Konfetti | Pokal |
|---|---|---|---|---|
| bisher (und weiter vor dem Finale) | 45 | 35 | – | 20 |
| im Finale (Vorschlag) | – | 40 | 25 | 35 |

- Zwei Finale-Sprüche in `texte.json` nennen „drei Runden“. Neu: `Endspurt! Blau und Rot zählen jetzt doppelt.` und `Letzte Runden, Blau und Rot doppelt. Wer mal muss, geht jetzt schnell.`
- README anpassen (Finale an zwei Stellen, dazu die Duell-Einsätze).
- **Festgehaltene Partien:** Durch die neuen Duell-Einsätze weichen 6 der 29 Partien ab, das ist richtig so. Mit `godot --headless --path . res://test/sims.tscn -- neu regeln` neu festhalten. (Am Stand von PR 23 ausprobiert, danach ist die Prüfung wieder grün.)

**Fertig, wenn:** Tests für 10, 25, 30 und 50 Runden grün sind und das Brett in genau den Finalrunden abends leuchtet.

---

## Ab Schritt 2: So entstehen die Bretter

Die drei alten Bretter kamen aus der Web-Version. Das Werkzeug dafür ist mit ihr gelöscht, `bretter.json` und `art/welt/` sind nur das Ergebnis. Für neue Bretter braucht es darum **ein kleines eigenes Werkzeug in Godot**: `werkzeug/brett_bauen.gd`, Aufruf `godot --headless --path . --script res://werkzeug/brett_bauen.gd -- boerse`. Die drei alten Bretter fasst es nie an.

**Teil 1, in Schritt 2: der Eintrag in `regeln/bretter.json`.** Die Feldpläne aus A4 und B4 stehen als Tabelle im Werkzeug. Es rechnet daraus aus:

- `via`: gerade Strecke mit `ceil(Länge / 2.45 - 0.08)` Hüpfern, bei drei Hüpfern also zwei Zwischenpunkte
- `shop`: Halt in der Wegmitte, Stand 1,75 daneben auf der angegebenen Seite
- `lands` und `extent` nach dem Rezept bei jedem Brett

**Teil 2, in Schritt 3: die Landschaft in `art/welt/`.** Genau die Dateien, die `Welt.build()` und `Spielbrett.build()` laden:

| Datei | Inhalt |
|---|---|
| `<id>_boden.res`, `<id>_farbe.webp`, `<id>_ufer.png` | Gelände, Bodenfarben, Abstand zum Ufer |
| `<id>_weg.scn` | Wegplatten |
| `<id>_deko.scn` | alles, was stillsteht, als **ein** `MeshInstance3D` |
| `<id>_finale.scn`, `<id>_licht0.scn` … | Lichter der Finalrunden |
| `<id>_<name>.scn` | was sich bewegt und in `moving` steht |
| `<id>.json` | `wide`, `ponds`, `moving`, `ferries`, `keeper`, `bee`, `coast`, `swim`, `glows` |
| `art/bild/board_<id>.webp` | Bild für den Warteraum |

Vorlage zum **Übersetzen, nicht zum Zurückholen**, alles mit `git show 76cc8ab:<Datei>`:

- `src/core/board.ts`: `placeStop()` für den Laden
- `src/three/world.ts`: `landAt()`, `heightAt()`, `distToPath()`, `buildTerrain()`, `buildDecor()`
- `godot/werkzeug/modelle.ts` (`board()`) und `godot/werkzeug/backen.gd`: Bodenkarte, Wegplatten, Speichern

Formen baut man mit `Bau` (`godot/bau.gd`), Zelte, Wimpel und Wiese gibt es schon in `Kulisse`. Die Karten Punkt für Punkt zu rechnen ist in GDScript langsam: in halber Größe rechnen und vergrößern reicht.

---

# Brett A: Konfetti-Partybörse

`id = "boerse"`, empfohlene Runden: **15**

## A1. Die Idee

Ein Dreieck mit einer Börse an jeder Spitze. Auf diesem Brett kann man keinen Pokal kaufen. Man steckt Konfetti in Börsen, und wer in einer Börse am meisten drin hat, bekommt ihren Pokal. Der Haken: **Das Konfetti ist danach weg, auch das der Verlierer.**

## A2. Regeln

1. **Investieren:** Wer an einer Börse vorbeikommt oder dort landet, darf beliebig viel Konfetti einzahlen (1 bis alles) oder weiterlaufen. Der Halt kostet keinen Schritt. Zurückholen geht nicht. Alle Einlagen sind für alle sichtbar.
2. **Die Glocke:** Liegen in einer Börse zusammen mindestens **35 Konfetti**, läutet es. Ausgeschüttet wird **drei Runden später**, nach dem letzten Zug dieser Runde und vor dem Minispiel. Läutet es in Runde 6, ist nach den Zügen von Runde 9 Ausschüttung. So hat jeder noch mindestens drei eigene Züge.
3. **Doppelter Pokal:** Kommen nach dem Läuten noch einmal **20 Konfetti** dazu (alle zusammen), gibt es **zwei Pokale** statt einem. Mehr als zwei nie. Was die Glocke auslöst, zählt nicht zu den 20, auch wenn es über die 35 hinausgeht.
4. **Wer gewinnt:** die höchste Einlage. Sie bekommt alle Pokale dieser Börse. Bei Gleichstand gewinnt, wer in dieser Börse **zuerst** eingezahlt hat.
5. **Danach** ist die Börse leer und fängt bei null an.
6. **Teams (Vorschlag):** Die Einlagen beider Partner zählen zusammen. Die Pokale bekommt der Partner mit der höheren Einlage.
7. **Eingezahlt ist weg, ohne Ausnahme:** egal, ob jemand anders den Pokal bekommt oder die Börse nie ausschüttet.
8. **Spielende:** Eine Börse, die am Ende keine 35 hat, zahlt nichts aus. Davor warnt die Anzeige im ganzen Finale. Läutet es kurz vor Schluss, wird spätestens nach den Zügen der letzten Runde ausgeschüttet **(Vorschlag)**.

**Später vielleicht:** Restbörsen unter 35 schütten im letzten Zug trotzdem einen Pokal aus, als kleiner Kick am Ende. Erst einmal bewusst weggelassen. Im Bot-Test wären das ziemlich genau ein Pokal mehr pro Partie, und bei 15 Runden hätten rund 87 % statt rund 80 % der Spieler mindestens einen.

**Finale:** In der Mitte öffnet der **Mega-Makler**. Wer dort vorbeikommt oder landet, darf in **eine** beliebige der drei Börsen einzahlen. Vorher ist sein Stand sichtbar geschlossen („Öffnet im Finale“) und das Feld ein normales blaues Feld.

**Sonst noch auf dem Brett:** Papagei Pepes Laden zwischen Feld 13 und 14. Keine Schummelhummel, kein Ereignis „Pokal-Wanderung“. Pokal-Duelle gibt es wie immer.

## A3. Zahlen

```gdscript
const STOCK_BELL := 35      # Topf, ab dem es läutet
const STOCK_ROUNDS := 3     # so viele Runden später wird ausgeschüttet
const STOCK_DOUBLE := 20    # so viel muss nach dem Läuten dazukommen: zwei Pokale
const STOCK_CUPS := 2       # höchstens so viele Pokale
```

Stellschrauben beim Testen: Kommt der Doppelpokal ständig, `STOCK_DOUBLE` auf 25 oder 30. Zu viele Pokale insgesamt: `STOCK_BELL` auf 50.

## A4. Plan

31 Felder: außen herum 24 (0 bis 23, im Uhrzeigersinn), Mitte 24, dazu drei Wege hinein und drei hinaus. An jeder Seite geht es kurz nach der Börse nach innen und kurz vor der nächsten wieder nach außen. Von jedem Feld sind es höchstens 13 Schritte zu jeder Börse, im Schnitt 7. So hat auch jemand auf der falschen Seite in drei Runden eine Chance.

```
                 12 Börse B
               11         13
             10             14
            9  \           /  15
           8    26       27    16
          7       \     /       17
         6 ─ 25 ─── 24 ─── 28 ─ 18
        5         /    \         19
               30        29
 4 ─── 3 ─── 2 ─── 1 ─ 0 ─ 23 ─── 22 ─── 21 ─── 20
 Börse A                                    Börse C
```

```gdscript
# [id, Art, x, z, nächste Felder]
[0, "start", 0.0, 6.1, [1]],        [1, "plus", -2.26, 6.04, [2]],      [2, "minus", -4.5, 5.84, [3]],
[3, "plus", -6.76, 5.54, [4]],      [4, "stock", -9.0, 5.2, [5]],       [5, "plus", -8.18, 3.08, [6]],
[6, "event", -7.3, 0.98, [7, 25]],  [7, "plus", -6.34, -1.06, [8]],     [8, "item", -5.28, -3.04, [9]],
[9, "minus", -4.1, -4.96, [10]],    [10, "plus", -2.8, -6.82, [11]],    [11, "duel", -1.42, -8.62, [12]],
[12, "stock", 0.0, -10.4, [13]],    [13, "plus", 1.42, -8.62, [14]],    [14, "plus", 2.8, -6.82, [15, 27]],
[15, "minus", 4.1, -4.96, [16]],    [16, "plus", 5.28, -3.06, [17]],    [17, "event", 6.34, -1.06, [18]],
[18, "plus", 7.3, 0.98, [19]],      [19, "item", 8.18, 3.08, [20]],     [20, "stock", 9.0, 5.2, [21]],
[21, "minus", 6.76, 5.54, [22]],    [22, "plus", 4.5, 5.84, [23, 29]],  [23, "duel", 2.26, 6.04, [0]],
[24, "plus", 0.0, 0.0, [26, 28, 30]],
[25, "item", -3.64, 0.5, [24]],     [27, "event", 1.4, -3.4, [24]],     [29, "plus", 2.26, 2.92, [24]],
[26, "minus", -1.4, -3.4, [10]],    [28, "plus", 3.66, 0.5, [18]],      [30, "minus", -2.24, 2.92, [2]],
```

- Feld 4, 12 und 20 haben `stock` 0, 1 und 2. Das Brett selbst bekommt `broker` 24 (das Feld in der Mitte).
- **Wegnamen (`label`):** 7, 15 und 23 „Außen herum“, 25, 27 und 29 „Zum Parkett“, 26, 28 und 30 „Zu“ plus Name der nächsten Börse (B, C, A).
- **Börsengebäude** außen hinter der Spitze: A (-11.26, 6.5), B (0, -13), C (11.26, 6.5), Grundfläche höchstens 1,3 im Radius. **Makler-Stand** bei (0, 3.0), höchstens 0,9 im Radius.
- **Laden:** Halt zwischen 13 und 14, Stand auf der Außenseite (Richtung (14, -14)).
- **Land:** Kreis mit Radius 2,4 um jedes Feld und um die Mitte jeder Strecke über 2,45, dazu (0, 0) mit Radius 6,5 und je 2,8 um die Gebäude. `extent` = weitester Landpunkt von der Mitte plus 0,3 (etwa 16).

Namen (Vorschlag): A **Luftschlangen-Börse** (türkis), B **Knallbonbon-Börse** (gold), C **Zuckerwatte-Börse** (rosa). Jede hat Farbe, Zeichen und eigene Dachform, damit man sie auch von oben auseinanderhält. Blau, Rot und Grün bleiben den Feldern.

## A5. Spielstand und Ablauf

```gdscript
## Je Börse. Reihenfolge der Einlagen = wer zuerst da war. due = nach den Zügen dieser Runde wird ausgeschüttet
## (0 = noch nicht geläutet), extra = was seit dem Läuten dazukam
s.stocks = [{depots = [{pid = "h1", n = 12}], due = 0, extra = 0}, …]
```

`trophyAt` ist auf diesem Brett **-1**.

| Phase | Inhalt | Eingabe |
|---|---|---|
| `stock` | `pid`, `left`, `at` (Liste der wählbaren Börsen: eine, beim Makler alle drei), `broker?` | `{t = "invest", at = 1, n = 12}`, `n = 0` heißt weiterlaufen |
| `payout` | `pid` (Sieger), `at`, `cups`, `pot`, `depots` (Endstand für die Anzeige), `stage` (`"announce"`, dann `"result"`) | `{t = "ok"}` |

- **Auslösen in `_arrive()`**, gleiche Stelle wie Pokal und Fähre: Feld mit `stock` (oder `broker` im Finale) und mindestens 1 Konfetti. Danach weiter mit `move` und dem Rest der Schritte. Bei 0 Schritten landet man normal: an der Börse nur eine kurze grüne Meldung, beim Makler das blaue Feld.
- Wer durch Kanone oder Wirbelwind auf eine Börse kommt, wird nicht gefragt (wie beim Pokal).
- Der Gastgeber prüft: `at` ist erlaubt, `n` ist eine ganze Zahl zwischen 0 und dem eigenen Konfetti.
- `due = min(round + STOCK_ROUNDS, rounds)`, `extra = 0`. Danach zählt jede Einlage in `extra` mit.
- **Ausschüttung in `_end_turn()`**, wenn alle dran waren: jede Börse mit `due > 0 and due <= round` nacheinander, dann erst `_start_mg_intro()`. Pokale und leere Börse sofort in den Spielstand, die Anzeige folgt (wie bei der Schnapp-Kirsche). So geht bei einem Neustart nichts doppelt und nichts verloren.
- Eingezahltes mit `_pay()` abziehen, wie an der Fähre.
- Drängeln läuft ab: nichts investieren. Verbindung weg: Bot entscheidet.

## A6. Anzeige

- **An jeder Börse ein großes Glasrohr voll Konfetti**, das mit dem Topf steigt. Schichten in den Farben der Spieler. Ein Strich bei 35, nach dem Läuten ein zweiter für „×2“ (Topf beim Läuten plus 20).
- **Krone:** Die kleine Figur des Führenden steht oben auf dem Dach.
- **Nach dem Läuten:** Die Glocke schwingt, das Dach blinkt, darüber groß „Noch 3 Runden“, „Noch 2 Runden“, „Letzte Chance!“.
- **Rundenbanner:** Läuft irgendwo ein Countdown, zeigt die Kamera die Börse, die als Nächstes ausschüttet, sonst das ganze Brett.
- **Ausschüttung (etwa 5 s):** Glocke, Konfetti schießt aus dem Rohr nach oben und ist weg, ein oder zwei Pokale fliegen zum Sieger, alle anderen lassen kurz die Schultern hängen.
- **Zug-Hinweis** statt „Noch … bis zum Pokal“: das Wichtigste für mich, zum Beispiel „Zuckerwatte-Börse: Dir fehlen 6 zur Führung“.
- **Finale:** Abendlicht wie bei den anderen Brettern, dazu Leuchtreklame an den Börsen, Scheinwerfer auf die Mitte, und der Makler zieht den Rollladen hoch.
- **Mega-Makler (Vorschlag):** ein runder Hamster mit Sonnenbrille und Krawatte, die Backen prall voll Konfetti. Er spricht mit vollem Mund.

## A7. Bedienfeld

Eine Seite, große Knöpfe, mit dem Daumen zu schaffen:

1. Titel: Name der Börse, darunter „Topf 28 von 35“ oder „Ausschüttung nach Runde 9“.
2. Die Einlagen als kurze Liste, höchste zuerst, ich hervorgehoben.
3. Betrag mit − und + (gedrückt halten läuft schneller), daneben **„Führung: 12“** (setzt genau den Betrag, mit dem ich vorn liege) und **„Alles“**.
4. Großer Knopf „12 investieren“, darunter „Weiterlaufen“.
5. Eine Zeile klein: „Nach der Ausschüttung ist das Konfetti weg.“

Beim Makler vorher drei Karten zur Wahl der Börse, jede mit Topf und Führendem. Reicht das Konfetti nicht für die Führung, ist der Knopf grau und zeigt trotzdem die Zahl.

## A8. Bots

„Fehlt“ = Betrag, mit dem der Bot die Führung hätte.

- **Leicht:** zahlt in drei von vier Fällen einen zufälligen Betrag ein.
- **Glocke läuft, Bot ist hinten:** zahlt „Fehlt“ plus 0 bis 3 (schwer: 0 bis 5), wenn er es hat und es höchstens 28 kostet. Holt er damit den zweiten Pokal, höchstens 50.
- **Glocke läuft, Bot führt:** füllt mit 45 % (schwer: 80 %) bis zum Doppelpokal auf. Sonst bei weniger als 8 Vorsprung 0 bis 8 drauflegen.
- **Noch keine Glocke:** Kann er sie auslösen und führt dann, tut er das mit 70 %. Sonst zahlt er 40 bis 70 % seines Konfettis ein (schwer: 50 %), aber nichts, wenn „Fehlt“ mehr als das 1,6-Fache davon ist.
- **Letzte Runde:** nichts in eine Börse, die er nicht über 35 bringt.
- **Wegwahl:** jede Börse bewerten, minus 1,2 je Schritt: laufende Glocke, bezahlbar und rechtzeitig erreichbar 40; er führt schon 6; noch keine Glocke 12 plus ein Viertel des Topfs (mit weniger als 8 Konfetti: 3). Im Finale zählt die Mitte wie alle drei Börsen. Mittel nimmt in einem von fünf Fällen irgendeinen Weg.
- Items und Laden fragen bisher den Abstand zum Pokal. Dafür `Bots.goal(s, b, pid)` einführen: das Pokalfeld, hier die beste Börse.

## A9. Fertig, wenn

- [ ] 34 läutet nicht, 35 läutet, `due` stimmt, auch kurz vor Schluss
- [ ] Doppelpokal ab 20 nach dem Läuten, nie drei Pokale, Überschuss beim Läuten zählt nicht mit
- [ ] Gleichstand: wer zuerst eingezahlt hat
- [ ] Danach Einlagen leer, Konfetti aller weg
- [ ] Zwei Börsen in derselben Runde schütten nacheinander aus, dann kommt das Minispiel
- [ ] Zu viel, negativ, Komma, falsche Börse: nichts passiert
- [ ] Makler fragt nur im Finale
- [ ] Neustart mitten in der Ausschüttung: gleicher Endstand
- [ ] Am Spielende unter 35: kein Pokal, Konfetti weg
- [ ] Ganze Bot-Partien zu zweit, dritt, viert und in Teams mit 10, 15 und 50 Runden laufen durch

---

# Brett B: Steckis Uhrwerk

`id = "uhrwerk"`, empfohlene Runden: **15**

## B1. Die Idee

Drei große Zahnräder, über die man läuft. An drei Werkstationen wartet **Stecki**, ein Schwein mit einer Steckdose als Rüssel. Wer ihm das Kabel in die Nase steckt, setzt das Uhrwerk in Gang: Wege gehen auf und zu, Mitspieler fahren mit, oder der Pokal wandert. **Den Pokal jagt man hier nicht, man holt ihn sich ran.** Man soll planen können, aber nicht alles ausrechnen.

## B2. Regeln

1. **Drei Zahnräder:** Groß (12 Felder), Mitte (8), Klein (6). Man betritt sie über feste Stege und läuft am Rand im Uhrzeigersinn. Die Felder sind auf dem Rad festgeschraubt und **drehen sich mit, samt allen Figuren und Fallen darauf**.
2. **Goldene Zähne:** Jedes Rad hat zwei Ausgänge. Ein Ausgang ist offen, wenn dort gerade ein goldener Zahn steht. **Es ist immer genau einer von beiden offen.** Am offenen Ausgang wählt man: runter vom Rad oder weiter im Kreis. Am geschlossenen läuft man vorbei.
3. **Stecki:** Wer an einer Werkstation vorbeikommt oder dort landet, darf für **5 Konfetti** einstecken:

| Station | Was passiert |
|---|---|
| **Riemen** (Feld 1) | Der Pokal fährt ein Zahnrad weiter |
| **Groß** (Feld 9) | Großes Rad 2 Felder vor, Mitte 1 Feld zurück |
| **Klein** (Feld 13) | Kleines Rad 2 Felder zurück, Mitte 1 Feld vor |

   Die Mitte hängt an beiden und wird mal hierhin, mal dorthin gezogen. „Vor“ heißt im Uhrzeigersinn, also in Laufrichtung.
4. **Der Pokal** hängt am Riemen, der außen um alle Räder läuft. Der Riemen hat neun Halte, drei an jedem Rad. Dreht sich ein Rad, bleibt der Pokal, wo er ist: Nur der Riemen bewegt ihn. Er kostet wie immer 20.
5. **Nach dem Kauf** taucht er an einem zufälligen Halt auf, **nie am selben Rad**. Für das Ereignis „Pokal-Wanderung“ gilt dasselbe.
6. **Rangefahren (Vorschlag):** Steht jemand zu Beginn seines Zuges auf dem Pokalfeld, darf er ihn vor dem Würfeln kaufen. Sonst liefe man vom Pokal weg, der gerade zu einem gefahren ist.
7. Am Spielbeginn stehen alle drei Räder zufällig.

**Finale (Vorschlag): Überspannung.** Zu Beginn jeder Finalrunde ruckt das ganze Uhrwerk von selbst: Groß 1 vor, Mitte 1 zurück, Klein 1 vor.

**Sonst noch auf dem Brett:** Papagei Pepes Laden zwischen Feld 2 und 3. Keine Schummelhummel.

## B3. Zahlen

```gdscript
const PLUG_PRICE := 5
## Felder je Rad [Groß, Mitte, Klein], plus = im Uhrzeigersinn
const PLUG_TURNS := {1: [2, -1, 0], 2: [0, 1, -2]}    # 1 = Station Groß, 2 = Station Klein
const FINALE_TURN := [1, -1, 1]
const BELT_STEPS := 3       # Halte je Einstecken, drei Halte = ein Rad weiter
```

Beim Austarieren darf man alle Schrittzahlen frei ändern: Die Lage der goldenen Zähne ist so gewählt, dass in **allen 576 Stellungen** genau ein Ausgang je Rad offen ist und niemand festsitzt. Wer goldene Zähne, Ausgänge oder Halte ändert, muss den Test in B9 laufen lassen.

## B4. Plan

45 Felder: fester Rundweg 0 bis 18, dann die Plätze der Räder: Groß 19 bis 30, Mitte 31 bis 38, Klein 39 bis 44. Unten in der Mitte ist der Start, links das große Rad, oben die Mitte, rechts das kleine.

```gdscript
# Rundweg: [id, Art, x, z, nächste Felder]
[0, "start", 3.1, 4.4, [1]],        [1, "plug", 0.3, 5.6, [2]],         [2, "plus", -2.0, 6.9, [3]],
[3, "plus", -4.5, 8.0, [4, 22]],    [4, "minus", -8.0, 8.3, [5]],       [5, "plus", -11.5, 6.2, [6]],
[6, "item", -12.8, 2.4, [7]],       [7, "plus", -11.5, -1.6, [8]],      [8, "plus", -7.7, -4.9, [9]],
[9, "plug", -4.0, -6.3, [10]],      [10, "plus", -1.0, -6.8, [11, 32]], [11, "event", 1.9, -7.6, [12]],
[12, "minus", 4.6, -6.9, [13]],     [13, "plug", 7.1, -5.8, [14]],      [14, "plus", 9.4, -4.5, [15, 40]],
[15, "item", 12.1, -2.6, [16]],     [16, "plus", 12.9, 1.0, [17]],      [17, "minus", 11.3, 4.2, [18]],
[18, "plus", 7.3, 5.4, [0]],

# Räder: Platz i liegt bei Winkel a0 + i * 360 / n (Grad ab Norden, im Uhrzeigersinn):
#   x = cx + r * sin(a), z = cz - r * cos(a). types und gold zählen die Felder AUF dem Rad (Stellung 0: Feld i auf Platz i)
{n = 12, r = 4.2, x = -6.41, z = 1.44, a0 = 67.5, first = 19, gold = [0, 1, 4, 5, 8, 9],
	types = ["plus", "event", "plus", "minus", "plus", "item", "plus", "minus", "duel", "plus", "event", "minus"]},
{n = 8, r = 2.8, x = 1.9, z = -2.0, a0 = 247.5, first = 31, gold = [0, 1, 4, 5],
	types = ["plus", "minus", "event", "plus", "plus", "item", "minus", "event"]},
{n = 6, r = 2.1, x = 8.28, z = 0.64, a0 = 292.5, first = 39, gold = [0, 1, 2],
	types = ["plus", "minus", "plus", "duel", "plus", "event"]},

# Ausgänge: Platz -> Ziel (nur begehbar, wenn dort ein goldener Zahn steht)
exits = [[29, 8, "Runter vom Rad"], [19, 31, "Rüber auf die Mitte"], [34, 12, "Runter vom Rad"],
	[36, 39, "Rüber aufs kleine Rad"], [41, 16, "Runter vom Rad"], [44, 0, "Abkürzung zum Start"]]
# Halte des Riemens im Uhrzeigersinn
belt = [26, 28, 29, 33, 34, 35, 41, 42, 43]
# Station -> was sich bewegt: 0 = Riemen, 1 = Groß, 2 = Klein
plugs = {1: 0, 9: 1, 13: 2}
```

Zur Kontrolle: Platz 19 liegt bei (-2.53, -0.17), 31 bei (-0.69, -0.93), 39 bei (6.34, -0.16).

- 19 → 31 und 36 → 39 führen direkt **von Rad zu Rad** und sparen eine Werkstation. 44 → 0 ist die Abkürzung nach Hause.
- Von der Riemen-Station sind es in jeder Stellung **mindestens 7 Felder** bis zum nächsten Halt. Einstecken und im selben Zug zugreifen geht also nur mit dem Doppelwürfel.
- **Wegnamen:** 4, 11 und 15 „Außen herum“, 22 „Aufs große Rad“, 32 „Auf die Mitte“, 40 „Aufs kleine Rad“. An Ausgängen steht der Name im Ausgang, der andere Weg heißt „Weiter im Kreis“. Platz 39 ist beides (von 36 aus Ausgang, von 44 aus weiter im Kreis), darum `label_at(b, von, nach)` statt nur `spaces[id].label`.
- **Stecki** neben den Stationen: (1.2, 7.5), (-4.7, -8.3), (8.4, -7.5).
- **Laden:** Halt zwischen 2 und 3, Stand auf der Außenseite (Richtung (-2, 14)).
- **Land** nach demselben Rezept wie bei der Börse (auch für die Ausgänge), dazu je ein Kreis unter den Rädern mit Radius `r + 2.2` und 2,4 um Stecki. Das Land unter den Rädern zählt für Deko als belegt.

## B5. Spielstand und Ablauf

```gdscript
## Stellung je Rad [Groß, Mitte, Klein]: so viele Plätze im Uhrzeigersinn, immer 0 bis n - 1
s.gears = [0, 0, 0]
```

**Der Kniff: Die Plätze stehen still, nur ihr Inhalt wandert.** `pos`, `trophyAt` und `traps` bleiben Platz-Nummern mit festem Ort. Aus der Stellung ergibt sich, was auf einem Platz liegt:

```
feld  = posmod(platz - first - gears[rad], n)
art   = types[feld]
offen = feld in gold            # nur an Plätzen mit Ausgang
next  = [nächster Platz auf dem Rad] + ([Ziel] wenn offen)
```

- Neu in `Brett`: `type_at(b, s, id)`, `next_at(b, s, id)`, `via_at(b, von, nach)`, `label_at(b, von, nach)`, `turned(b, gears, was)`, `ride(b, platz, drehung)`. `reach()` und `distance()` bekommen den Spielstand dazu.
- **Alle direkten Zugriffe auf `.next`, `.type` und `.via` umstellen**, sonst zeigen Würfelzahlen und Bots alte Wege. Stellen: `partie.gd` (`_step`, `_advance_to`, `_land`), `bots.gd`, `brett/spielbrett.gd` (`_move`), `brett/wuerfel.gd`, `seiten/tisch.gd` (`_dream`, `_announce`), `test/bretter.gd` (`_walkway`).
- `spaces` enthält für die Plätze Ort, `gear` und `area`, dazu `trophy` an den neun Halten. Bei den anderen Brettern ändert sich nichts.

| Phase | Inhalt | Eingabe |
|---|---|---|
| `plug` | `pid`, `left`, `what` (0 Riemen, 1 Groß, 2 Klein) | `{t = "plug", yes = true}` |
| `event` mit `kind = "plug"` | Ankündigung, dann Ergebnis, danach mit `left` weiterlaufen | `{t = "ok"}` |
| `trophy` mit `pre = true` | Kauf vor dem Wurf, danach normaler Zug | wie bisher |

- Auslösen in `_arrive()` ab 5 Konfetti, danach weiterlaufen. Einmal je Halt.
- Drehen heißt: neue Stellung, `pos` aller Figuren und die Schlüssel von `traps` auf den bewegten Rädern mit `ride()` verschieben. Alles sofort im Spielstand, die Anzeige folgt.
- Wird jemand auf ein Feld gedreht, löst es **nicht** aus. Es zählt erst, wo man selbst landet. Mitfahren zählt auch nicht als gelaufene Felder.
- `then` im Ereignis kennt bisher nur `{to, left}` (Hummel). Hier ohne `to`: einfach mit `move` weiter.
- Drängeln läuft ab: nicht einstecken.

## B6. Anzeige

- **Räder:** Messing, Kupfer und Stahl, damit man sie auseinanderhält, Zahnkranz bei `r + 0.8`. Zwischen den Rädern sitzt ein kleines Getriebe aus zwei Ritzeln: Weil das eine 2 und das andere 1 Feld weit dreht, dürfen sich die großen Zähne nicht direkt berühren.
- **Goldene Zähne** leuchten und tragen eine kleine Brückenplatte. Am offenen Ausgang rastet sie ein, am geschlossenen klafft eine Lücke mit Kette davor.
- **Der Riemen** läuft knapp außerhalb der Zähne und unter den Stegen durch. Der Pokal hängt an einem Haken genau über dem Feld seines Halts. An den neun Halten steht ein kleiner Pfosten.
- **Drehen (etwa 2 s):** erst zittert alles, dann rückt es Feld für Feld weiter, mit Tick und Tack. Figuren fahren auf dem Kreisbogen mit und rudern mit den Armen. Nicht quer durchs Rad gleiten lassen.
- Felder und Zeichen auf den Rädern gehören an den Rad-Knoten, nicht in die festen `MultiMesh` aus `Welt._fields()`. `rotation.y = -deg_to_rad(360 / n * stellung)`. Der leuchtende Rand der blauen und roten Felder im Finale dreht mit.
- **Kamera:** An der Station erst Stecki, beim Drehen das Rad mit allen Mitfahrern, beim Riemen den Pokal auf seiner Fahrt.
- **Stecki:** rosa, rund, der Rüssel ist eine Schuko-Steckdose, der Ringelschwanz ein Spiralkabel. Es gibt ihn nur einmal: Er springt aus einer Bodenluke an der Station, an der gerade jemand ankommt. Mit Kabel in der Nase stehen ihm die Ohren zu Berge, die Augen leuchten, danach hustet er ein Rauchwölkchen. Lustig, nie schmerzhaft. Teile mit Namen: `ruessel`, `ohr_l`, `ohr_r`, `schwanz`, `kabel`.
- **Finale:** Dämmerung in der Werkstatt, glimmende Röhren an den Rädern, Funken am Riemen.

## B7. Bedienfeld

„**Stecki einstecken?**“, darunter in einem Satz, was passiert: „Das große Rad dreht 2 Felder vor, die Mitte 1 zurück.“ Zwei Knöpfe: „Weiterlaufen“ und „Einstecken (5)“.

**Solange gefragt wird, zeigt das Brett die Vorschau:** Pfeile auf den Rädern, die sich drehen würden, und den Pokal durchsichtig an seinem neuen Halt. Das macht es planbar, ohne dass man rechnen muss. Die Vorschau sehen alle.

## B8. Bots

- Wert eines Spielers = `max(0, 14 - Schritte zum Pokal)`, mit weniger als 20 Konfetti mal 0,4.
- Nutzen = 1,5 × eigener Wert − höchster Wert der Gegner, einmal vor und einmal nach dem Drehen.
- **Mittel und schwer:** Wird der Nutzen um mindestens 0,5 besser, einstecken (75 % und 100 %). Sonst aus Spaß mit 30 %. Nie, wenn das Konfetti dadurch unter 20 fällt und der Pokal weniger als 8 Schritte weg ist.
- **Leicht:** 40 %, ohne nachzudenken.
- Wegwahl wie bisher über `distance()`, mit der aktuellen Stellung.

## B9. Fertig, wenn

- [ ] In allen 12 × 8 × 6 = 576 Stellungen ist je Rad genau ein Ausgang offen, und jedes Feld erreicht jeden Halt und jede Station
- [ ] Von Feld 1 mindestens 7 Schritte zum nächsten Halt, in jeder Stellung
- [ ] Groß bewegt Figuren und Fallen auf dem großen Rad um +2, auf der Mitte um −1, sonst niemanden
- [ ] Der Riemen bringt den Pokal ans nächste Rad, nach neun Halten wieder von vorn
- [ ] Ein neuer Pokal steht nie am selben Rad
- [ ] Kauf vor dem Wurf klappt, danach folgt der normale Zug
- [ ] Würfelzahlen über den Feldern stimmen nach dem Drehen sofort
- [ ] Neustart mitten im Drehen: gleiche Stellung, niemand auf einem falschen Feld
- [ ] Ganze Bot-Partien wie bei der Börse

---

## Für beide Bretter: Stellen, die man leicht vergisst

- [ ] `partie.gd`: neue Phasen in `_cover_absent()`, `_resume()`, `_drive()` und `dispatch()`. `payout` beim Neustart zu Ende führen, nicht wiederholen
- [ ] `partie.gd` `_start_game()`: `stocks` und `gears` zurücksetzen, `trophyAt` je Brett. `_event()`: keine Pokal-Wanderung bei der Börse
- [ ] `bots.gd` `trap_ok()`: keine Fallen auf `stock` und `plug`
- [ ] `brett.gd` `_whole()`: neue ganze Zahlen (`stock`, `broker`, `gear`, `exits`, `belt` …) wieder ganz machen
- [ ] `spielbrett.gd`: `WALK`, die Liste bei `_active`, `_left`, `_plan()` und `warm()` für neue Effekte. Mit `trophyAt = -1` das Pokalmodell verstecken, sonst steht es in der Brettmitte
- [ ] `tisch.gd`: `_panel()` (auch der Schlüssel `key`, sonst aktualisiert sich nichts), `_hint()`, `_dream()`, `_sounds()`, `_announce()`
- [ ] `welt.gd`: `DAY`, `NIGHT` und `_life()` für beide Bretter
- [ ] `warteraum.gd`: `SUB` („Einzahlen und zittern“, „Stecker rein, Räder los“) und prüfen, ob fünf Bretter nebeneinander aufs Handy passen
- [ ] Modelle `feld_stock`, `feld_plug` und ihre Zeichen
- [ ] `test/regeln.gd`: Der Vorspieler für festgehaltene Partien ist mit der Web-Version weg, neue Partien lassen sich nicht mehr aufnehmen. Stattdessen je Brett Bot-Partien mit festem Startwert spielen und nach jedem Spielstand prüfen: Konfetti nie unter 0, jede Figur auf einem echten Feld, die Partie kommt bis `over`. Dazu Menschen mit zufälligen und unsinnigen Eingaben
- [ ] `test/bretter.gd`: auch geschlossene Ausgänge und die ganzen Räder müssen frei von Deko sein
- [ ] `test/pruefen.sh`: `boerse:4` und `uhrwerk:4` in die Liste der ganzen Partien
- [ ] `demo=herum:x`, `demo=breit:x` und `demo=messen:…` auch für die neuen Bretter und Bedienfelder
- [ ] README (Bretter, Regeln, Rundentabelle) und `LIESMICH.md` (Werkzeug) ergänzen

**Neue Sprüche für `regeln/texte.json`** (gern ergänzen, `test/bretter.gd` prüft Länge und Doppelte):

```
stock:  'Rein geht es leicht. Raus geht es nur als Pokal.'
        'Ich rate zu gar nichts. Ich bestehe selbst aus Konfetti.'
        'Gut angelegt! Oder gut verlegt, das sehen wir dann.'
bell:   'Es läutet! Plötzlich haben es alle eilig.'
        'Der Topf kocht. Wer nachlegen will, sollte loslaufen.'
payout: 'Alles weg, und jemand strahlt. So geht Börse.'
        'Knapp vorbei ist auch bezahlt.'
broker: 'Der Mega-Makler hat auf. Seine Backen waren schon vorher voll.'
        'Er nimmt alles außer Knöpfen. Ich habe es probiert.'
plug:   'Stecki hat Strom in der Nase. Bitte nicht niesen.'
        'Es ruckelt! Festhalten, am besten an jemand anderem.'
        'Das war Absicht. Das sagen alle, die am Stecker stehen.'
```

---

## Woher die Zahlen kommen

Beide Bretter liefen als Regel-Prototyp in einer Kopie der alten Web-Regeln, mit Bots statt Menschen und ausgelosten Minispiel-Ergebnissen (Belohnungen wie im Code). Die Godot-Regeln spielen alle 29 festgehaltenen Partien von dort Stand für Stand gleich nach, die Zahlen gelten also weiter. Je Zeile 400 Partien zu viert, mittlere Bots. Menschen spielen anders, darum bleiben alle Werte Konstanten. Nicht durchgerechnet sind der Team-Vorschlag bei der Börse und die neuen Duell-Einsätze im Finale.

Im Spiel kommen rund **28 bis 30 Konfetti pro Runde** zusammen (alle vier, mit Feldern, Ereignissen und zweiten Plätzen).

**Börse**

| Läuten / doppelt | Runden | erste Ausschüttung | Ausschüttungen | davon doppelt | Pokale je Kopf | mit mindestens einem Pokal |
|---|---|---|---|---|---|---|
| **35 / 20** | 10 | Runde 6 | 2,8 | 44 % | 1,0 | 67 % |
| **35 / 20** | 15 | Runde 6 | 4,3 | 43 % | 1,5 | 80 % |
| **35 / 20** | 20 | Runde 6 | 5,9 | 45 % | 2,1 | 87 % |
| 35 / 15 | 15 | Runde 6 | 4,3 | 53 % | 1,6 | 81 % |
| 50 / 20 | 15 | Runde 8 | 3,1 | 45 % | 1,1 | 70 % |

Bei 35 / 20 und 15 Runden wechselt in 63 % der Fälle nach dem Läuten noch die Führung, und wer die Glocke auslöst, gewinnt nur gut die Hälfte. Das Wettrennen funktioniert also. Zu zweit kommt der Doppelpokal seltener (15 %).

**Uhrwerk**

| Runden | Pokale gesamt | mit mindestens einem Pokal | eingesteckt | an einer Station vorbei |
|---|---|---|---|---|
| 10 | 2,6 | 65 % | alle 2 Runden | 1,4-mal je Runde |
| 15 | 4,6 | 81 % | alle 2 Runden | 1,3-mal je Runde |
| 20 | 6,4 | 89 % | alle 2 Runden | 1,3-mal je Runde |

„Mit mindestens einem Pokal“ zählt den Bonus-Pokal mit, „Pokale“ nicht. Die empfohlenen 15 Runden folgen der Regel aus der README: im Schnitt ein Pokal für jeden, und etwa drei von vier haben einen.

---

## Entschieden

| Punkt | Ergebnis |
|---|---|
| Finale | letzte 3 Runden, ab 30 Runden letzte 5. **Noch umzusetzen, Schritt 1** |
| Konfetti in der Börse | immer weg, auch ohne Ausschüttung |
| Börse unter 35 am Spielende | verfällt. Restausschüttung erst einmal nicht, vielleicht später |
| Einstecken bei Stecki | kostet 5 |
| Neue Bretter | nur in Godot, die Web-Version ist gelöscht |
| 1 gegen 3 | bleibt wie im Code: Einzelner 15, im Dreierteam die Besten 10, die anderen 4 |

## Noch offen: Vorschläge zum Abnicken

| Punkt | Steht hier als | Warum |
|---|---|---|
| Doppelpokal | ab 20 nach dem Läuten | kommt im Test bei knapp der Hälfte der Ausschüttungen, nach Testpartien nachstellen |
| Läuten kurz vor Schluss | Ausschüttung spätestens in der letzten Runde | sonst wäre das Wettrennen umsonst |
| Teams an der Börse | Einlagen zählen zusammen | sonst bieten Partner gegeneinander |
| Duelle im Finale | 20 / 30 / Pokal, Gewichte 40 / 25 / 35 | Zahlen waren noch nicht genannt |
| Pokal vor dem Wurf | nur beim Uhrwerk | sonst läuft man vom herangefahrenen Pokal weg |
| Überspannung | Räder rucken in jeder Finalrunde | Gegenstück zum Mega-Makler |
| Mega-Makler | Hamster mit Sonnenbrille | Aussehen war offen |
| Namen der Börsen und „Steckis Uhrwerk“ | Arbeitstitel | frei änderbar |
