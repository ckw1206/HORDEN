/**
 * `sim/heartwoods/types` — one heartwood effect record (`R-22.7`).
 */

import type { ClassId } from "@/content/keys";
import type { TreeEntry } from "@/content/skill-trees";

export interface HeartwoodEffect {
  readonly id: string;
  readonly classId: ClassId;
  /** Stat entries; they count as tree entries and are clamped with them (`R-22.8`). */
  readonly entries: readonly TreeEntry[];
  /** Added to the basic attack's `projectileCount` (`R-5.10`); 0 when none. */
  readonly projectileCountAdd: number;
  /** Multiplies the duration of statuses the player applies; 1 when none. Not clamped. */
  readonly statusDurationMult: number;
}
