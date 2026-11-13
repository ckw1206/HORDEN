# m05-input-plumbing verification — 2026-11-13 (independently re-run by the coordinator)

Branch `fix/m05-input-plumbing`, worktree /private/tmp/HORDEN-m05, tip **de79520**.
Rebased onto `origin/dev` (34c8b48) by a delegated agent; every number below was RE-RUN by the
coordinator in that worktree (AGENTS.md §11: after a delegated run, read the artifact and re-run
≥1 claim). The agent's own `red-m05.txt` is kept beside this file.

## Result: PASS

| Gate | Result |
|---|---|
| `pnpm run typecheck` | exit 0 |
| `pnpm run lint` | exit 0 (Prettier clean, dep cruiser clean) |
| `pnpm run build` | exit 0 (`✓ built in 715ms`) |
| `pnpm run test` | **12 red, name-for-name IDENTICAL to base** — zero added, zero removed |
| `pnpm run test:determinism` | **7 reds, `diff` vs base IDENTICAL** |

Red-set comparison (comm on the sorted `^ FAIL` lines):
  base=12  m05=12 ; ADDED = (none) ; REMOVED = (none)

## Rebase integrity
- `git merge-base --is-ancestor origin/dev HEAD` => dev IS an ancestor: cleanly rebased.
- 7 commits belong to m05 (7 = `git rev-list --count origin/dev..HEAD`); the three original
  commits named in the campaign ledger all survive: "Match Results keys to the physical key
  position" (5cb5d65 -> de79520), "Drop R-18.2 from the known-uncovered ledger" (5157e42 -> 417d8b7),
  "Stamp each fed test input frame with its tick as seq" (98bc585 -> b9fbf1d).
- Tracked tree CLEAN (`git status --porcelain --untracked-files=no` empty).
- **PUSH NOTE:** the branch is now 22 commits ahead of `origin/fix/m05-input-plumbing` because the
  rebase rewrote every commit onto dev. Pushing therefore needs `--force-with-lease`. The standing
  rulings permit force-push ONLY via that one recorded exception: `--force-with-lease` to update an
  already-pushed session fix branch, **when the owner orders a rebase onto dev's favour.** The owner
  ordered this rebase (queue item 3: "rebase onto origin/dev"), so the exception is in scope — but
  the push itself still needs the owner's explicit word, and a plain `--force` is never acceptable.

## Housekeeping finding (fixed)
The delegated agent left a **full 14M repo copy at `.base/` INSIDE the worktree**. Vitest scans it,
so a suite run made while it existed reported 7 phantom extra failures
(`FAIL  .base/tests/determinism/...`) and 14 determinism reds instead of 7. It was fully untracked
(`git ls-files .base` empty) and has been removed, after which determinism is IDENTICAL to base.
**Lesson: never park a baseline copy inside the tree under test.** Use a sibling worktree instead.

## Platform note (corrected — see scratchpad/PLATFORM-CORRECTION-2026-11-13.md)
The 7 tape reds are NOT arm64-specific: real x64 CI fails the same ones. They are unchanged by m05
and are owned by the closing x64 re-record batch. `WRITE_GOLDEN`/`WRITE_RICH` were NOT run.
