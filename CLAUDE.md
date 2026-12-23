# Hinweise für neue Minispiele

- Neue Minispiele eher einfach und klar halten: wenige Regeln, ein oder zwei Eingaben, gut lesbare Szene.
  Die frühen, schlichten Spiele mit 2D-Wirkung (z. B. Seitenansicht oder Draufsicht) gefallen besser als aufwendige 3D-Spiele.
- Welches Spiel in welcher Kategorie vorkommt, steht in `SLOTS` in `src/minigames/defs.ts`; die README-Tabelle mitpflegen.
- Bretter: Felder und Wege müssen frei bleiben. Wahrzeichen (`marks` in `src/core/board.ts`) und Deko prüft `src/three/path.test.ts`.
