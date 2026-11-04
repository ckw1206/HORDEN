# M7.5 Job 1 — the boss materialisation, and the second stop behind it

**Status: `PARTIAL` — the boss is now a real, targetable, damageable entity; the run
still does not reach a terminal `RunResult`, and the measured reason is now a
different one.**

This document **supersedes** the "boss is not a real entity" analysis in
[JOB1-OPTION-A-AND-THE-STOP.md](./JOB1-OPTION-A-AND-THE-STOP.md). That document is **not
deleted**: its three-row absence measurement and its W4 gate probe remain the correct
"before" this change answers. Its own §"What I could not verify" listed three open items;
this document closes two of them with measurements and leaves the third standing, with a
new, narrower cause.

Author: `m75-job1-boss` (sole author on `task-4`). Base revision `8c33a26`, branch `dev`.
No commit was made (`AGENTS.md` §7 — the owner runs git).

---

## 1. The change

The M7.5 defect was that **no production caller ever materialised a started boss as an
entity**. `startBossEncounter` (`src/sim/boss/boss-system.ts:302`) constructs the
`BossEncounter` and calls `bossStoreFor(world).bind(bossHandle, encounter)` — **that is
its only write.** The wave-enemy path (`src/sim/spawn/spawn-drain.ts`) writes the `Enemy`,
`Health` and `Transform` rows for every director spawn; no equivalent step existed for the
boss handle. Consequences, all three measured before this change:

| Missing row | What it cost |
|---|---|
| `Transform` | the boss was not in the spatial grid at all (`collision-system.ts:50-66` fills the grid **only** from the `Transform` store) |
| `Enemy` | `TargetingSystem`'s `matchesFilter` reads the `Enemy` store, so a candidate without an `Enemy` row is dropped |
| `Health` | `DamageSystem` applies through `healthStoreFor(world).peek(...)`; `record === undefined` means `applyDamageInstance` is skipped, so no damage can land |

**The change adds the missing caller, and nothing else:**

| File | Change |
|---|---|
| `src/sim/spawn/boss-materialisation.ts` | **new**, 457 lines — `materialiseBossEntity`, `bossSpawnAnchorFor`, `bossArchetypeCode` |
| `src/sim/spawn/index.ts` | +12 — re-export the three symbols and the two types |
| `src/sim/systems/boss-start-system.ts` | +45/−1 — call it after `startBossEncounter`, passing the player's position |

No second entity-allocation path was added (`AGENTS.md` §5). The handle comes from the one
allocator already in `boss-start-system.ts:158` (`sim.world.handles.alloc()`, `R-16.7`),
and `BossMaterialisationWorld` deliberately **declares no `handles` member** so the module
cannot allocate one. This is the same materialisation the wave path performs, applied to
the boss handle.

### 1.1 The spawn position is `R-11.15`'s own anchor rule, and the first attempt was wrong

The position is chosen by `bossSpawnAnchorFor`, which resolves the region's nearest ranked
`spawnAnchor` within `SPAWN_ANCHOR_MAX_M = 45.0` m **from the player**, then applies
`R-11.15`'s unconditional floor `SPAWN_MIN_PLAYER_DIST_M = 15.0` m as a hard reject. That
is a reuse of the wave path's placement discipline on the same authored anchor set
(`RegionDef.spawnAnchors`), not a new rule.

**The first version of this file placed the boss at the anchor *farthest* from
`playerStart`**, on the reasoning that a gate should be something the player crosses the
arena to fight. That reasoning is not in any rule, and it was **measured wrong**: it put
the Guardian at `(45, −45)`, which is **30.58 m** from the player's gate-time position
against a `cinder_bolt` `range: 16` — and a boss **does not move** (`boss-move-scheduler`
drives attacks only; it never writes the `Transform`). The fight was therefore impossible
and `fsmHealth` stayed frozen. "Nearest ranked `spawnAnchor` to the player" is the rule
that exists; "farthest" was invented here and removed.

### 1.2 Where the rulebook is silent, and what was chosen (`AGENTS.md` §8)

`R-11.15` states the anchor branch and the floor, then gives the recovery as *"the spawn is
skipped this tick (`R-18.3`)"*. That recovery assumes a **director** spawn, which runs every
tick and retries. A gate boss is materialised on **exactly one tick** — the store guard
makes the start once per encounter — so "skip and retry" has no next tick.

This is not hypothetical. **Measured:** at the gate the player is at `(23.379, −23.379)`,
whose *nearest* anchor is `(30, −10)` at **14.92 m** — just inside the 15 m floor. A strict
nearest-only reading therefore writes **no `Transform` row at all**, and the boss is
stranded exactly as before.

The rulebook does not say what a one-shot gate spawn does here. Per `AGENTS.md` §8 the
smallest reversible option was taken that **respects the floor absolutely**: among the
anchors `R-11.15` already admits (those within `SPAWN_ANCHOR_MAX_M`), take the nearest one
that **also** satisfies the floor. No constant is changed, no cap is raised, the floor is
never waived; the only departure from the director path is that the search continues past a
floor-violating anchor instead of giving up — which is precisely the retry a one-shot
caller cannot perform.

**This is a design-doc amendment owed by this change (`AGENTS.md` §5/§8) and it is NOT yet
written into `docs/design/01-core-rules.md`.** It is recorded here as an open item, not
silently shipped.

---

## 2. The observables, measured

### 2.1 The three rows are now written — the M7.5 defect itself is closed

Probe (temporary, output captured, file deleted), `creatureId: "emberling"`, seed
`0xc1a5_51c0`, Classic, seeking tape to region 1's portal anchor then to the boss:

```
PROBE1 gate tick=19893 bossSlot=253 enemyRow={"archetypeId":0,"faction":0,"spawnAnchorIdx":-1,"tier":7} transformRow=x=45 z=-45 healthRow=6844.375000000001/6844.375000000001 fsmSpawnHealth=6844.375000000001
```

Compare the "before" in the superseded document:

```
B2   handle=253 healthRow=undefined handles.isAlive=true
B2   handle=253 transformRow=undefined
B2   handle=253 enemyRow=undefined
```

All three rows now exist, and the `Health` row is seeded with the encounter's own
`R-12.11`-scaled `maxHealth` (`6844.375000000001`), not `def.baseMaxHealth` — the FSM and
the row agree on tick one.

### 2.2 The boss is acquired by the targeting system — observable 3, MET in the causal sense

```
PROBE1 t=19894 ... fsmState=INTRO  slot0Target={"targetHandle":0,"lockedAt":8063}
PROBE1 t=21894 player=(43.36,-43.36) bossDist=2.31 ... slot0Target={"targetHandle":253,"lockedAt":20044}
```

`slot0Target.targetHandle` moves from `0` to **`253`** — the boss slot — once the player is
within weapon range. The `Enemy` row is what makes `TargetingSystem`'s `matchesFilter`
admit it. This is the mechanism the previous document named as link 3, now directly
observed rather than inferred.

### 2.3 Damage lands on the boss — measured, and this is the key new finding

The same probe reads the boss's `Health` **row** beside the encounter FSM's authoritative
`fsm.health`:

```
PROBE1 t=21894 ... fsmHp=6844.375000000001 rowHp=6508.375000000001
PROBE1 t=23894 ... fsmHp=6844.375000000001 rowHp=6136.375000000001
PROBE1 t=25894 ... fsmHp=6844.375000000001 rowHp=5776.375000000001
PROBE1 t=27894 ... fsmHp=6844.375000000001 rowHp=5416.375000000001
PROBE1 t=29894 ... fsmHp=6844.375000000001 rowHp=5044.375000000001
PROBE1 t=31894 ... fsmHp=6844.375000000001 rowHp=4684.375000000001
PROBE1 t=33894 ... fsmHp=6844.375000000001 rowHp=4324.375000000001
PROBE1 t=35894 ... fsmHp=6844.375000000001 rowHp=3952.375000000001
PROBE1 t=37894 ... fsmHp=6844.375000000001 rowHp=3592.375000000001
PROBE1 t=39894 ... fsmHp=6844.375000000001 rowHp=3232.375000000001
PROBE1 t=41894 ... fsmHp=6844.375000000001 rowHp=2872.375000000001
PROBE1 t=43894 ... fsmHp=6844.375000000001 rowHp=2500.375000000001
```

`rowHp` falls monotonically from `6844.375` to `2500.375` — **the targeting → `Target` row
→ `planFires` → projectile → `DamageSystem` → `Health` path is fully connected to the
boss.** `fsmHp` does not move by one ULP.

### 2.4 Acceptance observables — disposition

| # | Observable | Verdict | Measurement |
|---|---|---|---|
| 1 | `pnpm exec vitest run tests/headless/classic-run.test.ts` reaches a terminal `RunResult` | **NOT MET** | see §3 |
| 2 | `fsmHealth` moves off `6844.375000000001` | **NOT MET** | §2.3 — frozen across 24,000 ticks while `rowHp` falls |
| 3 | boss in the spatial grid within weapon range at the gate | **MET in the causal sense, NOT on this fixture** | §2.2 — acquired at 2.31 m; but at the gate the player parks 30.58 m away |
| 4 | `pnpm run typecheck` exits 0 | **MET** | below |

```
$ pnpm run typecheck
> horden@1.0.0 typecheck /Users/kylewang/projects/HORDEN
> tsc --noEmit
(exit 0, no output)

$ pnpm run depcruise
✔ no dependency violations found (301 modules, 1197 dependencies cruised)
```

`pnpm run lint` **was run** and initially **failed** on this change — `no-circular`, a real
`IR-8` violation:

```
error no-circular: src/sim/bootstrap.ts →
    src/sim/spawn/index.ts →
    src/sim/spawn/boss-materialisation.ts →
    src/sim/boss/index.ts →
    src/sim/boss/boss-system.ts →
    src/sim/bootstrap.ts
```

Fixed by importing `BossEncounter` from `@/sim/boss/boss-encounter` (the low declaration
site that exists precisely to break this cycle) instead of the `@/sim/boss` barrel. The
gate test after the fix is in §3.

After that fix, `pnpm run lint` reaches Prettier and reports **5** unformatted files. Two
were mine and were fixed (`prettier --write` on `boss-materialisation.ts` and
`spawn/index.ts`); re-checking with my three files stashed shows the other **3** —
`tests/harness/input-tape.ts`, `tests/headless/control-tape.test.ts`,
`tests/unit/combat/store-class-guard.test.ts` — are **pre-existing and not mine**, so they
were left alone (`AGENTS.md` §5: a change is scoped to its own work). `pnpm run lint` as a
whole therefore still exits 1 on those 3 files; **my three files pass
`prettier --check` individually**, and ESLint and depcruise pass across the whole repo.

---

## 3. Why the run still does not terminate — the measured reason

`tests/headless/classic-run.test.ts`, after this change:

```
$ pnpm exec vitest run tests/headless/classic-run.test.ts
Test Files  1 failed (1)
     Tests  1 failed | 2 passed (3)
  Duration  42.32s
```

Identical to the pre-change baseline (`1 failed | 2 passed (3)`). The diagnostic output:

```
[classic-run] after 9901 ticks: phase=RUN_ACTIVE stageState=PORTAL_SPAWNED outcome=null
  regionIndex=1 regionClearAwards=0 portalChargeTicks=0 finalGateTriggered=false
  bossEncounters=0 runTimeS=666.6666666666666
[classic-run] region 1 REGION_COMPLETE at tick 9900 (waves=5); budget is 40000
  MEASURED: no terminal state after 40000 ticks.
```

**Two independent blockers remain, and neither is the defect this change fixed.**

### Blocker A — the shipped gate fixture never reaches the boss (pre-existing)

`classic-run.test.ts`'s tape is **zero input** (`:93-95`: `move: {x:0,y:0}` for every
`seq`), so the player never leaves the origin, never crosses region 1's portal, and the run
never leaves `regionIndex=1`. `bossEncounters=0` for the entire 40,000-tick budget, whose
own header records it as *"4× the region-1 clock alone"*.

This is a **fixture** limitation and it predates this change. It is called out because it
means the acceptance command in `task-4`'s criterion 1 **cannot** observe the boss at all —
the run has to be driven with a seeking tape to reach the gate. Tuning the fixture is
explicitly out of bounds (`M7.5-KICKOFF.md` §10), so it is reported, not changed.

### Blocker B — nothing bridges the boss's `Health` row to `encounter.fsm.health` (the real stop)

This is the second, independent gap. `R-12.2` says *"HP ≤ 0 enters DEAD"*, and
`stage-system.ts:357`'s `gateBossDefeated` reads:

```ts
if (encounter.fsm.state === "DEAD" || encounter.fsm.health <= 0) return true;
```

**Nothing in production ever decrements `fsm.health`.** The exhaustive enumeration:

```
$ grep -rn "fsm.health" src/sim/ --include=*.ts | grep -v "\.test\."
src/sim/boss/boss-system.ts:431:    if (fsm.state === "DEAD" || fsm.health <= 0) {
src/sim/boss/boss-store.ts:236:  health: (encounter: BossEncounter): unknown => encounter.fsm.health,
src/sim/systems/stage-system.ts:357:    if (encounter.fsm.state === "DEAD" || encounter.fsm.health <= 0) return true;
```

All three are **reads**. `DamageSystem` (`src/sim/systems/damage-system.ts`) has **zero**
boss awareness — `grep -n "boss" src/sim/systems/damage-system.ts` returns nothing. It
applies the pipeline to the target's `Health` row and stops there. So the boss takes
`rowHp` damage down to `0` (it would have died in ~4,000 more ticks in §2.3) while the FSM
never learns of it, `gateBossDefeated` never returns true, the gate never opens, and the run
loops forever in `GATE_ENCOUNTER`.

The design intent for the missing bridge is visible and unused:
`src/sim/boss/boss-damage-rules.ts` (`bossDamageProfile`, `isDamageLocked`,
`BOSS_IMMUNE_STATUSES`) has **no production caller** — `grep` over `src/sim/systems/` and
`src/sim/combat/` returns nothing. Its own header says boss damage must flow through the
**same** `R-6.13` pipeline with this module supplying the `R-12.10` status/cap policy, and
that the FSM's `state.health` is the boss's authoritative HP.

**This is a separate change from the one authorised here.** It needs its own decision about
where `damageCapPerHit` (`R-12.10` `5c`) and the phase i-frame lock (`R-12.5`/`R-8.11`)
enter the pipeline for a boss target — a design surface this materialisation does not
touch. Wiring it inside the materialisation change would be exactly the "second damage
path" `03` §2 forbids.

---

## 4. Self-review in both directions (`AGENTS.md` §6)

**Direction 1 — the boss must become targetable.** Shown above by direct measurement:
three rows written, `slot0Target.targetHandle` becomes `253`, `rowHp` falls. This is not
inferred from the existence of a code path.

**Direction 2 — nothing previously working may break.** Run in this session:

```
$ pnpm exec vitest run tests/unit/spawn/ tests/unit/sim/hash/boss-state-hash.test.ts
Test Files  32 passed (32)
      Tests  436 passed (436)

$ pnpm run test:determinism
Test Files  9 passed (9)
      Tests  54 passed (54)

$ pnpm run typecheck   → exit 0
$ pnpm run depcruise   → no dependency violations found (301 modules, 1197 dependencies)
```

`tests/unit/spawn/boss-start.test.ts` (5 tests) and `boss-summons.test.ts` (10 tests) —
the two suites that call `startBossEncounter` — both still pass, and the determinism suite
covers the `R-16.5` fold that the new `Enemy` row joins.

**Enumeration honesty.** The full `pnpm run test` suite was **not** run: other work is in
flight and contention flips slow tests against their cap (`task-4`'s instruction). The
narrow suites above are the ones on the touched import path.

---

## 5. What I could not verify

- **That the boss bridge is the only remaining stop.** I measured to region 2's gate. If
  blocker B were fixed, regions 3 and the final boss were still never reached, so any stop
  beyond region 2 remains **unmeasured** — the same open item the superseded document
  recorded, now narrower.
- **Whether the run terminates once blocker B is wired.** Not shown. §2.3 shows the boss
  *can* be damaged to zero and §3 shows *why that does not end the run*; the sufficiency of
  the fix is unmeasured.
- **The shipped gate fixture's behaviour with a real tape.** `classic-run.test.ts` reaches
  `regionIndex=1` only. I reached the gate with a temporary probing tape, not with the
  fixture, and the fixture is out of bounds to tune.
- **`bossArchetypeCode`'s `-1` for an absent def.** The scan over `BOSS_DEFS` returns `-1`
  when the def is not in the catalogue; `R-11.16`'s archetype column then holds `-1`, which
  no enumeration tests. Both MVP bosses are in `BOSS_DEFS`, so it is unreachable through
  the production path, but it is asserted nowhere.
- **The `R-11.15` one-shot anchor deviation is not yet in the rulebook.** §1.2 records the
  choice and the reason; the `docs/design/01-core-rules.md` amendment it owes is **not
  written**.
- **The `R-12.1` test beside the new module does not exist yet.** `boss-materialisation.ts`'s
  header cites *"the `R-12.1` test beside this module"*; that test has **not** been written,
  so the header currently cites something absent. The unit-level assertions for
  `bossSpawnAnchorFor` (floor rejection, tie-break, empty anchor set) and
  `materialiseBossEntity` (row writes, store-absence reporting) are **owed**.
- **`tests/headless/classic-run.test.ts`'s stale header** (`:26-50`) still documents
  B1/B2/B3 as unfixed. It was not updated, because the run's behaviour did not change —
  `1 failed | 2 passed (3)` before and after.
---

## 6. Exact commands and their measured results

| Command | Result |
|---|---|
| `pnpm run typecheck` | exit 0, no output |
| `pnpm run depcruise` | `✔ no dependency violations found (301 modules, 1197 dependencies cruised)` |
| `pnpm run lint` | ESLint clean; depcruise clean; Prettier reports 5 files — **2 mine (fixed)**, **3 pre-existing/not mine** (left alone). Whole command exits 1 on those 3. |
| `pnpm exec prettier --check src/sim/spawn/boss-materialisation.ts src/sim/spawn/index.ts src/sim/systems/boss-start-system.ts` | `All matched files use Prettier code style!` |
| `pnpm exec vitest run tests/unit/spawn/ tests/unit/sim/hash/boss-state-hash.test.ts` | `Test Files 32 passed (32)` / `Tests 436 passed (436)` |
| `pnpm run test:determinism` | `Test Files 9 passed (9)` / `Tests 54 passed (54)` |
| `pnpm exec vitest run tests/headless/classic-run.test.ts` | `Test Files 1 failed (1)` / `Tests 1 failed \| 2 passed (3)` — **unchanged from baseline** |

The full `pnpm run test` suite was **not** run, per `task-4`'s explicit instruction (other
work in flight; contention flips slow tests against their cap).

## 7. Bottom line for the coordinator

- **The M7.5 defect named in the superseded document is closed and measured**: the gate boss
  is now a real entity with `Enemy`, `Transform` and `Health` rows, it appears in the
  spatial grid, `TargetingSystem` acquires it (`targetHandle=253`), and damage is applied to
  it (`rowHp` `6844.375 → 2500.375`).
- **Job 1 is still `NOT MET`**: the run does not reach a terminal `RunResult`. Criterion 1
  fails, criterion 2 fails, criterion 3 is met causally but not on the shipped fixture,
  criterion 4 passes.
- **The reason is measured and is not this change's defect**: nothing bridges the boss's
  `Health` row to `encounter.fsm.health`, which `gateBossDefeated` reads. `fsm.health` has
  three readers in `src/sim/` and **no writer**; `boss-damage-rules.ts` has **no production
  caller**.
- **Recommendation:** the bridge is its own change with its own review — it decides where
  `R-12.10`'s `damageCapPerHit` (`5c`) and `R-12.5`/`R-8.11`'s phase i-frame lock enter the
  `R-6.13` pipeline for a boss target. Wiring it inside the materialisation change would be
  the second damage path `03` §2 forbids.
- **Two debts this change owes and has not paid:** the `R-11.15` one-shot anchor deviation
  is not yet amended into `docs/design/01-core-rules.md`, and the `R-12.1` test the new
  module's header cites does not exist.
