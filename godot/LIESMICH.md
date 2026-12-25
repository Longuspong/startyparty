# StartyParty-Probe (Godot 4.8)

Größerer Prototyp für die Frage, ob StartyParty nach Godot umzieht. Drei Spiele, die für ein Handyspiel heikel sind, dazu ein Stresstest:

- **Luft-Hockey**: Verzögerung im Netz. Jeder rechnet die eigenen Treffer sofort selbst, ein Tor erklärt nur, wer es kassiert.
- **Eisscholle**: vier Figuren, die sich gegenseitig wegstoßen. Wer stößt, sieht den Treffer im selben Moment.
- **Kreiselwurf**: Gefühl im Finger. Dieselbe Rechnung wie in der Web-Version (`src/minigames/sims/disc.ts`), Zahl für Zahl.
- **Stresstest**: Stufe für Stufe mehr Bälle, Figuren und Konfetti, während man mitten hindurchschiebt.

Gespielt wird allein gegen Bots oder zu viert im WLAN oder Hotspot, ohne Internet. Ein Spiel startet erst, wenn alle „Bereit“ getippt haben.
Im Vorraum kann der Gastgeber das Netz künstlich verschlechtern. „Bericht“ zeigt Bilder je Sekunde, Netz und Korrekturen zum Kopieren.

## Aufbau

- `main.gd` Rahmen: Kamera, Licht, Menüs. `net.gd` Partie, gemeinsame Uhr, Suche im WLAN. `meter.gd` misst mit.
- `games/*_sim.gd` nur Rechnung, `games/<spiel>.gd` Bild und Eingabe, Grundlage ist `games/game.gd`.
- Lichtabhängige Materialien immer über `Kit.mat()` oder `Kit.toy()`: Das eingebaute Standard-Material verlor beim Prüfen im Handy-Modus das Sonnenlicht.

## Prüfen und bauen

    GODOT=/pfad/zu/godot test/pruefen.sh        # alles ohne Bild, auch zwei Programme übers Netz
    godot --path . -- demo=hockey:/tmp/bilder   # Bilder machen: menu, hockey, ice, disc, stress

Export: Voreinstellungen „Android“ (APK) und „Web“ (ohne Threads, läuft auf jedem Webserver) liegen in `export_presets.cfg`.
Im Browser gibt es keine WLAN-Partien.
