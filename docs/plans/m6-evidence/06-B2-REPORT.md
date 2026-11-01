# M6-B2 — a boss-encounter start path in a live run

**Worker:** m6-b2 · **Task:** `task-6` (claimed at revision 2) · **Job 1, wave 2**
**Base revision:** `f2796f1` ("M6: regenerate golden.bin after B1's rule change") — B1 landed as `80486e9`; task-11 regenerated the tape before this report was written.
**Status:** COMPLETE for the entity/drain/boss-start path. **R-11.14 reachable and exercised, both directions.** Four red suites remain and are classified in §8 — none is caused by a defect in this change.

---

## 1. The buffer, and the grep that found it

**Symbol:** `SpawnRequestBuffer` — a field of `SpawnDirectorScratch`, declared and filled in `src/sim/spawn/spawn-director.ts`, reached at runtime as `sim.spawnScratch.requests`.

```
$ grep -rn 'SpawnRequestBuffer' src/sim/spawn/spawn-director.ts | head
131:  readonly requests: SpawnRequestBuffer;      <- the field on the scratch
```
`src/sim/systems/spawn-system.ts:254` documented the seam in the source: *"the buffer is `sim.spawnScratch.requests`, and a drain step (not yet landed) consumes it in place."*

```js
export interface SpawnRequestBuffer {
  count: number;
  archetypeIds: EnemyDefId[];
  xs: number[]; ys: number[]; zs: number[];
  costs: number[];
  promotions: number[];
  usedAnchor: boolean[];
}
```

**`startBossEncounter` callers BEFORE this change** — the defect, measured:

```
$ grep -rn 'startBossEncounter' src/ | grep -v '^src/sim/boss/'
src/app/dev/fight-lab.ts:51:import { startBossEncounter, stepBossEncounters } from "@/sim/boss";
src/app/dev/fight-lab.ts:366:          startBossEncounter(sim.world, def, 1, allocHandle(PLAYER_INDEX, 0), bossHandle);
```
One caller, and it is the dev lab.

**AFTER this change:**

```
$ grep -rn 'startBossEncounter' src/ | grep -v '^src/sim/boss/'
src/app/dev/fight-lab.ts:51:...
src/app/dev/fight-lab.ts:366:...
src/sim/systems/boss-start-system.ts:36:import { bossEncountersFor, startBossEncounter } from "@/sim/boss";
src/sim/systems/boss-start-system.ts:151:    startBossEncounter(sim.world, def, bossDifficulty(sim), NULL_HANDLE, bossHandle);
```
A non-test production caller now sits beside the dev lab.

---

## 2. What was built

| File | Lines | Role |
|---|---|---|
| `src/sim/spawn/spawn-drain.ts` | **309** | NEW. The drain step; `enemiesAlive`/`livePooledEnemies`; the structural host. |
| `src/sim/spawn/boss-invocation.ts` | **133** | NEW. The pure start *decision* (`R-1.8`/`R-13.6`), keyed on `RegionKind` and `BossDef.isFinal`. |
| `src/sim/combat/enemy-store.ts` | **119** | NEW. The `Enemy` component store (`02` §4.4, SoA) + its row type. |
| `src/sim/systems/boss-start-system.ts` | **159** | NEW. `BossStartSystem` @ order **250**. |
| `src/sim/systems/spawn-system.ts` | **258** | Counter reads replaced the two hard-coded `0`s; disclosure doc corrected. |
| `src/sim/systems/registry.ts` | **216** | One appended entry (`BossStartSystem`). 17 → 18 systems. |
| `src/sim/hash/store-construction.ts` | **194** | `Enemy`: `owed` → `built`; `OWED_STORES` row deleted. |
| `src/sim/combat/component-stores.ts` | **236** | `Enemy` added to the map, `M2_STORE_KEYING`, `PER_ENTITY_STORES`. |
| `src/sim/bootstrap.ts` | **511** | `Sim.spawnDrainScratch` (not `World` — scratch is not gameplay state). |
| `src/sim/spawn/index.ts` | **116** | Barrel exports for the two new modules. |
| `tests/unit/spawn/spawn-drain.test.ts` | **186** | NEW. 5 tests. |
| `tests/unit/spawn/boss-start.test.ts` | **145** | NEW. 5 tests. |
| `tests/unit/spawn/spawn-cap-reachable.test.ts` | **144** | NEW. 3 tests. |
| `tests/unit/spawn/budget-wiring.test.ts` | **495** | Registry count 17→18; disclosure test inverted (see §7). |

**Order key: 250.** Strictly below `SpawnSystem`'s 300, because `BossStartSystem` is the `Enemy` store's only writer and `SpawnSystem@300` reads that population for `R-11.14` — so the drain must run first or the guard enforces on last tick's count (the `R-11.5` staleness constraint `spawn-system.ts` states, review finding R1-2). Strictly above `EnemyAISystem`'s 200, so a fresh enemy is not steered against last tick's grid. It also reads `world.stage.state`, which `StageSystem@1350` writes, so its view of the gate is one tick behind — accepted deliberately, since the gate state persists for the whole fight while a stale population would silently weaken the cap.

---

## 3. R-11.14 — REACHABLE, and the guard is exercised both directions

**R-11.14 is now reachable.** The counter is derived from the `Enemy` store (`enemiesAlive`), so it cannot drift from the population it counts.

### 3.1 The measurement (live Classic run, `stepSimulation`)

```
$ npx vitest run   # probe, since removed
[probe] tick=600   enemiesAlive=15   cap=250 budget=0.626
[probe] tick=1800  enemiesAlive=50   cap=250 budget=0.628
[probe] tick=3600  enemiesAlive=106  cap=250 budget=0.825
[probe] tick=7200  enemiesAlive=249  cap=250 budget=0.255
[probe] tick=9900  enemiesAlive=250  cap=250 budget=20.000 dropped=0
```
At the cap the accumulator holds at exactly `SPAWN_BUDGET_BACKLOG_MAX = 20.000` — `R-11.14`'s *"when at cap, no spawns occur and the accumulator holds (clamped)"*.

### 3.2 Both directions, and why each discriminates

`tests/unit/spawn/spawn-cap-reachable.test.ts` — 3 tests, green:

- **AT the cap** (`alive = 250`): the director produces **0** requests and holds at 20. *Hypotheses:* guard active → 0; guard absent → ≥1 (two 1-point archetypes, accumulator funded to its clamp). Expected values differ, so this is evidence.
- **BELOW the cap** (`alive = 249`): the director produces **≥1** request and the budget drops below 20. This is the direction `AGENTS.md` §6 demands — a one-sided "refuses at the cap" test cannot see a guard that *rejects legal input*. A permanently-closed guard predicts 0; correct predicts ≥1.
- **The live path reaches the cap** (`enemiesAlive(h.sim.world) === 250` after 9900 ticks) — so the two above are not resting on a unit injection alone.

### 3.3 The mutation — the guard removed

```
$ # mutation: delete `if (!canSpawnUnderConcurrencyCap(...)) return ...` from caps.ts
$ npx vitest run tests/unit/spawn/spawn-cap-reachable.test.ts
     × AT the cap: no spawn request is produced and the accumulator holds
       AssertionError: at MAX_ENEMIES_ALIVE=250 R-11.14 says no spawns occur: expected 20 to be +0
     ✓ BELOW the cap: spawn requests ARE produced (the other direction)
     × the live path really reaches the cap
       AssertionError: a live Classic run must reach R-11.14's cap: expected 320 to be 250
      Tests  2 failed | 1 passed (3)
```
Two things this shows. **(a)** The guard is load-bearing: removed, the director spends all 20 banked points. **(b)** The population runs to **320 = `POOL_ENEMY_CAPACITY`** instead of 250 — so `MAX_ENEMIES_ALIVE` was the only thing holding it, and the number 250 in §3.1 is a *consequence* of the guard rather than a coincidence of the ramp. `caps.ts` was restored byte-identically (`git diff --stat src/sim/spawn/caps.ts` → empty).

---

## 4. The drain consumes the buffer — with its control

`tests/unit/spawn/spawn-drain.test.ts` — 5 tests, green. The discriminating test runs both directions in one test:

- **Direction 1 (live path):** after ≤400 live ticks, entities exist **and** `sim.spawnScratch.requests.count === 0`.
- **Direction 2 (the control):** the production `drainSpawnRequests` is handed a buffer filled by hand — asserted `count === 2` *before* the call, so the control variable provably varies — and must return 2 and leave `count === 0`.

Direction 1 alone would be vacuous: `count === 0` is also what an inert director produces. Direction 2 is what makes the emptiness attributable to the drain.

**Mutation — the drain body deleted:**
```
$ npx vitest run tests/unit/spawn/spawn-drain.test.ts tests/unit/spawn/spawn-cap-reachable.test.ts
      Tests  5 failed | 3 passed (8)
```
The one test that survives in its own file is *"the Enemy store exists in a live world"*, which asserts store construction rather than drain behaviour — correct, and noted rather than hidden.

**The boss-start mutation, two variants**, because one mutation cannot show both the caller and the guard are load-bearing:

```
$ # Mutation A: delete only the startBossEncounter call
     × bossEncountersFor is NON-EMPTY once the region-2 gate is up
     × the encounter start is idempotent
     ✓ NO encounter starts before the gate (the negative direction)
     ✓ Survival never starts a region gate encounter
     × the started encounter is bound to a REAL entity handle
      Tests  3 failed | 2 passed (5)

$ # Mutation B: remove only the idempotence guard (always "not live")
     ✓ bossEncountersFor is NON-EMPTY once the region-2 gate is up
     × the encounter start is idempotent
       AssertionError: one gate, one encounter: expected 120 to be 1
     ✓ (3 others pass)
      Tests  1 failed | 4 passed (5)
```
Mutation B is precisely targeted: 120 ticks → 120 encounters. The two negative tests survive both mutations, correctly — they assert *absence*, so they cannot detect a deleted caller. That is the right structure, and it is why they cannot be the only tests.

---

## 5. The probe: an encounter starts in a live run

`tests/unit/spawn/boss-start.test.ts` — 5 tests, green. The gate is driven directly (`regionIndex=2`, `regionId=region_verdant_deep`, `state=GATE_ENCOUNTER` — the state `stage-system`'s `KIND_EXIT` produces for a `wave_gate` region) so the test isolates the **start path** rather than the walk that precedes it, which is B1's and is measured by `classic-run.test.ts`.

```
$ npx vitest run tests/unit/spawn/boss-start.test.ts   # probe output, since formalised
[probe] stageState=GATE_ENCOUNTER bossEncounters=1 ids=guardian_rootbeast handlesLive=1
[probe] after 200 more: bossEncounters=1 stageState=GATE_ENCOUNTER outcome=null phase=RUN_ACTIVE
```
`bossEncountersFor(world).length === 1` — the task's acceptance criterion — and it stays 1 across 200 further ticks, so the idempotence guard holds. `R-1.8`: region 2's gate is the Guardian, resolved by the catalogue's `isFinal` discriminator (`def.isFinal === false`) rather than a hard-coded id.

---

## 6. Determinism

**Property tests all pass. The 3 recorded-value tests are red for the reason in §8.**

```
$ npx vitest run tests/determinism
     ✓ two replays of the seeded world hash identically (determinism holds with a non-empty world)
     ✓ run A and run B: two replays of one tape hash identically (R-16.5, R-14.8)
     ✓ the vacuity control: a mutated tick produces a DIFFERENT hash (14 §6)
     ✓ two runs from one tape produce identical recordings (15 §3.1 determinism)
     ✓ a world with entities in real stores hashes differently from an empty world
     ✓ the store fold is load-bearing: one changed =hashed field changes the hash
     ✓ removing one seeded entity from a store changes the hash
     × golden-tape / replay / store-fold / lab-recording (recorded constants)
```

**Independent two-run comparison** (scratch test, since removed):
```
[B2-hash] A=12720381789853601732 B=12720381789853601732 equal=true | C(diff seed)=12262879029388994649 differs=true
```
Same seed and tape → identical hash. The different-seed run is the control: had it also matched, the equality above would prove nothing (e.g. a hash that ignores the seed).

---

## 7. The `budget-wiring` disclosure test — inverted deliberately

`budget-wiring.test.ts`'s registry count went 17 → 18 (the test's documented purpose).

Its **disclosure test** asserted the opposite of what is now true — `budget < SPAWN_BUDGET_BACKLOG_MAX`, pinned as the evidence that R-11.14 was unreachable. Its own comment recorded the intent: *"wiring a real counter later makes this test fail loudly and be updated deliberately, instead of the cap silently becoming reachable with no evidence."* It failed exactly as designed; this is that deliberate update. It now asserts, on the same 400 s survival run: `droppedByCap === 0`, `budget === SPAWN_BUDGET_BACKLOG_MAX`, and `alive === MAX_ENEMIES_ALIVE` read off the store. The file header was corrected too — it claimed no drain existed.

**This test was not weakened or skipped.** Its assertion moved from "the cap is unreachable" to "the cap is reached", which is the stronger claim.

---

## 8. Red suites — all classified, none caused by a defect in this change

Seven reds in `tests/unit/spawn tests/determinism tests/headless`. **475 passed / 482.**

**(a) Five recorded-digest tests — the class the Lead flagged as task-11's.**
`golden-tape` (byte identity), `replay.test.ts`, `store-fold.test.ts`, `lab-recording` ×2.

**Isolated to this change, measured.** With the `Enemy` store removed from the fold (register set back to `owed`, entry removed from the map):
```
$ npx vitest run tests/determinism
      Tests  1 failed | 52 passed (53)     # down from 5 failed
 FAIL  combat-state-hash.test.ts > the foldable store set is exactly the stores STORE_STATUS calls built
```
So **four** of the five are caused by the `Enemy` store entering the `R-16.5` fold, and the fifth (`golden-tape` byte identity) by the drain's real entity population. Both are the same legitimate class B1 caused: the fold's coverage genuinely widened, so the recorded constants are stale. The one failure in that isolation is the two-directional consistency check firing because I had flipped the register without removing the map entry — i.e. the test working correctly. Both were restored (`Enemy: "built"` and `new EnemyStore()` each back to 1 occurrence).

**I did not touch `tests/fixtures/replays/golden.bin` or any recorded hash.** Per the Lead's instruction these are the Lead's to regenerate after this lands.

**(b) Two terminal-state gates — pre-existing, not mine, proven.**

```
$ git stash push -- src/ tests/    # my work removed entirely
$ npx vitest run tests/headless/classic-run.test.ts
[classic-run] after 9901 ticks: phase=RUN_ACTIVE stageState=PORTAL_SPAWNED outcome=null
              regionIndex=1 regionClearAwards=0 portalChargeTicks=0 bossEncounters=0
```
**Byte-identical to the run with my change in the tree.** The Classic run stalls at **region 1's portal charge** (`portalChargeTicks=0`) — the player-position/portal path, B1's area and outside my write scope. My `BossStartSystem` cannot be reached because the run never leaves region 1. `survival-run.test.ts` is blocker **B3**.

Stated plainly: **B2's start path is proven at the gate by direct drive (§5), and is NOT yet proven by an end-to-end walk from tick 0**, because the walk is stopped one region earlier by a different blocker. That is a real limitation of this evidence and is not dressed up as more.

---

## 9. Where I widened beyond the register's "no other file changes"

**One file, flagged deliberately.** `src/sim/combat/component-stores.ts` (+ the new `enemy-store.ts`).

The register's doc says *"No other file changes"*, but **the same doc prescribes the opposite in its own recipe**: *"Build the store, add it to `createM2ComponentStores`, flip its entry here, delete its row from `OWED_STORES`."* `createM2ComponentStores` lives in `component-stores.ts`, so the recipe cannot be executed without editing it. Read as written, the sentence means "no file beyond the store, its builder, the register and the test".

**Precedent, checked rather than assumed.** The `Boss` store migration (commit `5298562`, M5-T8/F1) touched exactly this set:
```
 src/sim/boss/boss-store.ts                 | 260 ++++++   (new store)
 src/sim/combat/component-stores.ts         |  24 ++       (map + keying + release)
 src/sim/hash/store-construction.ts         | 190 +++++    (the register)
 tests/determinism/combat-state-hash.test.ts|  62 +-       (the test)
```
My `Enemy` row touches the same four surfaces. `component-stores.ts` additionally needed `M2_STORE_KEYING` and `PER_ENTITY_STORES` rows, because the store is entity-index keyed and an unreleased slot would hand a recycled entity the dead enemy's archetype and tier.

**Also outside the declared scope:** `src/sim/bootstrap.ts` (`Sim.spawnDrainScratch`). The drain needs reusable scratch and `spawnScratch` already lives on `Sim` for the identical reason — it is allocation bookkeeping, not gameplay state, and putting it on `World` would force `R-16.5` to classify a per-tick byproduct. Declared rather than assumed.

---

## 10. The IR-8 cycle I introduced and fixed at the boundary

My first wiring closed **three** `no-circular` violations: `spawn-drain.ts` imported `type Sim from "../bootstrap"`, and `bootstrap` reaches the module both through `sim/spawn/index.ts` and through `component-stores.ts → enemy-store.ts`.

Fixed at the **boundary**, not the call sites (`AGENTS.md` §3): the drain now declares a narrow `SpawnDrainWorld` structural host (`handles`, `stores`) that `Sim.world` satisfies structurally, and `enemy-store.ts` owns `EnemyRow`/`ENEMY_STORE_FIELDS` so the store does not depend on its own writer. This is the third instance of the pattern `BossStoreHost` and `StoreHost` already use — not a new mechanism.

```
$ pnpm run lint
✔ no dependency violations found (277 modules, 1069 dependencies cruised)
All matched files use Prettier code style!
```

---

## 11. Commands run (final state)

```
pnpm run lint        → ✔ no dependency violations found (277 modules, 1069 deps); prettier clean
pnpm run typecheck   → exit 0
npx vitest run tests/unit/spawn tests/determinism tests/headless
                     → 475 passed | 7 failed (482)   [7 classified in §8]
npx vitest run tests/unit/spawn/spawn-drain.test.ts tests/unit/spawn/boss-start.test.ts \
                tests/unit/spawn/spawn-cap-reachable.test.ts
                     → 13 passed (13)
```

**Nothing committed** — per instruction, git operations are the Lead's.

---

## 12. Not verified / assumed

- **No end-to-end walk to a boss.** §8(b): the Classic run stops at region 1's portal. The start path is proven by direct drive at the gate, not by a tick-0 walk.
- **`bossEncounters` in `classic-run.test.ts` still reads `0`** — a consequence of that same stall, not of the start path.
- **`POOL_ENEMY_CAPACITY`'s object still does not exist.** `livePooledEnemies` reports the live population and says so in its own doc; it is the pool's lower bound, not a pool. `pooledAlive` was left alone.
- **`R-11.6` spawn scaling is not applied** to drained entities; they start at their `R-11.2` base max health. The director's request carries placement, not stats.
- **`playerHandle` is `NULL_HANDLE`.** No player *entity* exists in a live run — `bootstrapSim` allocates no handle for the player and the `Player` store is a named `owed` gap. `NULL_HANDLE` is the reserved index no entity occupies, chosen over an invented index that a later entity could claim. **No sim code reads `BossEncounter.playerHandle` today**; when the player gains a handle, this is the one line to change.
- **The `Enemy` release path is covered by construction but not exercised by a test** — no cull path frees enemy slots yet (`R-7.9` is unimplemented, M4-handoff §5.3).
- **`difficulty()`'s `setting` is `"normal"`** and `playerLevel` reads one tick stale at order 250 — both the same seams `spawn-system.ts` already reports.

## 13. Store register — the `Enemy` row

```
src/sim/hash/store-construction.ts:109   Enemy: "owed"   ->   Enemy: "built"
src/sim/hash/store-construction.ts:161   OWED_STORES row "entity system — no writer yet
                                          (R-11.14 unreachable, F2)"  ->  DELETED
```
`tests/determinism/combat-state-hash.test.ts` — which asserts *both* directions (every `built` store exposes the fold surface, no `owed` store does; every `owed` entry carries a reason) — passes: **6/6**. B1's rows were read before editing and are untouched.