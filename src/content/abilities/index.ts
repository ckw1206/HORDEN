/**
 * `content/abilities` — the `AbilityDef` catalogue barrel (`04` §3, `11` §5.2,
 * L1). It re-exports the record type, the rulebook constants and the loaded
 * catalogue list, and owns the one `id → AbilityDef` lookup.
 *
 * **Adding an ability is a data-only change** (`04` §1, `R-10.14`): one new
 * record file plus one import and one array element here. Nothing in `sim` is
 * touched — a system reads abilities only through this list and the behaviour
 * registry its `deliveryKind` names.
 *
 * The catalogue is the MVP set (`R-10.15` `MVP_STANDARD_ABILITY_COUNT = 8`
 * standard abilities; `04` §3.2 the three ultimates). The list order is
 * **declaration order** and is not a gameplay order — fire ordering is `R-5.5`'s
 * (ascending slot index, then ascending id) and lives in the sim, not here.
 */

import type { AbilityDef } from "./types";
import { brambleSweep } from "./bramble-sweep";
import { bulwarkTide } from "./bulwark-tide";
import { cinderBolt } from "./cinder-bolt";
import { deepCurrent } from "./deep-current";
import { flameNova } from "./flame-nova";
import { frostShard } from "./frost-shard";
import { infernoMaelstrom } from "./inferno-maelstrom";
import { pyreCataclysm } from "./pyre-cataclysm";
import { rootNetwork } from "./root-network";
import { stoneEruption } from "./stone-eruption";
import { tideLance } from "./tide-lance";
import { umbralDarts } from "./umbral-darts";
import { umbralTempest } from "./umbral-tempest";
import { verdantMaw } from "./verdant-maw";
import { voltaicArc } from "./voltaic-arc";
import { swiftshot } from "./swiftshot";
import { emberMote } from "./ember-mote";
import { cleave } from "./cleave";
import { quickeningGale } from "./quickening-gale";
import { sunderingArc } from "./sundering-arc";
import { rimeArrow } from "./rime-arrow";
import { emberArrow } from "./ember-arrow";
import { stormArrow } from "./storm-arrow";
import { venomArrow } from "./venom-arrow";
import { skyfallVolley } from "./skyfall-volley";
import { glacialBloom } from "./glacial-bloom";
import { creepingBlight } from "./creeping-blight";
import { thornstormFlurry } from "./thornstorm-flurry";
import { cleavingWave } from "./cleaving-wave";
import { wheelingBlade } from "./wheeling-blade";
import { thornlineEruption } from "./thornline-eruption";

export type {
  AbilityDef,
  AbilityShape,
  ProjectileMotion,
  StatusApplication,
  SummonDef,
  TargetFilter,
  UpgradeTrackEntry,
} from "./types";

export {
  ABILITY_LEVEL_MAX,
  ABILITY_LEVEL_MAX_EVOLVED,
  SLOTS_ACTIVE_MAX,
  SLOTS_PASSIVE_MAX,
  SLOTS_ULTIMATE,
  ULTIMATE_COOLDOWN_S,
  ULTIMATE_KEY,
  SUMMON_MAX_ACTIVE,
} from "./constants";

// The individual records, so a consumer (or a test) can name a def directly.
export { brambleSweep } from "./bramble-sweep";
export { bulwarkTide } from "./bulwark-tide";
export { cinderBolt } from "./cinder-bolt";
export { deepCurrent } from "./deep-current";
export { flameNova } from "./flame-nova";
export { frostShard } from "./frost-shard";
export { infernoMaelstrom } from "./inferno-maelstrom";
export { pyreCataclysm } from "./pyre-cataclysm";
export { rootNetwork } from "./root-network";
export { stoneEruption } from "./stone-eruption";
export { tideLance } from "./tide-lance";
export { umbralDarts } from "./umbral-darts";
export { umbralTempest } from "./umbral-tempest";
export { verdantMaw } from "./verdant-maw";
export { voltaicArc } from "./voltaic-arc";
export { swiftshot } from "./swiftshot";
export { emberMote } from "./ember-mote";
export { cleave } from "./cleave";
export { quickeningGale } from "./quickening-gale";
export { sunderingArc } from "./sundering-arc";
export { rimeArrow } from "./rime-arrow";
export { emberArrow } from "./ember-arrow";
export { stormArrow } from "./storm-arrow";
export { venomArrow } from "./venom-arrow";
export { skyfallVolley } from "./skyfall-volley";
export { glacialBloom } from "./glacial-bloom";
export { creepingBlight } from "./creeping-blight";
export { thornstormFlurry } from "./thornstorm-flurry";
export { cleavingWave } from "./cleaving-wave";
export { wheelingBlade } from "./wheeling-blade";
export { thornlineEruption } from "./thornline-eruption";

/**
 * Every authored ability record, in declaration order. Includes the three
 * ultimates (`04` §3.2) and the evolution-exclusive outputs (`04` §9.5.1,
 * §9.7); the MVP *standard* count (`R-10.15`) is measured over the
 * catalogue by the count test, not hardcoded here.
 */
export const ABILITY_DEFS: readonly AbilityDef[] = [
  cinderBolt,
  tideLance,
  brambleSweep,
  flameNova,
  frostShard,
  voltaicArc,
  stoneEruption,
  umbralDarts,
  pyreCataclysm,
  bulwarkTide,
  verdantMaw,
  infernoMaelstrom,
  deepCurrent,
  rootNetwork,
  umbralTempest,
  swiftshot,
  emberMote,
  cleave,
  quickeningGale,
  sunderingArc,
  rimeArrow,
  emberArrow,
  stormArrow,
  venomArrow,
  skyfallVolley,
  glacialBloom,
  creepingBlight,
  thornstormFlurry,
  cleavingWave,
  wheelingBlade,
  thornlineEruption,
];

const ABILITY_ROW_OF: ReadonlyMap<string, number> = new Map(
  ABILITY_DEFS.map((def, row) => [def.id, row]),
);

/**
 * The position of ability `id` in {@link ABILITY_DEFS}, or `-1`. A stable small number the
 * render snapshot carries for a projectile, so presentation can look up the emitting skill
 * without the snapshot carrying a string.
 */
export function abilityRowOf(id: string): number {
  return ABILITY_ROW_OF.get(id) ?? -1;
}

/**
 * Build the `id → AbilityDef` map the content registry stores. Keying by the
 * record's own `id` (not by array position) is what makes a lookup independent
 * of iteration order (`AGENTS.md` §4).
 */
export function abilityDefsById(
  defs: readonly AbilityDef[] = ABILITY_DEFS,
): Map<string, AbilityDef> {
  const byId = new Map<string, AbilityDef>();
  for (const def of defs) {
    byId.set(def.id, def);
  }
  return byId;
}
