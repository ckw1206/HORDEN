/**
 * `content/events/imp-boons` — what a caught Gilded Imp grants (`01` R-19.14): one boon,
 * drawn by weight. Two are R-21.9-style timed buffs on the player's in-run pools; the third
 * is one Lodestone (R-23.29), which vacuums the field's loot to the player (R-23.30).
 *
 * The list is in ascending id: the draw walks it in that order (R-16.4). It is validated at
 * module load, so a bad record fails here, naming its file, field and rule.
 */

import type { UpgradeStatKey } from "@/content/keys";
import {
  IMP_BOON_DURATION_S,
  IMP_FURY_DAMAGE_PCT,
  IMP_FURY_WEIGHT,
  IMP_GALE_ATTACK_SPEED_PCT,
  IMP_GALE_MOVE_SPEED_PCT,
  IMP_GALE_WEIGHT,
  IMP_LODESTONE_WEIGHT,
} from "./constants";

/** One in-run pool entry a boon adds while it lasts (`R-21.9`'s `buffEntries` shape). */
export interface ImpBoonEntry {
  readonly stat: UpgradeStatKey;
  readonly mode: "flat" | "pct";
  readonly value: number;
}

export interface ImpBoonDef {
  readonly id: "imp_fury" | "imp_gale" | "imp_lodestone";
  readonly weight: number;
  readonly displayName: string;
  readonly nameZhHant: string;
  /** The effect in a few words, for the HUD chip. */
  readonly effectText: string;
  readonly effectTextZhHant: string;
  /** The timed buff, or `null` for the Lodestone; `iconId` is a `GAME_ICON_PATHS` key for its HUD chip. */
  readonly buff: {
    readonly entries: readonly ImpBoonEntry[];
    readonly durationS: number;
    readonly iconId: string;
  } | null;
}

export const IMP_BOONS: readonly ImpBoonDef[] = [
  {
    id: "imp_fury",
    weight: IMP_FURY_WEIGHT,
    displayName: "Gilded Fury",
    nameZhHant: "鎏金之怒",
    effectText: "+25% damage",
    effectTextZhHant: "傷害 +25%",
    buff: {
      iconId: "ico_attr_damage",
      entries: [{ stat: "damagePct", mode: "pct", value: IMP_FURY_DAMAGE_PCT }],
      durationS: IMP_BOON_DURATION_S,
    },
  },
  {
    id: "imp_gale",
    weight: IMP_GALE_WEIGHT,
    displayName: "Gilded Gale",
    nameZhHant: "鎏金疾風",
    effectText: "+15% move, +20% attack speed",
    effectTextZhHant: "移動 +15%，攻速 +20%",
    buff: {
      iconId: "ico_attr_move_speed",
      entries: [
        { stat: "moveSpeedPct", mode: "pct", value: IMP_GALE_MOVE_SPEED_PCT },
        { stat: "basicAttackSpeedPct", mode: "pct", value: IMP_GALE_ATTACK_SPEED_PCT },
      ],
      durationS: IMP_BOON_DURATION_S,
    },
  },
  {
    id: "imp_lodestone",
    weight: IMP_LODESTONE_WEIGHT,
    displayName: "Lodestone",
    nameZhHant: "磁石",
    effectText: "Pulls in every pickup on the field",
    effectTextZhHant: "地上所有戰利品飛向你",
    buff: null,
  },
];

const FILE = "content/events/imp-boons.ts";

/** `R-19.14` — weights > 0, ids ascending, buffs with a duration > 0 and at least one entry. */
export function validateImpBoons(boons: readonly ImpBoonDef[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < boons.length; i += 1) {
    const boon = boons[i]!;
    if (!(boon.weight > 0)) out.push(`${FILE}: ${boon.id}.weight must be > 0 (R-19.14)`);
    if (i > 0 && !(boons[i - 1]!.id < boon.id)) {
      out.push(
        `${FILE}: ${boon.id}.id must follow ${boons[i - 1]!.id} in ascending order (R-19.14)`,
      );
    }
    if (boon.buff !== null) {
      if (!(boon.buff.durationS > 0)) {
        out.push(`${FILE}: ${boon.id}.buff.durationS must be > 0 (R-19.14)`);
      }
      if (boon.buff.entries.length === 0) {
        out.push(`${FILE}: ${boon.id}.buff.entries must not be empty (R-19.14)`);
      }
    }
  }
  if (boons.length === 0) out.push(`${FILE}: the list must not be empty (R-19.14)`);
  return out;
}

const issues = validateImpBoons(IMP_BOONS);
if (issues.length > 0) throw new Error(issues.join("\n"));

/**
 * `R-19.14` — the boon a draw `u` in `[0, 1)` picks: walking the list in ascending id, the
 * first whose cumulative weight is `≥ u × Σweight`, as R-19.5's event draw does.
 */
export function impBoonForDraw(u: number): ImpBoonDef {
  let total = 0;
  for (let i = 0; i < IMP_BOONS.length; i += 1) total += IMP_BOONS[i]!.weight;
  const target = u * total;
  let cumulative = 0;
  for (let i = 0; i < IMP_BOONS.length; i += 1) {
    const boon = IMP_BOONS[i]!;
    cumulative += boon.weight;
    if (cumulative >= target) return boon;
  }
  return IMP_BOONS[IMP_BOONS.length - 1]!;
}

/** The record for `id`, or `undefined`. */
export function impBoonById(id: string): ImpBoonDef | undefined {
  for (let i = 0; i < IMP_BOONS.length; i += 1) {
    if (IMP_BOONS[i]!.id === id) return IMP_BOONS[i];
  }
  return undefined;
}
