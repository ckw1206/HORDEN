#!/bin/sh
# Build the boss models (docs/design/23-model-standard.md section 8). usage: tools/models/bosses/build.sh [preview dir]
# Needs Blender 5.x (BLENDER=/path/to/Blender to override the macOS default). No pack is imported.
set -eu
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../../public/assets/models/bosses"
mkdir -p "$OUT"
for b in guardian_rootbeast finalboss_rootheart; do
  "$BLENDER" --background --python "$HERE/$b.py" -- --out "$OUT/$b.glb" ${1:+--preview "$1"}
done
