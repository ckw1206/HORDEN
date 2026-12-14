/**
 * `app/run/equipped-gear` — the items a class has equipped, read from the profile view at
 * launch (`R-23.15`). The result goes to `createRunSim`, which folds it once into the run's
 * constants; the sim never reads the inventory. A weapon carries its socketed glyphs (`R-23.40`).
 */

import { isGlyphMainTrait, isGlyphTrait, type GearLevelled, type GlyphRoll } from "@/content/gear";
import type { InventoryReadModel } from "@/core/contracts";

/** The equipped items of `classId`, slot order of the equipped record, ascending uid. */
export function equippedGearFor(
  inventory: InventoryReadModel,
  classId: string | undefined,
): GearLevelled[] {
  if (classId === undefined) return [];
  const slots = inventory.equipped[classId];
  if (slots === undefined) return [];
  const uids = Object.values(slots)
    .slice()
    .sort((a, b) => a - b);
  const out: GearLevelled[] = [];
  for (const uid of uids) {
    const item = inventory.items.find((i) => i.uid === uid);
    if (item === undefined) continue;
    // R-23.40: a weapon's socketed glyphs ride with it, in socket (uid) order; none adds no field.
    const glyphs: GlyphRoll[] = [];
    for (const glyph of inventory.glyphs) {
      if (glyph.socketedIn !== uid || !isGlyphMainTrait(glyph.trait) || !isGlyphTrait(glyph.sub)) {
        continue;
      }
      glyphs.push({ trait: glyph.trait, level: glyph.level, sub: glyph.sub });
    }
    out.push({
      baseId: item.baseId,
      rarity: item.rarity,
      upgradeLevel: item.upgradeLevel,
      affixes: item.affixes,
      ...(item.broken ? { broken: true } : {}),
      ...(glyphs.length > 0 ? { glyphs } : {}),
    });
  }
  return out;
}
