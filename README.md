# StartyParty

Ein Party-Brettspiel für Android und den Browser, gemacht fürs Handy: würfeln, Konfetti sammeln, Pokale kaufen und nach jeder Runde ein Minispiel.

**App laden:** https://startyparty-eight.vercel.app/download (dort liegt immer die neueste). iPhone, Laptop und Fernseher spielen im Browser: https://startyparty-eight.vercel.app

Gebaut in Godot 4.8. Aufbau, Prüfen und Bauen stehen in `godot/LIESMICH.md`, was als Nächstes kommt in `godot/IDEENWELT.md`.

## Spielen

- **Allein gegen Bots:** 1 gegen 1, zu dritt, zu viert oder Team 2 gegen 2. Bots gibt es in leicht, mittel und schwer.
- **Party erstellen:**
  - *Laptop/TV ist das Spielbrett:* Der Laptop zeigt das Brett, die Handys sind Controller.
  - *Jeder am eigenen Handy:* Alle sehen das Brett auf ihrem Handy.
- **Party beitreten:** 4-Buchstaben-Code eingeben oder den QR-Code mit der Kamera-App scannen.

**Nur Minispiele (Testmodus):** In den Einstellungen (Solo und Lobby) unter „Spielart“. Ohne Brett, ein Minispiel nach dem anderen. Zuerst eine Kategorie wählen (Alle, Jeder gegen jeden, Duell, 2 gegen 2, 1 gegen 3), darunter stehen die Spiele aus deren Topf (`slots` in `godot/regeln/spiele.json`); entweder alle der Reihe nach oder immer dasselbe. Mit Kategorie wird auch in deren Aufstellung gespielt, sofern genug Spieler da sind. Zu zweit fehlen auch hier die Spiele, die mindestens drei brauchen (Schatztruhen, Rüber damit! und alle aus 1 gegen 3, z. B. Maulwurf-Jagd); „Licht an!“, „Schaschlik“ und „Sandburg-Schlacht“ (nur 2 gegen 2) gibt es erst zu viert.

**Üben:** Vor jedem Minispiel kommt eine Seite mit Titelbild, drei kurzen Schritten und dem Knopf „Üben“. Die Übungsrunde läuft nur auf dem eigenen Handy gegen Bots und zählt nicht. Die anderen sehen ein „Ü“ an der Figur, bei „Bereit“ ein Häkchen. Nach dem Üben ist man wieder auf dieser Seite und muss selbst auf „Bereit“ tippen.

**Bereit:** Ein Minispiel startet nie von allein, sondern erst, wenn alle auf „Bereit“ getippt haben (Bots sind es immer). Hat jemand das Handy weggelegt, kann der Gastgeber nach einer Weile drängeln: Dann läuft bei allen sichtbar ein Countdown von 10 Sekunden. Reißt eine Verbindung ab, wartet das Spiel noch 15 Sekunden, bevor ein Bot einspringt.

Höchstens vier Leute spielen mit. Wer in einen vollen Raum oder in ein laufendes Spiel kommt, schaut zu und rückt in der Lobby automatisch nach, sobald ein Platz frei ist.

Fehlende Plätze füllen Bots auf. Verliert jemand die Verbindung, übernimmt kurz ein Bot. Wer die Seite neu lädt, kommt automatisch zurück.

**App aktualisieren:** Gibt es eine neue Version, steht es auf der Startseite der Android-App. Ein Tipp lädt sie und übergibt sie Android zum Installieren; Name, Tier und Einstellungen bleiben. Selbst nachsehen kann man unter „Einstellungen → Aktualisieren“. Beim ersten Mal fragt Android, ob StartyParty Apps installieren darf. Klappt es so nicht, führt „Lieber im Browser laden“ auf die Seite `/download`. Im Browser braucht es das nicht, dort lädt „Einstellungen → Neu laden“ die neueste Version.

## Spielbretter

In Solo und Lobby unter „Spielbrett“ wählbar. Darunter stellt man die Runden mit − und + in 5er-Schritten ein (10 bis 50) und sieht die Empfehlung fürs gewählte Brett; Antippen übernimmt sie. Steht die Empfehlung, wechselt sie beim Brettwechsel mit, eine selbst gewählte Zahl bleibt.

| Brett | Empfohlene Runden |
|---|---|
| Small Lake Island | 10 |
| Konfetti-Inseln | 15 |
| Riesentorte | 20 |

Die Empfehlung (`rounds` je Brett in `godot/regeln/bretter.json`) kommt aus durchgespielten Bot-Partien zu viert: die kleinste Rundenzahl, bei der im Schnitt jeder einen Pokal hat und etwa drei von vier mindestens einen.

**Konfetti-Inseln** (Standard): vier Inseln in den Ecken, jede mit sieben Feldern, bunten Wegplatten und eigener Form, eigenem Wegverlauf und eigenen Wahrzeichen.

- **Startbucht** (unten links): breite, flache Bucht; der Weg wellt sich am Strand entlang. Strandhütte, Sandburg, heller Sandstrand mit Sonnenschirmen, Palmen und Seesternen, hier ist der Start.
- **Palmenhain** (oben links): schmale, hohe Felseninsel mit Serpentinenweg; dichter Dschungel mit Palmen und Farnen, Wasserfall in einen kleinen Teich und eine Tempelruine.
- **Konfetti-Markt** (oben rechts): große, eckige Insel; der Weg führt einmal um den Marktplatz, der Weg zum Steg mitten hindurch. Bunte Pastellwiese mit Marktstand, Zelt, Wimpeln und Kisten. Hier steht der **Souvenirladen** am Weg zwischen zwei blauen Feldern.
- **Hummelhügel** (unten rechts): lange Insel schräg nach außen; goldene Blumenwiese mit Sonnenblumen, ganz außen der große Hügel, davor am Weg der Stand der **Schummelhummel**.

Im Uhrzeigersinn führt von jeder Insel eine lange Holzbrücke (mit einem Feld in der Mitte) zur nächsten. Auf jeder Insel zweigt ein Weg zum **Steg** an der Innenseite ab: ein Feld hin, der Steg, ein Feld zurück (zwei Felder länger als der Inselweg). Am Steg fährt für 10 Konfetti eine **Fähre** zur gegenüberliegenden Insel (Startbucht ↔ Konfetti-Markt, Palmenhain ↔ Hummelhügel); man fährt sichtbar mit und läuft drüben die restlichen Schritte weiter. Gefragt wird nur, wer genug Konfetti hat.

**Small Lake Island:** eine Insel mit großem See in der Mitte. Der Rundweg aus Steinplatten windet sich um den See: oben am Wasserfall vorbei, links am Souvenirladen, unten am Sandstrand und rechts am Steg mit Ruderboot. Am Markt zweigt der Hummelgang ab (Abkürzung): über eine Holzbrücke und einen Trampelpfad; wo er wieder auf den Rundweg trifft, steht die Schummelhummel. Auf längeren Wegstücken hüpft die Figur zwischen zwei Feldern mehrmals.

**Riesentorte:** eine Festwiese mit einer dreistöckigen Torte in der Mitte (Erdbeer, Pistazie, oben ein Schoko-Gipfel). Außen läuft ein Rundweg, an dem der Souvenirladen steht. Eine Schummelhummel gibt es hier nicht, denn Pokale klauen schon die Schnapp-Kirschen. Kurz hinter dem Start zweigt die **Sahnetreppe** ab: einmal ganz rund um die erste Etage, über eine Treppe auf die zweite und dort wieder ganz rund herum, dann über die **Wendelrampe** hinauf zum **Pokal** auf dem Gipfel. Vom Gipfel führt die **Brücke nach unten** (am Ende eine Rutsche) zurück zum Start; beide Etagenwege laufen unter ihr durch. Der Pokal steht hier fest und wandert nie. Wer ihn kauft, nimmt ihn mit: Eine volle Runde lang steht keiner da, zu Beginn der übernächsten Runde wächst ein neuer (Rundenbanner und Zug-Hinweis sagen, wann). Auf den Etagen liegen fünf der sieben Sahnetupfer.

**Schnapp-Kirschen** (rosa Feld mit Sahnetupfer, nur auf der Riesentorte): Wer an einem freien Sahnetupfer vorbeikommt oder dort landet, darf für 10 Konfetti eine Schnapp-Kirsche in seiner Farbe pflanzen (höchstens eine pro Zug, höchstens zwei gleichzeitig). Landet jemand anderes genau darauf, schnappt sie zu: Er gibt dem Besitzer einen Pokal, ohne Pokal 10 Konfetti. Danach welkt die Kirsche, das Feld ist wieder frei. Vorbeilaufen ist sicher, eigene Kirschen und im Teammodus die des Partners schnappen nicht zu. Ein freier Sahnetupfer zählt sonst wie ein blaues Feld. Bots pflanzen mit Bedacht und meiden an der Abzweigung Wege, auf denen sie genau auf einer fremden Kirsche landen würden. Die Pokal-Wanderung entfällt auf diesem Brett. Ist der Pokal gerade weg, gehen Bots lieber außen herum.

**Souvenirladen** (Marktstand am Weg, kein eigenes Feld): Auf jedem Brett steht er zwischen zwei blauen Feldern. Wer daran vorbeikommt, Platz in der Tasche (sechs Items) und genug Konfetti hat, bleibt kurz davor stehen und dreht sich zum Stand. Papagei Pepe winkt und fragt: „Möchtest du was kaufen?“ Man packt so viel in die Tüte, wie man will, jedes Teil höchstens einmal, oder nichts. Der Halt kostet keinen Schritt. Preise stehen in `SHOP` in `godot/regeln/partie.gd`:

| Item | Preis | Wirkung |
| --- | --- | --- |
| Mini-Würfel | 10 | Wurf von 1 bis 3 |
| Großer Würfel | 10 | Wurf von 4 bis 6, gegen Juckpulver hilft er auf 1 bis 6 |
| Doppelwürfel | 15 | zwei Würfel, 2 bis 12 |
| Pupskissen | 8 | liegt auf dem eigenen Feld: Wer dort landet, zahlt dem Besitzer 10 Konfetti |
| Kaugummi | 6 | liegt auf dem eigenen Feld: Wer darüberläuft, klebt fest und bleibt dort stehen |
| Juckpulver | 8 | Der nächste Wurf eines Mitspielers zählt nur 1 bis 3. Die Streudose fliegt sichtbar zu ihm hin, bis zum Wurf kratzt er sich |
| Regenschirm | 8 | geht von allein auf und schützt einmal vor Falle, Juckpulver, Magnet oder Schnapp-Kirsche |

Der Konfetti-Magnet (klaut dem Reichsten 5 Konfetti) kommt nur von lila Feldern, dort gibt es auch alle anderen Items. Ein Item pro Zug, vor dem Würfeln. **Souvenirs sind geheim:** Die anderen sehen nur, dass man ein Päckchen in der Tasche hat, und eine ausgelegte Falle sieht nur, wer sie gelegt hat. Der Host schickt jedem Gerät seinen eigenen Stand (`visible_to` in `godot/regeln/partie.gd`), der Fernseher zeigt keine Fallen.

**Kein Zeitlimit für Entscheidungen:** Würfeln (auch beim Startwürfeln), Wegwahl, Pokal kaufen, Souvenirladen, Fähre, Schnapp-Kirsche, Schummelhummel und Duell-Gegner: Menschen dürfen in Ruhe überlegen. Erst nach 15 Sekunden bekommt der Host den Knopf „Drängeln“. Dann läuft beim Spieler ein Countdown von 10 Sekunden, danach entscheidet das Spiel (würfeln, erster Weg, Pokal kaufen, nichts kaufen, keine Fähre, keine Kirsche, nichts klauen, zufälliger Gegner). Bots überlegen nur kurz, und wer die Verbindung verliert, wird sofort vom Bot vertreten.

**Schummelhummel** (Stand am Weg, kein eigenes Feld; nur auf den Konfetti-Inseln und Small Lake Island): „Pssst … was brauchst du?“ Wer vorbeikommt und genug Konfetti hat, kann sie losschicken. Für 5 Konfetti stibitzt sie einem Mitspieler 6 bis 14 Konfetti, für 20 klaut sie ihm einen Pokal. Einen Pokal klaut sie nur jemandem, der mehr Pokale hat als man selbst und mindestens zwei (der letzte Pokal ist sicher); im Teammodus nur dem anderen Team. Danach läuft man die restlichen Schritte weiter. Der Host prüft Preis und Ziel, Bots handeln mit.

## Regeln in Kürze

- Zu Beginn stellen sich alle nebeneinander und würfeln. Die höchste Zahl fängt an, bei Gleichstand wird nachgewürfelt.
- Blaues Feld: +3 Konfetti. Rotes Feld: −3. Grünes `?`: Ereignis. Lila Geschenk: Item. Orange `VS`: Duell. Holzfarben mit Boot: Steg mit Fähre. Rosa mit Sahnetupfer: Schnapp-Kirsche (Riesentorte).
- Ereignisse: Konfetti-Regen, Wirbelwind (Platztausch), Pokal-Wanderung, Spendierlaune, Konfetti-Kanone.
- Duell: Erst dreht das Einsatz-Rad: 10 Konfetti, 20 Konfetti oder ein Pokal (der Pokal kommt nur aufs Rad, wenn jemand Beteiligtes einen hat). Dann fordert man jemanden heraus, und ein 1-gegen-1-Minispiel entscheidet. Der Sieger bekommt den Einsatz vom anderen; beim Pokal-Duell nimmt er ihm einen Pokal ab (hat der keinen: 20 Konfetti).
- Ein Pokal kostet 20 Konfetti. Wer am Pokal vorbeikommt, darf ihn kaufen. Danach taucht ein neuer Pokal woanders auf. Sonst wandert er nur beim Ereignis „Pokal-Wanderung“.
- Vor jedem Minispiel dreht ein Rad den Modus (Jeder gegen jeden, 2 gegen 2, 1 gegen 3). Dann dreht sich Mister Konfetti um, wühlt stumm im Hut und wirft falsche Spiele über die Schulter. Erst wenn er sich wieder zu uns dreht, kommt seine Sprechblase, danach springt das richtige Spiel heraus. Was schon dran war, auch im Duell, kommt erst wieder, wenn zwei Drittel der passenden Spiele durch sind. Ohne Teams kommt „Jeder gegen jeden“ in 60 % der Fälle, zu viert dazu 2 gegen 2 und 1 gegen 3 in je 20 %, zu dritt 1 gegen 2 in 40 %. Gezogen wird in Blöcken aus fünf Minispielen: In jedem kommt „Jeder gegen jeden“ genau dreimal, die Reihenfolge ist Zufall. So häufen sich Teamspiele nicht.
- Nach jedem Minispiel: erst das Ergebnis (Konfetti-Knall bei jedem Gewinn), dann der Zwischenstand. Dort zählt das Konfetti hoch und die Plätze rutschen sichtbar um. Bei 2 gegen 2 steht je Team eine Zeile da (oben im Spiel ein Schild mit beiden Köpfen). Gewinnen bei 1 gegen 3 die drei, gewinnen sie zusammen: Der Beste bekommt 10 Konfetti, die anderen je 4, und das steht auch dabei. Zu zweit oder zu dritt stehen dort große jubelnde Figuren, damit der Bildschirm nicht leer wirkt.
- Weiter per Antippen: Textboxen auf dem Brett und die Auswertung bleiben stehen, bis man „Weiter“ tippt. Bei der Auswertung geht es weiter, wenn alle getippt haben (Notbremse nach 90 s). Bei Bot-Zügen darf jeder Mensch weitertippen.
- Würfeln: „Würfeln“ gedrückt halten schüttelt den Würfel über dem Kopf der Figur (je länger, desto wilder), loslassen wirft ihn. Kurz antippen geht auch. Er springt der Figur auf den Kopf und dreht sich im letzten Hüpfer auf die gewürfelte Zahl. Das Schütteln ändert nichts am Ergebnis, das würfelt der Host. Über den Feldern in Reichweite stehen die Zahlen, die dorthin führen; so sehen auch alle anderen, worum es geht. Bots schütteln mit.
- Kamera: Jede Phase hat ihre Einstellung (`godot/brett/spielbrett.gd`). Zum Rundenanfang zeigt sie den Pokal, vor dem Wurf die Figur mit den Feldern in Reichweite, beim Wurf geht sie nah heran, beim Laufen schaut sie voraus, am Laden und bei der Hummel steht sie seitlich. Bei Ereignissen (Hummel, Geschenk, fliegender Pokal) fliegt sie mit. Auf allen Brettern kreist sie um die Brettmitte und schaut immer von außen aufs Geschehen, damit nichts Hohes (etwa die Torte) die Sicht verdeckt; die Zeichen auf den Feldern drehen sich mit. Das gilt auf Handy, Laptop und Fernseher. „Karte“ zeigt das ganze Brett von oben. Die Wolken ziehen im Kreis um die Insel statt quer übers Brett.
- Finale: In den letzten drei Runden wird es auf dem Brett Abend, und blaue und rote Felder leuchten, weil sie doppelt zählen (`godot/brett/welt.gd`). Konfetti-Inseln: Laternenfest mit Feuerwerk über dem Meer. Small Lake Island: Sternennacht mit Glühwürmchen und Kerzen auf dem See. Riesentorte: Alle Kerzen brennen, Luftballons steigen auf. Auch hier bleibt jedes Feld und jeder Weg frei.
- Selbst umschauen: Auf dem Brett mit einem Finger ziehen verschiebt die Karte, mit zwei Fingern zoomen und drehen (Maus: ziehen, Mausrad, rechte Taste dreht und neigt). „Kamera folgt“ holt die automatische Kamera zurück; das passiert auch von selbst nach 4 Sekunden ohne Berührung und beim eigenen Zug. Die „Karte“ bleibt dagegen, bis man sie wieder ausschaltet. Im TV-Modus blendet „Karte ansehen“ das Brett auch auf dem Controller-Handy ein.
- Beim Countdown vor jedem Minispiel ist die Szene schon grau zu sehen, so weiß man gleich, wo man steht. Uhr und Eingaben starten erst bei „Los“.
- Während eines Minispiels zeigt oben eine Leiste die Zwischenstände aller, der eigene ist hervorgehoben. Jeder hat dort einen festen, gleich breiten Platz in einer Zeile; die schwarze Kopfleiste hat eine feste Höhe.
- Keine Erklärtexte im Minispiel (dafür gibt es „Üben“ vor jedem Spiel), höchstens die eigene Rolle, z. B. „Du bist der Fänger!“. Keine großen Schriftzüge mitten übers Spielfeld (etwa „TOR!“ oder „Sturz!“).
- Texte lassen sich nicht markieren (langes Drücken öffnet kein Kopieren-Menü); Eingabefelder ausgenommen.
- Belohnung: Jeder gegen jeden 10 / 5 / 2 / 0. 2 gegen 2: Sieger je 10. 1 gegen 3: Gewinnt der Einzelne, bekommt er 15. Gewinnt das Dreierteam, bekommen die Besten darin 10 und die anderen 4. Wer verliert, bekommt nichts.
- Zuschauen: Wer bei einem Minispiel nicht dran ist (z. B. beim Duell) oder schon fertig ist, sieht die anderen live auf dem Handy. Im TV-Modus zeigt der Fernseher alle spielenden Handys nebeneinander. Dafür schickt jedes Handy ein paar Mal pro Sekunde einen kleinen Spielstand.
- In den letzten 3 Runden zählen blaue und rote Felder doppelt.
- Am Ende gibt es genau einen Bonus-Pokal. Wofür, zieht Mister Konfetti in der Eröffnung aus sechs Kategorien (`godot/regeln/bonus.gd`) und erklärt es: gesammeltes Konfetti, gewonnene Minispiele, gelaufene Felder, rote Felder, Ereignisfelder oder gewonnene Duelle. Die Kategorie steht die ganze Partie oben neben der Runde. Bei Gleichstand bekommt ihn, wer weiter hinten liegt. Nach der letzten Runde stehen erst die Pokale aller auf der Bühne, dann löst Mister Konfetti unter Trommelwirbel Schritt für Schritt auf, wie die Zahlen zustande kamen (gelaufene Felder nach Augenzahl, Siege Spiel für Spiel, rote Felder Runde für Runde, Konfetti nach Herkunft). Der Sieger steht erst nach dem letzten Schritt fest.
- Es gewinnt, wer die meisten Pokale hat (bei Gleichstand: mehr Konfetti).

## Mister Konfetti

Der Spielleiter: ein runder Wuschel aus Konfetti mit Zylinder, als animierte 3D-Figur (`godot/mister.gd`). Er hat keine Füße, sondern schwebt, und zeigt je Hand höchstens einen Finger (Zeigefinger oder Daumen hoch, sonst Faust). Er blinzelt, bewegt den Mund, winkt, jubelt und verliert Konfetti.

- **Eröffnung:** Er begrüßt alle, zeigt das Brett und zieht die Kategorie für den Bonus-Pokal.
- **Ziehung:** Er holt das nächste Minispiel aus dem Hut und erklärt es in drei kurzen Schritten.
- **Zwischendurch:** Sprüche zu Würfen, Pokalen, Duellen, Ergebnissen und zum Finale. Er ist nie im Weg und hält das Spiel nicht auf.
- **Stimme:** Fantasie-Gebrabbel zur Sprechblase. Im Menü (oben rechts) stellt man ihn auf „Redet viel“, „Wenig“ oder „Stumm“.

Sprüche und Regelschritte stehen in `godot/regeln/texte.json`, `godot/test/bretter.gd` prüft sie.

## Musik

Auf dem Startbildschirm und in den Menüs läuft der Themensong „Eine Runde noch!“ mit Live-Band und Reggae-Mittelteil, in der Lobby der ruhige Mittelteil der BeepBox-Fassung als Schleife. Im Spiel hat jedes Brett und jede Minispiel-Welt einen eigenen Song, etwas leiser, damit man die Geräusche gut hört:

| Wo | Song |
|---|---|
| Small Lake Island | Spaziergang mit Ukulele und Pfeifen, in der Mitte Reggae |
| Konfetti-Inseln | Calypso mit Steeldrum und Bläsern |
| Riesentorte | Walzer mit Spieluhr und Orchester |
| Festwiese | Folk zum Mitklatschen mit Akkordeon, Geige und Banjo |
| Showzelt | Zirkusgalopp mit Blaskapelle und Dampforgel |
| Hafen | Seemannstanz, dazwischen ein ruhiger Abend am Strand |
| Winterbucht | Schlittenfahrt mit Glöckchen und Hufgetrappel |
| Backstube | Swing mit Klarinette, Geige und Kochlöffeln |
| Neon-Nacht | Synthwave im Weltall, auch bei „Licht an!“ im dunklen Keller |

- Der Song eines Minispiels richtet sich von allein nach der aufgebauten Kulisse (`scenery` in `godot/buehne3d.gd`). Neue Minispiele brauchen dafür nichts.
- Während Mister Konfetti das Minispiel zieht, läuft der Song des Bretts weiter, sonst wäre das Spiel schon verraten. Mit den Regeln setzt der Song der Welt ein, nach dem Ergebnis geht es auf dem Brett an derselben Stelle weiter.
- Bei „Punktlandung“ ist während des Spiels Ruhe, sonst könnte man die Sekunden am Takt abzählen (`silent` im Spiel).
- In der Lobby und im Spiel spielt nur das Gerät, das die Party eröffnet hat (Handy oder Fernseher), sonst liefe die Musik im selben Raum mehrfach und versetzt. Beim Beitreten ist Ruhe.

Browser geben erst nach dem ersten Antippen Ton aus, so lange wackelt die Note oben rechts. Ein Tipp darauf schaltet die Musik aus und wieder an, in den Einstellungen gibt es „An“, „Ohne Musik“ und „Aus“. Auf dem iPhone ist bei eingeschaltetem Stummmodus nichts zu hören.

Code: `godot/sfx.gd` (App) und `godot/werkzeug/seite.html` (Browser), Dateien: `godot/ton/`. Die Songs selbst und wie daraus die Dateien entstehen: `music/README.md`.

## Sechs Minispiel-Welten

Jedes Minispiel spielt in einer von sechs Welten (Kulissen in `godot/kulisse.gd`): **Festwiese**, **Showzelt**, **Hafen**, **Winterbucht**, **Backstube** und **Neon-Nacht**. `side` baut den Hintergrund für Spiele mit Blick von vorn, `around` legt Boden und Deko rund um ein Feld, auf das man von oben schaut. Deko steht nie auf dem Spielfeld. Wo man Dinge in der Szene antippt, schaut die Kamera steil von oben, damit sich keine Tippflächen verdecken. Die Vorschaubilder `godot/art/bild/game_<id>.webp` sind Aufnahmen aus den Spielen.

## Technik

- Godot 4.8, eine Fassung für Android (APK) und Browser (Webexport).
- Partie per Code: direkte Verbindung zwischen den Geräten (WebRTC), der öffentliche PeerJS-Dienst reicht nur die Adressen weiter. Im selben WLAN finden sich die Apps auch ohne Internet. Das Gerät des Gastgebers ist Schiedsrichter.
- Beitreten per Link, vierstelligem Code oder QR-Code (Kamera-App des Handys).
- Über mobile Daten erreichen sich zwei Handys oft nicht direkt. Dann braucht es eine Vermittlung (TURN), siehe unten.
- Reaktions- und Geschicklichkeitsspiele laufen auf jedem Gerät für sich, mit gleichem Zufalls-Startwert. Gemessen wird auf dem eigenen Gerät, deshalb ist es fair, auch bei schlechtem WLAN.
- Bots spielen die Minispiele wirklich: In diesen Spielen rechnet jedes Gerät mit demselben Startwert durch, wie der Bot die Runde spielt (Reaktionszeit, Zittern beim Zeichnen, geplante Golfschläge, Wackeln beim Stapeln …). Ergebnis, Live-Anzeige und Figuren kommen aus genau diesem Durchlauf, die Stufe bestimmt Tempo und Genauigkeit. Nur Tauziehen tippt in einem festen Takt je Stufe.
- Spiele mit Bewegung und Zusammenstößen (Eisscholle, Luft-Hockey, Ruder-Rennen, Nimmersatt, Rüber damit! und viele mehr) rechnet der Gastgeber und schickt kleine Schnappschüsse, die anderen schicken nur ihre Eingaben. Alle sehen dasselbe, auch der Fernseher als Zuschauer.

## Minispiele

Kategorien: **Jeder gegen jeden**, **Duell** (1 gegen 1, auch Duelle auf dem Spielbrett), **2 gegen 2** (echtes Zusammenspiel) und **1 gegen 3** (ungleiche Rollen). Welches Spiel wo vorkommt, steht bei `slots` in `godot/regeln/spiele.json`. "Jeder gegen jeden" heißt unten auch Duell, außer es steht "ab 3" dabei.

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
| Minigolf | Jeder gegen jeden / Duell | Blick schräg von oben, alle gleichzeitig drei Bahnen: zwei von zwölf klassischen, und die letzte hat immer mehrere Ebenen (Terrassen mit Rampen, Sprungschanze über den Teich, Vulkan, die lange „Große Reise“); zurückziehen wie eine Schleuder, die Punkte zeigen den Weg bis kurz nach dem ersten Anstoß. Nach dem Abschlag rückt die Kamera an Ball und Loch heran, nach jedem Loch kommt der Schlagzettel. Pilze, Sand (bremst stark), Teich, Drehmühle, klassische Windmühle mit Tunnel (die Flügel versperren ihn immer wieder), Schlangenweg, Inselgrün, Trichter, Rohrpost (Abkürzung durchs Rohr), Schnellband. Bergauf braucht es Schwung, von einer Kante fällt der Ball hinunter, und wer die Schanze richtig trifft, spart sich den Umweg, sonst landet er im Wasser; wenigste Schläge gewinnt |
| Schnick-Schnack | Duell (1 gegen 1) | Klassisches Schere-Stein-Papier, Best of 3: wer zuerst zwei Runden gewinnt. Wer tippt, hat gewählt; sobald beide gewählt haben, geht es los (spätestens nach 8 Sekunden). Aus zwei Kisten kommen Stein, Schere oder Papier, und man sieht, wer wen erwischt: Der Stein zerlegt die Schere, die Schere zerschneidet das Papier, das Papier packt den Stein ein. Der Spielstand hängt groß über der Bühne |
| Luft-Hockey | Duell / 2 gegen 2 | Schläger folgt dem Finger, eigenes Tor unten; die Ecken sind schräg, damit der Puck wieder herauskommt; erster mit 5 Toren oder Führung am Ende (75 s); bei Gleichstand läuft es ohne Uhr weiter, bis das nächste Tor fällt, und der Puck wird dabei immer schneller; im 2 gegen 2 Abwehr + Sturm. Liegt der Puck 5 s lang still (z. B. weil jemand mauert), wird er in der Mitte neu eingeworfen. Ein Tor zeigt der Spielstand oben, kein Schriftzug übers Feld |
| Ruder-Rennen | Duell / 2 gegen 2 | Nach unten ziehen = Ruderschlag; links/rechts lenkt, beide zusammen geradeaus; im 2 gegen 2 rudert jeder eine Seite; Felsen, Ufer, Strömung, Boote stoßen zusammen |
| Lichtspur | Alle gegen alle / Duell | fährt automatisch, zwei Knöpfe drehen stufenlos links/rechts; jeder zieht eine Leuchtwand hinter sich her, wer irgendwo anstößt, ist raus |
| Flattermann | Alle gegen alle / Duell | Alle fliegen gleichzeitig durch dieselben Tore: kurz tippen = ein Flügelschlag, sonst fällt man. Es wird schneller und enger, drei Herzen. Wer am weitesten kommt, gewinnt. Jedes Handy rechnet den eigenen Flug, jeder Tipp zählt genau zu seinem Zeitpunkt |
| Kreiselwurf | Alle gegen alle / Duell | Frisbee-Rennen über fünf Bahnen, auf jeder ein Korb, geworfen wird immer von derselben Stelle. Treffer = nächste Bahn, sonst noch ein Wurf; wer zuerst alle fünf Körbe hat, gewinnt, die anderen haben dann noch 6 s. Gerade gezogen wird es ein straffer Schuss, der auch durch die Allee und das Nadelöhr passt; im Bogen gezogen fliegt die Scheibe genau diesen Bogen, doppelt so groß, um Bäume herum. Zehn Arten von Bahnen, je Partie fünf davon: freie Wiese, Bäume, Allee, Nadelöhr, Hecke, Versteck, Strohballen, Wald, laufende Schafe und Ballons, die um den Korb kreisen. Mal hilft nur gerade, mal nur der Bogen, mal der richtige Moment. Punkte zeigen die ersten 8,5 m voraus, die Spur des letzten Wurfs bleibt liegen |
| Schleuderklecks | Alle gegen alle / Duell | Draufsicht auf eine Drehscheibe voller Nägel, alle werfen Farbballons. Halten: der Ballon wächst, der Kreis zeigt das Ziel; loslassen: er fliegt 0,65 s. Er platzt nur auf einem Nagel, sonst „Boing“. Die Scheibe dreht sich weiter, also zielt man vor den Nagel. Zu lange gehalten platzt er in der Hand. Getroffene Nägel versinken, neue kommen woanders; zweimal dreht die Scheibe um, zum Schluss schneller und mit mehr Nägeln. Nach 40 Sekunden gewinnt die größte Farbfläche, und das Bild hängt im Rahmen |
| Rollschuh-Disco | Alle gegen alle / Duell / 2 gegen 2 | Draufsicht auf einen leuchtenden Tanzboden, alle rollen ständig, Finger ziehen = lenken. Draußen zieht man eine Leuchtlinie; zurück auf der eigenen Farbe gehört einem alles, was sie einrahmt, auch fremder Boden. Rollt jemand über die Linie, reißt sie: Die Schleife ist weg, der Boden bleibt. Im Team eine gemeinsame Farbe, und treffen sich zwei draußen, zählen beide Linien zusammen. 60 Sekunden, der größte Boden gewinnt |
| Nimmersatt | Alle gegen alle / Duell | Schlangen gleiten über den Tisch, Finger ziehen = lenken. Streusel machen länger, der Stern zählt 5. Kopf gegen eine andere Schlange: platzen, die Hälfte bleibt als Futter liegen; Kopf gegen Kopf platzt immer nur die kürzere. Getroffen ist man nur, wenn der Kopf sichtbar in den anderen Körper hineinragt, ein roter Ring zeigt die Stelle. Je länger alle zusammen sind, desto größer wird der Tisch (bis zum 1,45-Fachen). Die eigene Schlange folgt dem Daumen sofort (auf dem Handy vorausberechnet). „Flitzen“ macht schneller und kostet Länge. Nach 60 Sekunden gewinnt der Längste |
| Eisstock | Jeder gegen jeden / Duell | Draufsicht, nacheinander vom selben Punkt auf eine Zielscheibe schießen (Schleuder wie beim Minigolf), fremde Steine wegkicken (sie sind schwer und rutschen nach einem Treffer nur ein Stück); lange Bahn, rundherum Bande, hochkant fährt die Kamera mit dem Stein mit; gezählt wird erst am Schluss (5/3/2/1), bei Gleichstand der Stein am nächsten an der Mitte. Zwei Steine pro Person, im Duell drei; ab der zweiten Runde schießt der Führende zuerst und der Letzte zuletzt (der letzte Schuss ist der stärkste). 15 Sekunden pro Schuss |
| Rüber damit! | Jeder gegen jeden (ab 3) | 3D-Szene mit offenen Kisten, in die ständig Teile fallen und sich stapeln. Jeder sammelt eine Form (Würfel, Pyramide, Kugel, Zylinder): eigene Form nach unten herausziehen = Punkt, alles andere nach links/rechts in die Kiste des Nachbarn (nie zum Gegenüber). Wer dem Nachbarn dessen Form gibt, schenkt ihm einen Punkt. An verschüttete Teile kommt man nicht heran, was über den Rand rollt, ist verloren. Nach 60 Sekunden gewinnt, wer die meisten Punkte hat |
| Schatztruhen | Jeder gegen jeden (ab 3) | Eine offene Truhe pro Spieler mit 1 bis 5 Münzen, mal überall gleich viele, mal verschieden. Alle tippen heimlich eine an: Wer allein ist, bekommt die Münzen, sonst knallt die Truhe zu und alle dort gehen leer aus. Fünf Runden, die meisten Münzen gewinnen. Bis zum Aufdecken ist nur zu sehen, wer schon gewählt hat |
| Sternen-Echo | Jeder gegen jeden | Leuchtreihenfolge von Planet, Mond, Stern und Ufo merken |
| Frostjagd | 1 gegen 3 | Fänger friert ein, die anderen tauen sich gegenseitig auf |
| Maulwurf-Jagd | 1 gegen 3 | Maulwürfe tippen ein Loch an, tauchen dort auf und sammeln Konfetti; der Hammer tippt Löcher an, der Schatten warnt kurz vorher; ausweichen geht nur durch Umziehen in ein anderes Loch |
| Kissen-Kanone | 1 gegen 3 | Seitenansicht: Die Kanone schießt tiefe oder hohe Kissen (zwei Knöpfe unten), die anderen springen (rechter Knopf) oder ducken sich (linker Knopf). Das Rohr zielt kurz vorher sichtbar hoch oder tief, das ist für alle in der Reihe dieselbe Vorwarnung. Ein Tipp duckt nur eine knappe halbe Sekunde, dauernd geduckt bleiben geht nicht. Bis zum Schluss werden die Kissen fast doppelt so schnell und kommen dichter; zwei Herzen pro Person |
| Falsche Ente | 1 gegen 3 | Draufsicht auf einen Teich: Einer schwimmt als Ente zwischen lauter echten Enten und will sechs Krümel futtern, nur er sieht, welche er ist. Die anderen tippen eine Ente an und werfen den Kescher (zu dritt je zwei); der Krümel-Zähler der anderen geht vier Sekunden nach, damit er nichts verrät |
| Ochs am Berg | 1 gegen 3 | Knopf halten = laufen, loslassen = stehen; der Ochs dreht sich um oder täuscht nur an (beides fängt gleich an). Wer wackelt, muss zurück zum Start. Einer am Pokal genügt, sonst gewinnt der Ochs nach 40 Sekunden |
| Flipper-Trio | 1 gegen 3 | Jeder im Team hat einen Flipperarm (zu zweit teilen sie sich drei), fünf Sterne müssen leuchten; der Einzelne kippt den Tisch und gewinnt, wenn drei Kugeln weg sind oder die Zeit um ist. Kein Arm hält die Kugel länger als einen Moment fest. Zu langes Kippen sperrt den Tisch kurz |
| Schaschlik | 2 gegen 2 | Zwei Rollen, zwei Bildschirme. Auf der Tafel steht die Bestellung, fünf Zutaten von unten nach oben. Einer steht hinter dem Stand und wischt seinem Partner die Zutaten zu, der Wind (weiße Pfeile) schiebt sie zur Seite. Der andere sieht sie vom Stand auf sich zufliegen, zieht den Spieß darunter und wischt nach oben, sobald der Ring grün wird. Je Zutat 10 Punkte für die richtige Stelle und bis zu 10, wenn sie gerade sitzt. Daneben kostet nur Zeit. Ist ein Spieß voll, bleiben den anderen noch 12 Sekunden. Wer zuschaut, sieht beide Bahnen nebeneinander |
| Sandburg-Schlacht | 2 gegen 2 | Schräg von oben, die eigene Burg unten, die andere oben: Einer wirft Wasserbomben (Finger auf die andere Burg), der andere schützt mit dem Sonnenschirm (Finger ziehen). Was der Schirm trifft, fliegt zurück, jedes Mal schneller und je weiter außen, desto schräger. Die Burgen sind echter Sand: Treffer reißen Krater, steile Kanten rutschen nach. Nach 50 Sekunden gewinnt, wo mehr Burg steht |
| Licht an! | 2 gegen 2 | Dunkler Keller: Einer zieht den Lichtkreis mit dem Finger, der andere läuft und sammelt Sterne, die man nur im Licht sieht; beide Teams suchen im selben Keller. Neue Sterne funkeln einmal kurz auf, auch im Dunkeln, und liegen für beide Läufer etwa gleich weit weg |
| Memory | Duell (1 gegen 1) | Neun Paare liegen verdeckt, abwechselnd zwei Karten aufdecken; ein Paar gehört dir, und du bist gleich noch einmal dran. 7 Sekunden pro Karte. Was unter einer Karte liegt, erfahren die Handys erst beim Aufdecken |
| Hütchenspieler | Duell (1 gegen 1) | Einer mischt drei gleiche Hüte (Hut um Hut antrommeln, auch mit mehreren Fingern, jeder Tipp tauscht, und je schneller man tippt, desto schneller flitzen die Hüte), der andere verfolgt den Stern und zeigt darauf, dann wird gewechselt. Drei Runden, jede schneller; bei Gleichstand höchstens zwei Zusatzrunden |
| Buddel-Duell | Duell (1 gegen 1) | Abwechselnd ein Feld aufgraben, die Zahl im Loch sagt, wie viele Schritte es zum Schatz sind (alle passenden Felder blinken kurz auf). Der andere liest mit; wer zuerst zwei Schätze hat, gewinnt. Zum Überlegen ist Zeit: Erst nach einer Minute ohne Zug ist der andere dran |
| Schaumstoff-Duell | Duell (1 gegen 1) | Seitenansicht auf einem Steg: Stechen schiebt den anderen einen Schritt zurück. Abwehren schiebt nicht, bringt den Angreifer aber ins Taumeln (Zeit für den Gegenstich). Wer abwehrt, ohne dass ein Stich kommt, steht offen da, und ein Treffer zählt doppelt. Aus dem Ausholen heraus abwehren = antäuschen. Zweimal ins Wasser schubsen gewinnt |
| Strandball | Duell (1 gegen 1) | Seitenansicht: Finger ziehen = laufen, geköpft wird von allein, die Stelle am Kopf und der Anlauf bestimmen den Flug. Knopf „Sprung!“ (oder ein zweiter Finger irgendwo): Wer den Ball in der Luft trifft, schmettert ihn flach übers Netz. Der Ring zeigt, wo der Ball landet; mit jedem Kopfball wird er schneller, ein Schmetterball zählt doppelt. Best of 3 (zwei Punkte gewinnen), höchstens 60 Sekunden |

Vorerst aus dem Spiel genommen: Tandem-Tour (Trial-Rennen mit Gas und Bremse). Der Code liegt nur noch in der Git-Geschichte, siehe `godot/LIESMICH.md`.

## Menü und Bericht

- **Pause:** Der Gastgeber (allein: du selbst; mit Fernseher: am Fernseher) findet im Menü oben rechts „Pause für alle“. Dann steht das Spiel für alle, Timer und Bots warten, bis es weitergeht. Läuft gerade ein Minispiel, greift die Pause erst danach.
- **Notiz:** Im Menü oben rechts kann jeder eine Notiz abgeben: Stichworte wie „Lustig“, „Steuerung hakt“, „Unklar“ plus ein paar eigene Worte. Runde und Minispiel stehen automatisch dabei.
- **Bericht:** Jedes Gerät schreibt mit, über viele Partien hinweg: Runden, Ergebnisse, Notizen, Bildrate, Hänger, Fehler und die Verbindung. „Bericht teilen“ verschickt alles als Text.

## Prüfen und bauen

```bash
npm install                                    # nur für die Prüfungen: eigener Vermittler, api/turn.js
GODOT=/pfad/zu/godot godot/test/pruefen.sh     # alles, auch ganze Partien übers Netz und freie Wege auf den Brettern
npm test                                       # nur api/turn.js
```

Ordner: `godot/` das Spiel, `public/` die fertige Webseite (wird gebaut, nichts von Hand ändern), `api/` die Vermittlung, `music/` die Songs.

## Hosting

Gehostet auf Vercel (`vercel.json`). Jeder Push auf den Haupt-Branch wird automatisch veröffentlicht, gebaut wird dort nichts:

- `/`: das Spiel im Browser. Neu bauen mit `godot/werkzeug/webexport.sh`.
- `/download`: Seite zur Android-App. Die App selbst liegt unter GitHub Releases, `/download/StartyParty.apk` und `/download/stand.json` leiten dorthin um (daran merken die Apps auf den Handys, dass es etwas Neues gibt). `/downloade`, `/downloads`, `/app` und `/laden` leiten auf die Seite um.

## Android-App veröffentlichen

Das macht GitHub von allein (`.github/workflows/app.yml`): Kommt eine neue Versionsnummer in den Haupt-Branch, wird die App gebaut, unterschrieben und als Release abgelegt. Bei jedem Pull Request wird sie zur Probe gebaut. Einmalig einrichten unter Settings → Secrets and variables → Actions:

- `SCHLUESSEL`: `startyparty.keystore` als Base64-Text (`base64 -w0 startyparty.keystore`)
- `KENNWORT`: das Kennwort dazu

## Mobile Daten: Vermittlung (TURN) einrichten

Ohne Vermittlung klappt die Verbindung zuverlässig nur im selben WLAN. Die früher mitgelieferten kostenlosen Server von PeerJS gibt es nicht mehr. Einmalig einrichten:

1. Bei [Turnix](https://turnix.io) ein Projekt anlegen und darin ein API-Token erzeugen. Der kostenlose Tarif reicht. Ist sein Datenvolumen aufgebraucht, gibt es bis zum nächsten Zeitraum keine Vermittlung, es entstehen aber keine Kosten.
2. In Vercel beim Projekt unter „Environment Variables“ eintragen: `TURNIX_API_TOKEN`. Für Production und Preview.
3. Neu deployen.

`api/turn.js` holt damit kurzlebige Zugangsdaten für die Handys. Dabei geht die IP-Adresse des Handys an Turnix, damit ein naher Standort gewählt wird. Das Token selbst bleibt auf dem Server und gehört nie ins Repository.
