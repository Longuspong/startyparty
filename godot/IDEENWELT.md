# Ideenwelt

Was als Nächstes kommt, was dazu schon entschieden ist und welche Ideen warten. Erledigtes wird gestrichen, Neues eingetragen. Wie das Spiel gebaut ist, steht in `LIESMICH.md`.

Stand 28.12.2026: Version 23 (Schaschlik mit zwei Bildschirmen, Rollschuh-Disco ohne Haken) ist veröffentlicht. Version 24 (mehr „Jeder gegen jeden“, Mister Konfetti redet bei der Hut-Ziehung erst beim Umdrehen, Juckpulver mit Animation, Pokalfrage erst am Pokal, Flipper-Trio ohne hängende Kugel, unterbrochene Partie öffnet aus jedem Moment wieder) liegt im Pull Request und kommt mit dem Zusammenführen.

## Auf dem Handy ausprobieren

Neu in Version 22 und 23, bisher nur mit Bots und am Rechner geprüft:

- **Sandburg-Schlacht** (2 gegen 2): Trägt das Prinzip? Fühlen sich Zielen und Schirm mit dem Finger gut an, und ist es lang genug spannend? Danach entscheiden, ob sie bleibt. Bleibt sie nicht: `slots` in `regeln/spiele.json` leeren
- **Rollschuh-Disco** (Haken im fremden Boden sind seit Version 23 weg): Ist das Lenken direkt genug, sind Linien und Flächen in der Hektik gut zu unterscheiden?
- **Schaschlik** (Version 23): Trifft der Wisch dorthin, wohin man will, und ist der Wind mit drei Pfeilen zu stark? Reicht dem Fänger die Zeit, bis der Ring grün ist (`SOON` in `games/skewer_sim.gd`)?
- **Licht an!** (Sterne liegen für beide Teams gleich weit weg) und **Kissen-Kanone** (schwerer, das Rohr zielt sichtbar, ducken ist ein Tipp)
- **Minigolf**: Schanze, Terrassen, Vulkan und „Große Reise“. Zu leicht, zu schwer? Stockt die Windmühle noch?
- **Kreiselwurf** mit Schafen, Strohballen, Ballons und Wald. **Hütchenspieler**: Ist das Trommeln schnell genug? **Schnick-Schnack** löst sofort auf. **Nimmersatt**: Kopf an Kopf platzt nur der Kürzere
- **Großer Würfel** beim Würfeln
- **Flipper-Trio** (Version 24): Läuft die Kugel jetzt immer weiter, und stört es, dass ein festgehaltener Arm nach 0,6 Sekunden fällt (`HOLD` in `games/pinball_sim.gd`)?

Aus Version 21 noch nicht bestätigt:

- Ochs am Berg: Der Gewinner-Ton lief dort laut Rückmeldung ununterbrochen. Für Luft-Hockey, Eisscholle und Kreiselwurf ist das behoben, bei Ochs am Berg ließ es sich nicht nachstellen
- Verlängerung im Luft-Hockey, „Sprung!“ beim Strandball (die Antwort auf „der Ball muss schneller werden“), die Hut-Ziehung, die Regelseite mit Titelbild
- Läuft das Bild auf dem Fire TV flüssig genug?
- Songs: Gefällt jeder, und passt die Lautstärke zu den Geräuschen (`SONGS` in `sfx.gd`, letzte Zahl)? Einzelne ändern: `../music/README.md`. Noch zu entscheiden: Soll auch die Lobby den Reggae-Teil aus „Eine Runde noch!“ als Schleife bekommen?

## Ideen

- Minigolf: Weitere Bahnen mit Ebenen sind schnell gebaut (`HIGH` in `games/bahnen.gd`): Brücke über eine andere Bahn, Schanze durch einen Ring, ein Aufzug
- Kreiselwurf: Windrad, dessen Flügel den Weg versperren

## Entschieden

- Wer die Regeln gesehen hat, braucht im Spiel keine Erklärung mehr (27.12.2026): Während 3, 2, 1 steht nur kurz da, wer man ist (`role()` in `games/game.gd`), beim „Los!“ ist das Bild frei.
- Modus-Rad (28.12.2026): 60 % „Jeder gegen jeden“, zu viert je 20 % für 2 gegen 2 und 1 gegen 3. Gezogen in Blöcken aus fünf Minispielen, damit sich Teamspiele nicht häufen (`modesLeft` in `regeln/partie.gd`).
- Auf dem Brett wird erst gefragt, wenn die Figur auf dem Feld steht (28.12.2026): Pokal, Fähre, Sahnetupfer (`ask` in `regeln/partie.gd`).
- Das Würfeln bleibt, wie es ist (27.12.2026). Der geplante Würfeltisch entfällt.
- 2 gegen 2: keine gemeinsame Feinsteuerung an einem Ding, nichts, was wieder bei null anfängt, und ein Fehler des Partners darf nie alles verderben. Daran sind Kullerlift und Wippenflug gescheitert. Kein Rollentausch mitten im Spiel.

## Neue Bretter

Konfetti-Partybörse und Steckis Uhrwerk, der ganze Plan mit Schritten steht in `NEUE_BRETTER.md`. Erst dran, wenn die drei Bretter und alle Minispiele nach der Testrunde sitzen. Schritt 1 dort (Finale: ab 30 Runden die letzten fünf, höhere Duell-Einsätze) betrifft auch die alten Bretter und geht unabhängig davon.
