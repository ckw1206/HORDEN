# M7.5 Job 1 — Option A applied, and where the run stops now

**Worker:** `w4-job1-finish`. **Revision:** `a6dc76b` + the authored tree.
**Predecessor:** W1 measured the causal chain and stalled before applying the fix;
`JOB1-CAUSAL-CHAIN.md` is the coordinator's write-up of W1's raw output. **Its size is deliberately
not quoted here** — it grew when the coordinator appended the link-3 correction, and a document that
quotes its sibling's line count is quoting a number the next edit invalidates (this milestone's
named hazard; the original text here said "127 lines", which was stale by the time it was read).
This file **finishes the job**: it applies Option A, re-measures, and reports where the
run stops now.

**Headline.** Option A is applied and both fixtures run with a declared creature. **G1
still does not pass.** The chain's LINKS 1 and 3 are now **refuted by measurement**, and
the binding stop is a **fourth link the chain does not name**: the gate boss
`guardian_rootbeast` is bound into the `Boss` store with **no `Enemy` row, no `Transform`
row, no `Health` row, and no spatial-grid entry**, so it can never be targeted, never be
damaged, and never die.

---

## PART 1 — Option A, applied

### The change

`creatureId: "fix_creature"` → `creatureId: "emberling"`, at all six sites:

```
$ grep -n "creatureId" tests/headless/classic-run.test.ts tests/headless/survival-run.test.ts
tests/headless/classic-run.test.ts:190:      creatureId: "emberling",
tests/headless/classic-run.test.ts:275:      creatureId: "emberling",
tests/headless/classic-run.test.ts:316:      creatureId: "emberling",
tests/headless/survival-run.test.ts:196:      creatureId: "emberling",
tests/headless/survival-run.test.ts:298:      creatureId: "emberling",
tests/headless/survival-run.test.ts:352:      creatureId: "emberling",
```

**Fixture-only.** No production file was touched. `git status` shows exactly two test
files changed for Part 1, plus the two new harness/test files named below.

**Both fixtures or neither — and both, with a reason.** There is no asymmetry to justify:
`findCreatureLoadout` (`src/sim/progression/start-loadout-caller.ts:82-89`) is the single
lookup both fixtures fail against, `CREATURE_LOADOUT` (`:69-76`) is the single literal it
scans, and `bootstrap.ts:603` calls `publishStartingLoadout(world, config.creatureId)` —
the same composition-root call for both modes. The six sites are one defect written six
times. Changing only one would have left the other measuring a different world for no
stated reason.

**No assertion was weakened.** The diff on both files is six string literals and nothing
else:

```
$ git diff --stat tests/headless/classic-run.test.ts tests/headless/survival-run.test.ts
 tests/headless/classic-run.test.ts  | 6 +++---
 tests/headless/survival-run.test.ts | 6 +++---
 2 files changed, 6 insertions(+), 6 deletions(-)
```

### Measured effect — `slots` moves NULL → 4, and the run still does not terminate

```
$ pnpm exec vitest run tests/headless/classic-run.test.ts
[classic-run] after 9901 ticks: phase=RUN_ACTIVE stageState=PORTAL_SPAWNED outcome=null
  regionIndex=1 regionClearAwards=0 portalChargeTicks=0 finalGateTriggered=false
  bossEncounters=0 runTimeS=666.6666666666666
[classic-run] region 1 REGION_COMPLETE at tick 9900 (waves=5); budget is 40000
 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
```

**This is bit-identical to the pre-Option-A baseline** (`BASELINE-MEASUREMENT.md:15-19`).
Option A changes nothing observable **in the fixture**, because the fixture's tape is still
identically zero (`classic-run.test.ts:93-95`) and the player never leaves the origin. That
is TRAP 2, still live after Option A — and it is why the fixture reading alone cannot
decide whether Option A did anything at all. The seeking tape is what decides it.

---

## PART 2 — where the run stops now, measured

### The instrument

`tests/harness/input-tape.ts` (130 lines) — W1's seeking tape. It steers to a target XZ and
zeroes input inside an arrival radius; it reads the anchor from the production accessor
`requireRegion(id).portalAnchors[0]`, consumes no RNG and holds no floating-point state.

**Its header cited `tests/headless/control-tape.test.ts`, which did not exist.** That file
is now written (197 lines) and green in both directions:

```
$ pnpm exec vitest run tests/headless/control-tape.test.ts
[control-tape] ZERO: px=0 pz=0 maxCharge=0 distanceToAnchor=35.355
[control-tape] SEEKING: peakTick=9990 peakStage=PORTAL_CHARGING px=23.378914 pz=-23.378914
  maxCharge=89 distanceToAnchor=2.292561 endTick=12000 endStage=WAVE_ACTIVE endRegion=2
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

The two halves are the counterfactual pair the header claims: same seed, same fixture,
**tape the only varied axis**. With the zero tape the player is at the origin, 35.355 m from
the anchor, `maxCharge=0`. With the seeking tape the player parks 2.2926 m from the anchor
(inside `PORTAL_ACTIVATION_RADIUS_M = 3.0`) and the charge reaches **89**, one short of
`PORTAL_CHARGE_TICKS_REQUIRED = 90` — the value the rule names, asserted against the
imported constant rather than a number invented here.

*Two corrections are recorded in that file rather than deleted from it, because both are
this milestone's own defect class.* The first version drove 2000 ticks and measured
`maxCharge=0` **with the player already correctly parked 2.29 m from the anchor** — the tape
was right and the window was too short, because the portal is not placed until tick 9901;
a null result that could not distinguish "the tape failed" from "the portal did not exist
yet". The second sampled the player position at the *end* of the drive, by which time the
released portal had advanced the run into region 2, and reported `distanceToAnchor=80.63`
against region 1's anchor. Both are now measured on the tick the charge peaked.

### The stop, with the seeking tape and a real creature

```
$ pnpm exec vitest run tests/headless/_w1scratch/w4probe.test.ts   (W4 probe, since deleted)
P1: terminal=false tick=40000 phase=RUN_ACTIVE stage=GATE_ENCOUNTER region=2 awards=1
  maxCharge=89 bosses=1 maxEnemies=251 nowEnemies=251 finalGate=false outcome=null
  px=23.379 pz=-23.379
P1 transitions: t1:WAVE_ACTIVE|1|0|0 -> t9900:REGION_COMPLETE|1|0|0
  -> t9901:PORTAL_SPAWNED|1|0|0 -> t9902:PORTAL_CHARGING|1|0|0
  -> t9991:REGION_ENTER|2|1|0 -> t9992:WAVE_ACTIVE|2|1|0
  -> t19711:WAVE_COMPLETE|2|1|0 -> t19891:REGION_COMPLETE|2|1|0
  -> t19892:GATE_ENCOUNTER|2|1|0 -> t19893:GATE_ENCOUNTER|2|1|1
```

**The stop is exactly where W1 measured it: `GATE_ENCOUNTER`, region 2, tick ~19893, with
the Guardian spawned and never dying.** W1's stop did **not** move under Option A — and the
transitions table now says why precisely: Option A is necessary but the tape is what carries
the run from tick 9901 to 19893, and nothing after.

### The four links, each re-measured at this revision

**LINK 1 — CONFIRMED, and now repaired.** `fix_creature` → `findCreatureLoadout` returns
`undefined` → `publishStartingLoadout` returns `null` → `AbilitySystem` returns at
`slots === null` (`src/sim/abilities/ability-system.ts:122`). With `emberling` the slots are
built. Measured at the gate:

```
B2 gate tick=20093 bossStoreHandles=[253] encounters=1
B2 slot0 target=null cinderBolt.range=16 targetFilter=enemy
   (from the p5c probe below, same revision:)
P5 t=3000 enemies=78 slot0Target=78 px=23.38 pz=-23.38 WAVE_ACTIVE
```

**LINK 2 — CONFIRMED.** `planFires(slots, hasTarget)` → `hasResolvedTarget` →
`slotHasTarget` → `targetHandleFor(sim, slotIndex) !== null`
(`ability-system.ts:148,199-201`; `targeting-side.ts:135-143` (span verified; the sibling doc cites `slotHasTarget` at `:150-152`, also correct — both ranges are real, they name different functions)) — a `Target` row must already
exist.

**LINK 3 — REFUTED. This is the finding that changes the plan.**

The chain states *"BLK-C: zero enemies are ever spawned → no target ever resolves → no
damage"*. **Enemies are spawned, and targets do resolve.** Measured on a **zero tape** with
`emberling`, so the tape is not doing the work:

```
$ pnpm exec vitest run tests/headless/_w1scratch/w4link3.test.ts   (W4 probe, since deleted)
L3 firstTargetTick=666 ticksWithTarget=11335 enemies=250
L3 t=2000 enemies=39 ticksWithTarget=1335 stage=WAVE_ACTIVE px=0
L3 t=4000 enemies=84 ticksWithTarget=3335 stage=WAVE_ACTIVE px=0
L3 t=6000 enemies=157 ticksWithTarget=5335 stage=WAVE_ACTIVE px=0
L3 t=8000 enemies=249 ticksWithTarget=7335 stage=WAVE_ACTIVE px=0
L3 t=10000 enemies=250 ticksWithTarget=9335 stage=PORTAL_SPAWNED px=0
L3 t=12000 enemies=250 ticksWithTarget=11335 stage=PORTAL_SPAWNED px=0
```

**A `Target` row first resolves at tick 666 and is present on 11,335 of 12,000 ticks.**
`enemiesAlive` reaches 250. So *"zero enemies are ever spawned"* is **FALSE at this
revision** — the spawn path is live and has been. The chain's own `maxDamageQueue=0` was
measured at `fix_creature`, where nothing fires *because link 1 is broken*, and it was read
as evidence for link 3. **A confirmed mechanism is not a confirmed cause** — and here the
mechanism itself does not exist.

**What `BLK-C` actually was.** `BASELINE-MEASUREMENT.md:172-176` already carries the
correction for B2: *"`bossEncounters=0` was true on the zero tape **because region 2 was
never reached** — not because the boss path is missing."* The same reading applies to
`BLK-C`. On the **zero tape**, region 1 never completes until tick 9900, the run never
reaches region 2, and **250 enemies is what it takes** — but the population was measured in
region 1 and at tick 600 W1 measured 0. The honest statement is narrower than either: the
spawn path is live; its population is a function of the wave clock and the region, and it
does not go to zero everywhere. What the zero tape cannot do is *finish region 1*.

**LINK 4 — THE BINDING STOP, and the chain does not name it.**

The gate boss is bound into the `Boss` store at handle **253**, and **it has no entity rows
at all**:

```
$ pnpm exec vitest run tests/headless/_w1scratch/w4boss.test.ts   (W4 probe, since deleted)
B2 gate tick=20093 bossStoreHandles=[253] encounters=1
B2   handle=253 healthRow=undefined handles.isAlive=true
B2   handle=253 transformRow=undefined
B2   handle=253 enemyRow=undefined
B2 grid within cinderBolt range 16 of player: 0 entries; handles=[]
B2 nearest 5 in range: []
B2 slot0 target=null cinderBolt.range=16 targetFilter=enemy
B2 after 5000 more: enemies 251 -> 251 bosses=1 fsmHealth=6844.375000000001
```

The mechanism, read from source and confirmed by the rows above:

- `startBossEncounter` (`src/sim/boss/boss-system.ts:302-320`) builds a `BossEncounter` and
  calls `bossStoreFor(world).bind(bossHandle, encounter)` — **that is its only write.** It
  writes no `Enemy` row, no `Transform` row and no `Health` row.
- `TargetingSystem` (order 600) resolves candidates from `world.spatialHash`
  (`src/sim/systems/targeting-system.ts:76,139-141`), which `rebuildSpatialHash`
  (`src/sim/systems/collision-system.ts:50-66`) fills **only from the `Transform` store**.
- The boss has no `Transform` row → **not in the grid** → `buildCandidates`
  (`src/sim/combat/targeting.ts:136-162`) can never return it → `nearest` writes
  `out.handle = null` → no `Target` row → `planFires` returns empty → **the Guardian can
  never be shot.**
- Independently, `DamageSystem` applies damage only through
  `healthStoreFor(world)` (`src/sim/systems/damage-system.ts:104,141-145`); the boss has no
  `Health` row, so even a hit that arrived could not land.

**Both halves are absent, and the FSM health is frozen at its spawn value for the whole
gate**: `fsmHealth=6844.375000000001` at tick 20093 and unchanged at tick 25093.

**Is this W1's O-3, or a different defect?** It is **O-3 made binding, and wider than O-3
as recorded.** O-3 names *"the absent boss `Health` row"* and reports the boss handle as
**251**. At this revision the boss handle is **253** — and handle 251 carries a *live enemy*
row (`healthRowAtGuardian={"health":12,...}`), so W1's handle was almost certainly read from
a different sampling point or a different entity. The corrected statement is that **three**
rows are absent at the boss handle, not one, and the missing `Transform` row is what makes
it untargetable — the missing `Health` row alone would still let it be shot and still show
the same frozen FSM.

**This is new information, and it is reportable as new.** W1 patched the missing `Health`
row and measured nothing changed — correct, and *predicted* by this result: with no
`Transform` row the boss is still unreachable by `TargetingSystem`, so arming its health
cannot make it die. O-3's counterfactual was run against the wrong half of the pair.

**Disposition: BLOCKED, with cause, escalated — not fixed.** `src/sim/boss/**` and
`src/sim/systems/damage-system.ts` are outside every author's write scope on this milestone
(`BASELINE-MEASUREMENT.md:242-245`), and inventing an entity-allocation path for the boss is
`AGENTS.md` §5 scope. The distinction the kickoff demands is answered plainly: **this is a
MISSING CALLER, not absent logic.** `startBossEncounter` exists, is registered, is called at
`boss-start-system.ts:170` and does fire — the boss *is* spawned and *is* in the store. What
has no caller is **any step that materialises the boss as an entity**: the spawn path
allocates the `Enemy`/`Transform`/`Health` rows for wave enemies, and no equivalent runs for
the boss handle.

### The G1 verdict

**G1 does not pass, and it cannot pass by repairing links 1–3.** The run is not stalled at
9901 any more — it reaches region 2 and starts the gate encounter at 19893 — but *"a run
that reaches tick N with more enemies but no terminal state is not progress; it is the same
defect with a larger N"* (`M7.5-KICKOFF.md:229-230`). This is that, named precisely.

---

## PART 3 — B1 / B2 / B3 disposition table, re-measured at this revision

Each row is decided on a **measured observable**, never on the existence of a code path.

| Blocker | Disposition | The observable that decides it, and the command |
|---|---|---|
| **B1** portal charge | **STILL-LIVE in the shipped fixture; FIXED in the sim** | The sim's writer works — `pnpm exec vitest run tests/headless/control-tape.test.ts` → `SEEKING: maxCharge=89 distanceToAnchor=2.292561 endRegion=2`, against `ZERO: maxCharge=0 distanceToAnchor=35.355` on the same seed. **But the terminal fixture still measures `portalChargeTicks=0`** (`classic-run.test.ts`: *"after 9901 ticks ... portalChargeTicks=0"*), because its tape is still the identically-zero `frame()` at `:93-95`. **The blocker is in the fixture's tape, not in the sim** — and the fixture is unchanged, so B1's symptom is unchanged. |
| **B2** boss encounter | **STALE prose, LIVE mechanism, and the gate really is the stop** | All three sub-claims are false at this revision (`BASELINE-MEASUREMENT.md:163-179`, re-confirmed): two `run.outcome` writers; `BossStartSystem` registered at `registry.ts:63,224` order 250; `drainSpawnRequests` called at `boss-start-system.ts:132`. Measured now: `bosses=1` at tick 19893 on the seeking tape, so the encounter **starts**. What B2's symptom hid is that starting is all it does — see the LINK 4 probe: no `Enemy`/`Transform`/`Health` row, not in the grid. |
| **B3** Survival termination | **STILL-LIVE, and DESIGN-SILENT** | `pnpm exec vitest run tests/headless/survival-run.test.ts` → *"after 43200 ticks: phase=RUN_ACTIVE outcome=null stageState=WAVE_ACTIVE nextSurvivalBossAtS=900 bossCycleIndex=0 bossEncounters=0 runTimeS=720"*, unchanged by Option A. `stepSurvivalCadence` (`stage-system.ts:591`) advances the cadence and mirrors only `nextSurvivalBossAtS`/`bossCycleIndex` (`:614-615`); `startBossEncounter`'s only production caller is `boss-start-system.ts:170`, and `:137` returns early for `"survival"` by design (`R-1.12`). **MISSING CALLER, not absent logic.** Whether Survival is *supposed* to have a termination path is a design question (`O-2`), reserved to the owner — **not fixed, escalated, unchanged.** |

**`not-applicable` appears nowhere in this table, and that is the finding**: all three
blockers are still live *as symptoms*, and the reason is that the shipped fixtures still
have the zero tape. Option A removed the loadout defect; the tape, the boss, and the
Survival design silence remain.

---

## Housekeeping

```
$ rm -rf tests/headless/_w1scratch
$ git status --short | grep -c "_w1scratch"
0
$ ls tests/headless/
classic-run.test.ts  control-tape.test.ts  hash-stability.test.ts
region-clear-awards.test.ts  survival-run.test.ts
```

**All 19 W1 scratch files, plus W4's three probes, are deleted.** Every probe cited above
was deleted after its output was captured into this file as **output**, not as a test.

```
$ pnpm run typecheck
> tsc --noEmit
(exit 0)
```

## What was changed

| File | Change | Lines |
|---|---|---|
| `tests/headless/classic-run.test.ts` | `fix_creature` → `emberling`, 3 sites | 3 changed |
| `tests/headless/survival-run.test.ts` | `fix_creature` → `emberling`, 3 sites | 3 changed |
| `tests/headless/control-tape.test.ts` | **new** — the two-directional evidence `input-tape.ts` cites | 197 |
| `tests/harness/input-tape.ts` | unchanged; its citation now resolves | 130 |

**No production file was touched by this work.**

## What I could not verify

- **That the boss defect is the only remaining stop.** I measured the run to tick 40,000
  (region 2, `GATE_ENCOUNTER`) and to 60,000 in the P6 trace with `stage=GATE_ENCOUNTER`,
  `bosses=1`, `bossRowHp=NO-ROW`, frozen. Regions 3 and the final boss were never reached,
  so any stop beyond region 2 is **unmeasured**.
- **The boss handle's provenance.** W1 reported 251 and I measure 253 at the same nominal
  tick; handle 251 carries a live 12-HP enemy row. I did not reproduce W1's sampling point.
  The three-row absence at 253 is measured; the disagreement with W1's 251 is **not
  resolved** and is recorded rather than smoothed over.
- **Whether the run terminates once the boss is materialised.** That requires a production
  change I am not authorised to make, so link 4's sufficiency is **not shown** — only its
  necessity.
- **`pnpm run lint`** was not run; `pnpm run typecheck` was, and passed.