# StartyParty

Ein Party-Brettspiel für den Browser, gemacht fürs Handy: würfeln, Konfetti sammeln, Pokale kaufen und nach jeder Runde ein Minispiel.

**Zwei Versionen:** Auf der Hauptadresse und als Android-App läuft das Spiel in Godot 4.8 (`godot/`, siehe `godot/LIESMICH.md`). Die frühere Web-Version (`src/`) gibt es noch unter `/alt/`. Regeln, Bretter und Minispiele sind in beiden gleich; wo unten Dateien aus `src/` oder Knöpfe wie „App aktualisieren“ und „Spiel-Logs“ vorkommen, ist die Web-Version gemeint.

## Spielen

- **Allein gegen Bots:** 1 gegen 1, zu dritt, zu viert oder Team 2 gegen 2. Bots gibt es in leicht, mittel und schwer.
- **Party erstellen:**
  - *Laptop/TV ist das Spielbrett:* Der Laptop zeigt das Brett, die Handys sind Controller.
  - *Jeder am eigenen Handy:* Alle sehen das Brett auf ihrem Handy.
- **Party beitreten:** 4-Buchstaben-Code eingeben oder den QR-Code scannen.

**Nur Minispiele (Testmodus):** In den Einstellungen (Solo und Lobby) unter „Spielart“. Ohne Brett, ein Minispiel nach dem anderen. Zuerst eine Kategorie wählen (Alle, Jeder gegen jeden, Duell, 2 gegen 2, 1 gegen 3), darunter stehen die Spiele aus deren Pool (laut `SLOTS`); entweder alle der Reihe nach oder immer dasselbe. Mit Kategorie wird auch in deren Aufstellung gespielt, sofern genug Spieler da sind. Zu zweit fehlen auch hier die Spiele, die mindestens drei brauchen (Schatztruhen, Rüber damit! und alle aus 1 gegen 3, z. B. Maulwurf-Jagd); die Spiele nur für 2 gegen 2 (Kullerlift, Licht an!, Wippenflug) gibt es erst zu viert.

**Üben:** Vor jedem Minispiel gibt es auf dem Erklärbildschirm den Knopf „Üben“. Die Übungsrunde läuft nur auf dem eigenen Handy gegen Bots und zählt nicht. Die anderen sehen „übt“ beim Namen. Nach dem Üben ist man wieder auf dem Erklärbildschirm und muss selbst auf „Bereit“ tippen.

**Bereit:** Ein Minispiel startet nie von allein, sondern erst, wenn alle auf „Bereit“ getippt haben (Bots sind es immer). Hat jemand das Handy weggelegt, kann der Gastgeber nach einer Weile drängeln: Dann läuft bei allen sichtbar ein Countdown von 10 Sekunden. Reißt eine Verbindung ab, wartet das Spiel noch 15 Sekunden, bevor ein Bot einspringt.

Höchstens vier Leute spielen mit. Wer in einen vollen Raum oder in ein laufendes Spiel kommt, schaut zu und rückt in der Lobby automatisch nach, sobald ein Platz frei ist.

Fehlende Plätze füllen Bots auf. Verliert jemand die Verbindung, übernimmt kurz ein Bot. Wer die Seite neu lädt, kommt automatisch zurück.

**App aktualisieren:** Im Hauptmenü und im Pause-Bildschirm gibt es den Knopf „App aktualisieren“. Er lädt die neueste Version, ohne dass man die Browserdaten löschen muss (auch in der installierten App). Darunter steht die laufende Version. Liegt auf dem Server schon eine neuere, wird der Knopf blau. Mitten im Spiel fragt er vorher nach: Mitspieler kommen danach von selbst zurück in die Party, der Host macht mit „Letzte Party fortsetzen“ weiter.

## Spielbretter

In Solo und Lobby unter „Spielbrett“ wählbar. Darunter stellt man die Runden mit − und + in 5er-Schritten ein (10 bis 50) und sieht die Empfehlung fürs gewählte Brett; Antippen übernimmt sie. Steht die Empfehlung, wechselt sie beim Brettwechsel mit, eine selbst gewählte Zahl bleibt.

| Brett | Empfohlene Runden |
|---|---|
| Small Lake Island | 10 |
| Konfetti-Inseln | 15 |
| Riesentorte | 20 |

Die Empfehlung (`rounds` je Brett in `src/core/board.ts`) kommt aus durchgespielten Bot-Partien zu viert: die kleinste Rundenzahl, bei der im Schnitt jeder einen Pokal hat und etwa drei von vier mindestens einen.

**Konfetti-Inseln** (Standard): vier Inseln in den Ecken, jede mit sieben Feldern, bunten Wegplatten und eigener Form, eigenem Wegverlauf und eigenen Wahrzeichen.

- **Startbucht** (unten links): breite, flache Bucht; der Weg wellt sich am Strand entlang. Strandhütte, Sandburg, heller Sandstrand mit Sonnenschirmen, Palmen und Seesternen, hier ist der Start.
- **Palmenhain** (oben links): schmale, hohe Felseninsel mit Serpentinenweg; dichter Dschungel mit Palmen und Farnen, Wasserfall in einen kleinen Teich und eine Tempelruine.
- **Konfetti-Markt** (oben rechts): große, eckige Insel; der Weg führt einmal um den Marktplatz, der Weg zum Steg mitten hindurch. Bunte Pastellwiese mit Marktstand, Zelt, Wimpeln und Kisten. Hier steht der **Souvenirladen** am Weg zwischen zwei blauen Feldern.
- **Hummelhügel** (unten rechts): lange Insel schräg nach außen; goldene Blumenwiese mit Sonnenblumen, ganz außen der große Hügel, davor am Weg der Stand der **Schummelhummel**.

Im Uhrzeigersinn führt von jeder Insel eine lange Holzbrücke (mit einem Feld in der Mitte) zur nächsten. Auf jeder Insel zweigt ein Weg zum **Steg** an der Innenseite ab: ein Feld hin, der Steg, ein Feld zurück (zwei Felder länger als der Inselweg). Am Steg fährt für 10 Konfetti eine **Fähre** zur gegenüberliegenden Insel (Startbucht ↔ Konfetti-Markt, Palmenhain ↔ Hummelhügel); man fährt sichtbar mit und läuft drüben die restlichen Schritte weiter. Gefragt wird nur, wer genug Konfetti hat.

**Small Lake Island:** eine Insel mit großem See in der Mitte. Der Rundweg aus Steinplatten windet sich um den See: oben am Wasserfall vorbei, links am Souvenirladen, unten am Sandstrand und rechts am Steg mit Ruderboot. Am Markt zweigt der Hummelgang ab (Abkürzung): über eine Holzbrücke und einen Trampelpfad; wo er wieder auf den Rundweg trifft, steht die Schummelhummel. Auf längeren Wegstücken hüpft die Figur zwischen zwei Feldern mehrmals.

**Riesentorte:** eine Festwiese mit einer dreistöckigen Torte in der Mitte (Erdbeer, Pistazie, oben ein Schoko-Gipfel). Außen läuft ein Rundweg, an dem der Souvenirladen steht. Eine Schummelhummel gibt es hier nicht, denn Pokale klauen schon die Schnapp-Kirschen. Kurz hinter dem Start zweigt die **Sahnetreppe** ab: einmal ganz rund um die erste Etage, über eine Treppe auf die zweite und dort wieder ganz rund herum, dann über die **Wendelrampe** hinauf zum **Pokal** auf dem Gipfel. Vom Gipfel führt die **Brücke nach unten** (am Ende eine Rutsche) zurück zum Start; beide Etagenwege laufen unter ihr durch. Der Pokal steht hier fest und wandert nie. Wer ihn kauft, nimmt ihn mit: Eine volle Runde lang steht keiner da, zu Beginn der übernächsten Runde wächst ein neuer (Rundenbanner und Zug-Hinweis sagen, wann). Auf den Etagen liegen fünf der sieben Sahnetupfer.

**Schnapp-Kirschen** (rosa Feld mit Sahnetupfer, nur auf der Riesentorte): Wer an einem freien Sahnetupfer vorbeikommt oder dort landet, darf für 10 Konfetti eine Schnapp-Kirsche in seiner Farbe pflanzen (höchstens eine pro Zug, höchstens zwei gleichzeitig). Landet jemand anderes genau darauf, schnappt sie zu: Er gibt dem Besitzer einen Pokal, ohne Pokal 10 Konfetti. Danach welkt die Kirsche, das Feld ist wieder frei. Vorbeilaufen ist sicher, eigene Kirschen und im Teammodus die des Partners schnappen nicht zu. Ein freier Sahnetupfer zählt sonst wie ein blaues Feld. Bots pflanzen mit Bedacht und meiden an der Abzweigung Wege, auf denen sie genau auf einer fremden Kirsche landen würden. Die Pokal-Wanderung entfällt auf diesem Brett. Ist der Pokal gerade weg, gehen Bots lieber außen herum.

**Souvenirladen** (Marktstand am Weg, kein eigenes Feld): Auf jedem Brett steht er zwischen zwei blauen Feldern. Wer daran vorbeikommt, Platz in der Tasche (sechs Items) und genug Konfetti hat, bleibt kurz davor stehen und dreht sich zum Stand. Papagei Pepe winkt und fragt: „Möchtest du was kaufen?“ Man packt so viel in die Tüte, wie man will, jedes Teil höchstens einmal, oder nichts. Der Halt kostet keinen Schritt. Preise stehen in `SHOP` in `src/core/types.ts`:

| Item | Preis | Wirkung |
| --- | --- | --- |
| Mini-Würfel | 10 | Wurf von 1 bis 3 |
| Doppelwürfel | 15 | zwei Würfel, 2 bis 12 |
| Pupskissen | 8 | liegt auf dem eigenen Feld: Wer dort landet, zahlt dem Besitzer 10 Konfetti |
| Kaugummi | 6 | liegt auf dem eigenen Feld: Wer darüberläuft, klebt fest und bleibt dort stehen |
| Juckpulver | 8 | Der nächste Wurf eines Mitspielers zählt nur 1 bis 3 |
| Regenschirm | 8 | geht von allein auf und schützt einmal vor Falle, Juckpulver, Magnet oder Schnapp-Kirsche |

Der Konfetti-Magnet (klaut dem Reichsten 5 Konfetti) kommt nur von lila Feldern, dort gibt es auch alle anderen Items. Ein Item pro Zug, vor dem Würfeln. **Souvenirs sind geheim:** Die anderen sehen nur, dass man ein Päckchen in der Tasche hat, und eine ausgelegte Falle sieht nur, wer sie gelegt hat. Der Host schickt jedem Gerät seinen eigenen Stand (`visibleTo` in `src/core/secret.ts`), der Fernseher zeigt keine Fallen.

**Kein Zeitlimit für Entscheidungen:** Würfeln (auch beim Startwürfeln), Wegwahl, Pokal kaufen, Souvenirladen, Fähre, Schnapp-Kirsche, Schummelhummel und Duell-Gegner: Menschen dürfen in Ruhe überlegen. Erst nach 15 Sekunden bekommt der Host den Knopf „Drängeln“. Dann läuft beim Spieler ein Countdown von 10 Sekunden, danach entscheidet das Spiel (würfeln, erster Weg, Pokal kaufen, nichts kaufen, keine Fähre, keine Kirsche, nichts klauen, zufälliger Gegner). Bots überlegen nur kurz, und wer die Verbindung verliert, wird sofort vom Bot vertreten.

**Schummelhummel** (Stand am Weg, kein eigenes Feld; nur auf den Konfetti-Inseln und Small Lake Island): „Pssst … was brauchst du?“ Wer vorbeikommt und genug Konfetti hat, kann sie losschicken. Für 5 Konfetti stibitzt sie einem Mitspieler 6 bis 14 Konfetti, für 20 klaut sie ihm einen Pokal. Einen Pokal klaut sie nur jemandem, der mehr Pokale hat als man selbst und mindestens zwei (der letzte Pokal ist sicher); im Teammodus nur dem anderen Team. Danach läuft man die restlichen Schritte weiter. Der Host prüft Preis und Ziel, Bots handeln mit.

## Regeln in Kürze

- Zu Beginn stellen sich alle nebeneinander und würfeln. Die höchste Zahl fängt an, bei Gleichstand wird nachgewürfelt.
- Blaues Feld: +3 Konfetti. Rotes Feld: −3. Grünes `?`: Ereignis. Lila Geschenk: Item. Orange `VS`: Duell. Holzfarben mit Boot: Steg mit Fähre. Rosa mit Sahnetupfer: Schnapp-Kirsche (Riesentorte).
- Ereignisse: Konfetti-Regen, Wirbelwind (Platztausch), Pokal-Wanderung, Spendierlaune, Konfetti-Kanone.
- Duell: Erst dreht das Einsatz-Rad: 10 Konfetti, 20 Konfetti oder ein Pokal (der Pokal kommt nur aufs Rad, wenn jemand Beteiligtes einen hat). Dann fordert man jemanden heraus, und ein 1-gegen-1-Minispiel entscheidet. Der Sieger bekommt den Einsatz vom anderen; beim Pokal-Duell nimmt er ihm einen Pokal ab (hat der keinen: 20 Konfetti).
- Ein Pokal kostet 20 Konfetti. Wer am Pokal vorbeikommt, darf ihn kaufen. Danach taucht ein neuer Pokal woanders auf. Sonst wandert er nur beim Ereignis „Pokal-Wanderung“.
- Vor jedem Minispiel drehen zwei Slot-Räder: erst der Modus (Jeder gegen jeden, 2 gegen 2, 1 gegen 3), dann das Spiel. Zu viert ohne Teams steht „Jeder gegen jeden“ doppelt auf dem Rad und kommt damit in der Hälfte der Fälle, 2 gegen 2 und 1 gegen 3 je in einem Viertel.
- Nach jedem Minispiel: erst das Ergebnis (Konfetti-Knall bei jedem Gewinn), dann der Zwischenstand. Dort zählt das Konfetti hoch und die Plätze rutschen sichtbar um. Zu zweit oder zu dritt stehen dort große jubelnde Figuren, damit der Bildschirm nicht leer wirkt.
- Weiter per Antippen: Textboxen auf dem Brett und die Auswertung bleiben stehen, bis man „Weiter“ tippt. Bei der Auswertung geht es weiter, wenn alle getippt haben (Notbremse nach 90 s). Bei Bot-Zügen darf jeder Mensch weitertippen.
- Würfeln: „Würfeln“ gedrückt halten schüttelt den Würfel über dem Kopf der Figur (je länger, desto wilder), loslassen wirft ihn. Kurz antippen geht auch. Er springt der Figur auf den Kopf und kippelt manchmal auf der Kante, vor allem, wenn es um den Pokal geht. Das Schütteln ändert nichts am Ergebnis, das würfelt der Host. Über den Feldern in Reichweite stehen die Zahlen, die dorthin führen; so sehen auch alle anderen, worum es geht. Bots schütteln mit.
- Kamera: Jede Phase hat ihre Einstellung (`plan` in `src/three/boardView3d.ts`). Zum Rundenanfang zeigt sie den Pokal, vor dem Wurf die Figur mit den Feldern in Reichweite, beim Wurf geht sie nah heran, beim Laufen schaut sie voraus, am Laden und bei der Hummel steht sie seitlich. Bei Ereignissen (Hummel, Geschenk, fliegender Pokal) fliegt sie mit. Auf allen Brettern kreist sie um die Brettmitte und schaut immer von außen aufs Geschehen, damit nichts Hohes (etwa die Torte) die Sicht verdeckt; die Zeichen auf den Feldern drehen sich mit. Das gilt auf Handy, Laptop und Fernseher. „Karte“ zeigt das ganze Brett von oben. Die Wolken ziehen im Kreis um die Insel statt quer übers Brett.
- Finale: In den letzten drei Runden wird es auf dem Brett Abend, und blaue und rote Felder leuchten, weil sie doppelt zählen (`src/three/finale.ts`). Konfetti-Inseln: Laternenfest mit Feuerwerk über dem Meer. Small Lake Island: Sternennacht mit Glühwürmchen und Kerzen auf dem See. Riesentorte: Alle Kerzen brennen, Luftballons steigen auf. Auch hier bleibt jedes Feld und jeder Weg frei.
- Selbst umschauen: Auf dem Brett mit einem Finger ziehen verschiebt die Karte, mit zwei Fingern zoomen und drehen (Maus: ziehen, Mausrad, rechte Taste dreht und neigt). „Kamera folgt“ holt die automatische Kamera zurück; das passiert auch von selbst nach 4 Sekunden ohne Berührung und beim eigenen Zug. Die „Karte“ bleibt dagegen, bis man sie wieder ausschaltet. Im TV-Modus blendet „Karte ansehen“ das Brett auch auf dem Controller-Handy ein.
- Beim Countdown vor jedem Minispiel ist die Szene schon grau zu sehen, so weiß man gleich, wo man steht. Uhr und Eingaben starten erst bei „Los“.
- Während eines Minispiels zeigt oben eine Leiste die Zwischenstände aller, der eigene ist hervorgehoben. Jeder hat dort einen festen, gleich breiten Platz in einer Zeile; die schwarze Kopfleiste hat eine feste Höhe.
- Keine Erklärtexte im Minispiel (dafür gibt es „Üben“ vor jedem Spiel), höchstens die eigene Rolle, z. B. „Du bist der Fänger!“. Keine großen Schriftzüge mitten übers Spielfeld (etwa „TOR!“ oder „Sturz!“).
- Texte lassen sich nicht markieren (langes Drücken öffnet kein Kopieren-Menü); Eingabefelder ausgenommen.
- Belohnung: Jeder gegen jeden 10 / 5 / 2 / 0. 2 gegen 2: Sieger je 10. 1 gegen 3: Gewinnt der Einzelne, bekommt er 15. Gewinnt das Dreierteam, bekommen die Besten darin 10 und die anderen 4. Wer verliert, bekommt nichts.
- Zuschauen: Wer bei einem Minispiel nicht dran ist (z. B. beim Duell) oder schon fertig ist, sieht die anderen live auf dem Handy. Im TV-Modus zeigt der Fernseher alle spielenden Handys nebeneinander. Dafür schickt jedes Handy ein paar Mal pro Sekunde einen kleinen Spielstand.
- In den letzten 3 Runden zählen blaue und rote Felder doppelt.
- Am Ende gibt es genau einen Bonus-Pokal. Wofür, zieht Mister Konfetti in der Eröffnung aus sechs Kategorien (`src/core/bonus.ts`) und erklärt es: gesammeltes Konfetti, gewonnene Minispiele, gelaufene Felder, rote Felder, Ereignisfelder oder gewonnene Duelle. Die Kategorie steht die ganze Partie oben neben der Runde. Bei Gleichstand bekommt ihn, wer weiter hinten liegt.
- Es gewinnt, wer die meisten Pokale hat (bei Gleichstand: mehr Konfetti).

## Mister Konfetti

Der Spielleiter: ein runder Wuschel aus Konfetti mit Zylinder, als animierte 3D-Figur (`src/three/konfetti.ts`). Er hat keine Füße, sondern schwebt, und zeigt je Hand höchstens einen Finger (Zeigefinger oder Daumen hoch, sonst Faust). Er blinzelt, bewegt den Mund, winkt, jubelt und verliert Konfetti.

- **Eröffnung:** Er begrüßt alle, zeigt das Brett und zieht die Kategorie für den Bonus-Pokal.
- **Ziehung:** Er holt das nächste Minispiel aus dem Hut und erklärt es in drei kurzen Schritten.
- **Zwischendurch:** Sprüche zu Würfen, Pokalen, Duellen, Ergebnissen und zum Finale. Er ist nie im Weg und hält das Spiel nicht auf.
- **Stimme:** Fantasie-Gebrabbel zur Sprechblase. Im Menü (oben rechts) stellt man ihn auf „Redet viel“, „Wenig“ oder „Stumm“.

Texte stehen in `src/ui/lines.ts`, die Regelschritte in `src/ui/rules.ts`.

## Musik

Auf dem Startbildschirm und in den Menüs läuft der Themensong „Eine Runde noch!“ mit Live-Band und Reggae-Mittelteil, in der Lobby der ruhige Mittelteil der BeepBox-Fassung als Schleife. Im Spiel und beim Beitreten ist Ruhe. In der Lobby spielt nur das Gerät, das die Party eröffnet hat (Handy oder Fernseher), sonst liefe die Musik im selben Raum mehrfach und versetzt.

Browser geben erst nach dem ersten Antippen Ton aus, so lange wackelt die Note oben rechts. Ein Tipp darauf schaltet die Musik aus und wieder an, in den Einstellungen gibt es „An“, „Ohne Musik“ und „Aus“. Auf dem iPhone ist bei eingeschaltetem Stummmodus nichts zu hören.

Code: `src/ui/music.ts`, Dateien: `src/audio/`. Die Songs selbst und wie daraus die Dateien entstehen: `music/README.md`.

## Sechs Minispiel-Welten

Jedes Minispiel spielt in einer von sechs Welten (Zuordnung in `src/minigames/worlds.ts`, Kulissen in `src/minigames/backdrop.ts`): **Festwiese**, **Showzelt**, **Hafen**, **Winterbucht**, **Backstube** und **Neon-Nacht**. `side` baut den Hintergrund für Spiele mit Blick von vorn, `around` legt Boden und Deko rund um ein Feld, auf das man von oben schaut. Deko steht nie auf dem Spielfeld. Wo man Dinge in der Szene antippt, schaut die Kamera steil von oben, damit sich keine Tippflächen verdecken. Die Vorschaubilder `src/art/img/game_<id>.webp` sind Aufnahmen aus den Spielen.

## Technik

Dieser Abschnitt beschreibt die Web-Version unter `/alt/`. Die Godot-Version steht in `godot/LIESMICH.md`.

- TypeScript + Vite. Brett und Minispiele in 3D mit Three.js (Low Poly, flache Schattierung). Menüs und Lobby in HTML.
- Multiplayer per WebRTC (PeerJS), ohne eigenen Server. Das Host-Gerät ist Schiedsrichter.
- Spielbewegungen laufen über einen zweiten, schnellen Kanal: Verlorene Pakete werden übersprungen statt nachgeliefert, und der Bildpuffer passt sich der Verbindung an. So stottert es auch bei wackligem Netz kaum.
- Beitreten per Link, vierstelligem Code oder QR-Code: „Party beitreten“ hat einen eigenen Scanner (`src/ui/scan.ts`), damit man in der installierten App bleibt. Er braucht HTTPS und die Kamera-Erlaubnis.
- Über mobile Daten erreichen sich zwei Handys oft nicht direkt. Dann braucht es eine Vermittlung (TURN), siehe unten.
- Reaktions- und Geschicklichkeitsspiele laufen lokal auf jedem Gerät mit gleichem Zufalls-Seed. Gemessen wird auf dem eigenen Gerät, deshalb ist es fair, auch bei schlechtem WLAN.
- Bots spielen die Minispiele wirklich: In den lokalen Spielen rechnet jedes Gerät mit demselben Seed durch, wie der Bot die Runde spielt (Reaktionszeit, Zittern beim Zeichnen, geplante Golfschläge, Wackeln beim Stapeln …). Ergebnis, Live-Anzeige und Figuren im Spiel kommen aus genau diesem Durchlauf, die Stufe bestimmt Tempo und Genauigkeit. Nur Tauziehen tippt in einem festen Takt je Stufe.
- Echtzeit-Spiele mit Bewegung und Zusammenstößen (Eisscholle, Frostjagd, Luft-Hockey, Ruder-Rennen, Lichtspur, Maulwurf-Jagd, Kissen-Kanone, Eisstock, Schatztruhen, Rüber damit!, Falsche Ente, Ochs am Berg, Flipper-Trio, Kullerlift, Licht an!, Wippenflug, Memory, Hütchenspieler, Buddel-Duell, Schaumstoff-Duell, Strandball, Schleuderklecks, Nimmersatt): Der Host rechnet die Physik 30-mal pro Sekunde und schickt kleine Schnappschüsse, die Handys schicken nur ihre Eingaben. Alle sehen dasselbe, auch der Fernseher als Zuschauer.

Minispiele:

Kategorien: **Jeder gegen jeden**, **Duell** (1 gegen 1, auch Duelle auf dem Spielbrett), **2 gegen 2** (echtes Zusammenspiel) und **1 gegen 3** (ungleiche Rollen). Welches Spiel wo vorkommt, steht in der Tabelle `SLOTS` in `src/minigames/defs.ts`. "Jeder gegen jeden" heißt unten auch Duell, außer es steht "ab 3" dabei.

| Spiel | Art | Kurz |
|---|---|---|
| Blitzklatscher | Jeder gegen jeden | Alle um einen Kristall: hauen, sobald er grün wird |
| Konfetti-Kescher | Jeder gegen jeden | Konfetti fangen, Gewitterwolken meiden (ein Blitz lähmt 1,5 s) |
| Wackelturm | Jeder gegen jeden | Blöcke stapeln (pseudo-2D) |
| Punktlandung | Jeder gegen jeden | Stoppuhr blind anhalten |
| Rubbel-Rennen | Jeder gegen jeden | Drei Rubbellose freirubbeln, wer zuerst fertig ist, gewinnt |
| Keks-Ausstecher | Alle gegen alle / Duell | Einen Keks freihand ausstechen: Die Linie muss den gestrichelten Umriss fast berühren, nur dann zählt die Stelle als ausgestochen. Gewertet wird allein die Genauigkeit in Prozent. Fertig ist man, sobald die eigene Linie einmal herum ist und sich wieder trifft. Ist der Erste fertig, haben alle anderen noch 5 Sekunden (Countdown oben); wer dann nicht fertig ist, bekommt nur den geschafften Anteil. Danach zeigt das Ergebnis alle Kekse nebeneinander mit der gezogenen Linie |
| Eisscholle | Jeder gegen jeden / 2 gegen 2 | Andere mit einem kurzen Stoß-Impuls rundum von der schrumpfenden Scholle schleudern; mit Anlauf ist der Stoß viel stärker |
| Tauziehen | Duell / 2 gegen 2 | Tauziehen über den Bach |
| Hüpf-Parcours | Jeder gegen jeden / Duell | Jeder auf seinem eigenen Spielfeld über Straßen und Flüsse, die anderen als Punkte auf einer Leiste am Rand; tippen/hoch wischen = vor, runter = zurück, links/rechts wischen = zur Seite |
| Seil-Sprint | Jeder gegen jeden / Duell | Hand über Hand am Seil hoch: zwei Daumen abwechselnd nach unten ziehen, ohne Griff rutscht man ab; es zählt immer nur ein Finger. Im Duell sind beide im Bild, sonst zeigt der Countdown alle und die Kamera fährt dann zur eigenen Figur |
| Minigolf | Jeder gegen jeden / Duell | Blick schräg von oben, alle gleichzeitig drei von zwölf Bahnen: zurückziehen wie eine Schleuder, die Punkte zeigen den Weg bis kurz nach dem ersten Anstoß. Nach dem Abschlag rückt die Kamera an Ball und Loch heran, nach jedem Loch kommt der Schlagzettel. Pilze, Sand (bremst stark), Teich, Drehmühle, klassische Windmühle mit Tunnel (die Flügel versperren ihn immer wieder), Schlangenweg, Inselgrün, Trichter, Rohrpost (Abkürzung durchs Rohr), Schnellband; wenigste Schläge gewinnt |
| Schnick-Schnack | Duell (1 gegen 1) | Klassisches Schere-Stein-Papier, Best of 3: wer zuerst zwei Runden gewinnt; ein Balken zählt die Wahlzeit herunter, danach steht das Zeichen fest |
| Luft-Hockey | Duell / 2 gegen 2 | Schläger folgt dem Finger, eigenes Tor unten; erster mit 5 Toren oder Führung nach einer Minute; im 2 gegen 2 Abwehr + Sturm. Liegt der Puck 5 s lang still (z. B. weil jemand mauert), wird er in der Mitte neu eingeworfen. Ein Tor zeigt der Spielstand oben, kein Schriftzug übers Feld |
| Ruder-Rennen | Duell / 2 gegen 2 | Nach unten ziehen = Ruderschlag; links/rechts lenkt, beide zusammen geradeaus; im 2 gegen 2 rudert jeder eine Seite; Felsen, Ufer, Strömung, Boote stoßen zusammen |
| Lichtspur | Alle gegen alle / Duell | fährt automatisch, zwei Knöpfe drehen stufenlos links/rechts; jeder zieht eine Leuchtwand hinter sich her, wer irgendwo anstößt, ist raus |
| Flattermann | Alle gegen alle / Duell | Alle fliegen gleichzeitig durch dieselben Tore: kurz tippen = ein Flügelschlag, sonst fällt man. Es wird schneller und enger, drei Herzen. Wer am weitesten kommt, gewinnt. Jedes Handy rechnet den eigenen Flug, jeder Tipp zählt genau zu seinem Zeitpunkt |
| Kreiselwurf | Alle gegen alle / Duell | Frisbee-Rennen über fünf Bahnen, auf jeder ein Korb, geworfen wird immer von derselben Stelle. Treffer = nächste Bahn, sonst noch ein Wurf; wer zuerst alle fünf Körbe hat, gewinnt, die anderen haben dann noch 6 s. Die Scheibe fliegt genau die gezogene Linie, doppelt so groß; ein paar Punkte deuten nur an, wie es losgeht, und die Spur des letzten Wurfs bleibt liegen. Im Bogen geht es um Bäume herum. Einmal ganz gedreht und dann schnell und gerade durchgezogen wird es ein straffer Schuss, der auch durch die Allee und das Nadelöhr passt |
| Schleuderklecks | Alle gegen alle / Duell | Draufsicht auf eine Drehscheibe voller Nägel, alle werfen Farbballons. Halten: der Ballon wächst, der Kreis zeigt das Ziel; loslassen: er fliegt 0,65 s. Er platzt nur auf einem Nagel, sonst „Boing“. Die Scheibe dreht sich weiter, also zielt man vor den Nagel. Zu lange gehalten platzt er in der Hand. Getroffene Nägel versinken, neue kommen woanders; zweimal dreht die Scheibe um, zum Schluss schneller und mit mehr Nägeln. Nach 40 Sekunden gewinnt die größte Farbfläche, und das Bild hängt im Rahmen |
| Nimmersatt | Alle gegen alle / Duell | Schlangen gleiten über den Tisch, Finger ziehen = lenken. Streusel machen länger, der Stern zählt 5. Kopf gegen eine andere Schlange: platzen, die Hälfte bleibt als Futter liegen; Kopf gegen Kopf platzt die kürzere. Getroffen ist man nur bei sichtbarer Berührung, ein roter Ring zeigt die Stelle. Die eigene Schlange folgt dem Daumen sofort (auf dem Handy vorausberechnet). „Flitzen“ macht schneller und kostet Länge. Nach 60 Sekunden gewinnt der Längste |
| Eisstock | Jeder gegen jeden / Duell | Draufsicht, nacheinander vom selben Punkt auf eine Zielscheibe schießen (Schleuder wie beim Minigolf), fremde Steine wegkicken (sie sind schwer und rutschen nach einem Treffer nur ein Stück); lange Bahn, rundherum Bande, hochkant fährt die Kamera mit dem Stein mit; gezählt wird erst am Schluss (5/3/2/1), bei Gleichstand der Stein am nächsten an der Mitte. Zwei Steine pro Person, im Duell drei; ab der zweiten Runde schießt der Führende zuerst und der Letzte zuletzt (der letzte Schuss ist der stärkste). 15 Sekunden pro Schuss |
| Rüber damit! | Jeder gegen jeden (ab 3) | 3D-Szene mit offenen Kisten, in die ständig Teile fallen und sich stapeln. Jeder sammelt eine Form (Würfel, Pyramide, Kugel, Zylinder): eigene Form nach unten herausziehen = Punkt, alles andere nach links/rechts in die Kiste des Nachbarn (nie zum Gegenüber). Wer dem Nachbarn dessen Form gibt, schenkt ihm einen Punkt. An verschüttete Teile kommt man nicht heran, was über den Rand rollt, ist verloren. Nach 60 Sekunden gewinnt, wer die meisten Punkte hat |
| Schatztruhen | Jeder gegen jeden (ab 3) | Eine offene Truhe pro Spieler mit 1 bis 5 Münzen, mal überall gleich viele, mal verschieden. Alle tippen heimlich eine an: Wer allein ist, bekommt die Münzen, sonst knallt die Truhe zu und alle dort gehen leer aus. Fünf Runden, die meisten Münzen gewinnen. Bis zum Aufdecken ist nur zu sehen, wer schon gewählt hat |
| Sternen-Echo | Jeder gegen jeden | Leuchtreihenfolge von Planet, Mond, Stern und Ufo merken |
| Frostjagd | 1 gegen 3 | Fänger friert ein, die anderen tauen sich gegenseitig auf |
| Maulwurf-Jagd | 1 gegen 3 | Maulwürfe tippen ein Loch an, tauchen dort auf und sammeln Konfetti; der Hammer tippt Löcher an, der Schatten warnt kurz vorher; ausweichen geht nur durch Umziehen in ein anderes Loch |
| Kissen-Kanone | 1 gegen 3 | Seitenansicht: Die Kanone schießt tiefe oder hohe Kissen (zwei Knöpfe unten), die anderen springen (rechter Knopf) oder ducken sich (linken Knopf halten); zwei Herzen pro Person |
| Falsche Ente | 1 gegen 3 | Draufsicht auf einen Teich: Einer schwimmt als Ente zwischen lauter echten Enten und will sechs Krümel futtern, nur er sieht, welche er ist. Die anderen tippen eine Ente an und werfen den Kescher (zu dritt je zwei); der Krümel-Zähler der anderen geht vier Sekunden nach, damit er nichts verrät |
| Ochs am Berg | 1 gegen 3 | Knopf halten = laufen, loslassen = stehen; der Ochs dreht sich um oder täuscht nur an (beides fängt gleich an). Wer wackelt, muss zurück zum Start. Einer am Pokal genügt, sonst gewinnt der Ochs nach 40 Sekunden |
| Flipper-Trio | 1 gegen 3 | Jeder im Team hat einen Flipperarm (zu zweit teilen sie sich drei), fünf Sterne müssen leuchten; der Einzelne kippt den Tisch und gewinnt, wenn drei Kugeln weg sind oder die Zeit um ist. Zu langes Kippen sperrt den Tisch kurz |
| Kullerlift | 2 gegen 2 | Jeder hebt per Knopf ein Ende der Stange, die Kugel darauf rollt zur tieferen Seite und muss an den Löchern vorbei in den Stern; beide Teams haben das gleiche Brett. Im Loch geht es unten wieder los |
| Licht an! | 2 gegen 2 | Dunkler Keller: Einer zieht den Lichtkreis mit dem Finger, der andere läuft und sammelt Sterne, die man nur im Licht sieht; beide Teams suchen im selben Keller |
| Wippenflug | 2 gegen 2 | Einer landet, der andere fliegt: Der Knopf zählt mit drei Lichtern mit, bei Grün tippen beide einmal kurz. Gemeinsame Genauigkeit bestimmt die Höhe und damit die Sterne |
| Memory | Duell (1 gegen 1) | Neun Paare liegen verdeckt, abwechselnd zwei Karten aufdecken; ein Paar gehört dir, und du bist gleich noch einmal dran. 7 Sekunden pro Karte. Was unter einer Karte liegt, erfahren die Handys erst beim Aufdecken |
| Hütchenspieler | Duell (1 gegen 1) | Einer mischt drei gleiche Hüte (Hut um Hut antippen, jeder Tipp tauscht, beim Mischen wird es immer schneller), der andere verfolgt den Stern und zeigt darauf, dann wird gewechselt. Drei Runden, jede schneller; bei Gleichstand höchstens zwei Zusatzrunden |
| Buddel-Duell | Duell (1 gegen 1) | Abwechselnd ein Feld aufgraben, die Zahl im Loch sagt, wie viele Schritte es zum Schatz sind (alle passenden Felder blinken kurz auf). Der andere liest mit; wer zuerst zwei Schätze hat, gewinnt |
| Schaumstoff-Duell | Duell (1 gegen 1) | Seitenansicht auf einem Steg: Stechen schiebt den anderen einen Schritt zurück. Abwehren schiebt nicht, bringt den Angreifer aber ins Taumeln (Zeit für den Gegenstich). Wer abwehrt, ohne dass ein Stich kommt, steht offen da, und ein Treffer zählt doppelt. Aus dem Ausholen heraus abwehren = antäuschen. Zweimal ins Wasser schubsen gewinnt |
| Strandball | Duell (1 gegen 1) | Seitenansicht: Finger ziehen = laufen, geköpft wird von allein, die Stelle am Kopf und der Anlauf bestimmen den Flug. Der Ring zeigt, wo der Ball landet; jeder Ballwechsel wird schneller. Bis fünf Punkte oder 60 Sekunden |

Vorerst aus dem Spiel genommen (Code bleibt für später): Tandem-Tour (Trial-Rennen mit Gas und Bremse).

Bei Fehlern zeigt das Spiel unten einen roten Kasten mit der Meldung (zum Abfotografieren), bei abgestürzter 3D-Grafik einen Neu-laden-Knopf.

### Spiel-Logs

Das Gerät, das die Party erstellt (oder allein spielt), schreibt jede Partie mit: Phasen mit Zeitstempeln (daraus ergeben sich Wartezeiten und Partiedauer), Würfe, Pokalkäufe, Ereignisse, Minispiele mit Dauer, Ergebnissen und wer nichts eingegeben hat, Verbindungsabbrüche, das Finale (inkl. ob der Bonus-Pokal den Sieger geändert hat), Fehler und die Bildrate pro Minispiel auf jedem Gerät. Bei Mitspielern auch die Verbindung: direkt oder über die Vermittlung, längste Antwortzeit und größte Lücke zwischen zwei Bildern (ms).

- **Pause:** Der Host (allein: du selbst; mit Fernseher: am Fernseher) findet im Menü oben rechts „Pause für alle“. Dann steht das Spiel für alle, mit Pause-Bildschirm; Timer und Bots warten, bis der Host weitermacht. Läuft gerade ein Minispiel, greift die Pause erst danach.
- Über **Notiz** im Menü oben rechts kann jeder (auch am Controller-Handy) eine Notiz abgeben: Stichworte wie „Lustig“, „Steuerung hakt“, „Unklar“ plus optional Freitext. Runde, Phase und das gerade laufende bzw. letzte Minispiel werden automatisch dazugeschrieben.
- Die Logs sammeln sich im Browser über beliebig viele Partien und Tage (bis ca. 3 MB, danach fallen die ältesten weg). Nach einem Reload wird dieselbe Partie weitergeschrieben.
- **Hauptmenü → Spiel-Logs → Exportieren** teilt bzw. speichert alles als eine JSON-Datei. „Alle löschen“ leert den Speicher danach.
- Code: `src/log/` (`gameLog.ts` = was mitgeschrieben wird, `logStore.ts` = Speichern/Export, `perf.ts` = Bildrate).

Zum Ausprobieren von Ereignissen gibt es versteckte Adress-Zusätze im Solo-Modus, z. B. `?feld=event&ereignis=cannon` (jedes Feld wird zum Ereignisfeld) oder `?feld=duel`. Im Entwicklungsserver (`npm run dev`) ist die Engine der Partie (Solo oder Host) als `window.__engine` erreichbar, damit Browser-Tests Szenen gezielt nachstellen können.

```bash
npm install
npm run dev      # Entwicklungsserver (im WLAN erreichbar)
npm test         # Tests der Spiellogik (komplette Partien mit Bots) und der Bretter (nichts steht auf Feldern oder Wegen)
npm run build    # fertige Dateien in dist/
```

Ordner:

- `src/core`: Spielregeln, Brett, Bots (ohne Grafik)
- `src/minigames`: Minispiele (`defs.ts` = Regeln/Wertung, `rt/` = Physik der Echtzeit-Spiele, restliche Dateien = 3D-Darstellung)
- `src/net`: Verbindung zwischen den Geräten
- `src/log`: Spiel-Logs (Mitschrift, Notizen, Export)
- `src/ui`: Menüs, Lobby, Spielansicht
- `src/three`: 3D-Brett, Figuren, Würfel, Kamera
- `src/art`: Bilder der Figuren, Bretter und Spiele, Icons
- `src/css`: Gestaltung (`ui.css` = Menüs und Knöpfe, `board.css` = Brett, `show.css` = Bühne, Regeln, Ergebnis, `mg.css` = Rahmen der Minispiele)

Zum lokalen Testen ohne Internet kann ein eigener PeerJS-Server laufen. Dann `?peer=127.0.0.1:9000` an die Adresse hängen.

## Hosting

Gehostet auf Vercel (`vercel.json`). Jeder Push auf den Haupt-Branch wird automatisch veröffentlicht. Auf `/` liegt der Webexport der Godot-Version (`public/`, neu bauen mit `godot/werkzeug/webexport.sh`), auf `/alt/` die Web-Version. `/probe/` leitet auf `/` um.

## Mobile Daten: Vermittlung (TURN) einrichten

Ohne Vermittlung klappt die Verbindung zuverlässig nur im selben WLAN. Die früher mitgelieferten kostenlosen Server von PeerJS gibt es nicht mehr. Einmalig einrichten:

1. Bei [Turnix](https://turnix.io) ein Projekt anlegen und darin ein API-Token erzeugen. Der kostenlose Tarif reicht. Ist sein Datenvolumen aufgebraucht, gibt es bis zum nächsten Zeitraum keine Vermittlung, es entstehen aber keine Kosten.
2. In Vercel beim Projekt unter „Environment Variables“ eintragen: `TURNIX_API_TOKEN`. Für Production und Preview.
3. Neu deployen.

`api/turn.js` holt damit kurzlebige Zugangsdaten für die Handys. Dabei geht die IP-Adresse des Handys an Turnix, damit ein naher Standort gewählt wird. Das Token selbst bleibt auf dem Server und gehört nie ins Repository.
