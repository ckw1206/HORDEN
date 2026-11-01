/**
 * `content/hazards/types` — the `HazardDef` content record and its nested shapes
 * (`07` §6.1, `11` §5.13, `10` §3.2's `content/hazards` row, L1).
 *
 * **Owner, and the one conflict that had to be adjudicated.** `10` §3.2 assigns
 * this module `HazardDef` and `HAZARD_KINDS` with spec `07` §6, so `07` §6.1 is
 * the shape's owner. `11` §5.13 declares a **different** `HazardDef`: it carries
 * `kind: "damage_zone" | "slow_field" | "moving_hazard" | "collapsing_ground"`,
 * a `shape` field, a `placement` field and a `statusApplied` field, whereas `07`
 * §6.1 carries `kind: "lava" | "spikes"`, an inline `aabb`, an `element` and a
 * `telegraph` block.
 *
 * Per `AGENTS.md` §1 the **owner wins and the consumer conforms**: `10` §3.2 names
 * `07` as this record's spec, so **`07` §6.1's shape is transcribed here** and
 * `11` §5.13 is the consumer that conforms. This is not a preference — it is the
 * documented resolution order for a shared artifact, and the same one
 * `content/bosses/types.ts` applied to `06` §9.1 vs `11` §5.9.
 *
 * The mismatch is **reported to the coordinator as a design-doc amendment**, not
 * silently papered over: `11` §5.13's four `kind` members name hazard
 * *behaviours* (a slow field, a moving hazard) that the MVP does not ship and
 * that `R-2.6` does not grant, while `07` §6.1's two members are the two MVP
 * hazards `R-2.6` actually fixes. Reconciling the two sections is a
 * `11`-owned edit. What this file does in the meantime is hold the union to the
 * MVP's real membership and cite both sections at the field.
 *
 * **Numbers live in `01`, cited by ID** (`AGENTS.md` §1). `tickDamage` and
 * `tickIntervalS` are authored into each record from `./constants`, which names
 * the rule that owns them; `07` §6.1 writes them as *"cites
 * `HAZARD_*_TICK_DAMAGE` (R-2.6)"* and the records here do exactly that.
 *
 * **Units** follow `11` §4.3: `_s` seconds, `_m` metres. All `Vec3`/`Bounds`
 * distances are metres (`R-2.1`). No field stores ticks (`R-1.1`).
 *
 * This module is declarations only — no record, no catalogue, no validator. The
 * load-time validator lives in `./validate`; the records live in the sibling
 * `lava-patch.ts` and `spike-cluster.ts`.
 */

import type { Element } from "@/core/content-enums";

/**
 * The **MVP hazard kind** union (`R-2.6`, `07` §6.2).
 *
 * `R-2.6` fixes exactly two MVP hazards — `lava` (Fire) and `spikes` (Physical) —
 * so this union has exactly two members. `10` §3.2 names `HAZARD_KINDS` one of
 * this module's public exports and `10` §8's R10 row makes it the dispatch key
 * `sim/world/hazards/registry.ts` will be keyed on, so the union is the
 * vocabulary the registry's `Record<HazardKind, …>` is total over.
 *
 * **Membership is the rulebook's, not `11` §5.13's.** See this file's header: the
 * four behavioural members `11` §5.13 lists are not MVP hazards and `R-2.6`
 * grants none of them. Declaring them here would create registry arms for
 * behaviours no rule defines — the placeholder scaffolding `AGENTS.md` §5
 * forbids — so they are excluded and the divergence reported.
 *
 * **Append-only** (`15` §5): a future hazard appends a member here plus one
 * registry line in `sim/world/hazards/registry.ts`, and never edits an existing
 * hazard's record (`10` §7.7's add-a-hazard recipe).
 */
export type HazardKind = "lava" | "spikes";

/**
 * The hazard kinds as a runtime list, in the order `07` §6.2's table lists them.
 *
 * This is the enumerable form a test iterates to prove the hazard registry is
 * total over every declared kind (a missing arm is a compile error via
 * `Record<HazardKind, …>`; this list is what proves the record and the union
 * agree). Declaration order here is **not** a gameplay order — nothing selects a
 * hazard by walking this list.
 */
export const HAZARD_KINDS: readonly HazardKind[] = ["lava", "spikes"];

/**
 * `07` §2.4 — an axis-aligned box in metres with a vertical extent.
 *
 * `07` §5.2 fixes the sim's static-geometry primitive as a **vertical AABB**
 * (`R-2.7`), and hazards are evaluated as AABB overlap against every unit whose
 * capsule intersects them (`07` §6.3). The shape is declared with explicit
 * `minY`/`maxY` rather than a centre plus half-extents because `R-2.7`'s
 * primitive is a min/max box and the region JSON is the gameplay authority for
 * those six numbers.
 */
export interface HazardBounds {
  /** Minimum X, in metres. */
  readonly minX: number;
  /** Maximum X, in metres. */
  readonly maxX: number;
  /** Minimum Y, in metres. */
  readonly minY: number;
  /** Maximum Y, in metres. */
  readonly maxY: number;
  /** Minimum Z, in metres. */
  readonly minZ: number;
  /** Maximum Z, in metres. */
  readonly maxZ: number;
}

/**
 * `07` §6.1's `telegraph` block — the presentation half of a hazard.
 *
 * **Presentation-only, and deliberately so.** `07` §2.3's authority split marks
 * every field here as read by `render` and ignored by `sim`, which is what lets a
 * VFX colour change without invalidating a replay hash (`R-16.5`). The one field
 * with a gameplay consequence is `windupS`: `07` §6.2 makes it *0 for persistent
 * hazards* and *> 0 for boss hazards*, and the validator holds the two MVP
 * persistent hazards to 0.
 */
export interface HazardTelegraphDef {
  /** `07` §6.1 — the decal colour, presentation-only. */
  readonly decalColorHex: string;
  /**
   * `07` §6.1 — the hazard's own visual pulse cadence in seconds. Marked
   * *"presentation-only; the hazard's own visual cadence"* by the owner, so it is
   * not a tick number and is never converted with `secondsToTicks`.
   */
  readonly pulsePeriodS: number;
  /**
   * `07` §6.1 — warning time before the hazard's first tick, in seconds.
   * `07` §6.2: **0 for the MVP's persistent hazards**, because *"both MVP hazards
   * are persistent ground zones with no windup"*; non-zero only for boss-created
   * hazards (`R-12.8`'s `slamZone`), which are `06`'s records, not these.
   */
  readonly windupS: number;
  /** `07` §6.1 — the VFX prefab key, presentation-only. */
  readonly vfxId: string;
  /** `07` §6.1 — the audio cue key, presentation-only. */
  readonly audioCueId: string;
}

/**
 * One authored environmental hazard (`07` §6.1, `R-2.6`).
 *
 * A hazard is **data with no logic**: `R-13.8` requires that *"Hazard placement
 * is data (`ArenaDef.hazards`); no region-specific hazard logic exists in
 * systems"*, so the per-kind behaviour lives in a `sim/world/hazards/<kind>.ts`
 * tick module selected by `kind`, and this record carries only the authored
 * volume and numbers.
 *
 * `07` §6.1 declares `movementEffect?` as reserved-and-unused; `07` §Deferred
 * item 6 holds it open until a rule grants a movement hazard. It is **omitted**
 * here rather than declared as an unused optional field, because
 * `AGENTS.md` §5 forbids shipping a surface that appears to work but does not —
 * and `07` §6.2 states plainly that *"No hazard saps movement in the MVP because
 * no rule grants one"*.
 */
export interface HazardDef {
  /** The record's id — `hazard_` prefixed, `snake_case` (`11` §4.1). */
  readonly id: string;
  /** Human-readable name, presentation-only. */
  readonly displayName: string;
  /**
   * The map this hazard is authored for. `11` §5.13's *Must resolve* clause holds
   * that *"a hazard referenced by a region must have a `mapId` equal to that
   * region's map"*, so the field is what scopes a hazard to `map_verdant_wilds`
   * rather than leaving it global.
   */
  readonly mapId: string;
  /** The MVP hazard kind (`R-2.6`); the dispatch key of the tick registry. */
  readonly kind: HazardKind;
  /** The hazard's authored volume in metres (`R-2.7`'s AABB primitive). */
  readonly aabb: HazardBounds;
  /**
   * Damage applied on each tick. Cites `HAZARD_<KIND>_TICK_DAMAGE` (`R-2.6`);
   * the value comes from `./constants`, never a literal in a record.
   */
  readonly tickDamage: number;
  /**
   * The tick cadence in seconds. Cites `HAZARD_<KIND>_TICK_INTERVAL_S` (`R-2.6`);
   * converted to ticks at load (`R-1.1`, `07` §6.5).
   */
  readonly tickIntervalS: number;
  /**
   * The damage element (`R-2.6`: `lava` is Fire, `spikes` is Physical). Carried
   * onto the damage instance so defender elemental resistance (`R-6.5`) applies
   * and `DamageDealt` is well-formed (`07` §6.4).
   */
  readonly element: Element;
  /**
   * Which factions the hazard damages. `07` §6.3: a hazard tick applies to
   * *"every damageable unit whose capsule intersects the hazard AABB, on both
   * factions"*, so both MVP hazards author `"both"`.
   */
  readonly appliesTo: "player" | "enemy" | "both";
  /** The presentation-only telegraph block (`07` §6.1). */
  readonly telegraph: HazardTelegraphDef;
}
