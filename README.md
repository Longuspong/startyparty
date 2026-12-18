# StartyParty

Ein Party-Brettspiel für den Browser, gemacht fürs Handy: würfeln, Konfetti sammeln, Pokale kaufen und nach jeder Runde ein Minispiel.

## Spielen

- **Allein gegen Bots:** 1 gegen 1, zu dritt, zu viert oder Team 2 gegen 2. Bots gibt es in leicht, mittel und schwer.
- **Party erstellen:**
  - *Laptop/TV ist das Spielbrett:* Der Laptop zeigt das Brett, die Handys sind Controller.
  - *Jeder am eigenen Handy:* Alle sehen das Brett auf ihrem Handy.
- **Party beitreten:** 4-Buchstaben-Code eingeben oder den QR-Code scannen.

Fehlende Plätze füllen Bots auf. Verliert jemand die Verbindung, übernimmt kurz ein Bot. Wer die Seite neu lädt, kommt automatisch zurück.

## Regeln in Kürze

- Blaues Feld: +3 Konfetti. Rotes Feld: −3. Grünes `?`: Ereignis. Lila Geschenk: Item.
- Ein Pokal kostet 20 Konfetti. Wer am Pokal vorbeikommt, darf ihn kaufen, danach zieht er um.
- In den letzten 3 Runden zählen blaue und rote Felder doppelt.
- Am Ende gibt es Bonus-Pokale für die meisten Minispiel-Siege und das meiste gesammelte Konfetti.
- Es gewinnt, wer die meisten Pokale hat (bei Gleichstand: mehr Konfetti).

## Technik

- TypeScript + Vite. Spielbrett in 3D mit Three.js (Low Poly, flache Schattierung). Menüs, Lobby und Minispiele vorerst in 2D (SVG).
- Multiplayer per WebRTC (PeerJS), ohne eigenen Server. Das Host-Gerät ist Schiedsrichter.
- Minispiele laufen lokal auf jedem Gerät mit gleichem Zufalls-Seed. Gemessen wird auf dem eigenen Gerät, deshalb ist es fair, auch bei schlechtem WLAN.

```bash
npm install
npm run dev      # Entwicklungsserver (im WLAN erreichbar)
npm test         # Tests der Spiellogik (komplette Partien mit Bots)
npm run build    # fertige Dateien in dist/
```

Ordner:

- `src/core`: Spielregeln, Brett, Bots (ohne Grafik)
- `src/minigames`: Minispiele (`defs.ts` = Regeln/Wertung, restliche Dateien = Darstellung)
- `src/net`: Verbindung zwischen den Geräten
- `src/ui`: Menüs, Lobby, Spielansicht
- `src/three`: 3D-Brett, Figuren, Würfel, Kamera
- `src/art`: 2D-Porträts der Figuren und Icons

Zum lokalen Testen ohne Internet kann ein eigener PeerJS-Server laufen. Dann `?peer=127.0.0.1:9000` an die Adresse hängen.

## Hosting

Gehostet auf Vercel (`vercel.json`). Jeder Push auf den Haupt-Branch wird automatisch veröffentlicht.
