/** `sim/defense` — barrel: the goddess defense run state, commands and effects (D-682). */
export {
  applyDefenseCommand,
  buyRefusal,
  kindlingCost,
  kindlingRefusal,
  reviveCost,
  reviveRefusal,
} from "./commands";
export type { CommandRefusal, DefenseCommand } from "./commands";
export { boltRangeM, deriveStats, nextTierCost, roundIsBoss, roundMultipliers } from "./effects";
export type { Derived } from "./effects";
export {
  MAX_MARKS,
  NO_TICK,
  createDefenseState,
  defenseHash,
  prepSecondsLeft,
  tierOf,
} from "./state";
export type { DefensePhase, DefenseState } from "./state";
export {
  LANES,
  beginEclipse,
  brazierLit,
  anchorX,
  anchorZ,
  brazierX,
  brazierZ,
  dropOffering,
  eclipseOn,
  endRoundField,
  fillMarks,
  stepField,
} from "./field";
