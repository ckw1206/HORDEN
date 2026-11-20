/**
 * `services/audio/bindings` — which cue each sim event plays (`R-31.15`, `09` §9.3). L3.
 *
 * A registry keyed by event kind: each entry names the cues it can play (so a test can check
 * the registry covers them and that no cue is orphaned) and the function that picks one from
 * the event. Adding a sound for an event is one entry here; nothing branches on a kind.
 * A world sound is placed with `positionOf`, looked up only after the mixer says the cue
 * would sound, so a crowd's dropped plays cost no lookup.
 */

import { ABILITY_DEFS, abilityRowOf } from "@/content/abilities";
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

const CAST_BY_DELIVERY: Readonly<Record<string, string>> = {
  melee_arc: "cast_melee",
  projectile: "cast_projectile",
  chain: "cast_projectile",
  aoe_burst: "cast_area",
  ground_zone: "cast_area",
  ground_line: "cast_area",
  aura: "cast_support",
  self_buff: "cast_support",
  summon: "cast_support",
};

const HIT_BY_DELIVERY: Readonly<Record<string, string>> = {
  melee_arc: "hit_melee",
  projectile: "hit_projectile",
  chain: "hit_projectile",
  aoe_burst: "hit_area",
  ground_zone: "hit_area",
  ground_line: "hit_area",
  aura: "hit_area",
};

/** The cue of a skill's cast (`R-31.15`): the ultimate's, else the delivery kind's. */
export function castCueOf(skillId: string): string {
  const row = abilityRowOf(skillId);
  if (row < 0) return "cast_melee";
  const def = ABILITY_DEFS[row]!;
  return def.isUltimate ? "cast_ultimate" : (CAST_BY_DELIVERY[def.deliveryKind] ?? "cast_area");
}

/** The cue of a hit a skill lands (`R-31.15`); a hit with no known skill is the light one. */
export function hitCueOf(skillId: string | null): string {
  const row = skillId === null ? -1 : abilityRowOf(skillId);
  if (row < 0) return "hit_light";
  const def = ABILITY_DEFS[row]!;
  return def.isUltimate ? "hit_ultimate" : (HIT_BY_DELIVERY[def.deliveryKind] ?? "hit_light");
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
    cues: [
      "player_hurt",
      "hit_crit",
      "hit_heavy",
      "hit_light",
      "hit_melee",
      "hit_projectile",
      "hit_area",
      "hit_ultimate",
    ],
    play(event, ctx) {
      const e = event as GameEvent<"DamageDealt">;
      if (e.targetHandle === ctx.playerHandle) {
        playPlain(ctx, "player_hurt");
        return;
      }
      const cue = e.wasCrit
        ? "hit_crit"
        : e.amount >= AUDIO_HEAVY_HIT_AMOUNT
          ? "hit_heavy"
          : hitCueOf(e.abilityId);
      playAt(ctx, cue, e.targetHandle);
    },
  },
  EntityDied: single("enemy_death", (event, ctx) => {
    const e = event as GameEvent<"EntityDied">;
    if (e.handle !== ctx.playerHandle) playAt(ctx, "enemy_death", e.handle);
  }),
  TelegraphStarted: single("boss_telegraph", (event, ctx) => {
    playAt(ctx, "boss_telegraph", (event as GameEvent<"TelegraphStarted">).handle);
  }),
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
    cues: ["cast_melee", "cast_projectile", "cast_area", "cast_support", "cast_ultimate"],
    play(event, ctx) {
      const e = event as GameEvent<"AbilityFired">;
      const cue = castCueOf(e.abilityId);
      if (!ctx.mixer.admits(cue)) return;
      ctx.mixer.play(cue, { x: e.origin.x, z: e.origin.z });
    },
  },
  UltimateUsed: single("cast_ultimate", (_event, ctx) => playPlain(ctx, "cast_ultimate")),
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
  LevelUpOffered: single("stinger_level_up", (_event, ctx) => playPlain(ctx, "stinger_level_up")),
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
export const LOCOMOTION_CUES: readonly string[] = ["dash", "jump", "land", "step"];

/** The cues the run's audio sink plays off the drawn player's state (`R-31.11`, `R-30.8`). */
export const STATE_CUES: readonly string[] = ["player_stun"];
