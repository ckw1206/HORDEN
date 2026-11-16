# 05 — Progression and Meta

**Status:** working draft, complete for MVP.
**Owner layer(s):** L2 `sim` (run state: XP, levels, level-up state machine, run-result computation, in-run Essence ledger, derived-stat recompute), L3 `services` (durable state: SaveService, Essence commit, permanent upgrades, unlocks, statistics, **per-character durable tier and the local ladder**), L1 `content` (XP curve table, upgrade/permanent-upgrade/unlock definitions), L0 `core` (events, RNG streams, ids).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` (authoritative — all `R-*` cited, never restated), `docs/horden_spec_and_development_plan_init.md` v1.1 (intent).
**Rule IDs owned:** none — this document implements rules defined in `01-core-rules.md` and owns no new `R-*` IDs. Where it must fix a value the rulebook left open, that value is marked `[DEFAULT — see §Deferred Q-5.x]` and recorded in `## Deferred` below, which is the definition site of this document's local `Q-5.*` question IDs. **§16.3's `characterLevel` rate `N` and §17.4's rating constants are rulebook gaps, escalated (`Q-5.N`, `Q-5.K`), not inlined.**

**Document map:** §1–14 are the MVP run/meta design (unchanged in substance). **§15–19 are the three-tier progression and local-ranking design** — §15 the three tiers and their boundaries, §16 the per-character durable tier (T-C) field by field, §17 the local-only ranking, §18 the requirement list handed to `12-save.md`, §19 the traceability additions for §15–18.

> **Sibling-file notice.** Both sibling files named in the header now exist and are authoritative for their seams: `02-simulation.md` (session FSM, pause matrix, event catalogue) and `04-abilities-upgrades.md` (upgrade model and offer generation). This document conforms to both — it does not restate their artifacts. In particular the pause matrix is owned by R-14.3 and mirrored in `02-simulation.md` §6, which states at line 312 that its scheduler masks "implements the R-14.3 matrix exactly"; and the offer-generation signature is **owned by `04` §8.2** (`generateOffers`, `AGENTS.md` §1), which this document consumes without widening (§4.2).

---

## 1. Purpose and the run/meta boundary

This document owns the two lanes of progression:

- **In-run progression (sim-owned, ephemeral):** XP orbs → XP total → levels → upgrade choices → applied upgrades → the run's derived stats. All of this lives inside the run's `World` and is destroyed at run end.
- **Meta progression (service-owned, durable):** the run-result payload → Essence → permanent upgrades → creature unlocks → statistics. All of this lives in the SaveService's durable document and survives reload and process restart.

The boundary is a single arrow, the **run-result payload** (section 7). Nothing else crosses. In particular, the sim never reads the save document, and the SaveService never reads live sim state — it reads exactly one immutable payload plus the run's award ledger.

### 1.1 Run-scoped vs durable

> **Scope note.** This table is the **run/meta boundary** and it is complete for what it covers: the two lanes sections 1–14 describe. It is **not** the whole durability model. There is a **third tier** — durable state scoped to one character rather than to the whole profile — defined in **§15**, and the table below deliberately does not list it, because every row here is either run state or account-wide profile state. A reader who needs the complete boundary reads §15.1; a reader who needs the run/meta split reads this table. **§15.1 restates these two tiers so that all three boundaries are auditable in one place**, and does not replace this one.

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
- **The only crossing is the run-result payload.** The sim emits `RunEnded` — the lane-S catalogue event whose declared payload is `outcome, runTimeS, tick` (`02` §8.2), **not** a `RunResult` — and `RunResultSystem` computes and freezes the `RunResult` payload (§6.4) inside the producing tick. The SaveService is handed that frozen payload on the app side, computes and commits Essence and statistics, and emits `RunResultCommitted`. No other sim→save channel exists.

### 1.3 The two committed write events

Only these two flows mutate durable progression state:

| Flow | Trigger | Write | Commit-completion event (lane D) |
|---|---|---|---|
| Run settle | `RunEnded` (lane S; the frozen `RunResult` of §6 is read alongside it) | Add run Essence to balance, bump statistics, apply unlocks earned this run (one transaction, R-18.8) | `RunResultCommitted { runId, essenceAdded, newBalance }` |
| Meta purchase | `UpgradePurchaseRequest` from the laboratory (hub only, R-18.15) | Deduct Essence, persist permanent-upgrade level | `MetaUpgradePurchased { upgradeDefId, newLevel, cost, newBalance }` |

Creature unlocks earned by a run are written in the run-settle transaction, not a second write.

**These two events are lane D (`02` §8.1.1), and the lane's rules bind this document.** Lane D is produced by exactly **one** named L3 producer — the `SaveService` — and carries exactly three events: `RunResultCommitted`, `MetaUpgradePurchased`, and `CreatureUnlocked` (emitted at settle, §10). Three consequences follow, and each one corrects an earlier reading of this section:

- **Lane-D events carry no `tick`.** They are emitted outside the per-tick buffer, on commit completion, so `02` §8.1.1's table gives them `no tick order` and states *"a lane-D event's emission instant depends on an IndexedDB transaction completing … there is no tick to correlate it with."* A `tick` field here would be a fabricated ordering claim. The payloads above therefore carry none, and this document must not add one.
- **The "Trigger" column names the *cause*, not the event.** The previous revision of this table listed `MetaUpgradePurchased { id, newLevel, cost }` in the Trigger column, which read the *outcome* as the *input* — the purchase is driven by `UpgradePurchaseRequest` (§9.2) and `MetaUpgradePurchased` is what the `SaveService` emits once the write lands. The two are now separated, which is what makes R-18.8's one-write-per-event claim checkable.
- **The sim is not a consumer of lane D.** `02` §8.1.1 forbids L1/L2 subscription: *"a sim decision that depends on a save outcome would make the simulation depend on a wall-clock write and break the replay contract (R-16.4, R-16.5)."* So §11.2's statistics counters, which the `SaveService` itself increments on `RunResultCommitted`, are durable-state bookkeeping — not sim state — and must not be read back into a run.
- **`RunEnded` does not carry the `RunResult` — it is the *trigger* for reading it.** The catalogue's row is `RunEnded | outcome: 'victory'|'failure'|'abandoned', runTimeS, tick` (`02` §8.2), and **no catalogue row carries a `RunResult` field**, because `RunResult` is the payload **type** this document owns (§6), produced by `RunResultSystem` in-tick (§6.4) and frozen there — not an event field. `RunEnded` is the lane-S catalogue event that *marks* the run's end; the frozen payload is read alongside it. Earlier revisions of this document wrote `RunEnded(RunResult)`, which read as a parameterised payload the catalogue does not declare; the same correction was applied to `08-ui-ux.md`, and this is its counterpart in `05`. §8.2's step 1 and §17.5's code block state the same relationship.

`MetaUpgradePurchased`'s field is `upgradeDefId`, not `id`, matching `02` §8.2 and R-15.5's `MetaUpgradeDef` id space; the purchase path in §9.4 uses the same name.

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
4. Orb value is a **float**; no rounding occurs. The XP total is compared to the integer threshold table with a float comparison `xpTotal >= xpToNext(level)`. `[DEFAULT — see §Deferred Q-5.A]` Rationale: rounding orbs to integers would silently lose 0.15-multiplier precision; keeping XP float is deterministic (R-16.6 permits basic float ops).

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
    emit('XpAwarded', { amount, convertedToEssence: amount × XP_ORB_VALUE_TO_ESSENCE, tick });
    return;                                   // no LevelReached at the cap — see the note below
  }
  p.xpTotal += amount;                         // never lost, never rounded (R-9.7)
  emit('XpAwarded', { amount, convertedToEssence: 0, tick });

  // loop: one tick can cross several thresholds (R-9.7, R-9.8 step 5)
  while (p.level < PLAYER_LEVEL_CAP && p.xpTotal >= xpToNext(p.level)) {
    p.xpTotal -= xpToNext(p.level);            // carry-over: excess rolls forward
    p.level += 1;
    pendingLevelCount += 1;
    emit('LevelReached', { level: p.level, tick });
  }
  if (pendingLevelCount > 0 && sessionState === RUN_ACTIVE) {
    requestLevelUp();                          // section 3
  }
}
```

- **Carry-over on level-up:** the threshold for the crossed level is subtracted and the remainder stays in `xpTotal` (R-9.7). A single orb worth more than one threshold therefore carries into the next level.
- **Multi-level in one tick:** the `while` loop increments `pendingLevelCount` once per threshold crossed. `pendingLevelCount` is the sim's level-up queue depth; the state machine presents choices one level at a time.
- **At the level cap:** no level-up, and XP is converted to Essence at `XP_ORB_VALUE_TO_ESSENCE` (R-9.6). Essence banked this way goes into the run's Essence ledger (section 8/9), not the XP total.
- **At the cap, `LevelReached` is deliberately *not* emitted, and this is intended, not a gap.** `02` §8.2 defines `LevelReached` as *"one per threshold crossed inside the award tick's loop"*; at `PLAYER_LEVEL_CAP` no threshold is crossed and R-9.6 states plainly that *"no level-up occurs"*. The cap case is signalled instead by `XpAwarded`'s `convertedToEssence` field, which `02` §8.2 declares *"non-zero only at the level cap (R-9.6)"*. Emitting `LevelReached` in the cap branch would report a level that does not exist and would make the field's meaning ambiguous between "reached" and "attempted"; a consumer (HUD, audio, `09-presentation.md`) would announce a level-up that never happened. **Adding the emission would be a defect.** The branch is therefore correct as written, and the `return` before the loop is load-bearing: it is what guarantees no threshold logic runs at the cap.
- **One award per tick, summed:** `emit('XpAwarded', …)` is called once per `awardXp` invocation, but §2.4 step 4 sums every orb collected in the tick into a single award, so one tick produces exactly one `XpAwarded` — matching `02` §8.2's *"one award per tick, summed across every orb collected that tick"*.
- **Run end with XP banked:** `xpTotal` toward an unearned level is **not** persisted (R-9.7). It dies with the run. This is explicit and intended; do not "bank" leftover XP into Essence.

### 2.6 XP curve lookup

The per-level threshold is the rulebook's formula (R-9.5) materialised as a precomputed integer table at content load — `Math.pow` is not called at runtime (R-16.6). `xpToNext(L)` is a table lookup. This document does not restate the formula or its constants; see R-9.5.

```ts
// content layer, built once at load
const XP_CURVE: readonly number[] = buildXpCurve(); // index L -> xpToNext(L), L in 1..PLAYER_LEVEL_CAP-1
```

---

### 2.7 Challenge modifiers on the experience path

A run's challenge (`R-1.17`) can change two things here. Both are read from the run's frozen challenge record, and both are neutral with no challenge.

- **Shy Gems (`R-1.19`).** With a flee speed above 0, §2.3's order changes for every orb, XP orbs and heal globes alike: the collection test runs first, and an uncollected orb inside `pickupRadius × orbFleeRadiusMult` moves straight away from the player at `orbFleeSpeedMps` instead of being pulled. It stays inside the region's bounds and does not move through an obstacle. The magnet does not act. Collection, ordering (§2.4) and the award path (§2.5) are otherwise unchanged.
- **No Healing (`R-1.18`).** The heal from a collected heal globe passes through the healing-effectiveness term, which the challenge's `healingMult` multiplies, so under `no_healing` it restores nothing. The same term covers regen, upgrades and round-event heals.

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

- **`LU_GRACE`.** `LEVEL_UP_GRACE_TICKS` ticks run with gameplay systems executing exactly as in `RUN_ACTIVE` **except input is ignored** (R-14.4). During these ticks the player can still be damaged and killed; enemies, projectiles, status, and collection all run. A death during grace takes the death transition (3.5). `generateOffers` (section 4.2, owned by `04` §8.2) is invoked at the **end** of grace, so the pool reflects any state change (e.g. an incoming kill) that happened during grace.
- **`LU_PRESENT`.** All gameplay systems freeze except `CleanupSystem` and `UpgradeSystem` (R-14.3). Cooldowns, spawns, and the run timer do not advance (R-9.12 — no special case for boss fights). Presenting the overlay emits `LevelUpOffered` (the catalogue event, `02-simulation.md` §8.2). The overlay is React/Zustand UI fed by the throttled UI-state projection (charter §2.3); it never mutates sim state directly.
- **`LU_APPLY`.** On the first tick after selection, `applyUpgrade` runs (section 6), emitting `UpgradeApplied`. The choice's effect is atomic — either all of it applies or none (R-10.7).
- **`LU_EXIT`.** `pendingLevelCount -= 1`. If `pendingLevelCount > 0` the FSM returns to `LU_PRESENT` **immediately with the remaining queue** — the grace step does **not** re-run for a queued multi-level (the grace exists to let one killing blow resolve, and it already did). When `pendingLevelCount == 0`, the session returns to `RUN_ACTIVE` (R-9.8 step 6).

### 3.4 If the level-up UI is dismissed

**Implementation status (`AGENTS.md` §5).** The **sim side** of `R-9.10` is partly built: banish-exclusion is tested (`offer-eligibility`, `offer-generator`), reroll is unbuilt: the FSM's skip transition consumes the level with no upgrade and the level-up system banks `SKIP_ESSENCE` for it (`R-9.10`; built, with the P2 ledger), and the generator's exclusion list accepts banish/reroll input (`OfferInput.banished`, `drawnThisScreen`). **The *player-facing* side is not, and is not M3's:** nothing in `src/` mutates `run.banished` or the reroll/banish budgets, because the reroll/banish/skip **input surface** belongs to the L3 input service (planned) — the same boundary M3 records for the ultimate's key binding. So the exclusions are correct and **inert**, and the generator's *"a reroll passes `[]`"* comment describes a caller that does not exist yet. **A checked, named, owed gap — not a silent one.** **Note the `streamAfter` dependency:** a reroll must be able to *discard* a draw, which is why `04` §8.2 step 7 specifies the copy-and-return contract; restoring it belongs to whichever milestone lands the reroll.

There is no "close" action. The overlay can only be left by **selecting** a candidate or by **Skip** (R-9.10). Skip is always available: it consumes the level with no upgrade (R-9.10), and banks `SKIP_ESSENCE` Essence into the run ledger (R-9.10; built). If a UI-side error leaves the sim in `LU_PRESENT` with no selection, the sim does nothing — it stays frozen until the projection delivers a selection; there is no timeout that would silently drop a level. If the tab is hidden while `LEVEL_UP` is open, the session stays in `LEVEL_UP` (R-18.10) and the overlay is unchanged on return.

### 3.5 Level-up vs death on the same tick

Two orderings must be pinned:

- **Death while a level-up is queued or open** (`LU_GRACE`, `LU_PRESENT`, or a pending queue): the level-up is **discarded**, `pendingLevelCount` is cleared, the run proceeds to `RUN_RESULTS` (R-9.13, R-18.7). `xpTotal` is not applied.
- **Level and death are both newly caused on the same tick** (e.g. an orb collected and a lethal hit in the same tick): the tick order is fixed by the sim's system order (R-14.3): `DamageSystem` runs before `ExperienceSystem`. So a lethal hit resolves first; if the player is at 0 HP the run is entering `RUN_RESULTS`, and the same-tick orb award is a no-op because the award path only requests a level-up when `sessionState === RUN_ACTIVE`. The orb is still collected and its Essence banked (XP converted is moot; `xpTotal` is discarded at results). Net rule: **death wins; the level-up is discarded.**

**Implementation status at M3 (recorded so the document does not claim a rule works while nothing reaches it, `AGENTS.md` §5).** `R-9.13`'s discard is implemented and unit-tested in `sim/progression/level-up.ts` (`discardLevelUp`), keyed on `RUN_RESULTS`. **Nothing in `src/` yet *sets* that phase** — every reference is a type member, a phase-mask bit, a comment, or a read; the `health <= 0 → RUN_RESULTS` transition itself belongs to **M5** (death/results). So the discard is **correct and unreachable in production until M5 lands that edge**; the M3 tests drive it by setting the phase directly. **This is a checked, owed gap, not a silent one** — the same shape as `02` §4.4's `Projectile`/`StatusEffects` note. *[Recorded M3, task 51.]*

### 3.6 At max level

At `PLAYER_LEVEL_CAP` (R-9.6) no threshold is crossed, so a level-up is never requested; orbs award Essence directly (section 2.5). `LU_IDLE` persists for the rest of the run.

### 3.7 The round-end choice

The round-end choice (R-19.9) reuses this FSM and the `LEVEL_UP` session phase; it adds no state. Its rules are R-19.10; this section places it in the transitions of §3.2.

```
LU_IDLE --RoundCleared, pendingLevelCount==0, no choice open--> LU_PRESENT   [source: round, no grace]
LU_IDLE --RoundCleared, pendingLevelCount>0--> (pendingRoundChoice = true; the XP queue runs first)
LU_EXIT --pendingLevelCount==0 and pendingRoundChoice--> LU_PRESENT          [source: round; the session stays LEVEL_UP]
LU_PRESENT --candidate selected or skip--> LU_APPLY --> LU_EXIT              [unchanged]
```

| | XP level-up | Round-end choice |
|---|---|---|
| Trigger | a threshold is crossed (R-9.8) | `RoundCleared` (R-19.2), every `ROUND_CHOICE_EVERY_N_ROUNDS` rounds |
| Grace (`LU_GRACE`) | `LEVEL_UP_GRACE_TICKS` | none: the trigger is a timer |
| Generator call (§4.2) | end of `LU_GRACE`, `source: "level"` | entry to `LU_PRESENT`, `source: "round"` (`04` §8.5) |
| Offered event | `LevelUpOffered` | `RoundChoiceOffered` |
| Queue counter | `pendingLevelCount` (progression) | `pendingRoundChoice` (`world.round`, R-19.3) |
| Level, XP, `LevelReached` | change | none |
| Death while queued or open | discarded (§3.5) | discarded (R-19.11) |

Both sources draw from `STREAM_CHOICE` (§4.3) and spend the same per-run reroll and banish budgets (§4.5). The UI projection's `choice.source` tells the overlay which it is (`02` §9.2).


---

## 4. Upgrade choice generation

### 4.1 Responsibility split (05 vs 04)

`04-abilities-upgrades.md` owns the **upgrade model and the build maths**: the `UpgradeDef` schema, categories (R-10.1), rarity tiers (R-10.2), rarity weights (R-10.3), the Fortune modifier (R-10.4), the draw algorithm internals (R-10.5), eligibility predicates (R-10.6, R-10.10), level caps (R-10.8), slot-limit behaviour (R-10.9), the evolution system (R-10.12), and synergy weighting (R-10.13).

**This document (05) owns:** *when* generation happens (the level-up FSM trigger), the reroll/banish/skip bookkeeping and their per-run budgets (R-9.10), the write-back of `streamAfter` to the run stream, and the run-state fields supplied to the generator. The **shortfall/fallback ladder** (R-9.11) is *implemented* in `04` §8.2 step 5 and merely *triggered* here (section 4.6).

### 4.2 Call contract

`04-abilities-upgrades.md` §8.2 **owns** the offer-generation signature (`AGENTS.md` §1: one owner, consumers conform). This document consumes it and **must not widen it**. Reproduced here for the seam only — `04` is the definition site:

```ts
// OWNED BY 04 §8.2 — do not re-declare here. Called by 05's level-up FSM.
function generateOffers(
  input: OfferInput,          // immutable: player build, level, run applied-counts, flags
  rng: ChoiceRng,             // a *copy* of the run's STREAM_CHOICE state
  content: ContentRegistry,   // read-only
): OfferResult;               // { offers, streamAfter, shortfallFilled }
```

05 calls `generateOffers` at the end of `LU_GRACE`, passing the current `STREAM_CHOICE` state as `rng`, and **writes the returned `streamAfter` back to the run stream** (`04` §8.2 step 7). That write-back is what makes the screen replayable: the offered set and its order are then reproducible from `(runSeed, input, drawsSoFar)` — R-16.5's replay guarantee. A returned `offers` array without `streamAfter` would leave the advanced stream state unattributable to a seeded stream and the screen unreplayable, so **`streamAfter` is not optional to the caller**.

The fields this document supplies into `input` are its own run state, and are the only ones it contributes: the banished set (R-9.10), the per-run applied-upgrade counts (R-10.11), the player level (R-9.6), and the reroll count. `04` §8.2 step 1 consumes all four inside `isEligible`. Ordering of the returned `offers` is **ascending drawn index**, ties by ascending `upgradeDefId` (R-9.9) — the sim does not re-sort (`04` §8.2 step 6).

### 4.3 Deterministic RNG stream

All offer generation, rerolls, and banishes draw from `STREAM_CHOICE` (R-16.1 index 3). No other system may draw from this stream (R-16.2). `generateOffers` takes a **copy** of the stream state as `rng` and returns the advanced state as `streamAfter`; 05 commits that returned state to the run stream at the end of `LU_GRACE` (section 4.2). The stream therefore advances exactly once per screen — and once more per reroll — and that advance is attributable to `STREAM_CHOICE` alone, which is what makes the screen reproducible from `runSeed` (R-16.5).

### 4.4 Choices per screen

`CHOICE_COUNT` cards (R-9.8). The MVP always presents three; the "or four" in the init brief §5.2 is resolved to three by R-9.8, which is authoritative.

### 4.5 Rerolls, banishes, skips

| Action | Base amount | Earned by | Spent | Effect |
|---|---|---|---|---|
| Reroll | `REROLLS_BASE` (R-9.10) | Fortune skill line (post-MVP; see Deferred) | per use | fresh draw excluding nothing already seen this screen (R-9.10) — a second `generateOffers` call with `drawnThisScreen = []` and the current stream state (`04` §8.3) |
| Banish | `BANISHES_BASE` (R-9.10) | (mechanic present, no MVP earner) | per use | permanently removes one offered upgrade from this run's pool for all future screens (R-9.10) |
| Skip | unlimited | n/a | per level | no upgrade; banks `SKIP_ESSENCE` Essence (R-9.10; built, `sim/systems/level-up-system`) |

Budgets are **per run** and live in run state (they are not durable). A reroll used when no eligible upgrade remains is refunded and the screen falls back to the shortfall ladder (R-18.20). Reroll/banish counts are sim state and therefore hashed (R-16.5 covers player level and XP; the run's reroll/banish counters are additional hashed scalars `[DEFAULT — see §Deferred Q-5.B]`).

### 4.6 Shortfall ladder

R-9.11's ladder is part of the offered set, not a second pass over it: the fill happens **inside** `generateOffers` (`04` §8.2 step 5), which draws each shortfall entry from `STREAM_CHOICE` in the same manner as a normal draw and reports what it filled in `OfferResult.shortfallFilled`. 05 triggers the condition and owns the *bookkeeping* around it (a reroll on an empty pool is refunded, R-18.20); `04` owns the ladder's implementation. The ladder always yields `CHOICE_COUNT` entries because `fallback_essence` is uncapped and unconstrained (R-9.11), so `offers.length == CHOICE_COUNT` on every returned screen.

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
4. **Meta term** applied **after** the in-run pools: the result is multiplied by `1 + m_stat`, where `m_stat` is the sum of the stat's permanent-upgrade effects clamped by `META_STAT_MULT_CAP` (R-15.9, R-15.13). Crit chance adds `m` instead of scaling, because a chance has no base to scale (R-15.13).
5. **Derived clamp** for that stat (e.g. move speed clamped by `PLAYER_MAX_SPEED_CAP_MPS`, R-3.1).

Step 4 is what makes R-18.15 true: meta contributions are a *separate, last, capped* term, so a mid-run upgrade never re-derives the meta term.

**Where this runs in code (`DECISIONS.md` D-300).** No function named `recomputeDerivedStats(world)` exists in `sim/progression`; the name above is this document's name for the sequence. In the built sim the in-run steps 1–3 are the allocation-free folds of `sim/progression/derived-stats` (`runMaxHealthPct`, `runMaxHealthFlat`, `runDamagePctPool`, `runDamageFlat`, `runCritChance`, `runMoveSpeedPct`, `runHealingEffectiveness`), each read at its consumer, plus `syncPlayerMaxHealth` (`sim/player/player-stats`), which stores `maxHealth` on the player's `Health` row. `upgrades/apply`'s `recomputeDerivedStats(state)` rebuilds only the ability-side `StatBlock`. The meta term is a run constant, `RunConfig.metaStats`, read once at `createSim` and folded into the same consumers at step 4; the folds above gain it as their last factor, and `allocatePlayerEntity` receives the meta-scaled `maxHealth` at spawn.

### 5.4 Recalculation checklist

The sequence of §5.3 (the folds and `syncPlayerMaxHealth` named there) must, in this order, recompute and cache:

| Derived stat | Sources | Consumed by | Rule |
|---|---|---|---|
| `maxHealth` | creature base + maxHealth% upgrades, then the vitality meta term (R-15.13) | health clamp (R-7.1) | R-7.1, R-15.5 |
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

Payloads are **`02` §8.2's**, verbatim (the catalogue owner; `AGENTS.md` §1). This document consumes them and does not restate a payload it disagrees with.

| Event | Payload | Lane | Emitted by |
|---|---|---|---|
| `UpgradeApplied` | `upgradeDefId, newLevel: u16, category: UpgradeCategory, tick` | S | `applyUpgrade` (R-10.11) |
| `AbilityEvolved` | `abilityDefId, ingredientIds: string[], outputId, tick` | S | evolution path (R-10.12) |
| internal step: recompute derived stats | — (no payload of values; the UI reads the projection) | — | `recomputeDerivedStats` |
| `LevelUpOffered` | `level: u16, candidates: ChoiceCandidate[], tick` | S | `LU_PRESENT` entry (section 3.3) |
| `LevelUpSkipped` | `essenceGained: f64, tick` | S | Skip path (R-9.10) |

`UpgradeApplied` is the only signal the UI/audio layers consume for a build change (charter §2.4: events are the only cross-module signalling).

**Conformance.** These event rows match `02` §8.2, which owns the catalogue, verbatim, including the `tick` field `02` §8.3's per-tick buffering requires on every lane-S event. Where this document wants a value `02` does not carry — `rarity` for the card border, the level-up screen index for audio — that value is read from the **UI projection** (`02` §9.2), not invented as an event field.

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

- Entered on player death (R-7.8) after `PLAYER_DEATH_LOCKOUT_S`, or on "Exit run" from the pause menu (`R-1.11`'s abandonment clause (c)).
- `outcome = 'failure'` (death) or `'abandoned'` (exit). Both count as a run for statistics (R-15.1).
- `regionsCleared` is the number of portal entries actually made.
- `score = 0` (Classic has no scoreboard).
- `unlocksEarned`: a Guardian killed earlier in the run still counts (R-15.7 `aquafin`); a final boss cannot die in a failure run, so `thornback` cannot drop here.
- **An abandoned run forfeits only its unbanked completion bonus** (R-15.10) — which a failure never earns anyway; kills already banked stay. So `essenceEarned` for failure and abandoned is identical except that abandoned also forgoes nothing, since completion is the only bonus not already in the ledger.

### 6.2 Run-completion path (victory)

- Entered when `finalboss_rootheart` dies (`R-1.11`'s victory clause (a), R-12.13).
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
  runId: number;                                   // == runSeed; uint32 per R-1.2 (lane-D events type it `u32`, `02` §8.2)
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

*Assumption on region-clear count:* R-1.10 grants `ESSENCE_REGION_CLEAR` "on each portal entry". A Classic run has two portals (after regions 1 and 2); region 3 completes via the final boss with no portal, so there are **2** region-clear awards, not 3. The completion bonus separately uses `regionsCleared = 3`. `[DEFAULT — see §Deferred Q-5.C]`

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

1. Receives `RunEnded` (`02` §8.2: `outcome, runTimeS, tick`) as the run-end **trigger**, and is handed the frozen `RunResult` payload (§6.4) — a read of the in-memory payload, not an event field, since no catalogue row carries a `RunResult`.
2. Reads `result.essenceEarned` and `result.essenceBySource`.
3. Adds `essenceEarned` to the durable balance.
4. Applies `result.unlocksEarned` to the durable unlock set.
5. Applies the run's counters to durable statistics (section 11), field by field from the frozen payload — §11.2 is the authoritative list of which field feeds which counter. The `RunResult` interface (§6) has no single `statisticsDelta` field, so the step points at §11.2.
6. Persists **once** (a single IndexedDB transaction).
7. Emits `RunResultCommitted { runId, essenceAdded, newBalance }`.

Step 7 is the lane-D emission (`02` §8.1.1): it happens **after** the transaction commits, outside the per-tick buffer, and the payload carries **no `tick`** — the event is an asynchronous notification about durable state, not a simulation fact. Its ordering guarantee is statement order within the commit, not tick order, so nothing in `sim` may subscribe to it or infer gameplay state from it. The `SaveService` is the only lane-D producer; no other module may emit `RunResultCommitted`, and a second L3 emitter would be a catalogue change (`02` §8.1.1, §8.2 — owner `02`), not a local choice.

### 8.3 Double-commit protection

A run ending twice (double `RUN_RESULTS` entry, a race between the death path and the pause-menu exit, a page reload mid-settle) must not credit Essence twice.

```ts
type CommitState = 'UNSETTLED' | 'SETTLING' | 'SETTLED';

interface RunSettlement {
  runId: number;               // == runSeed (uint32, R-1.2), unique per run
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
- **Crash mid-settle:** the write is a single transaction, so it either fully lands (balance + unlocks + stats + `lastSettledRunId`) or does not land at all. A `SETTLING` state on load is treated as `UNSETTLED` and re-settled from the persisted payload if one was checkpointed, else the run is discarded (no partial credit). `[DEFAULT — see §Deferred Q-5.D]`

---

## 9. Permanent upgrade laboratory

### 9.1 Definition shape (content)

One record per upgrade, in `src/content/meta/upgrades/` (`10` §3.1 R16). `11` §5.15 conforms to this shape (`DECISIONS.md` D-302).

```ts
type MetaUpgradeId = 'vitality' | 'power' | 'agility' | 'precision' | 'recovery'; // = the D2 `levels` keys (12 §2.2)
type MetaStatKey =                                                                  // R-15.13
  'maxHealthPct' | 'damagePct' | 'moveSpeedPct' | 'critChance' | 'healingEffectivenessPct';

interface MetaUpgradeDef {
  id: MetaUpgradeId;
  displayName: string;
  description: string;
  stat: MetaStatKey;             // which meta stat it feeds; the key fixes scaled vs additive (R-15.13)
  effectPerLevel: number;        // a fraction, e.g. 0.04, per R-15.5
  costBase: number;              // cost to buy level l -> l+1 is costBase × (l + 1), R-15.5
  levelMax: number;              // META_UPGRADE_LEVEL_MAX (R-15.5)
  iconId: string;
}
```

`MetaUpgradeId`, `UnlockId`, `MetaStatKey` and `MetaStats` (the five clamped values of R-15.13) are declared once, in `core/contracts` (the lowest layer that produces them), and imported by `content`, `services/save`, `sim` and `ui`. The `pool` field of the earlier sketch is removed: R-15.13 gives each stat key exactly one way to take its term, so a per-record pool would be a second definition. `cost(level)` is a function of `costBase`, defined once next to the record type, and `services/save/meta.ts` reads it instead of keeping its own base table.

### 9.2 The MVP tree (five upgrades)

The MVP ships exactly the five upgrades in R-15.5 (init brief §20.1). Effects and cost formulas are defined **in R-15.5** and are cited here, not restated:

| id | Stat fed | Term (R-15.13) | Cap |
|---|---|---|---|
| `vitality` | max health | scaled, `1 + m` | clamp binds (R-15.9) |
| `power` | damage | scaled, `1 + m` | as above |
| `agility` | move speed | scaled, `1 + m` | as above |
| `precision` | crit chance | additive (R-6.3's clamp follows) | as above |
| `recovery` | healing effectiveness | scaled, `1 + m` | as above |

`Fortune` and `Magnetism` (init brief §10.2) are **post-MVP** (R-15.5, rulebook Deferred item 5); the `fortune` stat exists in read paths and defaults to 0. Do not design them in.

### 9.3 Per-level cost and effect

Per-level cost is monotonically increasing and defined in R-15.5 (`50 × (level+1)` for most, `60 ×` for `precision`, `40 ×` for `recovery`); the total cost to max one upgrade is `base × 55` (R-15.5's sum over `l = 0 … 9`; the earlier `× 45` was an arithmetic slip, `DECISIONS.md` D-300). This document does not restate the numbers. The UI shows each level's next cost and the effect delta, computed from `MetaUpgradeDef`.

### 9.4 Purchase rules and validation

Purchases are hub-only (R-18.15) and validated in this order (first failure returns):

```ts
function canPurchase(meta: MetaUpgradeDef, currentLevel: number, balance: number): PurchaseCheck {
  if (currentLevel >= meta.levelMax) return { ok: false, reason: 'MAX_LEVEL' };       // R-15.5
  const cost = meta.costBase * (currentLevel + 1);                                   // R-15.5
  if (balance < cost) return { ok: false, reason: 'INSUFFICIENT_ESSENCE' };            // R-15.5, this section
  // R-15.5 defines no prerequisites between the five upgrades; none exist in MVP.
  return { ok: true, cost };
}
```

Prerequisites: **none** in the MVP. R-15.5 defines five independent upgrades with per-level costs and no tree edges; the schema reserves a `prerequisites?: MetaPrereq[]` field for post-MVP but the validator rejects any MVP definition that uses it. `[DEFAULT — see §Deferred Q-5.E]`

On a valid purchase the SaveService deducts cost, increments the level, persists (one write, R-18.8), and emits `MetaUpgradePurchased { upgradeDefId, newLevel, cost, newBalance }` — `02` §8.2's payload verbatim, with `upgradeDefId` (not `id`) naming the `MetaUpgradeDef` of R-15.5. Like every lane-D event it carries **no `tick`** and is emitted after the transaction commits (`02` §8.1.1). The purchase is *requested* by `UpgradePurchaseRequest` (§1.3); this event is the confirmation that the write landed, and the laboratory UI must gate its level display on this confirmation rather than on the request, or a failed write would show a level the durable document does not hold.

### 9.5 Anti-trivialization: the meta multiplier cap

R-15.9 is the explicit anti-trivialization rule: the sum of **all** permanent-upgrade effects on any **one** stat is clamped at `META_STAT_MULT_CAP − 1` (at most +25% from meta on a single stat), and R-15.13 applies the clamped value as its own term **after** the in-run pools. This document cites both and does not restate their numbers.

`metaStatsFromLevels(levels, defs)` (in `sim/progression`, pure) is the one place the clamp runs: it sums `effectPerLevel × level` per `stat` over `META_UPGRADE_DEFS`, clamps each sum, and returns the five-key `MetaStats`. It is called once per run, at run start, by `app/run` from the profile's durable levels; the sim never reads the save (R-18.15). An over-capped configured value therefore clamps silently rather than being rejected at purchase time: the player may still buy levels past the binding point. The Laboratory shows an "Effect capped" badge on a row whose **next** level would carry the stat's sum past the clamp, and shows the effective (clamped) delta for that level, which falls to zero once the stat is saturated (`08` §4.3). `[DEFAULT — see §Deferred Q-5.F]`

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
  id: UnlockId;                  // 'unlock_<creatureId>'; equals CharacterDef.unlockRequirementId
  creatureId: CreatureId;
  trigger: UnlockTrigger;
  requirementText: string;       // the line the Collection and CharacterSelect show for a locked creature (R-15.7)
}
```

One record per creature, in `src/content/meta/unlocks/` (`10` §3.1 R17). `11` §5.16 conforms to this shape (`DECISIONS.md` D-302). `requirementText` moves here from the hub's `UNLOCK_TEXT` table (`DECISIONS.md` D-210's reversal clause); that table is deleted when the records land. The validator rejects a purchasable unlock (`essencePurchase`) in the MVP (R-15.11).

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
- `stageCompletion`: `result.mode` is the required mode and `result.outcome === 'victory'` (`R-1.11`'s victory clause (a), R-1.12).

**Built state and the P3 change.** `unlocksEarnedFor` (`sim/progression/run-result`) evaluates R-15.7's two rules with hard-coded checks. P3 replaces its body with `evaluateUnlocks` over `UNLOCK_DEFS`, so the trigger vocabulary is data and the guardian id lives in the record, not in a second spelling in code (`DECISIONS.md` D-302).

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

This is the complete MVP unlock set. Do not add creatures, challenges, or purchase unlocks (they are post-MVP and would be scope creep per `AGENTS.md` §5).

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
  stagesCompleted: number;       // Classic victories (`R-1.11`'s victory clause (a))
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
| `stagesCompleted` | **derived from D5** — the count of completed `progress.stages` entries; settle records the stage completion iff `outcome === 'victory'` (`R-1.11`'s victory clause (a)), and the count always follows **`12` §2.5/§5.4's** definition of it (owner of the definition; never an independently incremented counter) | `RunEnded` |
| `creaturesUnlocked` | settle, `+= result.unlocksEarned.length` | `RunResultCommitted` |
| `totalPlaytimeS` | settle, `+= result.runTimeS` | `RunEnded` |
| `bestSurvivalTimeS` | settle, `max(current, result.survivalSeconds)` | `RunEnded` |
| `bestRunScore` | settle, `max(current, result.score)` | `RunEnded` |
| `totalEssenceEarned` | settle, `+= result.essenceEarned` | `RunResultCommitted` |

> `stagesCompleted` is **derived**: `12` §2.5 defines it as the count of D5 (`progress.stages`) completed entries and `12` §5.4 recomputes it from D5 at load. What remains `05`'s rule is *when a stage entry is recorded* — `R-1.11`'s victory clause (a); the independent `+= 1` count is not `05`'s to state.

> *A not-tallied payload contributes nothing:* when `RunResult` reports `totalKills` or `bossesDefeated` with the code's not-tallied sentinel (`KILLS_NOT_TALLIED`, `run-result.ts:321`), the settle fold skips that field — the durable counter keeps its current value — exactly as the score fold already treats an absent tally (`run-result.ts`'s not-tallied precedent, :342). The sentinel never accumulates into, and never resets, a durable counter.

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

Statistics are **never written per-frame and never per-tick**. The only writes are the single settle transaction (R-18.8, init brief §18) and the single purchase transaction (section 9.4). The `damageDealt`/`damageTaken` sums accumulate in memory from `DamageDealt` events and reach durable storage exactly once, at settle — so the per-tick event volume costs no storage writes. `[DEFAULT — see §Deferred Q-5.G]`

`creaturesUnlocked` is derived at settle from the durable unlock set rather than tracked independently, to prevent drift: `creaturesUnlocked = ownedUnlocks.size`. `[DEFAULT — see §Deferred Q-5.H]`

---

## 12. Achievement hooks

**Achievements are out of MVP scope.** The init brief's MVP scope (§20.1) lists **no** achievement content, and R-15.1 does not include any achievement statistic. The init brief §18 ("Persist: … Achievements") describes the **save system's** willingness to persist them, and §9 lists "achievement milestones" as a *future* unlock trigger — neither places achievements in MVP (charter §3: no invented features).

Consequences for this design:

- The `achievement` unlock trigger kind exists in the `UnlockTrigger` union (section 10.1) so the schema is forward-compatible, but **no MVP unlock uses it** and no MVP code path evaluates it.
- No achievement counters are added to `PersistentStats` (section 11.1). The save schema (`12-save.md`) may reserve a namespaced `achievements: {}` field, but this document defines no achievement records and no evaluation path.
- `08-ui-ux.md` must **not** design an achievements screen for MVP. If one appears, it is a defect against the MVP scope (`AGENTS.md` §5).

If a future pass adds achievements, the minimal model would be: a content-defined `AchievementDef { id, predicate over RunResult | PersistentStats }`, evaluated once per run settle and once per purchase, persisted as a one-way boolean set — the same shape as unlocks (section 10.3). That model is **not** adopted here; recording it would be designing it in.

---

## 13. Traceability table

Each in-scope rule mapped to the section that implements it and the module/file that will own it. Module paths follow the layer model (charter §2.3) and the init brief §19 tree (`src/sim`, `src/services`, `src/content`).

**Paths.** The paths below follow `10-modules.md` §3 (lower-kebab-case files). `10` owns the module map; this document conforms (`AGENTS.md` §1). Modules not yet in `src/` are planned (`10` §3.2).

| Rule | Section | Owning module / file |
|---|---|---|
| R-1.2 (runSeed) | 6, 8.3 | `sim/progression/run-result.ts` (`runId = runSeed`) |
| R-1.10 (region clear reward) | 7.2 | `sim/progression/essence-ledger.ts` + `sim/stage/portal.ts` |
| R-1.11 (run end conditions) | 6.1, 6.2 | `sim/progression/run-result.ts` |
| R-1.13 (survival scoreboard) | 6.3, 7.5 | `sim/progression/run-result.ts` |
| R-1.14 (run session FSM) | 3.1 | `sim/progression/level-up.ts` (nested FSM), entered/left by `sim/session/session-fsm.ts` (C18) |
| R-1.15 (run timer) | 6, 11.2 | `sim/systems/run-timer.ts` (C3) |
| R-3.1 (move speed) | 5.4 | `sim/progression/derived-stats.ts` (C1) |
| R-3.9 (dash charges) | 5.4 | `sim/progression/derived-stats.ts` (C1) |
| R-3.11 (status resist) | 5.4 | `sim/progression/derived-stats.ts` (C1) |
| R-5.3 (intervals/cooldowns) | 5.4 | `sim/abilities/cooldown.ts` |
| R-5.14 (reward step ordering) | 2.2, 7.3 | `sim/combat/drops.ts` |
| R-5.17 (cooldown persistence) | 5.4 | `sim/abilities/cooldown.ts` |
| R-6.1, R-6.2 (damage pools) | 5.3 | `sim/progression/derived-stats.ts` (C1; the `StatBlock`/`StatModifier` model itself is `sim/combat/stats.ts`) |
| R-6.3 (crit) | 5.4 | `sim/progression/derived-stats.ts` (C1) |
| R-6.4 (DR), R-6.5 (resist) | 5.4 | `sim/progression/derived-stats.ts` (C1) |
| R-6.12 (damage event) | 11.2 | `core/events` |
| R-7.1 (health), R-7.2 (regen), R-7.3 (shields) | 5.4 | `sim/progression/derived-stats.ts` (C1) |
| R-7.8 (player death) | 6.1 | `sim/progression/run-result.ts` |
| R-7.10 (healing) | 5.4 | `sim/progression/derived-stats.ts` (C1) |
| R-9.1 (orb values) | 2.2 | `content/balance/xp-curve.ts`, `sim/progression/xp-orb.ts` (C13) |
| R-9.2 (orb pickup) | 2.3 | `sim/progression/xp-orb.ts` |
| R-9.3 (drops) | 2.2 | `sim/combat/drops.ts` |
| R-9.4 (magnet) | 2.3 | `sim/progression/xp-orb.ts` |
| R-9.5 (XP threshold) | 2.6 | `content/balance/xp-curve.ts` (C13) |
| R-9.6 (level cap) | 2.5, 3.6 | `sim/progression/experience.ts` |
| R-9.7 (overflow XP) | 2.5 | `sim/progression/experience.ts` |
| R-9.8 (level-up FSM) | 3, 4.4 | `sim/progression/level-up.ts` (C18) |
| R-9.9 (choice generation) | 4.1–4.3 | `sim/upgrades/offer-generator.ts` (04, owner) called from `sim/progression/choice-gen.ts` (05; C12) |
| R-9.10 (reroll/banish/skip) | 4.5 | `sim/progression/level-up.ts` (C18) |
| R-9.11 (fallback ladder) | 4.6 | `sim/progression/choice-gen.ts` (05; C12) over `sim/upgrades/offer-generator.ts` (04, owner) |
| R-9.12 (level-up in boss fight) | 3.3 | `sim/progression/level-up.ts` (C18) |
| R-9.13 (level-up discarded on death) | 3.5 | `sim/progression/level-up.ts` (C18) |
| R-10.7 (apply semantics) | 5.2 | `sim/upgrades/apply.ts` (04; C12) |
| R-10.8 (level caps) | 5.2 | `sim/upgrades/apply.ts` (04; C12) |
| R-10.9 (slot limits) | 5.2 | `sim/upgrades/apply.ts` (04; C12) |
| R-10.11 (application) | 5.2 | `sim/upgrades/apply.ts` (04; C12) |
| R-10.12 (evolutions) | 5.2, 5.4 | `sim/upgrades/evolution-resolver.ts` (04; C12) |
| R-12.13 (boss rewards) | 6, 10.2 | `sim/boss/boss-rewards.ts` (C16) |
| R-13.6 (final-boss gating) | 6.2 | `sim/stage/final-boss-gate.ts` |
| R-13.7 (region rewards) | 7.2 | `sim/progression/essence-ledger.ts` |
| R-14.3 (pause matrix) | 3.3 | `sim/systems/registry.ts` |
| R-14.4 (level-up pause redirect) | 3.3 | `sim/progression/level-up.ts` (C18) |
| R-14.10 (run results freeze) | 6.4 | `sim/progression/run-result.ts` |
| R-15.1 (statistics) | 11 | `services/save/stats.ts` |
| R-15.2 (Essence per tier) | 7.2 | `sim/progression/essence-ledger.ts` |
| R-15.3 (run awards) | 7.2 | `sim/progression/essence-ledger.ts` |
| R-15.4 (run reward calculation) | 7.1, 8.2 | `sim/progression/essence-ledger.ts`, `services/save/settle.ts` |
| R-15.5 (permanent upgrades) | 9.2, 9.4 | `content/meta/upgrades.ts`, `services/save/meta.ts` |
| R-15.6 (survival Essence) | 7.2 | `sim/progression/essence-ledger.ts` |
| R-15.7 (unlock requirements) | 10 | `content/meta/unlocks.ts`, `services/save/unlocks.ts` |
| R-15.9 (meta multiplier cap) | 5.3, 9.5 | `sim/progression/derived-stats.ts` (C1) |
| R-15.10 (Essence never lost) | 6.1, 7.2 | `services/save/settle.ts` |
| R-15.11 (no pay-to-win) | 9.4 | constraint on `services/save/meta.ts` |
| R-16.1 (RNG streams) | 4.3 | `core/rng/streams.ts` |
| R-16.5 (state hash coverage) | 4.5 | `sim/hash/state-hash.ts` (C4) |
| R-18.8 (single write per event) | 1.3, 8.2, 11.4 | `services/save/save-service.ts` |
| R-18.12 (orb lost at region transition) | 2, 2.5 | `sim/progression/xp-orb.ts` |
| R-18.15 (meta frozen at run start) | 1.1, 5.3, 9.4 | `sim/bootstrap.ts` |
| R-18.17 (pool exhaustion) | 2.1 | `sim/progression/xp-orb.ts` |
| R-18.20 (reroll on empty pool) | 4.5 | `sim/progression/level-up.ts` (C18) |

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

The following remain outside this document's authorship for sections 15–19 as well, and the reason is unchanged — a different document owns the artifact:

- **The durable save schema, migrations and defaults for the T-C tier** — owned by `12-save.md`. §18 is a *requirement list addressed to `12`*, not a schema: it names no field name, no JSON, no version, no migration step, and no envelope entry (§18.4 enumerates what is left to `12`).
- **The `CharacterId` content id type and the `CharacterDef` record** — the type is declared in `core/ids` (`10` §3) and the record is registered by `11` §5.1. §18.1 cites both and invents neither.
- **Any equipment/item system.** It does not exist in the MVP (§16.2.1 verifies this against `01`, `05`, `11`, `12` and the init brief). A durable equipment model needs an `ItemDef` record and a registry entry from `11` and rules from `01`; §16.2.1 escalates rather than designs it.
- **The server-backed leaderboard, accounts, and cloud saves** — owned by `17-backend-and-services.md` (POST-MVP / NOT BUILT; its §1.2 trigger T3, its §7.3 tamper analysis). §17.8 is a pointer and designs nothing.
- **The presentation of a local rank** — owned by `08-ui-ux.md`. §17.7 states the honesty constraint a ranking surface must satisfy; the screen, its copy and its layout are `08`'s.
- **Test seams for the ladder and the T-C write** — owned by `14-testing.md`, on the same footing as the existing XP-award and Essence-commit seams.

---

## 15. Three durable tiers

Sections 1–14 above describe two lanes. That was an incomplete account: it named the run-scoped lane and the *account-wide* durable lane, and stopped. There is a third, and it is what this section set exists to add.

### 15.1 The three tiers, stated together

| Tier | Name | Lifetime | Bound to | Survives reload? | Owner |
|---|---|---|---|---|---|
| **T-A** | **Run-scoped** | created at run start, destroyed at run end (`RUN_RESULTS`) or region teardown | one run | **No** — never | L2 `sim`; `12` §1.1 states the consequence absolutely |
| **T-B** | **Account-durable** | the profile's lifetime; written only at the events of §1.3 | the profile (MVP: `"local"`) | **Yes** | L3 `services/save` (`ProfileDoc`); `12` owns the wire format |
| **T-C** | **Character-durable** | the profile's lifetime, **but reset to that character's baseline if the character is removed from the account** (§18.3) | exactly one creature id | **Yes** | L3 `services/save`, keyed by the content id `11` §5.1 registers |

T-A already exists and is unchanged by this section — it is restated here so the three boundaries are auditable in one place. T-B already exists. **T-C is new and is the subject of sections 16–18.**

### 15.2 The properties that make them three tiers and not two

A tier is defined by three independent properties, and these are what keep the boundaries from drifting:

1. **Lifetime.** T-A dies with the run; T-B and T-C die with the profile. This is the property §1.1 already fixed for T-A and T-B, and R-9.7 states it for run levels in particular: *"If the run ends with XP banked toward an unearned level, that XP does not persist (levels are per-run, not meta)."*
2. **Binding.** T-B is bound to nothing — there is one of each field in the profile. **T-C is bound to one content id.** Two characters have two independent T-C records; there is no merge, no averaging, and no fallback from one to the other.
3. **Blast radius on write.** A T-A change writes nothing (R-18.8; the durable write triggers are **`12` §8.1's complete trigger list**, none of them per-tick). A T-B or T-C change is durable and must ride one of `12` §8.1's triggers, in the transaction shape `12` owns — a tier that needs a trigger the list does not carry is a `12` change, not a `05` one.

### 15.3 Why the middle tier alone is insufficient — the argument for T-C

This is the load-bearing paragraph of the section set, because `AGENTS.md` §5 forbids designing in a second copy of something that already exists. If T-C were "the account tier, again", it would be scope creep and should be deleted whole.

**It is not, and the difference is structural, not cosmetic.** T-B's fields are, by construction, **shared across every creature the account owns**: `metaUpgrades.levels` is one level per upgrade id (`12` §2.2), `unlocks.ownedCreatureIds` is the set of creatures (`12` §2.3), `statistics` is one accumulator for the whole profile (`12` §2.4). A T-B field therefore **cannot record "which creature earned this"** — the moment two creatures contribute, the history is destroyed and only the maximum survives. R-15.1's `bestRunScore` is exactly that shape: one number, and after two characters have played, the profile can no longer say which of them set it.

T-C is the tier that can. It is the *only* tier whose key is a creature, and therefore the only tier that can answer:

- **"how far has *this* creature come"** — a quantity that is meaningless account-wide, because the account's progression is deliberately shared (R-15.5's permanent upgrades are bought once and apply to every creature, R-15.8's creatures differ only in base stats and build identity);
- **"which of my creatures is strongest, and on which mode"** — a comparison *between* the account's own records, which requires per-record keys and is not derivable from a single maximum;
- **"what did I do with this creature"** — an attribution R-15.1's nine counters cannot express, because they are profile-wide sums and maxima.

Each field in §16.2 is justified against that test, and §16.4 lists the fields that **failed** it and were excluded.

### 15.4 What T-C is emphatically not

- **Not a second Essence balance.** Essence is one currency for the account (R-15.4, R-15.10, R-15.11); a per-character wallet would let a player route spendable currency around the meta economy and would need a rule the rulebook does not have.
- **Not a second set of permanent upgrades.** R-15.5's five upgrades are bought once, in the hub, and apply to every creature (R-18.15 freezes them at run start). A per-character copy would either duplicate the purchase (paying twice for one effect) or diverge from it (two contradictory meta pools) — both are defects.
- **Not a per-character stat modifier.** R-15.8 caps creature stat modifiers at `CREATURE_STAT_MULT_MAX`, and a durable per-character modifier would be a *second* creature-stat system competing with the content record `11` §5.1 owns. Excluded in §16.4.1.
- **Not a save-format design.** `12` owns `ProfileDoc` and the wire format (`AGENTS.md` §1). §18 states what T-C *requires* of that schema — keying, scope, deletion semantics — and stops there.
- **Not server-backed, and not a leaderboard.** MVP has no accounts, no cloud saves, and no global ladder (`12` §4.2; init brief §20). §17 designs a **local** rank only. The server-backed version is `17` §7's, post-MVP, and §17.8 points at it without designing it.

### 15.5 The seam to `12`, in one sentence

**T-C is durable state, so it is `12`'s to serialise and `05`'s to declare.** This document says *what* is durable, keyed by *what*, and *when* it is written (§18); `12` says what bytes result. Where the two would disagree, `12` owns the format and this document owns the requirement — the requirement is §18, and it is written to be satisfiable by an additive change to `ProfileDoc` (§18.4).

---

## 16. The per-character durable tier (T-C)

### 16.1 The three nouns, mapped

The owner named three nouns. Each maps onto the existing split differently, and one of them maps onto nothing at all:

| Owner's noun | Run-scoped form (T-A) | Account-durable form (T-B) | Character-durable form (T-C) |
|---|---|---|---|
| **Equipment** | — none exists | — none exists | **— none exists** (§16.2.1) |
| **Level** | run level, XP-driven (R-9.6, R-9.7) | permanent-upgrade levels (R-15.5) | **`characterLevel`** (§16.3) |
| **Skill** | ability/upgrade levels and slots (R-5.1, R-10.8, R-10.11) | unlocked creatures (R-15.7) | **excluded — §16.2.3** |

The rest of this section takes each in turn.

### 16.2 Field-by-field

Each candidate field below gets one of two verdicts — **adopted** or **excluded** — and every adopted field must name something T-B cannot provide. A candidate that fails that test is excluded and said so; that outcome is as valuable as an adoption, and it is what keeps §15.3's argument honest.

#### 16.2.1 Equipment — excluded, and escalated rather than invented

**There is no equipment system in the MVP design.** Verified, not assumed:

```
$ grep -n "equipment\|Equipment\|gear\|loadout\|Loadout\|inventory" docs/design/11-content-schemas.md
1144:  category: "global_stat" | "utility" | "starting_loadout" | "character_specific";
1160:  | { kind: "startAbility"; abilityId: AbilityDefId }   // starting_loadout: extra slot
1161:  | { kind: "startItem"; itemId: string }               // starting_loadout: a guaranteed pickup
```

Those three hits are **not** an equipment system, and the appearances are misleading in exactly the way this subsection must not be:

- The two `starting_loadout` hits are **string-literal members of a category union and an effect union** inside `MetaUpgradeDef` (`11` §5.15) — a *field value*, not a record type. Nothing in `11` declares what a `starting_loadout` meta upgrade *is* beyond "an extra ability slot / a guaranteed pickup".
- `startItem`'s `itemId` is typed **`string`**, and the diagnosis is confirmed by search: **`ItemDef` does not exist in any design document.** `grep -rn "ItemDef" docs/` returns no hits at all. The only other appearance of the word is `DropTableDef`'s `kind: "item"` entry (`11` §5.14), which carries a `rarity` and an `amount` and is resolved against a record that has never been written.

Cross-checked against every other definition site:

| Document | Result |
|---|---|
| `01-core-rules.md` | One hit: R-5.2's *"Starting loadout"*, which is the creature's starting ability, passive trait and ultimate — declared by `CharacterDef` (`11` §5.1), not by equipment. **No equipment rule, no equipment constant.** |
| `05` (this document) | Zero hits before this section. §1.1's durable column has no equipment row. |
| `12-save.md` | Zero hits. `ProfileDoc` has no equipment domain; §2's seven domains include none. |
| `11-content-schemas.md` | The three hits above; **no `ItemDef` record and no `equipment/` collection.** |
| Init brief MVP scope | No equipment line (brief §20.1). |

**Conclusion, stated plainly because it is the honest one:** the owner asked for "equipment", and **the MVP has no equipment system to make run-scoped, account-durable, or character-durable.** Designing one here would invent a content kind, a drop economy, a slot model and a balance surface that no rulebook rule governs, no schema registers, and no roadmap milestone builds — the textbook `AGENTS.md` §5 scope-creep defect, landing in the *wrong document* besides (content schemas are `11`'s, `AGENTS.md` §1).

**Escalated — three parts, none of them this document's to decide:**

1. **To `11` (schema), if equipment is wanted at all.** A durable equipment model needs an `ItemDef` record with a registry entry and a content `kind` (`11` §5; `10` §7.9's extension recipe). Nothing this document writes can substitute for it, and this document **does not invent a type name for it**. The pointer that already exists and is *not* a design is `MetaUpgradeDef.effect.kind: "startItem"` with its untyped `itemId: string` (`11` §5.15, line 1161) — recorded here rather than resolved.
2. **To `01` (numbers and behaviour).** R-9.3's drop vocabulary (`heal_orb`/`essence`/`xp`/`item`) names an `item` drop whose **effect no rule defines**. R-9.3 says only: *"On enemy death the reward step (R-5.14 step 4) creates: XP orb(s) (`dropCount`, default 1) and, with probability `essenceDropChance` (default 1.0), the Essence award is banked directly rather than dropped as an entity."* The `item` kind appears in the drop *table* (`11` §5.14) but in no rulebook rule — so what an item *does* on pickup is a rulebook gap.
3. **Decision needed, and the default taken here.** Equipment is **absent from T-C** and from the MVP. If the owner wants it, it is a *content* feature first (`11` + `01`) and a T-C field second; and when it arrives, the tier question is answered by §15.2's binding property rather than by taste — an item bound to one character is T-C, an item bound to the account is T-B, and an item that exists only for the duration of a run is T-A, exactly like an in-run upgrade (R-10.11).

#### 16.2.2 Level — adopted, as `characterLevel`

There are two levels in the design and both are taken:

- **The run level.** XP-driven, reset every run, capped by R-9.6, and explicitly non-durable — R-9.7: *"levels are per-run, not meta"*. **T-A. Unchanged by this section.**
- **The permanent-upgrade levels.** Bought with Essence in the hub (R-15.5), account-wide, frozen into the run at bootstrap (R-18.15). **T-B. Unchanged by this section.**

**Neither is a character level**, and §15.3's test says why one is wanted: after three Classic victories with `emberling` and one with `aquafin`, the profile can state that it has completed four Classic runs (R-15.1's `stagesCompleted`) and can state a single `bestRunScore` — but it cannot state that `emberling` is the creature the player has actually invested in. That is an **attribution** the T-B counters structurally cannot hold.

`characterLevel` is the smallest durable scalar that expresses it. Its full definition, and the hard bound that keeps it from becoming a second progression curve, are in §16.3.

#### 16.2.3 Skill — excluded

The candidate was a per-character durable ability unlock or ability rank, and it is **rejected**, because the design already spans this space from every direction and a third form would duplicate one of them:

| What "skill" could mean | Where it lives today | Why a T-C form is redundant |
|---|---|---|
| Which abilities this creature *can* have | `CharacterDef.startingAbilityId` / `passiveTraitId` / `ultimateId` (`11` §5.1; R-5.2, R-15.8) | Already per-character **by content**. A durable copy would be a second statement of a content fact — `AGENTS.md` §1's duplicate-owner defect. |
| Ability levels and slots *within a run* | T-A. R-5.1's slots, R-10.8's level caps, R-10.11's `appliedCount` idempotency guard, evolutions (R-10.12) | Correctly run-scoped. R-9.7's argument applies verbatim: an in-run build does not persist. |
| *Which upgrades are eligible* for this creature | R-10.6's eligibility predicate over `CharacterDef.tags` (`11` §5.1's `tags`, R-10.13) | Eligibility is derived from content, not stored. A stored copy could drift from the tag set that produces it. |
| Which creatures the account owns | T-B: `unlocks.ownedCreatureIds` (R-15.7; `12` §2.3) | Correctly account-wide — see §16.5 and §18.3. |

**The decisive case is the fourth row, and it is a real design question rather than a formality.** Every ability in the MVP roster is attached to a creature, and every creature is unlocked account-wide by R-15.7 (`aquafin` by a Guardian kill, `thornback` by a Classic victory). So "the abilities this character has" is exactly "the abilities its creature grants", and the creature is already durable. **A durable per-character ability set would be a strict subset of a fact the account tier already holds** — it would add a field, a migration key, two cross-domain invariants, and a failure mode where the two disagree, in exchange for storing nothing new. Excluded under `AGENTS.md` §5.

There is one honest gap worth naming, and it is **not** a T-C field: **post-MVP, if R-10.6's eligibility ever depends on account-wide unlocks** (an unlocked ability that any creature may then find), *that* state is character-*specific* but account-*scoped*, so it belongs in T-B keyed by ability id — the same shape as `metaUpgrades.levels` (`12` §2.2), and no migration, because a new id reads as "not yet unlocked". Recorded here so the next phase does not re-derive it; **not designed in**, because R-10.6 in the MVP has no such term.

### 16.3 `characterLevel` — the adopted field, defined

**Definition.** `characterLevel` is a durable, integer, **monotone non-decreasing** counter attached to one creature id. It is not an XP bar. It has no XP pool, no overflow, no decay, and no per-run contribution path — the run level (R-9.6, R-9.7) is untouched by it and contributes nothing to it.

**Why the account tier cannot provide it — the named capability.** The account tier holds `statistics.totalRuns` and `stagesCompleted` (R-15.1) as profile-wide sums. No arrangement of those counters can say *which creature* a run belonged to, because a run's only durable trace is the `RunResult` (§6), which has already been folded and discarded by the time anything reads the profile. `characterLevel` is therefore the **minimum** durable state that makes a creature's history attributable at all: one integer, keyed by creature id.

**The bound that keeps it honest.** Its increment interval — what it counts toward — is **not** defined here. It cites R-9.6's level cap as its interval reference and states the requirement as *"one increment per N run levels attained, N to be fixed by a new rule"*. This document **mints no `R-*` ID and inlines no number** (`AGENTS.md` §1): N is a rulebook gap, escalated as **Q-5.N** in `§Deferred`. Until `01` fixes N, the field's shape is fixed and its rate is not, which is the same posture §17 takes toward its rating constants.

**Behaviours, all of them derived from the definition rather than chosen:**

| Behaviour | Value | Why |
|---|---|---|
| Type | integer, ≥ 0 | A counter; a float would invite a hidden XP curve |
| Direction | monotone non-decreasing | A level that can fall is a punishment system nobody asked for, and it would make §17's ladder non-monotone |
| Reset | only when the character leaves the account (§18.3) | The only event that makes the key meaningless |
| Read at run start? | **No** | Nothing in §5.4's derived-stat table reads it, and R-18.15 freezes the stat profile at bootstrap. It is a **record**, not a modifier — §16.4.1 enforces that distinction |
| Written when? | at settle, in the same transaction as §8.2's steps | R-18.8's *"at most one save write per discrete event"*; `12` §8.1's T1 |
| In the state hash? | **No** | R-16.5 hashes run state; T-C is not run state and the sim never reads it |

### 16.4 Excluded as redundant — the honest list

Four candidates were considered and **rejected**. Each rejection names the existing owner that already supplies the capability, because "we already have this" is the whole reason.

#### 16.4.1 A per-character stat bonus (not a record — a modifier)

**Rejected.** If `characterLevel` fed a derived stat, the comparison of two characters at the same nominal level would become a function of *how much each was played*, and R-15.8's `CREATURE_STAT_MULT_MAX` ceiling would start competing with a second, invisible multiplier the balance pass cannot see. Worse, it would be a **second creature-stat system** alongside `CharacterDef.statModifiers` (`11` §5.1, R-15.8) — two sources for one number, which is the defect class `AGENTS.md` §1 names.

**`characterLevel` is a record, not a modifier.** `recomputeDerivedStats` (§5.4) has no `characterLevel` row, §5.3's five-step order does not mention it, and R-15.9's meta cap does not apply to it because it contributes nothing. If a future phase wants a per-character *effect*, it belongs in `CharacterDef` as an unlock-gated record (`11` §5.16's `UnlockGrant`), not as a durable scalar that quietly scales the player.

#### 16.4.2 A per-character `lastPlayedAt` / recency stamp

**Rejected, and this one is a determinism argument rather than a taste argument.** A timestamp is wall-clock state, and durability is exactly where it would leak into gameplay: a "most recent character" default, a recency sort, or a "returning player" bonus would all make a run's starting conditions depend on `Date.now()` — R-16.3: *"No `Math.random`, no `Date.now`, no `performance.now` inside `sim`."* Even if it never reached the sim, it adds a field, a clock dependency in L3, and a migration key to answer a question the hub can answer without persisting anything: **the hub already holds `selectedCreatureId` in UI state** (`08` §5, `ui/store`), and a selection that must survive a reload belongs in settings (`12`'s D6, T-B), not in a per-character record. `12` §2.8 already rules UI-transient state non-durable.

#### 16.4.3 A per-character Essence balance, or per-character currency of any kind

**Rejected.** Essence is the account's single currency (R-15.4, R-15.10, R-15.11). A per-character wallet has no consumer: every purchase the hub offers is account-wide (R-15.5's five upgrades are bought once). It would therefore ship as a number that accumulates and is never spent — a *fake* progression surface, which `AGENTS.md` §5 forbids in as many words. If a per-character spend is ever wanted, it arrives with a per-character *sink* designed alongside it (`01` rules + `08` screen), not before.

#### 16.4.4 A per-character copy of the R-15.1 statistics

**Rejected, and it is the closest call of the four.** The full nine-counter block per creature is tempting — "kills with this creature" is a real question. It is rejected because **R-15.1 fixes the persisted set and that set is the profile's**: nine counters, no per-character dimension, and the run settle (§8.2 step 5) applies a *delta to the profile*, not to a sub-record. Duplicating the block per character multiplies the invariant surface (`12` §5.4 currently has six cross-domain invariants; a nested per-character block adds one per key), needs a migration per creature id, and re-derives attribution that §17's ladder entries already carry for the subset that matters. **What survives instead** is the narrow part with a named consumer: §16.5's `personalBest`, which is per *ladder* rather than per statistic, and which §17 actually reads.

### 16.5 The adopted field list, complete

Everything T-C holds. This is the whole tier — if a reader finds a durable per-character fact not on this list, it is a defect against this section.

| Field | Shape | Keyed by | Justification — what T-B cannot do |
|---|---|---|---|
| `characterLevel` | int ≥ 0, monotone non-decreasing | creature id | §16.3's attribution argument: T-B's counters are profile-wide maxima and sums and cannot name the creature that earned them |
| `personalBest` | a map from **ladder key** (§17.2) → one ladder record (§17.4: `bestScore`, `elapsedTimeS`, `sequenceNo`, `runSeed`) | creature id → ladder key | The best *per mode, per difficulty, per creature*. R-15.1 keeps one `bestRunScore` for the whole profile; a second creature's result is either discarded or it silently overwrites a different creature's record. The T-C form keeps both, and §17.4's rating panel is the named consumer |

Two fields. Nothing else. Both are read by surfaces that exist or are specified here: `characterLevel` by the character-select/collection read path (`08` §5.1, §4.5), and `personalBest` by §17.4's rating panel. **A third field may be added only by naming its distinct consumer in this table first.**

> The **durable record's field set** is owned by **`12` §5.1** (`AGENTS.md` §1: a shared artifact has one owner). This table is `05`'s design-side justification list for the T-C tier's *semantic* fields, not an enumeration of the durable D8 record; the shipped record takes `12` §5.1's field set. **Look up `12` §5.1, never copy from this section.**

---

## 17. Local ranking (owner decision (a): local now, server later)

### 17.1 What "ranking" means here, and what it cannot mean

**Owner decision, recorded:** ranks and progression are recorded **locally, persisted, offline**. The server-backed leaderboard is `17` §7's, post-MVP, and §17.8 points at it.

MVP is a single-player, offline, single-profile game with no accounts (`12` §3.2: one fixed `"local"` key per store; `12` §4.2 on why a local save is not trustworthy). **There is therefore exactly one player on any ladder this document can build, and "ranking" cannot mean a standing among players.** It means one thing, and this section defines that thing and refuses the other:

> **A local rank is a personal progression record: how far this creature has come on this ladder, and whether the latest run beat the previous best.**

It is **not** a global standing, a percentile, a division, a tier badge, or anything else whose meaning depends on other people's results. A surface that presents a local number as a comparison against other players is **fake functionality** (`AGENTS.md` §5) and is a defect, whether or not the number is real. §17.7 states the honesty line and the reason it holds only while there is no leaderboard.

### 17.2 The ladder is per character × per mode × per difficulty

`05` §6's `RunResult` carries the run's `mode` (`'classic' | 'survival'`, R-1.3). The difficulty setting is R-11.5's (`easy`/`normal`/`hard`, persisted in settings per `12` §2.6). Both change what a score *means* — a Classic victory and an endless Survival score are not commensurable, and neither is a run at the Hard multiplier against one at Easy.

**Adopted from the design, not invented:** R-1.3 fixes Classic versus Survival as different modes with different end conditions (R-1.11 vs R-1.12). **Chosen here because nothing else can choose it:** the difficulty dimension. The consequence of choosing wrongly is *one* ladder shared across different difficulty multipliers, silently mixing a Hard result among Easy ones — so the safe choice is the finer key, and it is reversible (collapsing two ladders later is a data merge; splitting one retroactively is not, because the old entries do not carry the setting).

**Ladder key:**

```ts
// services/save — a key, not a schema; 12 owns the serialised form (§18.4)
type LadderKey = {
  mode: 'classic' | 'survival';            // R-1.3
  difficulty: 'easy' | 'normal' | 'hard';  // R-11.5 (persisted setting, 12 §2.6)
};
```

`creatureId` is the outer key (§16.5), so a character has at most one record per `(mode, difficulty)` pair — bounded by R-1.3's two modes and R-11.5's three settings.

### 17.3 What a rank is derived from — and the formula this document does not write

**Derived from, in full:**

| Input | Source | Used for |
|---|---|---|
| the run's outcome | `RunResult.outcome` (§6; R-1.11) | a record is only *set* by a run that succeeded against its mode's end condition |
| the run's score | `RunResult.score` (§6; R-1.13's formula — cited, never restated) | the primary ordering quantity on a Survival ladder |
| the run's elapsed time | `RunResult.runTimeS` / `survivalSeconds` (§6; R-1.15) | the secondary ordering quantity, and the Classic "did I get faster" answer |
| bosses and regions | `RunResult.bossesDefeated`, `regionsCleared` (§6) | context shown beside the record; not ordering keys |
| the account's lifetime counters | R-15.1's nine (`12` §2.4) | the profile-level summary the ladder is displayed *within*, never merged with a per-character record |
| the ladder key | §17.2 | which record a run is compared against |

**What a *rating* would additionally need, and does not get from this document.** A rating — a single scalar like "1420" — is a function of the derived inputs above **plus constants**: an initial rating, a step per win/loss, a floor, and a scale. `01-core-rules.md` defines none of them. Per `AGENTS.md` §1 (*"If prose needs a value that has no ID, that is a rulebook gap — raise it, do not inline the number"*), this document **inlines no constant and asserts no formula**. What it does instead:

- it defines the **interface** a rating would be computed behind (§17.4), so the shape is settled and the constants are the only thing missing;
- it defines the **ordering** that works with no constants at all (§17.6), so the MVP has a real, honest ladder today;
- it **escalates the constants** as **Q-5.K** in `§Deferred`, with the default that the ladder ships **unrated** (`ranked: false`) rather than rated by a number this document made up.

This is the same posture §9.3 takes toward R-15.5's cost formulas: cite the rule, do not restate the arithmetic.

### 17.4 The rating interface (closed over an absent constant set)

```ts
// services/save — design sketch. 05 owns what it means; 12 owns the bytes; 01 owns the constants.
interface LadderRecord {
  bestScore: number;        // int; R-1.13's score (0 in Classic, where time is the record)
  elapsedTimeS: number;     // float; RunResult.runTimeS (R-1.15)
  sequenceNo: number;       // int; monotone counter — the stored record's provenance (§17.6)
  runSeed: number;          // u32 (R-1.2); provenance only — which run set the record
}

interface LadderUpdate {
  outcome: 'victory' | 'failure' | 'abandoned';   // R-1.11, verbatim from RunResult
  score: number;            // R-1.13
  elapsedTimeS: number;     // R-1.15
  ranked: false;            // Q-5.K: true only once 01 fixes the rating constants
  rating?: number;          // ABSENT in MVP. Present only when ranked === true.
}
```

`rating` is **optional and never set in the MVP**. This is deliberate and it is the opposite of a placeholder: the field is not rendered, not computed, and not defaulted to a number — an unrated ladder reports no rating at all, and §17.7's statement to the player says so. A `rating: 0` default would be a fabricated value, and a rendered "0" would be fake functionality (`AGENTS.md` §5).

### 17.5 Ladder update, at settle only

The ladder is updated **once per run, at settle** — never mid-run, never per-tick — on the trigger `12` §8.1's complete trigger list assigns it (§18.2, requirement 12-4), in the write shape `12` owns (§18.2 req 12-4 cites R-18.8; the transaction structure is `12`'s §6.9/§8.3, cited not restated):



```
on RunEnded:                              // the lane-S trigger (§1.3); `result` is the frozen §6 payload
    steps 1–7 of §8.2 unchanged, one transaction
    T-C write, same transaction:
        key  = (creatureId used by the run, mode, difficulty)
        v    = profile.character[ladderKeyFor(creatureId, mode, difficulty)]
        if strictlyBetter(result, v):  write the new record      // §17.6
        else:                          leave it unchanged
        characterLevel: apply §16.3's counter step
```

- **Which creature?** The one the run was started with. `RunResult` (§6) does **not** carry `creatureId`, and it is not widened here: `RunResult` is consumed by `12` (IR-3a), adding a field to it is a change with its own consumers, and the boundary is cleaner without it. The settle path already knows the character — it is the run's configuration, chosen in the hub (`08` §5.1's `selectedCreatureId`) and frozen at bootstrap. **If that turns out not to be readable at settle, widening `RunResult` is `05`'s change to make, and it is named here as the fallback rather than assumed.** `[DEFAULT — see §Deferred Q-5.O]`
- **No new write trigger.** This rides `12` §8.1's **T1**, which `12` fixes as the run-end trigger. T-C introduces no T5; if §18.2's requirements turn out to need one, that is a `12` decision, and this document says so rather than widening the trigger list itself.
- **Idempotency.** `12` §11.1's `lastSettledRunId` guard already covers the whole transaction, so a replayed `RunEnded` cannot double-apply a ladder update or a level increment. T-C adds no second guard.

### 17.6 "Better" is an ordering, not a formula

With no rating constants available, the record comparison is a **total order** over fields the `RunResult` already carries:

```
strictlyBetter(result, v):
    if v is undefined:                        return true      // first run on this ladder
    if result.score != v.bestScore:           return result.score > v.bestScore
    if result.elapsedTimeS != v.elapsedTimeS: return result.elapsedTimeS < v.elapsedTimeS
    return false                                                // equal-or-worse: keep the incumbent
```

- **Total order, no live ties.** `(score desc, elapsedTimeS asc)` is compared; when both are equal the incumbent is retained, so nothing has to break a running tie. `sequenceNo` exists to give the *stored* record a fixed-point provenance (which run number set it), not to resolve comparisons — which is why R-16.4's iteration-order concerns do not reach it: no ladder ordering is ever a gameplay-affecting result.
- **Strictly-better only.** A run that merely equals the record does not displace it. That is a choice, and it is the conservative one: retaining the incumbent's `elapsedTimeS` cannot be exploited, and the alternative (best-equal advances) is recorded as **Q-5.L** in `§Deferred`.
- **Classic's record is time, not score.** R-1.13's score is Survival-only; §6's `RunResult` sets `score = 0` in Classic (§6.1, §6.2). The ordering above handles that without a special case — every Classic run's `bestScore` compares equal at `0`, so the ordering falls through to `elapsedTimeS`, which is the Classic record. **No branch on `mode` is introduced**, which also keeps `AGENTS.md` §3's no-`switch`-on-kind spirit intact.

### 17.7 A local rank is not trustworthy — the statement, and its exact scope

**This must be stated in the document and in the surface that shows it.** It is stated here in full.

`12` §4.2 is the governing section, quoted exactly:

> *"**Authenticity or tamper-resistance.** A local single-player save can be edited by the player; the checksum is not a signature and there is no secret key. MVP has no accounts, no leaderboards, no PvP (brief §20), so a tampered save harms only its owner. **This is acceptable and stated deliberately** (`AGENTS.md` §6 honesty)."*

> **Citation.** This quoted paragraph is the first bold clause of `12` §4.2's *"It does not buy, and must not be described as buying:"* list, verbatim; it is cited by section, never by line number.
> **Note:** the quote is faithful but not complete. The sentence continues in
> `12` §4.2 with a further bold clause that the block-quote above omits:
> *"**Applied to D8 (§5.5.3): the local rank is a personal record, this argument holds while the rank
> stays personal, and `17` §7.3 states the exact trigger at which it stops holding. The client-side
> rank must never be described as an anti-cheat mechanism.**"*
> That clause **reinforces** §17.7's argument rather than qualifying it — it is `12`'s own
> application of the same reasoning to the same rank, and it agrees that the argument is bounded by
> the rank staying personal. It is quoted here so the reader has the whole clause in front of them,
> and because §17.7's scope rule below is exactly the "while the rank stays personal" boundary.

**That reasoning is load-bearing, and it is load-bearing *only* in the form it has.** The clause that carries the whole argument is *"a tampered save harms only its owner"*. So:

- **A local rank shown as a personal progression record is honest.** The player edits their own save, the edited number describes their own progress on their own machine, and no third party is harmed or deceived. Nothing about it is claimed to be authoritative.
- **A local rank shown as a global standing would be fake functionality.** The instant the number is presented as a comparison against other players — a percentile, a "top 100", a division, a global ordinal — it asserts something the data cannot support: the client has no other players' results, the record is player-editable, and the checksum that "verifies" it is, in `12` §4.2's own words, *not a signature*. The surface would render a number and imply a fact that is false. `AGENTS.md` §5 forbids exactly this, and it is a defect whether the number is real or invented.

**The rule, therefore:**

> **T-C ladder records may be displayed only to the player who owns the save, and only as that player's own record. No MVP surface may present a local rank as a standing among players, and no MVP surface may label it as verified, official, or comparable.** A surface that wants a global ladder is waiting for `17`, not for a client-side approximation of one.

**What must change when the server arrives** — recorded so the boundary is not rediscovered later, and not designed here: `17` §7.3 states it (`AGENTS.md` §1: the owner wins, consumers conform). The two changes it names are that **any value compared between players must be authored or validated server-side**, and that **client-submitted progression becomes untrusted input**. Under that rule, T-C's records split: `personalBest` may stay a local personal record, while anything promoted to a shared ladder must be recomputed server-side from a trusted input, and `characterLevel` — which is *earned* from run outcomes — moves into the same "server-authored or server-validated" class as any other progression value. **The tier survives the move; the trust level of its inputs does not.** That is `17`'s design to make; it is named here so the tier is not built in a way that forecloses it.

### 17.8 Pointer only — the server leaderboard is `17`'s

`17-backend-and-services.md` is **POST-MVP / NOT BUILT** and says so at its own line 3. Its §1.2 names the leaderboard as trigger **T3** — *"A leaderboard, a shared score, or any second participant is wanted"* — and its §7.3 is the section in which `12` §4.2's tamper argument stops holding. **This document designs none of it:** no service, no endpoint, no account, no rating algorithm, no anti-cheat, and no module path. `17` has already recorded the requirement; §17.7 records T-C's obligation toward it; the rest is `17`'s.

---

## 18. What this document requires of `12` (persistence hand-off)

`AGENTS.md` §1: `05` owns *what is durable and when*; `12-save.md` owns the wire format, the migrations, and the defaults. This section is therefore a **requirement list, not a schema.** It deliberately contains no JSON, no field ordering, no version numbers, no migration steps, and no envelope fields — every one of those is `12`'s. It is written to be satisfiable by an **additive** change, because `12` §2.2 already establishes that *"a new meta upgrade is a new key and needs no migration"* — the same argument applies here, one level of nesting down.

### 18.1 The requirement, in one paragraph

`ProfileDoc` (`12` §5.1) must gain one field, owned by `12`, whose value is **keyed by character (T-C), while every existing domain remains account-wide (T-B)**. The key is a **content id**, and the content id type is **`CharacterId`** — declared in `core/ids` (`10` §3's branded-id table) and registered by `11` §5.1's `CharacterDef`, exactly as `MetaUpgradeDef.id` and `UnlockDef.grants.characterId` already are. **This document invents no id type, no prefix, and no format for it.**

### 18.2 What `05` requires of `12`, numbered

| # | Requirement | Why it is `05`'s to state and `12`'s to satisfy |
|---|---|---|
| **12-1** | `ProfileDoc` gains **one** character-scoped domain. It is a **map keyed by `CharacterId`** to a per-character record; it is **not** a flat set of account-wide fields and **not** an array to be scanned. | §15.2's binding property: T-C is bound to one content id. A flat field cannot express "which creature", which is §15.3's entire argument. |
| **12-2** | The per-character record's field set is **`12` §5.1's** — cited, not restated (one owner per shared artifact, `AGENTS.md` §1; look up `12` §5.1, never copy from this document). **No field enters the durable record from `05` without its distinct consumer named in §16.5's table first**; `05`'s semantic-fields table stands as this requirement's **justification**, not as the durable record's enumeration. | `AGENTS.md` §5: a durable per-character field with no distinct purpose is scope creep. §16.5's semantic list is the ceiling on what `05` may ask the durable record to hold; the shipped set itself is `12` §5.1's, cited not restated. |
| **12-3** | The ladder map is keyed by §17.2's `LadderKey` (`mode` from R-1.3 × `difficulty` from R-11.5). A missing entry reads as **no record** ("no run yet"), never as a zero record. | An absent record and a record of zero are different facts; conflating them would show a "0" for a ladder never played, which §17.4's honesty rule forbids. |
| **12-4** | **Write triggers: none new.** The domain is written **only** inside a trigger on **`12` §8.1's complete trigger list** — the list is `12`'s, and T5's D8 case writes this domain; T6 writes the account half only and never this domain's records. No write of this domain exists outside `12` §8.1's triggers, and none may be added from `05`. | R-18.8 (*"at most one save write per discrete event"*); §8.2's settle; §17.5. |
| **12-5** | **Idempotency.** The write is covered by `12` §11.1's `lastSettledRunId` guard. A replayed `RunEnded` must not advance `characterLevel` or a ladder record a second time. | A second application of a **monotone** counter is unrecoverable — unlike Essence, which is at least additive-and-visible. |
| **12-6** | **Load-time validation, in `12` §5.4's existing cross-domain style:** every key resolves to a `CharacterDef` in the running registry; every ladder key is drawn from R-1.3's modes × R-11.5's settings; `characterLevel` is an integer ≥ 0; `bestScore` and `sequenceNo` are integers ≥ 0; `elapsedTimeS` is a float ≥ 0. | `11` §7.2: a save holds **ids**, resolved against the running registry. This mirrors `12` §5.4's existing `metaUpgrades.levels` row, which is the precedent. |
| **12-7** | **No new content record, no new schema.** T-C references existing content only (`CharacterDef`). This document requires **no** `ItemDef`, **no** `equipment/` collection, and **no** new content `kind`. | §16.2.1: equipment does not exist and is escalated rather than invented. If it arrives, it arrives in `11` first. |
| **12-8** | **The ladder is displayed to the owning player only** (§17.7). `12` need not enforce this — it is a `08` and product rule — but the data must not be shaped in a way that implies a shared or authoritative ranking. | `AGENTS.md` §5's fake-functionality rule; §17.7. |

### 18.3 Character deletion — the semantics `05` requires

The situation: `unlocks.ownedCreatureIds` (`12` §2.3) is a set, and R-15.7 makes unlocks **one-way, never revoked** — *"Unlocks are one-way booleans, persisted, and never revocable."* **So no MVP path removes a character from the account**, and persistence must still specify what happens when a T-C key has no corresponding unlocked character, because the two states can diverge: a content id that no longer resolves after a content change, or a hand-edited save.

| Case | `05` requires | Rationale |
|---|---|---|
| A T-C key with **no matching `CharacterDef`** in the running registry | **Retain the record, do not apply it, and report it.** Do not silently drop it (it may resolve again after a content fix) and do not fail the load (an unresolvable id is `12` §7.3's class, not a fatal). | `12` §6.6's content-migration table exists for exactly this; the MVP table is empty, so the record is inert but preserved. This mirrors `12` §9.4's "dropped key" class with the **safer** default, because `characterLevel` is monotone and unrefundable. |
| A character **removed from `unlocks` by a future revoke path** | The T-C record for it is **deleted with it**, in the same transaction. A re-unlock starts the character at `characterLevel` **0** with **no ladder records**. | The key is gone, so the record is unattributable. Restoring stale progression on re-unlock would let a player farm a revoke/re-unlock cycle and would make §16.3's monotone claim false across the deletion boundary. |
| A character **added** by content | Reads as level 0 with no ladder records, **with no migration step**. | `12` §2.2's existing argument: *"a new meta upgrade is a new key and needs no migration"*. |
| `characterLevel` absent on a record that exists | Reads as **0**. | The same defaulting rule as `12` §2.2's missing meta key. |

**Escalated:** the revoke path does not exist in MVP (R-15.7 forbids it), so the second row specifies a capability that cannot fire today. It is stated because `12` must not have to guess at the semantics when it does, and because a load-time repair that *dropped* the record in the absence of this rule would be a silent data loss. **Needs a decision** in `01-core-rules.md`/`12-save.md` if a revoke path is ever added.

### 18.4 What this hands to `12`, and what `12` still owns

- **Handed over:** the tier exists (§15); it is keyed by `CharacterId` (12-1); the per-character record's field set is **`12` §5.1's** — cited, not restated, §16.5 standing as the semantic justification list (12-2); it is written only inside a trigger on **`12` §8.1's complete trigger list**, including `12` §8.1.1's **T5-alone case** — how a guest-session settle writes the D8 record, no T1 (`12` §8.1.2) (12-4); it defaults as §18.3 states.
- **Still `12`'s, entirely:** the field's name, its position in `ProfileDoc`, its `schemaVersion`, the envelope's `domainSchemas` entry, the migration step's shape (if `12` judges one necessary), JSON casing, the `defaultProfile()` value, the repair behaviour's wording in `12` §7.5's player-facing message, and whether the domain sits inside the single `profile` record per §3.1 (**S3.1**) or is split out. **`05` takes no position on any of these**, and `12` may reject any requirement above by stating the wire-format reason — the requirements are what `05` needs, not how `12` must encode it.

### 18.5 The `11` hand-off, stated separately because it is a different owner

`11-content-schemas.md` registers content. T-C adds **no collection, no record type and no field to any existing record** — it references `CharacterDef.id` (`11` §5.1) and nothing else. The one thing this document asks of `11` is **negative but load-bearing**: `MetaUpgradeDef.effect.kind: "startItem"` (`11` §5.15) carries an `itemId: string` that resolves to **no record in any document**. `05` does not resolve it, does not consume it, and does not design it. It is recorded in §16.2.1 as an escalation to `11`/`01`, and `05` requires that resolving it must **not** be done by widening T-C.

---

## 19. Traceability additions

§13's table is unchanged and remains the mapping for sections 1–14. This table maps the sections added above. Nothing here restates a value owned by `01`.

| Rule / decision | Section | Owning module / file |
|---|---|---|
| R-1.3 (modes) | 17.2 | ladder key; `services/save/ranking.ts` (`12` owns the bytes) |
| R-1.11 (run end conditions) | 17.3, 17.4 | `services/save/settle.ts` |
| R-1.13 (survival scoreboard) | 17.3, 17.6 | `services/save/ranking.ts` (score read from `RunResult`, never recomputed) |
| R-1.15 (run timer) | 17.3, 17.6 | `services/save/ranking.ts` (`elapsedTimeS`) |
| R-5.1, R-5.2, R-15.8 (creature build identity) | 16.2.3 | `content/creatures` (read-only); **no** T-C field |
| R-9.6, R-9.7 (run level, non-durability) | 15.2, 16.2.2, 16.3 | `sim/progression/experience.ts` (unchanged); T-C boundary |
| R-11.5 (difficulty setting) | 17.2 | ladder key; setting from `services/settings` (`12` §2.6) |
| R-15.1 (tracked statistics) | 16.4.4, 17.3 | `services/save/stats.ts` (unchanged, account-wide) |
| R-15.4, R-15.10, R-15.11 (Essence economy) | 15.4, 16.4.3 | constraint: no per-character currency |
| R-15.5 (permanent upgrades) | 15.4, 16.4.1 | unchanged; T-B, account-wide |
| R-15.7 (unlock requirements) | 16.2.3, 16.5, 18.3 | `services/save/unlocks.ts`; T-C interacts with deletion only |
| R-15.9 (meta multiplier cap) | 16.4.1 | constraint: `characterLevel` is not a stat modifier |
| R-16.3, R-16.5 (determinism, state hash) | 16.3, 16.4.2, 17.6 | T-C is outside the hash; see §16.3's table |
| R-18.8 (single write per event) | 15.2, 17.5, 18.2 (12-4) | `services/save/save-service.ts` (T1 only) |
| R-18.15 (meta frozen at run start) | 16.3, 16.4.1 | constraint: nothing in T-C feeds `recomputeDerivedStats` |
| Owner decision (a): local ranking now, server later | 17 | `17` §7 owns the server half |
| Owner decision (b): per-character durable tier | 15, 16 | `services/save`; schema `12` |
| `12` §4.2 (checksum is not a signature) | 17.7 | honesty constraint on any ranking surface |

---

## 20. Classes, the skill tree and gear in the meta loop (P4)

**Status:** designed for P4 (`15-roadmap.md` §13), not built. Numbers are `01` §20–§23's.

### 20.1 The three new durable things

The owner added three durable things (D-460, D-472): the per-class skill tree (`21-skill-tree.md`),
the gear inventory with its materials (`20-equipment.md`), and the gold balance (R-23.17). All three
are **account-durable** (§1.1),
in the profile record (`12` §16), not in the per-character tier (§16): the inventory is shared by
every class, a tree is keyed by class inside one account-wide domain, and gold sits beside Essence
in D1. None is run state: a run reads the tree and the equipped gear once, frozen, at launch (R-22.8,
R-23.15), never reads the gold balance, and credits loot and gold once, at settle (R-23.14).

### 20.2 Currencies: Essence and gold

Gold is a second persistent currency, separate from Essence (owner decision, D-472; R-23.17). The two
never convert into each other, and each has its own sinks:

| Currency | Earned from | Spent on | Rule |
|---|---|---|---|
| Essence | kills, bosses, regions, run completion, Survival score, events (§7) | the laboratory (§9); skill-tree nodes | R-15.3–R-15.5, R-22.3 |
| Gold | gold pickups: kills, elites, bosses, the Gilded Imp, round clears; salvage refunds | gear upgrades; affix rerolls | R-23.6, R-23.17–R-23.20 |

Essence stays banked at the kill (R-9.3) and is shown on the way in as the Essence wisp (R-24.6),
which never touches the ground. Gold is a real pickup (R-23.19) collected like loot, so gold left on
the ground at death is lost; round clears and portals collect it. The skill tree stays on Essence:
the tree, like the laboratory, is account power bought from overall play, while gold is the gear
economy's currency, and splitting them keeps each sink's price tunable on its own (D-472). Ember
Shards and Aether Cores are materials, not currencies: counts in the inventory domain spent only on
upgrades and rerolls.

Anti-inflation is R-23.21: linear income with no build multiplier, prices quadratic in upgrade level
and doubling per reroll, and a capped balance.

### 20.3 The settle

The settle transaction (§8.3, R-18.8) gains one step: append the run's loot ledger to the inventory,
add its materials and add its gold to `goldBalance` (R-23.14, R-23.17), then apply R-23.8's overflow salvage. The step runs in the same
transaction as the Essence credit, so a run's Essence and loot land together or not at all.
`RunResult` (§6) gains `lootCollected` (items, material counts and gold) and `lootSalvaged` (the overflow,
for the results screen, `08` §16.4). Guest runs follow §8.1.2 of `12` unchanged: the loot is an
account-lane credit.

### 20.4 Interaction with the laboratory cap

R-15.9 caps the laboratory's meta term and nothing else. The tree and gear form the permanent-build
term with their own clamp (R-22.8, D-465). The three layers stack in this order on a scaled stat:
`(class base and run-start entries + in-run entries, one pool) × (1 + m_stat)`. The tree and gear
entries are inside the one pool, so they add to in-run upgrades and do not multiply them.

### 20.5 Statistics and unlocks

No statistic is added; `R-15.1`'s list is unchanged. Unlock requirements (R-15.7) are unchanged:
the class follows the creature.

---

## Deferred (needs a decision)

Each item below is a value or shape this document had to fix where the rulebook was silent; the doc uses the minimal default noted inline, and each is recorded here.

**These are `05`'s own local question IDs, and this section is their definition site.** The `Q-5.A`–`Q-5.O` family is separate from the global `Q-n` namespace (`docs/STATUS.md` open items). Every `[DEFAULT — see §Deferred Q-5.x]` marker elsewhere in this document therefore resolves **here**, at the item whose label carries that ID. When an item's answer is ratified it becomes a decision in `DECISIONS.md` and the label is tombstoned; the ID is never reused or renumbered (`AGENTS.md` §1).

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
11. **Q-5.K — The ranking formula has no `R-*`.** Section 17 fixes *what a local rank is derived from* (the `RunResult` of §6 plus R-15.1's counters) and *which ladder a run feeds* (R-1.3's mode × the difficulty setting R-11.5 takes), but a rating needs constants — an initial rating, a rating step, a floor — and `01-core-rules.md` defines none of them. Per `AGENTS.md` §1 (*"If prose needs a value that has no ID, that is a rulebook gap — raise it, do not inline the number"*) this document **inlines no constant**: §17 is a closed interface over an absent constant set. Minimal default: the ladder is **unrated** (`ranked: false`, §17.5) until `01` fixes the constants, so nothing ships that pretends to score. **Needs a decision** in `01-core-rules.md` (new rules appended to §15 — never inserted; `AGENTS.md` §1).
12. **Q-5.L — Best-equal handling on a per-character ladder.** §17.6's ordering key is `(bestScore desc, elapsedTimeS asc, sequenceNo asc, runSeed asc)`. It is total, so there is no ambiguity to break — but "a new record must beat the old one strictly" is a *chosen* policy, not a consequence of the ordering, and `01` defines no tie rule for equal records. Minimal default: strictly-better only (`>` on `bestScore`), so the first-equal record is retained and its `elapsedTimeS` is not silently improved. **Needs a decision** in `01-core-rules.md` if the owner wants best-equal records to advance the elapsed tiebreak.
13. **Q-5.M — Where a per-character level's displayed title comes from.** §16.3 fixes the *shape* (`characterLevel`, int, monotone non-decreasing) and names R-9.6 as the interval reference it cites, but no `R-*` fixes a display name per level and no content schema declares one. Minimal default: the UI renders the bare number (`08-ui-ux.md` owns the presentation); **no title vocabulary is invented here**, because naming 50 titles would be content nobody asked for (`AGENTS.md` §5). **Needs a decision** in `08-ui-ux.md`/content pass, not here.
14. **Q-5.N — `characterLevel`'s increment interval `N` has no `R-*`.** §16.3 fixes the field's type, direction, reset condition, write point and non-participation in `recomputeDerivedStats`, but its *rate* — "one increment per `N` run levels attained" — is a number, and `01-core-rules.md` fixes none. R-9.6 (`PLAYER_LEVEL_CAP`) is cited as the **interval reference only**; it does not supply `N`. Per `AGENTS.md` §1 this document **inlines no number** and mints no `R-*`. Minimal default: the counter advances on the same event that sets a ladder record (§17.5), so the field is well-defined and monotone today, and its rate is fixed by `01` before any surface promises a rate. **Needs a decision** in `01-core-rules.md` (appended to §15 — never inserted).
15. **Q-5.O — How the settle path learns which creature the run used.** `RunResult` (§6) carries `runSeed`, `mode`, `outcome`, `contentVersion` and the tallies, but **not `creatureId`**, and §17.5 does not widen it. The ladder key and the `characterLevel` key both need it. Minimal default: the settle path reads the run's configuration, which is chosen in the hub (`08` §5.1's `selectedCreatureId`) and frozen at bootstrap, so no payload change is needed. **If it is not readable there, the fix is a one-field widening of `RunResult`** — which is `05`'s artifact, but `RunResult` is consumed type-only by `12` (IR-3a) and by the results screen, so the change is named as a fallback rather than assumed. **Needs a decision** in `02-simulation.md`/`12-save.md` if the run configuration is not reachable at settle.

