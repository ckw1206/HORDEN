/**
 * `content/gear/validate` — the load-time checks on the gear tables (`20-equipment.md` §2,
 * §4; `R-23.1`, `R-23.5`, `R-23.11`). Every failure names the file, the field and the rule.
 * Pure: records in, issues out.
 */

import type { ClassDef } from "@/content/classes";
import { GEAR_AFFIX_COUNT, BP_WEIGHT } from "./constants";
import { IMPLICIT_STAT } from "./affixes";
import { rollableAffixes } from "./stats";
import type { AffixDef, BaseItemDef } from "./types";
import type { GearSlot } from "@/content/keys";

/** One failed check; the same shape as the other content validators. */
export interface GearIssue {
  readonly file: string;
  readonly field: string;
  readonly ruleId: string;
  readonly message: string;
}

const CLASS_SLOTS: readonly GearSlot[] = ["weapon", "hat", "top", "pants", "robe"];

/** Validate the gear tables against the class table. */
export function validateGear(
  bases: readonly BaseItemDef[],
  affixes: readonly AffixDef[],
  classes: readonly ClassDef[],
): readonly GearIssue[] {
  const issues: GearIssue[] = [];
  const add = (file: string, field: string, ruleId: string, message: string): void => {
    issues.push({ file, field, ruleId, message });
  };

  const seen: string[] = [];
  for (const base of bases) {
    if (seen.includes(base.id)) {
      add("content/gear/bases.ts", base.id, "R-23.11", `duplicate base id "${base.id}"`);
    }
    seen.push(base.id);
    const classSlot = CLASS_SLOTS.includes(base.slot);
    if (classSlot !== (base.classId !== undefined)) {
      add(
        "content/gear/bases.ts",
        `${base.id}.classId`,
        "R-23.1",
        classSlot ? "a class slot base names its class" : "a universal slot base names no class",
      );
    }
    if ((base.slot === "weapon") !== (base.weaponType !== undefined)) {
      add(
        "content/gear/bases.ts",
        `${base.id}.weaponType`,
        "R-23.3",
        "exactly the weapon bases carry a weapon type",
      );
    }
  }

  // R-23.11: one base per (slot, class, weapon type) a class can hold.
  for (const def of classes) {
    for (const slot of def.slots) {
      if (slot === "weapon") {
        for (const type of def.weaponTypes) {
          const count = bases.filter(
            (b) => b.slot === "weapon" && b.classId === def.id && b.weaponType === type,
          ).length;
          if (count !== 1) {
            add(
              "content/gear/bases.ts",
              `${def.id}.weapon.${type}`,
              "R-23.11",
              `${count} bases, expected exactly 1`,
            );
          }
        }
        continue;
      }
      const universal = !CLASS_SLOTS.includes(slot);
      const count = bases.filter(
        (b) => b.slot === slot && (universal ? b.classId === undefined : b.classId === def.id),
      ).length;
      const expected = universal ? 1 : 1;
      if (count !== expected) {
        add(
          "content/gear/bases.ts",
          `${def.id}.${slot}`,
          "R-23.11",
          `${count} bases, expected exactly ${expected}`,
        );
      }
    }
  }

  // R-23.5: sorted ids, known stats, and enough affixes per slot for an Ultimate.
  for (let i = 0; i < affixes.length; i += 1) {
    const affix = affixes[i]!;
    if (i > 0 && !(affixes[i - 1]!.id < affix.id)) {
      add(
        "content/gear/affixes.ts",
        affix.id,
        "R-23.5",
        "affixes must be listed in strictly ascending id",
      );
    }
    if (!(affix.stat in BP_WEIGHT)) {
      add(
        "content/gear/affixes.ts",
        `${affix.id}.stat`,
        "R-22.5",
        `stat "${affix.stat}" has no budget weight`,
      );
    }
    if ((affix.stat === "elementPct") !== (affix.element !== undefined)) {
      add(
        "content/gear/affixes.ts",
        `${affix.id}.element`,
        "R-22.5",
        "exactly the elementPct affixes name an element",
      );
    }
  }
  const needed = GEAR_AFFIX_COUNT.ultimate;
  for (const slot of Object.keys(IMPLICIT_STAT) as GearSlot[]) {
    const count = rollableAffixes(slot, [IMPLICIT_STAT[slot]], affixes).length;
    if (count < needed) {
      add(
        "content/gear/affixes.ts",
        slot,
        "R-23.5",
        `${count} rollable affixes, an Ultimate needs ${needed}`,
      );
    }
  }

  // R-23.1: each class's slot list is its class slots then the universal ones.
  for (const def of classes) {
    const expected: GearSlot[] =
      def.id === "mage"
        ? ["weapon", "hat", "robe", "gloves", "earring", "necklace"]
        : ["weapon", "hat", "top", "pants", "gloves", "earring", "necklace"];
    if (def.slots.join() !== expected.join()) {
      add(
        `content/classes/${def.id}.ts`,
        `${def.id}.slots`,
        "R-23.1",
        `slots must be ${expected.join(", ")}`,
      );
    }
  }
  return issues;
}
