/**
 * `ui/hud/hud-view` — formatting for the HUD (`08` §6.2): the HUD formats projection
 * values and never computes game state (`08` §6.1). A bar's fill is a display ratio.
 */

import { settledEssence } from "@/services/save";
import type { HudFields } from "../store";

/** The HUD's drawn values. */
export interface HudView {
  readonly hpText: string;
  readonly hpFillPct: number;
  readonly shieldText: string | null;
  readonly shieldFillPct: number;
  readonly levelText: string;
  readonly xpText: string;
  readonly xpFillPct: number;
  /** H2 at the level cap: the bar is full and reads "MAX" (`R-9.6`). */
  readonly xpMaxed: boolean;
  readonly timerText: string;
  /** H8: the whole Essence the settle would bank for the run so far (`08` §6.2, `R-15.4`). */
  readonly essenceText: string;
  /** The gold collected so far this run, as text (`08` §16.4, `R-23.14`). */
  readonly goldText: string;
}

/** `value / max` as a percentage clamped to `[0, 100]`; `0` when `max` is not positive. */
export function fillPercent(value: number, max: number): number {
  if (!(max > 0) || !(value > 0)) return 0;
  const pct = (value / max) * 100;
  return pct > 100 ? 100 : pct;
}

/** A stat as a whole number; rounded up so a living player never reads `0` (`08` §6.2 H1). */
export function formatWhole(value: number): string {
  return Number.isFinite(value) && value > 0 ? String(Math.ceil(value)) : "0";
}

/** `runTimeS` as `mm:ss` (`08` §6.2 H3). Minutes keep growing past 59. */
export function formatRunTimer(runTimeS: number): string {
  const total = Number.isFinite(runTimeS) && runTimeS > 0 ? Math.floor(runTimeS) : 0;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Build the HUD's drawn values from the projection fields. `xpToNext <= 0` is read as the
 * level cap: the bar shows full and "MAX" with no fill creep (`08` §6.2 H2, `R-9.6`).
 */
export function buildHudView(fields: HudFields, maxLabel: string): HudView {
  const xpMaxed = !(fields.xpToNext > 0);
  return {
    hpText: `${formatWhole(fields.hp)} / ${formatWhole(fields.hpMax)}`,
    hpFillPct: fillPercent(fields.hp, fields.hpMax),
    shieldText: fields.shield > 0 ? `+${formatWhole(fields.shield)}` : null,
    shieldFillPct: fillPercent(fields.shield, fields.hpMax),
    levelText: String(fields.level),
    xpText: xpMaxed ? maxLabel : `${formatWhole(fields.xp)} / ${formatWhole(fields.xpToNext)}`,
    xpFillPct: xpMaxed ? 100 : fillPercent(fields.xp, fields.xpToNext),
    xpMaxed,
    timerText: formatRunTimer(fields.runTimeS),
    essenceText: formatWhole(settledEssence(fields.essenceRunTotal)),
    goldText: formatWhole(fields.goldRunTotal),
  };
}
