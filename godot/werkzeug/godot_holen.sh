#!/bin/bash
# Holt Godot und die Vorlage für Android, mit Prüfsumme. Für den Baurechner bei GitHub (.github/workflows/app.yml).
# Aufruf: godot_holen.sh <Ordner>. Danach liegt dort „godot“. Bei einer neuen Godot-Version hier Nummer und Summen ändern (SHA512-SUMS.txt
# neben den Dateien)
set -e
V=4.8; Z=$1; T=$(mktemp -d); trap 'rm -r "$T"' EXIT; mkdir -p "$Z"
holen() {
	curl -fsSL --retry 4 --retry-all-errors -o "$T/$1" "https://github.com/godotengine/godot/releases/download/$V-stable/$1"
	echo "$2  $T/$1" | sha512sum -c --quiet
}
if [ ! -x "$Z/godot" ] || [ ! -f "$Z/vorlagen/android_release.apk" ]; then
	holen Godot_v$V-stable_linux.x86_64.zip 3b56f9fe8f0ea24c9af9ed820d6f7897664aef4aa0fba5fa8cfc2ed6022782bba1a7a1ca69b940e680b0e942b3e154c651db1609c9eb9c96f31f2fad8352193b
	holen Godot_v$V-stable_export_templates.tpz 1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307
	unzip -qjo "$T/Godot_v$V-stable_export_templates.tpz" templates/android_release.apk templates/version.txt -d "$Z/vorlagen"
	unzip -qpo "$T/Godot_v$V-stable_linux.x86_64.zip" > "$Z/godot"; chmod +x "$Z/godot"
fi
mkdir -p ~/.local/share/godot/export_templates; ln -sfn "$(realpath "$Z")/vorlagen" ~/.local/share/godot/export_templates/"$(cat "$Z/vorlagen/version.txt")"
"$Z/godot" --version
