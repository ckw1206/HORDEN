#!/usr/bin/env bash
# M0 -> M1 handoff watcher.
#
# Contract: docs/plans/M0-to-M1-handoff-contract.md
#
# Fires only when ALL hold, in one atomic observation:
#   1. docs/plans/M0-handoff.md exists
#   2. line 1 is exactly `HANDOFF-COMPLETE: M0`
#   3. the last non-blank line is exactly `END-OF-HANDOFF: M0`
#   4. the file's SHA-256 is unchanged across two consecutive polls (body stopped growing)
#
# On firing it writes docs/plans/M0-handoff.ready.sha256 and exits 0.
# It NEVER writes M0's artifact and never edits the repo.
#
# Usage: tools/watch-m0-handoff.sh [poll_seconds] [max_seconds]

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HANDOFF="$ROOT/docs/plans/M0-handoff.md"
READY="$ROOT/docs/plans/M0-handoff.ready.sha256"

POLL="${1:-5}"
MAX="${2:-86400}"

HEADER='HANDOFF-COMPLETE: M0'
TRAILER='END-OF-HANDOFF: M0'

say() { printf '[watch %s] %s\n' "$(date '+%H:%M:%S')" "$*"; }

# sha256 of a file, portable across macOS (shasum) and Linux (sha256sum)
hash_file() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    sha256sum "$1" | awk '{print $1}'
  fi
}

# last non-blank line, with CR stripped
last_nonblank() {
  # shellcheck disable=SC2016
  awk '{ sub(/\r$/, ""); if ($0 ~ /[^[:space:]]/) last = $0 } END { print last }' "$1"
}

check() {
  # returns 0 and prints "<sha>" when the signal is complete; 1 otherwise
  [ -f "$HANDOFF" ] || return 1

  local first last sha
  first="$(head -n 1 "$HANDOFF" | tr -d '\r')"
  last="$(last_nonblank "$HANDOFF")"

  [ "$first" = "$HEADER" ] || { printf 'first-line-bad'; return 1; }
  [ "$last" = "$TRAILER" ] || { printf 'trailer-bad(%s)' "$last"; return 1; }

  sha="$(hash_file "$HANDOFF")"
  printf '%s' "$sha"
  return 0
}

say "watching $HANDOFF (poll ${POLL}s, timeout ${MAX}s)"
say "signal: line1 == '$HEADER' AND last-non-blank == '$TRAILER' AND sha stable across 2 polls"

prev_sha=""
elapsed=0
while [ "$elapsed" -lt "$MAX" ]; do
  out="$(check)" && {
    sha="$out"
    if [ -n "$prev_sha" ] && [ "$sha" = "$prev_sha" ]; then
      bytes=$(wc -c < "$HANDOFF" | tr -d ' ')
      lines=$(wc -l < "$HANDOFF" | tr -d ' ')
      mtime=$(date -r "$HANDOFF" '+%Y-%m-%dT%H:%M:%S%z' 2>/dev/null || echo 'unknown')
      printf '%s\n' "$sha" > "$READY"
      say "SIGNAL COMPLETE"
      say "  path   : $HANDOFF"
      say "  sha256 : $sha"
      say "  bytes  : $bytes   lines: $lines"
      say "  mtime  : $mtime"
      say "  wrote  : $READY"
      exit 0
    fi
    [ -z "$prev_sha" ] && say "markers present, awaiting a stable second observation (sha ${sha:0:12}…)"
    prev_sha="$sha"
  } || {
    case "$out" in
      first-line-bad) prev_sha="" ;;   # file being rewritten; forget prior hash
      trailer-bad*)   : ;;
    esac
    [ -n "$prev_sha" ] && say "body changed or signal withdrawn (${out}); resetting stability"
    prev_sha=""
  }

  sleep "$POLL"
  elapsed=$((elapsed + POLL))
done

say "TIMEOUT after ${MAX}s with no complete signal"
exit 2