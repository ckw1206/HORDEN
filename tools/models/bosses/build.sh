#!/bin/sh
# Build the boss models (docs/design/23-model-standard.md section 8). usage: tools/models/bosses/build.sh [preview dir]
# OUT_DIR=<dir> builds elsewhere than the repo. Needs Blender 5.x (BLENDER=/path/to/Blender to override the macOS default). No pack is imported.
set -eu
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${OUT_DIR:-$HERE/../../../public/assets/models/bosses}"
mkdir -p "$OUT"
for b in guardian_rootbeast finalboss_rootheart; do
  "$BLENDER" --background --factory-startup --python-exit-code 1 --python "$HERE/$b.py" -- --out "$OUT/$b.glb" ${1:+--preview "$1"}
done
