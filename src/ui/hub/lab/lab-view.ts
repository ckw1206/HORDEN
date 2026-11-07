/**
 * `ui/hub/lab/lab-view` — the view-model of `UpgradeLaboratory` (`08` §4.3), built from the
 * durable profile and `META_UPGRADE_DEFS`. The state order is `05` §9.4's: a maxed row reads
 * "Max level" even at a zero balance. "Effect capped" is orthogonal to the three states: it
 * marks a buyable level whose next sum crosses the `R-15.9` clamp, and the delta shown for
 * that level is the clamped one (`R-15.13`: the sum, not a product).
 */

import { META_STAT_MULT_CAP, META_UPGRADE_DEFS, type MetaUpgradeDef } from "@/content/meta";
import type { ProfileReadModel } from "@/core/contracts";
import { LAB_STRINGS } from "./lab-strings";

export type LabRowState = "purchasable" | "maxed" | "insufficient";

export interface LabRowView {
  readonly id: MetaUpgradeDef["id"];
  readonly name: string;
  readonly description: string;
  readonly iconId: string;
  /** The durable level (`05` §9.4). */
  readonly level: number;
  readonly levelMax: number;
  readonly state: LabRowState;
  /** `R-15.5` — the price of the next level, or `null` at the maximum. */
  readonly price: number | null;
  /** The next level's effective delta, e.g. "+4%"; `null` at the maximum. */
  readonly effectDelta: string | null;
  readonly capped: boolean;
  /** The Buy control's label: "Buy", "Max level" or "Insufficient Essence — need N". */
  readonly buyLabel: string;
}

export interface LabView {
  readonly essenceBalance: number;
  readonly rows: readonly LabRowView[];
}

/** Sums within this distance of the clamp count as equal (`0.04 × 7` carries float noise). */
const EPS = 1e-9;
const CLAMP = META_STAT_MULT_CAP - 1;

function statSum(profile: ProfileReadModel, stat: MetaUpgradeDef["stat"], bump: string): number {
  let sum = 0;
  for (const def of META_UPGRADE_DEFS) {
    if (def.stat !== stat) continue;
    sum += def.effectPerLevel * (profile.metaLevels[def.id] + (def.id === bump ? 1 : 0));
  }
  return sum;
}

function percent(fraction: number): string {
  const value = Math.round(fraction * 10000) / 100;
  return `+${value}%`;
}

function rowFor(def: MetaUpgradeDef, profile: ProfileReadModel): LabRowView {
  const level = profile.metaLevels[def.id];
  const base = {
    id: def.id,
    name: def.displayName,
    description: def.description,
    iconId: def.iconId,
    level,
    levelMax: def.levelMax,
  };
  if (level >= def.levelMax) {
    return {
      ...base,
      state: "maxed",
      price: null,
      effectDelta: null,
      capped: false,
      buyLabel: LAB_STRINGS.max,
    };
  }
  const price = def.costBase * (level + 1);
  const before = statSum(profile, def.stat, "");
  const after = statSum(profile, def.stat, def.id);
  const delta = Math.min(after, CLAMP) - Math.min(before, CLAMP);
  const affordable = profile.essenceBalance >= price;
  return {
    ...base,
    state: affordable ? "purchasable" : "insufficient",
    price,
    effectDelta: percent(Math.max(delta, 0)),
    capped: after > CLAMP + EPS,
    buyLabel: affordable ? LAB_STRINGS.buy : `${LAB_STRINGS.needPrefix} ${price}`,
  };
}

/** One row per authored upgrade, in `META_UPGRADE_DEFS` order. */
export function buildLabView(profile: ProfileReadModel): LabView {
  return {
    essenceBalance: profile.essenceBalance,
    rows: META_UPGRADE_DEFS.map((def) => rowFor(def, profile)),
  };
}
