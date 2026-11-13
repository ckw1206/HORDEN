# CI red-set findings, 2026-11-13

Session findings while chasing the red `dev` CI. Every claim below was measured in this
session; commands and outputs are quoted rather than summarised. Read with
`docs/design/14-testing.md` §6 (the golden-hash policy) beside it.

## 1. The base red set, re-derived

`pnpm run test` at `dev` tip `34c8b48` on the arm64 device:

```
Test Files  7 failed | 392 passed (399)
     Tests  12 failed | 4945 passed (4957)
```

On the pinned x64 CI runner (`ubuntu-latest`, run `43474274782`):

```
Test Files  8 failed | 391 passed (399)
     Tests  13 failed | 4944 passed (4957)
```

Two families, **both real on x64 CI** — `dev`'s own x64 run (43483937648) lists all 12:

| family | files | count | fixed by |
|---|---|---|---|
| tape / determinism fixtures | `golden-tape`, `replay`, `rich-replay` (2), `store-fold`, `lab-recording` (2) | 7 | the §3 revert (see §5) |
| Classic victory path | `p2-classic-victory` (3), `stage-completion` (2) | 5 | 3 by the §3 revert; 2 by `dev`'s own PR #16 |

x64 `dev` also carries a thirteenth red, `tests/unit/movement/portal-charge.test.ts` (§8). The
arm64 device shows 12 because `portal-charge` passes here.

The arm64 tape reds read `11598637149050115664n` expected vs `13514245518749853272n` received.
That value pair is `R-16.6` cross-engine float divergence, but the same tests also fail on x64
against the committed bytes — so the *fixture* was stale on both engines, not merely divergent
between them. §5 carries the two x64 runs that settle it.
## 2. The Classic victory path: `34c8b48` is the cause

Bisect, by reverting the commit and re-running:

```
git revert --no-commit 34c8b48
pnpm exec vitest run tests/headless/p2-classic-victory.test.ts
  → 6 passed (6)
```

With the revert in place the base set drops 12 → 5. Three of the five remaining reds are the
tape family; the other two are §4 below.

### What actually kills the run

`06` §11 sizes a slam at "about half of a 100 HP player per hit" (`SLAM_ZONE_DAMAGE = 22`,
`R-12.8`, at the gate boss damage factor `1 + 0.35 × (D − 1)`). Tick-level instrumentation of
seed 4 on Normal, before the revert:

| tick | event |
|---|---|
| 20616 | region 2 `GATE_ENCOUNTER` entered, player at full 100 HP |
| 22665 | phase 2 entered → `onEnterHazards` slam at the player's position |
| 25846 | phase 3 entered → `PHASE_TRANSITION` (boss invulnerable, `R-12.5`) |
| 25957 | `boss_slam_zone` → player, **56.58** (57% of max HP) |
| 26016, 26100 | `rootbeast_swipe` → player, 6.69 each |
| 26101 | player dies, `outcome = failure`, `guardianKills = 0` |

Full health to dead in 3 s. The player is not pinned and kites normally (8–37 m per 500 ticks),
and takes only **3 hits in the entire run** — all inside the final 180 ticks. This is not a
kiting failure or an unreachable boss; it is a damage-burst at the phase boundary.

### Why this is a design contradiction, not a bad number

`34c8b48` amended `06` §4.3, §4.5 and `07` §3.3 to record that enemy movement now resolves
against the region's authored solids through the shared `sim/world` sweep, and that the
stuck-release drain repositions in place rather than respawning. Those are deliberate,
documented changes.

What the amendment did **not** re-size is the encounter. `06` §11's justification for its
numbers assumes dodgeability: *"a player who steps back once the windup starts is clear before
the active frame"*. A boss that navigates the arena it previously ignored changes whether that
assumption holds, while `SLAM_ZONE_DAMAGE`/`SLAM_ZONE_RADIUS_M` stayed fixed. Either the
encounter is re-sized for the new movement, or the movement must not affect boss reach —
a `06` §11 / `R-12.5` decision. No `SLAM_ZONE_*` value was changed in this session: they are
rulebook values (`01-core-rules.md` :1141–1143), and `AGENTS.md` §8 makes that a stop-and-ask.

### Latent defect found while tracing (not the lethal cause)

`src/content/bosses/guardian-rootbeast.ts` declares the entry hazard two different ways:

```ts
// phase2:
onEnterHazards: [{ kind: "slamZone" as const, radiusM: SLAM_ZONE_RADIUS_M }],
// phase3:
onEnterHazards: [{ kind: "slamZone" as const }],        // radiusM omitted
```

`raiseSlamZone` resolves `hook?.radiusM ?? mechanic.radiusM ?? 0`, so phase 3 silently falls
back to the mechanic's radius. The two agree today, so the radius is right by coincidence; if
the mechanic's radius ever moves, phase 3 diverges with no test to catch it. **Unfixed** — it
is a real duplicate-declaration hazard, but repairing it does not address §2's burst.

## 3. Resolution taken: revert

`34c8b48` was reverted (`199e8f2`). It is the reversible option and the one that restores a
completable Classic run without moving a rulebook value. Re-recording the goldens instead would
have cleared the red while deleting the evidence of the outcome move — `14-testing.md` §6 step 4
forbids exactly that (*"Never 'update the expected hash' to make a red test green"*), and §6.5
requires any re-record to carry a rule citation and pass independent review.

The reverted work is PR #14's intended behaviour. Reviving it means re-sizing the encounter in
the same change, which is the owner's call.

## 4. The two remaining `stage-completion` reds are a separate, documented gap

These fail **independently of the revert**: the spec calls `applySettle` with a synthetic
`makeResult({ outcome: "victory" })` and never touches the sim.

```
× a Classic victory settle records a completed stage entry  → expected 0 to be >= 1
× a Classic victory settle lands a completed stage entry on disk
  ✓ a death settle records no stage completion      (control)
  ✓ an abandoned settle records no stage completion (control)
```

Both controls pass, so the victory writer specifically is missing. `src/services/save/settle.ts`
carries the reason in-line rather than a bug:

```
// D5 untouched — StageId gap; see the module header (escalated).
```

Its header records the gap: `12-save.md` §2.5 wants the single MVP stage set `completed: true`
on the first Classic victory, but **no `RunResult` field names a stage**; §2.5's example id
`classic_verdant_wilds` matches nothing shipped (the one `MapDef` id is `map_verdant_wilds`);
and no `StageId` declaration site exists. Under the non-invention rule the fold carries D5
untouched and derives `stagesCompleted` from it.

So the spec asserts a behaviour the implementation deliberately declines to invent. **This is
the owner's open question**: name a `StageId` (or add the field to `RunResult`) and the writer
lands; until then the spec and the implementation disagree by design.

## 5. The tape family was genuinely stale on x64 — the revert fixed it

**The seven tape/determinism reds failed on the pinned x64 engine until the §3 revert landed.**
They were not an arm64 measurement artefact; two earlier readings in this session claimed they
were, and CI refutes both.

The measurement that settles it — `dev` at `5c4b562`, x64 CI (run `43483937648`):

```
Test Files  8 failed | 391 passed (399)
     Tests  13 failed | 4944 passed (4957)
Test Files  5 failed | 16 passed (21)
     Tests  7 failed | 126 passed (133)
```

All seven tape/determinism tests are in that list, including `golden-tape`'s byte-identity test
and `rich-replay`'s, plus `lab-recording`'s two JSON re-derivations. With the revert (run
`43493787423`):

```
Test Files  394 passed (394)
     Tests  4937 passed (4937)
Test Files  20 passed (20)
     Tests  129 passed (129)
```

**Zero failures.** So the goldens were recorded against a sim state that four later sim commits
moved — the deliberate `0016a74` rebalance (citing `D-448`) among them — and `34c8b48` moved it
further. Reverting `34c8b48` restored the state the committed bytes were recorded against, which
is why no re-record was needed after all.

**The re-record experiment is still informative, and it is why this section exists.** With the
revert applied, `tmp/tape-x64-rerecord` (run `43483693000`) re-recorded on x64 and produced bytes
**identical** to the committed ones, with `git diff --stat -- tests/fixtures/replays/` empty:

```
✓ tests/determinism/golden-tape.test.ts (1 test) 26ms
✓ tests/determinism/rich-replay.test.ts (8 tests) 4228ms
    ✓ the committed rich.bin is byte-identical to a fresh recording
    ✓ replaying the tape reproduces its recorded expectedHash exactly
```

That is consistent with the revert being the correct fix: on the reverted tree the committed
fixtures are already right. It is **not** evidence that the fixtures were right before the revert
— which is the inference the earlier reading drew, and which the `dev` run above disproves.

**What this cost, recorded honestly.** The arch hypothesis was asserted, retracted, asserted again
and retracted again across this session. The reliable discriminator was never local reasoning or a
re-record in isolation; it was **the `dev`-tip x64 CI log**, where the same seven tests are
visibly red and the same seven are visibly gone after the revert. A future session should read the
CI log before forming a theory about which engine a determinism red belongs to.

`.github/workflows/tape-record.yml` is retained on `tmp/tape-x64-rerecord` as the mechanism for
any future legitimate re-record. A first attempt (`tmp/tape-x64-record`, run `43480117462`) failed
because the workflow file did not parse — a `not x64: ` colon inside an unquoted YAML scalar.
Fixed in `ecb8017`.

## 6. CI workflow defects fixed this session

Reported separately in the CI PR; recorded here because they shaped how the red set was read.

- `check` ran its five gates as plain `run:` steps, so a red `test` marked `test:determinism`
  and `build` **skipped** — one run described one gate of five. Five consecutive `dev` pushes
  reported a single fact between them. Fixed by giving every gate `continue-on-error` and
  reading each step's own outcome (not `conclusion`, which `continue-on-error` masks as
  `success`).
- `continue-on-error` makes a failed gate render as a **green check** in the checks list. The
  job verdict is now published as a `::error::` annotation plus a `$GITHUB_STEP_SUMMARY` table;
  the per-step checkmarks are explicitly not the verdict.
- `browser` declared `needs: check`, so any red gate skipped the Playwright suite entirely
  (0 steps). It now runs when `check` succeeded **or** failed only on `test`/`test:determinism`,
  where the bundle still builds and the suite is independent evidence.
- `blocking_failures == ''` could not distinguish "no blocking failure" from "no report at all":
  GitHub drops empty outputs, and an unset output compares equal to `''`, so a skipped or
  cancelled `check` admitted the browser suite against an uninspected tree. A non-empty `none`
  sentinel fixes it. Found by independent review.

## 7. Open for the owner

1. **`06` §11 / `R-12.5`** — re-size the Guardian encounter for solid-aware boss movement, or
   accept the revert as final and close PR #14's behaviour. This decides whether the movement
   change returns. The revert is what makes `p2-classic-victory` pass and takes x64 `dev` from
   13 reds to 0, so reviving the movement change without re-sizing the encounter reintroduces
   the same burst.
2. **`guardian-rootbeast.ts` phase-3 `radiusM`** — the latent duplicate declaration in §2; fix
   whenever the file is next touched.
3. **`StageId`** — **closed on `dev` by PR #16** (`b5b59dc`), which writes D5 at the settle using
   `MAP_DEF.id` and correctly scopes the clause to Classic mode. This branch does not re-solve it;
   an earlier attempt here added a `RunResult.stageId` field, which #16's design deliberately
   avoids, and it was dropped on rebase in favour of #16.
4. **The two `browser` reds in §11** — diagnose why the scripted drive dies (test pacing or
   difficulty). They predate PR #14 and are not this branch's to fix.

## 8. Unexplained

`tests/unit/movement/portal-charge.test.ts` fails on x64 CI but passes 3/3 on the arm64 device.
It is a `unit` test in `tests/unit/movement/` that asserts no state hash, so `R-16.6`'s
float-divergence carve-out does not obviously excuse it. It is the one red that is worse on the
pinned engine than locally, it was red on `dev` before this change, and it was not diagnosed in
this session. It is *not* fixed by the revert.

## 9. Local-run caveats on this device (not CI failures)

The arm64 device is a slow, unreliable place to judge the full suite, and two effects showed up
repeatedly. Both are recorded so a future session does not mistake them for branch defects.

- **Architecture plant-tests can time out.** `tests/architecture/clock-determinism-lint.test.ts`,
  `negative.test.ts`, `plant-lock.test.ts` and `perf-evasion-table.test.ts` shell out to
  whole-project tools against a 30-60 s budget. `pnpm exec eslint --ext .ts,.tsx src` alone was
  measured at **25.2 s** here (the test's own comment claims ~1.1 s warm). On x64 CI the same
  tests pass in **5.3 s** and **2.8 s**. Each passes in isolation locally; they fail only under
  full-suite CPU contention.
- **`tests/unit/spawn/budget-wiring.test.ts` times out in isolation here** (120 s budget,
  ~199 s of test time) and does so at baseline `34c8b48` too, so it is pre-existing and unrelated
  to this branch. It is **green on x64 CI** in run `43493787423`.
- The local suite is also pathologically slow because Node here is v25.8.0 while `package.json`
  declares `>= 26` (pnpm warns `Unsupported engine`). `import` alone took ~819 s in one run.

**Consequence:** a local `pnpm run test` on this device is not a reproducible measurement in one
pass. The x64 CI log is the authority, and it is green.

## 10. The gate-report false red, and its cause

Run `43493787423` reported `check: failure` while **all five gate steps passed** and the suite
reported 4937 passed / 0 failed. The cause was in this session's own CI change: a rebase
auto-merged `ci.yml` and left a **duplicated `esac`** closing the same `case` in the reporting
step, so the script died on a shell syntax error before reading any gate.

`bash -n` on the extracted script reproduces it (exit 2, `syntax error near unexpected token
'esac'`). Fixed in `212036d`; with the duplicate removed the script exits 0 on an all-success run
and 1 with an `::error::` annotation when `test` fails, with `blocking_failures` empty so
`browser` still runs.

The lesson for the workflow change itself: a reporting step that can fail for its own reasons is
a new failure mode. `bash -n` on the extracted script is the cheap check, and it belongs in the
change that adds such a step.

## 11. The `browser` job: two reds that predate PR #14

With `check` green, run `43497889195` (head `ce831b7`) is the first in this session whose
`browser` job ran to completion. `test:browser` failed **2 of 30**; `test:feel` was skipped
after it:

```
✘ [production] tests/browser/p15-gate.spec.ts:248  @P15 banner, models, round-end choice and round 2
    Error: 30 demons framed in front of the camera: the player died mid-drive at hp 0 (R-7.8) (peak framed: 6)
✘ [production] tests/browser/p3-perf.spec.ts:240   @P3-perf draw calls and triangles at the stress load
    Error: the enemy lane holding 250 live rows: the player died mid-drive at hp 0 (R-7.8)
  2 failed
  28 passed (15.4m)
```

The same two specs failed with the same errors in run `43437588409` (`fix/m04-camera-render`,
browser job finished 14:20 UTC), before PR #14 merged at 14:55 UTC. So they are not caused by
`34c8b48` and not fixed by its revert. They stayed hidden because every `dev` run since then had
a red `check`, and `browser` was skipped (§6).

Both specs drive the player through a crowd and the player dies before the measurement point.
The cause is not diagnosed here: open item 4 in §7.
