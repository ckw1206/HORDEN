/**
 * `content/arrow-attributes/types` — the arrow attribute record (`R-21.14`, `R-21.15`; L1).
 * An attribute is a class passive held in its own slot, separate from the skill slots: while
 * it is active the class's basic attack carries its statuses and its bounces.
 */

import type { StatusApplication } from "@/content/abilities";
import type { ClassId, SynergyTag } from "@/content/keys";

export interface ArrowAttributeDef {
  /** Stable unique slug; also the attribute's tree tuning target (`R-22.23`). */
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** `zh-Hant-TW` display texts; display-only (`11` §4 (11.4.9)). */
  readonly nameZhHant: string;
  readonly descriptionZhHant: string;
  /** Presentation key, resolved by `ui`. */
  readonly iconId: string;
  /** The one class the attribute belongs to (`R-21.14`). */
  readonly classId: ClassId;
  /** The offer card's weighting tags (`R-10.13`). */
  readonly synergyTags: readonly SynergyTag[];
  /**
   * The statuses at the level-1 chance of the skill the attribute replaced (`R-21.15`). The
   * chance the basic attack rolls is scaled by {@link skillIntervalS}.
   */
  readonly statusApplications: readonly StatusApplication[];
  /** The level-1 interval of the replaced skill, in seconds (`R-21.15`). */
  readonly skillIntervalS: number;
  /** `R-21.6` bounces the basic attack gains while the attribute is active. */
  readonly bounceCount: number;
}
