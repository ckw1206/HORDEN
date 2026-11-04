/**
 * `sim/boss/boss-target-damage` — **the bridge that lets a boss's resolved damage
 * reach the encounter's FSM** (`R-12.1`, `R-12.2`, `R-12.10`, `R-8.11`;
 * M7.5 Job 1's second, independent stop).
 *
 * **The defect this closes, measured.** `R-12.2` says *"HP ≤ 0 enters DEAD"*, and
 * `stage-system.ts`'s `gateBossDefeated` — the function that opens the gate —
 * reads `encounter.fsm.state === "DEAD" || encounter.fsm.health <= 0`. Before
 * this module, `fsm.health` had **three readers in `src/sim/` and no writer**:
 *
 * ```
 * $ grep -rn "fsm\.health" src/sim/ --include=*.ts | grep -v "\.test\."
 * src/sim/boss/boss-system.ts:431   if (fsm.state === "DEAD" || fsm.health <= 0) {   <- read
 * src/sim/boss/boss-store.ts:236    health: (encounter) => encounter.fsm.health,     <- read
 * src/sim/systems/stage-system.ts:357  ... encounter.fsm.health <= 0) return true;   <- read
 * ```
 *
 * `DamageSystem` had **zero** boss awareness (`grep -n "boss" damage-system.ts` →
 * empty). The measured consequence (`docs/evidence/M7.5/JOB1-BOSS-MATERIALISATION.md`
 * §2.3): the boss's `Health` **row** drained `6844.375 → 2500.375` over 24,000
 * ticks while `fsm.health` did not move one ULP, so `gateBossDefeated` could never
 * return true and the run looped in `GATE_ENCOUNTER` forever.
 *
 * `boss-fsm.ts:121-122` states the intended direction of the write in the field's
 * own docstring: *"Current HP (`R-7.1`). The FSM reads it; **the damage pipeline
 * writes it**."* This module is that writer.
 *
 * ---
 *
 * ## What this module does, and what it deliberately does **not** do
 *
 * `boss-damage-rules.ts`'s own header is the spec, and it says: *"**This module
 * reuses M2's pipeline; it does not re-derive damage.** … So this module's job is
 * **not** to clamp anything itself — it is to (a) decide whether a status may land
 * at all, (b) halve the two incoming-damage bonuses before they reach the
 * pipeline's `5b`, and (c) expose the cap that the pipeline's `5c` reads.
 * **Writing a second clamp here would be a second damage path, which `03` §2
 * forbids.**"*
 *
 * So this bridge **runs no arithmetic of its own on the damage value**. It does
 * exactly three things, in the two positions the pipeline's own contract names:
 *
 * | When | What | Rule |
 * |---|---|---|
 * | **before step 1** | if the FSM state is an i-frame window, mark the instance discarded — no damage, no status | `R-8.11`, `R-12.5`, `R-7.5` |
 * | **before step 5c/5b** | write `bossDamageProfile`'s cap and boss-halved stack counts onto the instance, so the pipeline's own `5c`/`5b` evaluate them | `R-12.10`, `R-6.13` |
 * | **after step 7** | subtract the pipeline's own `healthDamage` from `fsm.health`, floored at `0` | `R-12.2` |
 *
 * The `R-6.13` stages stay exactly where they are: `step 5 → 5f → 5c → 5b → step
 * 6`. Nothing here clamps, floors or amplifies; `damageCapPerHitFor`'s returned
 * value is written **verbatim** onto the instance, and the pipeline's own
 * `instance.damageCapPerHit === 0 ? d5f : Math.min(d5f, cap)` does the rest. A
 * `0` cap is therefore **uncapped** (`R-12.10`, `01` line 316), never a lock of
 * zero — the lock is the `R-8.11` predicate on the line above, driven by the
 * phase i-frame state, exactly as `boss-damage-rules.ts`'s two-row table states.
 *
 * ## Why the FSM lock is checked here rather than left to the health record
 *
 * `R-7.5`: *"While invulnerable, an instance is discarded before step 1 and no
 * events fire"*, and `R-8.11` adds that a locked instance applies no status. The
 * `Health` **row** carries its own entity i-frame clock (`isInvulnerable(record,
 * tick)` — the player-dash and post-hit windows), but a boss's invulnerability is
 * a **phase** property: `DORMANT`, `INTRO` and `PHASE_TRANSITION` are i-frame
 * windows that leave the health row untouched. `boss-fsm.ts`'s `isInvulnerable`
 * is that rule's single implementation and `boss-damage-rules.ts`'s
 * `isDamageLocked` is its named `R-8.11` predicate, so this checks the **boss's**
 * state through the sanctioned function rather than inferring a lock from the row.
 *
 * ## Determinism and allocation (`AGENTS.md` §4)
 *
 * The module is reached from `DamageSystem`'s queue drain — a hot path — and it
 * allocates **at most one small object per resolved instance, and only when that
 * instance's target is a live boss in a damageable state**. Stated precisely,
 * because "allocates nothing" would be false:
 *
 * - the `R-8.11`-locked path allocates **nothing** (the predicate is checked
 *   first, before any rule accessor is called) — that is the common path during
 *   `INTRO` and `PHASE_TRANSITION`;
 * - the non-locked path calls `applyBossHalving`, whose return object is one
 *   allocation. It is kept rather than inlined because inlining `× BOSS_DEBUFF_MULT`
 *   would be a second declaration of `R-12.10`'s arithmetic, which
 *   `boss-damage-rules.ts`'s header forbids. See `applyBossDamagePolicy`'s note.
 *
 * Either way the cost is bounded by the number of *boss* instances resolved in a
 * tick, not by the number of instances in the queue: every non-boss target takes
 * neither branch. No clock, no RNG, no iteration order, no `Array.sort`; the health
 * write is a plain field assignment.
 *
 * The profile is built from the boss record's own `damageCapPerHit` and the
 * **live** status stack counts, so the halving `R-12.10` mandates reaches the
 * pipeline's `5b` through `applyBossHalving` — the representation change that
 * module documents — and not through a second copy of `1 + pct × stacks`.
 */

import type { BossFsmState } from "./boss-fsm";
import { applyBossHalving, damageCapPerHitFor, isDamageLocked } from "./boss-damage-rules";

/**
 * The slice of a `DamageInstance` this bridge reads and writes. Declared
 * structurally so the bridge depends on no combat module and cannot be tempted to
 * re-run a pipeline stage (`AGENTS.md` §3: one file, one job).
 */
export interface BossTargetInstance {
  /** `R-12.10` sub-stage `5c`'s cap. `0` = uncapped. Written by this bridge. */
  damageCapPerHit: number;
  /** `R-8.7`'s stack count the pipeline's `5b` reads. Written boss-halved. */
  shockStacks: number;
  /** `R-8.7`'s stack count the pipeline's `5b` reads. Written boss-halved. */
  vulnStacks: number;
  /** Terminal marker; set when the `R-8.11` lock discards the instance. */
  applied: boolean;
  /** The pipeline output the FSM's health is reduced by (`R-6.9`'s health damage). */
  finalDamage: number;
  /** `finalDamage − absorbed` — the damage that actually reached health. */
  healthDamage: number;
}

/**
 * The slice of a `BossEncounter` this bridge reads and writes: the FSM whose
 * `health` is the boss's authoritative HP (`R-7.1`, `boss-fsm.ts:121`).
 *
 * **Structural, and deliberately a supertype of `BossEncounter`.** A real
 * `BossEncounter` satisfies this with no cast — its `fsm` is a `BossFsmState` and
 * its `def` is a `BossDef` carrying `damageCapPerHit` — so `DamageSystem` passes
 * the encounter straight through. Declaring only the two members used keeps the
 * bridge from reaching anything it has no business touching (`AGENTS.md` §3).
 */
export interface BossTargetEncounter {
  /** The `R-12.2` FSM state. Its `health` is what `gateBossDefeated` reads. */
  readonly fsm: BossFsmState;
  /** `R-12.10`'s per-hit cap, read from the boss record. `0` = uncapped. */
  readonly def: { readonly damageCapPerHit: number };
}

/**
 * `R-12.10` / `R-8.11` — apply the boss's own damage policy to one instance
 * **before the pipeline runs it**, through `boss-damage-rules`' own accessors.
 *
 * Two outcomes:
 *
 * - **Locked** (the FSM is in `DORMANT`, `INTRO` or `PHASE_TRANSITION`): the
 *   instance is marked `applied` with `finalDamage = 0` and `healthDamage = 0`,
 *   and the caller must run **no stage and emit no event** — `R-7.5`'s
 *   *"discarded before step 1 and no events fire"*. This is the `R-8.11` path,
 *   and it is why a locked instance also applies no status: it never runs.
 * - **Not locked**: the instance receives the boss's cap **verbatim** and the
 *   boss-halved Shock/Vulnerability stack counts, so the pipeline's existing `5c`
 *   and `5b` evaluate `R-12.10` with no second implementation of either.
 *
 * @returns whether the instance was discarded (the caller must not run it).
 */
export function applyBossDamagePolicy(
  encounter: BossTargetEncounter,
  instance: BossTargetInstance,
  liveShockStacks: number,
  liveVulnStacks: number,
): boolean {
  // `R-8.11` first, and on its own predicate: the lock is the phase i-frame
  // window (`R-12.5`), never the cap (`R-12.10`). Checked before any rule
  // accessor runs, so the locked path — the common one during `INTRO` —
  // allocates nothing at all.
  if (isDamageLocked(encounter.fsm.state)) {
    // R-7.5/R-8.11: discarded before step 1. Zeroing here is not a clamp — the
    // instance never enters the pipeline, so no stage can produce a value.
    instance.applied = true;
    instance.finalDamage = 0;
    instance.healthDamage = 0;
    return true;
  }

  // `R-12.10`: the cap goes on verbatim (`0` stays `0` = uncapped) and the stack
  // counts go on boss-halved. `damageCapPerHitFor` and `applyBossHalving` are
  // `boss-damage-rules`' own accessors, called directly here rather than through
  // `bossDamageProfile` — that gathered profile is a **test- and diagnostic-facing
  // convenience** returning a fresh object, and skipping it halves what this
  // function allocates.
  //
  // **The remaining allocation is `applyBossHalving`'s return object, and it is
  // deliberate.** Halving the stacks inline (`× BOSS_DEBUFF_MULT`) would remove it
  // and would also be a **second declaration of `R-12.10`'s arithmetic** — the
  // duplication `boss-damage-rules.ts`'s header exists to prevent. One small
  // object per *boss* instance resolved per tick (not per instance resolved) is the
  // cheaper error. See the module header's allocation note.
  instance.damageCapPerHit = damageCapPerHitFor(encounter.def.damageCapPerHit);
  const halved = applyBossHalving("boss", liveShockStacks, liveVulnStacks);
  instance.shockStacks = halved.shockStacks;
  instance.vulnStacks = halved.vulnStacks;
  return false;
}

/**
 * `R-12.1` / `R-12.2` — record a resolved instance's health damage on the boss's
 * authoritative HP, so `R-12.2`'s *"HP ≤ 0 enters DEAD"* becomes reachable and
 * `gateBossDefeated` can fire.
 *
 * **The value written is the pipeline's, not a second computation.**
 * `instance.healthDamage` is `finalDamage − absorbed` — step 6's own split
 * (`R-7.3`), which `R-6.9` defines as *"the damage that actually reaches health"*.
 * This function subtracts exactly that, so the FSM's health and the `Health`
 * row's health move by the same amount on the same tick and cannot disagree.
 *
 * The floor at `0` mirrors `applyDamageInstance`'s own (`damage-system.ts:57`):
 * a boss's HP is a health value, and `R-7.1` requires every health value `≥ 0`.
 * `fsm.health ≤ 0` is exactly what `R-12.2` and `gateBossDefeated` test, so the
 * floor is what makes the DEAD transition a value the FSM can reach rather than a
 * negative number it would have to interpret.
 *
 * @returns the boss's health after the write, for a caller or a test to observe.
 */
export function recordBossDamage(
  encounter: BossTargetEncounter,
  instance: BossTargetInstance,
): number {
  const next = encounter.fsm.health - instance.healthDamage;
  encounter.fsm.health = next < 0 ? 0 : next;
  return encounter.fsm.health;
}
