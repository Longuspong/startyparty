#!/bin/bash
# Baut die Android-App und legt sie mit der Seite /download nach public/download. Ohne <ziel.apk> nur dorthin. Aufruf: GODOT=… SDK=<Android-SDK mit build-tools 36.1.0 und cmdline-tools/latest, platform-tools und platforms/android-36> SCHLUESSEL=<startyparty.keystore> KENNWORT=… godot/werkzeug/app.sh [ziel.apk]
# Nur mit demselben Schlüssel lässt sich eine neue Fassung über die alte installieren. Er liegt bei Ronny und gehört nicht ins Repo.
# Vorher in export_presets.cfg version/code und version/name und in project.godot config/version hochzählen: Nur dann merken die Apps auf
# den Handys, dass es etwas Neues gibt (aktuell.gd). Was neu ist, steht in werkzeug/web/neu.txt
set -e
G=${GODOT:-godot}; Z=$(realpath -m "${1:-$(mktemp -d)/StartyParty.apk}"); cd "$(dirname "$0")/.."
E=$(ls ~/.config/godot/editor_settings-4*.tres | tail -1); J=$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")
sed -i '/^export\/android\/\(java_sdk_path\|android_sdk_path\) /d' "$E"
printf 'export/android/java_sdk_path = "%s"\nexport/android/android_sdk_path = "%s"\n' "$J" "$(realpath "$SDK")" >> "$E"
export GODOT_ANDROID_KEYSTORE_RELEASE_PATH=$(realpath "$SCHLUESSEL") GODOT_ANDROID_KEYSTORE_RELEASE_USER=startyparty GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD=$KENNWORT
$G --headless --path . --import > /dev/null 2>&1
$G --headless --path . --export-release Android "$Z" 2>&1 | grep -A2 "ERROR" || true
"$SDK"/build-tools/*/apksigner verify --print-certs "$Z" | grep "SHA-256\|DN"; ls -la "$Z"
node werkzeug/download.mjs "$Z"
