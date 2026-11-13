# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Measured 2026-11-13 on `dev` @ `b5b59dc`.
Where older work lives: `docs/HANDOFF.md` and git.

## Headline

The `dev` headless suite is **red, and the red is understood**. At `b5b59dc` the stable core is
**10 failing tests**: 7 stale tape-fixture determinism reds and 3 `p2-classic-victory` reds. Both
have identified owners below. Nothing else in the suite is failing.

A second-order fact matters as much as the red itself: **on this machine the red set is not a stable
number.** Repeated full-suite runs of an *unchanged* tree measured 12, 13 and 14 failures, with the
membership moving between runs. Read "How to read a red set" below before judging any branch.

## Where the ladder stands (`15-roadmap.md` §12)

| Milestone | Status |
|---|---|
| P1 walk, fight, level, die | complete-sim and browser-gated; owner playtest pending |
| P1.5 models, escalation, round events, round-end choice | complete; `@P15` passes; owner playtest pending |
| P2 a whole run | flow and save gates pass; the Classic victory path is red on `dev` and owned by PR #20 (below) |
| P3 meta loop, feel, performance | Laboratory, Statistics and Collection screens are on `dev`; P3 perf gates not run |

## The two red families, and their owners

**1. Tape-fixture determinism reds (7).** The committed goldens were last written at `69aaee9`.
Four sim commits landed since, and `0016a74` ("Ease boss health scaling…", citing `D-448`) is a
deliberate content rebalance — which `14-testing.md` §6.1 admits as a legitimate cause for a hash
move. The fixtures were never re-recorded.

- These are **not** an architecture artifact. Real x64 CI fails the same reds, including the
  byte-identity assertion at `tests/determinism/golden-tape.test.ts:36`.
- `WRITE_GOLDEN`/`WRITE_RICH` **must not run on an arm64 host**: measured here, `WRITE_GOLDEN=1`
  rewrites `golden.bin` to different bytes, which would bake arm64 hashes into the repo.
- **Owner:** the `tape-record.yml` workflow on `tmp/tape-x64-rerecord`, which asserts
  `process.arch === 'x64'` before writing and publishes the bytes as a CI artifact. This is the
  correct home; nothing further is owed to a local session.
- Policy: re-recording needs a rule citation and independent review (`14` §6.2, §6.5). It is **not**
  a way to clear a red whose cause has not been decided.

**2. `p2-classic-victory` reds (3).** `34c8b48` (enemy world-collision movement) makes the Classic
victory path uncompletable. Reverting it makes the file pass **6/6** — verified independently this
session. **Owner:** PR #20.

## Shipped this session

| PR | What | State |
|---|---|---|
| #16 | A Classic victory records its stage completion at settle; canonical id read from the map record (D-449) | **merged** |
| #19 | The lane rule is removed from the instruction docs (D-450) | **merged** |
| #17 | Each CI gate reports its own verdict | merged |
| #18 | m03 hit feel: hit-flash window, shake controller, knockback cue, pop-in ramp | open, rebased, re-gated |
| #15 | Camera pitch clamp moves to its owning contract; R-5.7 rows name real files | open, rebased, re-gated |
| #20 | Revert the world-collision movement change | open, rebased |

Queue items 1–3 of the campaign are complete on their merits. Two PRs are open and rebased on the
current `dev` tip; **neither has been merged** — merging needs the owner's explicit order naming the
PR.

## How to read a red set on this machine

Repeated runs of an unchanged tree gave **12, 13 and 14** failures. Mechanism, traced to source:

- `tests/architecture/plant-lock.ts` serialises the "plant a file into `src/`, run eslint, remove it"
  controls behind **one lockfile at `join(tmpdir(), "horden-architecture-plant.lock")`** — shared
  across every worktree and every parallel agent on the machine.
- Each holder runs **two cold `spawnSync` eslint invocations over all of `src/`** while holding it.
- `eslint src/` alone measures **~2.8 s** against a **30 s** budget, so the cost is not eslint. It is
  the **lock queue**, which grows with how many lanes run at once.

Therefore: compare red sets **by test name, never by count**; re-run every ADDED red **in isolation**
before calling it a regression; and run the suite **at least twice** when the verdict matters. The
observed load-flaky family is `clock-determinism-lint`, `negative`, `perf-evasion-table`,
`stage-wiring` (2 tests) and `budget-wiring` — all pass in isolation.

**Not flaky, unexplained:** `tests/unit/core/event-kind-single-definition.test.ts` passes 10/10 in
isolation and did not reproduce in 4 full runs. It has a real structural asymmetry (its walker lacks
the `__`-prefix fixture exclusion that `tests/architecture/import-graph.ts` has) but no confirmed
trigger. Do not classify it as flaky on the strength of one isolation pass.

Fix direction, not applied: per-test budgets, or a **per-worktree lock path** rather than a global
`tmpdir()` file. Raising the single global budget would hide the contention instead of removing it.

## Open questions for the owner

- **Was `34c8b48`'s outcome change deliberate?** PR #20 assumes not and reverts it. If it should
  return, the encounter needs re-sizing in the same change (`06` §11 / `R-12.5`), which moves a
  rulebook value and is the owner's call.
- **`tests/unit/movement/portal-charge.test.ts`** fails on x64 CI and passes 3/3 on this arm64
  device. Unexplained, and absent from the campaign's ledger.
- **`guardian-rootbeast.ts` phase 3** declares its entry hazard without `radiusM` while phase 2
  declares it with one. The two agree today, so the radius is right by coincidence; a future change
  to the mechanic's radius would make phase 3 diverge with no test to catch it.
- **`hasLineOfSight: () => true`** in `src/sim/systems/targeting-system.ts` remains a permissive
  stub; real line-of-sight wiring is deferred and the docs state the truth.
- **m05 (`fix/m05-input-plumbing`)** is verified but unpushed: the rebase rewrote 7 commits, so it
  needs `--force-with-lease`, which needs the owner's explicit word.
- Earlier items still open: delegated decisions in `docs/design/DECISIONS.md`, playtests, GPU
  timings (`docs/HANDOFF.md` §2), no audio, bot balance against the Guardian.