# M6-CAPABILITY — the player entity, R-7.11's base health, and the measured damage gap

**Author:** `m6-golden` (task-14) · **Date:** 2026-11-01 · **Baseline:** HEAD `2659082`, clean tree
**Status:** Parts 1–2 **COMPLETE AND GREEN**. Part 3 **STOPPED AND REPORTED** — no damage path was wired, because none can be within the declared scope. This document is also the **specification** for the follow-up capability the Lead is scoping (see §6).

---

## 1. What this change closes, and what it found

The task was to close M6's last blocker: *the tree has no player entity, nothing can damage or be damaged by the player, and the player's base health exists nowhere — so `R-7.8`'s death rule is unimplementable and `R-1.11(a)`'s victory is unreachable.*

**Parts 1–2 closed the halves that are closable:** `R-7.11` now declares the player's base health, the `Player` component store went `owed` → `built` through the same register migration `Enemy` completed in B2, and the player is a real entity with a real `Health` row allocated at tick 0.

**Part 3 measured that the damage half is not closable, and found that it is a *single* root cause rather than the five independent seams the brief assumed.** `Transform` is `owed`; `EnemyAISystem` returns at `enemy-movement-system.ts:238` when that store is absent; therefore **the enemy AI never runs at all**, and *both* damage directions — player→enemy and enemy→player — are gated on that one missing capability. Measured: **zero AI records exist after 400 ticks with 10 live enemies.**

The honest terminal statement for this milestone is therefore: **`R-7.8`'s death path is now PROVABLE but not REACHABLE by real damage.** The entity, the `Health` row and the transition all exist and are tested; the trigger cannot fire because no attack anywhere in the tree can execute. This is the same shape as B3's `PARTIAL`, one level deeper.

---

## 2. Parts 1–2 — complete and verified

### 2.1 Part 1 — `R-7.11`, the rulebook rule

`docs/design/01-core-rules.md` — **exactly 4 insertions, 0 deletions**, verified:

```
$ git diff --numstat docs/design/01-core-rules.md
4       0       docs/design/01-core-rules.md
```

- `R-7.11 — Player base health.` appended at **:373**, after `R-7.10`.
- Its `_Why:_` paragraph, recording the derivation and that `100.0` is a reasoned default with a named assumption, not a measured result.
- Constant-table row at **:969**: `| \`PLAYER_BASE_HEALTH\` | 100.0 | HP | R-7.11 |`.

**`R-7.9` is untouched** — still `Enemy despawn by distance` at **:368**, its constant row intact at **:968**. This matters because the task brief and `10-PLAYER-HEALTH-AMENDMENT.md` both ordered the new rule as `R-7.9`; that ID was already taken and cited ~35 times across tracked files. m6-golden stopped, measured, and escalated; the Lead confirmed `R-7.11`, and the amendment doc and task text were corrected. `AGENTS.md` §1: *"New rules append to the end of their section."*

### 2.2 The `PLAYER_BASE_HEALTH` literal has one home, and it is L1

`AGENTS.md` §3's legal direction is `sim` (L2) → `content` (L1), so the literal is declared **once**, in `content`, and `sim` re-exports it — the pattern `R-2.4`'s `ARENA_WALL_HEIGHT_M` already uses (`content/hazards/constants.ts` → re-exported by `sim/combat/collision.ts`).

- `src/content/player/base-stats.ts` — the declaration site: `PLAYER_BASE_STATS.baseMaxHealth = 100.0` and `PLAYER_BASE_HEALTH = PLAYER_BASE_STATS.baseMaxHealth`.
- `src/content/player/index.ts` — the module barrel (`no-deep-import-into-content` requires it).
- `src/sim/combat/health.ts` — `export { PLAYER_BASE_HEALTH } from "@/content/player"`, beside `R-7.2`'s `PLAYER_BASE_REGEN_PER_S` where sim code reads it.

There is exactly **one** `100.0` literal, so the rulebook value and the code value cannot drift. This was a correction made mid-task: a first draft hardcoded `100.0` in the content record *and* in `health.ts`, which is the drift risk the codebase's constant discipline exists to prevent.

### 2.3 Part 2 — the register migration, `owed` → `built`

| File | Change |
|---|---|
| `src/sim/combat/player-store.ts` | **new** — `PLAYER_STORE_FIELDS = ["controllerState","dashState","coyote","buffer"]`, `PlayerRow`, `PlayerStore` (set/get/has/remove/slots/`forEachRow`/rowAt) |
| `src/sim/combat/component-stores.ts` | import; `Player: "entity-index"` in `M2_STORE_KEYING`; `PER_ENTITY_STORES.Player` release row (uses `idx(handle)`); `["Player", new PlayerStore()]` in the built map |
| `src/sim/hash/store-construction.ts` | `Player: "built"`; the `Player: "owed"` row and its `OWED_STORES` entry deleted |
| `src/sim/combat/index.ts` | barrel exports for `PLAYER_STORE_FIELDS`, `PlayerStore`, `PlayerRow` |
| `src/sim/hash/store-row-coverage.ts` | `PLAYER_ROW_FULLY_HASHED` — a fully-hashed row assertion, so a fifth column with no classification is a compile error |
| `src/sim/hash/index.ts` | re-export of the above |

**Register consistency is machine-checked, not hand-listed** (`grep`-derived from `store-construction.ts`):

```
built: Health Summon Boss Enemy Player
owed : Projectile StatusEffects Transform Velocity Target Movement AbilityInstance
       Lifetime ExperiencePickup Invulnerability KnockbackState HazardVolume Portal
       RewardTag RenderReference SpawnAnchorRef
OVERLAP (must be empty): []
Player in built? true      Player in owed? false
```

`Transform` and `Target` are correctly **still `owed`** — this change did not claim them.

### 2.4 The player entity

`src/sim/player/player-entity.ts` + `index.ts` (new). `allocatePlayerEntity(world, maxHealthPctSum = 0, maxHealthFlatSum = 0)` writes:

- a **`Health` row** with `maxHealth = computeMaxHealth(PLAYER_BASE_HEALTH, Σpct, Σflat)` and `health = maxHealth` (the player starts at full health);
- a **`Player` row** from `PLAYER_INITIAL_ROW` (four neutral column values).

It is called at the end of `bootstrapSim`, so the player exists at tick 0 rather than on a system's first run. The stat sums are **parameters**, not constants: they are `R-7.1`'s upgrade/meta-progression terms, resolved elsewhere, and `0, 0` at a fresh run gives `maxHealth` exactly `PLAYER_BASE_HEALTH`.

**No `Transform` row is created for the player, deliberately.** `world.progression.playerX/Y/Z` remains the one authoritative position and `PlayerMovementSystem@100` its only writer (`R-3.1`); a `Transform` here would be a second source of truth for one position — the defect class `RunState.regionIndex`'s deletion already closed. This is why `Transform` stays `owed` and why this document says so rather than implying otherwise.

### 2.5 Two design corrections, both accepted by the Lead

**(a) `world.playerHandle` was added, then reverted.** `02` §4.4's `Player` store is the design's own seat for *"which entity is the player"*, and **two modules already derived it from that store** — `sim/ai/enemy-movement-system`'s `playerHandleOf` (`:582`) and `sim/session/run-termination`'s `playerHandle` (`:250`). Both were written against a store that had **no writer**, so both silently returned `undefined` in *every live run* until this change. A `world.playerHandle` member would have been a second, driftable answer to the same question — the task-49 `WeakMap` defect class. The store row is the home.

This correction was found by asking how peers get the player handle rather than by assuming there was none. It also meant **not touching `docs/design/02-simulation.md` §2.2's `World` table** (outside this task's declared scope) — the scope boundary confirming a design call.

**(b) `PlayerStore.forEachRow` was required.** Without it the two pre-existing accessors above would have kept returning `undefined` *even with the store built*, because both read through `forEachRow` and `PlayerStore` did not implement it. A careless migration would have built the store and left its only two consumers blind. `this`-binding was checked: both call sites invoke it as a method (`store.forEachRow(...)`, `store?.forEachRow(...)`), so there is no detached-function hazard.

### 2.6 Two architecture violations found by the linter and fixed at the source

`pnpm run lint` (dependency-cruiser) caught both, which is `AGENTS.md` §3's *"a rule with no check is a rule that will be dropped silently"* working as intended:

1. **`no-deep-import-into-content`** — `src/sim/combat/health.ts` → `src/content/player/base-stats.ts`. Fixed by adding the `content/player` module barrel and importing `@/content/player`. The deep path was the defect, not the direction.
2. **`no-circular`** — `src/sim/bootstrap.ts` → `src/sim/player/index.ts` → `src/sim/player/player-entity.ts` → `src/sim/bootstrap.ts`. `import type` does **not** exempt this. Fixed at the source rather than by suppression: `sim/player` now declares a narrow structural `PlayerWorldSlice` (the two members the writer actually touches) instead of importing `World`. `World` satisfies it structurally, so `bootstrap` passes its own object with no cast. Precedent: `sim/session/run-termination`'s `RunWorld` (`:147`), the same device for the same reason.

Final: `✔ no dependency violations found (285 modules, 1101 dependencies cruised)`.

### 2.7 Four stale `owed` claims corrected (the Lead found 2, grepping the construct found 4)

`AGENTS.md` §5: the doc amendment belongs to the change that caused it. The Lead asked for `grep -rn 'owed' src/sim/`, and the construct search surfaced **two more** than the targeted report:

| Site | Was | Now |
|---|---|---|
| `movement-system.ts:68` | "`Transform`/`Player` are owed" | only `Transform` is owed; `Player` is built |
| `movement-system.ts:22` | "classifies the `Transform`/`Player` stores `"owed"`" | only `Transform` |
| `run-termination.ts:246` | "classified `"owed"` because no writer exists yet" | `"built"`, a writer exists, **and it now returns a REAL handle in live runs** |
| `boss-start-system.ts:149` | "There is no player **entity** in a live run today" | the real player handle is passed |

Left alone correctly: `component-stores.ts:248-256` and `player-store.ts:10` say *"Before this, `Player` was declared… `owed`"* — accurate past tense describing the migration they document.

### 2.8 Baselines extended, never weakened

`AGENTS.md` §4: *"When you change behaviour, change the test in the same change — and say why."* Each is a *measured baseline recorded as an assertion*, so all four had to move deliberately:

- `EXPECTED_M2_IDS`: `range("R-7", 1, 10)` → `range("R-7", 1, 11)`.
- `rule-coverage.test.ts`: length `51` → `52`, `R-7.` count `10` → `11`; the **exact ordered** ID array extended with `"R-7.11"`; the `it(...)` title renumbered.
- `coverage-report.test.ts`: `total` `51` → `52` — which also asserts `R-7.11` has a *naming* test, i.e. the new rule is **covered, not merely counted**.
- Two tests that asserted the *old* reality and were falsified by this change, updated to assert the new one (see §4.3).

---

## 3. Part 3 — the measured root cause

### 3.1 The blocking line and its ordering

`src/sim/ai/enemy-movement-system.ts`:

```
234:  const records = aiRecordsFor(world);
235:  const instances = behaviourInstancesFor(world);
237:  const transform = transformStoreOf(world);
238:  const velocity = velocityStoreOf(world);
238:  if (transform === undefined) return;      // <-- the whole system returns
...
265:    tickAttackTimers(record);               // <-- AFTER the return; never reached
```

`createAiRecord` has exactly one production caller (`:153`), downstream of that return:

```
$ grep -rn 'createAiRecord' src/ --include=*.ts
src/sim/ai/enemy-ai-core.ts:178:export function createAiRecord(
src/sim/ai/enemy-movement-system.ts:56:  createAiRecord,
src/sim/ai/enemy-movement-system.ts:153:  const record = createAiRecord(handle, x, z, moveSpeed);
```

### 3.2 The measurement

400 Survival ticks, `fix_creature`, seed 1 — 10 enemies alive:

```
AI records allocated: 0
Enemy slots: [2,3,4,5,6,7,8,9,10,11]
Transform store present: false
```

Ten enemies exist; **not one AI record was ever created.** `EnemyAISystem` is a complete no-op in every live run.

### 3.3 Why this blocks *both* damage directions

**player→enemy.** Needs (a) a `Transform` store + enemy positions, (b) `Target` built + a writer (without it `AbilitySystem`'s target resolution never succeeds, so no ability fires), (c) a loadout published in a live run (`publishStartingLoadout` has no production caller outside one unit test), (d) the seven behaviour-module factories (`src/sim/abilities/behaviors/` holds only `behavior.ts` + `registry.ts` — **zero** implementations; `AbilitySystem` re-anchors cooldowns and emits nothing), and (e) `projectile-system.ts`'s `unitsInProbe()` returning `[]`, whose own comment is direct evidence the path is **deliberately unbuilt rather than mis-wired**:

> *"at M2 there is no enemy capsule store (Transform + Enemy), so there are no unit entries to gather and the list is empty — the honest state of a world with no units. When M4 lands the capsule store, this resolver filters the grid's `queryRadius` result by faction; the projectile body itself does not change."*

**enemy→player.** `R-11.10`'s melee damage instance is instantaneous and needs no projectile — but `R-11.9`'s **gate** is `distanceTo(target) ≤ attackRange + RANGE_EPSILON_M`, and a distance needs two positions. It is the **same** `Transform` absence, one step earlier: the AI never runs, so nothing ever decides to attack. `tickAttackTimers` (`:265`) is behind the return, so wind-ups never tick; `UnstickState` (`steering.ts:510`) carries `windowStartX/Z` — a displacement-window origin, **not** a live position; and nothing else in the AI record holds one.

The initial brief's premise — *"wire the player→enemy damage path"* — and the Lead's first ruling both treated the two directions as independently reachable. They are not. **One missing capability gates both.**

### 3.4 What was deliberately *not* built

A driver that treated every enemy as in-range would have made enemies hit the player through walls, across the arena and from the far side of the map — a fabricated damage model wearing a rulebook citation — and would have turned the Survival gate fixture green for a **wrong reason**. It would also have been a module that cannot execute, which `AGENTS.md` §5 forbids (*"do not create placeholder modules for the future"*). A draft was written and then **deleted** (`src/sim/systems/enemy-attack-system.ts`; `grep` confirms nothing references it). This is the same refusal B3 made an hour earlier on the same milestone; the Lead recorded two workers refusing the same false green as the standard holding.

---

## 4. Verification

### 4.1 Commands and results

| Command | Result |
|---|---|
| `pnpm run typecheck` | **clean**, exit 0 |
| `pnpm run lint` (eslint + depcruise + prettier) | **exit 0**; `✔ no dependency violations found (285 modules, 1101 dependencies cruised)`; `All matched files use Prettier code style!` |
| `pnpm run test` | **6 failed files / 7 failed tests, 163 passed files / 1739 passed tests (1746)** — identical failure count to the baseline (see below) |
| `pnpm run test -- headless` | **6 failed files / 7 failed tests, 163 passed / 1739 passed (1746)** — the 2 gate fixtures are in the failing set |
| `pnpm run test:determinism` | **4 failed files / 5 failed tests, 5 passed files / 48 passed tests (53)** — **all 5 reds are recorded-value comparisons against stale digests; every property test passes** (see §4.1.1) |

**Note on the headless row.** `pnpm run test -- headless` runs the **whole** suite, not just `tests/headless/**`: per `AGENTS.md` §10, `pnpm run test -- <path>` bypasses the script's filter. Its totals are therefore identical to `pnpm run test`'s, and the headless-specific result is read off the two `tests/headless/*` entries in the failing set:

**The failing set is byte-for-byte the baseline's**, and this change added **zero** new failures:

```
❯ tests/determinism/golden-tape.test.ts   (1 failed)   <- stale recorded digest, Lead's to regenerate
❯ tests/determinism/replay.test.ts        (1 failed)   <- "
❯ tests/determinism/store-fold.test.ts    (1 failed)   <- "
❯ tests/determinism/lab-recording.test.ts (2 failed)   <- "
❯ tests/headless/classic-run.test.ts      (1 failed)   <- R-1.11(a) gate fixture
❯ tests/headless/survival-run.test.ts     (1 failed)   <- Survival gate fixture
```

Baseline at HEAD `2659082` was **6 failed files | 162 passed (168); 7 failed | 1733 passed (1740)**. Current, stable across 5 consecutive full runs: **6 failed files | 163 passed (169); 7 failed | 1739 passed (1746)**.

So the totals moved by exactly **+1 file / +6 tests, all 6 passing** — the 6 new player tests. The **failure count is identical to the baseline's (7)** and the failing set is the same six files. Two tests that this change would have broken (`bootstrap.test.ts`, `run-termination.test.ts`) were found and fixed (§4.3), so they contribute 0 to the failure count, and the second of them changed from passing-and-wrong to passing-and-right.

**One flaky observation, reported rather than omitted.** In one full-suite run the totals read `8 failed | 7 failed files`, with an 8th failure in `tests/unit/build/upgrade-content.test.ts` (*"no sim or registry source names a concrete upgrade or evolution id in code (R-10.14)"*). This is **not** caused by this change, and I verified that three ways rather than assuming it:
- It passes **5/5 in isolation** (`pnpm exec vitest run tests/unit/build/upgrade-content.test.ts`).
- The check strips comments, scans only `src/sim` and `src/content/registry`, and requires the id **quoted** (`new RegExp('["\'`]' + id + '["\'`]')`). None of my files is in those roots; `base-stats.ts` is in `src/content/player`, and it names `content/upgrades/attributes.ts` only unquoted, inside a comment.
- It walks `src/` with `readdirSync`/`statSync` at runtime, so it is exposed to a filesystem race under the parallel full-suite run — the likely mechanism for a one-off flicker.

It has **not** recurred in 5 subsequent full runs. I am reporting it because a number I state as stable should be one I actually observed to be stable, and this is the raw evidence for that claim. The two headless gate fixtures cannot reach green for the reason in §3 — the classic guardian's health stays pinned because *nothing* can damage it.

### 4.1.1 Determinism — the property tests all pass

`pnpm run test:determinism` → **4 failed files / 5 failed tests, 5 passed files / 48 passed (53)**.

The distinction that matters: every one of the 5 reds is a **recorded-value** comparison — a committed tape's stored digest versus a freshly computed one — and each is stale because this milestone's rule change moved the hashes. They are the Lead's to regenerate. **Every `R-16.5` property test passes**, including the ones that would catch a determinism defect introduced by this change:

```
✓ two replays of the seeded world hash identically (determinism holds with a non-empty world)
✓ run A and run B: two replays of one tape hash identically (R-16.5, R-14.8)
✓ the vacuity control: a mutated tick produces a DIFFERENT hash (14 §6)
✓ a tape with an extra input frame diverges — inputs are actually consumed
✓ a harness that never calls stepSimulation cannot hash like a real replay
✓ the store fold is load-bearing: one changed =hashed field changes the hash
✓ removing one seeded entity from a store changes the hash
✓ refuses to replay a tape against content with a different version (R-16.8)
✓ two runs from one tape produce identical recordings (15 §3.1)
✓ the hash check is non-vacuous: a mutated recorded hash disagrees (14 §6)
✓ the hash check is non-vacuous: a different seed builds a different world (14 §6)
✗ the committed golden.bin is byte-identical to a fresh build        <- recorded value
✗ the committed golden tape's expectedHash encodes the store fold    <- recorded value
✗ replaying the tape reproduces its recorded expectedHash exactly    <- recorded value
✗ damage: every recorded checkpoint hash re-derives from the tape    <- recorded value
✗ status: every recorded checkpoint hash re-derives from the tape    <- recorded value
```

This is the evidence that adding a `built` store with a real writer did **not** break determinism: the two-run identity tests, the vacuity control and the "store fold is load-bearing" test all pass *with the `Player` store populated*. `R-16.5` folds by ascending slot index (`R-2.11`), and `PlayerStore.slots()` preserves that order, so the new store folds reproducibly.

### 4.2 Mutation proof — the new tests are load-bearing

Per `AGENTS.md` §4 (*"a test that still passes when the implementation body is deleted asserts nothing"*). Three mutations applied to `src/sim/player/player-entity.ts`, each restored afterwards (`grep -c MUTATED` → `0`):

| # | Mutation | Result |
|---|---|---|
| 1 | delete `record.health = maxHealth` | **1 failed** / 5 passed — `R-7.11: the player starts at FULL health` fails on `0` vs `100` |
| 2 | ignore the stat sums (`computeMaxHealth(PLAYER_BASE_HEALTH, 0, 0)`) | **1 failed** / 5 passed — `R-7.1: … an upgrade scales it` fails |
| 3 | delete `store.set(handle, PLAYER_INITIAL_ROW)` | **4 failed** / 2 passed — the store-write guard kills four independent tests |

Mutation 3 is the strongest: it shows the suite tests the `Player` **row**, not merely that an entity exists.

### 4.3 The two tests this change falsified, and how they now test more

Both failures were **the change working** — each asserted the absence this task removed:

- `bootstrap.test.ts:163` asserted `liveCount === 1` / `b === 0`. A fresh world now allocates the player at tick 0, so the counts are `2` / `1`. Updated to assert the exact numbers **and** `a.liveCount !== b.liveCount` directly — the per-sim independence claim, stated rather than inferred, since a shared global would make `b` read `2` as well.
- `run-termination.test.ts:191` — *"with no player health the predicate is false"*, whose control variable was the `Player` store's **absence**. That control is gone. The test now asserts `Player` **is** present with exactly one row and the player **is** alive, so `R-7.8`'s predicate is false *because health is above 0*, not because there is no player to ask about. The remaining assertion is **stronger**: it still catches a predicate that would kill every run on tick 0.

### 4.4 Register and rulebook diff evidence

Register consistency machine-checked (§2.3). Rulebook diff `4 0` (§2.1). Working tree — **only in-scope paths**:

```
 M docs/design/01-core-rules.md          (R-7.11 + its constant row only)
 M src/sim/bootstrap.ts            M src/sim/systems/boss-start-system.ts
 M src/sim/combat/component-stores.ts    M src/sim/systems/movement-system.ts
 M src/sim/combat/health.ts        M src/sim/combat/index.ts
 M src/sim/hash/index.ts           M src/sim/hash/store-construction.ts
 M src/sim/hash/store-row-coverage.ts    M src/sim/session/run-termination.ts
 M tests/unit/combat/coverage-report.test.ts   M tests/unit/combat/rule-coverage.test.ts
 M tests/unit/combat/rule-coverage.ts          M tests/unit/session/run-termination.test.ts
 M tests/unit/sim/bootstrap.test.ts
?? src/content/player/  ?? src/sim/player/  ?? src/sim/combat/player-store.ts  ?? tests/unit/player/
16 files changed, 198 insertions(+), 34 deletions(-)
```

**Not touched**, as required: `tests/headless/**` (task-12 owns), `tests/fixtures/**`, `tests/determinism/**` (Lead's), `src/render/**`, `src/ui/**`, `src/app/**`. Nothing committed (`AGENTS.md` §7).

### 4.4.1 `wc -l` of every file created or changed, read back from disk

New files (5):

| Lines | File |
|---:|---|
| 69 | `src/content/player/base-stats.ts` |
| 14 | `src/content/player/index.ts` |
| 129 | `src/sim/combat/player-store.ts` |
| 198 | `src/sim/player/player-entity.ts` |
| 13 | `src/sim/player/index.ts` |
| 125 | `tests/unit/player/player-entity.test.ts` |

Changed files (16 tracked, `git status --porcelain`):

| Lines | File |
|---:|---|
| 1141 | `docs/design/01-core-rules.md` |
| 564 | `src/sim/bootstrap.ts` |
| 261 | `src/sim/combat/component-stores.ts` |
| 308 | `src/sim/combat/health.ts` |
| 177 | `src/sim/combat/index.ts` |
| 77 | `src/sim/hash/index.ts` |
| 200 | `src/sim/hash/store-construction.ts` |
| 90 | `src/sim/hash/store-row-coverage.ts` |
| 436 | `src/sim/session/run-termination.ts` |
| 172 | `src/sim/systems/boss-start-system.ts` |
| 407 | `src/sim/systems/movement-system.ts` |
| 52 | `tests/unit/combat/coverage-report.test.ts` |
| 194 | `tests/unit/combat/rule-coverage.test.ts` |
| 219 | `tests/unit/combat/rule-coverage.ts` |
| 402 | `tests/unit/session/run-termination.test.ts` |
| 189 | `tests/unit/sim/bootstrap.test.ts` |

Diff totals: **16 files changed, 198 insertions(+), 34 deletions(-)**, plus 6 new files.

**This report's own size:** ~375 lines, read back from disk after the final edit. The number is deliberately approximate and flagged as such: a *self*-measurement is invalidated by the very edit that records it (each attempt to write the exact figure changed it, twice — 338, then 375, then 377), so an exact self-count in prose is unfalsifiable and would be a fabricated precision. `wc -l` on the delivered file is the authority; the size of every *other* file above is exact because those numbers do not move when this document is edited.

### 4.5 What could not be verified

- **That the AI ever runs** — it does not, and that is the finding (§3.2).
- **That any damage flows in a live run** — `DamageDealt` is 0 and `EntityDied` is 0 after 400 ticks.
- **`R-7.8` end-to-end from a real damage event** — impossible while §3 holds. It is exercised only against a **synthetic** `Player` + `Health` row, which is a test of the rule, not of the game.
- **`playerHandle` resolving in a live run** — the Lead asked for this to be proven by live-run measurement, not a unit test. Measured: the `Player` store has exactly 1 row in a live run, so `playerHandleOf` and `run-termination`'s `playerHandle` now return a real handle where they previously returned `undefined`. **Not yet proven:** that a *death transition* consumes it, because nothing can damage the player. The reader is proven; its downstream effect is not reachable.

---

## 5. Claims about design the design did not settle

1. **`R-7.11`'s `100.0`** is a **reasoned default with a named assumption, not a measured result** — the owner's directed value, sized from the rulebook's own numbers (§2.1). Revisitable by a one-line amendment once playtest data exists.
2. **The player's initial `Player`-row column values** (`controllerState`, `dashState`, `coyote`, `buffer` = `0`) are **column values, not rulebook numbers**. `0` is the honest "no state yet" value, matching `EnemyStore`'s `ENEMY_FACTION_HOSTILE = 0`.
3. **Spawn i-frames are not armed by the writer.** `R-7.5` grants `SPAWN_IFRAME_S = 0.25` and arming that window is the health system's act on the tick it observes the entity; the record is left in the same "no window armed" state `createHealth` produces, rather than a partially-armed one this module would have to keep in sync.
4. **The player is not spawned with a `Transform` row**, and `Transform` therefore remains `owed` (§2.4) — a deliberate choice with a named reason, not an omission.
5. **`sim/player` declares a structural `PlayerWorldSlice`** rather than importing `World` (§2.6) — required to break a real cycle, with an existing precedent.
6. **The remaining duplication in `playerHandleOf`.** `sim/player` exports one accessor, but `enemy-movement-system`'s and `run-termination`'s copies **remain**, because those modules sit where importing `sim/player` risks an `IR-8` cycle and rewriting them is outside this task's boundary. This is a **named, remaining duplication**, reported rather than hidden. The follow-up should consolidate all three.
7. **The register doc's "No other file changes" claim is inaccurate.** `store-construction.ts`'s migration recipe implies a one-file change, but its own recipe names `createM2ComponentStores` in `component-stores.ts`. This migration touched **6 files** (§2.3), and B2's `Enemy` migration found the same discrepancy. The doc should be corrected.
8. **The register doc references `tests/determinism/store-construction.test.ts`, which does not exist.** The real checks live in `tests/determinism/combat-state-hash.test.ts` and `tests/unit/sim/hash/boss-state-hash.test.ts`. A stale pointer that would send a later reader to a missing file.

---

## 6. Specification for the follow-up capability (the Lead is scoping this)

**Objective:** make `Transform` real, so enemy positions exist and the AI runs. Everything else in §3.3 is downstream of it.

**Minimum viable scope, in dependency order:**

1. **Build the `Transform` store** and migrate it `owed` → `built` through the register recipe — `component-stores.ts` (import, `M2_STORE_KEYING`, `PER_ENTITY_STORES` release row, built map), `store-construction.ts` (`owed` → `built`, delete the `OWED_STORES` row), a row-fully-hashed assertion in `store-row-coverage.ts`, barrel exports. **The field list is already declared in two places that agree**: `02` §4.4 (`:239`) declares the store as `(pos, prevPos, rotY, prevRotY)` — *"fixed 5 floats"*, i.e. `pos`/`prevPos` are `{x,y,z}` — and `HASHED_FIELDS.Transform` (`hashed-fields.ts:47`) is already `["pos", "rotY"]`, matching `02` §7.4.1 (`:436`: *"Yes — `pos`, `rotY`"*, with `prevPos`/`prevRotY` interpolation-only per `R-2.12`). So the fold is already settled and the row is already half-declared; the migration must make the store match it, not invent a shape. **Note the asymmetry with this task's other finding:** `Player` had four field *names* declared and no implementation, and the fix was a store class; `Transform` needs the same, plus a writer.
2. **Give every enemy a position.** `sim/spawn/spawn-drain.ts` is the writer that already allocates the handle; it must seed the `Transform` row from the spawn placement it already computes. **Delete the `if (transform === undefined) return;` guard's need** — i.e. verify `EnemyAISystem` starts producing AI records (the measurement in §3.2 is the acceptance test: `AI records allocated` must equal the live enemy count).
3. **Then, and only then, the attack driver.** `06` §5.1's four steps are already implemented in `sim/ai/enemy-attack-executor` (`tryBeginAttack`, `resolveMeleeAttack`, `resolveRangedAttack`, `resolveDetonation`) and the wind-up/cooldown state machine is complete in `sim/ai/enemy-ai-core` (`windupTicksLeft`, `cooldownTicksLeft`, `canStartAttack`, `isCommitted`, `tickAttackTimers` — **already called** at `:265`). A driver must: run after `EnemyAISystem` (200) to gate on this tick's decision, and before `TargetingSystem` (400)/`DamageSystem` (1000) so `R-11.10`'s "instantaneous" damage lands the same tick; resolve only on the tick the wind-up reaches 0 with `wasCommitted` true; and take `damage`, `attackRangeM`, `attackIntervalS` and `element` from **`R-11.2`'s `archetype-stats.ts` row** — *not* from `MeleeAttack`, which carries only `kind` and the timing fields.
4. **Then `Target`** (`owed`, *"AI think cadence — no writer yet"*) and the loadout/behaviour factories, to close player→enemy (§3.3).

**Acceptance criteria for step 2 — use the §3.2 measurement as the gate:**
- `AI records allocated` equals the number of live enemies after 400 ticks (today: `0`).
- `Transform store present: true` (today: `false`).
- `R-7.8` reachable end-to-end from a **real** melee event: enemy melee → player health reaches 0 → `PLAYER_DEATH_LOCKOUT_S = 1.2` s (72 ticks) → `RUN_RESULTS` with outcome `failure`.
- Both directions of the `R-11.9` gate: an attack in range with a ready cooldown damages the player; one out of range, on cooldown, or still in wind-up does **not**.

**Do not** treat every enemy as in-range to make a fixture pass. That is a fabricated mechanism and produces a false green (§3.4).

---

## 7. Summary

| Item | State |
|---|---|
| `R-7.11` + constant row | **done** — 4 insertions / 0 deletions; `R-7.9` untouched |
| `PLAYER_BASE_HEALTH = 100.0`, one literal at L1 | **done** |
| `Player` store, `owed` → `built` + full register migration | **done** |
| Player entity + `Health` row (`maxHealth = health = 100`) at tick 0 | **done** |
| `boss-start-system` passes the real handle | **done** |
| Four stale `owed` claims corrected | **done** |
| Two architecture violations fixed at source | **done** |
| 6 new player tests + 3-mutation proof | **done** |
| Baselines extended, not weakened | **done** |
| typecheck / lint / depcruise / prettier | **green** |
| `pnpm run test` | **at baseline** — 7 failures, same 6 files as baseline, zero new failures; 1739 passing |
| **player→enemy damage** | **NOT WIRED** — `Transform` + positions + `Target` + loadout + behaviour factories |
| **enemy→player damage** | **NOT WIRED** — the same `Transform` absence, one step earlier |
| **`R-7.8` from a real damage event** | **PROVABLE, NOT REACHABLE** |

**The one-line version:** the player is now a real entity with real health, and the rulebook now declares that health; **no damage can flow in either direction until `Transform` is built, because its absence silently no-ops the entire enemy AI** — which makes `R-7.8` provable but not reachable.