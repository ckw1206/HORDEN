/**
 * `content/maps/ashen_highlands` — the second map's barrel (`07b`, `R-26.1`). L1.
 * Barrel discipline (`10` §4.1): re-exports by name only.
 */

export { ASHEN_MAP_DEF, ASHEN_REGIONS, ASHEN_REGION_ENTRIES } from "./map";
export { ASHEN_HAZARD_DEFS, ASHEN_MAP_ID } from "./hazards";
export { regionAshenFoothills } from "./region-ashen-foothills";
export { regionAshenCaldera } from "./region-ashen-caldera";
export { regionCinderThrone } from "./region-cinder-throne";
export { validateAshenHighlands, assertValidAshenHighlands } from "./validate";
