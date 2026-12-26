#!/bin/bash
# Baut und unterschreibt die Android-App. Neben <ziel.apk> legt es stand.json (daran merken die Apps auf den Handys, dass es etwas Neues
# gibt, aktuell.gd) und neues.md (Text fürs Release). Veröffentlicht wird von allein beim Zusammenführen: .github/workflows/app.yml
# Aufruf zum Ausprobieren: GODOT=… SDK=<Android-SDK mit build-tools, cmdline-tools/latest, platform-tools und platforms/android-36> SCHLUESSEL=<startyparty.keystore> KENNWORT=… godot/werkzeug/app.sh <ziel.apk>
# Vorher in export_presets.cfg version/code und version/name und in project.godot config/version hochzählen, Neues in werkzeug/web/neu.txt
# schreiben. Nur mit demselben Schlüssel lässt sich eine neue Fassung über die alte installieren. Weder er noch die App gehören ins Repo.
set -e
G=${GODOT:-godot}; G=$(realpath "$(command -v "$G")"); Z=$(realpath -m "${1:?Wohin? app.sh <ziel.apk>}"); mkdir -p "$(dirname "$Z")"; rm -f "$Z"; cd "$(dirname "$0")/.."
E=~/.config/godot/editor_settings-$("$G" --version | cut -d. -f1,2).tres; J=$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")
mkdir -p ~/.config/godot; [ -f "$E" ] || printf '[gd_resource type="EditorSettings" format=3]\n\n[resource]\n' > "$E"
sed -i '/^export\/android\/\(java_sdk_path\|android_sdk_path\) /d' "$E"
printf 'export/android/java_sdk_path = "%s"\nexport/android/android_sdk_path = "%s"\n' "$J" "$(realpath "$SDK")" >> "$E"
export GODOT_ANDROID_KEYSTORE_RELEASE_PATH=$(realpath "$SCHLUESSEL") GODOT_ANDROID_KEYSTORE_RELEASE_USER=startyparty GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD=$KENNWORT
"$G" --headless --path . --import > /dev/null 2>&1
"$G" --headless --path . --export-release Android "$Z" 2>&1 | grep -A2 "ERROR" || true
[ -f "$Z" ] || { echo "FEHLER: keine App entstanden"; exit 1; }
# Mit einem anderen Schlüssel ließe sich die App nicht über die alte installieren (PROBE=1: nur sehen, ob sie sich bauen lässt)
"$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)/apksigner" verify --print-certs "$Z" | grep -q "SHA-256 digest: bd1d0b360a38b232a4ce23fde8dcd30aa3505584b3cfc97b4074b82a797fbabc" || [ -n "$PROBE" ] || { rm "$Z"; echo "FEHLER: nicht der Schlüssel von StartyParty"; exit 1; }
node werkzeug/stand.mjs "$Z"
