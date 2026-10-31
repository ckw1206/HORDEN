/**
 * `app/dev/lab-recording` — the reproducible half of the §11.3 feel-lab evidence
 * (`15` §11.5; `14` §15.5's "JSON half … tape id, seed, `14` checkpoint hashes";
 * `14` line 979's every-60-ticks checkpoint default). L6, beside the harness.
 *
 * **What it produces.** Given a lab kind, it builds the lab world from the
 * committed tape's `runSeed`, replays the tape's ordered steps through the sim's
 * own queues/containers, advances a warm-up window with real `stepSimulation`
 * calls, and records the real `R-16.5` `stateHash` at every 60 ticks. The result
 * is plain, serialisable data — the `.json` `pnpm feel` writes beside the PNG.
 *
 * **Why it is a separate module from `lab-observation`.** The observation prints
 * the *measured numbers* a feel-check shows (`R-6.13`, `R-8.4`, `R-8.5`); the
 * recording proves the run is *the same run* a reader can re-derive. They read
 * the same tape (`lab-tapes`) but serve different consumers, so neither is
 * loaded with the other's concern.
 *
 * **Reproducibility.** `recordLabRun` is pure: same tape → same checkpoints. The
 * test `tests/determinism/lab-recording.test.ts` rebuilds each world from the
 * recorded `seed`/`tapeId` and asserts the hash at each recorded checkpoint,
 * which is what makes the `.json` evidence rather than decoration.
 */

import { stateHash, type Progression } from "@/sim/hash";
import { stepSimulation } from "@/sim";
import { allocHandle } from "@/core/ecs";
import type { EffectKind } from "@/content/keys";
import type { StatusSource, StatusStore, StatusWorldHooks } from "@/sim/combat";
import type { LabKind } from "@/render/harness";
import { buildLabSim, driveHit, LAB_NEUTRAL_INPUT } from "./feel-harness";
import { labTapeFor, type LabTape } from "./lab-tapes";

/** One recorded checkpoint: the tick the hash was taken at and the hash itself. */
export interface LabCheckpoint {
  /** The world tick the hash was taken at (`R-16.5` step 1). */
  readonly tick: number;
  /** The `R-16.5` state hash, as a `0x`-prefixed 16-hex-digit string. */
  readonly hash: string;
}

/** A lab recording: the fields `15` §11.5 requires to make a capture reproducible. */
export interface LabRecording {
  /** The replay tape's identifier — the committed fixture's stem. */
  readonly tapeId: string;
  /** The `runSeed` the lab world was created with (`R-16.1`). */
  readonly seed: number;
  /**
   * The content version folded into the hash seed (`R-16.8`). Recorded because a
   * hash taken against different content means a different run.
   */
  readonly contentVersion: string;
  /** The progression the hash covers: level 1, no XP (`R-9.5`), the lab default. */
  readonly progression: Progression;
  /** Checkpoint cadence in ticks — `14` line 979's `[DEFAULT]` of 60. */
  readonly checkpointIntervalTicks: number;
  /** A `{ tick, hash }` at every checkpoint up to the run's final tick. */
  readonly checkpoints: readonly LabCheckpoint[];
}

/** The `R-16.5` step-4 progression the lab hashes under, matching M1's default. */
const LAB_PROGRESSION: Progression = { level: 1, xp: 0 };

/** `14` line 979: the checkpoint cadence default, every 60 ticks. */
export const CHECKPOINT_INTERVAL_TICKS = 60;

/** Format a 64-bit hash as `0x` + 16 lower-case hex digits. */
export function formatHash(hash: bigint): string {
  return `0x${(hash & 0xffffffffffffffffn).toString(16).padStart(16, "0")}`;
}

/** A sink that records every periodic tick the status container fires (`R-8.5`). */
function recordingStatusHooks(): StatusWorldHooks {
  return {
    nearestEnemyWithin: () => null,
    dealDamageTo: () => {
      // The recording does not need the receiver's identity — the observation
      // reports that. The hook exists only so the tape's container calls run on
      // the same path the sim uses.
    },
  };
}

/** Apply the status script through the sim's own container, as the lab does. */
function applyStatusSteps(
  store: StatusStore,
  steps: readonly { kind: EffectKind; count: number }[],
  ownerIndex: number,
  ticks: number,
): void {
  const container = store.containerFor(allocHandle(ownerIndex, 0));
  const hooks = recordingStatusHooks();
  for (const step of steps) {
    const source: StatusSource = {
      sourceHandle: null,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    };
    for (let i = 0; i < step.count; i += 1) container.applyStatus(step.kind, source);
  }
  for (let t = 1; t <= ticks; t += 1) {
    container.tick(t, hooks);
    container.advanceAndExpire(t, () => undefined);
  }
}

/** A sim built from a tape, before any scripted step runs, and its status store. */
interface ReplayWorld {
  readonly sim: ReturnType<typeof buildLabSim>["sim"];
  readonly store: StatusStore;
}

/** Build the tape's lab world. Pure: the same tape builds the same world. */
function buildReplayWorld(lab: LabKind, tape: LabTape): ReplayWorld {
  const { sim } = buildLabSim(lab, { runSeed: tape.runSeed, contentVersion: tape.contentVersion });
  const store = (sim.world.stores.byName as Map<string, unknown>).get(
    "StatusEffects",
  ) as StatusStore;
  return { sim, store };
}

/** Apply the tape's ordered steps through the sim's own queues and container. */
function applyScript(world: ReplayWorld, tape: LabTape): void {
  const { sim, store } = world;
  for (const hit of tape.hits) {
    const health = sim.world.stores.byName.get("Health") as unknown as {
      recordFor(handle: number): { shield: number; shieldMax: number };
    };
    const record = health.recordFor(hit.targetIndex);
    record.shield = hit.shield;
    record.shieldMax = hit.shield;
    driveHit(sim, hit.targetIndex, hit.amount, hit.crit);
  }
  for (const status of tape.statuses) {
    applyStatusSteps(store, status.applications, status.ownerIndex, status.ticks);
  }
}

/**
 * Record a lab run: replay the tape, warm the world up to span the checkpoint
 * window, and take the real `R-16.5` hash at tick 0 and every 60 ticks after it.
 * The returned object is the `.json` `pnpm feel` writes, and the one a test
 * re-derives.
 */
export function recordLabRun(lab: LabKind, tape: LabTape = labTapeFor(lab)): LabRecording {
  const world = buildReplayWorld(lab, tape);

  // Tick 0 is a checkpoint: the world as the tape builds it, before any step.
  const checkpoints: LabCheckpoint[] = [
    { tick: world.sim.world.tick, hash: formatHash(stateHash(world.sim.world, LAB_PROGRESSION)) },
  ];
  applyScript(world, tape);
  let nextCheckpoint = CHECKPOINT_INTERVAL_TICKS;

  for (let t = 0; t < tape.warmupTicks; t += 1) {
    stepSimulation(world.sim, 1, LAB_NEUTRAL_INPUT);
    if (world.sim.world.tick >= nextCheckpoint) {
      checkpoints.push({
        tick: world.sim.world.tick,
        hash: formatHash(stateHash(world.sim.world, LAB_PROGRESSION)),
      });
      nextCheckpoint += CHECKPOINT_INTERVAL_TICKS;
    }
  }

  return {
    tapeId: tape.tapeId,
    seed: tape.runSeed,
    contentVersion: tape.contentVersion,
    progression: LAB_PROGRESSION,
    checkpointIntervalTicks: CHECKPOINT_INTERVAL_TICKS,
    checkpoints,
  };
}
