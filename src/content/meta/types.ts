/**
 * `content/meta/types` — the record shapes of the permanent-upgrade laboratory and the
 * unlock system (`05` §9.1, §10.1, `10` §3.1 R16 and R17). Types only: the records land in
 * `upgrades/` and `unlocks/`.
 *
 * The id and stat-key unions are declared once in `core/contracts` and imported here.
 */

import type { RunMode } from "@/core/content-enums";
import type { MetaStatKey, MetaUpgradeId, UnlockId } from "@/core/contracts";

/** `05` §9.1 — one permanent upgrade. */
export interface MetaUpgradeDef {
  readonly id: MetaUpgradeId;
  readonly displayName: string;
  readonly description: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** `zh-Hant-TW` copy; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly descriptionZhHant?: string;
  /** The meta stat the upgrade feeds (`R-15.13`). */
  readonly stat: MetaStatKey;
  /** A fraction per level (`R-15.5`). */
  readonly effectPerLevel: number;
  /** The price of level `l -> l + 1` is `costBase × (l + 1)` (`R-15.5`). */
  readonly costBase: number;
  /** `META_UPGRADE_LEVEL_MAX` (`R-15.5`). */
  readonly levelMax: number;
  readonly iconId: string;
}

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
