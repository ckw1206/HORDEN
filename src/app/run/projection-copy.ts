/**
 * `app/run/projection-copy` — an immutable copy of the sim's reused projection. L6.
 *
 * `publishUiProjectionIfDue` fills one caller-owned object in place so the sim allocates
 * nothing per publish. The UI store compares by reference and treats a pushed projection as
 * immutable (`ui/store`), so each push needs its own object. The copy happens only when the
 * throttle says a publish is due (edges and the heartbeat, `02` §9.2), never per frame.
 */

import type { UiProjection } from "@/core/contracts";

/** A deep copy of `source`, safe to hand to the store and never touched again. */
export function copyProjection(source: Readonly<UiProjection>): UiProjection {
  const copy: UiProjection = {
    phase: source.phase,
    hp: source.hp,
    hpMax: source.hpMax,
    shield: source.shield,
    level: source.level,
    xp: source.xp,
    xpToNext: source.xpToNext,
    runTimeS: source.runTimeS,
    regionIndex: source.regionIndex,
    objective: source.objective,
    essenceRunTotal: source.essenceRunTotal,
    goldRunTotal: source.goldRunTotal,
    activeAbilities: source.activeAbilities.map((row) => ({ ...row })),
    ultimate: { ...source.ultimate },
    dash: { ...source.dash },
    regionNameKey: source.regionNameKey,
  };
  if (source.stun !== undefined) copy.stun = { ...source.stun };
  if (source.arrowAttribute !== undefined) copy.arrowAttribute = source.arrowAttribute;
  if (source.boons !== undefined) copy.boons = source.boons.map((row) => ({ ...row }));
  if (source.waveIndex !== undefined) copy.waveIndex = source.waveIndex;
  if (source.portal !== undefined) copy.portal = { ...source.portal };
  if (source.boss !== undefined) copy.boss = { ...source.boss };
  if (source.round !== undefined) {
    copy.round = { index: source.round.index };
    if (source.round.event !== undefined) copy.round.event = { ...source.round.event };
  }
  if (source.choice !== undefined) {
    copy.choice = {
      source: source.choice.source,
      level: source.choice.level,
      candidates: source.choice.candidates.map((candidate) => ({ ...candidate })),
      rerolls: source.choice.rerolls,
      banishes: source.choice.banishes,
    };
    if (source.choice.roundIndex !== undefined) copy.choice.roundIndex = source.choice.roundIndex;
    if (source.choice.rangesM !== undefined) copy.choice.rangesM = [...source.choice.rangesM];
  }
  return copy;
}
