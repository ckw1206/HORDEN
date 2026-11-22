#!/usr/bin/env bash
# Classifies a change's files into CI scopes (docs/design/DECISIONS.md D-596).
#
# Input: the changed paths on stdin, one per line (a rename lists both its old and new path).
# Output: `code=true|false` and `balance=true|false`, one per line, for $GITHUB_OUTPUT.
#
#   docs     a path under docs/ or ending in .md. Runs lint and the `unit` project only.
#   balance  a path the slow bot gates (the `gates` vitest project) can depend on. Runs everything.
#   code     any other path. Runs everything except the `gates` project.
#
# An empty list is an unknown diff, so it runs everything. Balance is the deterministic core and
# whatever the bot runs read: every src/ directory except the presentation layers (src/ui,
# src/render, src/services/audio), the test harness and setup, the gate files, the config and
# dependency files, and the CI workflow and this classifier.
set -euo pipefail

docs='^docs/|\.md$'
balance='^src/|^tests/(harness|headless|setup)/|^tests/unit/app/p15-gate-bot\.test\.ts$|^vitest[^/]*\.config\.ts$|^(package\.json|pnpm-lock\.yaml|tsconfig\.json)$|^\.github/workflows/ci\.yml$|^tools/ci/'
presentation='^src/(ui|render|services/audio)/'

code=false
gates=false
seen=false
while IFS= read -r path || [ -n "$path" ]; do
  [ -n "$path" ] || continue
  seen=true
  if [[ $path =~ $docs ]]; then
    continue
  fi
  code=true
  if [[ $path =~ $balance ]] && ! [[ $path =~ $presentation ]]; then
    gates=true
  fi
done

if [ "$seen" = false ]; then
  code=true
  gates=true
fi
echo "code=$code"
echo "balance=$gates"
