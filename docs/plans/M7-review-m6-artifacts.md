# M7 review round 1 — M6's implementation artifacts

**Reviewer:** `m7-r1-m6-artifacts` (fresh session; author's rationale, report and self-assessment not seen).
**Frozen revision:** `9faa981` (M6's closing commit).
**Private measurement copy:** `/tmp/m7r1-frozen`, built with `git archive 9faa981 | tar -x -C /tmp/m7r1-frozen` per m7-r2's method note. **All measurements below were taken there**, not in the shared worktree and not in the live tree.

## 0. The freeze, verified twice

Verified at dispatch and again at report time. All five files identical both times:

```
$ shasum -a 256 src/sim/systems/movement-system.ts src/sim/systems/boss-start-system.ts \
    src/sim/systems/run-termination-system.ts src/sim/session/run-termination.ts \
    src/sim/progression/run-result.ts
20fc905c65840c51c1073100a6573bf4973bf4892a23f4934eaee5baa68e70c6  src/sim/systems/movement-system.ts
60b29f47625a97ef0f49b353baed222e89068bd4b64a66d7fd2c33dfd5a9d017  src/sim/systems/boss-start-system.ts
a6cc46c397b5f1fd996881aab7e6d3fdc967f39a5f95c3b412d5dcd78017d9b7  src/sim/systems/run-termination-system.ts
daa1a8b2cc3da9d550ebfd6746afb0efdae355c0e7f7405ac2eaae1649e7d01d  src/sim/session/run-termination.ts
f22ed944f0bd07c36610060a42a768858461c1bbf66082e9e7f825694e2d878f  src/sim/progression/run-result.ts
```

All five match the dispatch hashes exactly. No file moved. `HEAD` is `08a3db8`; the `9faa981..HEAD` diff is six docs files, no source.

I mutated two of these files **inside the private copy only**, to run the mutation proofs §3 and §4 below, and restored both to their exact frozen hashes (`shasum` re-verified above). The live working tree was never mutated by me.

## 0.1 A correction to the record: the gate is NOT non-deterministic

The dispatch says the gate is non-deterministic ("measured 3, then 4, then 7 failures"). I reproduced a flaky gate **only in the contaminated shared worktree** (`/tmp/horden-9faa981`), where I measured `16 / 6 / 15` failures with three different failing sets — because other members' in-flight files were appearing in it.

In the private frozen copy the suite is **fully deterministic**:

```
$ for i in 1 2 3; do pnpm exec vitest run; done      # full suite, 3 runs
Tests  2 failed | 1744 passed (1746)      <- run 1
Tests  2 failed | 1744 passed (1746)      <- run 2
Tests  2 failed | 1744 passed (1746)      <- run 3
FAIL  tests/headless/classic-run.test.ts > ... drives a Classic run to a TERMINAL state ...
FAIL  tests/headless/survival-run.test.ts > ... drives a Survival run past its first periodic boss ...
```

Identical count **and** identical set across all three runs: `Test Files 2 failed | 167 passed (169)`.

The slice alone (`tests/headless tests/unit/movement`) is likewise stable across three runs: `Tests 2 failed | 32 passed (34)`, same two tests every time.

**Consequence for the review:** the "run it three times and compare the set" instruction is satisfied, but its premise does not hold on a clean checkout. A flaky gate reported from a shared worktree is a measurement artifact, not a property of `9faa981`. This matters because a flaky-gate claim would otherwise be used to excuse the two hard failures below as noise — **they are not noise; they are deterministic and they are the M5/M6 terminal-run gate.**

---

## 1. B1 — `PlayerMovementSystem` writes the position mirror — **CLOSED, verified, and mutation-proven by a *different* test than M6 cites**

**Claim** (`movement-system.ts:302-303`): *"writes the result to `world.progression.playerX/Y/Z`, the run's canonical player position."*

**Verified.** The writer exists (`:396-398`) and runs in a live run — the claimed probe line reproduces **exactly**:

```
$ pnpm exec vitest run tests/unit/movement/portal-charge.test.ts
[B1-probe] portalSpawnTick=9901 firstChargeTick=9902 posAtFirstCharge={25.02,0.00,-25.02}
           maxChargeTicks=89 advancedToRegion2At=9991 regionClearAwards=1 regionIndex=2
           stageState=REGION_ENTER
 ✓ tests/unit/movement/portal-charge.test.ts (1 test)
```

`posAtFirstCharge={25.02,0.00,-25.02}` against the claimed `{25.02,0.00,-25.02}`, and the region-1 anchor is `{25,0,-25}` — the player really did travel the 35.36 m that `15-roadmap.md` §5 recorded as permanently unreachable. **The B1 claim is true.**

**Mutation proof (the discriminating half).** I reverted B1's writer in the private copy:

```
$ python3 -c '...replace the three run.playerX/Y/Z assignments with a comment...'
$ pnpm exec vitest run tests/unit/movement/portal-charge.test.ts
[B1-probe] portalSpawnTick=9901 firstChargeTick=-1 posAtFirstCharge={} maxChargeTicks=0
           advancedToRegion2At=never regionClearAwards=0 regionIndex=1 stageState=PORTAL_SPAWNED
 × portalChargeTicks becomes > 0, and the run carries into region 2 (R-1.10)
AssertionError: expected -1 to be greater than 0
```

`firstChargeTick=-1`, `maxChargeTicks=0`, never leaves region 1. **`portal-charge.test.ts` genuinely discriminates.** B1 is load-bearing and its end-to-end test is honest. (Restored; hash re-verified.)

## 2. B2 — `startBossEncounter` has a production caller — **CLOSED and mutation-proven**

**Claim** (`boss-start-system.ts:5-11`): before this system *"`startBossEncounter` … had exactly **one** caller in `src/` — `src/app/dev/fight-lab.ts:366`, a dev lab. `bossEncountersFor(world)` therefore returned `[]` in every real run."*

**Verified, both directions.** The caller now exists at `boss-start-system.ts:170`, and the test asserts the positive, the negative and the idempotence:

```
$ pnpm exec vitest run tests/unit/spawn/boss-start.test.ts
 ✓ (5 tests)     # includes "NO encounter starts before the gate" and
                 # "Survival never starts a region gate encounter"
```

**Mutation proof.** Reverting the production caller in the private copy:

```
$ # replace the startBossEncounter(...) line with void statements
$ pnpm exec vitest run tests/unit/spawn/boss-start.test.ts
 × R-1.8: bossEncountersFor is NON-EMPTY once the region-2 gate is up
 × R-1.8: the encounter start is idempotent — it does not re-bind every tick
 ✓ R-1.8: NO encounter starts before the gate (the negative direction)
 ✓ R-1.12: Survival never starts a region gate encounter
 × R-12.1: the started encounter is bound to a REAL entity handle
AssertionError: the gate must start exactly one encounter: expected +0 to be 1
Tests  3 failed | 2 passed (5)
```

Three failures on the mutant, **and the two negative-direction tests still pass** — so this control both fires on the broken arm and stays quiet on the sanctioned one. This is the strongest artifact in the slice. (Restored; hash re-verified.)

### 2.1 A stale-claim defect the claim sits next to — MEDIUM

Found by the defect-class sweep (a name/line nobody maintains any more). Two files quote `boss-start-system:148` as the `handles.alloc()` site:

- `src/sim/session/run-termination.ts:79`
- `src/sim/systems/run-termination-system.ts:82`

```
$ sed -n '148p' src/sim/systems/boss-start-system.ts
    );
$ grep -n 'handles.alloc()' src/sim/systems/boss-start-system.ts
153:    const bossHandle = sim.world.handles.alloc();
```

The alloc is at **:153**; **:148** is a closing paren. The same block in `run-termination.ts` also cites `spawn-drain.ts:280`, which *is* correct. This is the "cited line drifted" class, and it is load-bearing here because both blocks are quoted `grep` transcripts presented as measurements. **Fix:** update both citations to `:153`, or drop the line numbers and cite the symbol.

## 3. The B1 counting control is VACUOUS — **HIGH**

**Claim** (`tests/unit/movement/hot-path-allocation.test.ts:149-151`, asserted at `:154` as "mutation-proven" per the dispatch):

```
`[alloc-control] live portal-path ticks with the fixed writer: ${live} ` +
  `(before B1 this count was 0 — the path was never reached)`,
...
expect(live).toBeGreaterThan(0);
```

**The mutation does not produce 0 — it produces 2100, and the test still passes.** I performed the mutation M6 asserted:

```
$ # revert B1's writer in the private copy (the exact change :150 says drives the count to 0)
$ pnpm exec vitest run tests/unit/movement/hot-path-allocation.test.ts
[alloc-control] live portal-path ticks with the fixed writer: 2100 (before B1 this count was 0 — the path was never reached)
 ✓ tests/unit/movement/hot-path-allocation.test.ts (3 tests)

$ # restored
[alloc-control] live portal-path ticks with the fixed writer: 90   (before B1 this count was 0 — the path was never reached)
 ✓ tests/unit/movement/hot-path-allocation.test.ts (3 tests)
```

**The mutant reads 2100 against the fixed 90 — 23× higher, not 0.** The claimed counterfactual is false and the assertion `toBeGreaterThan(0)` cannot detect the defect it names.

**Why it fails, measured.** `livePortalTicks` (`:117`) counts `stage.state === "PORTAL_SPAWNED" || "PORTAL_CHARGING"`. That state is entered by the **wave clock** via `spawnPortal` (`stage-system.ts:382`), which does not read the player position at all. The tape is also **closed-loop** — it reads `p.progression.playerX/playerZ` each tick and steers toward the anchor, so with the writer gone the player stays pinned at the origin, never arrives, and the stage FSM sits in `PORTAL_SPAWNED` **longer**. That is why the mutant count *rises*.

This is exactly the defect `AGENTS.md` §6 names: *"a probe 'proved' a bug using a command that did not change the port… it produced a confident false finding"* — here, a confident **false pass**. The counter measures "the stage machine reached the portal state", while the claim is "the portal path executes because the player moved". The two are independent.

**Concrete fix.** Count the discriminating quantity, not the state name. `portalChargeTicks > 0` (or `result.chargeFraction > 0` inside `stepPortal`) is the quantity that dies when the writer is reverted — proven above, where `portal-charge.test.ts` fails on the same mutant that this control passes. Either fold that assertion in, or delete this control and cite `portal-charge.test.ts` as B1's mutation proof. The structural half of the file (`returnsFreshLiteral`, `:124-141`) is sound and can stay.

**Severity: HIGH.** Not because the code is wrong — B1 is genuinely fixed — but because a control cited as mutation-proof does not discriminate, and `AGENTS.md` §6's whole point is that an unverifiable claim of verification is the defect. It is also the mitigation for the file's own opening worry, so the file currently *appears* to answer a question it cannot.

## 4. `RunTerminationSystem`'s death path cannot fire — **the artifact's own PARTIAL is correct, but its stated cause is wrong and the real cause is worse** — **HIGH**

**Claim** (`run-termination-system.ts:81-88`, `run-termination.ts:75-104`): *"Nothing in this tree damages the player … so the death path is therefore correct, wired, and cannot fire in a live run today."* Reported PARTIAL.

**The conclusion is right and honestly reported. The stated cause is incomplete, and the omitted half is a logic defect, not a missing damage source.**

**4a. The documented cause is stale — the player entity DOES exist** (contradicted by the same revision):

```
$ # the claim's own transcript, reproduced:
$ grep -rn 'handles.alloc()' src/sim/
src/sim/spawn/spawn-drain.ts:280            const handle: EntityHandle = ...
src/sim/systems/boss-start-system.ts:153    const bossHandle = ...
src/sim/player/player-entity.ts:178         const handle = world.handles.alloc();   <- MISSING FROM THE QUOTE

$ grep -n 'allocatePlayerEntity' src/sim/bootstrap.ts
48:import { allocatePlayerEntity } from "./player";
529:  allocatePlayerEntity(world);      <- bootstrapSim allocates the player
```

Live measurement, `9faa981`:

```
TICK0    {"storeNames":["Boss","Enemy","Health","Player","Projectile","StatusEffects","Summon"],
          "hasPlayerStore":true,"liveCount":1,"liveHandles":[1],"playerHandle":1}
AFTER600 {"liveCount":16,"playerHandle":1,
          "healthRecord":{"health":100,"maxHealth":100,"dyingUntilTick":-1},
          "playerDeathTick":null,"playerIsDead":false}
```

The `Player` store exists, the player is live at handle 1 from tick 0, and it carries `R-7.11`'s 100 HP. So **three** sentences are false at `9faa981`:

- `run-termination.ts:75` — *"there is no player entity at all"*
- `run-termination-system.ts:81` — *"there is no player entity"*
- `tests/headless/survival-run.test.ts:54-56` — *"There is no player entity. `world.stores.byName` keys are `['Health',…,'Enemy']` — no `Player` store — and `world.handles.liveCount` is **0** at tick 0."*

Each is falsified by a command the file itself invites. This is defect class 2 from the dispatch: a rule stated in one place and contradicted elsewhere in the artifact — here, contradicted **by the artifact's own sibling module** (`player-entity.ts`, which says the opposite at `:6-14` and `:120-135`).

**4b. The real blocker: the player's slot is freed before its own `R-7.8` lockout expires.** Because the entity now exists, the death path is *addressable* — and it still cannot fire, for a reason nothing in the artifact reports. Forcing the player's health to 0:

```
D1_TIMELINE                       # private frozen copy
121 rows=[1]   hp=0         phase=RUN_ACTIVE ended=false diedAt=121
122 rows=[1]   hp=0         phase=RUN_ACTIVE ended=false diedAt=121
123 rows=[1]   hp=0         phase=RUN_ACTIVE ended=false diedAt=121
145 rows=[]    hp=undefined phase=RUN_ACTIVE ended=false diedAt=121   <- Player row GONE
150 rows=[]    hp=undefined phase=RUN_ACTIVE ended=false diedAt=121
193 rows=[]    hp=20        phase=RUN_ACTIVE ended=false diedAt=121   <- slot recycled by an enemy
200 rows=[]    hp=20        phase=RUN_ACTIVE ended=false diedAt=121
240 rows=[]    hp=20        phase=RUN_ACTIVE ended=false diedAt=121
```

The latch **does** observe the death — `diedAtTick=121` — and yet `ended=false` forever. The player's slot is freed at tick **145**, when its `R-7.6` `DYING` window elapses, but `R-7.8`'s lockout deadline is tick **193** (`121 + PLAYER_DEATH_LOCKOUT_TICKS`, 72 ticks):

| event | tick |
|---|---|
| death first observed (`diedAtTick`) | 121 |
| `CleanupSystem` frees the slot (`DYING` = `DEATH_DURATION_S` = 0.4 s) | 145 |
| `R-7.8` lockout deadline (`+1.2 s`) | **193** |

**The slot is freed 48 ticks before the deadline.** `playerHandle()` then returns `undefined`, `playerDeathTick()` returns `null`, and the run can never end by death — regardless of the lockout. At tick 193 the freed slot is occupied by a **recycled enemy** (`hp=20`), and `handleAt(1)` is an incremented generation (`4294967297`).

The cause is confirmed by counterfactual — the *only* difference is whether the handle keeps resolving:

```
D2_COUNTERFACTUAL {"endedAt":193, "phase":"RUN_RESULTS", "outcome":"lost"}
```

**exactly** `121 + 72`. Nothing else was changed. So the binding cause is the premature free, not the missing damage source.

**Mechanism, located.** `CleanupSystem.finalizeDying` (`cleanup-system.ts:91-117`) walks *every* health record and releases any whose `DYING` window elapsed — with **no player exclusion**. Ordering cannot save it: `RunTerminationSystem@1500` runs before `CleanupSystem@1600`, but the free happens on tick 145 and the deadline is 193, so the race is lost before it starts.

**Why this is worse than the artifact says.** The artifact frames the death path as *correct, wired, and blocked only by an absent damage source* — a statement that `R-11.10` is the one thing missing. That is wrong in a way that matters for M7 planning: **adding a damage source will not make the run end.** The damage source would drive health to 0, `CleanupSystem` would still free the slot at +24 ticks, and the run would still never terminate. This is the same defect class M6 was corrected for once already — *"a confirmed mechanism is not a confirmed cause"* — reproduced inside the artifact that records the correction.

**Concrete fix.** The player must not be released by the `DYING`/cleanup path; `R-7.8` keeps the sim running through the lockout and *then* the run freezes. Smallest reversible option: exclude the player's handle from `finalizeDying` (the world already resolves it via `playerHandleOf`), so the `Health` row survives to the deadline and `RunTerminationSystem` transitions at tick 193 — which the D2 experiment shows is exactly what happens once the row survives. The exclusion must be by handle, resolved from `02` §4.4's `Player` store, not by "index 1".

**Severity: HIGH.** A terminal-state path that silently cannot fire, with `R-7.8` unimplementable in a live run, is on the M7 gate's critical path. Blocker if the gate is judged on the death half; high in any case.

## 5. The "three seams" enumeration is incomplete — **HIGH** (confirms and extends the lead's fourth seam)

Independent verification of `docs/plans/M7-FINDING-fourth-seam.md`. **The lead's finding is correct on its facts, and its mechanism is understated.**

Facts reproduced at `9faa981`:

```
$ grep -rn 'publishStartingLoadout' src/ tests/
src/sim/progression/start-loadout-caller.ts:102:export function publishStartingLoadout(...)
tests/unit/spawn/reward-drops.test.ts:39,411,427,428      <- test-only callers
```

Zero production callers — confirmed. And `bootstrap.ts:504` sets `slots: null` with no production writer.

**But there are TWO orphaned entry points, not one**, and the lead's check missed the second:

```
$ grep -rn 'startRunLoadout' src/ tests/
src/sim/progression/start-loadout-caller.ts:105:  return startRunLoadout(world, row.starting, row.ultimate, null);
src/sim/progression/loadout.ts:39:export function startRunLoadout(...)
src/sim/progression/index.ts:30:export { startRunLoadout } from "./loadout";
tests/unit/build/*.ts        <- test-only callers
```

`startRunLoadout` (`loadout.ts:39`) calls `setAbilitySlots(world, slots)` (`:46`), which is the **real** writer at `ability-system.ts:66`. The lead's claim as written — *"`bootstrap.ts:504` sets `slots: null` with nothing in `src/` ever writing it"* — is **imprecise**: a writer exists; the *callers* are what is missing, at two levels. Fix the finding's text; the substance stands.

**A correction to the lead's measurement.** The lead's probe published the loadout and observed no change. Called with the probe's own creature id, `publishStartingLoadout` returns **`null`** — so that counterfactual never varied its variable:

```
CF_PUBLISH {"slotsBefore":"null","published":"null","worldSlotsAfter":"null","activeCount":0}   # creatureId "fix_creature"
CONTROL    {"published":"null","creatureResolved":false}
```

`findCreatureLoadout` (`start-loadout-caller.ts:78-85`) only knows `emberling`/`aquafin`/`thornback`. With a real id the counterfactual does vary:

```
CF_PUBLISH {"slotsBefore":"null","published":"non-null","worldSlotsAfter":"non-null","activeCount":4}   # creatureId "emberling"
```

**And the result extends the finding: publishing the loadout is NOT sufficient.**

```
A_SHIPPED  {"slotsAtStart":"null","worldSlots":"null","projectilesAfter1200":0,"phase":"RUN_ACTIVE"}
CF_AFTER   {"projectilesAfter1200":0,            "phase":"RUN_ACTIVE","outcome":null}
```

With `slots` non-null and 4 active instances, **still 0 projectiles**. There is a **fifth seam**, and it is the decisive one for the victory path: `AbilitySystem` does not fire anything. Its body (`ability-system.ts:104-135`) ticks cooldowns and then, for each ready instance, calls `startCooldown()` — and spawns nothing:

```
$ grep -rn 'store.spawn({' src/ | grep -v src/app/dev
src/sim/ai/enemy-attack-executor.ts:312:  const spawned = store.spawn({
```

**The only projectile spawn in the whole tree is the enemy's.** There is no player ability-execution path at all, so `R-1.11(a)` victory (`stage-system.ts:538`, gated on `gateBossDefeated`) is unreachable for a reason strictly upstream of seams 1–4. `Target` is also still `owed` (`store-construction.ts:122`), and `hasResolvedTarget` (`:143-148`) returns `false` while its store is absent — so even a firing implementation would find no target.

**What this implies that the finding missed:** `task-15`'s list is short by at least two, and the two live on opposite sides of the damage path —

| # | seam | gates |
|---|---|---|
| 1 | `Transform` store `owed` | AI records |
| 2 | `attachEnemy` no caller | AI records |
| 3 | `src/sim/abilities/behaviors/` has no factories | enemy attack |
| 4 | loadout never published (`slots === null`) | **nothing to fire** |
| 5 | **no ability-execution path exists** (`AbilitySystem` only calls `startCooldown`) | **victory** |

Seams 1–3 gate enemy→player (the *failure* path); seams 4–5 gate player→boss (the *victory* path). A plan that closes 1–4 and stops still cannot reach `R-1.11(a)`. **Fix:** amend `task-15` to five seams, give seam 5 an owner and a real scope (an ability-execution module that spawns projectiles through `ProjectileStore.spawn`, plus a `Target` store), and add the `Target` store as an explicit dependency — it is `owed` today and is named nowhere in M6's or M7's seam lists.

**Severity: HIGH.** This is the same class as M6's refuted headline — an enumeration closed before the chain was walked — and it sits directly on the M7 gate.

---

## 6. What I checked and found sound (so the nulls are enumerated, not implied)

| Property | Command | Result |
|---|---|---|
| Freeze held | `shasum -a 256` on all 5, twice | identical to dispatch, both times |
| `R-16.5` determinism | `pnpm exec vitest run tests/determinism/` | `9 files / 53 tests passed` |
| B1 writer runs live | `vitest run tests/unit/movement/portal-charge.test.ts` | `firstChargeTick=9902`, `maxChargeTicks=89`, region 2 reached |
| B1 mutation discriminates | revert writer, rerun above | `firstChargeTick=-1`, test **fails** |
| B2 caller + both directions | `vitest run tests/unit/spawn/boss-start.test.ts` | `5 passed`; mutant → `3 failed \| 2 passed` |
| B2 negative direction survives mutant | same | `NO encounter starts before the gate` still **passes** |
| Player position is hashed | `grep -n 'playerX' src/sim/hash/hashed-fields.ts` | `:605-607` `hashed: true`, folded by `WORLD_FIELD_FOLD_ORDER` |
| `movement-system` constants match rulebook | `grep -n 'R-3.1' docs/design/01-core-rules.md` | `6.0` / `14.0` — matches `:129`/`:140` exactly |
| No `it.fails`/`skip` masking | `grep -rn 'it.fails\|it.skip\|it.todo' tests/headless tests/unit/movement` | only a prose comment; the two reds are **unmarked** failures |
| `run-result.ts` both-directions + honesty | read whole file | `RULEBOOK_OUTCOME` exhaustive via `satisfies`; the `"won"\|"lost"` divergence is declared as amendment **A-B3-1**, not shipped as a comment — correct per `AGENTS.md` §8 |
| `M6-COMPLETION-CONTRACT` §2 signal | first/status/last non-blank lines | `HANDOFF-COMPLETE: M6` / `**Status: PARTIAL**` / `END-OF-HANDOFF: M6` — well-formed and honest |
| `12-TRANSFORM-ROOT-FINDING.md` corrected | read vs measurement | its seam 1/2 match mine; the "0 AI records with `Transform` injected" counterfactual **reproduces** (16 live enemies, 16 seeded rows → 0 records) |

**One claim I could not falsify and am recording as sound:** `movement-system.ts:118-121` states *"`grep -rn 'export const PLAYER_MAX_SPEED_MPS' src/` returns **zero** matches"*. As shipped that grep returns **one** — the declaration on `:129` itself. The sentence describes the state *before* the file existed and is self-refuting as written, but the substantive claim (no `content/` constant carried it) is **true**: `grep -rn 'PLAYER_MAX_SPEED\|PLAYER_ACCEL' src/content/` returns only a prose mention in `content/player/base-stats.ts:25`. I am recording this as **LOW** wording, not a defect — flagging it only so the next reader does not re-derive it.

---

## 7. Verdict

**Don't merge as-is.**

B1 and B2 are genuinely closed and I verified both by mutation, in both directions — this is real work and the B2 test is the best artifact in the slice. But the artifact is **not ready to close**, for three reasons that are independent of each other:

1. **HIGH — the death path cannot fire, and the artifact's stated cause is the wrong one** (§4). The player entity exists (three sentences say it does not), and the slot is freed at tick 145 against an `R-7.8` deadline of 193. Adding the damage source the artifact blames will **not** fix it.
2. **HIGH — the counting control cited as B1's mutation proof is vacuous** (§3). The mutant reads 2100, not the claimed 0, and the test passes either way.
3. **HIGH — the seam enumeration is short by two, not one** (§5). Seam 4 is real but insufficient (publish it and still 0 projectiles); seam 5 — no ability-execution path — is the one that actually blocks `R-1.11(a)`.

Plus **MEDIUM** (§2.1, stale `boss-start-system:148` citations in two quoted transcripts) and **LOW** (§6, the self-refuting grep sentence).

None of these is a reason to revert B1 or B2. All three are reasons the M6 artifact's **claims about its own limits** cannot be relied on when M7 plans `task-15` — which is precisely what `M7-KICKOFF.md` §2 proposes to do. The `15` §M6 gate ("the M1 replay renders") is a separate question this slice did not adjudicate; what I can say is that the M5/M6 terminal-run half is **deterministically red on exactly two fixtures** and that two of the five seams blocking it are unlisted.

**Suggested disposition:** reopen M6's PARTIAL with findings 3–5 attached; correct the three false "no player entity" sentences and the two stale line citations (§4a, §2.1) as one small doc-accuracy change; and amend `task-15` from three seams to five (§5) before any M7 worker starts seam 1 — the current order would spend the milestone closing seams that cannot reach the gate.