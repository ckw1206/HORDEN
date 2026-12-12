/**
 * `ui/hub/bestiary/bestiary-view` — the Bestiary's entries as data (D-667): each entry's name,
 * blurb and base stats for a locale, and whether this device has seen it. Pure; stats are read
 * from the content records, so a rebalance shows here without an edit.
 */

import { BESTIARY_ENTRIES, type BestiaryEntryRef } from "@/core/contracts";
import { BOSS_DEFS } from "@/content/bosses";
import { ENEMY_DEFS } from "@/content/enemies";
import type { Locale } from "../../root/kit";
import { bestiaryStrings, type BestiaryStrings } from "./bestiary-strings";

/** One stat line of an entry. */
export interface BestiaryStatView {
  readonly id: "health" | "damage" | "speed";
  readonly label: string;
  readonly value: string;
}

/** One entry of the codex, ready to draw. A not-yet-seen entry carries no name or stats. */
export interface BestiaryEntryView {
  readonly id: string;
  readonly kind: BestiaryEntryRef["kind"];
  readonly kindLabel: string;
  readonly seen: boolean;
  readonly name: string;
  readonly blurb: string;
  readonly stats: readonly BestiaryStatView[];
}

/** Round to one decimal place, dropping a trailing `.0`. */
function num(value: number): string {
  return String(Math.round(value * 10) / 10);
}

interface RawStats {
  readonly health: number | undefined;
  readonly damage: number | undefined;
  readonly speed: number | undefined;
}

const NO_STATS: RawStats = { health: undefined, damage: undefined, speed: undefined };

/** Stat readers by entry kind. */
const STAT_READERS: Readonly<Record<string, (id: string) => RawStats>> = {
  enemy: (id) => {
    const def = ENEMY_DEFS.find((candidate) => candidate.id === id);
    return { health: def?.stats.maxHealth, damage: def?.stats.damage, speed: def?.stats.moveSpeed };
  },
  boss: (id) => {
    const def = BOSS_DEFS.find((candidate) => candidate.id === id);
    return { health: def?.baseMaxHealth, damage: def?.baseDamage, speed: def?.moveSpeedMps };
  },
};

function statsOf(entry: BestiaryEntryRef, strings: BestiaryStrings): readonly BestiaryStatView[] {
  const { health, damage, speed } = STAT_READERS[entry.kind]?.(entry.id) ?? NO_STATS;
  const stats: BestiaryStatView[] = [];
  if (health !== undefined) {
    stats.push({ id: "health", label: strings.stat_health, value: num(health) });
  }
  if (damage !== undefined) {
    stats.push({ id: "damage", label: strings.stat_damage, value: num(damage) });
  }
  if (speed !== undefined) {
    stats.push({ id: "speed", label: strings.stat_speed, value: `${num(speed)} m/s` });
  }
  return stats;
}

/** The codex for `locale`, given the ids this device has seen. */
export function buildBestiary(
  seen: readonly string[],
  locale: Locale,
): readonly BestiaryEntryView[] {
  const strings = bestiaryStrings(locale);
  return BESTIARY_ENTRIES.map((entry) => {
    const known = seen.includes(entry.id);
    return {
      id: entry.id,
      kind: entry.kind,
      kindLabel: strings[`kind_${entry.kind}`],
      seen: known,
      name: known ? strings[`name_${entry.id}` as keyof BestiaryStrings] : strings.unknown,
      blurb: known ? strings[`blurb_${entry.id}` as keyof BestiaryStrings] : strings.unknownBlurb,
      stats: known ? statsOf(entry, strings) : [],
    };
  });
}

/** How many entries `seen` covers (ids no entry knows are ignored). */
export function discoveredCount(seen: readonly string[]): number {
  return BESTIARY_ENTRIES.filter((entry) => seen.includes(entry.id)).length;
}

/** The "{seen} / {total} discovered" line. */
export function bestiaryProgress(strings: BestiaryStrings, seen: readonly string[]): string {
  return strings.progress
    .replace("{seen}", String(discoveredCount(seen)))
    .replace("{total}", String(BESTIARY_ENTRIES.length));
}
