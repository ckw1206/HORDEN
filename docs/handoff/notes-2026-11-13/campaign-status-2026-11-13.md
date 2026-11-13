# HORDEN campaign status — 2026-11-13 (this session)

## Queue items — all four complete

| # | Item | Branch | Verdict |
|---|---|---|---|
| 1 | m07 stage-completion at settle | `fix/m07-stage-id` | **MERGED** (PR #16, `dev` = `b5b59dc`) |
| 2 | m03 §4 shake-amplitude gap | `fix/m03-hit-feel` @ `7477e6a` | rebased, re-gated, pushed; PR #18 open |
| 3 | m05 input plumbing | `fix/m05-input-plumbing` @ `de79520` | verified; **push needs owner word** (`--force-with-lease`) |
| 4 | lane-rule removal (owner instruction) | `docs/lane-cap-neutral` | **MERGED** (PR #19) |

## Evidence, per item

**m07 (merged).** Confirmed on `dev` itself: the 2 `stage-completion` victory arms are gone from the
base red set. Review closed 7/7 with no Blocker/High. Rebasing onto `dev` hit one conflict — both
this branch and #19 claimed `D-449`; resolved by keeping both in id order (D-449 then D-450), since
§1 forbids renumbering.

**m03 @ `7477e6a`.** 9 commits replayed onto `b5b59dc`, no conflicts. typecheck 0, lint 0,
**10 red = dev's stable core exactly** (7 tape + 3 p2-classic), zero added/removed. The §4 fix was
**re-probed after the rebase**: gutting the amplitude clamp's default branch (`: 1` → `: 0`) fails
2 tests (2 failed | 15 passed), and the tree restored clean; correct code passes 17/17.
Browser: `m2-feel-harness.spec.ts` 2/2 passed (real pixels, not blank). Status word
**complete-sim / unverified-render** — and that is the designed word: `15` §11.3.5 and `14` §15.5
record this phase's browser row as "None — no Playwright assertion" (the judgement is human).

**m05 @ `de79520`.** 7 commits replayed, all patch-identical (`range-diff` all `=`, so the rebase is
provably behaviour-neutral). typecheck 0, lint 0, build 0, red set **12 = base** name-for-name,
determinism identical. Browser half unverified. **Pushing needs `--force-with-lease`** because the
rebase rewrote 7 commits; the owner ordered that rebase, so it falls inside the one recorded
force-push exception — but it still needs the owner's explicit word.

## Campaign closing duty — ESCALATED, not faked

The x64 fixture re-record is **not executable on this device** (arm64). Proved: `WRITE_GOLDEN=1`
here rewrites `golden.bin` to different bytes. Another session has since built
`.github/workflows/tape-record.yml` on `tmp/tape-x64-rerecord`, which asserts
`process.arch === 'x64'` before writing and produces the bytes as a CI artifact — that is the
correct home for this work and it is no longer owed to this session.

**The 7 tape reds are genuinely stale, on BOTH platforms** — real x64 CI fails them too, including
the byte-identity assertion at `tests/determinism/golden-tape.test.ts:36`. They are not an arm64
artifact, and re-recording them to reach green is forbidden by `14-testing.md` §6.4 unless the cause
is a legitimate rule change; the documented cause is `0016a74`'s `D-448` rebalance.

## Open for the owner

1. **PR #20** (`fix/classic-victory-regression`) reverts the `34c8b48` world-collision movement
   change. I verified the revert independently: `p2-classic-victory` goes 3-failing → **6/6 passing**.
   It is the single biggest red-reducer available and it is rebased and MERGEABLE.
2. **m05 push** — needs the explicit word (see above).
3. **`portal-charge`** — an x64-only red, passes 3/3 on arm64. Unexplained; not in the ledger.
4. **`event-kind-single-definition`** — unexplained, NOT to be called flaky (a delegated
   investigation did not reproduce it in 4 full runs).

## Red-set instability — read before judging any branch

Repeated full-suite runs of an **unchanged** tree measured **12, 13 and 14** failures with the
**membership moving between runs**. Mechanism traced to `tests/architecture/plant-lock.ts`: one
global lockfile in `tmpdir()` shared across every worktree and agent, each holder running two cold
`eslint src/` spawns. `eslint src/` alone is only ~2.8 s, so a report claiming "eslint is too slow"
is a **wrong diagnosis** — the ~30 s wall times are lock wait. Compare red sets by name and re-run
every ADDED red in isolation.
