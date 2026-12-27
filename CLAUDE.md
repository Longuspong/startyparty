# Hinweise für neue Minispiele

- Neue Minispiele eher einfach und klar halten: wenige Regeln, ein oder zwei Eingaben, gut lesbare Szene.
  Die frühen, schlichten Spiele mit 2D-Wirkung (z. B. Seitenansicht oder Draufsicht) gefallen besser als aufwendige 3D-Spiele.
- Welches Spiel in welcher Kategorie vorkommt, steht bei `slots` in `godot/regeln/spiele.json`; die README-Tabelle mitpflegen.
- Sieht ein Minispiel anders aus als vorher, sein Titelbild neu aufnehmen (`godot/werkzeug/titel.sh <Spiel>`): Es steht groß auf der Regelseite.
- Mister Konfetti (`godot/regeln/texte.json`) lacht mit den Leuten, höchstens zwei kurze Sätze, keine Zaubersprüche wie „Hokuspokus“.
  Er hat keine Füße (er schwebt) und je Hand höchstens einen Finger oben (Zeigefinger oder Daumen hoch, sonst Faust). Jedes Minispiel bekommt drei Sprüche; `godot/test/bretter.gd` prüft das.
- Ein Minispiel startet nie von allein, auch nicht nach langer Zeit oder nach dem Üben: nur wenn alle „Bereit“ getippt haben
  oder der Gastgeber sichtbar drängelt. Tests dazu in `godot/test/regeln.gd` („Bereit“).
- Über dem laufenden Spiel steht keine Erklärung. Wer man ist, sagt `role()` (`godot/games/game.gd`) während 3, 2, 1; beim „Los!“ ist es weg (`demo=fanfare:x` prüft das).
- Layout: Platz für die Kamera oben und unten hält jede Seite selbst genau einmal frei (`godot/seiten/seite.gd` mit `main.top_`, `main.low_`, `main.side_`).
- Bretter: Felder und Wege müssen frei bleiben. Wahrzeichen und Deko prüft `godot/test/bretter.gd`.
- Was als Nächstes dran ist, was dazu schon entschieden wurde und welche Ideen es gibt, steht in `godot/IDEENWELT.md`. Erledigtes dort streichen, Neues eintragen.
- In Teamspielen steht jeder Wert je Team nur einmal da, oben im Spiel und im Ergebnis. Die Siegerfanfare kommt einmal je Runde (`Sfx.fanfare()`).
- StartyParty ist in Godot 4.8 gebaut (`godot/`, Aufbau in `godot/LIESMICH.md`). Die alte Web-Version ist gelöscht, letzter Stand in der Git-Geschichte: `76cc8ab`.
- Viele gleiche, bewegte Teile in einem Minispiel immer durch `gather()` geben (`godot/schwarm.gd`), sonst zeichnet das Handy jedes einzeln.
- Godot-Partie per Code: Der öffentliche PeerJS-Dienst nimmt nur echte PeerJS-Nachrichten an (`godot/raum.gd`), der eigene Vermittler `godot/test/vermittler.mjs` prüft das genauso streng.
- `public/` wird gebaut, nichts darin von Hand ändern: Webexport (Hauptadresse) und Seite `/download` mit `GODOT=… godot/werkzeug/webexport.sh` (Seite drumherum: `godot/werkzeug/seite.html`). Vorher prüfen: `GODOT=… godot/test/pruefen.sh`.
- Android-App: Sie kommt nie ins Repo. Beim Zusammenführen baut GitHub sie selbst und legt sie unter Releases ab (`.github/workflows/app.yml`). Vorher die Version hochzählen (`project.godot`, `export_presets.cfg`) und `godot/werkzeug/web/neu.txt` anpassen (höchstens vier kurze Zeilen), sonst entsteht kein neues Release und die Handys bekommen keine Aktualisierung angeboten. Der Schlüssel zum Signieren gehört nie ins Repo, es ist öffentlich.
