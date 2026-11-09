/**
 * `ui/hud/run-extras-view` — formatting for the P2 HUD elements (`08` §6.2 H4, H9–H12, H14).
 * Every value is a display ratio or a label of a projection field; none is a game rule.
 */

import { WAVES_PER_WAVE_REGION } from "@/content/balance";
import { BOSS_PHASE_COUNT } from "@/content/bosses";
import { VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import { fillPercent } from "./hud-view";

/** The display name of a `RegionDef.id` (`07` §2, H4), or `null` for an unknown or empty key. */
export function regionDisplayName(regionNameKey: string): string | null {
  for (let i = 0; i < VERDANT_REGIONS.length; i += 1) {
    const region = VERDANT_REGIONS[i];
    if (region !== undefined && region.id === regionNameKey) return region.displayName;
  }
  return null;
}

/** One wave-strip segment: finished, the current wave, or still to come (`08` §6.7). */
export interface WaveSegmentView {
  readonly index: number;
  readonly state: "done" | "current" | "pending";
  /** The last segment is the elite wave (`R-1.7`). */
  readonly elite: boolean;
}

/** `WAVES_PER_WAVE_REGION` segments; those below `waveIndex` are done and segment `waveIndex` is current. */
export function buildWaveSegments(
  waveIndex: number,
  total: number = WAVES_PER_WAVE_REGION,
): readonly WaveSegmentView[] {
  const out: WaveSegmentView[] = [];
  for (let i = 1; i <= total; i += 1) {
    out.push({
      index: i,
      state: i < waveIndex ? "done" : i === waveIndex ? "current" : "pending",
      elite: i === total,
    });
  }
  return out;
}

/** The boss bar's drawn values (H9, H10). */
export interface BossBarModel {
  readonly hpFillPct: number;
  readonly hpText: string;
  readonly phase: number;
  readonly phaseCount: number;
  /** One flag per pip: lit pips are `1..phase` (`08` §6.6). */
  readonly pipsLit: readonly boolean[];
  /** `BossDef.displayName` from the projection, or `null` when a projection omits it. */
  readonly name: string | null;
  /** `R-12.7`'s enrage flag: the bar carries a persistent "Enraged" tag (`08` §6.6). */
  readonly enraged: boolean;
}

export function buildBossBarView(
  boss: {
    readonly phase: number;
    readonly hp: number;
    readonly hpMax: number;
    readonly displayName?: string | undefined;
    readonly enraged?: boolean | undefined;
  },
  phaseCount: number = BOSS_PHASE_COUNT,
): BossBarModel {
  const pipsLit: boolean[] = [];
  for (let i = 1; i <= phaseCount; i += 1) pipsLit.push(i <= boss.phase);
  const hp = boss.hp > 0 ? Math.ceil(boss.hp) : 0;
  const hpMax = boss.hpMax > 0 ? Math.ceil(boss.hpMax) : 0;
  return {
    hpFillPct: fillPercent(boss.hp, boss.hpMax),
    hpText: `${hp} / ${hpMax}`,
    phase: boss.phase,
    phaseCount,
    pipsLit,
    name: boss.displayName !== undefined && boss.displayName !== "" ? boss.displayName : null,
    enraged: boss.enraged === true,
  };
}

/** The portal ring's fill, `chargeTicks / chargeTicksMax` as a percentage (H12). */
export function portalFillPercent(portal: {
  readonly chargeTicks: number;
  readonly chargeTicksMax: number;
}): number {
  return fillPercent(portal.chargeTicks, portal.chargeTicksMax);
}

/** The dash pips' drawn values (H14). */
export interface DashModel {
  readonly charges: number;
  readonly chargesMax: number;
  /** Per pip: `lit`, `recharging` (the next pip, while below max) or `empty`. */
  readonly pips: readonly ("lit" | "recharging" | "empty")[];
  /** Share of the recharge still to run, `0..100`; drives the radial sweep over the recharging pip. */
  readonly rechargeLeftPct: number;
}

export function buildDashView(dash: {
  readonly charges: number;
  readonly chargesMax: number;
  readonly rechargeLeft: number;
  readonly rechargeMax: number;
}): DashModel {
  const pips: ("lit" | "recharging" | "empty")[] = [];
  for (let i = 0; i < dash.chargesMax; i += 1) {
    pips.push(i < dash.charges ? "lit" : i === dash.charges ? "recharging" : "empty");
  }
  return {
    charges: dash.charges,
    chargesMax: dash.chargesMax,
    pips,
    rechargeLeftPct:
      dash.charges < dash.chargesMax ? fillPercent(dash.rechargeLeft, dash.rechargeMax) : 0,
  };
}
