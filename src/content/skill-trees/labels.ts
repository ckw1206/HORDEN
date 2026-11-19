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

/** One direction's names (`21` §3): the direction, its fantasy and its two branches. */
export interface DirectionLabel {
  readonly name: Label;
  readonly fantasy: Label;
  readonly branchA: Label;
  readonly branchB: Label;
}

const L = (en: string, zh: string): Label => ({ en, zh });

const DIRECTION_LABELS: Readonly<Record<string, DirectionLabel>> = {
  quickdraw: {
    name: L("Quickdraw", "迅弦"),
    fantasy: L("Every arrow a heartbeat apart.", "箭箭只隔一次心跳。"),
    branchA: L("Precision", "精準"),
    branchB: L("Volume", "連發"),
  },
  skysquall: {
    name: L("Skysquall", "驟雨"),
    fantasy: L("The quiver answers to the sky.", "箭袋聽從天空的召喚。"),
    branchA: L("Elements", "元素"),
    branchB: L("Barrage", "箭幕"),
  },
  driftwind: {
    name: L("Driftwind", "漂風"),
    fantasy: L("Never where the enemy aims.", "永遠不在敵人瞄準之處。"),
    branchA: L("Skirmish", "游擊"),
    branchB: L("Evasion", "閃避"),
  },
  pyreheart: {
    name: L("Pyreheart", "焚心"),
    fantasy: L("Burn the whole field.", "燒盡整片戰場。"),
    branchA: L("Inferno", "烈焰"),
    branchB: L("Tempo", "節奏"),
  },
  rimeweaver: {
    name: L("Rimeweaver", "織霜"),
    fantasy: L("Hold them still.", "讓敵人動彈不得。"),
    branchA: L("Shatter", "碎冰"),
    branchB: L("Blight", "枯萎"),
  },
  ward: {
    name: L("Ward", "秘護"),
    fantasy: L("Fragile no more.", "不再脆弱。"),
    branchA: L("Bulwark", "壁壘"),
    branchB: L("Evasion", "閃避"),
  },
  wildfury: {
    name: L("Wildfury", "狂野"),
    fantasy: L("Faster, heavier, angrier.", "更快、更重、更憤怒。"),
    branchA: L("Fury", "暴怒"),
    branchB: L("Weight", "重量"),
  },
  mossguard: {
    name: L("Mossguard", "苔盾"),
    fantasy: L("Unmoved.", "巍然不動。"),
    branchA: L("Fortitude", "堅韌"),
    branchB: L("Control", "控場"),
  },
  quakeroot: {
    name: L("Quakeroot", "震根"),
    fantasy: L("The ground fights for you.", "大地替你出手。"),
    branchA: L("Cataclysm", "天崩"),
    branchB: L("Reach", "遠擊"),
  },
};

/** The names of a direction id (`21` §3); an unknown id reads as itself. */
export function directionLabel(directionId: string): DirectionLabel {
  return (
    DIRECTION_LABELS[directionId] ?? {
      name: L(directionId, directionId),
      fantasy: L("", ""),
      branchA: L("A", "A"),
      branchB: L("B", "B"),
    }
  );
}
