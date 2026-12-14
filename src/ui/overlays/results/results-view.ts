/**
 * `ui/overlays/results/results-view` — the results screen's content (`08` §8.3, UI v2 §5.7).
 * It shows the `RunResultSummary` fields as given; the screen computes no figure (`08` §8.4).
 *
 * - **This run**: six stat cells; Score only in Survival (`R-1.13`), so Classic's sixth cell
 *   is damage dealt. Kills by type, damage, mode and seed sit in the details drawer.
 * - **Essence**: the ledger in `R-15.4` order with the zero-value sources collapsed to one
 *   line.
 * - **Recap** (F5): the picks in order, from the F2 build tally frozen at `RunEnded`.
 */

import type { DefenseUiView, RunResultSummary, RunSummaryOutcome } from "@/core/contracts";
import { defenseStrings, formatRunTimer } from "../../hud";
import type { BuildPick } from "../../store";
import { localizeUpgradeCopy, type UpgradeCopyResolver } from "../level-up/upgrade-copy";
import { classById } from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import { baseItemById, signatureTraitOf } from "@/content/gear";
import type { GearRarity } from "@/content/keys";
import { settledEssence } from "@/services/save";
import {
  fill as fillTemplate,
  formatNumber,
  gearAmountsText,
  gearRarityWord,
  gearStrings,
  monogram,
  pickLocalized,
  type GearAmounts,
  type Locale,
} from "../../root/kit";
import { fill, MODE_KEYS, OUTCOME_KEYS, overlayStrings } from "../overlay-strings";
import {
  ESSENCE_SOURCE_KEYS,
  ESSENCE_SOURCE_ORDER,
  OUTCOME_SUBLINE_KEYS,
  resultsStrings,
  TIER_KEYS,
  TIER_ORDER,
  type ResultsStrings,
} from "./results-strings";

/** One labelled figure. */
export interface ResultsRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** The raw figure, where the screen sums rows (the Essence tick-in). */
  readonly amount?: number;
}

/** An unlocked creature card: the hero's name and its class as the role label. */
export interface ResultsUnlock {
  readonly id: string;
  readonly name: string;
  /** The played class's name; `null` when the creature or its class has no record. */
  readonly role: string | null;
}

/** One F5 recap entry: a two-letter mark and the full name for its title. */
export interface ResultsPick {
  /** The monogram, drawn when the pick has no icon (UI v3 §4.2). */
  readonly mark: string;
  readonly name: string;
  /** The pick's icon, or `null`. */
  readonly iconId: string | null;
  /** The level the pick reached (`BuildPick.newLevel`), shown as "Lv N". */
  readonly level: number;
}

/** The picks of one upgrade, in first-pick order: how often it was taken and the level it reached. */
export interface ResultsPickGroup extends ResultsPick {
  readonly count: number;
}

/** One collected item of the Loot panel: the name, the rarity colour key and the rarity word. */
export interface ResultsLootItem {
  readonly id: string;
  readonly name: string;
  readonly rarity: GearRarity;
  readonly rarityWord: string;
}

/** The Loot panel's collected figures (`08` §16.4, `R-23.14`), from the run's ledger. */
export interface ResultsLootView {
  readonly gold: string;
  readonly items: readonly ResultsLootItem[];
  /** The materials as "3 Ember Shards, 1 Aether Cores", or `null` when none were collected. */
  readonly materials: string | null;
  /** True when the run collected anything: the unbanked notice only matters then. */
  readonly any: boolean;
}

/**
 * What the settle credit did with the loot (`R-23.8`, `R-23.17`), as the save service reports
 * it; `app/run` hands it over once the loot is banked. Declared here as the fields the panel
 * reads, so the report is assignable with no mapping.
 */
export interface ResultsLootSettle {
  /** Items the inventory cap salvaged at once, each with its return (`R-23.8`). */
  readonly salvaged: readonly {
    readonly item: { readonly baseId: string; readonly rarity: GearRarity };
    readonly refund: GearAmounts;
  }[];
  /** Gold past `GOLD_BALANCE_MAX` that was discarded (`R-23.17`). */
  readonly goldDiscarded: number;
  /** Materials past `MATERIAL_STACK_MAX` that were discarded (`R-23.8`). */
  readonly materialsDiscarded: { readonly ember_shard: number; readonly aether_core: number };
  /** Seals the settle paid (`R-23.37`); absent when it paid none or knew no setup. */
  readonly seals?: { readonly warden: number; readonly hardened: number };
  /** Glyphs the settle paid and ink from any overflow (`R-23.41`); absent with no setup. */
  readonly glyphs?: { readonly found: number; readonly dissolvedInk: number };
  /** The equipped weapon's mastery after the settle (`R-23.43`); absent when it counted none. */
  readonly mastery?: {
    readonly baseId: string;
    readonly victories: number;
    readonly rankReached: number | null;
  };
}

/** The Loot panel's collected figures, or `null` for a summary that carries no ledger. */
export function buildLootView(
  summary: RunResultSummary,
  locale: Locale = "en-US",
): ResultsLootView | null {
  const ledger = summary.loot;
  if (ledger === undefined) return null;
  const items = ledger.items.map((drop, index) => {
    const base = baseItemById(drop.baseId);
    return {
      id: `${index}`,
      name:
        base === undefined ? drop.baseId : pickLocalized(locale, base.displayName, base.nameZhHant),
      rarity: drop.rarity,
      rarityWord: gearRarityWord(drop.rarity, locale),
    };
  });
  const sigils = ledger.mendingSigils;
  const anyMaterial = ledger.emberShards > 0 || ledger.aetherCores > 0;
  const materialText = gearAmountsText(
    { ember_shard: ledger.emberShards, aether_core: ledger.aetherCores, gold: 0 },
    locale,
  );
  // R-23.31: collected Mending Sigils are listed after the materials.
  const sigilText = `${formatNumber(sigils, locale)} ${gearStrings(locale).mendingSigils}`;
  const materials =
    sigils > 0 ? (anyMaterial ? `${materialText}, ${sigilText}` : sigilText) : materialText;
  return {
    gold: formatNumber(ledger.gold, locale),
    items,
    materials: anyMaterial || sigils > 0 ? materials : null,
    any: ledger.gold > 0 || anyMaterial || sigils > 0 || items.length > 0,
  };
}

/** The settle's own lines: seals and glyphs paid, gold and materials discarded at a cap, then each overflow salvage. */
export function buildLootSettleLines(
  settle: ResultsLootSettle,
  locale: Locale = "en-US",
): readonly ResultsRow[] {
  const t = resultsStrings(locale);
  const gear = gearStrings(locale);
  const rows: ResultsRow[] = [];
  // R-23.37: the seals this settle paid come first, then the caps' discards.
  const pairs: readonly (readonly [number, string])[] = [
    [settle.seals?.warden ?? 0, gear.wardenSeals],
    [settle.seals?.hardened ?? 0, gear.hardenedSeals],
  ];
  const seals = pairs
    .filter(([amount]) => amount > 0)
    .map(([amount, name]) => `${formatNumber(amount, locale)} ${name}`);
  if (seals.length > 0) {
    rows.push({
      id: "loot-seals",
      label: "",
      value: fillTemplate(t.lootSeals, { seals: seals.join(", ") }),
    });
  }
  // R-23.41: then the glyphs it paid, and the ink the loose glyphs' cap returned.
  if ((settle.glyphs?.found ?? 0) > 0) {
    rows.push({
      id: "loot-glyphs",
      label: "",
      value: fillTemplate(t.lootGlyphs, { count: formatNumber(settle.glyphs?.found ?? 0, locale) }),
    });
  }
  if ((settle.glyphs?.dissolvedInk ?? 0) > 0) {
    rows.push({
      id: "loot-glyph-ink",
      label: "",
      value: fillTemplate(t.lootGlyphInk, {
        ink: `${formatNumber(settle.glyphs?.dissolvedInk ?? 0, locale)} ${gear.ink}`,
      }),
    });
  }
  // R-23.43: then the weapon's mastery, and the signature glyph a new rank paid.
  if (settle.mastery !== undefined) {
    const { baseId, victories, rankReached } = settle.mastery;
    const base = baseItemById(baseId);
    const weapon =
      base === undefined ? baseId : pickLocalized(locale, base.displayName, base.nameZhHant);
    const signature = signatureTraitOf(baseId);
    rows.push({
      id: "loot-mastery",
      label: "",
      value:
        rankReached === null || signature === undefined
          ? fillTemplate(t.lootMastery, { weapon, victories: formatNumber(victories, locale) })
          : fillTemplate(t.lootMasteryRank, {
              weapon,
              rank: rankReached,
              trait: pickLocalized(locale, signature.displayName, signature.nameZhHant),
            }),
    });
  }
  if (settle.goldDiscarded > 0) {
    rows.push({
      id: "loot-discarded-gold",
      label: "",
      value: fillTemplate(t.lootDiscardedGold, {
        amount: formatNumber(settle.goldDiscarded, locale),
      }),
    });
  }
  const materials = [
    ["ember_shard", gear.emberShards],
    ["aether_core", gear.aetherCores],
  ] as const;
  for (const [id, name] of materials) {
    const amount = settle.materialsDiscarded[id];
    if (amount <= 0) continue;
    rows.push({
      id: `loot-discarded-${id}`,
      label: "",
      value: fillTemplate(t.lootDiscardedMaterial, { amount: formatNumber(amount, locale), name }),
    });
  }
  settle.salvaged.forEach((entry, index) => {
    const base = baseItemById(entry.item.baseId);
    const name =
      base === undefined
        ? entry.item.baseId
        : pickLocalized(locale, base.displayName, base.nameZhHant);
    rows.push({
      id: `loot-salvaged-${index}`,
      label: "",
      value: fillTemplate(t.lootSalvaged, { name, refund: gearAmountsText(entry.refund, locale) }),
    });
  });
  return rows;
}

/** The whole screen. */
export interface ResultsView {
  readonly headline: string;
  readonly subline: string;
  readonly outcome: RunSummaryOutcome | null;
  readonly abandoned: boolean;
  /** The six stat cells of the This run window (`08` §8.4 step 2). */
  readonly cells: readonly ResultsRow[];
  /** The details drawer: mode, survival time, damage, before the kills table and identity. */
  readonly details: readonly ResultsRow[];
  /** Kills by tier, nine rows (`R-9.1`). */
  readonly kills: readonly ResultsRow[];
  /** The non-zero ledger sources, in ledger order (`R-15.4`). */
  readonly essenceRows: readonly ResultsRow[];
  /** How many ledger sources were zero, folded into one line. */
  readonly essenceZeroCount: number;
  /** The whole Essence the settle adds, `settledEssence(essenceEarned)` (`R-15.4`), as text. */
  readonly essenceTotal: string;
  /** {@link essenceTotal} as a number: the reveal's running total never passes it. */
  readonly essenceSettled: number;
  readonly unlocks: readonly ResultsUnlock[];
  /** Every pick, in pick order (F5); the screen folds the list. */
  readonly recap: readonly ResultsPick[];
  /** The picks grouped by upgrade, in first-pick order: the screen's at-a-glance build. */
  readonly recapGroups: readonly ResultsPickGroup[];
  /** Seed, mode and content version, for reproducibility (`R-16.8`). */
  readonly identity: readonly ResultsRow[];
  /** The Loot panel's collected figures; `null` when the summary carries no loot ledger. */
  readonly loot: ResultsLootView | null;
  /** The collapsed zero-source line, or `null` when every source earned something. */
  readonly essenceZeroLabel: string | null;
  readonly locale: Locale;
  /** The results copy in {@link locale}. */
  readonly strings: ResultsStrings;
}

/** Shown in place of a figure the run did not measure (a count below zero). */
const NOT_AVAILABLE = "—";

/** A non-negative count as text; anything below zero is "not measured", never printed as a count. */
function formatCount(value: number, locale: Locale): string {
  return value >= 0 ? formatNumber(Math.round(value), locale) : NOT_AVAILABLE;
}

function capitalise(id: string): string {
  return id.length === 0 ? id : `${id.charAt(0).toUpperCase()}${id.slice(1)}`;
}

/** The unlocked creature's hero name and class; the capitalised id when no record exists. */
function unlockCard(id: string, locale: Locale): ResultsUnlock {
  const creature = CHARACTER_DEFS.find((def) => def.id === id);
  const played = creature === undefined ? undefined : classById(creature.classId);
  if (played === undefined) return { id, name: capitalise(id), role: null };
  return {
    id,
    name: pickLocalized(locale, played.heroName, played.heroNameZhHant),
    role: pickLocalized(locale, played.displayName, played.nameZhHant),
  };
}

/**
 * Build the results view. With no summary the screen still opens, with a neutral headline
 * and no figures, so the player is never left without the exit actions.
 */
export function buildResultsView(
  summary: RunResultSummary | null,
  picks: readonly BuildPick[] = [],
  resolveCopy: UpgradeCopyResolver = () => undefined,
  locale: Locale = "en-US",
  defense: Pick<DefenseUiView, "roundsCleared" | "devotionEarned"> | null = null,
): ResultsView {
  const t = resultsStrings(locale);
  const o = overlayStrings(locale);
  const count = (value: number): string => formatCount(value, locale);
  if (summary === null) {
    return {
      headline: t.fallbackHeadline,
      subline: "",
      outcome: null,
      abandoned: false,
      cells: [],
      details: [],
      kills: [],
      essenceRows: [],
      essenceZeroCount: 0,
      essenceTotal: "0",
      essenceSettled: 0,
      unlocks: [],
      recap: [],
      recapGroups: [],
      identity: [],
      loot: null,
      essenceZeroLabel: null,
      locale,
      strings: t,
    };
  }
  const survival = summary.mode === "survival";
  const dealt: ResultsRow = {
    id: "damage-dealt",
    label: t.damageDealt,
    value: count(summary.damageDealt),
  };
  const cells: ResultsRow[] = [
    { id: "run-time", label: t.runTime, value: formatRunTimer(summary.runTimeS) },
    { id: "level", label: t.playerLevel, value: String(summary.playerLevel) },
    { id: "kills", label: t.kills, value: count(summary.totalKills) },
    // Score is the Survival scoreboard only (`R-1.13`); Classic shows damage dealt instead.
    survival ? { id: "score", label: t.score, value: formatNumber(summary.score, locale) } : dealt,
    {
      id: "regions",
      label: t.regionsCleared,
      value: count(summary.regionsCleared),
    },
    {
      id: "bosses",
      label: t.bossesDefeated,
      value: count(summary.bossesDefeated),
    },
  ];
  const details: ResultsRow[] = [{ id: "mode", label: t.mode, value: o[MODE_KEYS[summary.mode]] }];
  if (survival) {
    details.push(
      {
        id: "survival-time",
        label: t.survivalTime,
        value: formatRunTimer(summary.survivalSeconds),
      },
      dealt,
    );
  }
  if (defense !== null) {
    const d = defenseStrings(locale);
    details.push(
      { id: "defense-rounds", label: d.resultRounds, value: count(defense.roundsCleared) },
      { id: "defense-devotion", label: d.resultDevotion, value: count(defense.devotionEarned) },
    );
  }
  details.push({
    id: "damage-taken",
    label: t.damageTaken,
    value: count(summary.damageTaken),
  });

  const recap: ResultsPick[] = picks.map((pick) => {
    const record = resolveCopy(pick.upgradeDefId);
    const name =
      record === undefined ? pick.upgradeDefId : localizeUpgradeCopy(record, locale).name;
    return { mark: monogram(name), name, iconId: record?.iconId ?? null, level: pick.newLevel };
  });
  const groups = new Map<string, ResultsPickGroup>();
  picks.forEach((pick, index) => {
    const entry = recap[index] as ResultsPick;
    const seen = groups.get(pick.upgradeDefId);
    groups.set(
      pick.upgradeDefId,
      seen === undefined
        ? { ...entry, count: 1 }
        : { ...seen, count: seen.count + 1, level: Math.max(seen.level, entry.level) },
    );
  });

  const essenceRows: ResultsRow[] = [];
  let essenceZeroCount = 0;
  for (const source of ESSENCE_SOURCE_ORDER) {
    const amount = summary.essenceBySource[source];
    if (amount === 0) {
      essenceZeroCount += 1;
      continue;
    }
    essenceRows.push({
      id: `essence-${source}`,
      label: t[ESSENCE_SOURCE_KEYS[source]],
      value: formatNumber(Math.round(amount * 10) / 10, locale),
      amount,
    });
  }

  return {
    headline: o[OUTCOME_KEYS[summary.outcome]],
    subline: t[OUTCOME_SUBLINE_KEYS[summary.outcome]],
    outcome: summary.outcome,
    abandoned: summary.outcome === "abandoned",
    cells,
    details,
    kills: TIER_ORDER.map((tier) => ({
      id: `kills-${tier}`,
      label: t[TIER_KEYS[tier]],
      value: count(summary.killsByTier[tier]),
    })),
    essenceRows,
    essenceZeroCount,
    essenceTotal: formatNumber(settledEssence(summary.essenceEarned), locale),
    essenceSettled: settledEssence(summary.essenceEarned),
    unlocks: summary.unlocksEarned.map((id) => unlockCard(id, locale)),
    recap,
    recapGroups: [...groups.values()],
    identity: [
      { id: "seed", label: t.seed, value: String(summary.runSeed) },
      {
        id: "content-version",
        label: t.contentVersion,
        value: summary.contentVersion,
      },
    ],
    loot: buildLootView(summary, locale),
    essenceZeroLabel:
      essenceZeroCount === 0
        ? null
        : essenceZeroCount === 1
          ? t.zeroSourceOne
          : fill(t.zeroSourcesMany, { count: essenceZeroCount }),
    locale,
    strings: t,
  };
}

/**
 * The Essence total shown while the first `tick` rows have ticked in (`08` §8.4 step 3): the
 * settled whole Essence of their sum, never above the view's settled total (`R-15.4`).
 */
export function revealEssenceTotal(view: ResultsView, tick: number): string {
  let total = 0;
  for (let i = 0; i < tick && i < view.essenceRows.length; i += 1) {
    total += view.essenceRows[i]?.amount ?? 0;
  }
  return formatNumber(Math.min(settledEssence(total), view.essenceSettled), view.locale);
}
