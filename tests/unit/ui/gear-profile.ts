/**
 * Fixtures for the gear tests: a profile document holding chosen items, and its read model
 * through the app's own mapping, so the screens are tested on what the port really produces.
 */

import { toProfileReadModel } from "@/app/hub";
import type { ProfileReadModel } from "@/core/contracts";
import { defaultProfile } from "@/services/save/defaults";
import type { GlyphRecord, ItemRecord, ProfileDoc } from "@/services/save";

export function itemRecord(uid: number, over: Partial<ItemRecord> = {}): ItemRecord {
  return {
    uid,
    baseId: "wildgrip_gloves",
    rarity: "common",
    upgradeLevel: 0,
    affixes: [{ affixId: "fierce", q: 0.9 }],
    spent: { ember_shard: 0, aether_core: 0, gold: 0 },
    rerolls: 0,
    attempts: 0,
    awakening: 0,
    broken: false,
    ...over,
  };
}

export interface GearDocOptions {
  readonly gold?: number;
  readonly shards?: number;
  readonly cores?: number;
  readonly sigils?: number;
  readonly wardenSeals?: number;
  readonly hardenedSeals?: number;
  readonly glyphs?: GlyphRecord[];
  readonly ink?: number;
  readonly mastery?: Record<string, number>;
  readonly equipped?: ProfileDoc["inventory"]["equipped"];
}

/** A profile document holding `items`. */
export function gearDoc(items: ItemRecord[], over: GearDocOptions = {}): ProfileDoc {
  const base = defaultProfile();
  const next = items.reduce((max, i) => (i.uid >= max ? i.uid + 1 : max), 1);
  return {
    ...base,
    currency: { ...base.currency, goldBalance: over.gold ?? 0 },
    inventory: {
      ...base.inventory,
      nextItemUid: next,
      items,
      equipped: over.equipped ?? base.inventory.equipped,
      materials: { ember_shard: over.shards ?? 0, aether_core: over.cores ?? 0 },
      mendingSigils: over.sigils ?? 0,
      wardenSeals: over.wardenSeals ?? 0,
      hardenedSeals: over.hardenedSeals ?? 0,
      nextGlyphUid: (over.glyphs ?? []).reduce((max, g) => Math.max(max, g.uid + 1), 1),
      glyphs: over.glyphs ?? [],
      ink: over.ink ?? 0,
      mastery: over.mastery ?? {},
    },
  };
}

/** The read model of {@link gearDoc}. */
export function gearProfile(items: ItemRecord[], over: GearDocOptions = {}): ProfileReadModel {
  return toProfileReadModel(gearDoc(items, over));
}

/** A rare Archer bow (uid 1), an epic Warrior axe (2), common gloves (3) and an ultimate pendant (4). */
export function sampleItems(): ItemRecord[] {
  return [
    itemRecord(1, {
      baseId: "windthread_longbow",
      rarity: "rare",
      affixes: [
        { affixId: "fierce", q: 0.9 },
        { affixId: "honed", q: 1 },
      ],
    }),
    itemRecord(2, {
      baseId: "ironroot_sword_shield",
      rarity: "epic",
      affixes: [
        { affixId: "cruel", q: 0.85 },
        { affixId: "fierce", q: 0.9 },
        { affixId: "hasty", q: 1 },
      ],
    }),
    itemRecord(3),
    itemRecord(4, {
      baseId: "emberheart_pendant",
      rarity: "ultimate",
      affixes: [
        { affixId: "cruel", q: 0.9 },
        { affixId: "of_cinders", q: 0.9 },
        { affixId: "of_roots", q: 0.9 },
        { affixId: "stout", q: 0.9 },
      ],
    }),
  ];
}
