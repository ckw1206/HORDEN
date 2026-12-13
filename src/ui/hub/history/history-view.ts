/**
 * `ui/hub/history/history-view` — the view-model of the History tab (`08` §4.4a). Pure: a
 * formatting of the port's play history (`12` §17), newest first as stored, with no rule of its
 * own. Each row carries the run's date, hero, mode, difficulty, outcome, time and kills.
 */

import { classById } from "@/content/classes";
import { CHARACTER_DEFS, type CharacterDef } from "@/content/creatures";
import type { RunHistoryEntry } from "@/core/contracts";
import { formatRunTimer } from "../../hud";
import { OUTCOME_KEYS, overlayStrings } from "../../overlays";
import { DEFAULT_LOCALE, formatNumber, pickLocalized, type Locale } from "../../root/kit";
import { hubStrings } from "../hub-strings";

/** One run as the list shows it. */
export interface HistoryRowView {
  readonly id: string;
  /** The run's end, as a date and time in `locale`. */
  readonly date: string;
  /** The played class's hero name (`ClassDef.heroName`); the stored id when the roster no longer has it. */
  readonly hero: string;
  readonly mode: string;
  readonly difficulty: string;
  readonly outcome: string;
  readonly outcomeKind: RunHistoryEntry["summary"]["outcome"];
  /** Time survived, `mm:ss` like the HUD timer. */
  readonly time: string;
  readonly kills: string;
  readonly level: string;
}

/** What a value the run did not tally renders as (UI v2 C12). */
const NO_VALUE = "—";

const dateFormats = new Map<Locale, Intl.DateTimeFormat>();

function formatDate(epochMs: number, locale: Locale): string {
  let format = dateFormats.get(locale);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    dateFormats.set(locale, format);
  }
  return format.format(epochMs);
}

/** The rows, in the stored order (newest first). */
export function buildHistoryRows(
  runs: readonly RunHistoryEntry[],
  locale: Locale = DEFAULT_LOCALE,
  characters: readonly CharacterDef[] = CHARACTER_DEFS,
): readonly HistoryRowView[] {
  const hub = hubStrings(locale);
  const o = overlayStrings(locale);
  return runs.map((run) => {
    const def = characters.find((c) => c.id === run.creatureId);
    const played = def === undefined ? undefined : classById(def.classId);
    const summary = run.summary;
    return {
      id: run.id,
      date: formatDate(run.endedAt, locale),
      hero:
        played === undefined
          ? run.creatureId
          : pickLocalized(locale, played.heroName, played.heroNameZhHant),
      mode: hub[`mode_${summary.mode}`],
      difficulty: hub[`difficulty_${run.difficulty}`],
      outcome: o[OUTCOME_KEYS[summary.outcome]],
      outcomeKind: summary.outcome,
      time: formatRunTimer(summary.survivalSeconds),
      kills: summary.totalKills < 0 ? NO_VALUE : formatNumber(summary.totalKills, locale),
      level: formatNumber(summary.playerLevel, locale),
    };
  });
}
