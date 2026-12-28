#!/bin/bash
# Prüft alles ohne Bild, etwa anderthalb Minuten (so lange dauert die Hockey-Partie in echter Zeit). Aufruf: GODOT=/pfad/zu/godot test/pruefen.sh
# Die Teile mit Code brauchen „npm install“ im Hauptordner. Mit LOGS=<Ordner> bleiben alle Ausgaben liegen
G=${GODOT:-godot}; cd "$(dirname "$0")/.."; T=${LOGS:-$(mktemp -d)}; mkdir -p "$T"; T=$(realpath "$T")
$G --headless --path . --import > "$T/import.txt" 2>&1
# Laden alle Skripte? Rechenteile mit gedachtem Netz, Kreiselwurf und die Bots gegen festgehaltene Zahlen, freie Wege auf den Brettern, Sprüche, Schleifen der Songs
for t in laden hockey ecken ice schlange disc buch bots bretter musik; do timeout 90 $G --headless --path . res://test/sims.tscn -- $t > "$T/sim-$t.txt" 2>&1 & done
# Die übrigen Echtzeit-Spiele: Schritt für Schritt wie festgehalten, und zwei Handys mit gedachtem Netz
for k in 0 1 2 3; do for t in spiele lauf; do timeout 110 $G --headless --path . res://test/sims.tscn -- $t $k/4 > "$T/$t-$k.txt" 2>&1 & done; done
# Spielregeln: festgehaltene Partien nachspielen. Dazu die Vermittlung für mobile Daten (api/turn.js)
for k in 0 1 2; do timeout 60 $G --headless --path . res://test/sims.tscn -- regeln $k 3 > "$T/regeln-$k.txt" 2>&1 & done
(cd .. && npm test > "$T/turn.txt" 2>&1 && echo "Vermittlung: alles gut" || { echo "FEHLER: api/turn.js"; cat "$T/turn.txt"; }) > "$T/vermittlung.txt" &
# Auf jedem Brett eine ganze Partie allein, im Zeitraffer mit Tipps auf die echten Knöpfe
for k in insel:3 torte:4 konfetti:4 torte:3:1:teams; do
	timeout 60 $G --headless --fixed-fps 30 --path . -- demo=partie:x:$k handy=p-${k//:/-} port=90 > "$T/partie-${k//:/-}.txt" 2>&1 &
done
# Mehrere Programme zugleich über das Netz. los <Name> <demo> <weitere Angaben>
los() { local n=$1 d=$2; shift 2; timeout 200 $G --headless --path . -- demo=$d handy=$n "$@" > "$T/$n.txt" 2>&1 & }
B=../node_modules/peer; W="lo peer=127.0.0.1:1"; C="peer=127.0.0.1:9000"
# App erneuern gegen eine kleine Webseite
timeout 160 node test/stand.mjs > /dev/null 2>&1 & SERVER=$!
los aktuell aktualisieren:x stand=http://127.0.0.1:9100/neu/
# Alle Minispiele und Bretter aufbauen: Keine Form darf verkehrt herum sein, sonst sieht man in sie hinein. Jede Kulisse hat Musik
los herum herum:x port=60
# Jedes Minispiel bis hinter das Ergebnis: Die Siegerfanfare kommt einmal und fängt nicht von vorn an
timeout 120 $G --headless --fixed-fps 30 --path . -- demo=fanfare:x handy=fanfare port=95 > "$T/fanfare.txt" 2>&1 &
# Schaschlik mit echten Wischern: Der Wurf kommt dort an, wohin gewischt wurde, und der Stich trifft
timeout 120 $G --headless --fixed-fps 60 --path . -- demo=wisch:x handy=wisch port=99 > "$T/wisch.txt" 2>&1 &
# Ergebnisse, Bonus-Pokal und Siegerehrung mit den längsten Texten und Namen: Nichts darf aus dem Bild ragen
los breit breit:x port=70
# Eine unterbrochene Partie öffnet sich aus jedem Moment wieder
los weiter weiter:x port=100
[ -d $B ] && { timeout 160 node test/vermittler.mjs > "$T/vermittler.txt" 2>&1 & SERVER="$SERVER $!"; sleep 1; }
# Im WLAN: zwei Handys in einem Minispiel (Spiel und künstliche Netzqualität), und ein Fernseher mit zwei Handys durch eine ganze Partie
for r in host join; do los lan-hockey-$r lan:$r:hockey:0 $W port=10; los lan-ice-$r lan:$r:ice:2 $W port=20; done
for r in tv eins zwei; do los runde-wlan-$r runde:$r:insel:2 $W port=30; done
# Per Code über einen eigenen Vermittler, dazu falscher Code, kein Internet und Fortsetzen
if [ -d $B ]; then
	for r in host join; do los code-disc-$r lan:$r:disc:1 $C code=QRST port=40; done
	for r in host eins; do los runde-code-$r runde:$r:konfetti:2 $C code=ABCD port=50; done
	los absage absage:x $C port=80
	# App mitten im Minispiel hart beendet und neu geöffnet, allein und als Gastgeber mit Code
	for r in allein host; do (for w in weg da; do timeout 80 $G --headless --path . -- demo=wieder:x:$r:$w handy=wieder-$r $C code=WEI$([ $r = host ] && echo H || echo A) port=11$([ $r = host ] && echo 0 || echo 5) > "$T/wieder-$r-$w.txt" 2>&1; done) 2> /dev/null & done
fi
wait $(jobs -p | grep -vxF "$(tr ' ' '\n' <<< "$SERVER")"); kill $SERVER 2>/dev/null
for f in "$T"/sim-*.txt "$T"/spiele-*.txt "$T"/lauf-*.txt "$T"/regeln-*.txt; do grep -q "alles gut\|FEHLER" "$f" || echo "FEHLER: $(basename "$f" .txt) wurde nicht fertig"; done
grep -h "FEHLER\|^Regeln:\|SCRIPT ERROR\|Hockey,\|Eisscholle,\|Kreiselwurf:\|alles gut\|Ergebnis\|^\[.*Bilder/s\|Sammelbericht\|^\[absage\|Verbindung w" "$T"/*.txt | cut -c1-300
for k in wlan code; do
	n=$(grep -ho "Ende: .*" "$T"/runde-$k-*.txt 2>/dev/null | sort -u | wc -l)
	[ "$n" = 1 ] && echo "Ganze Partie ($k): alle Geräte zeigen denselben Endstand" || echo "FEHLER: ganze Partie ($k), $n verschiedene Endstände"
done
# Jedes Programm muss bis zum Schluss gekommen sein
for f in "$T"/partie-*.txt "$T"/runde-*.txt "$T"/lan-*.txt "$T"/code-*.txt "$T"/aktuell.txt "$T"/herum.txt "$T"/fanfare.txt "$T"/wisch.txt "$T"/breit.txt "$T"/weiter.txt "$T"/wieder-*-da.txt; do grep -q "alles gut" "$f" || echo "FEHLER: $(basename "$f" .txt) wurde nicht fertig"; done
# Ein Skriptfehler bricht nur die eine Funktion ab, danach steht trotzdem „alles gut“ da
for f in $(grep -l "SCRIPT ERROR" "$T"/*.txt); do echo "FEHLER: Skriptfehler in $(basename "$f" .txt)"; done
[ -n "$LOGS" ] || rm -r "$T"
