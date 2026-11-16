# 03 — Combat

**Status:** authoritative for combat mechanics; complete for MVP.
**Physics:** Rapier is **not adopted** (`DECISIONS.md` D-90): the player capsule is a custom kinematic controller (`R-2.9`'s amendment). Where text below names Rapier, read the kinematic controller; no physics engine is installed.
**Owner layer(s):** L2 `sim` (`combat` module) — implementation owner. L1 `content` supplies all combat content records (ability, status, projectile behaviour). L0 `core` supplies math, RNG streams, ids, events. **Not** L4 `render` (reads combat events only) and **not** L5 `ui` (subscribes to the throttled UI-state projection).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` (all values and formulas), `horden_spec_and_development_plan_init.md` v1.1 (§4 combat, §15.3 systems, §16.3 collision/targeting). Reconciles its event names with `02-simulation.md` (see §12, Combat events — that file is the event-catalogue owner and did not exist at authoring time).
**Rule IDs owned:** none. The rulebook owns every `R-*` and every number; this document implements and cites them. Where it defines implementation structure (object shapes, files, ordering guarantees) it does so without introducing new tunables — any capacity it needs is deferred to the owning doc.

---

## 1. Purpose and boundary

The rulebook (`01-core-rules.md`) says **what** the numbers are and **what** must be true of the result. This document says **how** the machinery is structured so those rules hold: the damage instance, the pipeline, the stat/modifier model, targeting, collision, projectiles, zones, statuses, health/death, and triggers.

**Every damage VALUE, cap, fraction, duration, and formula lives in the rulebook and is cited here by rule ID — never restated.** If a reader needs a number, they open `01-core-rules.md` at the cited ID. Balance work therefore never touches combat code; it touches the rulebook and the `content/` data files.

In-scope rule sections: `R-2.*` (collision volumes, layers, physics authority, spatial hash, iteration order), `R-5.*` (offense), `R-6.*` (damage pipeline), `R-7.*` (health, death, revival), `R-8.*` (status effects). Adjacent rules that combat must honour but does not own: `R-3.10`–`R-3.12` (collision response, status resist, knockback), `R-10.*` (upgrade application), `R-11.10` (enemy attack resolution), `R-11.11` (stagger), `R-12.5`/`R-12.10` (boss i-frames and CC immunity), `R-16.*` (determinism contract), `R-18.*` (invariants).

**Architecture constraint (charter §2.3):** every module here is L2 `sim`, imports only L1/L0 through public entrypoints, and never imports `three`, `react`, or `render`. Systems are registered in the `SystemRegistry` with explicit ordering keys (charter §2.4); a new system is one file plus one registry line. Behaviours (projectile kinds, status kinds, trigger kinds) are registry-keyed factories — no `switch` on content kind outside a registry.

---

## 2. The DamageInstance object

A `DamageInstance` is the single carrier for one unit of incoming damage. Every source of damage in the game — ability hit, projectile hit, melee, hazard tick, status DoT tick, AoE tick, detonation — constructs one and feeds it through the pipeline (§3, Damage pipeline). There is no second damage path.

```ts
type Element = "Physical" | "Fire" | "Water" | "Lightning" | "Earth" | "Shadow"; // R-6.5, R-6.6
type EntityHandle = number;   // packed {index, generation}, R-16.7
type AbilityDefId = string;

interface DamageInstance {
  // --- stage 0: provenance (set once at construction, never mutated) ---
  sourceHandle: EntityHandle | null;   // attacker; null for hazards (R-2.6)
  targetHandle: EntityHandle;
  abilityId: AbilityDefId | null;
  element: Element;                    // exactly one element (R-6.6)
  tick: number;                        // sim tick at construction
  seq: number;                         // monotonic instance ordinal within the tick

  // --- magnitude carries (set once at construction) ---
  baseDamage: number;                  // float64, damage units
  flatAdds: number;                    // Σ attacker flat adds (R-6.1 step 1)
  pctPool: number;                     // Π(1 + pctAdd) evaluated once (R-6.2)
  critChance: number;                  // clamped to rulebook cap (R-6.3)
  critMultiplier: number;              // clamped to rulebook cap (R-6.3)

  // --- flags (set once) ---
  critEligible: boolean;               // R-6.3: false for hazard + DoT ticks
  bypassShield: boolean;               // R-7.3: true for damage-over-time only
  ignoresAttackerPools: boolean;       // R-2.6: true for hazard ticks (no attacker)
  friendlyFire: boolean;               // R-6.11: true when the relations layer marks source and
                                       // target as friendly or self. Stage 0 rejects the instance
                                       // outright — no stages run, no DamageDealt is emitted, and
                                       // finalDamage stays 0 (R-6.7's floor applies only to an
                                       // instance "eligible to deal damage at all")

  // --- working value (mutated only by pipeline stages) ---
  working: number;                     // the running Dn value, through every stage up to and including 5b
  wasCrit: boolean;
  finalDamage: number;                 // the pipeline output: set ONCE, after the last multiplier (5b), never before
  absorbed: number;                    // shield absorption (step 6, R-7.3)
  healthDamage: number;                // finalDamage − absorbed, ≥ 0
  overkill: number;                    // R-6.9
  applied: boolean;                    // consumed marker for pool reset
}
```

**Units.** `baseDamage`, `working`, `finalDamage`, `absorbed`, `healthDamage`, `overkill` are damage units, carried as float64 and never rounded mid-pipeline (R-6.8). `tick` is a whole simulation tick. `seq` is a whole-tick ordinal.

### Lifecycle: constructed → mutated through the pipeline → consumed

1. **Constructed** by each damage source through `createDamageInstance` (`sim/combat/damage-instance`) and enqueued on `world.queues.damage`; `DamageSystem` drains that queue through `runPipeline` (§3). Construction snapshots everything that must not change mid-flight: attacker pools are read from the attacker's cached `StatBlock` at construction, and `critChance`/`critMultiplier` are captured then (R-6.10 requires the result be a function of `(rngStreamStates, attackerStats, defenderStats, instanceFlags)` — freezing the reads at construction is what makes that true even if a trigger later mutates a stat this tick).
2. **Mutated through the pipeline.** Only the pipeline stage functions may write `working`, `wasCrit`, `finalDamage`, `absorbed`, `healthDamage`, `overkill`. No trigger handler, status handler, or render observer may mutate an in-flight instance. After `finalDamage` is computed the instance is destination-only: shield/health stages read `finalDamage` and write `absorbed`/`healthDamage`/`overkill`.
3. **Consumed.** The instance is terminal when `applied === true`. It is then returned to the pool and reset on next acquisition.

**Ownership rule (enforced by a lint-boundary test):** the `combat/damage-pipeline` module exports the only functions that write the working fields; `combat/triggers` and `combat/status` may only *read* an instance and *queue* follow-up work for the next tick (§11, Trigger system).

### Pooled versus allocated

**Decision: pooled, fixed capacity, reset-on-acquire.**

Justification: instance churn is the highest-frequency allocation in the sim. A single AoE tick over `n` intersecting units constructs `n` instances in one tick (R-5.13), a multi-hit ability constructs `ticks` instances (R-5.12), and DoT ticks construct one per affected entity per interval (R-8.3). Under stress (hundreds of enemies, several simultaneous AoE abilities) this is thousands of short-lived objects per second. Allocating them would spike GC and add frame jitter, violating the frame budget in `13-performance.md`.

The pool is a flat array of preallocated records plus a free-list; `acquire()` pops, `release()` clears all working fields and pushes. Because the pipeline is synchronous and non-recursive (R-18.6 forbids nested damage), the live count at any instant is bounded by the number of hits resolved in the current tick, not by trigger chains. **The exact capacity is a performance tunable owned by `13-performance.md`; this document fixes the mechanism, not the number.** Unlike spawn pools (R-18.4) and the projectile cap (R-11.14), a damage instance is **never silently dropped** on exhaustion — dropping it would lose real damage. On pool exhaustion the system processes the instance from a small overflow arena and counts a profiling event; the pool size is chosen so this never happens in the stress scene (`14-testing.md`).

**`friendlyFire` is the field `R-6.11` requires.**
`R-6.11` states that *"the player cannot damage the player or their summons. Player-owned summons
cannot damage each other or the player. Enemy-vs-enemy friendly fire is **off** in the MVP"* — a
behaviour with no carrier in the interface above, whose flags were described only as
"crit-eligible, etc." The relations/targeting layer is not this milestone's to build, so the seam is
the **smallest reversible** one (`AGENTS.md` §8): the layer that resolves relations sets the flag, and **stage 0
rejects the instance outright** rather than letting it run the pipeline and clamp afterwards. The
distinction is observable — a rejected instance also emits no `DamageDealt`, which `R-6.6`/`R-6.12`
require — and rejection is the only reading consistent with `R-6.7`, whose floor applies *"only if the
instance was eligible to deal damage at all."* Because `finalDamage` stays `0` under rejection, that
sentence and this field are the same decision stated twice.

---

## 3. Damage pipeline

The pipeline is a fixed sequence of pure-ish stages over one `DamageInstance`. The stage order is **the rulebook's order**, bound at `R-6.1`, with the one additive incoming-damage stage inserted by `R-8.7`.

### Stage table

| # | Stage | Rulebook rule | Input shape | Output shape | Modifiers that feed it |
|---|---|---|---|---|---|
| 0 | resolve | R-6.1, R-6.6, R-6.12 | attacker handle, target handle, ability id, element, flags | populated instance header | — |
| 1 | additive | R-6.1, R-6.2 | `baseDamage`, attacker `damageFlat` | `working = baseDamage + Σflat` | attacker flat adds (all sources) |
| 2 | multiplicative pool | R-6.1, R-6.2 | `working`, attacker `damagePct`/`elementPct`/`abilityPct`/`evolutionPct` | `working = D1 × Π(1 + pctAdd)` | one pool: ability level, passives, run upgrades, meta (post-run-start), evolution |
| 3 | crit roll | R-6.1, R-6.3 | `working`, `critChance`, `critMultiplier`, `critEligible`, `STREAM_COMBAT` | `working = D2 × (crit ? mult : 1)`; sets `wasCrit` | crit chance/multiplier from all sources |
| 4 | defender DR | R-6.1, R-6.4, R-7.4 | `working`, defender `damageReduction` (clamped) | `working = D3 × (1 − DR)` | armour, temporary buffs, passive DR |
| 5 | defender resistance | R-6.1, R-6.5, R-6.6 | `working`, `element`, defender `resistance[element]` (clamped) | `working = D4 × (1 − resist)` | per-element resistance; weakness (negative) amplifies |
| 5f | minimum floor | R-6.7 | `working` | `working = max(MIN_DAMAGE, working)` → `D5f` | — |
| 5c | per-hit cap | R-12.10 | `working`, defender `damageCapPerHit` | `working = D5f` if `damageCapPerHit = 0`, else `working = min(D5f, damageCapPerHit)` → `D5c` | boss `damageCapPerHit`; a cap of 0 means *uncapped*, not *zero damage* |
| 5b | incoming multiplier | R-8.7 | `working`, defender live Shock/Vulnerability stacks | `working = D5c × (1 + 0.15×shockStacks + 0.25×vulnStacks)` (boss stacks halved per R-12.10); **sets `finalDamage` = `working`** | Shock, Vulnerability; **not** DR |
| 6 | shield absorb | R-6.1, R-7.3 | `working`, defender `shield`, `bypassShield` | sets `absorbed`, `healthDamage`; decrements shield | shield from all sources; DoT bypasses |
| 7 | apply | R-6.1, R-6.9 | `healthDamage`, defender `health` | reduces health to `≥ 0`; sets `overkill` | — |
| 8 | events + triggers | R-5.14, R-6.12 | the resolved instance | `DamageDealt` emitted; trigger queue filled | on-hit/on-damaged registrations |
| 9 | death | R-7.6, R-5.14 | defender health state | `EntityDied` or `DYING` transition | — |

Notes binding the implementation:

- **The three sub-stages `5f`, `5c` and `5b` are `R-6.13`'s normative sub-stages; they are not new pipeline steps and they renumber nothing.** `R-6.1`'s authoritative table lists steps `0`–`9` and none of the three has a step number of its own. `R-6.7` anchors the floor to *"After steps 1–5"*, `R-12.10` places the boss cap *"before step 6"*, and `R-8.7` places the amplifier *"between pipeline steps 5 and 6 as a distinct stage"*; those anchors place all three inside the window but **do not order them**, because none of the three rules names the others' outputs. `R-6.13` therefore **fixes** the order as **step 5 → `5f` → `5c` → `5b` → step 6** as a rulebook decision; this document implements that order and does not claim to have derived it.
- **`finalDamage` is set exactly once, at `5b`, the last sub-stage.** `R-6.1` defines the instance's output as *"a single float `finalDamage`"*, and `R-6.9` (overkill) and `R-6.10` (the determinism invariant) are both defined on that identifier. Placing the cap before the amplifier keeps `finalDamage` a single assignment: `finalDamage = min(damageCapPerHit, D5f) × M` when a cap binds, and `D5f × M` when it does not. `working` carries the running value through every stage, and `finalDamage` is assigned only after the last multiplier. Everything downstream (shield absorb, apply, overkill, `DamageDealt.amount`) reads `finalDamage`.
- **The floor cannot be crossed afterwards, and the argument holds under `R-8.7`'s actual caps.** The amplifier `M = 1 + 0.15×shockStacks + 0.25×vulnStacks` is a sum of non-negative terms, so `M ≥ 1` for every reachable stack count — the stack caps (3 Shock, 3 Vulnerability, R-8.3) bound it from above at `M = 2.2`, and `R-12.10`'s boss halving only lowers it toward 1. There is no negative path: `R-8.3` defines both effects as *"+X% damage taken"* with no weakening variant. A floor applied before `M` is therefore still a floor after it — `max(MIN_DAMAGE, D5) × M ≥ MIN_DAMAGE × M ≥ MIN_DAMAGE`. **That inequality is one-directional: it establishes that the floor still holds, not that the orders agree.** It also survives the `5c` cap, which can only lower a value that the amplifier then raises by at least the same factor. Shields and hazard ticks are subject to the same floor (R-6.7); the floored value simply flows forward.
- **The window's order is observable, so it is not a don't-care — but only for some inputs.** Comparing the adopted order (`5f`→`5c`→`5b`) with the rejected one (`5f`→`5b`→`5c`), writing `f = max(MIN_DAMAGE, D5)`: they differ **iff `M > 1` and `damageCapPerHit > 0` and `damageCapPerHit < M × f`**. When `M = 1` (no Shock/Vulnerability stacks — the common case) the amplifier is the identity and the two orders agree for every cap; when no cap binds they agree again. So the discriminator is *not* "the cap is below `MIN_DAMAGE`" — e.g. `D5 = 0.005`, `cap = 0.25`, `M = 1.0` gives `0.25` either way, while `D5 = 0.005`, `cap = 1.0`, `M = 2.2` gives `2.2` versus `1.0`. `R-6.13` states this same condition; see its table for cases on both sides.
- **The `5c` cap is applied to the floored value, and a cap of `0` means "uncapped".** `R-12.10` defines `BOSS_DAMAGE_CAP_PER_HIT = 0` as *"= uncapped"*, so `5c` is a pass-through for a boss that declares no cap — including the player-damage and non-boss cases where no cap exists at all. `R-8.11`'s *"an instance that is capped to 0 deals no damage and applies no status"* is a statement about an instance whose damage **resolves** to `0` (a phase-wide damage lock), reached through the i-frame path (`R-12.5`, `R-7.5`) and **not** by declaring `damageCapPerHit = 0`. `5c` has no zero-clamp branch, and an instance that arrives with `D5f = 0` stays `0` under both the cap and the amplifier.
- **Stage 2 is one pool, evaluated once** (R-6.2). The implementation sums nothing into `working` incrementally; it multiplies `D1` by a precomputed product `pctPool`. The product is computed in the same ascending source order every time (see §4, Stat and modifier model) so float accumulation is deterministic (R-16.4).
- **Stage 3 rolls exactly once** and never for hazard ticks or DoT ticks (R-6.3); those construct instances with `critEligible = false`. The roll consumes one draw from `STREAM_COMBAT` only when `critEligible` is true — an ineligible instance consumes no draw, keeping stream position independent of eligibility-independent conditions.
- **Hazard ticks** (R-2.6) construct instances with `sourceHandle = null` and `ignoresAttackerPools = true`, so stages 1–3 are skipped and the raw `baseDamage` enters at stage 4.

### Ordering guarantee

> Given an instance, exactly one pass over `01`'s stages 0→9 executes, in that order, synchronously, within one tick, with `R-6.13`'s three sub-stages `5f` (floor, R-6.7), `5c` (boss per-hit cap, R-12.10) and `5b` (incoming multiplier, R-8.7) executing between step 5 and step 6 in that order. No stage may recurse, no stage may re-enter the pipeline, and any damage a trigger wants to deal is enqueued for the next tick (R-5.14, R-18.6).

The system-level order that *drives* the pipeline within a tick is the combat slice of `02` §5.3:

```
TargetingSystem → AbilitySystem → ProjectileSystem → CollisionSystem
   → DamageSystem → HealthSystem → StatusEffectSystem → CleanupSystem
```

Each system drains its work in ascending entity-index order (R-2.11). `AbilitySystem` fires ready abilities in ascending `abilitySlotIndex`, then ascending `abilityDefId` (R-5.5).

### Where a new modifier source plugs in

A new modifier source never edits a stage. It registers a `StatModifier` record (§4, Stat and modifier model) tagged with the stat keys the stages read:

- flat damage → `damageFlat` (consumed at stage 1);
- any percentage damage bonus → one of `damagePct`, `elementPct[element]`, `abilityPct`, `evolutionPct` (consumed at stage 2);
- crit → `critChance` / `critMultiplier` (stage 3);
- mitigation → `damageReduction` (stage 4) or `resistance[element]` (stage 5);
- incoming amplification → a *status instance* (Shock/Vulnerability), which the `5b` stage reads live, not a stat modifier;
- a per-hit ceiling → the defender's `damageCapPerHit` (a boss record field, R-12.10), read at the `5c` stage — also not a stat modifier.

This is why stages are stable: modifiers move, stages do not.

### Worked numeric example (end to end)

Attacker = player, ability = a Fire projectile. Defender = a normal enemy.

| Step | Stage | Inputs | Arithmetic | Value |
|---|---|---|---|---|
| 0 | resolve | Fire projectile hit | `baseDamage = 25`, `element = Fire`, `critEligible = true` | `working = 25` |
| 1 | additive | `flatAdds = +5` (a passive grants +5 flat) | `25 + 5` | `30.0` |
| 2 | pct pool | `+30%` ability, `+20%` element:fire, `+15%` generic damage | `30 × 1.30 × 1.20 × 1.15` | `53.82` |
| 3 | crit | `critChance = 0.25`, roll `0.11 < 0.25` → crit, `critMultiplier = 2.0` | `53.82 × 2.0` | `107.64` (`wasCrit = true`) |
| 4 | DR | defender `damageReduction = 0.20` | `107.64 × (1 − 0.20)` | `86.112` |
| 5 | resistance | defender `resistance[Fire] = −0.25` (weakness) | `86.112 × (1 − (−0.25))` | `107.64` |
| 5f | floor | `MIN_DAMAGE` = 1.0 | `max(1.0, 107.64)` | `107.64` (`working`; **`finalDamage` not set yet**) |
| 5c | per-hit cap | defender is a normal enemy, no `damageCapPerHit` | not applied (only bosses declare a cap, R-12.10) | `107.64` (unchanged) |
| 5b | incoming mult | defender has 1 Shock stack (+15%), 2 Vulnerability stacks (+50%) | `107.64 × (1 + 0.15 + 0.50) = 107.64 × 1.65` | `177.606` → **sets `finalDamage` = 177.606** |
| 6 | shield | defender `shield = 50` | `absorbed = min(50, 177.606) = 50`; `healthDamage = 177.606 − 50` | `absorbed = 50`, `healthDamage = 127.606` |
| 7 | apply | `healthBefore = 100` | `health = max(0, 100 − 127.606) = 0`; `overkill = max(0, 127.606 − 100)` | `health = 0`, `overkill = 27.606` |
| 8 | events | — | emit `DamageDealt { amount: 177.606, overkill: 27.606, wasCrit: true, element: Fire, … }` | — |
| 9 | death | `health == 0` | defender enters `DYING`; `EntityDied` fires; attacker on-kill triggers, defender on-death effects, drops (R-5.14) | — |

The `DamageDealt.amount` is `finalDamage` (the instance magnitude entering shields, R-6.1/R-6.12) — here `177.606`, the value set at `5b`, **not** the `107.64` produced by the floor at `5f`.

> **`overkill` in this example follows `R-6.9` as amended.** `R-6.9` now defines overkill against `healthDamage = finalDamage − absorbed`, so the value here is `max(0, 127.606 − 100) = 27.606` — step 7 above computes exactly that, and step 8 publishes it in the `DamageDealt` payload. There is no divergence left to report: this example and the rulebook agree.
>
> `R-6.9` takes `healthDamage = finalDamage − absorbed`, so the shield-aware reading and the rule agree.

#### Below-floor case: the order of `5f`, `5c` and `5b` is observable

The example above never exercises the floor (`D5 = 107.64 ≫ MIN_DAMAGE = 1.0`), so it cannot distinguish the possible orders. This case is chosen so that it can. Same pipeline, but the defender sits at the **rulebook minimum** for post-resistance damage and carries 3 Shock + 3 Vulnerability stacks (`M = 2.2`):

| Step | Stage | Inputs | Arithmetic | Value |
|---|---|---|---|---|
| 4–5 | DR + resistance | defender at the legal maxima: `damageReduction = DR_CAP = 0.80` (R-6.4), `resistance[element] = RESIST_CAP = 0.90` (R-6.5) | `1.0 × (1 − 0.80) × (1 − 0.90)` | `0.02` |
| 5f | floor | `MIN_DAMAGE` = 1.0 | `max(1.0, 0.02)` | `1.0` (`D5f`) |
| 5c | per-hit cap | no cap (`damageCapPerHit = 0`, normal enemy) | pass-through | `1.0` (`D5c`) |
| 5b | incoming mult | 3 Shock, 3 Vulnerability → `M = 1 + 0.45 + 0.75 = 2.2` | `1.0 × 2.2` | `2.2` → **`finalDamage` = 2.2** |

`0.02` is the lowest post-resistance value the rulebook permits: `R-6.4` clamps `defenderDR` to `DR_CAP = 0.80` and `R-6.5` clamps resistance to `RESIST_CAP = 0.90`, so `1.0 × 0.20 × 0.10` is the floor of the reachable range. The adopted order gives `2.2`. Had the amplifier run before the floor, the value entering the floor would be `0.02 × 2.2 = 0.044`, which the floor would raise to `1.0` — a **different, smaller** result. So the order is observable.

Note the case needs `M > 1`: with `M = 1.0` (no stacks) the floor-first and amplifier-first orders agree, so a test built only from this input *without* stacks would assert nothing. This is the case a discriminating test must cover; a test that uses above-floor inputs, or a below-floor input with `M = 1`, passes under either order. `14-testing.md` owns that row — not this document.

---

## 4. Stat and modifier model

This is the highest-risk area for combat bugs. Stats must be **assembled deterministically from an ordered set of sources**, cached, and invalidated on exactly the events that change them.

### Stat keys

The combat stat surface, each mapping to the rule that consumes it:

| Key | Meaning | Consumed by |
|---|---|---|
| `maxHealthFlat`, `maxHealthPct` | max-health assembly inputs | R-7.1 |
| `healthRegenPerSecond` | per-tick regen | R-7.2 |
| `shieldMax`, `shieldRegenPerSecond` | shield assembly | R-7.1, R-7.3 |
| `damageFlat` | flat damage adds | stage 1, R-6.1 |
| `damagePct`, `elementPct[element]`, `abilityPct`, `evolutionPct` | the one multiplicative pool | stage 2, R-6.2 |
| `critChance`, `critMultiplier` | crit inputs (pre-clamp) | stage 3, R-6.3 |
| `damageReduction` | DR inputs (pre-clamp) | stage 4, R-6.4 |
| `resistance[element]` | per-element resistance (pre-clamp) | stage 5, R-6.5 |
| `moveSpeedPct` | movement | R-3.1 |
| `dashRechargePct` | dash recharge period `× (1 − Σ)`, floored at `DASH_RECHARGE_FLOOR_MULT` | R-3.16 |
| `pickupRadiusPct` | collection | R-9.2 |
| `fortune` | rarity weighting | R-10.4 |
| `healingEffectiveness` | heal scaling | R-7.10 |
| `statusResist` | knockback/stun scaling (player only) | R-3.11 |
| `poise` | stagger resistance | R-11.11 |

### Assembly order (attacker and defender alike)

Stats are assembled as an ordered fold so the float accumulation order is fixed (R-16.4):

1. **Creature/content base** — the creature record's base stats (R-15.8), clamped to `CREATURE_STAT_MULT_MAX`.
2. **Meta pool (permanent upgrades)** — computed **once at run start** and frozen for the run (R-18.15), applied as its own pool *after* the in-run pool and capped at `META_STAT_MULT_CAP` (R-15.9).
3. **Run upgrades** — attribute/passive/ability-level applications during the run (R-10.7, R-10.11).
4. **Temporary buffs and statuses** — time-bounded modifiers (e.g. Shock/Vulnerability read live at stage 5b; Slow and Freeze affect movement/act gating, not damage stats).

The order **content base → run upgrades → meta pool** is fixed by R-15.9 ("meta applied after in-run upgrades") and R-18.15 (meta frozen at run start). Percentages accumulate inside their own pool with a fixed source order (ascending modifier id), producing a single product per pool; the pools are multiplied in the fixed order above.

### Modifier record shape

```ts
type StatKey = /* keys above */;

interface StatModifier {
  id: number;                       // monotonic, determines accumulation order
  sourceKind: "content" | "runUpgrade" | "metaUpgrade" | "buff" | "status";
  sourceId: string;                 // upgradeDefId / statusKind / creatureId
  stat: StatKey;
  element?: Element;                // for elementPct / resistance
  op: "flat" | "pctAdd";
  value: number;
  stackGroup?: string;              // strongest-wins groups (e.g. Slow magnitude, R-8.8)
  expiresAtTick?: number;           // temporary buffs only
}
```

### Add / remove and invalidation

- **Add** (upgrade applied, buff granted, status instance created): push the modifier, recompute the block (below), and emit the corresponding event (`UpgradeApplied`, `StatusApplied`).
- **Remove** (buff expiry, cleanse, status expiry): remove by `id`, then recompute.
- **Time-based removal: not built.** `StatModifier.expiresAtTick` exists, but no system reads it and `CleanupSystem` removes no modifiers.
- **Strongest-wins groups** (`stackGroup`, e.g. Slow magnitude under R-8.8): the assembly picks the maximum `value` within the group rather than summing, so multiple Slow sources never stack magnitude.

### Caching and invalidation rules

- Each entity owns one cached `StatBlock` (all assembled stats, post-clamp).
- **Recompute is eager; there is no dirty flag.** `recomputeStatBlock` reassembles the block from the modifier list when an upgrade is applied (`recomputeDerivedStats`, `sim/upgrades/apply`) and whenever a reader asks for it (`derivedStatBlock`, `sim/progression/derived-stats`). The read happens at instance construction (stages 1–5 snapshot from the frozen block) and at movement/ability evaluation.
- **R-10.7 demands** that an upgrade altering stats recomputes derived stats *before the next damage resolution*. The eager recompute guarantees this: the block is current the moment the upgrade is applied.
- **Determinism requirement:** reassembly is a pure function of `(base, orderedModifierList, metaFrozenBlock)`. Because modifiers are appended in ascending `id` and folded in a fixed pool order, two runs with the same inputs produce bit-identical `StatBlock`s (R-6.10, R-16.4). Never iterate a `Map`/`Set` when assembling stats; iterate the modifier array in `id` order.
- **Why recompute deterministically matters most here:** crit chance, DR, and the multiplicative product all feed the damage result directly. A nondeterministic pool order changes `finalDamage` by float rounding and breaks the replay hash (R-16.5) and the `R-6.10` invariant. Any "optimization" that assembles pools in insertion or hash order is a determinism defect, not a speedup.

---

## 5. Targeting service

The `TargetingSystem` resolves each ability's target request against the spatial hash (R-2.10) and never scans all entities (R-2.10 mandates the grid; R-16.4 mandates indexed order).

### Query API

```ts
type TargetStrategy =
  | "nearest" | "lowest_health" | "highest_health" | "random_valid"
  | "directional" | "ground_targeted" | "self_centered";

interface TargetingQuery {
  origin: Vec3;                     // ability origin (caster capsule centre or muzzle)
  rangeM: number;                   // ability range; RANGE_EPSILON_M added internally
  targetFilter: "enemy" | "player"; // R-5.6
  requireLineOfSight: boolean;      // R-5.7
  strategy: TargetStrategy;
  aimDir?: Vec3;                    // required for "directional"
}

interface TargetResult {
  handle: EntityHandle | null;      // null only for "self_centered"
  point: Vec3;                      // resolved detonation/origin point
}
```

### Candidate-array construction (canonical order)

1. Compute the query AABB from `origin` and `rangeM + RANGE_EPSILON_M`.
2. Collect every cell of the uniform grid overlapping that AABB; gather the handles the cells hold.
3. **Deduplicate** handles (a handle may appear in several cells) into a staging array keyed by packed handle.
4. **Filter**, in this fixed order: faction match → `alive` and not `DYING` (R-7.6) → range test with `RANGE_EPSILON_M` (R-5.7) → line-of-sight test when `requireLineOfSight` (R-5.7).
5. **Sort ascending by entity-index** (R-2.11).

The resulting array — call it `candidates` — is the canonical order for every strategy and, critically, for `random_valid`.

### The seven strategies over the grid

| # | Strategy | Resolution over `candidates` | Tie-break |
|---|---|---|---|
| 1 | `nearest` | argmin of squared distance to `origin` | lowest index (array order) |
| 2 | `lowest_health` | argmin of current HP | lowest index |
| 3 | `highest_health` | argmax of current HP | lowest index |
| 4 | `random_valid` | `i = floor(rng(STREAM_COMBAT) × candidates.length)`; return `candidates[i]` | random; array order defines the index space |
| 5 | `directional` | filter `candidates` to those within the directional half-angle of `aimDir`, then argmin distance | lowest index |
| 6 | `ground_targeted` | centroid of `candidates` within `range`, clamped to legal ground; detonation `point = centroid` | lowest index of the centroid's nearest candidate |
| 7 | `self_centered` | `origin = caster`; `handle = null` | n/a |

All tie-breaks resolve to the lowest entity index (R-5.6). Because `candidates` is sorted ascending by index, "first wins" in a stable argmin **is** the lowest-index tie-break; no secondary comparison is needed.

**`random_valid` reproducibility (R-5.6):** the pick indexes into the ascending-index array, so a given `STREAM_COMBAT` state and a given candidate set always select the same entity. The array must be built by the exact steps above — if dedup order or grid traversal order leaked into the array, the pick would be irreproducible. Dedup therefore orders by entity index (R-2.11) before the range/LoS filter, not after; the packed handle is not the order key, because a recycled slot carries its generation in the high bits (R-16.7).

### Filter composition

Filters compose as an AND chain applied in the fixed order above (faction → alive → range → LoS). LoS is evaluated **at fire time only** (R-5.7): a projectile already in flight is never re-validated, which is why the collision system, not the targeting system, owns in-flight hits.

### Cost model

Cost is `O(cells overlapping the query AABB + candidates)`, **not** `O(entities)`. Cell count is bounded by `(2·range/CELL)²` — a constant for a given ability range — and candidate count by local density, not world population. `MAX_ENEMIES_ALIVE` (R-11.14) never enters the cost. This is the property that lets 250 enemies coexist with 4 active abilities querying every interval without a quadratic blow-up.

---

## 6. Collision

### Collision layers

Bit values are defined at R-2.8 and not restated here. Each layer, what is placed on it, and what it is tested against:

| Layer (symbolic) | Placed on | Tested against | Owner |
|---|---|---|---|
| `LAYER_WORLD` | arena walls, obstacles, platforms, ground volumes | player capsule, enemy capsules, projectiles | kinematic controller (`sim/player/kinematics`, player), custom broad-phase (enemies/projectiles) |
| `LAYER_PLAYER` | the player capsule | enemy local-avoidance probes; enemy-faction projectiles | kinematic controller (`sim/player/kinematics`) |
| `LAYER_ENEMY` | enemy and summon capsules | player movement mask; enemy movement mask; player-faction projectiles | custom |
| `LAYER_PROJECTILE_PLAYER` | player-owned projectiles | `LAYER_ENEMY` + `LAYER_WORLD` | custom |
| `LAYER_PROJECTILE_ENEMY` | enemy-owned projectiles | `LAYER_PLAYER` + `LAYER_WORLD` | custom |
| `LAYER_PICKUP` | XP orbs, heal globes | player collection test (radius, not mask) | custom |
| `LAYER_TRIGGER` | portals, zone trigger volumes | activation radius tests | custom |

Movement masks per R-2.8: the player tests `LAYER_WORLD | LAYER_ENEMY`; enemies test `LAYER_WORLD | LAYER_PLAYER | LAYER_ENEMY`. A projectile tests only its **target-faction** layer plus `LAYER_WORLD` (R-2.8). Note that R-3.10 governs the *response* for enemy-vs-player contact: the `LAYER_PLAYER` bit in the enemy mask feeds local avoidance/separation probes only; enemies are **not** positionally blocked by the player capsule, and contact deals no damage by itself.

### Shapes per entity class

- **Vertical capsule** (`radius`, `height`): every mobile unit — player (`PLAYER_CAPSULE_*`, R-2.7) and enemies/summons (per-archetype, R-2.7).
- **Sphere**: projectile probes, radius `PROJECTILE_PROBE_RADIUS_M` (R-2.7).
- **AABB**: static geometry, obstacles, portals, pickups (R-2.7).
- **Circle on XZ / sphere**: AoE shapes (R-5.13).

### What the kinematic controller owns vs what the custom system owns

**The kinematic controller owns (R-2.9; `sim/player/kinematics/controller` with the static set in `sim/world`; no physics engine, `DECISIONS.md` D-90):**
- the player capsule and its character controller;
- static environment geometry (walls, platforms, blocking obstacles);
- ground detection and step-up;
- character-vs-obstacle collision response (R-3.10: slide out of penetration, remove the into-surface velocity component; R-2.4 boundary clamp).

The controller runs inside the sim fixed step (`PlayerMovementSystem`), never the render loop (R-2.9).

**The custom system owns:**
- all enemy and summon movement collisions against world geometry, other enemies, and the player mask — with the R-3.10 response policy above and enemy separation (R-11.8);
- projectile broad/narrow phase;
- pickup collection radii;
- AoE overlap queries;
- hazard volume overlap.

**Explicit rule: no per-enemy rigid body is ever created.** Enemies are simulated by kinematics + the custom collision system (R-2.9, init brief §15.2 "do not use full rigid-body physics for every enemy, projectile, or pickup"). Registration of a Rapier collider for an enemy is a defect. This is what keeps 250 enemies affordable.

### Broad phase

The uniform grid (R-2.10) is rebuilt each tick from all entities that participate in custom collision (enemies, summons, projectiles, pickups), bucketed by XZ cell. Queries gather the cells overlapping the query AABB and dedupe by handle. `LAYER_WORLD` geometry is stored as a static AABB list with its **own** coarse grid, built once per region load (R-13.5 tears it down on transition), since environment geometry does not move within a region.

### Narrow phase, per shape pair

Let `seg(p)` be the capsule's vertical centre segment `[p + (0, r, 0), p + (0, h − r, 0)]`.

| Pair | Test | Rule |
|---|---|---|
| sphere ↔ capsule | clamp sphere centre to the nearest point on `seg`; hit if `dist ≤ probeR + capsuleR` | R-5.11, R-2.7 |
| sphere ↔ AABB | clamp sphere centre to the box; hit if `dist ≤ probeR` | R-5.11 |
| capsule ↔ capsule | min distance between the two segments; hit if `≤ r1 + r2` | R-11.8 separation |
| capsule ↔ AABB | segment vs box expanded by `capsuleR` | R-2.9 world response |
| circle(XZ) ↔ capsule | XZ distance from circle centre to capsule axis; hit if `≤ radius + capsuleR` | R-5.13 `circle` |
| sphere(3D) ↔ capsule | 3D closest point on `seg` to sphere centre; hit if `≤ radius + capsuleR` | R-5.13 `sphere` |

### Deduplication per projectile

Each projectile carries a **hit set** keyed by packed entity handle (R-18.1). On a unit hit the pipeline runs, then the handle is inserted into the set; the broad/narrow phase skips any handle already in the set. A single projectile instance therefore damages a given unit at most once (R-18.1), even if the probe overlaps that capsule across several ticks or the projectile is still inside the capsule after a pass. The set is cleared on reset (pooling), never shared between projectiles.

---

## 7. Projectile lifecycle

A projectile is a pooled custom-collision entity on `LAYER_PROJECTILE_PLAYER` or `LAYER_PROJECTILE_ENEMY`, carrying the fields below. Motion and update are exactly the order at R-5.8.

```ts
// sim/combat/projectiles.ts
interface Projectile {
  behaviorKind: BehaviorKey;       // R-5.8 registry key
  ownerHandle: EntityHandle;
  ownerFaction: "player" | "enemy";
  abilityId: AbilityDefId | null;  // null for a test/unknown emitter
  position: Vec3;
  velocity: Vec3;                  // m/s
  probeRadius: number;             // R-2.7
  lifetimeTicks: number;           // R-5.9
  ageTicks: number;
  pierceRemaining: number;         // R-5.11
  homingTarget: EntityHandle | null;
  ballistic: boolean;              // gravity applies (R-5.8)
  hitHandles: EntityHandle[];      // packed handles already damaged, ascending, R-18.1
  damage: ProjectileDamage;        // the damage packet this projectile lands (R-6)
  state: ProjectileState;
}
```

### States

`spawned (pooled acquire) → active → despawning → pooled (release)`. A projectile is only `active` or leaving; there is no dying animation window. Release clears every field and returns the record to the free-list.

### Per-tick update order (R-5.8, verbatim order)

1. **Homing steer** — if `homingTarget` is valid, rotate `velocity` toward the target's capsule-centre by at most the authored turn rate × `dt`. If the target is dead/despawned, clear `homingTarget` and continue straight.
2. **Integrate** — `position += velocity × dt`. Ballistic projectiles add `GRAVITY_MPSS` to `velocity` each tick (R-5.8); straight and homing projectiles ignore gravity.
3. **Collide** — resolve against `LAYER_WORLD` and the target-faction layer (§6, Collision). On a unit hit: apply the damage instance (R-6), insert the handle into `hitHandles`, `pierceRemaining -= 1`; if `< 0`, despawn; else continue. On a `LAYER_WORLD` hit, despawn.
4. **Lifetime** — `lifetimeTicks -= 1`; despawn at zero (R-5.9).

Projectiles are updated in ascending entity-index order (R-2.11).

### Pooling and reset

Projectile records are pooled with capacity governed by the projectile cap (R-11.14). Reset clears `velocity`, `hitHandles`, `homingTarget`, `pierceRemaining`, counters, and reinitializes `state = active`. Because handles are generation-checked (R-16.7), a stale `hitHandles` entry from a previous life can never match a recycled slot.

### Homing steering

Steering is separated from integration (R-5.8) so homing, straight, and ballistic are one behaviour family. The turn is clamped to the authored turn rate per tick, giving a deterministic, frame-rate-independent curve. Homing target validity is checked before steering; a lost target never causes a NaN direction (guard per R-18.18).

### Pierce bookkeeping and the per-projectile hit set

`pierceRemaining` is initialized from the ability's `piercing` value (R-5.11). Each unit hit runs the damage pipeline then decrements; despawn when it goes negative. The hit set guarantees at-most-once damage per unit per projectile (R-18.1, R-5.11). Pierce **is not** applied by AoE (R-5.13).

### Ballistic projectiles

`ballistic = true` enables gravity (R-5.8). Ballistic projectiles still use the sphere probe and the same collision path; only the integration step differs.

### Despawn conditions

A projectile despawns when any of: `lifetimeTicks` reaches zero (R-5.9); it exceeds the hard maximum lifetime (R-5.9); it hits `LAYER_WORLD` (R-5.11); `pierceRemaining` goes negative (R-5.11). On despawn it releases to the pool.

### Projectile cap and overflow policy

`MAX_PROJECTILES_ALIVE` (R-11.14) bounds live projectiles. At the cap, **new projectile spawns are dropped** — the oldest live player projectile is not recycled — and the drop is counted for profiling (R-11.14, R-18.4). This is not an error. Spread emission order is by ascending projectile index (R-5.10); a drop mid-fan simply omits the overflow indices deterministically.

---

## 8. Area effects and persistent zones

An area effect is either an instantaneous AoE (resolved within the tick it triggers) or a **persistent zone** (an entity that re-applies on a cadence). Both use the shapes in R-5.13 (`circle` on XZ or `sphere` in 3D).

```ts
// sim/systems/ability-zones.ts — one record per slot of the AbilityZoneStore pool
interface ZoneRecord {
  live: boolean;
  def: AbilityDef | null;
  readonly stats: AbilityStats;    // level-scaled damage, radius, crit bonus
  owner: EntityHandle | null;
  follow: boolean;                 // the zone follows the player
  x: number; z: number;            // centre on XZ
  intervalTicks: number;           // authored in seconds, converted at load (R-1.1)
  nextTickAt: number;              // sim tick
  expiresAtTick: number;
  hitsRemaining: number;           // waves left for a multi-wave burst; -1 = unbounded
}
```

Zones are records in the per-world `AbilityZoneStore`, not entities: a zone has no handle and no collider.

### Tick cadence and tick-phase ordering

Zones are ticked by `AbilitySystem` (`tickAbilityZones`, after the tick's casts), so a zone created this tick delivers its first wave this tick. Each zone whose `nextTickAt ≤ tick` enqueues one damage instance **per intersecting unit** on the damage queue, which `DamageSystem` drains later in the same tick (§3, Damage pipeline), and advances `nextTickAt += intervalTicks`. Members are iterated in ascending entity-index order (R-2.11) and instances are ordered by ascending tick index for multi-hit content (R-5.12). Zones apply **no pierce** (R-5.13).

### Membership test cadence (enter/exit)

Intersection is computed per wave, against the hostiles gathered around the zone centre; a unit is hit when its capsule meets the zone circle. Not built: there is no persistent member set, no enter/exit diff and no `onEnterStatus`; a zone's statuses are applied with its waves.

### Interaction with per-projectile hit rules

Zones are **not** projectiles, so the per-projectile hit set and the at-most-once rule (R-18.1) do not apply to them: a zone may damage the same unit on every tick by design (R-5.13). Two simultaneous AoE ticks on one unit are two distinct instances and both resolve (R-18.13). Because DoT instances bypass shields (R-7.3), a zone whose damage template carries a DoT flag must have that flag consumed at instance construction, not at the zone level, so partial-resistance and floor rules still apply per instance.

### Zone cap

The rulebook does not set a zone-specific cap. The implementation pools zones with a capacity owned by `13-performance.md`, and the live count is transitively bounded by the number of active abilities (`SLOTS_ACTIVE_MAX`, R-5.1) times the maximum zones a single ability definition may spawn (content-validated in `11-content-schemas.md`). Zone pool exhaustion releases nothing and drops the spawn with a counted profiling event, matching the R-18.17 pool-exhaustion policy. The exact capacity is `13-performance.md` §5.5's (Deferred item 3).

---

## 9. Status effects

This section is an **exact implementation echo** of the rulebook's decisions (R-8.*). Where the rulebook fixes a value, duration, stacking rule, or interaction, the code implements that and nothing else.

### Effect instance shape

```ts
type StatusKind = "Burn" | "Slow" | "Shock" | "Poison" | "Freeze" | "Vulnerability";

interface StatusInstance {
  id: number;                      // monotonic creation order (expiry/tick ordering, R-8.1)
  kind: StatusKind;
  stacks: number;                  // per-kind semantics in the rulebook table (R-8.3)
  sourceHandle: EntityHandle | null;
  sourceDamage: number;            // sourcePostMitDamage S, captured once (R-8.5)
  element: Element;
  remainingTicks: number;
  nextTickAt: number;              // for periodic kinds
  magnitude?: number;              // Slow magnitude, R-8.3/R-8.8
}
```

Each entity's container holds at most `STATUS_MAX_INSTANCES` concurrent instances across all kinds (R-8.1).

### Application path

1. **Eligibility** — no effect applies to a `DYING` or invulnerable entity (R-8.2). Boss `damageCapPerHit` clamping and phase i-frames are evaluated **before** status application; an instance capped to zero deals no damage and applies no status (R-8.11).
2. **Resist check** — the rulebook's per-effect semantics: Freeze checks the target's Freeze-immunity flag (§below); the player's stun duration (via boss/knockback abilities) is scaled by `statusResist` (R-3.11, R-8.9).
3. **Immunity window** — if the target is Freeze-immune, an incoming Freeze becomes Slow instead (R-8.6).
4. **Stacking resolution** — per the rulebook's stacking table (R-8.3 model + R-8.4 behavior): independent-instance kinds (Burn, Shock, Poison, Vulnerability) add a new instance and remove the oldest / least-remaining when at max; refresh kinds (Slow) replace magnitude or refresh duration; Freeze refreshes or downgrades.
5. **Emit** `StatusApplied` and mark the entity's stats/live-status reads dirty.

### Tick processing order within a sim tick

Within a tick, the status pass runs after `DamageSystem` (§3, Damage pipeline). Ordering inside the pass:

1. Diff and expire instances whose `remainingTicks ≤ 0`; expiry is evaluated **after** damage application each tick, in ascending instance creation order (R-8.1); each expiry emits `StatusExpired`.
2. For each live periodic instance whose `nextTickAt ≤ tick`, in ascending instance order: construct a damage instance with `critEligible = false` (R-6.3, R-8.2) and, for Poison, `bypassShield = true` (R-7.3); apply through the pipeline; advance `nextTickAt`.
3. Freeze-immunity flags granted by an expiry in step 1 are set immediately (R-8.6), so an application later in the same tick already sees them.

### Expiry and refresh semantics

- Independent-instance kinds expire individually when their own `remainingTicks` hit zero, freeing a container slot.
- Refresh kinds reset `remainingTicks` to base on re-application rather than adding an instance (Slow, Freeze).
- Freeze immunity is a **flag, not an instance** (R-8.6): it is set directly after a Freeze instance expires and cleared by its own timer; while set, incoming Freeze applies Slow instead.

### Stun and Freeze on enemies

Stun (R-8.9) is not a status instance: the target's container holds the tick the stun ends, and a new stun keeps the later end tick. A knockback ability rolls its `stunChance` once per unit it hits, from `STREAM_COMBAT`, in the hit order; a chance of 1 stuns without a draw, and a boss is immune (R-12.10). The duration is `STUN_BASE_DURATION_S`, unscaled, because R-8.9 scales it by `statusResist` for the player only.

An enemy that is stunned or carries a Freeze instance (R-8.3: "target cannot move or act") does not think or move, loses an attack wind-up in progress, and starts no attack. Its attack cooldown keeps ticking (`06` §5.4). An attack's active frame is not cancelled. The movement and attack systems read one predicate, `StatusContainer.isActionLocked`. Slow's movement factor (R-8.3) is not yet read by enemy movement. The stun end tick and the Freeze-Immunity end tick fold into the `R-16.5` hash with the status instances (`02` §7.4.1; `DECISIONS.md` D-454).

### Cleanse

`Cleanse` removes Burn, Poison, Slow, Shock, and Vulnerability instances (all ages, per the rulebook age gate) and **never** removes Freeze or Stun (R-8.10). Cleanse is applied only by explicit ability effects; there is no frequency cap in the MVP.

### DoT interaction with shields, crit, and DR

Exactly per the rulebook: status tick damage is subject to defender **DR and resistance** (pipeline stages 4–5) but **not** attacker pools or crit (R-8.2) — so DoT instances set `ignoresAttackerPools = true` and `critEligible = false`. Poison additionally **bypasses shields** (R-7.3), setting `bypassShield = true`, while other DoT types do not. Burn and Poison tick values derive from `sourceDamage`, the post-mitigation damage of the instance that applied the effect, captured once at application and never recomputed (R-8.5). Shock's damage-taken bonus and Vulnerability's bonus are evaluated live at pipeline sub-stage `5b` (R-8.7), with boss stacks halved (R-12.10).

---

## 10. Health, shields, death and cleanup

### Mutation entry points

All health/shield mutation goes through a small closed set of functions in `combat/health`. No system writes `health` or `shield` directly.

```ts
applyDamageInstance(inst: DamageInstance): void // the only damage path (§3, Damage pipeline)
applyHeal(target, amount): void                 // R-7.2, R-7.10
applyRegen(target, dt): void                    // R-7.2
grantShield(target, amount): void               // sets shield, capped to shieldMax
setInvulnerable(target, untilTick): void        // R-7.5
```

### Shield absorption

Within a single instance: `absorbed = min(shield, finalDamage)`, `shield -= absorbed`, remaining damage reaches health (R-7.3). **Shield overflow never carries between instances** (R-7.3). Damage-over-time bypasses shields (R-7.3); hazard ticks do **not** bypass shields (R-7.3). Shields do not regenerate unless a modifier states a rate.

### Invulnerability flag

An entity is invulnerable during player dash i-frames, upgrade-granted post-hit i-frames, spawn i-frames, and boss phase-transition i-frames (R-7.5, R-12.5). While invulnerable, an instance is **discarded before stage 1** and no events fire (R-7.5). Implementation: a per-entity `invulnerableUntilTick`; the DamageSystem checks it before touching the pipeline and releases the instance unused. Statuses also do not apply to invulnerable entities (R-8.2).

### Death sequencing (who is notified, in what order)

When `health ≤ 0` the tick in which it is first observed runs the R-5.14 step-4 ordering exactly:

1. `DamageDealt` (fires defender **on-damaged** triggers and vulnerability consumption where applicable).
2. attacker **on-hit** triggers.
3. status-effect applications from the instance.
4. if the defender reached 0 HP: `EntityDied` → attacker **on-kill** triggers → defender **on-death** effects (explosive detonation, death summons) → reward drops (R-9.3).

Death effects that themselves deal damage are queued to the **next tick**, never nested (R-5.14, R-18.6). The entity then enters `DYING` for `DEATH_DURATION_S` (R-7.6), during which it stops acting and is excluded from targeting and collision, and its collider is disabled. Player death additionally triggers the run-failure sequence with its own lockout (R-7.8), and a queued level-up is discarded if the player dies (R-18.7).

### Corpse / despawn policy

There are no persistent corpses; the `DYING` entity *is* the corpse and is pooled (R-7.7). Pooled entities reset every component through its declared `reset()`; generation increments on reclaim so no stale handle survives (R-16.7). Enemies beyond the cull distance despawn without reward (R-7.9).

### Cleanup ordering (mid-iteration safety)

`CleanupSystem` runs in **every** session state (R-14.3), which is why it can be the single place that performs structural removal:

1. Entities whose `DYING` window elapsed are unlinked and released to their pool; `EntityDespawned` is emitted (R-7.6).
2. Expired buff modifiers are removed (deferred time-based removal, §4, Stat and modifier model). Not built: `CleanupSystem` removes no modifiers; status instances expire in `StatusEffectSystem`.
3. Projectiles/zones marked `despawning` release.

**Iteration safety rule:** a system never structurally removes an entity from a store it is currently iterating. Death marks the entity `DYING` (a flag), which immediately excludes it from targeting and collision (R-7.6); the *structural* removal happens later, in `CleanupSystem`, against a deferred destroy list. This is what prevents a death mid-iteration from corrupting an in-progress system pass — the death is observable immediately (targeting and collision stop seeing the entity) but the store is not mutated until no pass is walking it.

---

## 11. Trigger system

Combat triggers are the hooks that let upgrades and content react to combat without editing pipeline stages. They are the only reactive mechanism; there is no second callback surface.

### Registration

Content registers handlers by `(triggerKind, ownerFilter)`:

```ts
type TriggerKind = "on_hit" | "on_kill" | "on_damaged" | "on_overkill" | "on_death";

interface TriggerRegistration {
  kind: TriggerKind;
  ownerSourceId: string;        // the upgrade/content record that owns the handler
  effectRef: EffectDefId;       // a data-driven effect (R-10.14)
}
```

Registrations live on the owning entity (the attacker for on-hit/on-kill, the defender for on-damaged/on-death/on-overkill) and are inserted at upgrade-application time with ascending id, so dispatch order is deterministic.

### Dispatch

Dispatch happens only at the R-5.14 step-4 boundary, in the fixed sub-order:

```
DamageDealt → defender on-damaged → attacker on-hit → status applications
  → (if HP == 0) EntityDied → attacker on-kill → defender on-death → drops
```

`on_overkill` fires when `overkill > 0` (R-6.9) at the same boundary as `on_hit`. `on_death` covers death effects (explosive detonation, death summons). Handlers within a kind dispatch in ascending registration id.

### Queue-not-recurse rule and depth guard

> Any damage a trigger handler produces is **enqueued onto the next tick's work queue**, never resolved inside the current instance (R-5.14, R-18.6).

The depth guard is therefore a **deferred queue of depth one**: a handler may only enqueue, never recurse, so the maximum causal chain resolved in a single tick is zero extra hops. The next tick drains the queue in FIFO/ascending-id order before the normal system pass. There is no numeric recursion-depth limit to tune because recursion is structurally impossible — an unbounded chain cannot form within one tick (R-18.6), and across ticks the chain is bounded by gameplay (targets die, cooldowns gate).

### Ordering guarantees

- Triggers fire in the fixed R-5.14 order above.
- Within a kind, handlers fire in ascending registration id.
- Queued work drains in enqueue order (deterministic because enqueue order is deterministic).
- No trigger may mutate an in-flight `DamageInstance` (§2, The DamageInstance object).

---

## 12. Combat events

This system emits the events below. **The event catalogue is owned by `02-simulation.md` (its §8.2); the events here conform to that file's catalogue.** Payloads are plain data, declared in `core/events`, and versioned (charter §2.4).

| Event | Emitted when | Payload | Rule |
|---|---|---|---|
| `DamageDealt` | after a damage instance resolves | `{ sourceHandle, targetHandle, amount, overkill, element, wasCrit, abilityId, tick }` | R-6.12 |
| `EntityDied` | defender health first reaches 0 | `{ handle, sourceHandle, tick }` | R-7.6, R-5.14 |
| `EntityDespawned` | end of the `DYING` window, on pool release | `{ handle, tick }` | R-7.6 |
| `StatusApplied` | a status instance is applied | `{ targetHandle, kind, stacks, sourceHandle, tick }` | R-8.2 |
| `StatusExpired` | a status instance expires | `{ targetHandle, kind, tick }` | R-8.2 |
| `BossDefeated` | a boss entity dies (emitted from the same death path) | `{ handle, tier: EnemyTier, tick }` | R-12.13 |

`DamageDealt` is the **only** damage signal UI, audio, and effects consume (R-6.12). The others support HUD/audio/VFX and the run statistics in `05-progression-meta.md`. No combat event carries per-frame bulk data; VFX/audio jitter uses `STREAM_COSMETIC`, which is excluded from the state hash (R-16.1).

---

## 13. Determinism checklist

Every place combat touches randomness or iteration order, and what makes it deterministic:

| Source | Where | Determinism mechanism |
|---|---|---|
| Crit roll | pipeline stage 3 | one draw from `STREAM_COMBAT` per eligible instance (R-6.3, R-16.1) |
| Projectile spread + jitter | ability fire | `STREAM_COMBAT`, ascending projectile index (R-5.10) |
| `random_valid` pick | targeting | index into the ascending-index candidate array (R-5.6) |
| Status proc rolls | status application | `STREAM_COMBAT` when content rolls; independent instances ordered by creation id (R-8.1) |
| Bottled Shock arc target | status apply | nearest by distance, lowest-index tie-break (R-5.6 style) |
| Entity iteration | every system | ascending entity-index order (R-2.11, R-16.4) |
| Spatial-hash candidate lists | targeting, collision | deduped and sorted by entity index before use (R-2.11, R-16.4) |
| AoE target order | AoE/zone pass | ascending target id; ticks in ascending tick index (R-5.12) |
| Trigger dispatch order | R-5.14 boundary | fixed sub-order; handlers by ascending registration id (R-5.14) |
| Damage queue drain | next tick | FIFO, enqueue order deterministic (R-18.6) |
| Modifier accumulation | stat assembly | modifiers in ascending id; fixed pool order; meta frozen at run start (R-15.9, R-18.15, R-16.4) |
| Float accumulation order | pipeline stages | fixed stage order and fixed addend order (R-6.10, R-16.4) |
| Status expiry/tick order | status pass | ascending instance creation id (R-8.1) |
| Pool recycling | all pools | generation-checked handles; deterministic free-list order (R-16.7) |

**Forbidden in combat code** (lint-enforced). **Three sources, per `R-16.3`:** `Math.random`, `Date.now`, `performance.now`. **Two further restrictions, per `R-16.4`:** `Map`/`Set` iteration for any sim-outcome-affecting decision, and any order-dependent fold not fixed above. `AGENTS.md` §4 states both bans.

---

## 14. Traceability

| Rule IDs | Implemented in section | Owning module/file (`sim/combat/…`) |
|---|---|---|
| R-2.7 | Collision (shapes) | `collision.ts` |
| R-2.8 | Collision (layers) | `collision.ts` |
| R-2.9 | Collision (authority) | `collision.ts`; player: `sim/player/kinematics` |
| R-2.10 | Targeting, Collision (grid) | `sim/spatial/spatial-hash.ts` |
| R-2.11 | Targeting, Collision, Determinism | `sim/spatial/spatial-hash.ts`; ascending index per store |
| R-3.10, R-3.11, R-3.12 | Stat model (`statusResist`), Status | `stats.ts`, `status.ts` |
| R-5.1 | Zones (cap derivation), Trigger | `content/abilities` |
| R-5.3, R-5.4, R-5.5 | Pipeline ordering guarantee | `sim/abilities/firing.ts` |
| R-5.6 | Targeting (seven strategies) | `targeting.ts` |
| R-5.7 | Targeting (range + LoS) | `targeting.ts` |
| R-5.8 | Projectile lifecycle | `projectiles.ts` |
| R-5.9 | Projectile lifecycle (lifetime) | `projectiles.ts` |
| R-5.10 | Projectile lifecycle (spread) | `sim/abilities/behaviors/projectile.ts` |
| R-5.11 | Projectile lifecycle, Collision (dedup) | `projectiles.ts`, `collision.ts` |
| R-5.12 | Zones, Pipeline ordering | `sim/systems/ability-zones.ts`, `damage-pipeline.ts` |
| R-5.13 | Areas and zones | `sim/systems/ability-zones.ts` |
| R-5.14 | Trigger system, Death sequencing | `triggers.ts`, `health.ts` |
| R-5.16 | Trigger (summons) | `summon-store.ts`, `sim/abilities/summon.ts` |
| R-5.17 | Stat model (cooldown state) | `sim/abilities/instance.ts` |
| R-6.1–R-6.12 | Damage pipeline, DamageInstance | `damage-pipeline.ts`, `damage-instance.ts` |
| R-7.1–R-7.10 | Health, shields, death | `health.ts`, `sim/systems/health-system.ts` |
| R-8.1–R-8.11 | Status effects | `status.ts` |
| R-10.7, R-10.11 | Stat model (recompute) | `stats.ts` |
| R-11.10, R-11.11 | Collision, Trigger (stagger) | `collision.ts`, `sim/ai/enemy-damage-reaction.ts` |
| R-12.5, R-12.10 | Invulnerability, Status (boss) | `health.ts`, `status.ts` |
| R-14.3 | Pipeline ordering guarantee, Cleanup | `sim/systems/registry.ts` |
| R-15.9, R-18.15 | Stat model (meta pool) | `stats.ts` |
| R-16.1–R-16.8 | Determinism checklist | all |
| R-18.1, R-18.13, R-18.17 | Collision dedup, Zones, pooling | `projectiles.ts`, `sim/systems/ability-zones.ts`, `sim/ecs/pools/` |

---

## 15. What this document does not own

- **Every number, formula, cap, and duration.** Owned by `01-core-rules.md`; cited here.
- **Sim loop, fixed timestep, ECS, entity ids, event catalogue, sim/render boundary.** Owned by `02-simulation.md`.
- **Ability records, upgrade records, rarity, evolution recipes, synergy tags.** Owned by `04-abilities-upgrades.md`; combat consumes their resolved stats and effect refs.
- **XP, level-up flow, Essence, permanent-upgrade economics.** Owned by `05-progression-meta.md` (combat only emits death/reward hooks).
- **Enemy archetype stats, AI behaviour modules, spawn budgets, elites, boss phases and attack scripts.** Owned by `06-enemies-bosses.md`; combat executes the attacks they author.
- **Regions, arenas, hazards placement, portals, stage state machine.** Owned by `07-world-stages.md`; combat consumes hazard definitions as damage sources.
- **HUD, damage numbers, screens, input map.** Owned by `08-ui-ux.md`; combat only consumes the `InputFrame` (R-14.6).
- **Rendering, VFX, camera, audio.** Owned by `09-presentation.md`; combat emits events they subscribe to.
- **Module map, barrel policy, boundary enforcement rules.** Owned by `10-modules.md`.
- **Content schemas and validation.** Owned by `11-content-schemas.md`; combat's `Zone`/`StatusInstance`/`StatModifier` shapes are implementation structures, not content schemas.
- **Save schema.** Owned by `12-save.md`; combat persists nothing.
- **Pool capacities, frame/entity budgets, degradation tiers.** Owned by `13-performance.md`.
- **Test lists and CI gates.** Owned by `14-testing.md`.

---

## 16. Classes in the damage pipeline (P4)

**Status:** designed for P4 (`15-roadmap.md` §13). Built in branch B3: §16.4 (bounce, returning, contagion). The rest is not built. Numbers are `01` §20–§22's.

### 16.1 New stat keys and where they sit

The five class stat keys (R-20.4) extend §4's modifier model without a new pool:

| Key | Pool it joins | Scope |
|---|---|---|
| `basicAttackDamagePct` | the R-6.2 percentage pool, step 2 | instances whose `abilityId` is the run's basic attack (R-20.6) |
| `areaDamagePct` | the R-6.2 percentage pool, step 2 | area-flagged instances: deliveries `aoe_burst`, `ground_zone`, `ground_line`, `aura`, and the leap landing (R-21.4) |
| `basicAttackSpeedPct` | not a damage pool | the basic attack's interval (R-20.4) |
| `skillCooldownPct` | not a damage pool | cooldown-trigger abilities and the ultimate (R-20.4) |
| `evadeChance` | not a damage pool | the evasion stage (§16.2) |

The area flag is a property of the delivery registry entry (`04` §15.2), never a `switch` on the
delivery kind (`AGENTS.md` §3). Class entries, tree and gear entries and weapon-type entries are all
run-start entries in these pools (R-20.3, R-22.8, R-23.3); the laboratory's meta term stays a
separate last factor (R-6.2's amendment, R-15.13).

### 16.2 The evasion stage

R-21.5 adds one stage before step 1, for the player as defender only: after the invulnerability
discard (R-7.5) and before any arithmetic. It applies to enemy attack and projectile instances and
never to status ticks or hazard ticks. On a successful roll the instance is discarded like an
invulnerable one, and `DamageEvaded` replaces `DamageDealt` (`02` §8.2), so no on-hit trigger, no
status and no shield change follow. The roll draws from `STREAM_COMBAT` only when `evadeChance > 0`.

### 16.3 Dash styles and the leap landing

The three dash styles (R-21.2) are movement, not combat, except the leap: its landing strike is one combat
instance per enemy hit, resolved on the leap's last tick in ascending target id (R-5.13, R-16.4),
with `abilityId` set to the class's dash-style id so `DamageDealt` consumers can name it. The landing strike
is crit-eligible and area-flagged; it applies no status. Blink and leap invulnerability windows are
R-7.5 windows.

### 16.4 Bounce, returning and contagion in the projectile and status models

- **Bounce** (R-21.6) extends §7's hit step: where a projectile would despawn on a unit hit and
  `bounceCount` remains, it retargets to the nearest living unit not in its own hit set, found
  through the projectile system's spatial-hash query (the targeting service's strategies resolve
  per ability slot, so none serves a projectile in flight).
- **Returning** (R-21.7) is a new motion factory in §7's family; the one-time hit-set clear at the
  turn is the only exception to R-18.1's once-per-instance rule, and it is scoped to that motion.
- **Contagion** (R-21.10) is an on-death effect of a status instance: §11's trigger ordering puts it
  in step 4 (defender on-death effects), one tick after the death like every follow-up (R-18.6).
  It runs at the start of `DamageSystem`, from the corpse's status container; no pending list holds
  it between ticks.

---

## Deferred (needs a decision)

1. **Tier at death time.** The `EntityDied` payload carries no `tier` (the event is owned by `02-simulation.md` §8.2); run statistics that need the tier (`05-progression-meta.md` `killsByTier`) read it from the entity's definition at death-handling time rather than from a field on the event.
2. **Damage-instance pool capacity.** Mechanism is fixed (pooled, never dropped); the capacity is a perf tunable. Minimal default: owned by `13-performance.md`, sized so overflow never occurs in the stress scene.
3. **Zone pool capacity.** Not specified by the rulebook; transitively bounded by active abilities × zones-per-ability. `[RESOLVED]` `13-performance.md` §5.5 sets it to the production zone store's capacity (`DECISIONS.md` D-480).
4. **Per-effect player status resistance.** R-3.11 makes `statusResist` affect only knockback and stun; whether the player gains resistance to Freeze, Shock, Burn, Poison, Vulnerability, or Slow is a `03-combat.md` decision per the rulebook's deferred list. Minimal default: no per-effect player resistance (the rulebook's stated MVP choice), revisit if player-survivability tuning needs it.
5. **LoS raycast source.** R-5.7 specifies an origin→capsule-centre ray against `LAYER_WORLD` but not whether it is a Rapier raycast or a custom AABB ray test. Minimal default: reuse the static-geometry coarse grid from §6, Collision ("Broad phase") for a custom ray, so LoS does not depend on Rapier.
6. **Summon entity ownership.** R-5.16 gives summons `LAYER_ENEMY` faction = player-owned with their own ability; whether summon abilities run through the same `AbilitySystem` pass or a separate pass is an ordering detail. Minimal default: same pass, ascending index, so no new system is introduced.
7. **`on_overkill` trigger consumption semantics.** R-6.9 defines overkill and records it; whether multiple `on_overkill` handlers all fire or only the first is unspecified. Minimal default: all registered handlers fire, in registration-id order.
8. **Knockback application point.** R-3.12 defines the knockback model but not which pipeline stage applies it. Minimal default: applied after sub-stage `5b` as a resolved side-effect recorded on the instance, executed at the R-5.14 boundary with on-hit triggers.
9. **[RESOLVED] `R-6.9`'s overkill uses health damage, not pre-shield damage.** `R-7.3` has shields absorb before health, so `R-6.9` defines `Overkill = max(0, healthDamage − healthBefore)` with `healthDamage = finalDamage − absorbed`; for `absorbed = 0` it reduces to `max(0, finalDamage − healthBefore)`. The worked example's `127.606 − 100 = 27.606` follows from it.
