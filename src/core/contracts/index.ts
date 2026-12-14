/**
 * `core/contracts` — the cross-layer interface sketches and the L0 view-model
 * types (10-modules.md §3.1, §11). These are the only types that cross a layer
 * boundary; a caller imports one of these, never a concrete class.
 *
 * Scope note: `10` §11 sketches `System`, `BehaviorFactory`, `EffectFactory`,
 * `ContentReader` and `SaveBoundary` as contracts too. Each of those takes an argument
 * that lives in a *higher* layer (`World`, `AbilityContext`, `AbilityDef`,
 * `Profile`, …), and `10` §11's own rules forbid hoisting those down (rule 2:
 * "`World` is not a cross-layer type") — declaring them at L0 would either invert
 * the layer direction or require inventing the missing types. They are therefore
 * left to the milestone that first has their dependencies, and the gap is raised
 * in the task report. What is declared below needs nothing above L0.
 */

import type { EventKind, GameEvent, ChoiceCandidate } from "@/core/events";
import type { EntityHandle } from "@/core/ids";
import type { SessionPhase } from "@/core/content-enums";

/**
 * Write-only event bus, **lane S** (`02` §8.1, §8.5). The sim holds this;
 * consumers never write to the sim through it. Lane D is emitted by
 * `services/save` directly and does not use this sink.
 */
export interface EventSink {
  emit<K extends EventKind>(event: GameEvent<K>): void;
}

/**
 * Read-only event stream. Render/audio/UI hold this. A lane-D event reaches
 * L4/L5/L6 directly from `services/save` and is never available to L1/L2
 * (`02` §8.1.1) — that routing is the consumer's layer rule, not this type's.
 */
export interface EventSource {
  subscribe<K extends EventKind>(kind: K, fn: (event: GameEvent<K>) => void): () => void;
}

/**
 * The render projection: a double-buffered snapshot published once per rendered
 * frame after the tick batch (`02` §9.1). `alpha` is render-only interpolation
 * (R-2.12); `prevTick` transforms are retained by render, not carried here.
 * Declared at L0 because `render` (L4) reads it while `sim` (L2) produces it
 * (AGENTS.md §3).
 */
/**
 * D-682: what the world renderer draws for Vigil of Solenne, the goddess defense run. Counters step
 * on each event (a bolt, a pulse, a starfall, a hit on her), so render plays the effect when the
 * counter moves. Absent outside a defense run. Not hashed.
 */
export interface DefenseRenderView {
  readonly x: number;
  readonly z: number;
  readonly hpFrac: number;
  readonly wardFrac: number;
  /** 0 prep, 1 assault, 2 the post-vigil choice, 3 over. */
  readonly phase: number;
  readonly round: number;
  readonly boltSeq: number;
  readonly boltX: number;
  readonly boltZ: number;
  readonly pulseSeq: number;
  readonly starfallSeq: number;
  readonly hurtSeq: number;
  readonly domeOn: boolean;
  /** The branch tiers, so the model's halo and cloak grow with her upgrades. */
  readonly tiers: readonly number[];
  readonly sanctuaryR: number;
  /** Dawnbolt's reach from her centre, metres, with her Radiance tiers: render draws it as her range ring. */
  readonly boltRangeM: number;
  readonly gateR: number;
  /** Bit `n` set: lane `n` is open in the current wave. */
  readonly lanesMask: number;
  /**
   * Ground marks, `[kind, x, z, progress]` each (D-685): kind 1 brazier, 2 lit brazier, 3 Eclipse
   * anchor, 4 Ember Offering. Rows `[0, markCount)` are live.
   */
  readonly marks: Float32Array;
  readonly markCount: number;
  /**
   * D-706: while the local hero (player 0) is down, the player index of the living teammate the
   * camera follows, and where that teammate stands; `-1` while the hero is up or nobody is.
   */
  readonly watching: number;
  readonly watchX: number;
  readonly watchY: number;
  readonly watchZ: number;
}

export interface RenderSnapshot {
  /** The last completed tick. */
  tick: number;
  /** Render-only interpolation factor in `[0, 1)` (R-2.12). */
  alpha: number;
  /**
   * The camera lives in `render` (`02` §9.1, `09` §5): the sim never publishes
   * one. Declared `never` so a producer that tries to add a camera field fails
   * to type-check — the interface's own guarantee (`02` §9.1 line: "render owns
   * the camera; sim never publishes one"; `AGENTS.md` §3: rendering reads the
   * snapshot, it never writes gameplay state and the sim never owns the camera).
   */
  camera?: never;
  /**
   * Packed `[index, x, y, z, rotY, meshKind, tint]` per row, ascending index
   * (`R-2.11`). Lane 0 is the **slot index only** — a binary32 lane has 24 bits
   * of exact integer mantissa and cannot carry an `R-16.7` handle's generation.
   * Use {@link RenderSnapshot.entityHandles} for the lossless handle.
   */
  entities: Float32Array;
  /**
   * The full packed `R-16.7` handle per row, aligned 1:1 with `entities`
   * (`entityHandles[i]` is the handle of `entities` row `i`), ascending index
   * (`R-2.11`). A `Float64Array` holds the 48-bit handle (`generation << 32 |
   * index`) exactly, so render can compare handles and detect a recycled slot —
   * entity 7 gen 3 and entity 7 gen 4 are distinguishable, so a recycled slot is
   * never interpolated as the same entity (`02` §9.1 "Packed, not
   * object-per-entity"; `09` §3.2 matching by the packed `handle` lane; `R-16.7`).
   */
  entityHandles: Float64Array;
  /**
   * Each row's XP orb value at spawn (R-9.1), aligned 1:1 with `entities`; `0` for a row that
   * is not an XP orb. Render picks the orb's look from it (R-24.5). Absent from a producer
   * that publishes no orbs.
   */
  orbValues?: Float32Array;
  player: {
    handle: EntityHandle;
    x: number;
    y: number;
    z: number;
    rotY: number;
    grounded: boolean;
    /** Whether the player is stunned (`R-8.9`): the `Player` row's `stunTicksLeft` is above 0. Render only (`R-30.8`). */
    stunned: boolean;
  };
  /** Sim-owned lock target (R-4.4); publish-only, render reads it (R-16.7 packed handle). */
  lockOnHandle: EntityHandle | null;
  /**
   * Every bound boss, ascending slot index (`R-2.11`): its handle, HP (`R-7.1`), max HP
   * (`R-12.11`) and phase (`R-12.3`). Survival can hold more than one (`R-1.12`).
   */
  bosses: { handle: EntityHandle; hp: number; hpMax: number; phase: number }[];
  /**
   * The current region, 1-based (`RegionDef.regionIndex`, `R-1.5`); `0` in a mode with no
   * region machine (`R-1.12`). The world renderer picks its palette and props from it.
   */
  regionIndex: number;
  /**
   * The map the current region belongs to (`MapDef.id`, `R-26.1`). Optional; absent means
   * Verdant Wilds. The world renderer picks its region records from it. Not hashed.
   */
  mapId?: string;
  /**
   * The portal: its position and its charge (`R-1.9`, `R-13.4`). The publisher carries it on
   * every frame; the values describe a live portal only while `portalLive` is `true`.
   */
  portal: { x: number; y: number; z: number; chargeTicks: number; chargeTicksMax: number };
  /** Whether a portal is live this frame (`R-1.9`, `R-13.4`). */
  portalLive: boolean;
  /** D-682: the goddess defense layer; absent in every other mode. */
  defense?: DefenseRenderView | undefined;
  /**
   * Packed ground telegraphs, five floats per row `[x, z, radius, startTick, endTick]`, rows
   * `[0, telegraphCount)`, at most `POOL_CAPACITIES.zone` rows (`13` §5.5). Progress is read
   * from the ticks (`09` §8.1). Sources: boss `slamZone` wind-ups (`R-12.8`) and the
   * Star Fall telegraph (`R-19.7`).
   */
  telegraphs: Float32Array;
  telegraphCount: number;
  /**
   * Attacks in their wind-up, `ATTACK_ROW_FLOATS` floats per row (`ATTACK_ROW`), rows
   * `[0, attackCount)`, with `attackKeys[i]` naming row `i`'s telegraph registry entry (an enemy's
   * `telegraphStyle`, a boss move id or a phase-transition key). Sources: every enemy wind-up near
   * the player, every boss move wind-up without a hazard row, every boss phase transition
   * (`R-30.1`). A read-only projection, not hashed; absent from a producer that publishes none.
   */
  /** The registry key of each `telegraphs` row (`slam_zone`, `starfall`), parallel to it (`R-30.1`). */
  telegraphKeys?: string[];
  attackRows?: Float32Array;
  attackKeys?: string[];
  attackCount?: number;
  /**
   * The boss intro's clock (`R-12.9`). The publisher carries it on every frame; the intro runs
   * while `ticksLeft > 0`. `ticksTotal` is halved by `reduceMotion` (`R-4.6`). `handle` is
   * the boss whose intro runs (the lowest slot in `INTRO`), `NULL_HANDLE` when none does.
   */
  bossIntro: { handle: EntityHandle; ticksLeft: number; ticksTotal: number };
  /**
   * `R-21.14` — the run's active arrow attribute id, `undefined` when none (the publisher assigns it every frame). Render glows the class
   * basic attack's projectile body in the attribute's colour. Publish-only, not hashed.
   */
  arrowAttribute?: string | undefined;
}

/** Read-only view of the run for the renderer (`10` §11). */
export interface SnapshotReader {
  readonly frame: Readonly<RenderSnapshot>;
  /** Interpolation factor in `[0, 1)`. */
  readonly alpha: number;
}

/**
 * The throttled UI projection (`02` §9.2): the HUD fields plus the level-up
 * candidate set, published on transition edges plus a low-frequency heartbeat —
 * never per tick. Declared at L0 because `ui` (L5) reads it while `sim` (L2)
 * produces it (AGENTS.md §3).
 */
export interface UiProjection {
  /** Session phase (R-1.14). */
  phase: SessionPhase;
  hp: number;
  hpMax: number;
  shield: number;
  level: number;
  xp: number;
  xpToNext: number;
  /** Elapsed gameplay time (R-1.15). */
  runTimeS: number;
  regionIndex: number;
  objective: string;
  essenceRunTotal: number;
  /** `R-23.14` — the gold collected this run (the loot ledger's gold), for the HUD counter (`08` §16.4). */
  goldRunTotal: number;
  activeAbilities: {
    slotIndex: number;
    abilityId: string;
    level: number;
    cooldownLeft: number;
    cooldownMax: number;
  }[];
  ultimate: { abilityId: string; cooldownLeft: number; cooldownMax: number; ready: boolean };
  boss?: {
    handle: EntityHandle;
    phase: number;
    hp: number;
    hpMax: number;
    /** The boss's player-visible name (`BossDef.displayName`), for the bar's label (`08` §6.6). */
    displayName: string;
    /** `R-12.7`'s enrage flag: set on entering the last phase, never cleared (`08` §6.6). */
    enraged: boolean;
  };
  /**
   * The round index and the active round event (R-19.1, R-19.7). Absent until the
   * first round starts. `event` is present while an event is active.
   */
  round?: {
    index: number;
    event?: { id: string; remainingS: number; durationS: number };
  };
  /**
   * The open choice's candidate set (R-9.9, R-19.9). `source` says whether it is an XP
   * level-up or a round-end choice (R-19.10); `roundIndex` is present for `"round"`.
   */
  choice?: {
    source: "level" | "round";
    level: number;
    roundIndex?: number;
    candidates: ChoiceCandidate[];
    /**
     * `R-20.13` — per candidate, in the same order, the range in metres of the ability it grants,
     * levels or evolves into, at the level it would reach, after the tree tunings and the class's
     * reach ceiling; `NaN` for a candidate with no ability or an ability with no range.
     */
    rangesM?: number[];
    rerolls: number;
    banishes: number;
  };
  /**
   * The dash pip's source (`02` §9.2, `08` §6.2 H14): `charges` of `chargesMax`, and the
   * single chained recharge timer of `R-3.16` as `rechargeLeft` of `rechargeMax`, both in
   * seconds (`R-1.1`).
   */
  dash: { charges: number; chargesMax: number; rechargeLeft: number; rechargeMax: number };
  /**
   * The player's stun for the HUD's drain bar (`R-30.8`): `left` of `max` in seconds (`R-1.1`),
   * `left` 0 while not stunned. `max` is the stun's full length at the player's status resist.
   */
  stun?: { left: number; max: number };
  /**
   * The 1-based wave of a wave region (`R-1.6`, `R-11.22`); absent in every other stage
   * state. Replaces the event reducer `08` §6.2 H11 was built on.
   */
  waveIndex?: number;
  /**
   * The portal's charge (`R-1.9`), present from `PortalSpawned` until activation or leave.
   * `chargeTicks` is zero whenever the player stands outside the radius.
   */
  portal?: { chargeTicks: number; chargeTicksMax: number };
  /** The current `RegionDef.id` (`07` §2); the HUD resolves the display name from content. */
  regionNameKey: string;
  /** `R-21.14` — the run's active arrow attribute id, `undefined` when none (the HUD's attribute badge). */
  arrowAttribute?: string | undefined;
}

/** Read-only, throttled view for the UI (`02` §9.2, `10` §11). */
export interface UiProjectionReader {
  readonly state: Readonly<UiProjection>;
}
// `SaveBoundary` (`10` §11) is declared in `services/save/save-service.ts`, not here: its signatures name `ProfileDoc` (L3) and `RunResult` (L2), which core may not import (this header's scope note), so the boundary lives with its producer per AGENTS §3.

export { ATTACK_ROW, ATTACK_ROW_FLOATS } from "./attack-rows";
export { MESH_KIND } from "./mesh-kind";
export type { MeshKindId } from "./mesh-kind";
export type {
  EssenceBySourceSummary,
  RunResultSummary,
  RunSummaryOutcome,
} from "./run-result-summary";
export type { RunUiBridge } from "./run-ui-bridge";
export { DEFENSE_BRANCH_IDS } from "./defense-ui";
export type { DefenseUiCommand, DefenseUiView } from "./defense-ui";
export { CAM_SENSITIVITY_RANGE } from "./hub-port";
export type {
  HubPort,
  CampOutcome,
  ClassTreeReadModel,
  ResetProgressOutcome,
  TreeOutcome,
  GearItemView,
  GlyphView,
  InventoryReadModel,
  ProfileReadModel,
  RunDifficulty,
  RunHistoryEntry,
  RunHistoryPick,
  RunSetup,
  SettingsModel,
  StatisticsReadModel,
  UiLocale,
  UiScale,
  UpgradeAttemptOutcome,
} from "./hub-port";
export type { UnlockId } from "./unlock";
export { AUDIO_DEFAULT_MASTER, AUDIO_DEFAULT_MUSIC, AUDIO_DEFAULT_SFX } from "./audio";
export {
  BLOOM_SETTING_DEFAULT,
  CAM_DISTANCE_SCALE_CHOICES,
  CAM_DISTANCE_SCALE_DEFAULT,
  clampCameraDistance,
  clampShakeIntensity,
  DAMAGE_NUMBERS_DEFAULT,
  GRAPHICS_QUALITY_CHOICES,
  GRAPHICS_QUALITY_DEFAULT,
  LOW_HEALTH_WARNING_DEFAULT,
  parseGraphicsQuality,
  THREAT_MARKERS_DEFAULT,
  SHAKE_INTENSITY_CHOICES,
  SHAKE_INTENSITY_DEFAULT,
} from "./look-and-feel";
export type { GraphicsQuality } from "./look-and-feel";
export {
  DEFAULT_KEY_BINDINGS,
  REBINDABLE_ACTIONS,
  RESERVED_KEY_CODES,
  effectiveKeys,
  isBindableKeyCode,
  isRebindableAction,
  rebindKey,
  sanitizeKeyOverrides,
} from "./key-bindings";
export type { KeyOverrides, RebindResult, RebindableAction } from "./key-bindings";
export { BESTIARY_ENTRIES } from "./bestiary";
export type { BestiaryEntryRef } from "./bestiary";
export { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD, DEFAULT_CAMERA_PITCH_RAD } from "./camera";

export type { LootItemDrop, RunLootLedger } from "./loot";
export { EMPTY_LOOT_LEDGER } from "./loot";
