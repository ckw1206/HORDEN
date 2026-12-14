/**
 * `app/hub/hub-port` — the {@link HubPort} the hub screens hold, implemented over the save
 * service and the settings service (`08` §2.2, §5, §11). L6.
 *
 * The profile half is a read-only model of the durable profile: the Essence and gold balances, the inventory, the owned
 * creature ids, the best run score, the skill trees and the statistics counters. The camp inventory
 * operations (`R-23.1`, `R-23.6`, `R-23.7`, `R-23.20`) and the tree actions are refused while a run
 * is live (`R-18.15`). It reads the save service's cache, which is the read
 * path for the loaded profile (`12` §3.4), so a settle that has begun is already visible. The
 * settings half is the settings service itself.
 */

import type {
  CampOutcome,
  ClassTreeReadModel,
  HubPort,
  InventoryReadModel,
  ProfileReadModel,
  ResetProgressOutcome,
  RunHistoryEntry,
  TreeOutcome,
  UpgradeAttemptOutcome,
} from "@/core/contracts";
import type { GearSlot } from "@/content/keys";
import type { ForgeResult } from "@/services/audio";
import { ProfileWriteRefusedError } from "@/services/save";
import type {
  CampRefusal,
  CampResult,
  LoadResult,
  TreeResult,
  TreeRefusal,
  ProfileDoc,
} from "@/services/save";
import type { SettingsService } from "@/services/settings";

/** The part of `SaveService` the port reads. */
export interface HubPortSave {
  load(): Promise<LoadResult<ProfileDoc>>;
  peekProfile(): ProfileDoc | null;
  /** `R-23.1` — each camp operation is one atomic profile write; a refusal changes nothing, a failed write rejects. */
  equipItem(classId: string, uid: number): Promise<CampResult>;
  unequipSlot(classId: string, slot: GearSlot): Promise<CampResult>;
  upgradeItem(uid: number): Promise<CampResult<{ readonly outcome?: UpgradeAttemptOutcome }>>;
  awakenItem(uid: number): Promise<CampResult>;
  repairItem(uid: number): Promise<CampResult>;
  rerollAffix(uid: number, affixIndex: number): Promise<CampResult>;
  salvageItem(uid: number): Promise<CampResult>;
  /** `R-23.40`, `R-23.41` — the glyph operations, each one atomic profile write. */
  socketGlyph(glyphUid: number, itemUid: number | null): Promise<CampResult>;
  fuseGlyph(glyphUid: number): Promise<CampResult>;
  rerollGlyph(glyphUid: number): Promise<CampResult>;
  /** `R-22.14`, `R-22.4` — a tree action is one atomic profile write, like a camp operation. */
  allocateTreeNode(classId: string, nodeId: string): Promise<TreeResult>;
  resetSkillTree(classId: string): Promise<TreeResult>;
  /** `R-15.14` — one transaction erases every progress store; rejects, erasing nothing, when it fails. */
  resetProgress(): Promise<void>;
  /** `12` §17 — the stored runs, newest first; empty when none can be read, never rejects. */
  readRunHistory(): Promise<readonly RunHistoryEntry[]>;
}

/** What the port is built from. */
export interface HubPortDeps {
  readonly save: HubPortSave;
  readonly settings: Pick<SettingsService, "read" | "write">;
  /** Whether a run exists; a camp or tree action is refused while it does (`R-18.15`). */
  readonly isRunLive: () => boolean;
  /** Called with the durable profile after a camp or tree action committed, so the hub shows it (`08` §4.6). */
  readonly onProfileChanged?: (profile: ProfileReadModel) => void;
  /** Called after a progress reset committed (`R-15.14`), so the shell returns to Start. */
  readonly onProgressReset?: () => void;
  /** Whether the session's load left the profile writable (`12` §7.3); writable when absent. */
  readonly isSaveWritable?: () => boolean;
  /** Called after an upgrade attempt or a repair committed, with what it did, so the host sounds it (`R-31.19`). */
  readonly onForgeResult?: (result: ForgeResult) => void;
}

/** The inventory figures of `doc` (`R-23.1`–`R-23.8`): items ascending by uid, never the quarantined ones (`12` §16.3). */
function toInventoryReadModel(doc: ProfileDoc): InventoryReadModel {
  const inv = doc.inventory;
  const equipped: Record<string, Record<string, number>> = {};
  for (const [classId, slots] of Object.entries(inv.equipped)) {
    equipped[classId] = { ...(slots as Record<string, number>) };
  }
  return {
    items: inv.items
      .map((item) => ({
        uid: item.uid,
        baseId: item.baseId,
        rarity: item.rarity,
        upgradeLevel: item.upgradeLevel,
        awakening: item.awakening,
        affixes: item.affixes.map((affix) => ({ affixId: affix.affixId, q: affix.q })),
        rerolls: item.rerolls,
        broken: item.broken,
        spent: { ...item.spent },
      }))
      .sort((a, b) => a.uid - b.uid),
    equipped,
    emberShards: inv.materials.ember_shard,
    aetherCores: inv.materials.aether_core,
    mendingSigils: inv.mendingSigils,
    wardenSeals: inv.wardenSeals,
    hardenedSeals: inv.hardenedSeals,
    glyphs: inv.glyphs.map((glyph) => ({
      uid: glyph.uid,
      trait: glyph.trait,
      level: glyph.level,
      sub: glyph.sub,
      socketedIn: glyph.socketedIn,
    })),
    ink: inv.ink,
    mastery: { ...inv.mastery },
  };
}

/** The saved trees of `doc` (`R-22.13`, `12` §16.1), per class id. */
function toSkillTreesReadModel(doc: ProfileDoc): Record<string, ClassTreeReadModel> {
  const out: Record<string, ClassTreeReadModel> = {};
  for (const [classId, tree] of Object.entries(doc.skillTrees.byClass)) {
    out[classId] = { allocated: { ...tree.allocated }, essenceSpent: tree.essenceSpent };
  }
  return out;
}

/** The read model of `doc` (`08` §3.1, §5.1). */
export function toProfileReadModel(doc: ProfileDoc): ProfileReadModel {
  return {
    essenceBalance: doc.currency.essenceBalance,
    goldBalance: doc.currency.goldBalance,
    inventory: toInventoryReadModel(doc),
    skillTrees: toSkillTreesReadModel(doc),
    ownedCreatureIds: doc.unlocks.ownedCreatureIds.slice(),
    bestRunScore: doc.statistics.bestRunScore,
    statistics: { ...doc.statistics },
  };
}

/** `12` §16.4 — a save refusal as the reason the Armory words. */
const CAMP_REASON: Readonly<Record<CampRefusal, Extract<CampOutcome, { ok: false }>["reason"]>> = {
  "unknown-class": "NOT_ALLOWED",
  "no-such-item": "NOT_FOUND",
  "slot-not-held": "NOT_ALLOWED",
  "wrong-class": "NOT_ALLOWED",
  "equipped-elsewhere": "NOT_ALLOWED",
  "empty-slot": "NOT_FOUND",
  "inventory-full": "NOT_ALLOWED",
  "max-level": "MAX_LEVEL",
  "not-at-cap": "NOT_ALLOWED",
  "max-awakening": "MAX_LEVEL",
  "item-broken": "ITEM_BROKEN",
  "not-broken": "NOT_ALLOWED",
  "no-sigil": "NO_SIGIL",
  "no-seal": "INSUFFICIENT_MATERIALS",
  insufficient: "INSUFFICIENT_MATERIALS",
  "bad-affix-index": "NOT_ALLOWED",
  "no-affix-candidate": "NOT_ALLOWED",
  "item-equipped": "NOT_ALLOWED",
  "no-such-glyph": "NOT_FOUND",
  "not-a-weapon": "NOT_ALLOWED",
  "no-free-socket": "NOT_ALLOWED",
  "glyphs-full": "NOT_ALLOWED",
  "wrong-base": "NOT_ALLOWED",
  "max-glyph-level": "MAX_LEVEL",
  "no-fuse-partner": "NOT_ALLOWED",
  "no-ink": "INSUFFICIENT_MATERIALS",
};

/** `12` §16.4 — a tree refusal as the reason the Tree screen words. */
const TREE_REASON: Readonly<Record<TreeRefusal, Extract<TreeOutcome, { ok: false }>["reason"]>> = {
  UNKNOWN_NODE: "NOT_ALLOWED",
  MAX_RANK: "MAX_RANK",
  KEYSTONE_GATE: "KEYSTONE_GATE",
  RANK_GATE: "RANK_GATE",
  NOT_LINKED: "NOT_CONNECTED",
  POINTS_MAX: "POINTS_MAX",
  INSUFFICIENT_ESSENCE: "INSUFFICIENT_ESSENCE",
  "unknown-class": "NOT_ALLOWED",
  "nothing-to-reset": "NOTHING_TO_RESET",
};

/** Build the port over `deps`. */
export function createHubPort(deps: HubPortDeps): HubPort {
  /** One camp operation: refused while a run is live, a rejected write is `WRITE_FAILED`, a commit re-publishes the profile. */
  async function camp(
    op: () => Promise<CampResult<{ readonly outcome?: UpgradeAttemptOutcome }>>,
    repair = false,
  ): Promise<CampOutcome> {
    if (deps.isRunLive()) return { ok: false, reason: "RUN_LIVE" };
    let result: CampResult<{ readonly outcome?: UpgradeAttemptOutcome }>;
    try {
      result = await op();
    } catch {
      return { ok: false, reason: "WRITE_FAILED" };
    }
    if (!result.ok) {
      // `insufficient` is gold when only gold is short, materials otherwise.
      const goldOnly =
        result.reason === "insufficient" &&
        result.shortfall !== undefined &&
        result.shortfall.gold > 0 &&
        result.shortfall.ember_shard === 0 &&
        result.shortfall.aether_core === 0;
      return { ok: false, reason: goldOnly ? "INSUFFICIENT_GOLD" : CAMP_REASON[result.reason] };
    }
    deps.onProfileChanged?.(toProfileReadModel(result.doc));
    const forge: ForgeResult | undefined = repair ? "repair" : result.outcome;
    if (forge !== undefined) deps.onForgeResult?.(forge);
    return result.outcome === undefined ? { ok: true } : { ok: true, upgrade: result.outcome };
  }

  /** One tree action: refused while a run is live, a rejected write is `WRITE_FAILED`, a commit re-publishes the profile. */
  async function tree(op: () => Promise<TreeResult>): Promise<TreeOutcome> {
    if (deps.isRunLive()) return { ok: false, reason: "RUN_LIVE" };
    let result: TreeResult;
    try {
      result = await op();
    } catch {
      return { ok: false, reason: "WRITE_FAILED" };
    }
    if (!result.ok) return { ok: false, reason: TREE_REASON[result.reason] };
    deps.onProfileChanged?.(toProfileReadModel(result.doc));
    return { ok: true };
  }

  return {
    async readProfile(): Promise<ProfileReadModel> {
      const cached = deps.save.peekProfile();
      return toProfileReadModel(cached ?? (await deps.save.load()).doc);
    },
    readRunHistory: () => deps.save.readRunHistory(),
    readSettings: () => deps.settings.read(),
    writeSettings: (patch) => deps.settings.write(patch),
    equipItem: (classId, slot, uid) =>
      camp(() =>
        uid === null
          ? deps.save.unequipSlot(classId, slot as GearSlot)
          : deps.save.equipItem(classId, uid),
      ),
    upgradeItem: (uid) => camp(() => deps.save.upgradeItem(uid)),
    awakenItem: (uid) => camp(() => deps.save.awakenItem(uid)),
    repairItem: (uid) => camp(() => deps.save.repairItem(uid), true),
    rerollAffix: (uid, affixIndex) => camp(() => deps.save.rerollAffix(uid, affixIndex)),
    salvageItem: (uid) => camp(() => deps.save.salvageItem(uid)),
    socketGlyph: (glyphUid, itemUid) => camp(() => deps.save.socketGlyph(glyphUid, itemUid)),
    fuseGlyph: (glyphUid) => camp(() => deps.save.fuseGlyph(glyphUid)),
    rerollGlyph: (glyphUid) => camp(() => deps.save.rerollGlyph(glyphUid)),
    allocateTreeNode: (classId, nodeId) => tree(() => deps.save.allocateTreeNode(classId, nodeId)),
    resetSkillTree: (classId) => tree(() => deps.save.resetSkillTree(classId)),
    async resetProgress(): Promise<ResetProgressOutcome> {
      if (deps.isRunLive()) return { ok: false, reason: "RUN_LIVE" };
      if (deps.isSaveWritable?.() === false) return { ok: false, reason: "SAVE_UNWRITABLE" };
      try {
        await deps.save.resetProgress();
      } catch (error) {
        const refused = error instanceof ProfileWriteRefusedError;
        return { ok: false, reason: refused ? "SAVE_UNWRITABLE" : "WRITE_FAILED" };
      }
      deps.onProgressReset?.();
      return { ok: true };
    },
    isSaveWritable: () => deps.isSaveWritable?.() ?? true,
  };
}
