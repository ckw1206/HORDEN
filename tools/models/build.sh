#!/bin/sh
# Build the Warrior and Archer models (docs/design/23-model-standard.md section 8). The Mage is
# built by mage_sheet.py and mage_staff.py (D-702).
# usage: tools/models/build.sh <Base Characters [Standard] dir> <Outfits [Standard] dir> <UAL1_Standard.glb> <Medieval Weapons dir> [preview dir]
# The weapons pack (Quaternius Medieval Weapons, CC0) is the folder that holds FBX/. Needs Blender 5.x (BLENDER=/path/to/Blender to override the macOS default). The three CC0 packs
# are downloaded from quaternius.com and unzipped by hand; nothing here fetches them.
set -eu
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../public/assets/models/characters"
mkdir -p "$OUT"
for c in warrior archer; do
  "$BLENDER" --background --python "$HERE/$c.py" -- --base "$1" --outfits "$2" --ual "$3" \
    --weapons "$4" --out "$OUT/$c.glb" ${5:+--preview "$5"}
done
"$BLENDER" --background --python "$HERE/loot.py" -- --weapons "$4" --out "$HERE/../../public/assets/models/loot"
