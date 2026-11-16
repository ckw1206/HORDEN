#!/bin/sh
# Build the three human player-class models (docs/design/23-model-standard.md section 8).
# usage: tools/models/build.sh <Base Characters [Standard] dir> <Outfits [Standard] dir> <UAL1_Standard.glb> [preview dir]
# Needs Blender 5.x (BLENDER=/path/to/Blender to override the macOS default). The three CC0 packs
# are downloaded from quaternius.com and unzipped by hand; nothing here fetches them.
set -eu
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../public/assets/models/characters"
mkdir -p "$OUT"
for c in warrior archer mage; do
  "$BLENDER" --background --python "$HERE/$c.py" -- --base "$1" --outfits "$2" --ual "$3" \
    --out "$OUT/$c.glb" ${4:+--preview "$4"}
done
