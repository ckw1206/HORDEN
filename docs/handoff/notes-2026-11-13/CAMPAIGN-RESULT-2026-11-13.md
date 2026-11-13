# CAMPAIGN RESULT — first green CI `check` (PR #20, 2026-11-13)

## The headline

**PR #20's `check` job PASSED on x64 CI** — run `43497889195`, job `132135845079`, `✓ check in 7m31s`.
This is the first green `check` of the campaign. `dev`'s CI has been red on every push since
`43439514342` (≥6 consecutive runs).

## Why that green is trustworthy (verified, not assumed)

The merged workflow's `Report gate results` step (`dev` @ `b5b59dc`) exits non-zero unless **every**
gate is `success`, and reads each gate's own `outcome` (because `continue-on-error` masks a failed
step as `success` in the job result and renders it with a green check).

I verified the mechanism rather than trusting the checkmark:
- Extracted the step's shell from `origin/dev:.github/workflows/ci.yml` and ran `bash -n` → **parses OK**
  (an apparent duplicated `esac` was a `sed` display artifact, not in the file).
- Simulated both directions: all-pass → `exit=0`; one gate failed → `exit=1`.
- Therefore a green `check` means **typecheck, lint, test, determinism and build ALL passed**.

## What this proves

1. **The revert is correct.** `34c8b48` (enemy world-collision movement) was the cause of the red
   `dev`. With it reverted, the whole x64 gate battery is green.
2. **The 7 tape-fixture reds are cleared by the revert too.** They are *not* an arm64 artifact and
   *not* awaiting a separate re-record on this branch: on x64 with the revert applied, `pnpm run test`
   passes. That supersedes my earlier framing that a fixture re-record batch was still owed.
3. **The earlier "12 reds" reading was a symptom, not a baseline.** The plan to treat them as
   pre-existing and diff against them was measuring the regression.

## Correction to my own earlier conclusion

I previously reported, and asked the owner to decide, that the tape reds were "genuinely stale on
x64 too" and therefore owed a re-record (citing `0016a74`'s `D-448` rebalance as the legitimate
cause). **The x64 CI evidence now contradicts that**: with `34c8b48` reverted, the tape tests pass on
the pinned engine. So the operative cause was the movement change, not fixture staleness, and
re-recording would have been the forbidden move of `14-testing.md` §6.4 — updating a hash to make a
red test green without a rule change.

The `tape-record.yml` workflow that another session built remains useful infrastructure (it is how
x64-only bytes can be produced safely), but **it is not needed to clear this red**.

## Open

- PR #20's `browser` job was still running at the time of this note.
- PRs #15, #18, #21: `check` pending/failing at the time of this note; each was rebased onto
  `b5b59dc`, which still carried the regression, so their red is expected and should clear once
  they sit on the reverted `dev`.
- m05 remains verified but unpushed (needs `--force-with-lease` under the owner's word).

## Verified merge-order consequence

`git merge-base --is-ancestor 34c8b48 origin/<branch>` confirms **#15, #18 and #21 all contain the
regression commit**. Their red `check` is therefore a property of their BASE (`b5b59dc`), not of
their contents — each was independently re-gated locally against the arm64 stable core with zero
added reds.

=> **PR #20 must land first.** Merging it puts the fix on `dev`; every other open PR then needs a
   rebase onto the fixed `dev`, after which its `check` should go green with no code change of its
   own. Merging any of them before #20 puts the regression back in the integration branch's history
   path and leaves their reds unexplained to the next reader.

## Precision: "green" means green on x64; arm64 keeps 3 tape reds

The revert does **not** make the arm64 suite fully green, and it should not be described that way.
Measured by name:

| | tape-family reds |
|---|---|
| `dev` @ `b5b59dc`, arm64 | **7** |
| `fix/classic-victory-regression`, arm64 | **3** |
| `fix/classic-victory-regression`, x64 CI | **0** — whole `check` green |

The 3 that survive on arm64 are `golden-tape` (byte-identity), `replay` (expectedHash) and
`store-fold` — the tests that compare against **x64-recorded bytes**, which an arm64 host can never
satisfy (`R-16.6`; `14-testing.md` §6). The 4 the revert *did* clear (`rich-replay` ×2,
`lab-recording` ×2) were failing because the **sim** had moved, not because of architecture.

So the correct statement is: **the revert restores the pinned x64 engine to green, and removes the
architecture-independent part of the arm64 red.** The residual 3 on arm64 are the expected,
documented consequence of running a pinned-engine fixture on a non-pinned host — not work owed.
