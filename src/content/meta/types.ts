/**
 * `content/meta/types` — the record shapes of the unlock system (`05` §10.1, `10` §3.1 R17).
 * Types only: the records land in `unlocks/`.
 *
 * The id union is declared once in `core/contracts` and imported here.
 */

import type { RunMode } from "@/core/content-enums";
import type { UnlockId } from "@/core/contracts";

/** `05` §10.1 — when an unlock fires. The vocabulary is closed (`05` §10.2). */
export type UnlockTrigger =
  | { readonly kind: "starter" }
  | { readonly kind: "bossDefeat"; readonly bossId: string }
  | { readonly kind: "stageCompletion"; readonly mode: RunMode }
  | { readonly kind: "challenge"; readonly challengeId: string }
  | { readonly kind: "exploration"; readonly regionId: string; readonly milestoneId: string }
  | { readonly kind: "achievement"; readonly achievementId: string }
  | { readonly kind: "essencePurchase"; readonly cost: number };

/** `05` §10.1 — one creature's unlock. */
export interface UnlockDef {
  /** `unlock_<creatureId>`; equals `CharacterDef.unlockRequirementId`. */
  readonly id: UnlockId;
  readonly creatureId: string;
  readonly trigger: UnlockTrigger;
  /** The line the Collection and the character select show for a locked creature (`R-15.7`). */
  readonly requirementText: string;
  /** `zh-Hant-TW` requirement line; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly requirementTextZhHant?: string;
}
