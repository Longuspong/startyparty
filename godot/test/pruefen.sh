#!/bin/bash
# Prüft alles ohne Bild. Aufruf: GODOT=/pfad/zu/godot test/pruefen.sh
G=${GODOT:-godot}; cd "$(dirname "$0")/.."; T=$(mktemp -d)
$G --headless --path . --import > "$T/import.txt" 2>&1
# Rechenteile mit gedachtem Netz, Kreiselwurf gegen Zahlen aus der Web-Version
for t in hockey ice disc buch; do timeout 90 $G --headless --path . res://test/sims.tscn -- $t > "$T/sim-$t.txt" 2>&1 & done
# Spielregeln: dieselben Partien wie in der Web-Version, und passen die Daten noch zu ihr?
for k in 0 1 2; do timeout 60 $G --headless --path . res://test/sims.tscn -- regeln $k 3 > "$T/regeln-$k.txt" 2>&1 & done
[ -d ../node_modules ] && (cd .. && node godot/test/partien.mjs --pruefen > "$T/regeldaten.txt" 2>&1) & wait
# Je zwei Programme, die sich über das Netz finden und gegeneinander spielen: Spiel und künstliche Netzqualität
i=0
for k in "hockey 0" "ice 2" "disc 1"; do
	set -- $k; i=$((i + 10))
	(timeout 105 $G --headless --path . -- demo=lan:join:$1:$2 handy=$i-join lo port=$i > "$T/lan-$1-join.txt" 2>&1 & sleep 1
	timeout 105 $G --headless --path . -- demo=lan:host:$1:$2 handy=$i-host lo port=$i > "$T/lan-$1-host.txt" 2>&1; wait) &
done
# Partie per Code über einen eigenen Vermittler (braucht „npm install“ im Hauptordner), dazu falscher Code und kein Internet
B=../node_modules/.bin/peerjs
if [ -x $B ]; then
	timeout 60 $B --port 9000 --host 127.0.0.1 --path / > /dev/null 2>&1 & sleep 1
	timeout 55 $G --headless --path . -- demo=lan:join:ice:0 code=QRST peer=127.0.0.1:9000 handy=c-join port=70 > "$T/code-join.txt" 2>&1 &
	timeout 55 $G --headless --path . -- demo=lan:host:ice:0 code=QRST peer=127.0.0.1:9000 handy=c-host port=70 > "$T/code-host.txt" 2>&1 &
	timeout 55 $G --headless --path . -- demo=absage:x handy=c-ab port=80 > "$T/code-ab.txt" 2>&1 &
fi
wait
grep -h "FEHLER\|^Regeln:\|SCRIPT ERROR\|Hockey,\|Eisscholle,\|Kreiselwurf:\|alles gut\|Ergebnis\|^\[.*Bilder/s\|Weggang\|Sammelbericht\|^\[absage" "$T"/*.txt
rm -r "$T"
