#!/bin/sh
# Build the eight horde enemy models (docs/design/23-model-standard.md section 8).
# usage: tools/models/enemies.sh <Ultimate Monsters Big/glTF dir> [preview dir] [enemy id]
# The Quaternius Ultimate Monsters packs (CC0) are downloaded from quaternius.com and unzipped by hand;
# nothing here fetches them. Needs Blender 5.x (BLENDER=/path/to/Blender to override the macOS default).
set -eu
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../public/assets/models/enemies"
mkdir -p "$OUT"
"$BLENDER" --background --python "$HERE/enemies.py" -- --src "$1" --out "$OUT" \
  ${2:+--preview "$2"} ${3:+--only "$3"}
