/**
 * A fake of the save service's camp operations (`12` §16.4) over the pure inventory functions:
 * each one folds the held profile, commits an `ok` result to it, and can be made to reject the
 * way a failed durable write does. `resetProgress` commits a fresh profile (`R-15.14`).
 */

import type { HubPortSave } from "@/app/hub";
import type { ProfileDoc } from "@/services/save";
import { defaultProfile } from "@/services/save/defaults";
import {
  equipItem,
  repairItem,
  rerollAffix,
  salvageItem,
  unequipSlot,
  upgradeItem,
  awakenItem,
} from "@/services/save/inventory";
import { allocateTreeNode, resetSkillTree } from "@/services/save/skill-tree";
import { fuseGlyph, rerollGlyph, socketGlyph } from "@/services/save/glyphs";

type CampMethods = Pick<
  HubPortSave,
  | "equipItem"
  | "unequipSlot"
  | "upgradeItem"
  | "awakenItem"
  | "socketGlyph"
  | "fuseGlyph"
  | "rerollGlyph"
  | "repairItem"
  | "rerollAffix"
  | "salvageItem"
  | "allocateTreeNode"
  | "resetSkillTree"
  | "resetProgress"
  | "readRunHistory"
>;

export interface CampSeam extends CampMethods {
  /** How many camp operations reached the seam. */
  calls: number;
}

/** The camp methods over `profile()`; `commit` receives each committed document. */
export function createCampSeam(
  profile: () => ProfileDoc,
  commit: (doc: ProfileDoc) => void,
  options: { failWrite?: () => boolean } = {},
): CampSeam {
  const seam: CampSeam = {
    calls: 0,
    equipItem: (classId, uid) => run(() => equipItem(profile(), classId, uid)),
    unequipSlot: (classId, slot) => run(() => unequipSlot(profile(), classId, slot)),
    upgradeItem: (uid) => run(() => upgradeItem(profile(), uid)),
    awakenItem: (uid) => run(() => awakenItem(profile(), uid)),
    socketGlyph: (glyphUid, itemUid) => run(() => socketGlyph(profile(), glyphUid, itemUid)),
    fuseGlyph: (glyphUid) => run(() => fuseGlyph(profile(), glyphUid)),
    rerollGlyph: (glyphUid) => run(() => rerollGlyph(profile(), glyphUid)),
    repairItem: (uid) => run(() => repairItem(profile(), uid)),
    rerollAffix: (uid, index) => run(() => rerollAffix(profile(), uid, index)),
    salvageItem: (uid) => run(() => salvageItem(profile(), uid)),
    allocateTreeNode: (classId, nodeId) => run(() => allocateTreeNode(profile(), classId, nodeId)),
    resetSkillTree: (classId) => run(() => resetSkillTree(profile(), classId)),
    resetProgress: () => run(() => ({ ok: true, doc: defaultProfile() })).then(() => undefined),
    readRunHistory: () => Promise.resolve([]),
  };
  function run<T extends { ok: boolean; doc?: ProfileDoc }>(op: () => T): Promise<T> {
    seam.calls += 1;
    const result = op();
    if (!result.ok) return Promise.resolve(result);
    if (options.failWrite?.() === true) return Promise.reject(new Error("write failed"));
    if (result.doc !== undefined) commit(result.doc);
    return Promise.resolve(result);
  }
  return seam;
}
