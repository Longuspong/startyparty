# Umzug von StartyParty nach Godot

Beschlossen am 25.12.2026, nachdem Luft-Hockey, Eisscholle und Kreiselwurf auf zwei Handys über WLAN „direkt“ waren. Alle fünf Schritte sind fertig. Die alte Web-Version (`src/`) bleibt unter `/alt/` spielbar, bis Ronny sie nicht mehr braucht.

## Welches Gerät wie mitspielt

| Gerät | Wie | Rolle |
|---|---|---|
| Android-Handy | App (APK), der Hauptweg | eröffnet oder kommt dazu |
| iPhone | Browser, Godot-Webexport auf Vercel | kommt dazu |
| Fernseher, Fire TV | Browser, Godot-Webexport auf Vercel | nur Gastgeber und Spielbrett, die Handys kommen dazu |

- Partie per Code (`raum.gd`): direkte Verbindung (WebRTC) zwischen App und Browsern, der PeerJS-Dienst reicht nur die Adressen weiter. In beide Richtungen geprüft.
- Ohne Internet eröffnet die App die Partie nur im WLAN oder Hotspot (ENet), dann ohne Browser.
- Der Fernseher zählt nicht als Mitspieler, er zeigt nur das Brett und schaut bei den Minispielen zu.
- Noch offen: Läuft das Bild auf dem Fire TV flüssig genug?

## Reihenfolge

1. Partie per Code zwischen App und Browser (fertig; in Probe 9 noch vom öffentlichen Vermittler abgewiesen, ab Probe 10 richtig)
2. Regeln: `src/core` (Ablauf, Bretter, Bots, Bonuspokal) nach GDScript (fertig, `regeln/`). Gleicher Startwert, gleiche Partie wie in der Web-Version, „Bereit“ hat eigene Tests.
3. Partie übers Netz (jeder bekommt nur `Partie.visible_to()`), Brett, Figuren, Würfeln, Laden, Schummelhummel, Mister Konfetti, Warteraum (fertig, Probe 10)
4. Alle 39 Minispiele (fertig, Version 11). Alle Spiele haben dieselben Bots und dieselbe Wertung wie die Web-Version, Abweichungen meldet `test/pruefen.sh`.
5. Webexport löst die Web-Version auf der bisherigen Adresse ab (fertig). Die alte liegt unter `/alt/`, `/probe/` leitet auf die Hauptadresse um.

## Nicht übernommen

- QR-Code in der App scannen: Die Kamera-App des Handys öffnet den Link, in der App tippt man den Code ein.
- Spiel-Logs als JSON: Dafür gibt es den Bericht („Alles teilen“).

## Wünsche für später

- Kreiselwurf: Flugvorschau etwas länger, die Drehung lässt nach, wenn man zu lange zielt, mehr und verschiedene Hindernisse
