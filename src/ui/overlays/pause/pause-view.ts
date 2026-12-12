/**
 * `ui/overlays/pause/pause-view` — the pause menu's figures (`08` §8.1, UI v2 §5.6).
 *
 * - **Header**: the region name, the frozen timer and the run seed's short-id (the run owner
 *   hands the seed to the F2 tally at `Run` mount; the projection carries none).
 * - **Build** (F2): the actives from the projection's `activeAbilities`, each with its level
 *   and what its next step is, then the attributes and passives in pick order from the F2
 *   build tally.
 * - **Run so far** (F2): kills and damage from the F2 run-stat tally, the wave from the
 *   projection's `waveIndex`, and the run's Essence and gold (H8, H8g: the whole Essence the
 *   settle would bank, `R-15.4`, and `goldRunTotal`, `R-23.14`), which the HUD does not show.
 */

import type { UpgradeCategory } from "@/core/content-enums";
import type { UiProjection } from "@/core/contracts";
import { ABILITY_DEFS, SLOTS_ACTIVE_MAX, type AbilityDef } from "@/content/abilities";
import { settledEssence } from "@/services/save";
import { formatRunTimer, formatWhole, regionDisplayName } from "../../hud";
import { EMPTY_RUN_TALLY, type RunTallySnapshot } from "../../store";
import { localizeUpgradeCopy, type UpgradeCopyResolver } from "../level-up/upgrade-copy";
import { pickLocalized, type Locale } from "../../root/kit";
import { fill } from "../overlay-strings";
import { pauseStrings, type PauseStrings } from "./pause-strings";

/** One active ability row. */
export interface PauseActiveRow {
  readonly abilityId: string;
  /** The ability's icon (UI v3 §4.2), or `null` for the monogram fallback. */
  readonly iconId: string | null;
  readonly name: string;
  readonly level: number;
  /** "Next Lv n", "Evolves →" or "Max". */
  readonly next: string;
  /** "Lv n · " plus {@link next}, as the row shows it. */
  readonly levelLine: string;
  /** The track's effect text at this level and the next (`04` §6), for the C15 tooltip. */
  readonly currentText: string | null;
  readonly nextText: string | null;
  /**
   * What the skill does now: its base description, then each upgrade it has taken (levels 2 to
   * the current one) in order, so a max-level mechanic is listed too. Shown inline in the row.
   */
  readonly effectLines: readonly string[];
  /** Level-scaled numbers (attack, cooldown, range, ...), as label and value pairs. */
  readonly stats: readonly PauseSkillStat[];
}

/** One "Attack 36" style figure on an active row. */
export interface PauseSkillStat {
  readonly label: string;
  readonly value: string;
}

/** One attribute or passive, in first-pick order, with its current level. */
export interface PausePickChip {
  readonly upgradeDefId: string;
  readonly label: string;
}

/** One "Run so far" figure. */
export interface PauseStat {
  readonly id: "kills" | "dealt" | "taken" | "wave" | "essence" | "gold";
  readonly label: string;
  readonly value: string;
}

export interface PauseView {
  readonly regionName: string | null;
  readonly timer: string;
  /** `#XXXX`, or `null` before the run owner has supplied a seed. */
  readonly seed: string | null;
  readonly activeCount: string;
  readonly actives: readonly PauseActiveRow[];
  readonly picks: readonly PausePickChip[];
  readonly stats: readonly PauseStat[];
  readonly locale: Locale;
  /** The pause copy in {@link locale}. */
  readonly strings: PauseStrings;
}

/** The categories the inspector lists as chips; actives come from the projection. */
const CHIP_CATEGORY: Readonly<Record<UpgradeCategory, boolean>> = {
  Attribute: true,
  Passive: true,
  NewAbility: false,
  AbilityUpgrade: false,
  Special: false,
};

interface AbilityFacts {
  readonly name: string;
  readonly nameZhHant?: string;
  readonly iconId: string;
  readonly levelMax: number;
  readonly evolves: boolean;
  readonly effectByLevel: ReadonlyMap<number, string>;
  readonly effectByLevelZhHant: ReadonlyMap<number, string>;
  readonly def: AbilityDef;
  readonly description: string;
  readonly descriptionZhHant?: string;
}

let abilityFacts: ReadonlyMap<string, AbilityFacts> | null = null;
function factsFor(id: string): AbilityFacts | undefined {
  if (abilityFacts === null) {
    const built = new Map<string, AbilityFacts>();
    for (const def of ABILITY_DEFS) {
      const zhRows: [number, string][] = [];
      for (const entry of def.upgradeTrack) {
        if (entry.effectTextZhHant !== undefined)
          zhRows.push([entry.level, entry.effectTextZhHant]);
      }
      built.set(def.id, {
        name: def.name,
        ...(def.nameZhHant === undefined ? {} : { nameZhHant: def.nameZhHant }),
        def,
        description: def.description,
        ...(def.descriptionZhHant === undefined
          ? {}
          : { descriptionZhHant: def.descriptionZhHant }),
        iconId: def.iconId,
        levelMax: def.levelMax,
        evolves: def.evolutionIngredientOf.length > 0,
        effectByLevel: new Map(def.upgradeTrack.map((e) => [e.level, e.effectText])),
        effectByLevelZhHant: new Map(zhRows),
      });
    }
    abilityFacts = built;
  }
  return abilityFacts.get(id);
}

/** The track text at `level` in `locale`; a level without localized text keeps English. */
function effectText(facts: AbilityFacts | undefined, level: number, locale: Locale): string | null {
  if (locale === "zh-Hant-TW") {
    const zh = facts?.effectByLevelZhHant.get(level);
    if (zh !== undefined) return zh;
  }
  return facts?.effectByLevel.get(level) ?? null;
}

/** The skill's description, then every upgrade text up to `level`, in `locale`. */
function effectLines(facts: AbilityFacts | undefined, level: number, locale: Locale): string[] {
  if (facts === undefined) return [];
  const lines = [pickLocalized(locale, facts.description, facts.descriptionZhHant)];
  for (let lv = 2; lv <= level; lv += 1) {
    const text = effectText(facts, lv, locale);
    if (text !== null) lines.push(text);
  }
  return lines.filter((line) => line !== "");
}

/** A number to at most one decimal, without a trailing `.0`. */
function num(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
}

/**
 * The skill's level-scaled figures (`04` §6.1, the same cumulative walk as `sim/abilities/stats`;
 * `ui` may not import `sim`). Zero or default figures are left out.
 */
function skillStats(
  facts: AbilityFacts | undefined,
  level: number,
  t: PauseStrings,
  locale: Locale,
): PauseSkillStat[] {
  if (facts === undefined) return [];
  const def = facts.def;
  let damage = def.baseDamage;
  let cadence = 1;
  let range = def.range;
  let radius = def.radiusM;
  let count = def.projectileCount;
  let pierce = def.piercing;
  let chain = def.chainCount;
  for (const e of def.upgradeTrack) {
    if (e.level > level) continue;
    damage *= e.baseDamageMult ?? 1;
    cadence *= (e.attackIntervalMult ?? 1) * (e.cooldownMult ?? 1);
    range += e.rangeAdd ?? 0;
    radius += e.radiusAdd ?? 0;
    count += e.projectileCountAdd ?? 0;
    pierce += e.piercingAdd ?? 0;
    chain += e.chainCountAdd ?? 0;
  }
  const out: PauseSkillStat[] = [];
  if (damage > 0) out.push({ label: t.statDamage, value: num(damage, locale) });
  const base = def.attackIntervalS ?? def.cooldownS ?? def.ultimateCooldownS;
  if (base !== undefined && base > 0) {
    out.push({
      label: t.statCooldown,
      value: fill(t.statSeconds, { n: num(base * cadence, locale) }),
    });
  }
  if (count > 1) out.push({ label: t.statCount, value: num(count, locale) });
  if (range > 0)
    out.push({ label: t.statRange, value: fill(t.statMeters, { n: num(range, locale) }) });
  if (radius > 0)
    out.push({ label: t.statRadius, value: fill(t.statMeters, { n: num(radius, locale) }) });
  if (pierce > 0) out.push({ label: t.statPierce, value: num(pierce, locale) });
  if (chain > 0) out.push({ label: t.statChain, value: num(chain, locale) });
  return out;
}

/** The last four hex digits of the seed after a number sign (`08` §8.1 "seed short-id"). */
export function seedShortId(seed: number): string {
  return `#${(seed >>> 0).toString(16).toUpperCase().padStart(4, "0").slice(-4)}`;
}

/** A damage total in compact form (`18.2K`). */
export function formatCompact(value: number, locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(
    Math.round(value),
  );
}

function activeRow(
  active: UiProjection["activeAbilities"][number],
  t: PauseStrings,
  locale: Locale,
): PauseActiveRow {
  const facts = factsFor(active.abilityId);
  const atMax = facts !== undefined && active.level >= facts.levelMax;
  const next = atMax
    ? facts.evolves
      ? t.evolves
      : t.max
    : fill(t.nextLevel, { level: active.level + 1 });
  return {
    abilityId: active.abilityId,
    iconId: facts?.iconId ?? null,
    name:
      facts === undefined ? active.abilityId : pickLocalized(locale, facts.name, facts.nameZhHant),
    level: active.level,
    next,
    levelLine: `${fill(t.level, { level: active.level })} · ${next}`,
    currentText: effectText(facts, active.level, locale),
    nextText: effectText(facts, active.level + 1, locale),
    effectLines: effectLines(facts, active.level, locale),
    stats: skillStats(facts, active.level, t, locale),
  };
}

function pickChips(
  tally: RunTallySnapshot,
  resolveCopy: UpgradeCopyResolver,
  locale: Locale,
): PausePickChip[] {
  const order: string[] = [];
  const level = new Map<string, number>();
  for (const pick of tally.picks) {
    if (!CHIP_CATEGORY[pick.category]) continue;
    if (!level.has(pick.upgradeDefId)) order.push(pick.upgradeDefId);
    level.set(pick.upgradeDefId, pick.newLevel);
  }
  return order.map((id) => {
    const record = resolveCopy(id as Parameters<UpgradeCopyResolver>[0]);
    const name = record === undefined ? id : localizeUpgradeCopy(record, locale).name;
    const n = level.get(id) ?? 1;
    return { upgradeDefId: id, label: n > 1 ? `${name} ×${n}` : name };
  });
}

export function buildPauseView(
  projection: UiProjection | null,
  tally: RunTallySnapshot = EMPTY_RUN_TALLY,
  resolveCopy: UpgradeCopyResolver = () => undefined,
  locale: Locale = "en-US",
): PauseView {
  const t = pauseStrings(locale);
  const actives = projection?.activeAbilities ?? [];
  return {
    regionName: projection === null ? null : regionDisplayName(projection.regionNameKey, locale),
    timer: formatRunTimer(projection?.runTimeS ?? 0),
    seed: tally.runSeed === null ? null : seedShortId(tally.runSeed),
    activeCount: fill(t.activeCount, { used: actives.length, max: SLOTS_ACTIVE_MAX }),
    actives: actives.map((a) => activeRow(a, t, locale)),
    picks: pickChips(tally, resolveCopy, locale),
    stats: [
      { id: "kills", label: t.kills, value: formatCompact(tally.kills, locale) },
      { id: "dealt", label: t.dealt, value: formatCompact(tally.damageDealt, locale) },
      { id: "taken", label: t.taken, value: formatCompact(tally.damageTaken, locale) },
      {
        id: "wave",
        label: t.wave,
        value: projection?.waveIndex === undefined ? "—" : String(projection.waveIndex),
      },
      {
        id: "essence",
        label: t.essence,
        value: formatWhole(settledEssence(projection?.essenceRunTotal ?? 0)),
      },
      { id: "gold", label: t.gold, value: formatWhole(projection?.goldRunTotal ?? 0) },
    ],
    locale,
    strings: t,
  };
}
