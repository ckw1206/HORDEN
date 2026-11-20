/**
 * `sim/hash/store-row-coverage` — the compile-time guard that a **declared store
 * row type** cannot gain a field without a `=hashed` decision.
 *
 * **The hole.** `HASHED_FIELDS` (`02` §7.4.1's transcription) is a hand-written
 * list of field **names** per store, and `foldStore` reads the row by those names.
 * A field added to a store's row type is invisible to that list: the fold ignores
 * it and the `satisfies Record<StoreName, …>` guard does not see it (it polices
 * the *store* set, not a row's fields). This is the same class as the
 * `StatModifier` blind spot — a record folded by a hand-written field list.
 *
 * **The guard.** For each store whose row type is declared, the union of
 * `HASHED_FIELDS[store]` and its explicit {@link STORE_ROW_EXCLUSIONS} must cover
 * every key of the row type. A key in neither is a compile error (`never` does
 * not satisfy the conditional), so adding a field to `HealthRow` or `SummonRow`
 * forces a decision: classify it hashed in `02` §7.4.1's transcription, or record
 * why it is excluded. The pattern is `satisfies`-driven: make the omission a
 * type error.
 *
 * **Why exclusions are design-cited, not free choices.** The design owns the
 * `=hashed` list (`02` §7.4.1, `AGENTS.md` §1); an exclusion here must name the
 * rule that says the field is not folded, so a future reader sees a decision, not
 * an omission.
 */

import type { HealthRow, SummonRow, PlayerRow, TransformRow, VelocityRow } from "@/sim/combat";
import { HASHED_FIELDS } from "./hashed-fields";

/**
 * Fields of a declared store row that are deliberately **not** hashed, with the
 * design reason. A store row whose fields are all hashed needs no entry.
 */
export const STORE_ROW_EXCLUSIONS = {
  Summon: {
    lifetimeRemainingTicks:
      "02 §7.4.1 marks Summon =hashed for ownerHandle/purpose only. The R-5.16 " +
      "lifetime is lifecycle state whose long-term home is the Lifetime store " +
      "(02 §4.4 line 248), which is not built yet; it rides on the row but is not " +
      "folded, per the design.",
  },
  // `Transform`. Five of the nine columns are deliberately not
  // folded, each with the rule that excludes it.
  //
  // The `R-2.12` interpolation buffers: `02` §7.4.1 states the reason itself —
  // *"`prevPos`/`prevRotY` are interpolation-only (R-2.12)"* — and the fold's own
  // doc repeats it. They exist so a snapshot can carry enough for the renderer to
  // interpolate; they never feed a future tick.
  //
  // `facingX`/`facingZ`: the `R-11.7` intent facing the AI mirrors onto the row
  // "for the renderer's read-only snapshot" (`enemy-movement-system.ts`).
  // The authoritative state is `EnemyAiRecord.intent.facing`, which the sim owns
  // and the fold already reaches; folding the mirror as well would hash the same
  // state twice and would make the digest depend on a rendering convenience.
  Transform: {
    facingX:
      "R-11.7 intent facing mirrored onto the row for the renderer; the sim's own " +
      "EnemyAiRecord.intent.facing is the state that changes a future tick.",
    facingZ:
      "R-11.7 intent facing mirrored onto the row for the renderer; the sim's own " +
      "EnemyAiRecord.intent.facing is the state that changes a future tick.",
    prevX: "02 §7.4.1: Transform.prevPos is interpolation-only (R-2.12), not =hashed.",
    prevZ: "02 §7.4.1: Transform.prevPos is interpolation-only (R-2.12), not =hashed.",
    prevRotY: "02 §7.4.1: Transform.prevRotY is interpolation-only (R-2.12), not =hashed.",
  },
} as const;

/**
 * The keys of `Row` that are neither in `HashedUnion` nor in `ExclusionKeys` —
 * `never` when the row is fully classified.
 */
type UncoveredKeys<Row, HashedUnion extends string, ExclusionKeys extends string> = Exclude<
  keyof Row,
  HashedUnion | ExclusionKeys
>;

/**
 * A compile-time assertion that `Row`'s fields are all classified. It resolves to
 * `true` only while `Row` has no uncovered key; add a field and it resolves to
 * `boolean`/`never`, so the initialiser no longer type-checks.
 */
type RowFullyClassified<Row, HashedUnion extends string, ExclusionKeys extends string> =
  UncoveredKeys<Row, HashedUnion, ExclusionKeys> extends never ? true : never;

type HealthHashed = (typeof HASHED_FIELDS)["Health"][number];
type SummonHashed = (typeof HASHED_FIELDS)["Summon"][number];
type SummonExcluded = keyof (typeof STORE_ROW_EXCLUSIONS)["Summon"];
type PlayerHashed = (typeof HASHED_FIELDS)["Player"][number];
type TransformHashed = (typeof HASHED_FIELDS)["Transform"][number];
type TransformExcluded = keyof (typeof STORE_ROW_EXCLUSIONS)["Transform"];

/**
 * `Health`'s row is fully hashed (`02` §7.4.1: "all fields"). Exported so the
 * assertion is a consumed binding. `true` only while `HealthRow` matches the
 * transcription.
 */
export const HEALTH_ROW_FULLY_HASHED: RowFullyClassified<HealthRow, HealthHashed, never> = true;

/**
 * `Summon`'s row is covered by `ownerHandle`/`purpose` (hashed) plus the
 * explicitly-excluded `lifetimeRemainingTicks`. Exported for the same reason.
 */
export const SUMMON_ROW_FULLY_CLASSIFIED: RowFullyClassified<
  SummonRow,
  SummonHashed,
  SummonExcluded
> = true;

/**
 * `Player`'s row is fully hashed. `02` §4.4 declares the row as
 * `(controllerState, dashTicksLeft, dashDirX, dashDirZ, dashCharges, dashRechargeTicks, coyoteTicks, jumpBufferTicks, stunTicksLeft, stunImmunityTicksLeft)` and §7.4.1 lists exactly those
 * fields as `=hashed` ("Player controller/dash state" — *"this is the state that,
 * if it diverged, would change a future tick"*). No exclusion is needed, and
 * adding a column without classifying it is a compile error here.
 */
export const PLAYER_ROW_FULLY_HASHED: RowFullyClassified<PlayerRow, PlayerHashed, never> = true;

/**
 * `Transform`'s row is covered by `x`/`y`/`z`/`rotY` (hashed)
 * plus the three explicitly-excluded `R-2.12` interpolation buffers
 * (`prevX`/`prevZ`/`prevRotY`) and the two `R-11.7` facing mirrors. `02` §7.4.1
 * marks the store `=hashed` for `pos`/`rotY`; `pos` is a 3-vector and the `R-16.5`
 * fold **throws on a nested object field**, so the manifest names its sub-fields
 * rather than carrying one `pos` column — the design's own classification, not one
 * invented here. `02` §7.4.1 records that.
 *
 * Adding a seventh column without classifying it is a compile error at this
 * initialiser — the same guard `HEALTH_ROW_FULLY_HASHED` and
 * `PLAYER_ROW_FULLY_HASHED` provide.
 */
export const TRANSFORM_ROW_FULLY_CLASSIFIED: RowFullyClassified<
  TransformRow,
  TransformHashed,
  TransformExcluded
> = true;

type VelocityHashed = (typeof HASHED_FIELDS)["Velocity"][number];

/**
 * `Velocity`'s row is fully hashed: `02` §7.4.1 marks the whole store `=hashed`
 * ("Integrated into `Transform` on the next tick"), so no exclusion is needed and
 * a fifth column without classification is a compile error here.
 */
export const VELOCITY_ROW_FULLY_HASHED: RowFullyClassified<VelocityRow, VelocityHashed, never> =
  true;
