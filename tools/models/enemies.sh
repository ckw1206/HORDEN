#!/bin/sh
# Build the horde's base files (rig, clips and body) from the source pack into tools/models/base.
# The shipped models are finished from those files by tools/models/horde.sh (23 section 8.1).
# usage: tools/models/enemies.sh <Ultimate Monsters Big/glTF dir> [preview dir] [enemy id]
# The Quaternius Ultimate Monsters packs (CC0) are downloaded from quaternius.com and unzipped by hand;
# nothing here fetches them. Needs Blender 5.x (BLENDER=/path/to/Blender to override the macOS default).
set -eu
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/base/enemies"
mkdir -p "$OUT"
"$BLENDER" --background --python "$HERE/enemies.py" -- --src "$1" --out "$OUT" \
  ${2:+--preview "$2"} ${3:+--only "$3"}
