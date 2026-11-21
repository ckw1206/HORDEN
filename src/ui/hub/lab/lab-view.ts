/**
 * `ui/hub/lab/lab-view` — the view-model of `UpgradeLaboratory` (`08` §4.3), built from the
 * durable profile and `META_UPGRADE_DEFS`. The state order is `05` §9.4's: a maxed row reads
 * "Max level" even at a zero balance. "Effect capped" is orthogonal to the three states: it
 * marks a buyable level whose next sum crosses the `R-15.9` clamp, and the delta shown for
 * that level is the clamped one (`R-15.13`: the sum, not a product). An upgrade is
 * account-wide, so a row names each class its stat does nothing for (`R-20.12`).
 */

import { CLASS_DEFS, critStatInert } from "@/content/classes";
import { META_STAT_MULT_CAP, META_UPGRADE_DEFS, type MetaUpgradeDef } from "@/content/meta";
import type { ProfileReadModel } from "@/core/contracts";
import {
  DEFAULT_LOCALE,
  fill,
  formatNumber,
  monogram,
  pickLocalized,
  type Locale,
} from "../../root/kit";
import type { LabRefusal } from "./lab-store";
import { labStrings, REFUSAL_KEY, type LabStrings } from "./lab-strings";

export type LabRowState = "purchasable" | "maxed" | "insufficient";

export interface LabRowView {
  readonly id: MetaUpgradeDef["id"];
  readonly name: string;
  readonly description: string;
  readonly iconId: string;
  /** The slot's placeholder until art lands (UI v2 §3.3). */
  readonly monogram: string;
  /** The durable level (`05` §9.4). */
  readonly level: number;
  readonly levelMax: number;
  readonly state: LabRowState;
  /** `R-15.5` — the price of the next level, or `null` at the maximum. */
  readonly price: number | null;
  /** The next level's effective delta, e.g. "+4%"; `null` at the maximum. */
  readonly effectDelta: string | null;
  /** The price as shown, in the locale's digits; "—" at the maximum. */
  readonly priceText: string;
  readonly capped: boolean;
  /** "No effect for the {class}" for each class the stat does nothing for (`R-20.12`), else `null`. */
  readonly inert: string | null;
  /** The first purchasable row holds the view's one primary (gold) action (UI v2 §5.3). */
  readonly primary: boolean;
  /** The Purchase control's label: "Purchase", "Max level" or "Insufficient Essence — need N". */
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

function percent(fraction: number, locale: Locale): string {
  return `+${formatNumber(Math.round(fraction * 10000) / 100, locale)}%`;
}

function inertText(
  stat: MetaUpgradeDef["stat"],
  strings: LabStrings,
  locale: Locale,
): string | null {
  const lines: string[] = [];
  for (const def of CLASS_DEFS) {
    if (!critStatInert(def, stat)) continue;
    lines.push(
      fill(strings.noEffectFor, { class: pickLocalized(locale, def.displayName, def.nameZhHant) }),
    );
  }
  return lines.length === 0 ? null : lines.join(" · ");
}

function rowFor(
  def: MetaUpgradeDef,
  profile: ProfileReadModel,
  strings: LabStrings,
  locale: Locale,
): LabRowView {
  const level = profile.metaLevels[def.id];
  const name = pickLocalized(locale, def.displayName, def.nameZhHant);
  const base = {
    id: def.id,
    name,
    description: pickLocalized(locale, def.description, def.descriptionZhHant),
    iconId: def.iconId,
    monogram: monogram(name),
    level,
    levelMax: def.levelMax,
    inert: inertText(def.stat, strings, locale),
  };
  if (level >= def.levelMax) {
    return {
      ...base,
      state: "maxed",
      price: null,
      effectDelta: null,
      priceText: "—",
      capped: false,
      primary: false,
      buyLabel: strings.max,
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
    effectDelta: percent(Math.max(delta, 0), locale),
    priceText: formatNumber(price, locale),
    capped: after > CLAMP + EPS,
    primary: false,
    buyLabel: affordable ? strings.buy : `${strings.needPrefix} ${formatNumber(price, locale)}`,
  };
}

/**
 * One row per authored upgrade, in `META_UPGRADE_DEFS` order. The first purchasable row is
 * the primary one; every other Purchase is secondary (UI v2 §2, one primary per view).
 */
export function buildLabView(profile: ProfileReadModel, locale: Locale = DEFAULT_LOCALE): LabView {
  const strings = labStrings(locale);
  const rows = META_UPGRADE_DEFS.map((def) => rowFor(def, profile, strings, locale));
  const first = rows.findIndex((row) => row.state === "purchasable");
  return {
    essenceBalance: profile.essenceBalance,
    rows: first < 0 ? rows : rows.map((row, i) => (i === first ? { ...row, primary: true } : row)),
  };
}

/** The C13 toast after a purchase: "Upgrade purchased · <name> L/max", the level read durable. */
export function labToastText(
  id: MetaUpgradeDef["id"],
  profile: ProfileReadModel,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const strings = labStrings(locale);
  const def = META_UPGRADE_DEFS.find((candidate) => candidate.id === id);
  if (def === undefined) return strings.purchased;
  return `${strings.purchased} · ${pickLocalized(locale, def.displayName, def.nameZhHant)} ${profile.metaLevels[id]}/${def.levelMax}`;
}

/** The C13 notice line for a refused purchase (`08` §4.6). */
export function labRefusalText(reason: LabRefusal, locale: Locale = DEFAULT_LOCALE): string {
  return labStrings(locale)[REFUSAL_KEY[reason]];
}
