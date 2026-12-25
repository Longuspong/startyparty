# Hinweise für neue Minispiele

- Neue Minispiele eher einfach und klar halten: wenige Regeln, ein oder zwei Eingaben, gut lesbare Szene.
  Die frühen, schlichten Spiele mit 2D-Wirkung (z. B. Seitenansicht oder Draufsicht) gefallen besser als aufwendige 3D-Spiele.
- Welches Spiel in welcher Kategorie vorkommt, steht in `SLOTS` in `src/minigames/defs.ts`; die README-Tabelle mitpflegen.
- Mister Konfetti (`src/ui/lines.ts`) lacht mit den Leuten, höchstens zwei kurze Sätze, keine Zaubersprüche wie „Hokuspokus“.
  Er hat keine Füße (er schwebt) und je Hand höchstens einen Finger oben (Zeigefinger oder Daumen hoch, sonst Faust). Jedes Minispiel bekommt drei Sprüche in `GAME_QUIPS`; `src/ui/lines.test.ts` prüft das.
- Ein Minispiel startet nie von allein, auch nicht nach langer Zeit oder nach dem Üben: nur wenn alle „Bereit“ getippt haben
  oder der Gastgeber sichtbar drängelt. Tests dazu in `src/core/engine.test.ts` („Bereit“).
- Layout: Höhe kommt aus `--apph` (`src/ui/viewport.ts`), nicht aus `100vh`/`100dvh`. Platz für die Kamera oben und unten
  hält jede Ansicht selbst genau einmal frei (`env(safe-area-inset-…)`), seitlich macht das `#app`.
- Bretter: Felder und Wege müssen frei bleiben. Wahrzeichen (`marks` in `src/core/board.ts`) und Deko prüft `src/three/path.test.ts`.
- StartyParty läuft jetzt in Godot 4.8 (`godot/`, Aufbau in `godot/LIESMICH.md`, Entscheidungen in `godot/UMZUG.md`). Neues kommt dorthin. Die alte Web-Version in `src/` bleibt unter `/alt/` erreichbar und nutzt nichts daraus. Ändern sich dort Regeln, Bretter oder die Minispiel-Liste: `node godot/test/partien.mjs` und `godot/regeln/` nachziehen, `godot/test/pruefen.sh` meldet Abweichungen.
- Godot-Partie per Code: Der öffentliche PeerJS-Dienst nimmt nur echte PeerJS-Nachrichten an (`godot/raum.gd`), der eigene Vermittler `godot/test/vermittler.mjs` prüft das genauso streng.
- `public/` ist der Webexport der Godot-App (Hauptadresse), gebaut mit `GODOT=… godot/werkzeug/webexport.sh`, nichts darin von Hand ändern (Seite drumherum: `godot/werkzeug/seite.html`). Vorher prüfen: `GODOT=… godot/test/pruefen.sh`.
- Android-App: `godot/werkzeug/app.sh`. Der Schlüssel zum Signieren gehört nie ins Repo, es ist öffentlich.
