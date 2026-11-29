/**
 * `content/enemies/elites/types` — the `EliteDef` record (`06` §6.1, `R-11.20`).
 *
 * **Why this type is declared here and not in `../types.ts`.** `content/enemies`
 * (`10` §3.1) owns *both* `EnemyDef` and `EliteDef`, and
 * `../index.ts` says the elite records live *"under `content/enemies/elites/`"*.
 * `../types.ts` declares `EnemyDef` and its nested
 * shapes and has its own owner, so appending `EliteDef` there would widen
 * that file's job. `06` §6.1 is the
 * owning design section for `EliteDef`, and `10` §7.3's worked example gives the
 * elite records their own directory and `index.ts`; declaring the record's type
 * beside the records it types is the smallest reversible option (`AGENTS.md` §8)
 * and keeps one writer per file.
 *
 * **Provenance.** Transcribed from `06` §6.1's `EliteDef` interface. The two
 * numeric fields are **not** restated: `statMultiplier` for a promotion carrier
 * is `ELITE_STAT_MULT` and `freezeImmunityS` is `FREEZE_IMMUNITY_ELITE_S`, both
 * `R-11.18`'s, read by the record from their single declaration site. A fixed
 * elite such as `elite_stormshell` carries **absolute** stats instead, which
 * `01` explicitly makes content-owned (*"absolute values in its record's
 * `baseStatOverride`, then scaled by `D` (R-11.6)"*) — a value that appears only
 * in a record is that value's definition site, not a restatement (`AGENTS.md`
 * §1).
 */

import type { EnemyDefId } from "@/core/ids";
import type { EnemyTier } from "@/core/content-enums";
import type { EliteModifierId } from "@/content/keys";
import type { EnemyStats } from "../types";

/**
 * An elite record (`06` §6.1, `R-11.20`).
 *
 * An elite is **not a base archetype** (`R-11.20`): it composes as *base
 * archetype behaviour + one `EliteModifier`* (`R-11.3`; two from
 * `DUAL_MODIFIER_REGION_MIN` on, `R-11.26`), carries
 * `poise = 1` (stagger-immune, `R-11.11`) and uses `FREEZE_IMMUNITY_ELITE_S`
 * (`R-11.18`). It is produced two ways — promotion (`R-11.18`) or the elite
 * wave's guaranteed spawn (`R-1.7`) — and never by an `R-11.16` weight draw,
 * which is what `promotionOnly` records.
 */
export interface EliteDef {
  /** The elite's identity, e.g. `"elite_alpha"` (`R-11.20`). */
  readonly id: EnemyDefId;
  /** The original-IP, player-visible name (`06` §2.1). */
  readonly displayName: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /**
   * The base archetype this elite composes onto when it is spawned **without** a
   * drawn base — the elite wave's guaranteed spawn (`R-1.7`), whose request names
   * the elite itself — and the archetype a fixed elite takes its behaviour from
   * (`R-11.3`: base archetype behaviour + one modifier, two from `DUAL_MODIFIER_REGION_MIN` on, `R-11.26`). A randomly
   * promoted spawn composes onto the archetype it was drawn as instead.
   */
  readonly baseArchetypeId: EnemyDefId;
  /** The `R-9.1` tier row this elite scores against; `"elite"` for both MVP elites. */
  readonly tier: EnemyTier;

  /**
   * `true` for an elite reachable only by promotion, never by an `R-11.16`
   * weight draw (`06` §6.1). `elite_alpha` is the promotion carrier for every
   * base archetype (`R-11.20`).
   */
  readonly promotionOnly: boolean;

  /**
   * The multiplier applied to a **promoted** base archetype's health and damage
   * (`R-11.18`); speed is unchanged at ×1.0. For a promotion carrier every
   * record sets this to `R-11.18`'s `ELITE_STAT_MULT` from its single
   * declaration site — the value is not restated here.
   */
  readonly statMultiplier: number;

  /**
   * Absolute stats for a **fixed-stat** elite (`R-11.20`'s `elite_stormshell`),
   * scaled by `D` per `R-11.6` at spawn.
   *
   * Absent for a promotion carrier, whose stats are derived from the archetype it
   * promoted. Absent is **not** "zero stats": a record without this field is by
   * construction a promotion carrier, and `R-11.20` defines both MVP elites
   * exhaustively, so there is no third case to disambiguate.
   */
  readonly baseStatOverride?: Partial<EnemyStats>;

  /**
   * `1` for both MVP elites — `R-11.11`/`R-11.20` make elites stagger-immune.
   * Typed as the literal `1` so a record claiming `0` fails to compile rather
   * than silently becoming staggerable.
   */
  readonly poise: 1;

  /**
   * Freeze immunity in seconds; `R-11.18`'s `FREEZE_IMMUNITY_ELITE_S` for both
   * MVP elites, read from its single declaration site.
   */
  readonly freezeImmunityS: number;

  /**
   * The `06` §6.2 modifier pool this elite draws from. Exactly one modifier is
   * rolled per spawn (`R-11.3`), drawn in ascending modifier id (`R-16.4`).
   *
   * The ids are `EliteModifierId` values — a branded string with **no union
   * members** (`content/keys`), deliberately, because `06` §6.2 owns the pool.
   * They are therefore carried as data and no union member is invented here.
   */
  readonly modifierPool: readonly EliteModifierId[];
}
