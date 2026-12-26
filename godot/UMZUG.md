# Umzug von StartyParty nach Godot

Beschlossen am 25.12.2026, nachdem Luft-Hockey, Eisscholle und Kreiselwurf auf zwei Handys über WLAN „direkt“ waren. Alle fünf Schritte sind fertig. Die alte Web-Version ist seit dem 26.12.2026 gelöscht. Ihr letzter Stand liegt in der Git-Geschichte: `git show 76cc8ab:src/…` oder `git checkout 76cc8ab`. Dort sind auch die Tandem-Tour (`src/minigames/`, vorerst aus dem Spiel genommen) und der Code, aus dem die 3D-Inseln entstanden.

## Welches Gerät wie mitspielt

| Gerät | Wie | Rolle |
|---|---|---|
| Android-Handy | App (APK) von `/download`, der Hauptweg | eröffnet oder kommt dazu |
| iPhone | Browser, Godot-Webexport auf Vercel | kommt dazu |
| Fernseher, Fire TV | Browser, Godot-Webexport auf Vercel | nur Gastgeber und Spielbrett, die Handys kommen dazu |

- Partie per Code (`raum.gd`): direkte Verbindung (WebRTC) zwischen App und Browsern, der PeerJS-Dienst reicht nur die Adressen weiter. In beide Richtungen geprüft.
- Ohne Internet eröffnet die App die Partie nur im WLAN oder Hotspot (ENet), dann ohne Browser.
- Der Fernseher zählt nicht als Mitspieler, er zeigt nur das Brett und schaut bei den Minispielen zu.
- Noch offen: Läuft das Bild auf dem Fire TV flüssig genug?

## Reihenfolge

1. Partie per Code zwischen App und Browser (fertig; in Probe 9 noch vom öffentlichen Vermittler abgewiesen, ab Probe 10 richtig)
2. Regeln (Ablauf, Bretter, Bots, Bonuspokal) nach GDScript (fertig, `regeln/`). Gleicher Startwert, gleiche Partie wie in der Web-Version, „Bereit“ hat eigene Tests.
3. Partie übers Netz (jeder bekommt nur `Partie.visible_to()`), Brett, Figuren, Würfeln, Laden, Schummelhummel, Mister Konfetti, Warteraum (fertig, Probe 10)
4. Alle 37 Minispiele (fertig, Version 11), mit denselben Bots und derselben Wertung wie in der Web-Version.
5. Webexport löst die Web-Version auf der bisherigen Adresse ab (fertig). `/probe/` leitet auf die Hauptadresse um.

## Nicht übernommen

- QR-Code in der App scannen: Die Kamera-App des Handys öffnet den Link, in der App tippt man den Code ein.
- Spiel-Logs als JSON: Dafür gibt es den Bericht („Alles teilen“).

## Wünsche für später

- Würfeln als kleines Spiel für sich, nach Ronnys Testrunde: Wer dran ist, sieht einen Filztisch von oben und wirft den Würfel mit dem Finger. Entschieden: Es bleibt Zufall, aber der Wurf macht einen Unterschied, ähnlich wie bei Mario Party. Kräftig geworfen rollt er weiter und zeigt eher hohe Zahlen, nur kurz angestupst eher niedrige. Niemand schafft jedes Mal eine Sechs, und eine Eins kommt auch nach dem besten Wurf noch vor. Wie stark, wird beim Bauen festgelegt; das Ergebnis würfelt weiter der Gastgeber
- Großer Würfel als neuer Gegenstand, das Gegenstück zum Mini-Würfel (1 bis 3): Wurf von 4 bis 6 (so entschieden)
- Neue Bretter: Ronny hat Ideen dafür. Erst dran, wenn die drei Bretter und alle Minispiele nach der Testrunde sitzen
- Kreiselwurf: mehr und verschiedene Hindernisse
