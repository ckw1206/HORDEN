# m05 delegated report — coordinator's verification of record (2026-11-13)

The delegated agent (`m05-regate`) returned a report. Per AGENTS.md §11 I read the artifact it names
and re-ran its claims. Verdict: **the report is correct, and it corrects two of my own statements.**

## Verified claims (re-run by me, not accepted on the agent's word)

| Claim | My check | Result |
|---|---|---|
| Rebase clean, no conflicts | `git merge-base --is-ancestor origin/dev HEAD` | dev IS ancestor; 7 commits ahead |
| Tree clean | `git status --porcelain --untracked-files=no` | empty |
| 0 ADDED / 0 REMOVED vs base | `comm` on sorted `^ FAIL` lines | 12 = 12, both diffs empty |
| Base red set is the known 12 | `diff` of the agent's `red-base-12.txt` against my independently measured base | **IDENTICAL, name-for-name** |
| Rebase is behaviour-neutral | agent's `range-diff` all `=` (patch-ids unchanged) | corroborates; no conflict resolutions existed |

The agent's base red set matching my independently measured one — via a different method — is the
strongest available corroboration that the base is 12 on this platform.

## Two corrections to MY earlier statements

1. **"red-m05.txt is 0 bytes" was WRONG.** The file is 2186 bytes, 12 lines, written 11:16. My read
   was at ~11:13, *before* the agent wrote it, and I reported a not-yet-written file as an empty
   one. I then pressed the agent on it. Its pushback was justified. Lesson: an absent artifact and
   an empty artifact are different findings, and a read that precedes a write proves nothing.
2. **The `.base` directory was not left behind carelessly.** It was a nested worktree the agent
   created *inside its own write scope* to measure the base. It was deleted mid-run by a concurrent
   writer (see below), which stalled its first base run. The agent then `git worktree prune`d and
   re-measured at `.baserun`. My earlier framing of this as agent sloppiness was unfair; the real
   defect is the shared-directory convention, not the agent. My P3 proposal (never park a scratch
   tree inside the tree under test) still stands on its own merits, but it was not this agent's fault.

## The real process defect: /private/tmp/HORDEN is contested

`git reflog` in the main worktree shows the CI session iterating there:
  34c8b48 checkout dev -> fix/ci-gate-honesty -> tmp/diag-outputs
and committing TEMPORARY diagnostic commits (`TEMP diag: trigger on push instead of dispatch`,
`TEMP diag: does a job output propagate when the producer fails`) on the `tmp/diag-outputs` branch.

Consequences, both observed:
- The m05 agent saw `/private/tmp/HORDEN` change branch twice while it worked.
- Its nested worktree under `/private/tmp/HORDEN-m05` was pruned out from under it mid-run.

**Recommendation:** give every lane its own top-level worktree path and never measure a base inside
another lane's directory. `.base` was inside `/private/tmp/HORDEN-m05`, which is m05's own scope, so
the deletion came from something scanning that parent — the same class of hazard as the phantom
`.base` test-collection problem I hit earlier. Both are covered by proposal P3's stronger form:
**scratch copies live in a sibling directory or a second worktree, never nested.**

## Open items this raises (already on my list, now with owners)

1. The 7 tape reds are genuine stale fixtures, red on BOTH platforms. They are **not** a re-record
   chore: `14-testing.md` §6 says a rule change is the only legitimate cause, so the owner must rule
   on whether `34c8b48`'s enemy-movement change was deliberate. **Owner decision, outstanding.**
2. m05's browser half is **unverified** — the agent did not run `test:browser`, and m05 adds browser
   probes (`4b12d5b`). Charter §6.6.3: not push-eligible on a headless pass alone. Playwright DOES
   work on this device, so this is closable here.
3. `tests/unit/movement/portal-charge.test.ts` is an x64-only red absent from the campaign ledger,
   passing 3/3 on arm64. Unexplained. Out of m05's scope; needs an owner/ledger decision.
4. m05 requires `--force-with-lease` to push (rebase rewrote 7 commits). Inside the one recorded
   exception since the owner ordered the rebase; still needs the owner's explicit word.
