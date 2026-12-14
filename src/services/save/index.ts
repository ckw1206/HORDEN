/**
 * `services/save/index.ts` — the public barrel for the save subtree
 * (AGENTS §3: layers import a module through its public entrypoint; IR: no
 * `export *`). Public surface only: the service,
 * its boundary and outcome types, the player-facing §7.3 lines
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
  type ApplyRemoteResult,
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

export { selectSaveDatabase } from "./storage";
export { QUARANTINE_REASONS, type QuarantineReason } from "./quarantine";

export { itemFitsSlot, salvageRefund, unequippedItems } from "./inventory";
export { allocateTreeNode, resetSkillTree } from "./skill-tree";
export { sealsForRun, type SealAward, type SealRunSetup } from "./seals";
export { fusePartnerOf, glyphFuseInk, glyphsForRun, socketedGlyphs } from "./glyphs";
export { SETTLE_EPSILON, settledEssence } from "./stats";
export type { TreeRefusal, TreeResult } from "./skill-tree";
export type {
  CampRefusal,
  CampResult,
  DiscardReport,
  GearAmounts,
  GlyphCreditReport,
  MasteryCreditReport,
  LootCreditReport,
  SalvagedItem,
} from "./inventory";

export type {
  CharacterDoc,
  GlyphRecord,
  InventoryDoc,
  ItemRecord,
  ProfileDoc,
  SaveEnvelope,
  SaveVersion,
  SettingsDoc,
  SkillTreesDoc,
} from "./types";
