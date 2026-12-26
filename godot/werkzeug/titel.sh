#!/bin/bash
# Titelbilder der Minispiele neu aufnehmen (Regelseite, Hut, Bonus-Pokal). Ohne Angabe alle, sonst nur die genannten:
#   GODOT=/pfad/zu/godot werkzeug/titel.sh paint tug
# Moment und Ausschnitt stehen in test/demo.gd bei TITEL. Braucht einen Bildschirm oder xvfb-run.
cd "$(dirname "$0")/.." || exit 1
GODOT=${GODOT:-godot}
OUT=${OUT:-$PWD/art/bild}
[ $# -gt 0 ] || set -- $(grep -o '"id": *"[a-z]*"' regeln/spiele.json | cut -d'"' -f4)
DO=()
[ -n "$DISPLAY" ] || DO=(xvfb-run -a -s "-screen 0 2200x1400x24")
bad=0
for g in "$@"; do
	log=$(mktemp)
	# Mit Fenster beendet sich Godot nach dem Bild nicht immer von selbst
	setsid "${DO[@]}" "$GODOT" --path . --resolution 2160x1308 --fixed-fps 30 -- "demo=titel:$OUT:$g" "handy=titel-$g" "port=$((20000 + RANDOM % 9000))" >"$log" 2>&1 &
	p=$!
	for _ in $(seq 600); do
		kill -0 $p 2>/dev/null || break
		grep -q "titel: alles gut" "$log" && break
		sleep 0.2
	done
	if grep -q "titel: alles gut" "$log"; then
		echo "$g: neu"
	else
		echo "$g: FEHLER"
		grep -A2 "SCRIPT ERROR" "$log" | head -6
		bad=1
	fi
	kill -- -$p 2>/dev/null
	wait $p 2>/dev/null
	rm -f "$log"
done
"$GODOT" --headless --path . --import >/dev/null 2>&1
exit $bad
