# 05 — Progression and Meta

**Status:** working draft, complete for MVP.
**Owner layer(s):** L2 `sim` (run state: XP, levels, level-up state machine, run-result computation, in-run Essence ledger, derived-stat recompute), L3 `services` (durable state: SaveService, Essence commit, permanent upgrades, unlocks, statistics), L1 `content` (XP curve table, upgrade/permanent-upgrade/unlock definitions), L0 `core` (events, RNG streams, ids).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` (authoritative — all `R-*` cited, never restated), `docs/horden_spec_and_development_plan_init.md` v1.1 (intent).
**Referenced by:** `04-abilities-upgrades.md` (choice-generation call contract), `08-ui-ux.md` (level-up overlay, results screen, laboratory screen), `12-save.md` (durable StateV schema), `11-content-schemas.md` (upgrade/permanent-upgrade/unlock records), `13-performance.md` (orb pool budget), `14-testing.md` (determinism seams for the XP award path and the Essence commit).
**Rule IDs owned:** none — this document implements rules defined in `01-core-rules.md` and owns no new `R-*` IDs. Where it must fix a value the rulebook left open, that value is marked `[DEFAULT — see OPEN-QUESTIONS]` and recorded in `## Deferred` below.

> **Sibling-file notice.** The header list above assumes `02-simulation.md` and `04-abilities-upgrades.md` exist. Neither file exists in `docs/design/` as of this writing. Where this document must align with them, it aligns with the **authoritative rulebook** directly (`01-core-rules.md` §14 for the pause matrix, §10 for the upgrade model) and marks the seam; the alignment must be re-checked when those files land. If `02-simulation.md` later states a pause matrix that differs from R-14.3, **R-14.3 wins** (charter §1) and this document does not change.

---

## 1. Purpose and the run/meta boundary

This document owns the two lanes of progression:

- **In-run progression (sim-owned, ephemeral):** XP orbs → XP total → levels → upgrade choices → applied upgrades → the run's derived stats. All of this lives inside the run's `World` and is destroyed at run end.
- **Meta progression (service-owned, durable):** the run-result payload → Essence → permanent upgrades → creature unlocks → statistics. All of this lives in the SaveService's durable document and survives reload and process restart.

The boundary is a single arrow, the **run-result payload** (section 7). Nothing else crosses. In particular, the sim never reads the save document, and the SaveService never reads live sim state — it reads exactly one immutable payload plus the run's award ledger.

### 1.1 Run-scoped vs durable

| Run-scoped (destroyed at run end / region teardown) | Durable (survives reload) |
|---|---|
| `xpTotal` (XP banked toward the next level) — R-9.7 | Essence balance — R-15.1, R-15.4 |
| `level` (1…`PLAYER_LEVEL_CAP`) — R-9.6 | Permanent-upgrade levels (`vitality`…`recovery`) — R-15.5 |
| Pending level count (multi-level queue) — R-9.8 | Creature unlock booleans — R-15.7 |
| Applied-upgrade counts per `upgradeDefId` (R-10.11 idempotency guard) | Tracked statistics — R-15.1 |
| Ability levels and slots — R-5.1, R-10.8 | Settings (`camSensitivity`, difficulty, `reduceMotion`) — R-14.11 |
| Reroll / banish budgets for this run — R-9.10 | Best survival time, best run score — R-1.13 |
| Banished-upgrade set (per run) — R-9.10 | Content-registry version folded into the save — R-16.8 |
| Run Essence award ledger (uncommitted) — R-15.4 | — |
| `runSeed`, RNG stream states — R-16.1 | — |

The run's derived stats are frozen at run start except for in-run upgrades (R-18.15): meta contributions are read once at bootstrap, then never re-read mid-run.

### 1.2 Ownership boundary, named

- **The sim (L2) owns run state.** `ExperienceSystem`, `UpgradeSystem`, `RunResultSystem`, and the `EssenceLedger` are sim systems; they run under `stepSimulation` and are reconstructible from `(runSeed, inputTape, contentVersion)`.
- **The SaveService (L3) owns durable state.** It is the only writer to IndexedDB. It consumes `RunResult` payloads and `UpgradePurchaseRequest` commands and persists once per event (R-18.8).
- **The only crossing is the run-result payload.** The sim emits `RunEnded(RunResult)`; the SaveService subscribes, computes and commits Essence and statistics, and emits `RunResultCommitted`. No other sim→save channel exists.

### 1.3 The two committed write events

Only these two flows mutate durable progression state:

| Flow | Trigger | Write |
|---|---|---|
| Run settle | `RunEnded(RunResult)` | Add run Essence to balance, bump statistics, apply unlocks earned this run (one transaction, R-18.8) |
| Meta purchase | `MetaUpgradePurchased{ id, newLevel, cost }` from the laboratory (hub only, R-18.15) | Deduct Essence, persist permanent-upgrade level |

Creature unlocks earned by a run are written in the run-settle transaction, not a second write.

---

## 2. Experience service

`ExperienceSystem` is a sim system ticking per R-14.3 (it runs only in `RUN_ACTIVE`; it is frozen in every other state — orb collection during `REGION_TRANSITION` is lost per R-18.12).

### 2.1 The XP orb as a pooled entity

An orb is an entity carrying:

```ts
interface OrbComponent {
  value: number;          // XP awarded on collection (float; see 2.3)
  magnetState: 'idle' | 'pulled';
  spawnedRegionIndex: number; // 1..3, for the region XP multiplier
}
```

Orbs sit on `LAYER_PICKUP` (R-2.8) with a sphere collision radius `ORB_RADIUS_M` (R-9.2). They are drawn from a fixed pool; if the pool is exhausted the spawn request is dropped and counted (R-18.17). Orbit around the player does not exist — the magnet moves orbs on a straight pull (R-9.4).

### 2.2 Value assignment at spawn

The reward step (R-5.14 step 4) calls `spawnXpOrb(world, tier, regionIndex)`:

1. `base = XP_PER_TIER[tier]` (R-9.1 tier table — cited, not restated).
2. `dropCount` orbs are created, default `1` (R-9.3; the `dropCount > 1` policy is a Deferred item in the rulebook — this doc uses `1`).
3. Each orb's `value` is multiplied by the region XP multiplier `1 + 0.15 × (regionIndex - 1)` **at spawn time** (R-9.1). Spawn-time multiplication (not collection-time) means an orb carries its region's value across a region transition — but R-18.12 despawns uncollected orbs at region teardown, so in practice the two are equivalent in MVP.
4. Orb value is a **float**; no rounding occurs. The XP total is compared to the integer threshold table with a float comparison `xpTotal >= xpToNext(level)`. `[DEFAULT — see OPEN-QUESTIONS Q-5.A]` Rationale: rounding orbs to integers would silently lose 0.15-multiplier precision; keeping XP float is deterministic (R-16.6 permits basic float ops).

Orb entity values for a single kill are identical (same tier, same region); variation per orb requires `dropCount > 1` and is Deferred.

### 2.3 Pickup detection and magnet

Per tick, for each live orb, in ascending entity index order (R-2.11):

```
pickupRadius = PICKUP_RADIUS_BASE_M × (1 + Σ pickupRadiusPct)        // R-9.2
magnetRadius = pickupRadius × MAGNET_RADIUS_MULT                      // R-9.4
d = distance(orb.centre, player.centre)                              // XZ plane

if d <= magnetRadius:                       // pull first, settle after
    dir = normalize(player.centre - orb.centre)                       // R-18.18 guards |v|<EPS
    orb.pos = moveTowards(orb.pos, player.centre, MAGNET_PULL_SPEED_MPS × dt)
    orb.magnetState = 'pulled'

// collection test runs AFTER the pull step on the same tick (R-9.4)
if d <= pickupRadius:
    collect(orb)
```

Ordering guarantees:
- **Magnet pull is evaluated before the collection test each tick** (R-9.4). An orb that enters the magnet radius and is pulled onto the player is collected the same tick.
- Pull is a straight line with no orbit and no deceleration (R-9.4).
- Pull is evaluated against the player capsule centre; `moveTowards` uses the same linear-in-velocity integrator family as R-3.2's `moveTowards`, but as an instantaneous position step at `MAGNET_PULL_SPEED_MPS`.

### 2.4 Collection ordering when several orbs land on the same tick

Multiple orbs can be in contact on one tick. The collection loop:

1. Iterates orbs in **ascending entity index order** (R-2.11, R-16.4).
2. Sums their `value` into a single scalar `collectedXp` for the tick.
3. Despawns each collected orb (returns it to the pool, emits `EntityDespawned`).
4. Applies **one** award of `collectedXp` per tick (section 2.5), so a multi-orb tick crosses at most the thresholds that the summed XP warrants, and `pendingLevelCount` is incremented by the number of thresholds crossed — not by the number of orbs.

Ordering does not change the final XP total (addition is commutative) but it does fix the **draw order** of any downstream randomness and the state hash (R-16.5); ascending-index iteration is therefore required, not incidental.

### 2.5 Award path into the XP total

```ts
function awardXp(world, amount) {
  const p = world.player;
  if (p.level >= PLAYER_LEVEL_CAP) {          // R-9.6
    ledger.bankEssence(amount × XP_ORB_VALUE_TO_ESSENCE);  // XP->Essence at cap
    emit('XpAwarded', { amount, convertedToEssence: amount × XP_ORB_VALUE_TO_ESSENCE });
    return;
  }
  p.xpTotal += amount;                         // never lost, never rounded (R-9.7)
  emit('XpAwarded', { amount, convertedToEssence: 0 });

  // loop: one tick can cross several thresholds (R-9.7, R-9.8 step 5)
  while (p.level < PLAYER_LEVEL_CAP && p.xpTotal >= xpToNext(p.level)) {
    p.xpTotal -= xpToNext(p.level);            // carry-over: excess rolls forward
    p.level += 1;
    pendingLevelCount += 1;
    emit('LevelReached', { level: p.level });
  }
  if (pendingLevelCount > 0 && sessionState === RUN_ACTIVE) {
    requestLevelUp();                          // section 3
  }
}
```

- **Carry-over on level-up:** the threshold for the crossed level is subtracted and the remainder stays in `xpTotal` (R-9.7). A single orb worth more than one threshold therefore carries into the next level.
- **Multi-level in one tick:** the `while` loop increments `pendingLevelCount` once per threshold crossed. `pendingLevelCount` is the sim's level-up queue depth; the state machine presents choices one level at a time.
- **At the level cap:** no level-up, and XP is converted to Essence at `XP_ORB_VALUE_TO_ESSENCE` (R-9.6). Essence banked this way goes into the run's Essence ledger (section 8/9), not the XP total.
- **Run end with XP banked:** `xpTotal` toward an unearned level is **not** persisted (R-9.7). It dies with the run. This is explicit and intended; do not "bank" leftover XP into Essence.

### 2.6 XP curve lookup

The per-level threshold is the rulebook's formula (R-9.5) materialised as a precomputed integer table at content load — `Math.pow` is not called at runtime (R-16.6). `xpToNext(L)` is a table lookup. This document does not restate the formula or its constants; see R-9.5.

```ts
// content layer, built once at load
const XP_CURVE: readonly number[] = buildXpCurve(); // index L -> xpToNext(L), L in 1..PLAYER_LEVEL_CAP-1
```

---

## 3. Level-up state machine

The level-up flow is a sub-FSM nested inside the run session FSM (R-1.14). It is entered from `RUN_ACTIVE`, drives the session into `LEVEL_UP` (R-1.14), and returns to `RUN_ACTIVE`.

### 3.1 States

| State | Session state | Meaning | Gameplay systems |
|---|---|---|---|
| `LU_IDLE` | `RUN_ACTIVE` | no level-up pending | tick (R-14.3) |
| `LU_GRACE` | `LEVEL_UP` | `LEVEL_UP_GRACE_TICKS` elapse so the killing blow and orb pickup resolve visually | tick, except input ignored (R-14.4) |
| `LU_PRESENT` | `LEVEL_UP` | `CHOICE_COUNT` candidate cards shown; awaiting selection | frozen except `CleanupSystem` + `UpgradeSystem` (R-14.3, R-14.4) |
| `LU_APPLY` | `LEVEL_UP` | selection applied atomically at the start of the next tick | `UpgradeSystem` tick, others frozen |
| `LU_EXIT` | `RUN_ACTIVE` | return to gameplay; decrement queue, loop to `LU_PRESENT` if levels remain | tick |

Only `LU_IDLE` runs outside `LEVEL_UP`.

### 3.2 Transitions

```
LU_IDLE --threshold crossed (pendingLevelCount>0, state RUN_ACTIVE)--> LU_GRACE
LU_GRACE --grace elapsed (6 ticks)--> LU_PRESENT
LU_PRESENT --candidate selected (pointer/key)--> LU_APPLY
LU_APPLY --effect + recompute done (1 tick)--> LU_EXIT
LU_PRESENT --skip selected (R-9.10)--> LU_APPLY   [applies the skip award]
LU_EXIT --pendingLevelCount>0--> LU_PRESENT
LU_EXIT --pendingLevelCount==0--> LU_IDLE
any --player death (health<=0 same tick)--> LU_IDLE, run -> RUN_RESULTS (R-18.7)
```

Entry condition: `pendingLevelCount > 0` while `sessionState === RUN_ACTIVE`. The entry is requested by `awardXp` (section 2.5) or by the forced region-clear level-up (R-1.10).

### 3.3 Per-state simulation behaviour

- **`LU_GRACE`.** `LEVEL_UP_GRACE_TICKS` ticks run with gameplay systems executing exactly as in `RUN_ACTIVE` **except input is ignored** (R-14.4). During these ticks the player can still be damaged and killed; enemies, projectiles, status, and collection all run. A death during grace takes the death transition (3.5). The choice generator (section 5) is invoked at the **end** of grace, so the pool reflects any state change (e.g. an incoming kill) that happened during grace.
- **`LU_PRESENT`.** All gameplay systems freeze except `CleanupSystem` and `UpgradeSystem` (R-14.3). Cooldowns, spawns, and the run timer do not advance (R-9.12 — no special case for boss fights). Presenting the overlay emits `LevelUpOffered` (the catalogue event, `02-simulation.md` §8.2). The overlay is React/Zustand UI fed by the throttled UI-state projection (charter §2.3); it never mutates sim state directly.
- **`LU_APPLY`.** On the first tick after selection, `applyUpgrade` runs (section 6), emitting `UpgradeApplied`. The choice's effect is atomic — either all of it applies or none (R-10.7).
- **`LU_EXIT`.** `pendingLevelCount -= 1`. If `pendingLevelCount > 0` the FSM returns to `LU_PRESENT` **immediately with the remaining queue** — the grace step does **not** re-run for a queued multi-level (the grace exists to let one killing blow resolve, and it already did). When `pendingLevelCount == 0`, the session returns to `RUN_ACTIVE` (R-9.8 step 6).

### 3.4 If the level-up UI is dismissed

There is no "close" action. The overlay can only be left by **selecting** a candidate or by **Skip** (R-9.10). Skip is always available: it banks `SKIP_ESSENCE` Essence into the run ledger and consumes the level with no upgrade (R-9.10). If a UI-side error leaves the sim in `LU_PRESENT` with no selection, the sim does nothing — it stays frozen until the projection delivers a selection; there is no timeout that would silently drop a level. If the tab is hidden while `LEVEL_UP` is open, the session stays in `LEVEL_UP` (R-18.10) and the overlay is unchanged on return.

### 3.5 Level-up vs death on the same tick

Two orderings must be pinned:

- **Death while a level-up is queued or open** (`LU_GRACE`, `LU_PRESENT`, or a pending queue): the level-up is **discarded**, `pendingLevelCount` is cleared, the run proceeds to `RUN_RESULTS` (R-9.13, R-18.7). `xpTotal` is not applied.
- **Level and death are both newly caused on the same tick** (e.g. an orb collected and a lethal hit in the same tick): the tick order is fixed by the sim's system order (R-14.3): `DamageSystem` runs before `ExperienceSystem`. So a lethal hit resolves first; if the player is at 0 HP the run is entering `RUN_RESULTS`, and the same-tick orb award is a no-op because the award path only requests a level-up when `sessionState === RUN_ACTIVE`. The orb is still collected and its Essence banked (XP converted is moot; `xpTotal` is discarded at results). Net rule: **death wins; the level-up is discarded.**

### 3.6 At max level

At `PLAYER_LEVEL_CAP` (R-9.6) no threshold is crossed, so a level-up is never requested; orbs award Essence directly (section 2.5). `LU_IDLE` persists for the rest of the run.

---

## 4. Upgrade choice generation

### 4.1 Responsibility split (05 vs 04)

`04-abilities-upgrades.md` owns the **upgrade model and the build maths**: the `UpgradeDef` schema, categories (R-10.1), rarity tiers (R-10.2), rarity weights (R-10.3), the Fortune modifier (R-10.4), the draw algorithm internals (R-10.5), eligibility predicates (R-10.6, R-10.10), level caps (R-10.8), slot-limit behaviour (R-10.9), the evolution system (R-10.12), and synergy weighting (R-10.13).

**This document (05) owns:** *when* generation happens (the level-up FSM trigger), the *shortfall/fallback* handling (R-9.11), the reroll/banish/skip bookkeeping and their per-run budgets (R-9.10), and the RNG stream the generator draws from.

### 4.2 Call contract

```ts
// implemented in 04 (sim/upgrade), called by 05's level-up FSM
interface ChoiceRequest {
  world: World;
  screenIndex: number;         // 0-based within this level-up; rerolls reuse the index
  rerollCount: number;         // how many rerolls used on this screen
  banished: ReadonlySet<UpgradeDefId>;
}
interface UpgradeChoice {
  upgradeDefId: UpgradeDefId;
  rarity: Rarity;
  drawnIndex: number;          // the ascending draw position, for UI ordering (R-9.9)
}
function generateChoices(req: ChoiceRequest): UpgradeChoice[]; // length == CHOICE_COUNT, or shorter only if truly empty
```

05 calls `generateChoices` at the end of `LU_GRACE`. 04 returns exactly `CHOICE_COUNT` candidates by applying R-9.9 (eligible pool → sample without replacement by rarity weight) with R-9.11's fallback ladder filling any shortfall. Candidate order in the UI is **ascending `drawnIndex`**, ties by ascending `upgradeDefId` (R-9.9).

### 4.3 Deterministic RNG stream

All choice generation, rerolls, and banishes draw from `STREAM_CHOICE` (R-16.1 index 3). No other system may draw from this stream (R-16.2). Because the generator's draw count depends only on the eligible pool size and `CHOICE_COUNT` (fixed), the stream's advance per screen is reproducible from `runSeed`.

### 4.4 Choices per screen

`CHOICE_COUNT` cards (R-9.8). The MVP always presents three; the "or four" in the init brief §5.2 is resolved to three by R-9.8, which is authoritative.

### 4.5 Rerolls, banishes, skips

| Action | Base amount | Earned by | Spent | Effect |
|---|---|---|---|---|
| Reroll | `REROLLS_BASE` (R-9.10) | Fortune skill line (post-MVP; see Deferred) | per use | fresh draw excluding nothing already seen this screen (R-9.10) |
| Banish | `BANISHES_BASE` (R-9.10) | (mechanic present, no MVP earner) | per use | permanently removes one offered upgrade from this run's pool for all future screens (R-9.10) |
| Skip | unlimited | n/a | per level | banks `SKIP_ESSENCE` Essence, no upgrade (R-9.10) |

Budgets are **per run** and live in run state (they are not durable). A reroll used when no eligible upgrade remains is refunded and the screen falls back to the shortfall ladder (R-18.20). Reroll/banish counts are sim state and therefore hashed (R-16.5 covers player level and XP; the run's reroll/banish counters are additional hashed scalars `[DEFAULT — see OPEN-QUESTIONS Q-5.B]`).

### 4.6 Shortfall ladder

Owned here, per R-9.11: eligibility set → attribute not at max → `fallback_heal` → `fallback_essence`. The ladder always yields `CHOICE_COUNT` entries because `fallback_essence` is uncapped and unconstrained (R-9.11).

---

## 5. Applying an upgrade

### 5.1 Responsibility split

04 owns `applyUpgrade(world, upgradeDef, choice)`'s per-category mutation and the atomic-effect semantics (R-10.7, R-10.11). 05 owns the **recompute/invalidation** step and the event contract, because derived-stat recomputation is the progression system's job and is where the run's numbers become internally consistent.

### 5.2 Application path by category

At `LU_APPLY`, `UpgradeSystem` runs `applyUpgrade` for the selected candidate, then `recomputeDerivedStats`.

| Category (R-10.1) | Path | Slot accounting |
|---|---|---|
| `NewAbility` | fill lowest free active slot, level 1 (R-10.9) | consumes 1 active slot |
| `AbilityUpgrade` | raise owned ability's level; may unlock an evolution check (R-10.12) | no slot change |
| `Attribute` | add to the attribute's stat pool; cap `ATTRIBUTE_LEVEL_MAX` (R-10.8) | none |
| `Passive` | fill lowest free passive slot, level 1 | consumes 1 passive slot |
| `Special` | run the special def (evolution recipes are `Special`, R-10.12) | evolution frees ingredient slots (R-10.12) |

All application is idempotent-guarded by the per-run `appliedCount` map keyed on `upgradeDefId` (R-10.11).

### 5.3 Ordering when multiple effects apply at once

`recomputeDerivedStats` produces each derived stat by evaluating its pools in a fixed order, mirroring the damage pipeline's separation of flat and percentage pools (R-6.1, R-6.2):

1. **Base** from the creature record (R-15.8).
2. **In-run flat adds** summed first (e.g. flat max-health).
3. **In-run percentage pool** summed, then applied once (`1 + Σ pct`).
4. **Meta percentage pool** applied **after** in-run pools, clamped by `META_STAT_MULT_CAP` (R-15.9).
5. **Derived clamp** for that stat (e.g. move speed clamped by `PLAYER_MAX_SPEED_CAP_MPS`, R-3.1).

Step 4 is what makes R-18.15 true: meta contributions are a *separate, last, capped* pool, so a mid-run upgrade never re-derives the meta term.

### 5.4 Recalculation checklist

`recomputeDerivedStats(world)` must, in this order, recompute and cache:

| Derived stat | Sources | Consumed by | Rule |
|---|---|---|---|
| `maxHealth` | creature base + vitality meta + maxHealth% upgrades | health clamp (R-7.1) | R-7.1, R-15.5 |
| `health` clamp on maxHealth change | — | healing (R-7.10) | R-7.1 |
| `healthRegenPerSecond` | upgrades | regen (R-7.2) | R-7.2 |
| `shield`/`shieldMax` | upgrades | shields (R-7.3) | R-7.3 |
| `moveSpeed` (max speed) | agility meta + moveSpeed% upgrades | movement (R-3.1) | R-3.1, R-15.5 |
| `playerStatusResist` | upgrades/passives | knockback/stun (R-3.11) | R-3.11 |
| `damageFlat`, `damagePct` pools | power meta + damage% upgrades | damage steps 1–2 (R-6.1) | R-6.2 |
| `critChance`, `critMultiplier` | precision meta + crit upgrades, clamped | damage step 3 (R-6.3) | R-6.3 |
| `defenderDR` (from armour/DR buffs), clamped | upgrades | damage step 4 (R-6.4) | R-6.4 |
| `elementResistance[]` | upgrades | damage step 5 (R-6.5) | R-6.5 |
| `healingEffectiveness` | recovery meta + upgrades | heals (R-7.10) | R-7.10, R-15.5 |
| `pickupRadius` / magnet radius | pickupRadius% upgrades | orb detection (R-9.2, R-9.4) | R-9.2 |
| `fortune` | fortune stat (default 0) | rarity weights (R-10.4) | R-10.4 |
| `dashCharges`, dash recharge | upgrades | dash (R-3.9) | R-3.9 |
| ability cooldowns / intervals | ability levels, evolution overrides | trigger (R-5.3) | R-5.3, R-10.12 |

**Cooldowns are not reset by an upgrade** (R-5.17); they are recomputed as *rates* only. Recomputing `maxHealth` raises the ceiling but never heals (setting `health` below the new ceiling is preserved; raising the ceiling does not top up). Health is clamped down only if `health > maxHealth`.

### 5.5 Events emitted on application

| Event | Payload | Emitted by |
|---|---|---|
| `UpgradeApplied` | `{ upgradeDefId, category, rarity, newLevel, levelUpScreenIndex, tick }` | `applyUpgrade` (R-10.11) |
| `AbilityEvolved` | `{ ingredients, outputAbilityDefId, slot }` | evolution path (R-10.12) |
| internal step: recompute derived stats | — (no payload of values; the UI reads the projection) | `recomputeDerivedStats` |
| `LevelUpOffered` | `{ level, candidates }` | `LU_PRESENT` entry (section 3.3) |
| `LevelUpSkipped` | `{ level, essenceAwarded }` | Skip path (R-9.10) |

`UpgradeApplied` is the only signal the UI/audio layers consume for a build change (charter §2.4: events are the only cross-module signalling).

---

## 6. Run result computation

When the run reaches `RUN_RESULTS` (R-1.14, R-1.11), `RunResultSystem` reads the frozen final snapshot and produces exactly one immutable payload. It is computed once; re-entry is guarded (section 9.3).

```ts
interface RunResult {
  // identity
  runSeed: number;                  // uint32 (R-1.2)
  mode: 'classic' | 'survival';     // R-1.3
  outcome: 'victory' | 'failure' | 'abandoned';  // R-1.11 (abandoned counts as failure for stats, R-15.1)
  contentVersion: string;           // R-16.8

  // time
  runTimeS: number;                 // float, gameplay seconds (R-1.15)
  survivalSeconds: number;          // float; equals runTimeS (survival basis, R-1.13)

  // progression snapshot
  playerLevel: number;              // int 1..PLAYER_LEVEL_CAP (R-9.6)
  regionsCleared: number;           // int; portal entries completed, 0..3 (R-1.10)

  // combat tallies (all int)
  killsByTier: Record<EnemyTier, number>;   // R-9.1 tiers
  totalKills: number;               // Σ killsByTier
  bossesDefeated: number;           // guardian + final boss kills (R-12.13)
  damageDealt: number;              // float, Σ DamageDealt.amount against enemies
  damageTaken: number;              // float, Σ DamageDealt.amount against the player

  // survival-only
  score: number;                    // int, R-1.13 formula (0 in classic)

  // economy
  essenceBySource: EssenceBySource; // the run's Essence ledger snapshot (section 8)
  essenceEarned: number;            // Σ of the ledger incl. completion bonus (R-15.4)

  // unlocks earned this run
  unlocksEarned: CreatureId[];      // R-15.7
}
```

### 6.1 Run-defeat path (failure / abandoned)

- Entered on player death (R-7.8) after `PLAYER_DEATH_LOCKOUT_S`, or on "Exit run" from the pause menu (R-1.11c).
- `outcome = 'failure'` (death) or `'abandoned'` (exit). Both count as a run for statistics (R-15.1).
- `regionsCleared` is the number of portal entries actually made.
- `score = 0` (Classic has no scoreboard).
- `unlocksEarned`: a Guardian killed earlier in the run still counts (R-15.7 `aquafin`); a final boss cannot die in a failure run, so `thornback` cannot drop here.
- **An abandoned run forfeits only its unbanked completion bonus** (R-15.10) — which a failure never earns anyway; kills already banked stay. So `essenceEarned` for failure and abandoned is identical except that abandoned also forgoes nothing, since completion is the only bonus not already in the ledger.

### 6.2 Run-completion path (victory)

- Entered when `finalboss_rootheart` dies (R-1.11a, R-12.13).
- `outcome = 'victory'`.
- `regionsCleared = 3` (all Classic regions cleared on a victory). R-1.10/R-15.3 — the portal-entry 20 is earned on entries 1 and 2; the completion bonus (R-15.3) is computed at results.
- `score = 0`.
- `unlocksEarned` includes `thornback` (complete a Classic run once, R-15.7).
- The completion bonus is added to `essenceEarned` (R-15.3 row "Complete a Classic run (victory)").

### 6.3 Survival run

- No regions, no victory (R-1.12). `outcome` is `'failure'` (death) or `'abandoned'`.
- `survivalSeconds = runTimeS`; `score` is computed by R-1.13 (`SURVIVAL_SCORE_PER_SECOND × survivalSeconds + killScore + bossScore`; constants cited from R-1.13/R-9.1, not restated). `bossScore = 1000 × bossesDefeated`.
- Essence is the scoreboard share (R-15.3, R-15.6) plus the kill Essence banked during the run; bosses award no region Essence in Survival (R-1.12).
- `regionsCleared = 0`.

### 6.4 Immutability

The payload is `Object.freeze`d once computed. `RUN_RESULTS` freezes the sim (R-14.10); only `CleanupSystem` runs after entry. Statistics are read from the payload, never from live sim state, so the results screen and the save write see identical numbers.

---

## 7. Run reward calculation → Essence

### 7.1 Awards are banked during the run; rewards settle once at the end

Essence has two faces:

- **Banked-during-run awards** — kill Essence, region-clear Essence, skip Essence, XP-at-cap conversion. These accumulate in the run's in-memory **Essence award ledger** (section 8) as they happen, because R-9.3 banks Essence *at kill time* (the drop step banks it directly rather than dropping an entity).
- **End-of-run awards** — the completion bonus (R-15.3) and, in Survival, the scoreboard share (R-15.3, R-15.6). These can only be computed once the run ends.

`essenceEarned` = ledger total + end-of-run awards. The single commit happens at `RUN_RESULTS` (R-15.4, R-18.8).

### 7.2 Award pipeline

```
on run start        : ledger = new EssenceLedger(runId = runSeed)
on enemy death      : ledger.bank('kill', tierEssence(tier))            // R-9.1, R-9.3
on portal entry     : ledger.bank('region_clear', ESSENCE_REGION_CLEAR) // R-1.10
on level-up Skip    : ledger.bank('skip', SKIP_ESSENCE)                 // R-9.10
on XP award @ cap   : ledger.bank('xp_cap', amount × XP_ORB_VALUE_TO_ESSENCE) // R-9.6
on RunEnded         :
    if outcome == 'victory':
        ledger.bank('run_complete', ESSENCE_RUN_COMPLETE_PER_REGION × regionsCleared) // R-15.3
    if mode == 'survival':
        ledger.bank('survival_score', floor(score / SURVIVAL_ESSENCE_DIVISOR))        // R-15.3, R-15.6
    if outcome == 'abandoned':
        drop any unbanked completion award (there is none banked; R-15.10)
    result.essenceEarned = ledger.total()
    commit once -> SaveService
```

### 7.3 Anti-double-count rules

| Rule | Mechanism |
|---|---|
| A kill's Essence is counted exactly once | The bank call is inside the single reward step (R-5.14 step 4), which runs once per death (R-7.6). |
| Region-clear Essence is counted once per portal entry | The bank call is inside the portal-activation transition, which fires once per region (R-1.9). |
| Survival scoreboard Essence is awarded once | `ledger.bank('survival_score', …)` is guarded by a `settled` flag set on the first `RunEnded` for the run (section 8.3). |
| The completion bonus is not applied twice | Same `settled` guard; the bonus is computed only inside the settle path. |
| A run cannot settle twice | The `RunResult` payload is computed once per run (section 6.4, section 8.3); the ledger is frozen after settle. |
| Region-clear Essence in Survival | Survival has no regions (R-1.12), so the region-clear bank never fires. |

### 7.4 The ledger

```ts
type EssenceSource =
  | 'kill' | 'elite' | 'boss' | 'region_clear'
  | 'skip' | 'xp_cap' | 'run_complete' | 'survival_score';

interface EssenceLedger {
  runId: number;                                   // == runSeed
  bySource: Record<EssenceSource, number>;         // ints
  events: { source: EssenceSource; amount: number; tick: number }[]; // audit trail
  total(): number;                                 // Σ bySource
  bank(source: EssenceSource, amount: number): void;  // no-op if frozen
  freeze(): void;                                  // set on settle
}
```

The ledger is run-scoped sim state (it is destroyed with the run) **until** it is folded into the `RunResult` payload. After that, its snapshot lives only in the payload (and in the persisted statistics).

### 7.5 Worked example

A **Classic victory**, Normal difficulty, duration `runTimeS = 900 s`, with these tallies (all Essence values cited from R-9.1/R-15.3, not restated):

**Kill Essence (banked at kill time, R-9.3 / R-15.2 / R-9.1):**

| Tier | Count | Essence each | Subtotal |
|---|---:|---:|---:|
| Basic | 300 | 1 | 300 |
| Fast | 50 | 1 | 50 |
| Tank | 20 | 2 | 40 |
| Ranged | 15 | 2 | 30 |
| Explosive | 10 | 2 | 20 |
| Elite | 8 | 5 | 40 |
| Guardian (`guardian_rootbeast`) | 1 | 50 | 50 |
| Final boss (`finalboss_rootheart`) | 1 | 150 | 150 |
| **Kill subtotal** | | | **680** |

`300 + 50 + 40 + 30 + 20 + 40 + 50 + 150 = 680`.

**Other banked awards:**

| Source | Basis | Essence |
|---|---|---:|
| Region clear | 2 portal entries (region 1→2, region 2→3), `ESSENCE_REGION_CLEAR` (R-1.10) | 40 |
| Skip | 2 level-ups skipped, `SKIP_ESSENCE` (R-9.10) | 4 |
| XP at cap | player never hit `PLAYER_LEVEL_CAP` | 0 |
| **Banked subtotal** | | **724** |

**End-of-run awards:**

| Source | Basis | Essence |
|---|---|---:|
| Run complete | `ESSENCE_RUN_COMPLETE_PER_REGION × regionsCleared = 50 × 3` (R-15.3) | 150 |
| Survival scoreboard | not Survival | 0 |
| **End-of-run subtotal** | | **150** |

**Total Essence for the run:**

```
essenceEarned = kill(680) + regionClear(40) + skip(4) + xpCap(0) + runComplete(150) + survival(0)
              = 680 + 40 + 4 + 0 + 150 + 0
              = 874
```

The ledger banks `874` across the run (724 mid-run, 150 at settle), and the SaveService commits `874` once at `RUN_RESULTS` (R-15.4, R-18.8).

*Assumption on region-clear count:* R-1.10 grants `ESSENCE_REGION_CLEAR` "on each portal entry". A Classic run has two portals (after regions 1 and 2); region 3 completes via the final boss with no portal, so there are **2** region-clear awards, not 3. The completion bonus separately uses `regionsCleared = 3`. `[DEFAULT — see OPEN-QUESTIONS Q-5.C]`

**Survival variant (for contrast), 420 s, 1 guardian killed, 2 double-boss cycles missed:**

```
survivalSeconds = 420
killScore       = Σ enemyTierScore over kills; suppose total kills score 4,600
bossScore       = 1000 × bossesDefeated = 1000 × 0 = 0
score           = SURVIVAL_SCORE_PER_SECOND × 420 + 4,600 + 0 = 10 × 420 + 4,600 = 4,200 + 4,600 = 8,800
survival Essence = floor(8,800 / SURVIVAL_ESSENCE_DIVISOR) = floor(8,800 / 100) = 88   // R-15.3, R-15.6
kill Essence    = banked during the run (R-9.1) — say 310
total           = 310 + 88 = 398
```

(Written as `score = 4200 + 4600 + 0 = 8800`. Constants cited from R-1.13/R-15.3.)

---

## 8. Essence ledger and durability

### 8.1 Where Essence lives during a run

During a run Essence lives **only** in the run's `EssenceLedger` (sim, memory). The durable Essence balance is **not** touched mid-run — no per-kill save write. This satisfies R-18.8 ("at most one save write per discrete event") and R-15.4 ("the transaction is persisted once" at `RUN_RESULTS`).

### 8.2 Commit at run end

At `RUN_RESULTS`, the SaveService:

1. Receives `RunEnded(RunResult)`.
2. Reads `result.essenceEarned` and `result.essenceBySource`.
3. Adds `essenceEarned` to the durable balance.
4. Applies `result.unlocksEarned` to the durable unlock set.
5. Applies `result.statisticsDelta` to durable statistics (section 11).
6. Persists **once** (a single IndexedDB transaction).
7. Emits `RunResultCommitted { runId, essenceAdded, newBalance }`.

### 8.3 Double-commit protection

A run ending twice (double `RUN_RESULTS` entry, a race between the death path and the pause-menu exit, a page reload mid-settle) must not credit Essence twice.

```ts
type CommitState = 'UNSETTLED' | 'SETTLING' | 'SETTLED';

interface RunSettlement {
  runId: number;               // == runSeed, unique per run
  state: CommitState;
  result?: RunResult;
}
```

| State | Meaning | Legal exits |
|---|---|---|
| `UNSETTLED` | run in progress; ledger accruing | → `SETTLING` on first `RunEnded` |
| `SETTLING` | payload computed, commit in flight | → `SETTLED` on `RunResultCommitted`; → `UNSETTLED`-fail on write error (retry) |
| `SETTLED` | committed; further `RunEnded` ignored | (terminal) |

Guards:
- **Sim-side:** `RunResultSystem` computes the payload exactly once and freezes it (section 6.4); re-entry is a no-op.
- **Save-side idempotency:** the durable document stores `lastSettledRunId`. A `RunEnded` whose `runId` equals `lastSettledRunId` is ignored (belt-and-braces against a replay of the same payload after a reload). Because `runId == runSeed` and a run seed is generated fresh per run (R-1.2), collisions are not possible within a session; the id is the idempotency key.
- **Crash mid-settle:** the write is a single transaction, so it either fully lands (balance + unlocks + stats + `lastSettledRunId`) or does not land at all. A `SETTLING` state on load is treated as `UNSETTLED` and re-settled from the persisted payload if one was checkpointed, else the run is discarded (no partial credit). `[DEFAULT — see OPEN-QUESTIONS Q-5.D]`

---

## 9. Permanent upgrade laboratory

### 9.1 Definition shape (content)

```ts
interface MetaUpgradeDef {
  id: 'vitality' | 'power' | 'agility' | 'precision' | 'recovery';
  displayName: string;
  stat: DerivedStatKey;          // which derived stat it feeds
  effectPerLevel: number;        // e.g. 0.04 (fraction), per R-15.5
  cost: (level: number) => number; // Essence cost to buy level (level -> level+1)
  levelMax: number;              // META_UPGRADE_LEVEL_MAX (R-15.5)
  pool: 'pct_multiplicative' | 'flat'; // how it combines (R-15.9)
  icon: string;
}
```

### 9.2 The MVP tree (five upgrades)

The MVP ships exactly the five upgrades in R-15.5 (init brief §20.1). Effects and cost formulas are defined **in R-15.5** and are cited here, not restated:

| id | Stat fed | Pool | Cap |
|---|---|---|---|
| `vitality` | max health | multiplicative % | `META_STAT_MULT_CAP` binds (R-15.9) |
| `power` | damage | multiplicative % | as above |
| `agility` | move speed | multiplicative % | as above |
| `precision` | crit chance | additive % (crit has its own clamp, R-6.3) | as above |
| `recovery` | healing effectiveness | multiplicative % | as above |

`Fortune` and `Magnetism` (init brief §10.2) are **post-MVP** (R-15.5, rulebook Deferred item 5); the `fortune` stat exists in read paths and defaults to 0. Do not design them in.

### 9.3 Per-level cost and effect

Per-level cost is monotonically increasing and defined in R-15.5 (`50 × (level+1)` for most, `60 ×` for `precision`, `40 ×` for `recovery`); the total cost to max is `base × 45` (R-15.5). This document does not restate the numbers. The UI shows each level's next cost and the effect delta, computed from `MetaUpgradeDef`.

### 9.4 Purchase rules and validation

Purchases are hub-only (R-18.15) and validated in this order (first failure returns):

```ts
function canPurchase(meta: MetaUpgradeDef, currentLevel: number, balance: number): PurchaseCheck {
  if (currentLevel >= meta.levelMax) return { ok: false, reason: 'MAX_LEVEL' };       // R-15.5
  const cost = meta.cost(currentLevel);
  if (balance < cost) return { ok: false, reason: 'INSUFFICIENT_ESSENCE' };            // R-15.11
  // R-15.5 defines no prerequisites between the five upgrades; none exist in MVP.
  return { ok: true, cost };
}
```

Prerequisites: **none** in the MVP. R-15.5 defines five independent upgrades with per-level costs and no tree edges; the schema reserves a `prerequisites?: MetaPrereq[]` field for post-MVP but the validator rejects any MVP definition that uses it. `[DEFAULT — see OPEN-QUESTIONS Q-5.E]`

On a valid purchase the SaveService deducts cost, increments the level, recomputes the meta pool, persists (one write, R-18.8), and emits `MetaUpgradePurchased { id, newLevel, cost, newBalance }`.

### 9.5 Anti-trivialization: the meta multiplier cap

R-15.9 is the explicit anti-trivialization rule: the combined multiplicative contribution of **all** permanent upgrades to any **one** derived stat is capped at `META_STAT_MULT_CAP` (at most +25% from meta on a single stat), applied as its own pool **after** in-run upgrades. Implementation is the formula in R-15.9 (`metaStatMult = min(1 + Σ metaPct_for_stat, META_STAT_MULT_CAP)`). This is the mechanism the nominal per-level effects hit at high levels (R-15.9's worked arithmetic shows `vitality` binding at level 6+). This document cites R-15.9 and does not restate its numbers.

The cap is enforced inside `recomputeDerivedStats` step 4 (section 5.3), so an over-capped configured value silently clamps rather than being rejected at purchase time — the player may still buy levels past the binding point; the UI shows "effect capped" once the stat's meta contribution would exceed the cap. `[DEFAULT — see OPEN-QUESTIONS Q-5.F]`

---

## 10. Unlock system

### 10.1 Definition shape (content)

```ts
type UnlockTrigger =
  | { kind: 'starter' }
  | { kind: 'bossDefeat'; bossId: BossId }
  | { kind: 'stageCompletion'; mode: RunMode }
  | { kind: 'challenge'; challengeId: ChallengeId }          // post-MVP trigger type
  | { kind: 'exploration'; regionId: RegionId; milestoneId: string }
  | { kind: 'achievement'; achievementId: AchievementId }    // post-MVP trigger type
  | { kind: 'essencePurchase'; cost: number };               // post-MVP trigger type

interface UnlockDef {
  creatureId: CreatureId;
  trigger: UnlockTrigger;
}
```

### 10.2 Trigger types

All six trigger types named in init brief §9 are modelled in the schema, but only the **MVP subset** fires in MVP content. The trigger vocabulary is closed; adding a kind is a schema change, not a new system branch.

| Trigger kind | Valuation/check path | MVP active? |
|---|---|---|
| `starter` | applied at profile creation | yes |
| `bossDefeat` | run result: `bossesDefeated` includes `bossId` when the boss id matches (R-12.13) | yes |
| `stageCompletion` | run result: `mode` + `outcome === 'victory'` | yes |
| `challenge` | challenge completion event (Challenge Mode out of MVP, R-1.3) | no — schema only |
| `exploration` | exploration milestone event from the stage system | no — schema only |
| `achievement` | achievement milestone event (section 12) | no — schema only |
| `essencePurchase` | laboratory purchase against balance | no — schema only |

The checks for active triggers run **once per run settle**, reading the immutable `RunResult` — never mid-run, never per-tick, never reading live sim state (this keeps R-18.15 intact and the run reproducible).

### 10.3 Valuation/check path

```ts
function evaluateUnlocks(result: RunResult, defs: UnlockDef[], owned: Set<CreatureId>): CreatureId[] {
  const earned: CreatureId[] = [];
  for (const def of defs) {                      // ascending creatureId (R-2.11 spirit)
    if (owned.has(def.creatureId)) continue;
    if (matches(def.trigger, result)) earned.push(def.creatureId);
  }
  return earned;
}
```

`matches`:

- `bossDefeat`: the run's kill set contains `bossId` (guardian or final boss, per R-12.13).
- `stageCompletion`: `result.mode` is the required mode and `result.outcome === 'victory'` (R-1.11a).

### 10.4 How a new unlock is surfaced

At settle, the SaveService applies `unlocksEarned` and emits `CreatureUnlocked { creatureId, runId }`. The results screen (init brief §12.5, "Rewards and unlocks") lists new unlocks; the character-selection screen reads the durable unlock set. Unlocks are one-way booleans, never revoked (R-15.7). All unlock booleans are written in the same settle transaction as Essence and statistics (one write, R-18.8).

### 10.5 Creature roster and starting roster

- **MVP roster:** three creatures (init brief §20.1, R-15.7). The other two archetypes (init brief §3.2) are post-MVP.
- **Starting roster:** exactly one creature (`emberling`), granted by the `starter` trigger. A fresh profile has no others.

### 10.6 MVP unlock list (concrete)

| creatureId | trigger | Surfaced when |
|---|---|---|
| `emberling` | `starter` | profile creation |
| `aquafin` | `bossDefeat` `guardian_rootbeast` | any run in which the region-2 Guardian dies (R-12.13) |
| `thornback` | `stageCompletion` `classic` (victory) | any Classic victory run |

This is the complete MVP unlock set. Do not add creatures, challenges, or purchase unlocks (they are post-MVP and would be scope creep per charter §3).

---

## 11. Statistics tracking

### 11.1 Schema

The init brief §10.3 lists the required counters; R-15.1 fixes the persisted set. This document extends the per-run view (init brief §12.5) as **run-scoped** counters that fold into the durable totals at settle.

```ts
interface PersistentStats {
  // init brief §10.3 / R-15.1
  totalRuns: number;
  totalKills: number;
  bossesDefeated: number;
  stagesCompleted: number;       // Classic victories (R-1.11a)
  creaturesUnlocked: number;
  totalPlaytimeS: number;
  bestSurvivalTimeS: number;
  bestRunScore: number;
  totalEssenceEarned: number;
}

interface RunStats {              // run-scoped; folds into PersistentStats at settle
  kills: number;
  killsByTier: Record<EnemyTier, number>;
  bossesDefeated: number;
  damageDealt: number;
  damageTaken: number;
  runTimeS: number;
  score: number;                 // R-1.13
  essenceEarned: number;
}
```

### 11.2 Where each counter is incremented

| Counter | Incremented at | Event |
|---|---|---|
| `totalRuns` | settle, every outcome (R-1.11) | `RunEnded` |
| `totalKills` | settle, `+= result.totalKills` | `RunEnded` |
| `bossesDefeated` | settle, `+= result.bossesDefeated` | `RunEnded` |
| `stagesCompleted` | settle, `+= 1` iff `outcome === 'victory'` | `RunEnded` |
| `creaturesUnlocked` | settle, `+= result.unlocksEarned.length` | `RunResultCommitted` |
| `totalPlaytimeS` | settle, `+= result.runTimeS` | `RunEnded` |
| `bestSurvivalTimeS` | settle, `max(current, result.survivalSeconds)` | `RunEnded` |
| `bestRunScore` | settle, `max(current, result.score)` | `RunEnded` |
| `totalEssenceEarned` | settle, `+= result.essenceEarned` | `RunResultCommitted` |

Run-scoped counters (`RunStats`) are incremented **during** the run from sim events:

| Run counter | Source event | Notes |
|---|---|---|
| `kills`, `killsByTier` | `EntityDied` (enemy faction) | mirrors the reward step, R-5.14 |
| `bossesDefeated` | `BossDefeated` (R-12.13) | |
| `damageDealt` | `DamageDealt` where `targetHandle` is enemy faction | sum `amount` (R-6.12) |
| `damageTaken` | `DamageDealt` where `targetHandle` is the player | sum `amount` |
| `runTimeS` | `RunTimer` (R-1.15) | read at settle |
| `score` | computed at results (R-1.13) | Survival only |
| `essenceEarned` | ledger total | section 7.4 |

### 11.3 Aggregation across runs

All durable counters are **accumulated** at settle (sum or max, per the table above). There is no per-run history list in the MVP — the durable document holds only the totals (R-15.1). Run-scoped `RunStats` is discarded with the run.

### 11.4 Write policy

Statistics are **never written per-frame and never per-tick**. The only writes are the single settle transaction (R-18.8, init brief §18) and the single purchase transaction (section 9.4). The `damageDealt`/`damageTaken` sums accumulate in memory from `DamageDealt` events and reach durable storage exactly once, at settle — so the per-tick event volume costs no storage writes. `[DEFAULT — see OPEN-QUESTIONS Q-5.G]`

`creaturesUnlocked` is derived at settle from the durable unlock set rather than tracked independently, to prevent drift: `creaturesUnlocked = ownedUnlocks.size`. `[DEFAULT — see OPEN-QUESTIONS Q-5.H]`

---

## 12. Achievement hooks

**Achievements are out of MVP scope.** The init brief's MVP scope (§20.1) lists **no** achievement content, and R-15.1 does not include any achievement statistic. The init brief §18 ("Persist: … Achievements") describes the **save system's** willingness to persist them, and §9 lists "achievement milestones" as a *future* unlock trigger — neither places achievements in MVP (charter §3: no invented features).

Consequences for this design:

- The `achievement` unlock trigger kind exists in the `UnlockTrigger` union (section 10.1) so the schema is forward-compatible, but **no MVP unlock uses it** and no MVP code path evaluates it.
- No achievement counters are added to `PersistentStats` (section 11.1). The save schema (`12-save.md`) may reserve a namespaced `achievements: {}` field, but this document defines no achievement records and no evaluation path.
- `08-ui-ux.md` must **not** design an achievements screen for MVP. If one appears, it is a defect against the MVP scope (charter §3).

If a future pass adds achievements, the minimal model would be: a content-defined `AchievementDef { id, predicate over RunResult | PersistentStats }`, evaluated once per run settle and once per purchase, persisted as a one-way boolean set — the same shape as unlocks (section 10.3). That model is **not** adopted here; recording it would be designing it in.

---

## 13. Traceability table

Each in-scope rule mapped to the section that implements it and the module/file that will own it. Module paths follow the layer model (charter §2.3) and the init brief §19 tree (`src/sim`, `src/services`, `src/content`).

| Rule | Section | Owning module / file |
|---|---|---|
| R-1.2 (runSeed) | 6, 8.3 | `sim/progression/runResult.ts` (`runId = runSeed`) |
| R-1.10 (region clear reward) | 7.2 | `sim/progression/essenceLedger.ts` + `sim/stage/portal.ts` |
| R-1.11 (run end conditions) | 6.1, 6.2 | `sim/progression/runResult.ts` |
| R-1.13 (survival scoreboard) | 6.3, 7.5 | `sim/progression/runResult.ts` |
| R-1.14 (run session FSM) | 3.1 | `sim/progression/levelUp.ts` (nested FSM) |
| R-1.15 (run timer) | 6, 11.2 | `sim/time/runTimer.ts` |
| R-3.1 (move speed) | 5.4 | `sim/progression/derivedStats.ts` |
| R-3.9 (dash charges) | 5.4 | `sim/progression/derivedStats.ts` |
| R-3.11 (status resist) | 5.4 | `sim/progression/derivedStats.ts` |
| R-5.3 (intervals/cooldowns) | 5.4 | `sim/abilities/cooldown.ts` |
| R-5.14 (reward step ordering) | 2.2, 7.3 | `sim/combat/drops.ts` |
| R-5.17 (cooldown persistence) | 5.4 | `sim/abilities/cooldown.ts` |
| R-6.1, R-6.2 (damage pools) | 5.3 | `sim/progression/derivedStats.ts` |
| R-6.3 (crit) | 5.4 | `sim/progression/derivedStats.ts` |
| R-6.4 (DR), R-6.5 (resist) | 5.4 | `sim/progression/derivedStats.ts` |
| R-6.12 (damage event) | 11.2 | `core/events` |
| R-7.1 (health), R-7.2 (regen), R-7.3 (shields) | 5.4 | `sim/progression/derivedStats.ts` |
| R-7.8 (player death) | 6.1 | `sim/progression/runResult.ts` |
| R-7.10 (healing) | 5.4 | `sim/progression/derivedStats.ts` |
| R-9.1 (orb values) | 2.2 | `content/balance/xpCurve.ts`, `sim/progression/xpOrb.ts` |
| R-9.2 (orb pickup) | 2.3 | `sim/progression/xpOrb.ts` |
| R-9.3 (drops) | 2.2 | `sim/combat/drops.ts` |
| R-9.4 (magnet) | 2.3 | `sim/progression/xpOrb.ts` |
| R-9.5 (XP threshold) | 2.6 | `content/balance/xpCurve.ts` |
| R-9.6 (level cap) | 2.5, 3.6 | `sim/progression/experience.ts` |
| R-9.7 (overflow XP) | 2.5 | `sim/progression/experience.ts` |
| R-9.8 (level-up FSM) | 3, 4.4 | `sim/progression/levelUp.ts` |
| R-9.9 (choice generation) | 4.1–4.3 | `sim/upgrade/choiceGen.ts` (04) called from `levelUp.ts` (05) |
| R-9.10 (reroll/banish/skip) | 4.5 | `sim/progression/levelUp.ts` |
| R-9.11 (fallback ladder) | 4.6 | `sim/upgrade/choiceGen.ts` |
| R-9.12 (level-up in boss fight) | 3.3 | `sim/progression/levelUp.ts` |
| R-9.13 (level-up discarded on death) | 3.5 | `sim/progression/levelUp.ts` |
| R-10.7 (apply semantics) | 5.2 | `sim/upgrade/apply.ts` (04) |
| R-10.8 (level caps) | 5.2 | `sim/upgrade/apply.ts` (04) |
| R-10.9 (slot limits) | 5.2 | `sim/upgrade/apply.ts` (04) |
| R-10.11 (application) | 5.2 | `sim/upgrade/apply.ts` (04) |
| R-10.12 (evolutions) | 5.2, 5.4 | `sim/upgrade/evolution.ts` (04) |
| R-12.13 (boss rewards) | 6, 10.2 | `sim/boss/rewards.ts` |
| R-13.6 (final-boss gating) | 6.2 | `sim/stage/finalBoss.ts` |
| R-13.7 (region rewards) | 7.2 | `sim/progression/essenceLedger.ts` |
| R-14.3 (pause matrix) | 3.3 | `sim/systems/registry.ts` |
| R-14.4 (level-up pause redirect) | 3.3 | `sim/progression/levelUp.ts` |
| R-14.10 (run results freeze) | 6.4 | `sim/progression/runResult.ts` |
| R-15.1 (statistics) | 11 | `services/save/stats.ts` |
| R-15.2 (Essence per tier) | 7.2 | `sim/progression/essenceLedger.ts` |
| R-15.3 (run awards) | 7.2 | `sim/progression/essenceLedger.ts` |
| R-15.4 (run reward calculation) | 7.1, 8.2 | `sim/progression/essenceLedger.ts`, `services/save/settle.ts` |
| R-15.5 (permanent upgrades) | 9.2, 9.4 | `content/meta/upgrades.ts`, `services/save/meta.ts` |
| R-15.6 (survival Essence) | 7.2 | `sim/progression/essenceLedger.ts` |
| R-15.7 (unlock requirements) | 10 | `content/meta/unlocks.ts`, `services/save/unlocks.ts` |
| R-15.9 (meta multiplier cap) | 5.3, 9.5 | `sim/progression/derivedStats.ts` |
| R-15.10 (Essence never lost) | 6.1, 7.2 | `services/save/settle.ts` |
| R-15.11 (no pay-to-win) | 9.4 | constraint on `services/save/meta.ts` |
| R-16.1 (RNG streams) | 4.3 | `core/rng/streams.ts` |
| R-16.5 (state hash coverage) | 4.5 | `sim/replay/hash.ts` |
| R-18.8 (single write per event) | 1.3, 8.2, 11.4 | `services/save/SaveService.ts` |
| R-18.12 (orb lost at region transition) | 2, 2.5 | `sim/progression/xpOrb.ts` |
| R-18.15 (meta frozen at run start) | 1.1, 5.3, 9.4 | `sim/bootstrap.ts` |
| R-18.17 (pool exhaustion) | 2.1 | `sim/progression/xpOrb.ts` |
| R-18.20 (reroll on empty pool) | 4.5 | `sim/progression/levelUp.ts` |

---

## 14. What this document does not own

- **The upgrade model and build maths** — categories, rarity, weights, the draw algorithm, eligibility predicates, level caps, slot-limit behaviour, evolutions, synergy weighting. Owned by `04-abilities-upgrades.md` (R-10). This document owns only the *trigger*, the *fallback ladder*, the *reroll/banish/skip budgets*, the *recompute step*, and the *stream choice*.
- **The pause matrix and system ordering** — owned by `02-simulation.md` (and, where it exists, by R-14.3/R-14.4, which win).
- **The durable save schema, migrations, and defaults** — owned by `12-save.md` (R-18.8; init brief §18). This document specifies *what* is durable and *when* it is written, not the serialised form.
- **Content record schemas and validation** — owned by `11-content-schemas.md`. The interfaces here are design sketches; the persisted/validated schema lives there.
- **UI layout of the level-up overlay, results screen, and laboratory** — owned by `08-ui-ux.md` (init brief §12).
- **XP orb pool budget and object pooling mechanics** — owned by `13-performance.md` (init brief §16.2). This document states orbs are pooled; the budget is there.
- **Damage computation itself** — owned by `03-combat.md` (R-6). This document consumes `DamageDealt` for statistics only.
- **Region/stage structure and portal mechanics** — owned by `07-world-stages.md` (R-13). This document consumes region-clear and completion signals.
- **Boss encounters and their reward triggers** — owned by `06-enemies-bosses.md` (R-12).

---

## Deferred (needs a decision)

Each item below is a value or shape this document had to fix where the rulebook was silent; the doc uses the minimal default noted inline, and each is recorded here and flagged for `OPEN-QUESTIONS.md`.

1. **Q-5.A — XP is a float, not an integer.** R-9.1's region multiplier (`1 + 0.15 × (regionIndex-1)`) makes orb values fractional; R-9.5's threshold is an integer. Minimal default: keep XP float and compare `xpTotal >= xpToNext(level)` with a float compare. **Needs a decision** on whether XP should be floored per orb or per tick in `11-content-schemas.md`/balance pass.
2. **Q-5.B — Reroll/banish counters in the state hash.** R-16.5 lists the hash fields (tick, stores, run state, level, XP, streams 0–3) and does not mention the reroll/banish counters. Minimal default: include them as additional hashed run scalars, since they change future choice draws. **Needs a decision** in `02-simulation.md`/`14-testing.md`.
3. **Q-5.C — Number of region-clear awards in a Classic victory.** R-1.10 grants `ESSENCE_REGION_CLEAR` "on each portal entry"; R-13.7 says "region clear grants … 20" without distinguishing the final region. Minimal default: **2** awards (two portals; region 3 completes via the final boss with no portal), and the completion bonus separately uses `regionsCleared = 3`. The worked example (section 7.5) assumes this. **Needs a decision** in `01-core-rules.md` (a one-line clarification to R-1.10/R-13.7).
4. **Q-5.D — Crash-recovery policy mid-settle.** Whether a payload is checkpointed so a crashed `SETTLING` can re-settle, or the run is simply discarded. Minimal default: discard (no partial credit) unless the payload was already persisted. **Needs a decision** in `12-save.md`.
5. **Q-5.E — Prerequisites between permanent upgrades.** R-15.5 defines five independent upgrades with no tree edges. Minimal default: no prerequisites; the schema reserves a field the MVP validator rejects. **Needs a decision** if a tree is wanted post-MVP.
6. **Q-5.F — Purchase past the meta cap.** R-15.9 clamps the meta pool; it does not say whether the UI should block buying levels whose effect would be capped. Minimal default: allow the purchase, show "effect capped". **Needs a decision** in `08-ui-ux.md`.
7. **Q-5.G — Where damage tallies accumulate.** `damageDealt`/`damageTaken` are summed from per-instance `DamageDealt` events (R-6.12) and reach storage once at settle. Minimal default as stated. **Needs a decision** only if per-instance volume proves a perf concern in `13-performance.md`.
8. **Q-5.H — `creaturesUnlocked` derived vs tracked.** Minimal default: derived from the durable unlock-set size at settle rather than tracked independently, to prevent drift. **Needs a decision** in `12-save.md` if the derived form complicates migrations.
9. **Q-5.I — `dropCount > 1` orb policy.** R-9.1's table and R-9.3's `dropCount` field exist but the MVP uses `1` orb per kill; whether a multi-orb kill makes orbs independent or a single split-value orb is undefined. Minimal default: `1` orb per kill. **Needs a decision** in `06-enemies-bosses.md`/balance pass (this mirrors the rulebook's own Deferred item 11).
10. **Q-5.J — Achievement persistence slot.** The init brief §18 lists "Achievements" among things the save system persists, but MVP scope (§20.1) does not include achievements. Minimal default: the save schema may reserve a namespaced empty field; no achievement records, counters, or UI exist in MVP. **Needs a decision** in `12-save.md` on whether to reserve the field now or omit it.