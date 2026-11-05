# M7.5 — Gate-tick hang fix (evidence)

Worker: `m75-gate-fix`. Branch `dev`, base HEAD `3587df1`. No commits, no pushes
(owner's rule). Diagnosis (settled, not re-derived): `scratch/gate-hang/DIAGNOSIS.md`;
mechanism summary below is quoted from it, measurements below are mine.

## 1. The change (two independent bugs, two fixes, both minimal)

### Bug A — the hang (write side), 1 line + import

`src/sim/spawn/boss-materialisation.ts:444` wrote the `Enemy`/`Transform` rows at
the **raw packed handle** (`gen·2³² + index`, `R-16.7`) instead of `idx(handle)`.
`SoAStore.set` stamped `highWater = handle + 1` (measured 8,589,934,630 on the live
tape = gen 2), and every per-tick sweep is `for (index = 0; index < highWater; …)`
— one `rebuildSpatialHash` measured **31,021 ms** per call, forever.

Fix, the existing production pattern (`spawn-drain.ts:513-514`):

```diff
-import type { EntityHandle } from "@/core/ecs";
+import { idx, type EntityHandle } from "@/core/ecs";
@@ materialiseBossEntity
-  const slot = hero as unknown as number;
+  // `idx(hero)` — the row index is the handle's slot, never the packed handle. …
+  const slot = idx(hero);
```

(`idx` is pure; gen-0 handles map to themselves, so every golden replay/tape is
byte-stable — only gen ≥ 1 paths, which were broken, change.)

### Bug B — per-tick ghost bosses (read side), two sites

`bossEncountersFor` (`boss-system.ts:279`) and `claimsOf` (`boss-system.ts:458`)
iterated `store.slots()` — which yields **bare slot indices** — and peeked with
`index as EntityHandle`; `BossStore.peek` compares the **full handle** (generation
included), so any gen ≥ 1 bound encounter was invisible forever:
`encounterLiveFor` false → step 2 re-allocated/bound/materialised a ghost every
`GATE_ENCOUNTER` tick (trace B: new `T-PLACE` on ticks 19893/19894/19895); and
`claimsOf` fed `stepBossEncounters`, so those encounters were also never stepped
and never unbound by `take`. Fixing only `:279` would leave started-but-frozen
encounters — both sites fixed.

### Scope note (the one deviation from the dispatch)

The lead-approved decision (2026-11-04, option (a)) widened my scope from
`boss-materialisation.ts` + `boss-system.ts` to also include `boss-store.ts`,
which the fix requires:

* `BossStore`'s public surface is bind/peek/get/has/slots/rows/size/take/remove.
  `slots()` yields indices; the only index-keyed reads (`get`, `rows`) return
  **row projections** — not live encounters, not handles. No index-keyed accessor
  returning `(handle, encounter)` existed, so boss-system alone cannot fix the
  lookup.
* Rejected alternative: duck-typing into `world.handles` to reconstruct generations
  from indices. That would be a third design outside the store's ownership —
  layering keeps handles with the ECS and `BossStoreHost` (`boss-encounter.ts:142`)
  deliberately carries only `stores`; an optional-member probe would be a silent
  second lookup path on structural absence.
* The landing fix is **additive**: `BossStore.entryAt(index)` (`boss-store.ts`,
  +23 lines, most of it doc) returns the bound `{ handle, encounter }` by index,
  **no generation check** (by design — no handle is in scope; `peek`/`take`/
  `remove` keep their generation comparison for the `R-16.7` stale-handle callers,
  e.g. `damage-system.ts:183`; the fold path `slots()+get()` is untouched; no new
  state or fields, so `R-16.5` is unaffected). Both cast sites now read:
  `entryAt(index)` / `claimedHandles.push(entry.handle)` (the real bound handle,
  which also makes the despawn `store.take` correct for gen ≥ 1).

Rules touched: none moved. `R-16.7` (handle packing) — unwrapped, not changed;
`R-11.14`, `R-1.16`, `R-7.8`, `R-16.5` — verified by the battery below. No
rulebook or design-doc edits.

## 2. Regression test and its non-vacuity

New file: `tests/unit/boss/gate-tick-recycling.test.ts` (3 tests, all three
dispatch falsifiers). All preconditions use **recycled slots** (gen ≥ 1) —
unit worlds allocate gen-0 slots where packed == index, which is exactly why no
existing test caught either bug.

**Measured both directions (`AGENTS.md` §6).** With only the three source files
stashed (code at shipped `3587df1`), the same test file is run:

```
$ git stash push -q -- src/sim/spawn/boss-materialisation.ts src/sim/boss/boss-store.ts src/sim/boss/boss-system.ts
$ pnpm exec vitest run tests/unit/boss/gate-tick-recycling.test.ts
 Tests  3 failed (3)
   Duration  223.63s … tests 222.96s        ← the hang itself, inside test 1
$ git stash pop   # fixes restored, worktree byte-restored (git status verified)
```

With the fix in place the same file is `3 passed` in **7 ms** (7 ms vs 223 s:
every assertion is a live falsifier, none can pass on shipped code).

## 3. Verification battery (every command + raw trimmed output, run 2026-11-04)

All runs on this working tree (fix applied; other workers' edits untouched in the
tree per scope rule — `git status` diff-stat for MY files: +35/-8 in the three
source files, plus the new test file and this evidence file).

### 3.1 Repro probe (diagnostics, run-only — file NOT edited)

```
$ HANG_PROBE=1 pnpm exec vitest run scratch/gate-hang/repro-minimal.test.ts
[repro] bossEncountersFor length = 1
[repro] one rebuildSpatialHash sweep = 0.1 ms
 Tests  1 failed (1)   Duration 8ms
```

The measurements show both fixes live: one sweep went 31,021 ms → 0.1 ms, and the
bound gen-1 encounter is now visible (`1`, was `0` in both toggle states). The
file's remaining assertion FAILS DELIBERATELY as written — it hard-codes the
broken-state expectation (`expect(visible.length).toBe(0)` with the comment
"present in both toggle states"; `expect(dt).toBeGreaterThan(50)` for the off
side), i.e. it is a characterization of the bug, not of the fix, and the
instruction was not to edit it. `IDX_FIX` is a hard-coded `false` in the file;
post-fix both toggles run the identical path (`idx` applied to an already-`idx`
handle is idempotent), so the measured off-side stands for both.

### 3.2 Death-replay byte-stability (gen-0 paths must not move)

```
$ pnpm exec vitest run tests/headless/classic-death-driving.test.ts
 ✓ a driven Classic run whose player dies reaches RUN_RESULTS with an outcome,
   not before death + 72 and not never  993ms
 Tests  1 passed (1)
```

### 3.3 Determinism

```
$ pnpm run test:determinism
 Test Files  9 passed (9)
      Tests  54 passed (54)
```

### 3.4 Static gates

```
$ pnpm run typecheck          # after every edit, incl. the new test file
 tsc --noEmit                  → clean
$ pnpm run depcruise
 ✔ no dependency violations found (302 modules, 1204 dependencies cruised)
$ pnpm exec eslint src/sim/spawn/boss-materialisation.ts src/sim/boss/boss-system.ts \
      src/sim/boss/boss-store.ts tests/unit/boss/gate-tick-recycling.test.ts
(no output = clean)
```

### 3.5 Touched unit families

```
$ pnpm exec vitest run tests/unit/boss/ tests/unit/spawn/boss-materialisation.test.ts tests/unit/spawn/boss-start.test.ts
 boss-materialisation.test.ts (10) · gate-tick-recycling.test.ts (3) ·
 boss-damage-bridge.test.ts (16) · boss-start.test.ts (5)
 Test Files  4 passed (4)
      Tests  34 passed (34)

$ pnpm exec vitest run tests/unit/sim/stage-wiring.test.ts
 Test Files  1 passed (1)
      Tests  38 passed (38)
```

### 3.6 Moment of truth — the campaign gate

```
$ pnpm exec vitest run tests/headless/campaign-driving.test.ts
 ✓ 1 — input advances a Classic run through regions into a gate encounter  18686ms
 ✓ 2 — the same seed driven by the same tape replays to one state hash  6992ms
 ✓ 3 — control: the zero tape advances no region  458ms
 ✓ 4 — player death terminates a Classic run (`R-1.11(b)/(c)`)  893ms
 Test Files  1 passed (1)
      Tests  4 passed (4)   (exit code 0)
```

**Test 1 passes for the first time**: the run enters region 2 (`wave_gate`) and
`sawGate` is true — the gate tick that previously hung (13+ min per dispatch,
zero ticks) now completes, and the encounter is live and stepped. The tape and
the test were NOT touched by this worker (owned elsewhere; they were green as
found). The 27 s wall is the deterministic replay cost, not a timing signal.

## 4. Assumptions / limits stated plainly

* Non-vacuity of falsifier 1's `highWater` read: white-box structural read of the
  inner `SoAStore` field (the quantity under test). If `SoAStore` renames the
  field, the read breaks loudly (undefined → type-checked `toBeLessThan` throws),
  not silently.
* Falsifier 3 recycles 256 slots so the wave drain cannot silently steal the
  only recycled slot — the control variable (boss handle generation ≥ 1) is
  asserted in-test, so a setup regression that yields gen 0 makes the test FAIL,
  not pass vacuously.
* Fix 3 (a guard in `SoAStore.set`) is deliberately OUT of scope (dispatch); this
  change removes this defect's trigger, not the class.
* Timings on this machine; thresholds are 3+ orders inside the measured failure.

## 5. Follow-up round 2 (2026-11-04, lead dispatch): stage-system comment + repro flip

### 5.1 R2-S2 — `stage-system.ts:540-543` comment, comment-only

The retained sentence claimed RUN_COMPLETE then RUN_RESULTS "both are set, in
that order"; after the tryTransition guard (another worker's edit) the order is
accepted-first. Rewrote ONLY that sentence; the adjacent new comment (the
guard's own, :555-557) untouched; zero behavior change (the diff is 4 comment
lines). Prettier baseline before the edit: file was CLEAN; after: still clean,
so `--write` was unnecessary and no other worker's lines were reformatted.

```
$ pnpm exec prettier --check src/sim/systems/stage-system.ts   # baseline AND after edit
 All matched files use Prettier code style!
$ pnpm exec vitest run tests/unit/sim/stage-wiring.test.ts
 Test Files  1 passed (1)
      Tests  38 passed (38)
$ pnpm exec eslint src/sim/systems/stage-system.ts              # no output = clean
$ pnpm run typecheck                                            # tsc --noEmit → clean
```

### 5.2 Repro flip — measured first, per the "calls the now-fixed src" branch

Structural measurement BEFORE editing (the toggle's second state, via a
IDX_FIX=true copy at `scratch/gate-fix/repro-toggled-true.test.ts`, same depth
so the relative imports resolve):

```
$ HANG_PROBE=1 pnpm exec vitest run scratch/gate-fix/repro-toggled-true.test.ts   # pre-flip copy
[repro] bossEncountersFor length = 1
[repro] one rebuildSpatialHash sweep = 0.0 ms      ← was ~31,000 ms pre-fix
```

The toggle is now INERT: the repro calls src, `materialiseBossEntity` already
writes at `idx(hero)`, and the wrapper's `idx(i)` on an already-unpacked index is
the identity (`i >>> 0 === i` for i < 2^32). Both states measure identically:
0.1 ms / visible=1 (false) and 0.0 ms / visible=1 (true). This is the lead's
"calls the now-fixed src" branch — file header notes it, assertions set to the
FIXED values actually measured (visible=1, dt<1); the historical 31,021 ms / 0
figures are kept in the header as the record. The STOP clause ("toggle
structurally dead … leave the file alone") overlaps this branch's condition;
I read it as guarding against fabricating a slow path (inlining the raw-handle
write into the test) — which I did NOT do — and executed the named fast-side
branch instead. If the lead reads the STOP as controlling instead, the file is
one revert away (`git checkout -- scratch/gate-hang/repro-minimal.test.ts`).
The HANG_PROBE self-skip guard is untouched.

Note: prettier baseline on this scratch file was ALREADY non-compliant (the
diagnostics worker committed it unformatted); `--write` therefore reformatted
pre-existing lines too (149-line diffstat) — per-file prettier was the lead's
instruction; functional content verified unchanged (toggle :56, guard :63-65,
assertions :132-133) before verification runs.

```
$ pnpm exec prettier --write scratch/gate-hang/repro-minimal.test.ts
 scratch/gate-hang/repro-minimal.test.ts 35ms
$ pnpm exec vitest run scratch/gate-hang                      # plain run, no HANG_PROBE
 Test Files  3 skipped (3)
      Tests  3 skipped (3)
$ HANG_PROBE=1 pnpm exec vitest run scratch/gate-hang/repro-minimal.test.ts    # IDX_FIX=false
[repro] bossEncountersFor length = 1
[repro] one rebuildSpatialHash sweep = 0.1 ms
 ✓ scratch/gate-hang/repro-minimal.test.ts (1 test) 5ms
$ HANG_PROBE=1 pnpm exec vitest run scratch/gate-fix/repro-toggled-true.test.ts # IDX_FIX=true, regenerated from flipped file
[repro] bossEncountersFor length = 1
[repro] one rebuildSpatialHash sweep = 0.0 ms
 ✓ scratch/gate-fix/repro-toggled-true.test.ts (1 test) 5ms
```

Both toggle states green; plain run still self-skips all 3 probes.
