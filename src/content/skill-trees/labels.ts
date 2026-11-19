/**
 * `content/skill-trees/labels` — the one stat label set (`21` §3.5) for bud nodes, blooms and
 * the Tree screen's tooltips.
 */

import type { UpgradeStatKey } from "@/content/keys";
import type { Element } from "@/core/content-enums";

interface Label {
  readonly en: string;
  readonly zh: string;
}

const STAT_LABELS: Readonly<Partial<Record<UpgradeStatKey, Label>>> = {
  damagePct: { en: "Damage", zh: "傷害" },
  maxHealthPct: { en: "Max HP %", zh: "生命值上限 %" },
  maxHealthFlat: { en: "Max HP", zh: "生命值上限" },
  moveSpeedPct: { en: "Movement Speed", zh: "移動速度" },
  critChance: { en: "Crit Rate", zh: "爆擊率" },
  critMultiplier: { en: "Crit Damage", zh: "爆擊傷害" },
  basicAttackDamagePct: { en: "Basic Attack Damage", zh: "普攻傷害" },
  basicAttackSpeedPct: { en: "Attack Speed", zh: "攻擊速度" },
  skillCooldownPct: { en: "Cooldown Reduction", zh: "冷卻縮減" },
  areaDamagePct: { en: "Area Damage", zh: "範圍傷害" },
  damageReduction: { en: "Damage Reduction", zh: "傷害減免" },
  healthRegenPerSecond: { en: "HP Regen", zh: "生命回復" },
  pickupRadiusPct: { en: "Pickup Radius", zh: "拾取範圍" },
  evadeChance: { en: "Evasion", zh: "閃避率" },
  dashRechargePct: { en: "Dash Recharge", zh: "衝刺充能" },
};

const ELEMENT_LABELS: Readonly<Partial<Record<Element, Label>>> = {
  Fire: { en: "Fire Damage", zh: "火焰傷害" },
  Water: { en: "Water Damage", zh: "水傷害" },
  Lightning: { en: "Lightning Damage", zh: "雷電傷害" },
  Earth: { en: "Earth Damage", zh: "大地傷害" },
};

/** The label of a stat entry; an `elementPct` entry reads its element's label. */
export function statLabel(stat: UpgradeStatKey, element?: Element): Label {
  const found =
    stat === "elementPct" && element !== undefined ? ELEMENT_LABELS[element] : STAT_LABELS[stat];
  return found ?? { en: stat, zh: stat };
}

/** The branch names of `21` §3.2, keyed by branch id (the middle word of a node id). */
const BRANCH_LABELS: Readonly<Record<string, Label>> = {
  quickdraw: { en: "Quickdraw", zh: "迅弦" },
  skysquall: { en: "Skysquall", zh: "驟雨" },
  driftwind: { en: "Driftwind", zh: "漂風" },
  pyreheart: { en: "Pyreheart", zh: "焚心" },
  rimeweaver: { en: "Rimeweaver", zh: "織霜" },
  ward: { en: "Ward", zh: "秘護" },
  wildfury: { en: "Wildfury", zh: "狂野" },
  mossguard: { en: "Mossguard", zh: "苔盾" },
  quakeroot: { en: "Quakeroot", zh: "震根" },
};

/** The label of a branch id (`21` §3.2); an unknown id reads as itself. */
export function branchLabel(branchId: string): Label {
  return BRANCH_LABELS[branchId] ?? { en: branchId, zh: branchId };
}

/** The branch id inside a bud or bloom node id (`<class>_<branch>_b1`), or `null`. */
export function branchIdOf(nodeId: string): string | null {
  const match = /^[a-z]+_([a-z]+)_[bl]\d+$/.exec(nodeId);
  return match === null ? null : (match[1] as string);
}
