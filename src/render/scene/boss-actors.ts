/**
 * `render/scene/boss-actors` — the in-run boss models (`23` §8, `09` §3.3 path 1). L4.
 *
 * Each boss lane is a rigged glTF model (`public/assets/models/bosses`). The run renderer
 * calls {@link BossActors.update} each frame with the interpolated snapshot; a lane whose
 * model has loaded and holds exactly one live boss is drawn as the model and
 * {@link BossActors.drawn} reports `true` for it, so the renderer stops drawing the lane's
 * instanced placeholder (`09` §11.9: a model that has not loaded, or failed to, leaves the
 * procedural model).
 *
 * Presentation only. The render snapshot carries no action state (`23` §10, `02` §9), so the
 * clips are inferred from what it does carry, and only these are played:
 *
 * | Clip | Shown while |
 * |---|---|
 * | `idle`, `move` | standing, walking (the measured speed) |
 * | `windup`, `attack` | a ground telegraph near the boss is filling or its attack row is in a wind-up, then a short hold after it ends |
 * | `hit` | the boss's HP fell (at most once per {@link HIT_COOLDOWN_S}) |
 * | `phase_break` | the phase number rose, and while the boss intro runs |
 * | `death` | after the boss row has gone with its last HP at or under {@link DEATH_HP_FRAC} of max |
 *
 * `cast`, `active` and `recovery` are authored but not played: nothing in the snapshot marks
 * them. A boss that disappears for another reason (the run ends) just disappears.
 */

import { Color, Group, type DataTexture } from "three";
import { loadCharacterGltf } from "@/render/models";
import { MESH_KIND, type RenderSnapshot } from "@/core/contracts";
import { TELL_EMISSIVE, attackTellOf } from "@/render/world";
import { ATTACK_ROW, ATTACK_ROW_FLOATS } from "@/core/contracts";
import { createCharacterModel, type CharacterModel } from "./character-model";

/** `R-30.6`: the linear colour a boss glows toward the end of a wind-up. */
const TELL_GLOW = new Color(TELL_EMISSIVE);

/** The model file of each boss lane (`16` §6: the lane's `objectId`). */
export const BOSS_FILES: Readonly<Record<number, string>> = {
  [MESH_KIND.BOSS]: "guardian_rootbeast",
  [MESH_KIND.BOSS_FINAL]: "finalboss_rootheart",
};

/** The boss lanes, in a fixed order (iterated every frame without allocating). */
const LANES: readonly number[] = Object.keys(BOSS_FILES).map(Number);

/** Speed above which the move clip plays, metres per second. A presentation choice. */
const MOVE_SPEED_MPS = 0.6;
/** A step longer than this in one frame is a teleport, not a walk, metres. */
const TELEPORT_STEP_M = 8;
/** Smoothing of the measured speed, per second. */
const SPEED_SMOOTH_PER_S = 8;
/** How long the hit clip holds, and the least gap between two of them, seconds. */
const HIT_HOLD_S = 0.5;
const HIT_COOLDOWN_S = 1.5;
/** How long the phase-break clip holds, seconds. */
const PHASE_HOLD_S = 2;
/** How long the attack clip holds after a telegraph ends, seconds. */
const ATTACK_HOLD_S = 0.9;
/** How long a dead boss's model stays to play its death clip, seconds. */
const DEATH_HOLD_S = 3;
/** A boss gone from the snapshot with HP at or under this fraction of max died; any other left. */
const DEATH_HP_FRAC = 0.15;
/** A telegraph whose centre is within this many metres of its radius from the boss is the boss's. */
const TELEGRAPH_REACH_M = 14;

/** A boss that moved at least this far in a frame faces its heading, metres. */
const MOVE_FACING_EPS_M = 0.002;
/** How fast a boss's drawn yaw closes on its target, per second. */
const YAW_TURN_PER_S = 10;

/** The values read from the packed `entities` row of a boss. */
interface Placed {
  x: number;
  y: number;
  z: number;
  rotY: number;
  lane: number;
}

/** The clip state of one boss lane. */
interface LaneState {
  handle: number;
  placed: Placed;
  hp: number;
  /** The HP fell on the last frame the boss was seen: a kill that skipped the nearly-dead range. */
  falling: boolean;
  hpMax: number;
  phase: number;
  seen: boolean;
  speed: number;
  hitLeft: number;
  hitCool: number;
  phaseLeft: number;
  attackLeft: number;
  deathLeft: number;
  winding: boolean;
  /** The drawn yaw, radians: the sim never writes a boss row's yaw, so the view derives it. */
  yaw: number;
}

export interface BossActors {
  /** Added to the scene once; holds the drawn boss models. */
  readonly root: Group;
  /** Whether any model has loaded; until then {@link update} has nothing to do and need not be called. */
  readonly ready: boolean;
  /** Pose and animate the boss models of `frame`. */
  update(
    frame: Pick<
      RenderSnapshot,
      | "entities"
      | "entityHandles"
      | "bosses"
      | "player"
      | "telegraphs"
      | "telegraphCount"
      | "tick"
      | "bossIntro"
    > &
      Partial<Pick<RenderSnapshot, "alpha" | "attackRows" | "attackKeys" | "attackCount">>,
    dtSeconds: number,
  ): void;
  /** Whether `lane`'s model is drawn this frame (the caller hides the lane's instances). */
  drawn(lane: number): boolean;
  /**
   * Whether `lane`'s model is still loading. The caller keeps the lane's instanced placeholder
   * at zero size meanwhile, so no placeholder boss shows before the model (`09` §11.9: only a
   * failed load leaves it).
   */
  awaiting(lane: number): boolean;
  /** Settles once every boss model has loaded or failed; it never rejects. */
  readonly loaded: Promise<void>;
  dispose(): void;
}

/** Load the drawable model of a boss file; the default fetches the committed `.glb`. */
export type LoadBossModel = (file: string) => Promise<CharacterModel>;

/** `baseUrl` is where the model files are served from; `null` loads nothing. `loadModel` is a seam for tests. */
export function createBossActors(
  baseUrl: string | null,
  gradientMap: DataTexture,
  loadModel: LoadBossModel = (file) =>
    loadCharacterGltf(`${baseUrl}assets/models/bosses/${file}.glb`, "boss").then((character) =>
      createCharacterModel(character, gradientMap),
    ),
): BossActors {
  const root = new Group();
  root.visible = false;
  const models = new Map<number, CharacterModel>();
  const loading = new Set<number>();
  const failed = new Set<number>();
  const states = new Map<number, LaneState>();
  const shown = new Set<number>();
  const laneCount = new Map<number, number>();
  let disposed = false;

  const loads: Promise<void>[] = [];
  function load(lane: number, file: string): void {
    if (baseUrl === null || loading.has(lane)) return;
    loading.add(lane);
    const done = loadModel(file)
      .then((model) => {
        if (disposed) {
          model.dispose();
          return;
        }
        models.set(lane, model);
        model.root.visible = false;
        root.add(model.root);
      })
      .catch((error: unknown) => {
        failed.add(lane);
        // The lane keeps its procedural model (`09` §11.9); say so once.
        console.warn(`render/scene: boss model "${file}" did not load`, error);
      });
    loads.push(done);
  }
  for (let k = 0; k < LANES.length; k += 1) load(LANES[k]!, BOSS_FILES[LANES[k]!]!);
  const loaded = Promise.all(loads).then(() => undefined);

  function stateOf(lane: number, handle: number): LaneState {
    let s = states.get(lane);
    if (s === undefined || s.handle !== handle) {
      s = {
        handle,
        placed: { x: 0, y: 0, z: 0, rotY: 0, lane },
        hp: 0,
        falling: false,
        hpMax: 1,
        phase: 0,
        seen: false,
        speed: 0,
        hitLeft: 0,
        hitCool: 0,
        phaseLeft: 0,
        attackLeft: 0,
        deathLeft: 0,
        winding: false,
        yaw: 0,
      };
      states.set(lane, s);
    }
    return s;
  }

  /** Whether a ground telegraph of `frame` near (`x`, `z`) is still filling. */
  function telegraphNear(
    frame: Pick<RenderSnapshot, "telegraphs" | "telegraphCount" | "tick">,
    x: number,
    z: number,
  ): boolean {
    const rows = frame.telegraphs;
    for (let i = 0; i < frame.telegraphCount; i += 1) {
      const o = i * 5;
      const dx = rows[o]! - x;
      const dz = rows[o + 1]! - z;
      const reach = rows[o + 2]! + TELEGRAPH_REACH_M;
      if (dx * dx + dz * dz <= reach * reach && frame.tick < rows[o + 4]!) return true;
    }
    return false;
  }

  function play(model: CharacterModel, s: LaneState): void {
    model.play(
      s.deathLeft > 0
        ? "death"
        : s.phaseLeft > 0
          ? "phase_break"
          : s.hitLeft > 0
            ? "hit"
            : s.winding
              ? "windup"
              : s.attackLeft > 0
                ? "attack"
                : s.speed > MOVE_SPEED_MPS
                  ? "move"
                  : "idle",
    );
  }

  return {
    root,
    loaded,
    get ready(): boolean {
      return models.size > 0;
    },
    drawn(lane): boolean {
      return shown.has(lane);
    },
    awaiting(lane): boolean {
      return loading.has(lane) && !models.has(lane) && !failed.has(lane);
    },
    update(frame, dt): void {
      shown.clear();
      laneCount.clear();
      const bosses = frame.bosses;
      for (let b = 0; b < bosses.length; b += 1) {
        const handles = frame.entityHandles;
        for (let i = 0; i < handles.length; i += 1) {
          if (handles[i] !== bosses[b]!.handle) continue;
          const lane = frame.entities[i * 7 + 5]!;
          laneCount.set(lane, (laneCount.get(lane) ?? 0) + 1);
        }
      }
      // Bosses alive: place and animate.
      for (let b = 0; b < bosses.length; b += 1) {
        const boss = bosses[b]!;
        const handles = frame.entityHandles;
        let row = -1;
        for (let i = 0; i < handles.length; i += 1) {
          if (handles[i] === boss.handle) {
            row = i;
            break;
          }
        }
        if (row < 0) continue;
        const o = row * 7;
        const lane = frame.entities[o + 5]!;
        const model = models.get(lane);
        if (model === undefined || laneCount.get(lane) !== 1) continue;
        const s = stateOf(lane, boss.handle);
        const p = s.placed;
        const sx = frame.entities[o + 1]! - p.x;
        const sz = frame.entities[o + 3]! - p.z;
        let step = Math.sqrt(sx * sx + sz * sz);
        if (!s.seen || step > TELEPORT_STEP_M) step = 0;
        p.x = frame.entities[o + 1]!;
        p.y = frame.entities[o + 2]!;
        p.z = frame.entities[o + 3]!;
        // The sim leaves a boss row's yaw at 0, so face the way it walks, else toward the player
        // (the boss aims at them in a wind-up); hold the last facing when neither applies.
        let target = s.yaw;
        if (step > MOVE_FACING_EPS_M) target = Math.atan2(sx, sz);
        else if (windupYaw(frame, row) !== null) target = windupYaw(frame, row)!;
        else {
          const tx = frame.player.x - p.x;
          const tz = frame.player.z - p.z;
          if (tx * tx + tz * tz > 1e-6) target = Math.atan2(tx, tz);
        }
        if (!s.seen || dt <= 0) s.yaw = target;
        else {
          const d = Math.atan2(Math.sin(target - s.yaw), Math.cos(target - s.yaw));
          s.yaw += d * Math.min(1, dt * YAW_TURN_PER_S);
        }
        p.rotY = s.yaw;
        if (dt > 0) {
          s.speed += (step / dt - s.speed) * Math.min(1, dt * SPEED_SMOOTH_PER_S);
          s.hitLeft -= dt;
          s.hitCool -= dt;
          s.phaseLeft -= dt;
          s.attackLeft -= dt;
        }
        if (s.seen) {
          if (boss.hp < s.hp && s.hitCool <= 0) {
            s.hitLeft = HIT_HOLD_S;
            s.hitCool = HIT_COOLDOWN_S;
          }
          if (boss.phase > s.phase) s.phaseLeft = PHASE_HOLD_S;
        }
        if (frame.bossIntro.handle === boss.handle && frame.bossIntro.ticksLeft > 0) {
          s.phaseLeft = Math.max(s.phaseLeft, 0.25);
        }
        const tell = attackTellOf(frame, boss.handle);
        const winding = tell > 0 || telegraphNear(frame, p.x, p.z);
        if (!winding && s.winding) s.attackLeft = ATTACK_HOLD_S;
        s.winding = winding;
        s.falling = boss.hp < s.hp;
        s.hp = boss.hp;
        s.hpMax = boss.hpMax;
        s.phase = boss.phase;
        s.seen = true;
        s.deathLeft = 0;
        // R-30.6: the model's own emissive rises with the wind-up (squared, like the instance tint).
        model.setGlow?.(TELL_GLOW.r, TELL_GLOW.g, TELL_GLOW.b, tell * tell);
        play(model, s);
        place(model, p, dt);
        shown.add(lane);
      }
      // A boss that left the snapshot nearly dead (or on a falling HP) plays its death clip where it fell.
      for (let k = 0; k < LANES.length; k += 1) {
        const lane = LANES[k]!;
        const s = states.get(lane);
        const model = models.get(lane);
        if (s === undefined || model === undefined || shown.has(lane)) continue;
        if (laneCount.has(lane) || isBound(frame, s.handle)) {
          s.seen = false; // a live boss owns the lane (or its row is missing this frame): no ghost
          continue;
        }
        if (s.seen && (s.hp <= s.hpMax * DEATH_HP_FRAC || s.falling)) s.deathLeft = DEATH_HOLD_S;
        s.seen = false;
        if (s.deathLeft > 0) {
          s.deathLeft -= dt;
          if (s.deathLeft > 0) {
            play(model, s);
            place(model, s.placed, dt);
            shown.add(lane);
          }
        }
      }
      for (let k = 0; k < LANES.length; k += 1) {
        const model = models.get(LANES[k]!);
        if (model !== undefined) model.root.visible = shown.has(LANES[k]!);
      }
      root.visible = shown.size > 0;
    },
    dispose(): void {
      disposed = true;
      for (let k = 0; k < LANES.length; k += 1) models.get(LANES[k]!)?.dispose();
      models.clear();
      states.clear();
    },
  };

  /** Whether `handle` is one of the frame's bound bosses. */
  function isBound(frame: Pick<RenderSnapshot, "bosses">, handle: number): boolean {
    for (let i = 0; i < frame.bosses.length; i += 1)
      if (frame.bosses[i]!.handle === handle) return true;
    return false;
  }

  function place(model: CharacterModel, p: Placed, dt: number): void {
    model.root.position.set(p.x, p.y, p.z);
    model.root.rotation.y = p.rotY;
    model.update(dt);
  }
}

/**
 * The yaw of a boss's committed wind-up (the sim's aim, which locks in the wind-up's second half),
 * or `null` when it has none. The model turns with the strike, not with the live player.
 */
function windupYaw(
  frame: Partial<Pick<RenderSnapshot, "attackRows" | "attackCount">>,
  entityRow: number,
): number | null {
  const rows = frame.attackRows;
  if (rows === undefined) return null;
  const n = Math.min(frame.attackCount ?? 0, Math.floor(rows.length / ATTACK_ROW_FLOATS));
  for (let r = 0; r < n; r += 1) {
    const at = r * ATTACK_ROW_FLOATS;
    if (rows[at + ATTACK_ROW.ENTITY_ROW] !== entityRow) continue;
    const yaw = rows[at + ATTACK_ROW.YAW]!;
    return Number.isNaN(yaw) ? null : yaw;
  }
  return null;
}
