/**
 * `services/audio/bindings` — which cue each sim event plays (`R-31.15`, `09` §9.3). L3.
 *
 * A registry keyed by event kind: each entry names the cues it can play (so a test can check
 * the registry covers them and that no cue is orphaned) and the function that picks one from
 * the event. Adding a sound for an event is one entry here; nothing branches on a kind.
 * A world sound is placed with `positionOf`, looked up only after the mixer says the cue
 * would sound, so a crowd's dropped plays cost no lookup. `UltimateUsed` has no entry: the
 * ultimate's own `AbilityFired`, emitted beside it, plays `cast_ultimate` once (`R-31.12`).
 */

import { ABILITY_DEFS, abilityRowOf, type AbilityDef } from "@/content/abilities";
import type { UpgradeAttemptOutcome } from "@/core/contracts";
import type { EventKind, GameEvent } from "@/core/events";
import { AUDIO_HEAVY_HIT_AMOUNT } from "./constants";
import type { Mixer } from "./mixer";

/** A reused ground position, written by `BindContext.positionOf`. */
export interface GroundPoint {
  x: number;
  z: number;
}

export interface BindContext {
  readonly mixer: Mixer;
  /** The player's packed handle (R-16.7), or `-1` when there is none. */
  readonly playerHandle: number;
  /** Write `handle`'s ground position into `out`; `false` when the entity is not drawn. */
  positionOf(handle: number, out: GroundPoint): boolean;
}

export interface EventBinding {
  /** Every cue this binding can play. */
  readonly cues: readonly string[];
  play(event: GameEvent, ctx: BindContext): void;
}

/** The cast and the hit cue of a kind of attack (`R-31.12`, `R-31.18`). */
export interface AttackCues {
  readonly cast: string;
  readonly hit: string;
}

/**
 * The attack cues by `deliveryKind/element`, either side `*` (`R-31.18`). A skill takes the
 * exact pair, else its element's row, else its delivery kind's row.
 */
const ATTACK_CUES: Readonly<Record<string, AttackCues>> = {
  "melee_arc/*": { cast: "cast_slash", hit: "hit_slash" },
  "projectile/*": { cast: "cast_projectile", hit: "hit_projectile" },
  "chain/*": { cast: "cast_projectile", hit: "hit_projectile" },
  "aoe_burst/*": { cast: "cast_area", hit: "hit_area" },
  "ground_zone/*": { cast: "cast_area", hit: "hit_area" },
  "ground_line/*": { cast: "cast_area", hit: "hit_area" },
  "sky_strike/*": { cast: "cast_projectile", hit: "hit_area" },
  "aura/*": { cast: "cast_support", hit: "hit_area" },
  "self_buff/*": { cast: "cast_support", hit: "hit_light" },
  "summon/*": { cast: "cast_support", hit: "hit_light" },
  "*/Fire": { cast: "cast_fire", hit: "hit_fire" },
  "*/Water": { cast: "cast_frost", hit: "hit_frost" },
  "*/Lightning": { cast: "cast_shock", hit: "hit_shock" },
  "*/Earth": { cast: "cast_earth", hit: "hit_earth" },
  "*/Shadow": { cast: "cast_shadow", hit: "hit_shadow" },
  "aoe_burst/Fire": { cast: "cast_fire", hit: "hit_explosion" },
};

/**
 * Skills whose sound is not their kind's (`R-31.18`): the bow's arrows, the poisons, the
 * thrown blades, the eruptions, and the Mage's
 * fireballs, storm, ice bloom and fire pillar. A missing side keeps the
 * table's cue.
 */
const ATTACK_CUE_OVERRIDES: Readonly<Record<string, Partial<AttackCues>>> = {
  swiftshot: { cast: "cast_bow", hit: "hit_arrow" },
  skyfall_volley: { cast: "cast_bow", hit: "hit_arrow" },
  creeping_blight: { cast: "cast_poison", hit: "hit_poison" },
  cleaving_wave: { cast: "cast_slash", hit: "hit_slash" },
  wheeling_blade: { cast: "cast_slash", hit: "hit_slash" },
  stone_eruption: { cast: "cast_heavy", hit: "hit_slam" },
  thornline_eruption: { cast: "cast_heavy", hit: "hit_slam" },
  sundering_arc: { hit: "hit_slam" },
  pyre_cataclysm: { hit: "hit_explosion" },
  ember_mote: { cast: "cast_ember" },
  thunderfall: { cast: "cast_thunder" },
  glacial_bloom: { cast: "cast_glacial" },
  cinder_bolt: { cast: "cast_fire_pillar" },
};

const FALLBACK: AttackCues = { cast: "cast_area", hit: "hit_light" };

/**
 * The cues of a skill (`R-31.18`). An ultimate casts `cast_ultimate`; its hit is its
 * override's, else `hit_ultimate`.
 */
export function attackCuesFor(
  def: Pick<AbilityDef, "id" | "deliveryKind" | "element" | "isUltimate">,
): AttackCues {
  const table =
    ATTACK_CUES[`${def.deliveryKind}/${def.element}`] ??
    ATTACK_CUES[`*/${def.element}`] ??
    ATTACK_CUES[`${def.deliveryKind}/*`] ??
    FALLBACK;
  const override = ATTACK_CUE_OVERRIDES[def.id];
  return {
    cast: def.isUltimate ? "cast_ultimate" : (override?.cast ?? table.cast),
    hit: override?.hit ?? (def.isUltimate ? "hit_ultimate" : table.hit),
  };
}

/** Each ability row's cues, resolved once at load so a play reads an array. */
const CUES_BY_ROW: readonly AttackCues[] = ABILITY_DEFS.map(attackCuesFor);

const distinct = (cues: readonly string[]): readonly string[] => [...new Set(cues)];
const TABLE_CUES = Object.values(ATTACK_CUES);
const CAST_CUES = distinct([
  "cast_slash",
  ...CUES_BY_ROW.map((c) => c.cast),
  ...TABLE_CUES.map((c) => c.cast),
]);
const HIT_CUES = distinct([
  "hit_light",
  ...CUES_BY_ROW.map((c) => c.hit),
  ...TABLE_CUES.map((c) => c.hit),
]);

/** The cue of a skill's cast (`R-31.12`, `R-31.18`): the ultimate's, else its attack's. */
export function castCueOf(skillId: string): string {
  const row = abilityRowOf(skillId);
  return row < 0 ? "cast_slash" : CUES_BY_ROW[row]!.cast;
}

/** The cue of a hit a skill lands (`R-31.12`, `R-31.18`); with no known skill, the light one. */
export function hitCueOf(skillId: string | null): string {
  const row = skillId === null ? -1 : abilityRowOf(skillId);
  return row < 0 ? "hit_light" : CUES_BY_ROW[row]!.hit;
}

const point: GroundPoint = { x: 0, z: 0 };

/** Play `cue` where `handle` is, if the mixer would sound it; centred when the entity is not drawn. */
function playAt(ctx: BindContext, cue: string, handle: number): void {
  if (!ctx.mixer.admits(cue)) return;
  if (ctx.positionOf(handle, point)) ctx.mixer.play(cue, { x: point.x, z: point.z });
  else ctx.mixer.play(cue);
}

function playPlain(ctx: BindContext, cue: string): void {
  ctx.mixer.play(cue);
}

function single(cue: string, play: (event: GameEvent, ctx: BindContext) => void): EventBinding {
  return { cues: [cue], play };
}

export const EVENT_BINDINGS: Readonly<Partial<Record<EventKind, EventBinding>>> = {
  DamageDealt: {
    cues: distinct(["player_hurt", "hit_slam", "hit_crit_ping", ...HIT_CUES]),
    play(event, ctx) {
      const e = event as GameEvent<"DamageDealt">;
      if (e.targetHandle === ctx.playerHandle) {
        playPlain(ctx, "player_hurt");
        return;
      }
      // A heavy hit sounds the slam only when it has no element; an elemental hit keeps its
      // own cue at any damage, and a critical hit layers the ping over either (`R-31.12`).
      const heavy = e.element === "Physical" && e.amount >= AUDIO_HEAVY_HIT_AMOUNT;
      playAt(ctx, heavy ? "hit_slam" : hitCueOf(e.abilityId), e.targetHandle);
      if (e.wasCrit) playAt(ctx, "hit_crit_ping", e.targetHandle);
    },
  },
  EntityDied: single("enemy_death", (event, ctx) => {
    const e = event as GameEvent<"EntityDied">;
    if (e.handle !== ctx.playerHandle) playAt(ctx, "enemy_death", e.handle);
  }),
  // A Star Fall star whistles down over its wind-up; its impact is the run sink's (`R-19.7`).
  TelegraphStarted: {
    cues: ["boss_telegraph", "star_fall"],
    play(event, ctx): void {
      const e = event as GameEvent<"TelegraphStarted">;
      playAt(ctx, e.telegraphKind === "starfall" ? "star_fall" : "boss_telegraph", e.handle);
    },
  },
  BossPhaseChanged: single("boss_impact", (event, ctx) => {
    playAt(ctx, "boss_impact", (event as GameEvent<"BossPhaseChanged">).handle);
  }),
  KnockbackApplied: single("boss_impact", (event, ctx) => {
    if ((event as GameEvent<"KnockbackApplied">).targetHandle === ctx.playerHandle) {
      playPlain(ctx, "boss_impact");
    }
  }),
  BossDefeated: single("stinger_boss_defeated", (_event, ctx) =>
    playPlain(ctx, "stinger_boss_defeated"),
  ),
  AbilityFired: {
    cues: CAST_CUES,
    play(event, ctx) {
      const e = event as GameEvent<"AbilityFired">;
      const cue = castCueOf(e.abilityId);
      if (!ctx.mixer.admits(cue)) return;
      ctx.mixer.play(cue, { x: e.origin.x, z: e.origin.z });
    },
  },
  XpCollected: single("xp_pickup", (_event, ctx) => playPlain(ctx, "xp_pickup")),
  EssenceBanked: single("essence_pickup", (event, ctx) => {
    const e = event as GameEvent<"EssenceBanked">;
    if (!ctx.mixer.admits("essence_pickup")) return;
    ctx.mixer.play("essence_pickup", { x: e.x, z: e.z });
  }),
  LootDropped: single("loot_drop", (event, ctx) => {
    const e = event as GameEvent<"LootDropped">;
    if (!ctx.mixer.admits("loot_drop")) return;
    ctx.mixer.play("loot_drop", { x: e.x, z: e.z });
  }),
  LootCollected: single("loot_pickup", (_event, ctx) => playPlain(ctx, "loot_pickup")),
  GoldMerged: single("loot_pickup", (_event, ctx) => playPlain(ctx, "loot_pickup")),
  // The cards are dealt as the stinger plays; the deal is on the UI bus, so it sounds even with
  // the music slider down (`R-31.15`, `09` §9.3).
  LevelUpOffered: {
    cues: ["stinger_level_up", "card_deal"],
    play(_event, ctx) {
      playPlain(ctx, "stinger_level_up");
      playPlain(ctx, "card_deal");
    },
  },
  AbilityEvolved: single("stinger_level_up", (_event, ctx) => playPlain(ctx, "stinger_level_up")),
  UpgradeApplied: single("upgrade_chosen", (_event, ctx) => playPlain(ctx, "upgrade_chosen")),
  RunEnded: {
    cues: ["stinger_victory", "stinger_defeat"],
    play(event, ctx) {
      const outcome = (event as GameEvent<"RunEnded">).outcome;
      if (outcome === "victory") playPlain(ctx, "stinger_victory");
      else if (outcome === "failure") playPlain(ctx, "stinger_defeat");
    },
  },
};

/** The cues the UI host plays for menu elements (`R-31.16`); see `app/shell/audio-host`. */
export const UI_CUES: readonly string[] = [
  "ui_hover",
  "ui_click",
  "ui_confirm",
  "ui_back",
  "ui_tab",
  "ui_error",
];

/** The cues the locomotion tracker plays (`R-31.11`). */
export const LOCOMOTION_CUES: readonly string[] = ["dash", "land", "step"];

/**
 * The cues the run's audio sink plays off the drawn snapshot: the player's stun (`R-30.8`) and a
 * Star Fall star landing (`R-19.7`), which the sim emits no event for.
 */
export const STATE_CUES: readonly string[] = ["player_stun", "star_impact"];

/** A committed Armory forge action that sounds: an upgrade attempt's outcome, or a repair (`R-31.19`). */
export type ForgeResult = UpgradeAttemptOutcome | "repair";

/** The cue of each forge result (`R-31.19`), played by the UI host (`app/shell/audio-host`). */
export const FORGE_CUES: Readonly<Record<ForgeResult, string>> = {
  success: "forge_success",
  fail: "forge_fail",
  reset: "forge_reset",
  break: "forge_break",
  repair: "forge_repair",
};
