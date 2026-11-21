/**
 * `render/effects/sets` — the effect registry (`22` §2–§3, R-25.1): one {@link VfxSetDef} per
 * skill, keyed by skill id. Adding a skill's look is one record here; selection is a lookup,
 * never a branch on the skill id.
 *
 * A phase is present when its field is. `castS`, `travelS`, `impactS` and an authored linger
 * are the phase's lifetime in seconds (R-25.3); a zone's or buff's linger has no authored
 * lifetime and plays for the sim lifetime the caller reads from the run.
 */

import type { VfxColourToken } from "./constants";
import type { VfxShapeKey } from "./shapes";

export type VfxLinger = { lifetimeFrom: "sim" } | { lifetimeFrom: "authored"; lifetimeS: number };

export interface VfxSetDef {
  /** `vfx_<skillId>` (R-25.1). */
  id: `vfx_${string}`;
  /** An ability id or a dash-style id. */
  skillId: string;
  /** Unique across all sets (R-25.1). */
  shape: VfxShapeKey;
  colour: VfxColourToken;
  castS?: number;
  travelS?: number;
  impactS?: number;
  linger?: VfxLinger;
}

const SIM: VfxLinger = { lifetimeFrom: "sim" };
const authored = (lifetimeS: number): VfxLinger => ({ lifetimeFrom: "authored", lifetimeS });

function set(
  skillId: string,
  shape: VfxShapeKey,
  colour: VfxColourToken,
  phases: Pick<VfxSetDef, "castS" | "travelS" | "impactS" | "linger">,
): VfxSetDef {
  return { id: `vfx_${skillId}`, skillId, shape, colour, ...phases };
}

/** Every authored set, in `22` §3's order. */
export const VFX_SETS: readonly VfxSetDef[] = [
  set("swiftshot", "needle", "physical", { castS: 0.06, travelS: 0.2, impactS: 0.12 }),
  set("tide_lance", "spear", "water", { castS: 0.12, travelS: 0.3, impactS: 0.25 }),
  set("umbral_darts", "dart_fan", "shadow", { castS: 0.1, travelS: 0.3, impactS: 0.2 }),
  set("quickening_gale", "orbit_ribbons", "wind", { castS: 0.5, linger: SIM }),
  set("dash", "afterimage", "wind", { castS: 0.1, travelS: 0.15 }),
  set("ember_mote", "ember_orb", "fire", { castS: 0.08, travelS: 0.5, impactS: 0.15 }),
  set("cinder_bolt", "smoke_bolt", "fire", { castS: 0.1, travelS: 0.25, impactS: 0.3 }),
  set("frost_shard", "spin_shard", "water", { castS: 0.15, travelS: 0.3, impactS: 0.3 }),
  set("voltaic_arc", "chain_beam", "lightning", { castS: 0.08, travelS: 0.12, impactS: 0.1 }),
  set("flame_nova", "fire_ring", "fire", {
    castS: 0.2,
    travelS: 0.3,
    impactS: 0.15,
    linger: authored(0.4),
  }),
  set("pyre_cataclysm", "fire_pillar", "fire", {
    castS: 0.45,
    travelS: 1.2,
    impactS: 0.4,
    linger: authored(1.4),
  }),
  set("blink", "implode_burst", "arcane", { castS: 0.1, travelS: 0.05, impactS: 0.15 }),
  set("cleave", "crescent", "physical", { travelS: 0.12, impactS: 0.1 }),
  set("bramble_sweep", "vine_whip", "physical", { travelS: 0.15, impactS: 0.2 }),
  set("stone_eruption", "stone_spikes", "earth", { castS: 0.15, impactS: 0.35, linger: SIM }),
  set("sundering_arc", "giant_cone", "physical", {
    castS: 0.45,
    travelS: 0.25,
    impactS: 0.6,
    linger: authored(1.2),
  }),
  set("leap", "shockwave", "physical", {
    castS: 0.12,
    travelS: 0.3,
    impactS: 0.3,
    linger: authored(0.5),
  }),
  set("inferno_maelstrom", "fire_vortex", "fire", { impactS: 0.15, linger: SIM }),
  set("deep_current", "water_current", "water", { impactS: 0.15, linger: SIM }),
  set("root_network", "root_web", "poison", { castS: 0.2, impactS: 0.15, linger: SIM }),
  set("umbral_tempest", "shadow_storm", "shadow", { castS: 0.15, travelS: 0.3, impactS: 0.25 }),
  set("rime_arrow", "ice_crystal", "water", {
    castS: 0.08,
    travelS: 0.25,
    impactS: 0.35,
    linger: authored(0.5),
  }),
  set("ember_arrow", "flame_arrow", "fire", {
    castS: 0.08,
    travelS: 0.25,
    impactS: 0.3,
    linger: authored(0.5),
  }),
  set("storm_arrow", "fork", "lightning", { castS: 0.1, travelS: 0.25, impactS: 0.1 }),
  set("venom_arrow", "drip", "poison", {
    castS: 0.1,
    travelS: 0.25,
    impactS: 0.35,
    linger: authored(0.6),
  }),
  set("skyfall_volley", "arrow_rain", "physical", { castS: 0.2, impactS: 0.2, linger: SIM }),
  set("glacial_bloom", "ice_flower", "water", { castS: 0.2, impactS: 0.25, linger: SIM }),
  set("creeping_blight", "spore_tendril", "poison", {
    castS: 0.1,
    travelS: 0.3,
    impactS: 0.2,
    linger: authored(0.3),
  }),
  set("thornstorm_flurry", "multi_crescent", "physical", { travelS: 0.15, impactS: 0.08 }),
  set("cleaving_wave", "ground_crescent", "physical", { castS: 0.08, travelS: 0.3, impactS: 0.2 }),
  set("wheeling_blade", "spin_disc", "physical", { travelS: 0.4, impactS: 0.15 }),
  set("thornline_eruption", "line_spikes", "earth", {
    castS: 0.15,
    impactS: 0.35,
    linger: authored(0.4),
  }),
];

const BY_SKILL = new Map<string, number>();
VFX_SETS.forEach((def, i) => BY_SKILL.set(def.skillId, i));

/** The index in {@link VFX_SETS} of the set for `skillId`, or `-1` (enemy attacks, hazards). */
export function vfxSetIndex(skillId: string): number {
  return BY_SKILL.get(skillId) ?? -1;
}

const ELEMENT_TOKEN: Readonly<Record<string, VfxColourToken>> = {
  Physical: "physical",
  Fire: "fire",
  Water: "water",
  Lightning: "lightning",
  Earth: "earth",
  Shadow: "shadow",
};

/** R-25.2's token for a `DamageDealt.element`; unknown elements read as physical. */
export function colourTokenOfElement(element: string): VfxColourToken {
  return ELEMENT_TOKEN[element] ?? "physical";
}
