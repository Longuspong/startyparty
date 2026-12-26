#!/bin/bash
# Baut das Spiel für den Browser und legt es auf die Hauptadresse (public/), dazu die Seite /download. Aufruf: GODOT=/pfad/zu/godot godot/werkzeug/webexport.sh
# index.wasm und index.js ändern sich nur mit einer neuen Godot-Version
set -e
G=${GODOT:-godot}; cd "$(dirname "$0")/.."; T=$(mktemp -d); trap 'rm -r "$T"' EXIT
$G --headless --path . --import > /dev/null 2>&1
$G --headless --path . --export-release Web "$T/index.html" > "$T/log.txt" 2>&1 || { cat "$T/log.txt"; exit 1; }
! grep "SCRIPT ERROR\|^ERROR" "$T/log.txt"
mkdir -p ../public/ton
for f in index.html index.js index.wasm index.pck index.audio.worklet.js index.audio.position.worklet.js; do cmp -s "$T/$f" ../public/$f || { cp "$T/$f" ../public/; echo "neu: $f"; }; done
cp -u ton/*.mp3 ../public/ton/
node werkzeug/download.mjs
