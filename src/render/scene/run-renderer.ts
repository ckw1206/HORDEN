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

import type { RenderSnapshot } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import type { StatusKind } from "@/core/content-enums";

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
}

/** The output pipeline's state (`R-29.1`, `R-29.7`), for tests, the capture tools and the perf notes. */
export interface PostStats {
  /** The post chain draws the frame (bloom, vignette, tone mapping); off draws straight to the canvas. */
  readonly active: boolean;
  /** Samples of the HDR target (0 with post off). */
  readonly msaaSamples: number;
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
  /** The grounding and impact counters, for tests and the debug overlay. */
  readonly stats?: Readonly<ImpactStats>;
  /**
   * Tell the renderer whether the `screenShake` setting is on (`R-28.4`); on until set. Shake is
   * also off under reduced motion.
   */
  setScreenShake?(on: boolean): void;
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
export type CreateRunRenderer = (host: HTMLElement) => RunRenderer;
