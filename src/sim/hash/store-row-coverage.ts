/**
 * `sim/hash/store-row-coverage` — the compile-time guard that a **declared store
 * row type** cannot gain a field without a `=hashed` decision (task 55, Fix 2).
 *
 * **The hole.** `HASHED_FIELDS` (`02` §7.4.1's transcription) is a hand-written
 * list of field **names** per store, and `foldStore` reads the row by those names.
 * A field added to a store's row type is invisible to that list: the fold ignores
 * it and the `satisfies Record<StoreName, …>` guard does not see it (it polices
 * the *store* set, not a row's fields). This is the same class as the
 * `StatModifier` blind spot Fix 2 closes — a record folded by a hand-written
 * field list.
 *
 * **The guard.** For each store whose row type is declared, the union of
 * `HASHED_FIELDS[store]` and its explicit {@link STORE_ROW_EXCLUSIONS} must cover
 * every key of the row type. A key in neither is a compile error (`never` does
 * not satisfy the conditional), so adding a field to `HealthRow` or `SummonRow`
 * forces a decision: classify it hashed in `02` §7.4.1's transcription, or record
 * why it is excluded. The pattern is T49's `satisfies`-driven "make the omission a
 * type error".
 *
 * **Why exclusions are design-cited, not free choices.** The design owns the
 * `=hashed` list (`02` §7.4.1, `AGENTS.md` §1); an exclusion here must name the
 * rule that says the field is not folded, so a future reader sees a decision, not
 * an omission.
 */

import type { HealthRow, SummonRow, PlayerRow } from "@/sim/combat";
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
 * M6-CAPABILITY: `Player`'s row is fully hashed. `02` §4.4 declares the row as
 * `(controllerState, dashState, coyote, buffer)` and §7.4.1 lists exactly those
 * four as `=hashed` ("Player controller/dash state" — *"this is the state that,
 * if it diverged, would change a future tick"*). No exclusion is needed, and
 * adding a fifth column without classifying it is a compile error here.
 */
export const PLAYER_ROW_FULLY_HASHED: RowFullyClassified<PlayerRow, PlayerHashed, never> = true;
