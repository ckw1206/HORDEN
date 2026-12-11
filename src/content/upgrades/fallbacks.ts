/**
 * The `R-9.11` **fallback pool** records (`11` §5.4). The fallback pool fills a
 * choice screen when fewer than `CHOICE_COUNT` upgrades are eligible. Only
 * records whose id is in `FALLBACK_UPGRADE_IDS` may set `fallback: true` — the
 * validator rejects any other record that claims to be a fallback.
 *
 * **Scope note.** `R-9.11` names two members: `fallback_heal` and
 * `fallback_essence`. Only `fallback_heal` is authored here: `fallback_essence`
 * grants Essence, and `11` §5.4 records that the `essence` effect member it
 * needs is `[NEW — see Deferred]` and not yet in the union. Authoring it
 * against a different effect would be inventing content shape the design has
 * not fixed (`AGENTS.md` §8).
 */

import type { UpgradeDef } from "./types";

/** `fallback_heal` — the uncapped Attribute fallback (`R-9.11`). */
export const fallbackHeal: UpgradeDef = {
  id: "fallback_heal" as UpgradeDef["id"],
  name: "Field Ration",
  description: "Restore 20 health every time you level up. Stacks.",
  nameZhHant: "行軍口糧",
  descriptionZhHant: "每次升級恢復 20 點生命。可疊加。",
  iconId: "ico_heal",
  category: "Attribute",
  rarity: "Common",
  maxLevel: 999,
  compatibleTags: ["any"],
  synergyTags: ["sustain"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantTrigger", on: "onLevelUp", effect: { kind: "heal", amount: 20 } }],
  fallback: true,
};

/** Every authored fallback-pool record. */
export const FALLBACK_UPGRADES: readonly UpgradeDef[] = [fallbackHeal];
