/**
 * `content/keys/round-events` — the round-event vocabulary and the `RoundEventDef`
 * record shape (`11` §5.21, `01` R-19.5–R-19.8, `10` §8 R18 and R19).
 *
 * A round event is data plus an effect key; it contains no logic. The unions are
 * declared here, in the vocabulary module, so `content/events` records and
 * `sim/round` both type against one definition without either importing the other
 * (`AGENTS.md` §3). The records themselves and their validation live in
 * `content/events`; the effect implementations live in `sim/round/effects`.
 *
 * Adding an event that reuses an effect key is one data record plus one registry line;
 * a new effect key appends a member to {@link RoundEventEffectKey} (R-19.8).
 */

/** The ids of the round events (R-19.7). Appended to, never renumbered. */
export type RoundEventId = "blessing_aura" | "treasure_imp" | "demon_surge" | "star_fall";

/** The round-event ids as a runtime list, in R-19.7's table order. */
export const ROUND_EVENT_IDS: readonly RoundEventId[] = [
  "blessing_aura",
  "treasure_imp",
  "demon_surge",
  "star_fall",
];

/**
 * The round-event effect keys (R-19.8): the dispatch key the effect registry in
 * `sim/round/effects/registry.ts` is keyed on (`10` §8 R18).
 */
export type RoundEventEffectKey =
  "player_buff" | "spawn_fleeing_enemy" | "director_modifier" | "hazard_rain";

/** The effect keys as a runtime list, in R-19.7's table order. */
export const ROUND_EVENT_EFFECT_KEYS: readonly RoundEventEffectKey[] = [
  "player_buff",
  "spawn_fleeing_enemy",
  "director_modifier",
  "hazard_rain",
];

/** The run modes an event may be drawn in (R-19.5, `11` §5.21). */
export type RoundEventMode = "classic" | "survival";

/**
 * One round-event record (`11` §5.21). Every number is the R-19.7 row's value, carried
 * at the definition site; the content validator rejects a record that disagrees.
 */
export interface RoundEventDef {
  /** The R-19.7 id. */
  readonly id: RoundEventId;
  /** Player-visible name. */
  readonly displayName: string;
  /** One line: what it does and what it rewards. */
  readonly description: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** `zh-Hant-TW` one-line copy; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly descriptionZhHant?: string;
  /** The R-19.7 weight; greater than 0. */
  readonly weight: number;
  /** The first round the event may be drawn in (R-19.5); at least 1. */
  readonly minRound: number;
  /** The modes it may be drawn in; non-empty. */
  readonly modes: readonly RoundEventMode[];
  /** Duration in seconds, converted to ticks at load (R-19.6); at most `WAVE_DURATION_S`. */
  readonly durationS: number;
  /** The effect key and its parameters; the parameters are checked by that effect's schema. */
  readonly effect: {
    readonly key: RoundEventEffectKey;
    readonly params: Readonly<Record<string, number | string>>;
  };
  /** Banner icon id and a palette token (`09` §10.8); no simulation effect. */
  readonly presentation: { readonly iconId: string; readonly tint: string };
}
