# PLATFORM CORRECTION — 2026-11-13

## What I got wrong

I reported that the 7 tape-fixture determinism reds were an **arm64-only artifact**, citing
R-16.6 / 14-testing.md §6 ("exact equality on the pinned CI engine") and my measured hashes
matching the handoff's aarch64 values. I recommended the closing x64 re-record batch be left to
an x64 host and treated the 7 reds as platform noise.

**That was wrong.** PR #16's real CI run on ubuntu-latest (x64) — run 43470187449, job
132039732860 — shows the SAME tape reds failing, including the byte-identity assertion at
`tests/determinism/golden-tape.test.ts:36` and `rich-replay`'s byte-identity assertion.

=> The tape fixtures are **genuinely stale on x64 too**. This is NOT an architecture artifact and
   must NOT be dismissed as one. The m01 merge legitimately moved the sim; the committed fixtures
   were never re-recorded for it.

## Evidence

x64 CI (`pnpm run test` on PR #16): `Test Files 7 failed | 392 passed (399)`, 11 failed tests.
My arm64 device: `Test Files 7 failed | 393 passed (399)`, 12 failed tests (includes the 2
stage-completion arms, which PR #16 fixes).

Shared reds (10): all 7 tape/determinism + all 3 p2-classic-victory.
- The 2 stage-completion arms are GONE on x64 CI => **PR #16 does what it claims on the real CI platform.**

x64-only red (1): `tests/unit/movement/portal-charge.test.ts > e2e — a Classic run reaches the
portal and charges it (R-1.9)`.
arm64-only red (2): the two stage-completion arms (fixed by PR #16).

## portal-charge — checked, not assumed
Passes on my arm64 device, stable over 3 consecutive runs (`Tests 1 passed (1)` each time).
Fails on x64 CI. Either timing-sensitive under CI load or x64-specific. **Not yet diagnosed.**
Unexplained — do not close it by calling it flaky without a measurement.

## Consequences for the campaign
1. The x64 re-record batch is REAL WORK on x64, not a formality — and it is still owed.
2. It cannot be done on this arm64 device (`WRITE_GOLDEN` here rewrote golden.bin to different
   bytes, proved empirically). It must run on an x64 host with no local WRITE_* execution here.
3. My earlier recommendation to the CI session ("the batch may be unnecessary if CI is green") is
   superseded: CI is NOT green, and the batch is needed.
4. `portal-charge` is a NEW, unexplained x64 red that is not in the handoff's ledger at all.

## Process note
The handoff told me to "re-derive the base red set once at dev tip, expect the same families but
confirm names, don't trust this list blindly." Doing that caught the family list; only running the
REAL CI did not-catch the platform claim. Local measurement alone could not settle this: both
platforms showed "7 failed files", so the file-count match masked that one red differs, and the
fixtures' x64 staleness is invisible from arm64 because arm64 fails them for its own reason too.
