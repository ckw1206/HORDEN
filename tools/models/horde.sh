#!/bin/sh
# Finish the eight horde enemy models from tools/models/base/enemies (23 section 8.1).
# usage: tools/models/horde.sh [preview dir] [enemy ids, comma separated]
# Needs Blender 5.x (BLENDER=/path/to/blender to override the macOS default).
set -eu
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
HERE="$(cd "$(dirname "$0")" && pwd)"
"$BLENDER" --background --factory-startup --python-exit-code 1 --python "$HERE/horde.py" -- \
  ${1:+--preview "$1"} ${2:+--only "$2"}
