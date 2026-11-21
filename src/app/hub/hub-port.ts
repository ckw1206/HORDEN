/**
 * `app/hub/hub-port` — the {@link HubPort} the hub screens hold, implemented over the save
 * service and the settings service (`08` §2.2, §5, §11). L6.
 *
 * The profile half is a read-only model of the durable profile: the Essence and gold balances, the inventory, the owned
 * creature ids, the best run score, the meta levels and the statistics counters. A purchase
 * goes through `SaveService.purchase` and is refused while a run is live (`R-18.15`). The camp inventory
 * operations (`R-23.1`, `R-23.6`, `R-23.7`, `R-23.20`) follow the same rule. It reads the save service's cache, which is the read
 * path for the loaded profile (`12` §3.4), so a settle that has begun is already visible. The
 * settings half is the settings service itself.
 */

import type {
  CampOutcome,
  ClassTreeReadModel,
  HubPort,
  InventoryReadModel,
  MetaUpgradeId,
  ProfileReadModel,
  PurchaseOutcome,
  ResetProgressOutcome,
  TreeOutcome,
} from "@/core/contracts";
import type { GearSlot } from "@/content/keys";
import { ProfileWriteRefusedError } from "@/services/save";
import type {
  CampRefusal,
  CampResult,
  LoadResult,
  TreeResult,
  TreeRefusal,
  ProfileDoc,
  PurchaseResult,
} from "@/services/save";
import type { SettingsService } from "@/services/settings";

/** The part of `SaveService` the port reads. */
export interface HubPortSave {
  load(): Promise<LoadResult<ProfileDoc>>;
  peekProfile(): ProfileDoc | null;
  /** `R-15.5` purchase over the durable profile; rejects when the write fails. */
  purchase(upgradeId: MetaUpgradeId): Promise<PurchaseResult>;
  /** `R-23.1` — each camp operation is one atomic profile write; a refusal changes nothing, a failed write rejects. */
  equipItem(classId: string, uid: number): Promise<CampResult>;
  unequipSlot(classId: string, slot: GearSlot): Promise<CampResult>;
  upgradeItem(uid: number): Promise<CampResult>;
  rerollAffix(uid: number, affixIndex: number): Promise<CampResult>;
  salvageItem(uid: number): Promise<CampResult>;
  /** `R-22.14`, `R-22.4` — a tree action is one atomic profile write, like a camp operation. */
  allocateTreeNode(classId: string, nodeId: string): Promise<TreeResult>;
  resetSkillTree(classId: string): Promise<TreeResult>;
  /** `R-15.14` — one transaction erases every progress store; rejects, erasing nothing, when it fails. */
  resetProgress(): Promise<void>;
}

/** What the port is built from. */
export interface HubPortDeps {
  readonly save: HubPortSave;
  readonly settings: Pick<SettingsService, "read" | "write">;
  /** Whether a run exists; a purchase is refused while it does (`R-18.15`). */
  readonly isRunLive: () => boolean;
  /** Called with the durable profile after a purchase committed, so the hub shows the new levels (`08` §4.6). */
  readonly onProfileChanged?: (profile: ProfileReadModel) => void;
  /** Called after a progress reset committed (`R-15.14`), so the shell returns to Start. */
  readonly onProgressReset?: () => void;
  /** Whether the session's load left the profile writable (`12` §7.3); writable when absent. */
  readonly isSaveWritable?: () => boolean;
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
        affixes: item.affixes.map((affix) => ({ affixId: affix.affixId, q: affix.q })),
        rerolls: item.rerolls,
      }))
      .sort((a, b) => a.uid - b.uid),
    equipped,
    emberShards: inv.materials.ember_shard,
    aetherCores: inv.materials.aether_core,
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
    metaLevels: { ...doc.metaUpgrades.levels },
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
  insufficient: "INSUFFICIENT_MATERIALS",
  "bad-affix-index": "NOT_ALLOWED",
  "no-affix-candidate": "NOT_ALLOWED",
  "item-equipped": "NOT_ALLOWED",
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
  async function camp(op: () => Promise<CampResult>): Promise<CampOutcome> {
    if (deps.isRunLive()) return { ok: false, reason: "RUN_LIVE" };
    let result: CampResult;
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
    return { ok: true };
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
    readSettings: () => deps.settings.read(),
    writeSettings: (patch) => deps.settings.write(patch),
    async purchaseUpgrade(id: MetaUpgradeId): Promise<PurchaseOutcome> {
      if (deps.isRunLive()) return { ok: false, reason: "RUN_LIVE" };
      let result: PurchaseResult;
      try {
        result = await deps.save.purchase(id);
      } catch {
        return { ok: false, reason: "WRITE_FAILED" };
      }
      if (result.outcome === "ok") {
        deps.onProfileChanged?.(toProfileReadModel(result.doc));
        return { ok: true };
      }
      return {
        ok: false,
        reason: result.outcome === "maxed" ? "MAX_LEVEL" : "INSUFFICIENT_ESSENCE",
      };
    },
    equipItem: (classId, slot, uid) =>
      camp(() =>
        uid === null
          ? deps.save.unequipSlot(classId, slot as GearSlot)
          : deps.save.equipItem(classId, uid),
      ),
    upgradeItem: (uid) => camp(() => deps.save.upgradeItem(uid)),
    rerollAffix: (uid, affixIndex) => camp(() => deps.save.rerollAffix(uid, affixIndex)),
    salvageItem: (uid) => camp(() => deps.save.salvageItem(uid)),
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
