#!/bin/bash
# Prüft alles ohne Bild. Aufruf: GODOT=/pfad/zu/godot test/pruefen.sh
G=${GODOT:-godot}; cd "$(dirname "$0")/.."; T=$(mktemp -d)
$G --headless --path . --import > "$T/import.txt" 2>&1
# Rechenteile mit gedachtem Netz, Kreiselwurf gegen Zahlen aus der Web-Version
for t in hockey ice disc buch; do timeout 90 $G --headless --path . res://test/sims.tscn -- $t > "$T/sim-$t.txt" 2>&1 & done; wait
# Je zwei Programme, die sich über das Netz finden und gegeneinander spielen: Spiel und künstliche Netzqualität
i=0
for k in "hockey 0" "ice 2" "disc 1"; do
	set -- $k; i=$((i + 10))
	(timeout 105 $G --headless --path . -- demo=lan:join:$1:$2 handy=$i-join lo port=$i > "$T/lan-$1-join.txt" 2>&1 & sleep 1
	timeout 105 $G --headless --path . -- demo=lan:host:$1:$2 handy=$i-host lo port=$i > "$T/lan-$1-host.txt" 2>&1; wait) &
done; wait
grep -h "FEHLER\|SCRIPT ERROR\|Hockey,\|Eisscholle,\|Kreiselwurf:\|alles gut\|Ergebnis\|^\[.*Bilder/s\|Weggang\|Sammelbericht" "$T"/*.txt
rm -r "$T"
