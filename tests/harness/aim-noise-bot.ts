/**
 * `tests/harness/aim-noise-bot` — the aim measurement of the gamepad design §3.2 (R-33.15).
 *
 * The shipped `PlayBot` supplies movement and buttons; this harness replaces only the
 * frame's `aimYaw` with a model of one look device chasing the nearest demon (R-14.8: the
 * sim sees an `InputFrame` and nothing else), and reads the sim without writing it. The
 * mouse model turns almost at once and carries hand jitter. The pad model drives a stick:
 * a proportional command plus tremor goes through the R-33.3 deadzone and curve, and the
 * shaped deflection turns the yaw at no more than `PAD_LOOK_RATE_RAD_S` (R-33.4), so the
 * pad's slower turn and its deadzone are what the measurement exercises. All noise draws
 * come from a seeded stream; nothing reads a clock.
 *
 * R-33.15's measure is the directional casts per minute (fires per minute) each device gets
 * from the same seeds: a directional ability (R-5.6 row 5) casts only into its 45° cone, and the
 * sim waits rather than casting at nothing, so a device that lines targets up slower casts less.
 * A *fire* is a directional ability's cooldown starting. The cone-miss counts (an *attempt*
 * opens when a ready directional ability first has a demon in reach and is a *miss* when the
 * cone is empty then) are kept as a diagnostic; the cone test is the resolver's own arithmetic,
 * read-only.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import type { AbilityDef } from "@/content/abilities";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { abilitySlotsFor, createAbilityStats, fillAbilityStats } from "@/sim/abilities";
import { createTargetResult, selectTargets, type TargetingQuery } from "@/sim/combat";
import { createCandidateBuffer } from "@/sim/spatial";
import { buildTargetingWorld } from "@/sim/systems/targeting-system";
import { stepSimulation } from "@/sim";
import { PAD_CURVE_DEFAULT, PAD_DEADZONE_DEFAULT, PAD_LOOK_RATE_RAD_S } from "@/services/input";
import { shapeStick, type ShapedStick } from "@/services/input/pad/stick-shape";
import { PlayBot, driveRun } from "./play-bot";

/** The look device a trial models; `away` is the vacuity control (aims directly away from the crowd of demons). */
export type AimModel = "mouse" | "pad" | "away";

export interface AimTrial {
  readonly seed: number;
  readonly model: AimModel;
  /** Attempts opened (ready directional ability, demon in reach). */
  readonly attempts: number;
  /** Attempts whose cone was empty when they opened. */
  readonly misses: number;
  /** Ticks with a ready directional ability and a demon in reach. */
  readonly readyTicks: number;
  /** Of those ticks, the ones with an empty cone. */
  readonly missTicks: number;
  /** Casts the sim actually made: a directional ability's cooldown starting (R-33.15's count). */
  readonly fires: number;
  /** Simulated minutes the trial ran. */
  readonly minutes: number;
}

/** Human reaction delay shared by both models, in ticks. */
const REACTION_TICKS = 10;
/** Mouse: share of the yaw error closed per tick, and its jitter per tick, radians. */
const MOUSE_GAIN = 0.3;
const MOUSE_JITTER_RAD = 0.02;
/** Pad: stick deflection per radian of error, and thumb tremor on the stick axis. */
const PAD_STICK_PER_RAD = 2.0;
const PAD_TREMOR = 0.03;
const TICK_S = 1 / 60;
const TICKS_PER_MINUTE = 3600;
/** The ability system ticks cooldowns and fires in one tick, so a slot at 1 tick left casts on the next step if a target is held. */
const READY_NEXT_TICK = 1;
/** The crowd the `away` control turns its back on, metres. */
const CROWD_RADIUS_M = 10;
const TWO_PI = Math.PI * 2;

/** mulberry32: a small seeded stream for the noise. */
function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(next: () => number): number {
  const u = Math.max(next(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TWO_PI * next());
}

function wrap(angle: number): number {
  let a = angle % TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  else if (a <= -Math.PI) a += TWO_PI;
  return a;
}

const DIRECTIONAL: ReadonlySet<string> = new Set(
  ABILITY_DEFS.filter((d: AbilityDef) => d.targetStrategy === "directional").map((d) => d.id),
);
const DEF_BY_ID: ReadonlyMap<string, AbilityDef> = new Map(ABILITY_DEFS.map((d) => [d.id, d]));

/** Play one seed under one look model for `ticks` ticks and count directional attempts and misses. */
export function runAimTrial(seed: number, model: AimModel, ticks: number): AimTrial {
  const content = loadRunContent();
  const sim = createRunSim(
    { runSeed: seed, mode: "classic", creatureId: "thornback", difficulty: "Normal" },
    content,
    { emit() {} },
  );
  // The aim models act on the yaw-0 frames of the kiting bot, so the close-range branch is off.
  const bot = new PlayBot(sim, content, "normal", { closeRange: false });
  const w = sim.world;
  const enemies = w.stores.byName.get("Enemy") as {
    slots(): Iterable<number>;
    get(i: number): { faction?: number } | undefined;
  };
  const transforms = w.stores.byName.get("Transform") as {
    positionOf(i: number): { x: number; z: number } | undefined;
  };
  const noise = stream(seed * 7919 + 17);
  const shaped: ShapedStick = { dirX: 0, dirY: 0, c: 0 };
  const history: number[] = [];
  const origin = { x: 0, y: 0, z: 0 };
  const aim = { x: 0, y: 0, z: 0 };
  const query: TargetingQuery = {
    origin,
    rangeM: 0,
    targetFilter: "enemy",
    requireLineOfSight: false,
    strategy: "nearest",
    aimDir: aim,
  };
  const stats = createAbilityStats();
  const result = createTargetResult();
  const buffer = createCandidateBuffer();
  let yaw = 0;
  let open = false;
  let attempts = 0;
  let misses = 0;
  let readyTicks = 0;
  let missTicks = 0;
  let fires = 0;
  const slotWasReady: boolean[] = [];

  driveRun(
    sim,
    bot,
    (frame) => {
      const px = w.progression.playerX;
      const pz = w.progression.playerZ;
      let nearest = Infinity;
      let target = Number.NaN;
      let crowdX = 0;
      let crowdZ = 0;
      for (const slot of enemies.slots()) {
        if ((enemies.get(slot)?.faction ?? 0) !== 0) continue;
        const p = transforms.positionOf(slot);
        if (p === undefined) continue;
        const d = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
        if (d < CROWD_RADIUS_M * CROWD_RADIUS_M) {
          const len = Math.sqrt(d) || 1;
          crowdX += (p.x - px) / len;
          crowdZ += (p.z - pz) / len;
        }
        if (d < nearest) {
          nearest = d;
          target = Math.atan2(p.x - px, p.z - pz);
        }
      }
      history.push(target);
      const seen =
        history.length > REACTION_TICKS
          ? history[history.length - 1 - REACTION_TICKS]!
          : Number.NaN;
      if (!Number.isNaN(seen)) {
        const goal =
          model === "away"
            ? crowdX * crowdX + crowdZ * crowdZ > 1e-6
              ? Math.atan2(crowdX, crowdZ) + Math.PI
              : seen + Math.PI
            : seen;
        const err = wrap(goal - yaw);
        if (model === "pad") {
          const stick = Math.max(
            -1,
            Math.min(1, PAD_STICK_PER_RAD * err + PAD_TREMOR * gauss(noise)),
          );
          shapeStick(stick, 0, PAD_DEADZONE_DEFAULT, PAD_CURVE_DEFAULT, shaped);
          yaw += Math.sign(stick) * shaped.c * PAD_LOOK_RATE_RAD_S * TICK_S;
        } else {
          yaw += MOUSE_GAIN * err + MOUSE_JITTER_RAD * gauss(noise);
        }
      } else if (model !== "pad") {
        yaw += MOUSE_JITTER_RAD * gauss(noise);
      }

      // The sim sees a frame whose move is camera-relative (R-14.7): turn the bot's world move into it.
      const wx = frame.move.x;
      const wz = frame.move.y;
      frame.move.x = -Math.cos(yaw) * wx + Math.sin(yaw) * wz;
      frame.move.y = Math.sin(yaw) * wx + Math.cos(yaw) * wz;
      frame.aimYaw = yaw;
      stepSimulation(sim, 1, frame);

      // Observe after the step with the sim's own resolver (the one TargetingSystem runs), asked
      // read-only: a ready directional slot with any live demon in reach (a `nearest` query) is a
      // cast opportunity, and it finds a target when the `directional` query over this frame's
      // aim returns one. Dying demons and the range scaling are the sim's, not ours.
      const progression = w.progression;
      origin.x = progression.playerX;
      origin.y = progression.playerY;
      origin.z = progression.playerZ;
      aim.x = Math.sin(yaw);
      aim.z = Math.cos(yaw);
      let opportunity = false;
      let coneFound = false;
      const activeSlots = abilitySlotsFor(w)?.active ?? [];
      for (let s = 0; s < activeSlots.length; s += 1) {
        const instance = activeSlots[s];
        const def =
          instance === null || instance === undefined ? undefined : DEF_BY_ID.get(instance.defId);
        if (instance === null || instance === undefined || def === undefined) {
          slotWasReady[s] = false;
          continue;
        }
        if (!DIRECTIONAL.has(instance.defId)) {
          slotWasReady[s] = false;
          continue;
        }
        const ready = instance.cooldownRemainingTicks <= READY_NEXT_TICK;
        if (slotWasReady[s] === true && !ready) fires += 1;
        slotWasReady[s] = ready;
        if (!ready) continue;
        const targeting = buildTargetingWorld(sim, buffer);
        fillAbilityStats(def, instance.level, stats);
        query.rangeM = stats.range;
        query.strategy = "nearest";
        selectTargets(targeting, query, w.rng.STREAM_COMBAT, result);
        if (result.handle === null) continue;
        opportunity = true;
        query.strategy = "directional";
        selectTargets(targeting, query, w.rng.STREAM_COMBAT, result);
        if (result.handle !== null) coneFound = true;
      }
      if (opportunity) {
        readyTicks += 1;
        if (!coneFound) missTicks += 1;
        if (!open) {
          attempts += 1;
          if (!coneFound) misses += 1;
        }
      }
      open = opportunity && !coneFound;
    },
    { maxTicks: ticks },
  );
  return {
    seed,
    model,
    attempts,
    misses,
    readyTicks,
    missTicks,
    fires,
    minutes: ticks / TICKS_PER_MINUTE,
  };
}

export interface AimAggregate {
  readonly attempts: number;
  readonly misses: number;
  readonly share: number;
  readonly tickShare: number;
  /** Directional casts per simulated minute over the trials (R-33.15). */
  readonly firesPerMin: number;
  readonly fires: number;
}

export function aggregate(trials: readonly AimTrial[]): AimAggregate {
  let attempts = 0;
  let misses = 0;
  let ready = 0;
  let missTicks = 0;
  let fires = 0;
  let minutes = 0;
  for (const t of trials) {
    fires += t.fires;
    minutes += t.minutes;
    attempts += t.attempts;
    misses += t.misses;
    ready += t.readyTicks;
    missTicks += t.missTicks;
  }
  return {
    attempts,
    misses,
    share: attempts === 0 ? 0 : misses / attempts,
    tickShare: ready === 0 ? 0 : missTicks / ready,
    fires,
    firesPerMin: minutes === 0 ? 0 : fires / minutes,
  };
}
