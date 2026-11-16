/**
 * `services/save/index.ts` — the public barrel for the save subtree
 * (AGENTS §3: layers import a module through its public entrypoint; IR: no
 * `export *`). Public surface only: the service, the ladder's price read
 * (`priceOf`), its boundary and outcome types, the player-facing §7.3 lines
 * (the SURFACE that displays them is
 * `08`'s — H-12.a), and the doc types consumers read. `idb`/`storage`
 * internals are deliberately NOT re-exported (the §13.1 seam: "Nothing above
 * services/save imports `idb` directly").
 */

export {
  CONTENT_ID_MIGRATIONS,
  NOTICE_F1_STORE,
  NOTICE_F2_RECOVERED,
  NOTICE_F4_NEWER,
  NOTICE_F5_MIGRATION,
  NOTICE_F6_UNREADABLE,
  NOTICE_CHARACTER_RECOVERED,
  NOTICE_CHARACTER_RESET,
  ProfileWriteRefusedError,
  SaveService,
  SettingsWriteRefusedError,
  SETTINGS_DEBOUNCE_MS,
  rewriteCharacterKeys,
  type CharacterRankWrite,
  type ContentIdMigration,
  type LaneDEventKind,
  type LoadOutcome,
  type LoadResult,
  type SaveBoundary,
  type SaveContentResolver,
  type SaveServiceOptions,
  type SettleResult,
} from "./save-service";

export { QUARANTINE_REASONS, type QuarantineReason } from "./quarantine";

/** The ladder's price read (`priceOf`, R-15.5): the cost a purchase charges,
 * reached through the barrel so no consumer deep-imports `meta.ts`. */
export { priceOf } from "./meta";

export { itemFitsSlot, salvageRefund, unequippedItems } from "./inventory";
export { allocateTreeNode, resetSkillTree } from "./skill-tree";
export type { TreeRefusal, TreeResult } from "./skill-tree";
export type {
  CampRefusal,
  CampResult,
  DiscardReport,
  GearAmounts,
  LootCreditReport,
  SalvagedItem,
} from "./inventory";

export type {
  CharacterDoc,
  InventoryDoc,
  ItemRecord,
  MetaUpgradeId,
  ProfileDoc,
  SaveEnvelope,
  SaveVersion,
  SettingsDoc,
  SkillTreesDoc,
} from "./types";
export type { PurchaseResult } from "./meta";
