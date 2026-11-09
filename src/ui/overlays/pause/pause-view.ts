/**
 * `ui/overlays/pause/pause-view` — the pause menu's figures (`08` §8.1, UI v2 §5.6).
 *
 * - **Header**: the region name, the frozen timer and the run seed's short-id (the run owner
 *   hands the seed to the F2 tally at `Run` mount; the projection carries none).
 * - **Build** (F2): the actives from the projection's `activeAbilities`, each with its level
 *   and what its next step is, then the attributes and passives in pick order from the F2
 *   build tally.
 * - **Run so far** (F2): kills and damage from the F2 run-stat tally, the wave from the
 *   projection's `waveIndex`.
 */

import type { UpgradeCategory } from "@/core/content-enums";
import type { UiProjection } from "@/core/contracts";
import { ABILITY_DEFS, SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { formatRunTimer, regionDisplayName } from "../../hud";
import { EMPTY_RUN_TALLY, type RunTallySnapshot } from "../../store";
import type { UpgradeCopyResolver } from "../level-up/upgrade-copy";
import { PAUSE_STRINGS } from "./pause-strings";

/** One active ability row. */
export interface PauseActiveRow {
  readonly abilityId: string;
  readonly name: string;
  readonly level: number;
  /** "Next Lv n", "Evolves →" or "Max". */
  readonly next: string;
  /** The track's effect text at this level and the next (`04` §6), for the C15 tooltip. */
  readonly currentText: string | null;
  readonly nextText: string | null;
}

/** One attribute or passive, in first-pick order, with its current level. */
export interface PausePickChip {
  readonly upgradeDefId: string;
  readonly label: string;
}

/** One "Run so far" figure. */
export interface PauseStat {
  readonly id: "kills" | "dealt" | "taken" | "wave";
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
  readonly levelMax: number;
  readonly evolves: boolean;
  readonly effectByLevel: ReadonlyMap<number, string>;
}

let abilityFacts: ReadonlyMap<string, AbilityFacts> | null = null;
function factsFor(id: string): AbilityFacts | undefined {
  if (abilityFacts === null) {
    const built = new Map<string, AbilityFacts>();
    for (const def of ABILITY_DEFS) {
      built.set(def.id, {
        name: def.name,
        levelMax: def.levelMax,
        evolves: def.evolutionIngredientOf.length > 0,
        effectByLevel: new Map(def.upgradeTrack.map((e) => [e.level, e.effectText])),
      });
    }
    abilityFacts = built;
  }
  return abilityFacts.get(id);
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

function activeRow(active: UiProjection["activeAbilities"][number]): PauseActiveRow {
  const facts = factsFor(active.abilityId);
  const atMax = facts !== undefined && active.level >= facts.levelMax;
  return {
    abilityId: active.abilityId,
    name: facts?.name ?? active.abilityId,
    level: active.level,
    next: atMax
      ? facts.evolves
        ? PAUSE_STRINGS.evolves
        : PAUSE_STRINGS.max
      : PAUSE_STRINGS.nextLevel(active.level + 1),
    currentText: facts?.effectByLevel.get(active.level) ?? null,
    nextText: facts?.effectByLevel.get(active.level + 1) ?? null,
  };
}

function pickChips(tally: RunTallySnapshot, resolveCopy: UpgradeCopyResolver): PausePickChip[] {
  const order: string[] = [];
  const level = new Map<string, number>();
  for (const pick of tally.picks) {
    if (!CHIP_CATEGORY[pick.category]) continue;
    if (!level.has(pick.upgradeDefId)) order.push(pick.upgradeDefId);
    level.set(pick.upgradeDefId, pick.newLevel);
  }
  return order.map((id) => {
    const name = resolveCopy(id as Parameters<UpgradeCopyResolver>[0])?.name ?? id;
    const n = level.get(id) ?? 1;
    return { upgradeDefId: id, label: n > 1 ? `${name} ×${n}` : name };
  });
}

export function buildPauseView(
  projection: UiProjection | null,
  tally: RunTallySnapshot = EMPTY_RUN_TALLY,
  resolveCopy: UpgradeCopyResolver = () => undefined,
): PauseView {
  const actives = projection?.activeAbilities ?? [];
  return {
    regionName: projection === null ? null : regionDisplayName(projection.regionNameKey),
    timer: formatRunTimer(projection?.runTimeS ?? 0),
    seed: tally.runSeed === null ? null : seedShortId(tally.runSeed),
    activeCount: PAUSE_STRINGS.activeCount(actives.length, SLOTS_ACTIVE_MAX),
    actives: actives.map(activeRow),
    picks: pickChips(tally, resolveCopy),
    stats: [
      { id: "kills", label: PAUSE_STRINGS.kills, value: String(tally.kills) },
      { id: "dealt", label: PAUSE_STRINGS.dealt, value: formatCompact(tally.damageDealt) },
      { id: "taken", label: PAUSE_STRINGS.taken, value: formatCompact(tally.damageTaken) },
      {
        id: "wave",
        label: PAUSE_STRINGS.wave,
        value: projection?.waveIndex === undefined ? "—" : String(projection.waveIndex),
      },
    ],
  };
}
