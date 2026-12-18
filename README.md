# StartyParty

Ein Party-Brettspiel für den Browser, gemacht fürs Handy: würfeln, Konfetti sammeln, Pokale kaufen und nach jeder Runde ein Minispiel.

## Spielen

- **Allein gegen Bots:** 1 gegen 1, zu dritt, zu viert oder Team 2 gegen 2. Bots gibt es in leicht, mittel und schwer.
- **Party erstellen:**
  - *Laptop/TV ist das Spielbrett:* Der Laptop zeigt das Brett, die Handys sind Controller.
  - *Jeder am eigenen Handy:* Alle sehen das Brett auf ihrem Handy.
- **Party beitreten:** 4-Buchstaben-Code eingeben oder den QR-Code scannen.

**Nur Minispiele (Testmodus):** In den Einstellungen (Solo und Lobby) unter „Spielart“. Ohne Brett, ein Minispiel nach dem anderen, auf Wunsch immer dasselbe.

Fehlende Plätze füllen Bots auf. Verliert jemand die Verbindung, übernimmt kurz ein Bot. Wer die Seite neu lädt, kommt automatisch zurück.

## Regeln in Kürze

- Zu Beginn stellen sich alle nebeneinander und würfeln. Die höchste Zahl fängt an, bei Gleichstand wird nachgewürfelt.
- Blaues Feld: +3 Konfetti. Rotes Feld: −3. Grünes `?`: Ereignis. Lila Geschenk: Item. Orange `VS`: Duell.
- Ereignisse: Konfetti-Regen, Wirbelwind (Platztausch), Pokal-Wanderung, Spendierlaune, Konfetti-Kanone.
- Duell: Man fordert jemanden heraus, ein 1-gegen-1-Minispiel entscheidet. Der Sieger bekommt bis zu 10 Konfetti vom anderen.
- Ein Pokal kostet 20 Konfetti. Wer am Pokal vorbeikommt, darf ihn kaufen. Danach taucht ein neuer Pokal woanders auf. Sonst wandert er nur beim Ereignis „Pokal-Wanderung“.
- Vor jedem Minispiel dreht das Glücksrad mit allen Spielen, die zur Aufstellung passen.
- Nach jedem Minispiel: erst das Ergebnis, dann der Zwischenstand (Pokale und Konfetti aller).
- Belohnung: Jeder gegen jeden 10 / 5 / 2 / 0. 2 gegen 2: Sieger je 10. 1 gegen 3: Gewinnt der Einzelne, bekommt er 15. Gewinnt das Dreierteam, bekommen die Besten darin 10 und die anderen 4. Wer verliert, bekommt nichts.
- Zuschauen: Wer bei einem Minispiel nicht dran ist (z. B. beim Duell) oder schon fertig ist, sieht die anderen live auf dem Handy. Im TV-Modus zeigt der Fernseher alle spielenden Handys nebeneinander. Dafür schickt jedes Handy ein paar Mal pro Sekunde einen kleinen Spielstand.
- In den letzten 3 Runden zählen blaue und rote Felder doppelt.
- Am Ende gibt es Bonus-Pokale für die meisten Minispiel-Siege und das meiste gesammelte Konfetti.
- Es gewinnt, wer die meisten Pokale hat (bei Gleichstand: mehr Konfetti).

## Technik

- TypeScript + Vite. Brett und Minispiele in 3D mit Three.js (Low Poly, flache Schattierung). Menüs und Lobby in HTML.
- Multiplayer per WebRTC (PeerJS), ohne eigenen Server. Das Host-Gerät ist Schiedsrichter.
- Reaktions- und Geschicklichkeitsspiele laufen lokal auf jedem Gerät mit gleichem Zufalls-Seed. Gemessen wird auf dem eigenen Gerät, deshalb ist es fair, auch bei schlechtem WLAN.
- Echtzeit-Spiele mit Bewegung und Zusammenstößen (Eisscholle, Frostjagd): Der Host rechnet die Physik 30-mal pro Sekunde und schickt kleine Schnappschüsse, die Handys schicken nur ihren Joystick. Alle sehen dasselbe, auch der Fernseher als Zuschauer.

Minispiele:

| Spiel | Art | Kurz |
|---|---|---|
| Blitzklatscher | Jeder gegen jeden | Tippen, sobald der Kristall grün wird |
| Konfetti-Kescher | Jeder gegen jeden | Konfetti fangen, Gewitterwolken meiden |
| Wackelturm | Jeder gegen jeden | Blöcke stapeln (pseudo-2D) |
| Punktlandung | Jeder gegen jeden | Stoppuhr blind anhalten |
| Eisscholle | Jeder gegen jeden | Andere von der schrumpfenden Scholle rempeln |
| Seilschaft | 2 gegen 2 | Tauziehen über den Bach |
| Kristall-Echo | 2 gegen 2 | Leuchtreihenfolge merken |
| Frostjagd | 1 gegen 3 | Frostgeist friert ein, die anderen tauen sich gegenseitig auf |

Zum Ausprobieren von Ereignissen gibt es versteckte Adress-Zusätze im Solo-Modus, z. B. `?feld=event&ereignis=cannon` (jedes Feld wird zum Ereignisfeld) oder `?feld=duel`.

```bash
npm install
npm run dev      # Entwicklungsserver (im WLAN erreichbar)
npm test         # Tests der Spiellogik (komplette Partien mit Bots)
npm run build    # fertige Dateien in dist/
```

Ordner:

- `src/core`: Spielregeln, Brett, Bots (ohne Grafik)
- `src/minigames`: Minispiele (`defs.ts` = Regeln/Wertung, `rt/` = Physik der Echtzeit-Spiele, restliche Dateien = 3D-Darstellung)
- `src/net`: Verbindung zwischen den Geräten
- `src/ui`: Menüs, Lobby, Spielansicht
- `src/three`: 3D-Brett, Figuren, Würfel, Kamera
- `src/art`: 2D-Porträts der Figuren und Icons

Zum lokalen Testen ohne Internet kann ein eigener PeerJS-Server laufen. Dann `?peer=127.0.0.1:9000` an die Adresse hängen.

## Hosting

Gehostet auf Vercel (`vercel.json`). Jeder Push auf den Haupt-Branch wird automatisch veröffentlicht.
