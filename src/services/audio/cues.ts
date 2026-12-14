/**
 * `services/audio/cues` — the cue registry (`R-31.14`, `09` §9.3). L3.
 *
 * One record per cue: its file variants, bus, base gain, pitch range, cooldown, voice cap and
 * priority. Adding a sound is one record here, one row in the `R-31.14` table (the forge cues'
 * rows are `R-31.19`'s) and a file under `public/assets/audio/`; no system branches on a cue.
 * A file path is relative to that
 * folder and starts with its pack directory (`impact/`, `rpg/`, `ui/`, `jingle/`, `custom/`).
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
const custom = (names: string): readonly string[] => files("custom", names);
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
  ["hit_light", "sfx", impact("hit-light-1 hit-light-2 hit-light-3 hit-light-4"), 0.5, 0.92, 1.08, 0.05, 3, 0, "spatial"],
  ["hit_projectile", "sfx", impact("hit-projectile-1 hit-projectile-2 hit-projectile-3"), 0.5, 0.95, 1.1, 0.06, 3, 0, "spatial"],
  ["hit_area", "sfx", impact("hit-area-1 hit-area-2 hit-area-3"), 0.5, 0.9, 1.05, 0.08, 2, 0, "spatial"],
  ["hit_ultimate", "sfx", impact("hit-ultimate-1 hit-ultimate-2 hit-ultimate-3"), 0.8, 0.95, 1, 0.1, 2, 1, "spatial"],
  ["player_hurt", "sfx", impact("player-hurt-1 player-hurt-2 player-hurt-3"), 0.7, 0.95, 1.05, 0.12, 2, 2, ""],
  ["player_stun", "sfx", impact("player-stun"), 0.8, 0.7, 0.75, 0.3, 1, 2, ""],
  ["enemy_death", "sfx", impact("enemy-death-1 enemy-death-2 enemy-death-3"), 0.45, 0.85, 1.15, 0.05, 4, 0, "spatial"],
  ["boss_telegraph", "sfx", impact("boss-telegraph-1 boss-telegraph-2"), 0.8, 0.98, 1.02, 0.5, 2, 2, "spatial"],
  ["boss_impact", "sfx", impact("heavy-plate-1 heavy-plate-2 heavy-plate-3"), 0.9, 0.95, 1, 0.2, 2, 2, "spatial"],
  ["star_fall", "sfx", synth("star_whistle"), 0.45, 0.98, 1.02, 0.5, 2, 1, "spatial"],
  ["star_impact", "sfx", synth("star_impact"), 0.75, 0.95, 1.03, 0.2, 2, 1, "spatial"],
  ["cast_projectile", "sfx", rpg("cast-projectile-1 cast-projectile-2 cast-projectile-3"), 0.3, 0.9, 1.15, 0.06, 3, 0, "spatial"],
  ["cast_area", "sfx", impact("wood-knock-1 wood-knock-2 wood-knock-3"), 0.5, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["cast_support", "sfx", ui("chime-1 chime-2"), 0.4, 0.98, 1.05, 0.15, 1, 1, "spatial"],
  ["cast_ultimate", "sfx", impact("cast-ultimate-1 cast-ultimate-2"), 1, 0.98, 1, 0.3, 1, 2, "spatial"],
  ["dash", "sfx", rpg("dash-1 dash-2 dash-3"), 0.5, 0.95, 1.05, 0.15, 1, 1, ""],
  ["land", "sfx", custom("land"), 0.44, 0.95, 1.05, 0.15, 1, 1, ""],
  ["step", "sfx", impact("footstep-grass-1 footstep-grass-2 footstep-grass-3 footstep-grass-4 footstep-grass-5"), 0.3, 0.9, 1.1, 0.15, 2, 0, ""],
  ["xp_pickup", "sfx", ui("xp-pickup-1 xp-pickup-2"), 0.3, 0.98, 1.02, 0.04, 4, 0, "streak"],
  ["essence_pickup", "sfx", ui("essence-pickup-1 essence-pickup-2 essence-pickup-3"), 0.35, 0.98, 1.02, 0.04, 4, 0, "spatial streak"],
  ["loot_drop", "sfx", ui("loot-drop-1 loot-drop-2 loot-drop-3"), 0.5, 0.95, 1.05, 0.15, 2, 1, "spatial"],
  ["loot_pickup", "sfx", rpg("loot-pickup"), 0.45, 0.95, 1.05, 0.1, 2, 1, ""],
  ["upgrade_chosen", "ui", ui("confirm-1 confirm-2"), 0.6, 0.98, 1.02, 0.2, 1, 1, ""],
  ["ui_hover", "ui", ui("hover-1 hover-2"), 0.25, 0.95, 1.05, 0.04, 2, 0, ""],
  ["ui_click", "ui", ui("click-1 click-2 click-3"), 0.5, 0.97, 1.03, 0.04, 2, 0, ""],
  ["ui_confirm", "ui", ui("confirm-1 confirm-2"), 0.55, 0.98, 1.02, 0.1, 2, 1, ""],
  ["ui_back", "ui", ui("back-1 back-2"), 0.5, 0.98, 1.02, 0.1, 2, 0, ""],
  ["ui_tab", "ui", ui("tab-1 tab-2"), 0.4, 0.97, 1.03, 0.04, 2, 0, ""],
  ["ui_error", "ui", ui("error-1 error-2"), 0.5, 0.98, 1.02, 0.15, 1, 1, ""],
  ["stinger_level_up", "music", custom("level-up"), 0.7, 1, 1, 1, 1, 2, ""],
  ["stinger_victory", "music", jingle("victory-1 victory-2"), 0.8, 1, 1, 1, 1, 2, ""],
  ["stinger_defeat", "music", jingle("defeat"), 0.8, 1, 1, 1, 1, 2, ""],
  ["stinger_boss_defeated", "music", jingle("boss-defeated-1 boss-defeated-2"), 0.8, 1, 1, 1, 1, 2, ""],
  ["cast_slash", "sfx", synth("slash_swish"), 0.4, 0.95, 1.1, 0.08, 2, 1, "spatial"],
  ["hit_slash", "sfx", impact("hit-slash-1 hit-slash-2 hit-slash-3"), 0.38, 0.92, 1.06, 0.06, 2, 0, "spatial"],
  ["cast_heavy", "sfx", synth("heavy_thump"), 0.6, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["hit_slam", "sfx", impact("heavy-plate-1 heavy-plate-2 heavy-plate-3 heavy-punch-1 heavy-punch-2 heavy-punch-3"), 0.7, 0.9, 1, 0.1, 2, 0, "spatial"],
  ["cast_bow", "sfx", synth("bow_twang"), 0.38, 0.95, 1.08, 0.06, 2, 1, "spatial"],
  ["hit_arrow", "sfx", synth("arrow_thunk"), 0.5, 0.92, 1.08, 0.06, 2, 0, "spatial"],
  ["cast_fire", "sfx", synth("fire_whoosh"), 0.38, 0.95, 1.08, 0.1, 2, 1, "spatial"],
  ["hit_fire", "sfx", synth("fire_crackle"), 0.45, 0.92, 1.08, 0.08, 2, 0, "spatial"],
  ["cast_frost", "sfx", synth("frost_cast"), 0.35, 0.95, 1.05, 0.1, 2, 1, "spatial"],
  ["hit_frost", "sfx", synth("frost_shatter"), 0.45, 0.95, 1.1, 0.08, 2, 0, "spatial"],
  ["cast_shock", "sfx", synth("shock_zap"), 0.4, 0.95, 1.08, 0.1, 2, 1, "spatial"],
  ["hit_shock", "sfx", synth("shock_crackle"), 0.45, 0.92, 1.1, 0.06, 2, 0, "spatial"],
  ["cast_earth", "sfx", synth("earth_rumble"), 0.5, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["hit_earth", "sfx", impact("wood-knock-1 wood-knock-2 wood-knock-3"), 0.5, 0.92, 1.05, 0.08, 2, 0, "spatial"],
  ["cast_poison", "sfx", synth("poison_bubble"), 0.4, 0.95, 1.1, 0.1, 2, 1, "spatial"],
  ["hit_poison", "sfx", synth("poison_splat"), 0.45, 0.92, 1.08, 0.08, 2, 0, "spatial"],
  ["cast_shadow", "sfx", synth("shadow_swell"), 0.45, 0.95, 1.05, 0.12, 2, 1, "spatial"],
  ["hit_shadow", "sfx", synth("shadow_hit"), 0.5, 0.92, 1.05, 0.08, 2, 0, "spatial"],
  ["hit_crit_ping", "sfx", impact("crit-ping-1 crit-ping-2 crit-ping-3"), 0.6, 1.25, 1.4, 0.08, 2, 1, "spatial"],
  ["hit_explosion", "sfx", synth("explosion"), 0.7, 0.92, 1.02, 0.12, 2, 1, "spatial"],
  ["cast_ember", "sfx", custom("ember-fireball-1 ember-fireball-2"), 0.31, 0.95, 1.05, 0.1, 2, 1, "spatial"],
  ["cast_thunder", "sfx", custom("thunder-storm"), 0.4, 0.95, 1.05, 0.3, 2, 1, "spatial"],
  ["cast_glacial", "sfx", custom("glacial-bloom"), 0.43, 0.97, 1.03, 0.3, 2, 1, "spatial"],
  ["cast_fire_pillar", "sfx", custom("fire-pillar"), 0.24, 0.97, 1.03, 0.3, 2, 1, "spatial"],
  ["card_deal", "ui", custom("skill-card"), 0.33, 0.97, 1.03, 0.3, 1, 1, ""],
  ["forge_success", "ui", synth("forge_chime"), 0.7, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_fail", "ui", synth("forge_fizzle"), 0.55, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_reset", "ui", synth("forge_slide"), 0.65, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_break", "ui", synth("forge_shatter"), 0.9, 0.99, 1.01, 0.05, 2, 2, ""],
  ["forge_repair", "ui", ui("chime-1 chime-2"), 0.65, 0.99, 1.01, 0.05, 2, 2, ""],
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
