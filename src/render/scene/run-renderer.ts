/**
 * `render/scene/run-renderer` — the run renderer's public interface (`09` §2–§5).
 * L4. Types only; the implementation exports a factory of type
 * {@link CreateRunRenderer}.
 *
 * The renderer mounts one canvas into a host element, fills that element, follows its
 * size, draws a `RenderSnapshot` each frame and releases everything on dispose. It is
 * a pure consumer of snapshots: it never writes sim state (IR-4, R-2.12, `09` §1).
 * The camera is the renderer's own; the sim never publishes one (`02` §9.1, R-4.7).
 */

import type { GraphicsQuality, RenderSnapshot, SettingsModel } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import type { StatusKind } from "@/core/content-enums";
import type { UltimateRigStats } from "./ultimate-rig";
import type { SkillRigStats } from "./skill-rig";

/** One mounted run renderer. */
/**
 * What one hit is worth to the flash cue (`09` §7.1, §7.3).
 *
 * The app layer computes `self`: only the run knows which handle is the player's, and the
 * renderer must be told whether the model it is flashing is the player taking a hit.
 * `amount` is the number the hit draws (R-24.1, R-24.4); the flash tiers do not read it.
 */
export interface HitFlashInfo {
  /** The damage the hit dealt (`DamageDealt.amount`). */
  readonly amount: number;
  /** Whether the hit was a critical hit. */
  readonly wasCrit: boolean;
  /** The flashed model is the player's own. */
  readonly self: boolean;
  /** The hit was evaded (R-21.5): the player shows `EVADE` (R-24.3) and no flash plays. */
  readonly evaded: boolean;
  /** `DamageDealt.element`, for the number's tint (R-24.1) and the crit burst's colour. */
  readonly element?: string;
  /** `DamageDealt.abilityId`: the skill whose impact effect plays on the target (R-25.1). */
  readonly abilityId?: string | null;
  /** The packed handle of the hit's source, the other half of R-24.11's aggregation key. */
  readonly sourceHandle?: number;
}

/** One `AbilityFired`, for the skill's cast and travel effects (R-25.1). */
export interface SkillCastInfo {
  readonly skillId: string;
  /** The cast origin, world metres. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The packed handle of the cast's target; a handle that is not drawn aims along the player. */
  readonly targetHandle: number;
  /** The skill is at its maximum level (its maximum-level look draws). */
  readonly maxed?: boolean;
  /** The cast's level-scaled radius in metres, or absent/0 to use the record's base (D-652). */
  readonly radiusM?: number;
}

/** One `StatusApplied` or `StatusExpired`, for the status looks (`R-30.7`). */
export interface StatusChangeInfo {
  /** The packed handle of the afflicted entity. */
  readonly handle: number;
  readonly statusKind: StatusKind;
  /** `true` when the status was applied, `false` when it expired. */
  readonly applied: boolean;
}

/** One `EssenceBanked` that carries a world position (R-24.6). */
export interface EssenceWispInfo {
  readonly amount: number;
  readonly x: number;
  readonly z: number;
}

/** What happened, for {@link RunRenderer.impact} (`R-28.2`, `R-28.4`, `R-28.8`). */
export const IMPACT_KIND = {
  /** An `EntityDied`: a death ghost and puff, and a hit pause when a critical hit killed it. */
  DIED: 0,
  /** A `KnockbackApplied`: a heavy-hit shake when it landed on the player. */
  KNOCKBACK: 1,
  /** A `BossDefeated`. */
  BOSS_DEFEATED: 2,
  /** An `UltimateUsed`. */
  ULTIMATE: 3,
} as const;

/** One of the {@link IMPACT_KIND} values. */
export type ImpactKind = (typeof IMPACT_KIND)[keyof typeof IMPACT_KIND];

/** One impact event the renderer turns into presentation (`R-28`). */
export interface ImpactInfo {
  readonly cause: ImpactKind;
  /** The packed handle the event is about (the dead unit, the knocked-back target, the boss, the caster). */
  readonly handle: number;
  /** The handle is the player's. */
  readonly self: boolean;
}

/** What happened to the player's progress, for {@link RunRenderer.reward} (`R-24.12`–`R-24.14`, `R-28.9`). */
export const REWARD_KIND = {
  /** A `LevelReached`. */
  LEVEL_UP: 0,
  /** An `XpCollected`: `value` is the orb's value. */
  XP_COLLECTED: 1,
  /** A `LootCollected`. */
  LOOT_COLLECTED: 2,
} as const;

/** One of the {@link REWARD_KIND} values. */
export type RewardKind = (typeof REWARD_KIND)[keyof typeof REWARD_KIND];

/** One reward event the renderer turns into presentation. */
export interface RewardInfo {
  readonly cause: RewardKind;
  /** The orb's value for `XP_COLLECTED`, the level for `LEVEL_UP`, else 0. */
  readonly value: number;
}

/** How a run ended, for {@link RunRenderer.runEnded}. */
export type RunEndOutcome = "victory" | "defeat";

/** Counters of the grounding and impact layer, rewritten in place each frame (`R-28`). */
export interface ImpactStats {
  /** Blob shadow discs drawn last frame (`R-28.1`). */
  shadows: number;
  /** Death ghosts alive (`R-28.2`). */
  ghosts: number;
  /** Death ghosts started since the renderer was built. */
  ghostsSpawned: number;
  /** Death puffs started since the renderer was built (`R-28.3`). */
  puffs: number;
  /** Shake impulses live (`R-4.5`). */
  shakeImpulses: number;
  /** Frames held by a hit pause since the renderer was built (`R-28.8`). */
  heldFrames: number;
  /** Reward cues played (level-up bursts, sparkles, loot rings) and refused by their limiters. */
  rewardCues: number;
  rewardRefused: number;
  /** Dash cues played (`R-28.10`). */
  dashCues: number;
  /** The camera's field of view and the presentation clock's rate, as last drawn. */
  fovDeg: number;
  timeScale: number;
  /** The pivot-to-eye distance as last drawn, metres (`R-4.3`, `R-28.12`). */
  eyeDistance: number;
  /** Damage numbers live in the pool, and the ones the last frame drew (`R-24.16`: none when off). */
  numbersLive: number;
  numbersDrawn: number;
  /**
   * Demon rows the last frame drew at their own size: the near and far rows of every enemy-class
   * lane that is neither held at zero size for a rigged model that draws it nor waiting for its
   * model to load (`23` §8, `09` §11.9).
   */
  enemiesDrawn: number;
  /** The class file of the player model the last frame drew (`23` §8), or `""` when none draws. */
  playerModel: string;
  /**
   * `R-21.14`: projectile bodies the last drawn frame lit with an arrow attribute's glow, and that
   * glow's sRGB hex (`0` when none glowed).
   */
  arrowGlowing: number;
  arrowGlow: number;
}

/** The output pipeline's state (`R-29.1`, `R-29.7`), for tests, the capture tools and the perf notes. */
export interface PostStats {
  /** The post chain draws the frame (bloom, vignette, tone mapping); off draws straight to the canvas. */
  readonly active: boolean;
  /** Samples of the HDR target (0 with post off). */
  readonly msaaSamples: number;
  /** The bloom pass runs (`R-29.14`): read from the pass itself, so it is true only while post is active and the pass is enabled. */
  readonly bloomOn: boolean;
  /** GPU milliseconds of the last timed frame; `-1` when no timer is running (`?gputime=1` on a GPU with the query extension). */
  gpuMs: number;
  /** Timed frames collected. */
  gpuFrames: number;
}

export interface RunRenderer {
  /** The canvas the renderer appended to its host. */
  readonly canvas: HTMLCanvasElement;
  /**
   * Draw one frame from `snapshot`: interpolate with `snapshot.alpha` (R-2.12), step
   * the camera and render.
   *
   * `dtSeconds` is real elapsed frame time, used only by the camera spring
   * (`09` §5.2). `input` supplies the aim yaw and pitch the camera rig reads
   * (`09` §5.3); `null` holds the last aim. Nothing is allocated per call
   * (`AGENTS.md` §4).
   */
  draw(
    snapshot: Readonly<RenderSnapshot>,
    dtSeconds: number,
    input: Readonly<InputFrame> | null,
  ): void;
  /**
   * Flash the model of `handle` white for a moment (`09` §7.3, §10.10) and float the hit's
   * damage number over it (`09` §15.1, R-24.1–R-24.3). Render only: it changes the instance
   * colour and its own effect pool, nothing the sim reads. A handle that is not drawn is
   * ignored. `info` picks the tier of the cue and the number's style (`09` §7.1).
   */
  flashHit?(handle: number, info: HitFlashInfo): void;
  /**
   * Play the cast and travel phases of the skill that fired (`22`, R-25.1). Render only; a skill
   * with no effect set is ignored.
   */
  skillCast?(info: SkillCastInfo): void;
  /**
   * A status was applied to or expired from an entity (`R-30.7`): the body takes the status's
   * colour and, within range of the player, its looping sprite. Render only.
   */
  statusChanged?(info: StatusChangeInfo): void;
  /**
   * Turn one impact event into presentation: a death ghost, puff and hit pause, a shake impulse
   * (`R-28`). Render only; an event about a handle that is not drawn is ignored.
   */
  impact?(info: ImpactInfo): void;
  /** The output pipeline's state (`R-29`). */
  readonly post?: Readonly<PostStats>;
  /** The staged ultimates' counters (`R-25.14`). */
  readonly ultimate?: Readonly<UltimateRigStats>;
  /** The layered normal-skill effects' counters (`R-25.7`). */
  readonly skills?: Readonly<SkillRigStats>;
  /**
   * Turn one reward event into presentation: the level-up burst, an XP orb's sparkle, a loot
   * collection ring (`R-24.13`, `R-24.14`, `R-28.9`). Render only; rate-limited inside.
   */
  reward?(info: RewardInfo): void;
  /**
   * The run has reached its results (`R-28.12`): start the presentation beat — a slowed
   * presentation clock and a camera push-in — that the results overlay waits for. Render only.
   */
  runEnded?(outcome: RunEndOutcome): void;
  /** The grounding and impact counters, for tests and the debug overlay. */
  readonly stats?: Readonly<ImpactStats>;
  /**
   * Hand the renderer the player's look-and-feel settings (`R-28.15`, `R-29.14`, `R-24.16`,
   * `R-4.14`), read live each frame; the defaults hold until set. Shake is also off under
   * reduced motion.
   */
  setLook?(look: LookSettings): void;
  /** Spawn the Essence wisp of an award at its world position (R-24.6). */
  essenceBanked?(info: EssenceWispInfo): void;
  /**
   * Tell the renderer whether the player asked for reduced motion (`R-14.11`). It skips the
   * boss-intro camera framing while on (`R-4.6`). Presentation only; off until set.
   */
  setReducedMotion?(on: boolean): void;
  /**
   * Draw every non-boss enemy at `scale` times its size (`R-1.18` `enemyRenderScale`, a Challenge
   * modifier). Presentation only: hit areas are the sim's and do not change. 1 until set.
   */
  setEnemyScale?(scale: number): void;
  /**
   * Forget the camera's smoothed state (`09` §5.2): the next frame snaps the rig to its
   * goal instead of easing across the gap a long stall left behind. The driver calls it
   * when the draw-delta ceiling bound or the tab came back from hidden. Presentation
   * only; it writes nothing the sim reads.
   */
  resetView?(): void;
  /**
   * Hold every presentation clock (effects, projectiles' visuals, animation, loot) while a menu
   * has stopped the sim, so nothing visual ages out behind the overlay. Presentation only.
   */
  setPresentationFrozen?(frozen: boolean): void;
  /**
   * D-652: the skill `skillId` is at its maximum level (or not): its casts, bodies and impacts draw the
   * max-level look from now on. A skill with no max-level look is ignored. Render only.
   */
  setSkillMaxed?(skillId: string, maxed: boolean): void;
  /** Forget every max-level mark: no skill draws its max-level look until marked again. */
  clearSkillsMaxed?(): void;
  /**
   * Settles once every model file the run on `mapId` draws has loaded or failed: the class,
   * enemy and boss models, Solenne, the map's props and the ultimates' meshes. It never rejects:
   * a model that failed keeps its stand-in (`09` §11.9). Absent on a renderer that loads no files.
   */
  modelsLoaded?(mapId: string): Promise<void>;
  /**
   * Re-measure the host and resize the canvas, the drawing buffer and the camera
   * aspect to match. The renderer also does this by itself whenever the host's size
   * or the device pixel ratio changes, so the canvas always fills the host; calling
   * it is idempotent.
   */
  resize(): void;
  /** Remove the canvas from the host, stop observing it and release every GPU resource. */
  dispose(): void;
}

/**
 * The factory the implementation exports. Throws when WebGL is unavailable: a
 * renderer that cannot render is a boot failure, not a state to paper over.
 */
export type CreateRunRenderer = (host: HTMLElement, options?: RunRendererOptions) => RunRenderer;

/** What a run's renderer is built with (D-666). */
export interface RunRendererOptions {
  /** The player's graphics tier: `low` and `high` force the effect tier, `auto` follows the GPU probe. */
  readonly quality?: GraphicsQuality;
}

/** The look-and-feel part of the settings the renderer reads. */
export type LookSettings = Pick<
  SettingsModel,
  "shakeIntensity" | "bloom" | "damageNumbers" | "cameraDistance"
> &
  /** D-666: read when a run's renderer is built, not live. */
  Partial<Pick<SettingsModel, "graphicsQuality">>;
