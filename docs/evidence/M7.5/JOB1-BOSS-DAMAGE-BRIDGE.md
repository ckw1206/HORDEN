# M7.5 Job 1 — the boss damage bridge: `fsm.health` now has a writer

**Status: `MET` on the bridge's own observables, measured end-to-end. The shipped
`classic-run` fixture still does not terminate, and the reason is now a third,
measured blocker that is not this change's.**

Author: `m75-damage-bridge` (sole author on `task-5`). Base revision `8c33a26` plus
`task-4`'s uncommitted work, branch `dev`. No commit was made (`AGENTS.md` §7 — the
owner runs git).

This document is a **sibling** of [JOB1-BOSS-MATERIALISATION.md](./JOB1-BOSS-MATERIALISATION.md),
which is **not modified**. That document closed defect 1 (the boss was not a real
entity) and named defect 2 in its §3 "Blocker B" and §7 as the reason Job 1 stayed
`NOT MET`. This document is the change that closes defect 2, and it answers that
document's own §5 open items *"Whether the run terminates once blocker B is wired"*
and *"That the boss bridge is the only remaining stop"* with measurements.

---

## 1. The defect, and the change

**`encounter.fsm.health` had three readers in `src/sim/` and no writer.** Re-measured
at this revision before the change:

```
$ grep -rn "fsm\.health" src/sim/ --include=*.ts | grep -v "\.test\."
src/sim/boss/boss-system.ts:431:    if (fsm.state === "DEAD" || fsm.health <= 0) {
src/sim/boss/boss-store.ts:236:  health: (encounter: BossEncounter): unknown => encounter.fsm.health,
src/sim/systems/stage-system.ts:357:    if (encounter.fsm.state === "DEAD" || encounter.fsm.health <= 0) return true;
```

`stage-system.ts:357` is `gateBossDefeated` — the function that opens the gate. The
three matches are all **reads**. `boss-fsm.ts:121-122` states the intended direction
in the field's own docstring: *"Current HP (`R-7.1`). The FSM reads it; **the damage
pipeline writes it**."* Nothing did.

**The change adds that writer, in two files plus a barrel export:**

| File | Change |
|---|---|
| `src/sim/boss/boss-target-damage.ts` | **new** — `applyBossDamagePolicy`, `recordBossDamage`, `bossRefusesInstance`, and the `BossTargetEncounter`/`BossTargetInstance` structural slices |
| `src/sim/systems/damage-system.ts` | +34/−1 — resolve the encounter for the instance's target, apply the boss policy before the pipeline, write the result back after step 7 |
| `src/sim/boss/index.ts` | +6 — re-export the bridge |

### 1.1 The bridge reuses `R-6.13`; it does not re-derive damage (`03` §2)

`boss-damage-rules.ts`'s header is the spec and it says the module's job is *not* to
clamp anything itself: *"Writing a second clamp here would be a second damage path,
which `03` §2 forbids."* The bridge therefore runs **no arithmetic of its own on the
damage value**. It does three things, in the two positions the pipeline's own
contract names:

| When | What | Rule |
|---|---|---|
| **before step 1** | if the FSM state is an i-frame window, mark the instance discarded — no damage, no status | `R-8.11`, `R-12.5`, `R-7.5` |
| **before `5c`/`5b`** | write `damageCapPerHitFor`'s cap and `applyBossHalving`'s boss-halved stack counts onto the instance, so the pipeline's **own** `5c`/`5b` evaluate them | `R-12.10`, `R-6.13` |
| **after step 7** | subtract the pipeline's own `healthDamage` from `fsm.health`, floored at `0` | `R-12.2` |

The `R-6.13` stages are untouched: `step 5 → 5f → 5c → 5b → step 6`. `damageCapPerHit`
is written **verbatim** (`0` stays `0` = uncapped), and the halving reaches `5b`
through `applyBossHalving` — the representation change `boss-damage-rules.ts`
documents — so neither `Math.min` nor `1 + pct × stacks` has a second implementation.

**A first draft called `bossDamageProfile` instead, and it was replaced at
self-review.** That helper is the seam's own gathered-profile function, and it is
correct; but it returns a fresh object, and `applyBossHalving` returns one too, so
the hot path allocated two objects per boss instance. The bridge now calls
`isDamageLocked`, `damageCapPerHitFor` and `applyBossHalving` — the same three rules,
unchanged — and skips the intermediate profile. **One allocation remains**
(`applyBossHalving`'s return) and it is **kept deliberately**: inlining
`× BOSS_DEBUFF_MULT` to remove it would be a second declaration of `R-12.10`'s
arithmetic, which the seam's header forbids. The module header states this instead of
claiming "allocates nothing", because that claim would have been false. The
`R-8.11`-locked path allocates nothing at all — the predicate is checked before any
accessor runs.

**The allocation reduction is not measured, and is not claimed as measured.** An
attempt to measure it via `process.memoryUsage().heapUsed` across 200,000 calls
returned a 5 MB delta that could not distinguish allocation from the probe's own
uncollected garbage — `global.gc` is not exposed under Vitest, so the control
variable did not vary what it claimed to vary (`AGENTS.md` §6: *"before trusting a
null result, verify your control variable actually varies the thing it claims to
vary"*). The probe was deleted and the change rests on reading `bossDamageProfile`'s
and `applyBossHalving`'s return statements — object literals, at
`boss-damage-rules.ts:243` and `boss-damage-rules.ts:150-154` respectively — not on a
benchmark.

### 1.2 `R-12.10` and `R-8.11` stay two paths

`damageCapPerHit === 0` means **uncapped** (`01` line 316), never a lock of zero. The
damage lock is the `R-12.5` i-frame path, and it is `isDamageLocked(state)`
on the FSM — `boss-damage-rules.ts`'s own `R-8.11` predicate. The bridge's two
branches are asserted **separately** in the tests, because a single test cannot
distinguish "the cap worked" from "the lock worked" (`boss-damage-rules.test.ts`'s
own header makes the same point).

---

## 2. Acceptance observables, measured

### 2.1 Observable 1 — `fsmHealth` MOVES (MET)

Probe (temporary, output captured, file deleted): a live Classic sim, `runSeed
0xc1a5_51c0`, `creatureId: "fix_creature"`, `difficulty: "Normal"`, driven to region
2's gate and past `BOSS_INTRO_S`, then hit.

```
FINAL-BEFORE   t=10101 fsmHp=4762.708333333332 rowHp=4762.708333333332 fsmState=ACTIVE stageState=GATE_ENCOUNTER gateBossDefeated=false
FINAL-AFTER-1HIT t=10102 fsmHp=3562.708333333332 rowHp=3562.708333333332 fsmState=ACTIVE stageState=GATE_ENCOUNTER gateBossDefeated=false
```

One 1200-damage instance moved `fsmHp` by exactly **1200.0**, and **`fsmHp === rowHp`
at both readings**. Compare `task-4`'s measured "before" (§2.3 of the sibling doc),
where `fsmHp` was frozen at `6844.375000000001` for twelve consecutive readings over
24,000 ticks while `rowHp` drained:

```
t=21894  fsmHp=6844.375000000001   rowHp=6508.375000000001
t=43894  fsmHp=6844.375000000001   rowHp=2500.375000000001
```

The absolute value differs from the sibling doc's `6844.375` because that probe and
this one run different content/difficulty paths; the **spawn value is not asserted in
the test suite** for exactly that reason — pinning it would be tuning the test to one
`D`. The invariant asserted is `health === maxHealth` at spawn, so any decrease is the
bridge's write and nothing else.

### 2.2 Observable 2 — `gateBossDefeated` returns true and the machine advances (MET)

```
FINAL-DEFEAT defeatedAtTick=10703 stageState=PORTAL_SPAWNED regionIndex=2 encounterCount=1
```

`gateBossDefeated` (`stage-system.ts:357`) went `false → true` at tick **10703**, and
`world.stage.state` advanced **`GATE_ENCOUNTER → PORTAL_SPAWNED`** — the gate opened,
which is `R-1.8`'s whole purpose. `regionIndex` stayed `2` because the region only
advances when the *portal* is activated, which needs the player to walk to it; that
walk is not this change's.

### 2.3 Observable 3 — `classic-run.test.ts` (NOT MET, measured reason)

```
$ pnpm exec vitest run tests/headless/classic-run.test.ts
[classic-run] after 9901 ticks: phase=RUN_ACTIVE stageState=PORTAL_SPAWNED outcome=null
  regionIndex=1 regionClearAwards=0 portalChargeTicks=0 finalGateTriggered=false
  bossEncounters=0 runTimeS=666.6666666666666
[classic-run] region 1 REGION_COMPLETE at tick 9900 (waves=5); budget is 40000
 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
```

**Identical to `task-4`'s baseline (`1 failed | 2 passed (3)`), and this is the
correct result.** The reason is blocker A, unchanged and independent of this change:
the fixture's tape is identically zero (`classic-run.test.ts:93-95`: `move: {x:0,y:0}`
for every `seq`), so `portalChargeTicks` stays `0`, `regionIndex` stays `1`, and
`bossEncounters=0` for the whole 40,000-tick budget. **The fixture never reaches a
boss, so it cannot observe the bridge at all.** Measured independently: a probe
driving the same fixture's tape for 40,000 ticks reported `regionIndex=1
bossEncounters=0 outcome=null`. Tuning the tape is out of bounds
(`M7.5-KICKOFF.md` §10), so it is reported, not changed.

**Observable 1 and 2 are NOT observable through this command.** They are measured by
driving the machine to the gate (a temporary probe, deleted) and by
`tests/unit/boss/boss-damage-bridge.test.ts`, which reaches the gate through the real
`BossStartSystem` path.

### 2.4 Observable 4 — typecheck, lint, Prettier

```
$ pnpm run typecheck
> tsc --noEmit
(exit 0, no output)

$ pnpm run depcruise
✔ no dependency violations found (302 modules, 1204 dependencies cruised)

$ pnpm exec eslint --no-error-on-unmatched-pattern src tests *.config.ts *.config.cjs .eslintrc.cjs
(exit 0, no output)
```

`pnpm run lint` **exits 1**, and the only thing that fails is Prettier:

```
$ pnpm run lint
...
Checking formatting...
[warn] tests/harness/input-tape.ts
[warn] tests/headless/control-tape.test.ts
[warn] tests/unit/combat/store-class-guard.test.ts
[warn] Code style issues found in 3 files. Run Prettier with --write to fix.
```

Those **3 are the pre-existing M7.5 files** named in the task, and they are **not
mine** — left alone (`AGENTS.md` §5: a change is scoped to its own work). **All six
files this change touches pass Prettier individually:**

```
$ pnpm exec prettier --check src/sim/boss/boss-target-damage.ts src/sim/boss/index.ts \
    src/sim/systems/damage-system.ts src/sim/spawn/boss-materialisation.ts \
    tests/unit/boss/boss-damage-bridge.test.ts tests/unit/spawn/boss-materialisation.test.ts
Checking formatting...
All matched files use Prettier code style!
```

My first pass **did** fail Prettier on three of my own files; they were fixed with
`prettier --write` and re-checked — the output above is the after-state.

### 2.5 Observable 5 — both directions, with the no-regression count

**Direction 1 (boss damage reaches the FSM):** §2.1 and §2.2, plus 15 tests in
`tests/unit/boss/boss-damage-bridge.test.ts`, which drive a real sim to the gate
through `BossStartSystem` and enqueue real instances.

**Direction 2 (non-boss damage unchanged):**

```
$ pnpm exec vitest run tests/unit/boss/ tests/unit/spawn/ tests/unit/combat/ tests/unit/systems/
 Test Files  57 passed (57)
      Tests  690 passed (690)
```

```
$ pnpm run test:determinism
 Test Files  9 passed (9)
      Tests  54 passed (54)
```

```
$ pnpm exec vitest run tests/unit/boss/boss-damage-bridge.test.ts tests/unit/spawn/boss-materialisation.test.ts
 Test Files  2 passed (2)
      Tests  24 passed (24)
```

The bridge's own file asserts direction 2 directly: a non-boss target's `Health` row
moves by the instance's damage, the boss's FSM is **untouched** when a non-boss is
hit, and a world with **no** encounter at all still damages ordinary entities.

**One failure in the full `tests/unit/` run, and it is NOT this change's:**

```
$ pnpm exec vitest run tests/unit/
 Test Files  1 failed | 136 passed (137)
      Tests  1 failed | 1582 passed (1583)

FAIL tests/unit/build/ability-registry.test.ts > no sim or registry source names a concrete ability id (R-10.14)
  - []
  + [ "/Users/kylewang/projects/HORDEN/src/sim/spawn/boss-materialisation.ts: names \"cinder_bolt\"" ]
```

**Proven pre-existing by reverting my header edit in place and re-running:** the test
fails identically with `task-4`'s original header text (7 tests, `1 failed | 6
passed`), because the offending token is at
`boss-materialisation.ts:102` — inside a comment block that `task-4` wrote and that I
did not touch. The token is `cinder_bolt` in the sentence *"against a `cinder_bolt`
range of 16 m"*. **I did not fix it**: that file is outside `task-5`'s write scope
(`src/sim/boss`, `damage-system.ts`, `stage-system.ts`, the rulebook, evidence) and it
is `task-4`'s defect, not mine. It is reported here for the coordinator.

---

## 3. The tests, and why they are not vacuous

`tests/unit/boss/boss-damage-bridge.test.ts` — 15 tests, two groups:

- **Through a live sim** (10): `fsm.health` moves off its spawn value; falls
  monotonically across repeated hits; moves by the **same amount** as the `Health`
  row; a lethal hit floors at `0`; `health <= 0` is reachable; `damageCapPerHit = 0`
  is uncapped and a hit lands in full; a hit during the i-frame window does **not**
  move health; and the three non-boss no-regression cases.
- **At the unit level** (5): the two branches stay distinct — a locked instance is
  discarded with its cap/stacks left alone, an `ACTIVE` boss gets the cap verbatim and
  halved stacks, a `0` cap is **not** a lock, and `recordBossDamage` subtracts exactly
  `healthDamage` and floors at `0`.

**Mutation-tested, because `AGENTS.md` §4 says a test that still passes when the
implementation body is deleted is a defect.** Four mutations, each applied in-place
and reverted (restore verified byte-exact with `diff`), all re-measured at the frozen
revision:

| Mutation | Tests that fail |
|---|---|
| `recordBossDamage` becomes a no-op (the original defect: no writer) | **8 of 15** |
| `damageCapPerHit === 0` treated as a lock (the `R-12.10`/`R-8.11` conflation) | **7 of 15** |
| the `R-8.11` lock removed (the bridge writes unconditionally) | **2 of 15** |
| the boss halving dropped (stacks written raw, `R-12.10` ignored) | **1 of 15** |

Every branch the change introduces is therefore pinned by at least one test that
fails when that branch is removed.

**One of these measurements was wrong the first time, and it is worth the space.**
The halving mutation was first attempted through a `bash` function whose mutation
script was passed in a double-quoted argument; bash's quoting ate the `"` around
`"boss"`, the script's `assert old in s` threw, **the mutation was never applied**,
and the suite reported `15 passed` — which reads exactly like "the tests are vacuous".
The `AssertionError` was visible on stderr and was caught only because the output was
read rather than skimmed. Re-run through a script file, with `MUTATION APPLIED`
printed and the mutated line grepped **before** trusting the number, it fails
**1 of 15**. A mutation that silently does not apply and a test suite that silently
does not check are indistinguishable in the result, which is the §6 failure mode
stated in the file's own words.

**The halving branch is pinned by exactly one bridge-level test** — the honest count,
stated rather than padded. It is sufficient because the halving *rule* itself has 21
tests in `tests/unit/spawn/boss-damage-rules.test.ts` (which `pnpm exec vitest run
tests/unit/spawn/boss-damage-rules.test.ts` reports as `Tests 21 passed (21)`); what
the bridge adds and what that one test pins is the *pass-through* — that the halved
counts actually reach the instance the pipeline reads.

`tests/unit/spawn/boss-materialisation.test.ts` — 9 tests — is the **owed `R-12.1`
test**; see §4.2.

---

## 4. The two owed items

### 4.1 The `R-11.15` amendment — WRITTEN (`R-11.21`)

`docs/design/01-core-rules.md` gained **`R-11.21 — Anchor placement for a one-shot
spawn`**, **appended** to the end of §11 (after `R-11.20`), +15 lines, **0 deletions**.
Append-only, no existing ID renumbered (`AGENTS.md` §1). It states:

- `R-11.15`'s recovery *"the spawn is skipped this tick (`R-18.3`)"* **assumes a spawn
  that retries**; a gate boss is materialised on exactly one tick, so "skip" cancels
  the placement rather than deferring it;
- for a one-shot spawn the search **continues past a floor-violating anchor** and
  takes the nearest anchor that is both within `SPAWN_ANCHOR_MAX_M` **and** clears
  `SPAWN_MIN_PLAYER_DIST_M`;
- the floor is **never waived** — if no anchor satisfies both, the spawn is still
  skipped;
- the tie-break is the lower-ranked anchor, so the choice is a pure function of the
  authored anchor set and the player's position, with no RNG and no sort;
- the rule adds **no new constant** and changes **no existing value**.

This records the choice the coordinator ratified, with `task-4`'s measurement
(`(23.379, −23.379)` → nearest anchor `(30, −10)` at `14.92 m`, inside the `15 m`
floor). `R-11.21` is asserted in `tests/unit/spawn/boss-materialisation.test.ts`,
including the rejection case and the "all anchors inside the floor → `undefined`,
never the nearest anyway" case.

### 4.2 The missing `R-12.1` test — WRITTEN

`boss-materialisation.ts`'s header cited *"the `R-12.1` test beside this module"*,
which did not exist. Its own claim was specific: *"it materialises a boss and asserts
the row's `tier` equals the value the drain would write for the same tier."*
`tests/unit/spawn/boss-materialisation.test.ts` (9 tests) is that test. It asserts:

- all three rows land at the caller's handle, and the `Health` row carries the
  **encounter's** `R-12.11`-scaled `maxHealth`, not `def.baseMaxHealth` (asserted
  against a value chosen so it cannot coincide with the base);
- the `tier` column equals the drain's encoding for the same tier (the header's claim);
- `faction` is `0` and `spawnAnchorIdx` is `NO_ANCHOR_INDEX`;
- `R-11.15`'s floor **rejects** the `14.92 m` anchor and the search continues to one
  that clears it; the returned anchor is within `SPAWN_ANCHOR_MAX_M`; a tie resolves
  identically across repeated calls;
- an unplaceable anchor yields `undefined`, **no** `Transform` row, and
  `transformRow: false` — never a fabricated origin.

The header's citation was **updated to name the test file**, so it no longer cites
something absent.

---

## 5. What I could not verify

- **That the run terminates end-to-end through the shipped fixtures.** Observable 3
  is `NOT MET` and the reason is measured: the fixture's tape never leaves the origin,
  so `bossEncounters=0`. I reached the gate with a temporary probe, not with the
  fixture, and the fixture is out of bounds to tune.
- **Anything beyond region 2's gate, end to end.** I measured the gate opening
  (`GATE_ENCOUNTER → PORTAL_SPAWNED`). Whether the *portal* charge, the region-3
  transition and the final boss then run to `RUN_RESULTS` is **unmeasured** — the
  portal needs the player to walk to it, and the shipped fixture does not walk. This
  is the sibling document's open item, now one step narrower.
- **The boss fight with the game's real weapons.** My probe enqueued damage instances
  directly rather than driving `TargetingSystem → planFires → projectile`. `task-4`
  measured that full path into the `Health` row; I measured the bridge from the queue
  onward. The two are adjacent but I did not re-measure the targeting half.
- **`R-12.12`'s summon/adds damage and `R-12.8`'s hazards against a boss.** The bridge
  applies to every instance whose target is a boss, so hazards are covered by
  construction, but I did not measure a hazard instance against a boss.
- **The `tests/unit/build/ability-registry.test.ts` failure.** I proved it pre-existing
  by reverting my header text, but I did not fix it (outside my write scope) — see
  §2.5. A reader of my diff will see me editing the file that test flags, so this is
  called out explicitly rather than left to be discovered.
- **The full `pnpm run test` suite.** Not run, per the task's instruction (other work
  in flight; contention flips slow tests against their caps). The narrow suites above
  are the ones on the touched import path, plus `tests/unit/` and the determinism
  suite.

---

## 6. Exact commands and their measured results

| Command | Result |
|---|---|
| `pnpm run typecheck` | exit 0, no output |
| `pnpm run depcruise` | `✔ no dependency violations found (302 modules, 1204 dependencies cruised)` |
| `pnpm exec eslint --no-error-on-unmatched-pattern src tests *.config.ts *.config.cjs .eslintrc.cjs` | exit 0, no output |
| `pnpm run lint` | **exit 1** — ESLint clean, depcruise clean, Prettier reports **3** files, all pre-existing and not mine |
| `pnpm exec prettier --check <my six files>` | `All matched files use Prettier code style!` |
| `pnpm exec vitest run tests/unit/boss/boss-damage-bridge.test.ts` | `Test Files 1 passed (1)` / `Tests 15 passed (15)` |
| `pnpm exec vitest run tests/unit/spawn/boss-materialisation.test.ts` | `Test Files 1 passed (1)` / `Tests 9 passed (9)` |
| `pnpm exec vitest run tests/unit/boss/ tests/unit/spawn/ tests/unit/combat/ tests/unit/systems/` | `Test Files 57 passed (57)` / `Tests 690 passed (690)` |
| `pnpm exec vitest run tests/unit/` | `Test Files 1 failed \| 136 passed (137)` / `Tests 1 failed \| 1582 passed (1583)` — the 1 is pre-existing, §2.5 |
| `pnpm run test:determinism` | `Test Files 9 passed (9)` / `Tests 54 passed (54)` |
| `pnpm exec vitest run tests/headless/classic-run.test.ts` | `Test Files 1 failed (1)` / `Tests 1 failed \| 2 passed (3)` — **unchanged from baseline**, §2.3 |

The full `pnpm run test` suite was **not** run, per the task's explicit instruction.

---

## 7. Bottom line for the coordinator

- **Defect 2 is closed and measured.** `fsm.health` now moves with the damage that
  lands on the boss's `Health` row — same amount, same tick — and
  `gateBossDefeated` returns true. The stage machine was observed advancing
  `GATE_ENCOUNTER → PORTAL_SPAWNED` at tick 10703.
- **`R-6.13` is untouched and there is no second damage path.** The bridge writes the
  cap and the boss-halved stacks onto the instance and lets the pipeline's own `5c`
  and `5b` evaluate them; the only arithmetic it performs is `health − healthDamage`,
  which is `R-6.9`'s own quantity.
- **`R-12.10` and `R-8.11` are asserted as two separate branches**, and a mutation
  that conflates them fails 7 tests.
- **Job 1 as a whole is still `NOT MET` against `classic-run.test.ts`**, for a third,
  measured, independent reason: the fixture's tape is zero, so no run on that command
  reaches a boss. `task-4`'s blocker A is unchanged. **The bridge is measurably
  sufficient at the gate; the shipped fixture cannot see it.**
- **Two debts paid:** `R-11.21` appended to the rulebook, and the `R-12.1` test
  written with the header's citation corrected.
- **One finding for the coordinator, not fixed here:** `tests/unit/build/ability-registry.test.ts`
  fails on `boss-materialisation.ts:102` naming `cinder_bolt`, pre-existing and in
  `task-4`'s file, outside this task's write scope. Fixing it is a one-word comment
  edit to a file another task owns.