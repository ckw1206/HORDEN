/**
 * `services/audio/cues` — the cue registry (`R-31.14`, `09` §9.3). L3.
 *
 * One record per cue: its file variants, bus, base gain, pitch range, cooldown, voice cap and
 * priority. Adding a sound is one record here, one row in the `R-31.14` table (the forge cues'
 * rows are `R-31.19`'s) and a file under `public/assets/audio/`; no system branches on a cue.
 * A file path is relative to that
 * folder and starts with its pack directory (`impact/`, `rpg/`, `ui/`, `jingle/`).
 */

import type { BusId } from "./types";

export interface CueDef {
  readonly id: string;
  readonly bus: BusId;
  /** The variants a play picks from, never the same one twice in a row when there are two or more. */
  readonly files: readonly string[];
  /** Linear gain before the bus, jitter and distance. */
  readonly gain: number;
  /** The playback-rate range a play draws its pitch from. */
  readonly pitchMin: number;
  readonly pitchMax: number;
  /** The shortest time between two plays of this cue, seconds on the audio clock. */
  readonly cooldownS: number;
  /** Concurrent voices of this cue; a further play is dropped. */
  readonly maxVoices: number;
  /** Eviction rank in a full bus; `AUDIO_NEVER_STEAL_PRIORITY` or more is never evicted. */
  readonly priority: number;
  /** A world sound: attenuated and panned by its position relative to the listener (`R-31.8`). */
  readonly spatial: boolean;
  /** A pickup whose pitch rises with a streak of plays (`R-31.9`). */
  readonly streak: boolean;
}

function files(prefix: string, names: string): readonly string[] {
  return names.split(" ").map((name) => `${prefix}/${name}.ogg`);
}
const impact = (names: string): readonly string[] => files("impact", names);
const rpg = (names: string): readonly string[] => files("rpg", names);
const ui = (names: string): readonly string[] => files("ui", names);
const jingle = (names: string): readonly string[] => files("jingle", names);
const synth = (name: string): readonly string[] => [`synth:${name}_a`, `synth:${name}_b`];

type Row = readonly [
  id: string,
  bus: BusId,
  files: readonly string[],
  gain: number,
  pitchMin: number,
  pitchMax: number,
  cooldownS: number,
  maxVoices: number,
  priority: number,
  flags: "" | "spatial" | "spatial streak" | "streak",
];

// prettier-ignore
const ROWS: readonly Row[] = [
  ["hit_light", "sfx", impact("impactGeneric_light_000 impactGeneric_light_001 impactGeneric_light_002 impactGeneric_light_003"), 0.5, 0.92, 1.08, 0.05, 3, 0, "spatial"],
  ["hit_projectile", "sfx", impact("impactTin_medium_000 impactTin_medium_001 impactTin_medium_002"), 0.5, 0.95, 1.1, 0.06, 3, 0, "spatial"],
  ["hit_area", "sfx", impact("impactPlate_medium_000 impactPlate_medium_001 impactPlate_medium_002"), 0.5, 0.9, 1.05, 0.08, 2, 0, "spatial"],
  ["hit_ultimate", "sfx", impact("impactMetal_heavy_000 impactMetal_heavy_001 impactMetal_heavy_002"), 0.8, 0.95, 1, 0.1, 2, 1, "spatial"],
  ["player_hurt", "sfx", impact("impactSoft_heavy_000 impactSoft_heavy_001 impactSoft_heavy_002"), 0.85, 0.95, 1.05, 0.12, 2, 2, ""],
  ["player_stun", "sfx", impact("impactBell_heavy_002"), 0.8, 0.7, 0.75, 0.3, 1, 2, ""],
  ["enemy_death", "sfx", impact("impactSoft_medium_000 impactSoft_medium_001 impactSoft_medium_002"), 0.45, 0.85, 1.15, 0.05, 4, 0, "spatial"],
  ["boss_telegraph", "sfx", impact("impactBell_heavy_000 impactBell_heavy_001"), 0.8, 0.98, 1.02, 0.5, 2, 2, "spatial"],
  ["boss_impact", "sfx", impact("impactPlate_heavy_000 impactPlate_heavy_001 impactPlate_heavy_002"), 0.9, 0.95, 1, 0.2, 2, 2, "spatial"],
  ["cast_projectile", "sfx", rpg("drawKnife2 drawKnife3 clothBelt"), 0.3, 0.9, 1.15, 0.06, 3, 0, "spatial"],
  ["cast_area", "sfx", impact("impactWood_medium_000 impactWood_medium_001 impactWood_medium_002"), 0.5, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["cast_support", "sfx", ui("confirmation_003 confirmation_004"), 0.4, 0.98, 1.05, 0.15, 1, 1, "spatial"],
  ["cast_ultimate", "sfx", impact("impactMetal_heavy_003 impactMetal_heavy_004 impactBell_heavy_002"), 0.9, 0.98, 1, 0.3, 1, 2, "spatial"],
  ["dash", "sfx", rpg("cloth1 cloth2 cloth3"), 0.5, 0.95, 1.05, 0.15, 1, 1, ""],
  ["jump", "sfx", rpg("cloth4 clothBelt2"), 0.35, 0.95, 1.05, 0.15, 1, 1, ""],
  ["land", "sfx", rpg("dropLeather handleSmallLeather handleSmallLeather2"), 0.4, 0.95, 1.05, 0.15, 1, 1, ""],
  ["step", "sfx", impact("footstep_grass_000 footstep_grass_001 footstep_grass_002 footstep_grass_003 footstep_grass_004"), 0.3, 0.9, 1.1, 0.15, 2, 0, ""],
  ["xp_pickup", "sfx", ui("pluck_001 pluck_002"), 0.3, 0.98, 1.02, 0.04, 4, 0, "streak"],
  ["essence_pickup", "sfx", ui("glass_001 glass_002 glass_003"), 0.35, 0.98, 1.02, 0.04, 4, 0, "spatial streak"],
  ["loot_drop", "sfx", ui("drop_001 drop_002 drop_003"), 0.5, 0.95, 1.05, 0.15, 2, 1, "spatial"],
  ["loot_pickup", "sfx", rpg("handleCoins handleCoins2"), 0.55, 0.95, 1.05, 0.1, 2, 1, ""],
  ["upgrade_chosen", "ui", ui("confirmation_001 confirmation_002"), 0.6, 0.98, 1.02, 0.2, 1, 1, ""],
  ["ui_hover", "ui", ui("tick_001 tick_002 tick_004"), 0.25, 0.95, 1.05, 0.04, 2, 0, ""],
  ["ui_click", "ui", ui("click_001 click_002 click_003"), 0.5, 0.97, 1.03, 0.04, 2, 0, ""],
  ["ui_confirm", "ui", ui("confirmation_001 confirmation_002"), 0.55, 0.98, 1.02, 0.1, 2, 1, ""],
  ["ui_back", "ui", ui("back_001 back_002"), 0.5, 0.98, 1.02, 0.1, 2, 0, ""],
  ["ui_tab", "ui", ui("select_001 select_002 select_003"), 0.4, 0.97, 1.03, 0.04, 2, 0, ""],
  ["ui_error", "ui", ui("error_001 error_002"), 0.5, 0.98, 1.02, 0.15, 1, 1, ""],
  ["stinger_level_up", "music", jingle("jingles_PIZZI07 jingles_PIZZI03"), 0.7, 1, 1, 1, 1, 2, ""],
  ["stinger_victory", "music", jingle("jingles_STEEL07 jingles_STEEL02"), 0.8, 1, 1, 1, 1, 2, ""],
  ["stinger_defeat", "music", jingle("jingles_SAX07"), 0.8, 1, 1, 1, 1, 2, ""],
  ["stinger_boss_defeated", "music", jingle("jingles_STEEL01 jingles_STEEL14"), 0.8, 1, 1, 1, 1, 2, ""],
  ["cast_slash", "sfx", rpg("knifeSlice knifeSlice2 drawKnife1"), 0.4, 0.95, 1.1, 0.08, 2, 1, "spatial"],
  ["hit_slash", "sfx", impact("impactMetal_light_000 impactMetal_light_001 impactMetal_light_002"), 0.55, 0.92, 1.06, 0.06, 2, 0, "spatial"],
  ["cast_heavy", "sfx", synth("heavy_thump"), 0.6, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["hit_slam", "sfx", impact("impactPlate_heavy_000 impactPlate_heavy_001 impactPlate_heavy_002 impactPunch_heavy_000 impactPunch_heavy_001 impactPunch_heavy_002"), 0.7, 0.9, 1, 0.1, 2, 0, "spatial"],
  ["cast_bow", "sfx", synth("bow_twang"), 0.4, 0.95, 1.08, 0.06, 2, 1, "spatial"],
  ["hit_arrow", "sfx", synth("arrow_thunk"), 0.5, 0.92, 1.08, 0.06, 2, 0, "spatial"],
  ["cast_fire", "sfx", synth("fire_whoosh"), 0.45, 0.95, 1.08, 0.1, 2, 1, "spatial"],
  ["hit_fire", "sfx", synth("fire_crackle"), 0.45, 0.92, 1.08, 0.08, 2, 0, "spatial"],
  ["cast_frost", "sfx", ui("glass_001 glass_002 glass_003"), 0.4, 0.95, 1.05, 0.1, 2, 1, "spatial"],
  ["hit_frost", "sfx", synth("frost_shatter"), 0.45, 0.95, 1.1, 0.08, 2, 0, "spatial"],
  ["cast_shock", "sfx", synth("shock_zap"), 0.4, 0.95, 1.08, 0.1, 2, 1, "spatial"],
  ["hit_shock", "sfx", synth("shock_crackle"), 0.45, 0.92, 1.1, 0.06, 2, 0, "spatial"],
  ["cast_earth", "sfx", synth("earth_rumble"), 0.5, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["hit_earth", "sfx", impact("impactWood_medium_000 impactWood_medium_001 impactWood_medium_002"), 0.5, 0.92, 1.05, 0.08, 2, 0, "spatial"],
  ["cast_poison", "sfx", synth("poison_bubble"), 0.4, 0.95, 1.1, 0.1, 2, 1, "spatial"],
  ["hit_poison", "sfx", synth("poison_splat"), 0.45, 0.92, 1.08, 0.08, 2, 0, "spatial"],
  ["cast_shadow", "sfx", synth("shadow_swell"), 0.45, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["hit_shadow", "sfx", synth("shadow_hit"), 0.5, 0.92, 1.05, 0.08, 2, 0, "spatial"],
  ["hit_crit_ping", "sfx", impact("impactMetal_medium_000 impactMetal_medium_001 impactMetal_medium_002"), 0.6, 1.25, 1.4, 0.08, 2, 1, "spatial"],
  ["hit_explosion", "sfx", synth("explosion"), 0.7, 0.92, 1.02, 0.12, 2, 1, "spatial"],
  ["forge_success", "ui", synth("forge_chime"), 0.7, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_fail", "ui", synth("forge_fizzle"), 0.55, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_reset", "ui", synth("forge_slide"), 0.65, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_break", "ui", synth("forge_shatter"), 0.9, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_repair", "ui", ui("confirmation_003 confirmation_004"), 0.65, 0.99, 1.01, 0.05, 2, 2, ""],
];

/** Every cue, in the order of the `R-31.14` table. */
export const CUE_DEFS: readonly CueDef[] = ROWS.map(
  ([id, bus, fileList, gain, pitchMin, pitchMax, cooldownS, maxVoices, priority, flags]) => ({
    id,
    bus,
    files: fileList,
    gain,
    pitchMin,
    pitchMax,
    cooldownS,
    maxVoices,
    priority,
    spatial: flags.includes("spatial"),
    streak: flags.includes("streak"),
  }),
);

const BY_ID: ReadonlyMap<string, CueDef> = new Map(CUE_DEFS.map((def) => [def.id, def]));

/** The cue `id`, or `undefined` for an id the registry does not know. */
export function cueDef(id: string): CueDef | undefined {
  return BY_ID.get(id);
}

/** Every distinct file the registry names, for the preload and for the on-disk check. */
export function allCueFiles(): readonly string[] {
  const seen = new Set<string>();
  for (const def of CUE_DEFS) for (const file of def.files) seen.add(file);
  return [...seen];
}
