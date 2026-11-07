/**
 * `tests/unit/round/round-harness` — shared drivers for the round-loop tests.
 *
 * Two ways to drive the loop: the real scheduler (`SimHarness.step`, every registered
 * system) for lifecycle behaviour, and `driveRound` (the loop alone, one chosen event
 * registry, `world.tick` advanced by hand) for an effect's start, tick and end.
 */

import { ENEMY_DEFS, type EnemyDef } from "@/content/enemies";
import type { RoundEventDef } from "@/content/keys";
import type { RunMode } from "@/core/content-enums";
import type { EntityHandle } from "@/core/ids";
import type { EventKind, GameEvent } from "@/core/events";
import { idx } from "@/core/ecs";
import type { Sim } from "@/sim";
import { createRoundScratch, stepRound } from "@/sim/round";
import { setInvulnerable, type HealthStore, type TransformStore } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/**
 * A run of `mode` from a fixed seed, on the fixture content. A round clear opens the
 * round-end choice (R-19.9) and the loop waits behind it (R-19.10); `answerLevelUps`
 * skips each open screen so a run can pass its first round.
 *
 * The player is invulnerable (R-7.5) through the production setter: with real enemy
 * velocity (R-11.8) an idle player is caught and the run ends inside the first round,
 * and the round loop only runs while the run is live (R-14.3). The loop, not survival,
 * is what these tests drive.
 */
export function roundRun(mode: RunMode, runSeed = 0x15a1, answerLevelUps = false): SimHarness {
  const run = makeSim({
    content: createFixtureSpec(),
    runSeed,
    mode,
    creatureId: "fix_creature",
    difficulty: "Normal",
    answerLevelUps,
  });
  const player = playerHandleOf(run.sim.world);
  if (player !== undefined) {
    setInvulnerable(healthStoreFor(run.sim.world).recordFor(player), 1e12);
  }
  return run;
}

/** A copy of `def` that is eligible from round 1, so a test can start it on the first round. */
export function fromRoundOne(def: RoundEventDef): RoundEventDef {
  return { ...def, minRound: 1 };
}

/**
 * Step the round loop alone over `defs`, advancing `world.tick` by hand, and return the
 * events emitted. `events` is the harness's own drain, so a caller reads what this
 * call produced.
 */
export function driveRound(
  run: SimHarness,
  defs: readonly RoundEventDef[],
  ticks: number,
  scratch = createRoundScratch(),
): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < ticks; i += 1) {
    run.sim.world.tick += 1;
    stepRound(run.sim, defs, scratch);
    for (const event of run.drainEvents()) out.push(event);
  }
  return out;
}

/** The events of `kind` in `events`, in order. */
export function ofKind<K extends EventKind>(events: readonly GameEvent[], kind: K): GameEvent<K>[] {
  return events.filter((e) => e.kind === kind) as unknown as GameEvent<K>[];
}

/** The ids of the `Round*` events, in order, each tagged with its tick. */
export function roundTrace(events: readonly GameEvent[]): string[] {
  return events
    .filter((e) => e.kind.startsWith("Round"))
    .map((e) => `${e.kind}@${(e as { tick: number }).tick}`);
}

/**
 * The catalogue index of the Gilded Imp's enemy record, registering a minimal record
 * under that id when the catalogue has none yet. The spawn drain reads the catalogue
 * the same way; a test that realises the imp by hand needs the code the `Enemy` row
 * carries to resolve back to the id.
 */
export function impArchetypeCode(): number {
  const defs = ENEMY_DEFS as EnemyDef[];
  const found = defs.findIndex((d) => (d.id as string) === "treasure_imp");
  if (found >= 0) return found;
  defs.push({ ...(defs[0] as EnemyDef), id: "treasure_imp" as EnemyDef["id"] });
  return defs.length - 1;
}

interface EnemyStoreWrite {
  set(index: number, row: Record<string, number>): void;
}

/**
 * Put one live enemy into the world the way the spawn drain does: a handle, an `Enemy`
 * row, a `Transform` row, a `Health` row, and an entry in the spatial grid.
 */
export function placeEnemy(sim: Sim, x: number, z: number, archetypeId = 0): EntityHandle {
  const { world } = sim;
  const handle = world.handles.alloc();
  const slot = idx(handle);
  (world.stores.byName.get("Enemy") as EnemyStoreWrite).set(slot, {
    archetypeId,
    faction: 0,
    spawnAnchorIdx: 0,
    tier: 0,
  });
  (world.stores.byName.get("Transform") as TransformStore).place(slot, { x, z }, 0);
  const record = (world.stores.byName.get("Health") as HealthStore).recordFor(handle);
  record.maxHealth = 100;
  record.health = 100;
  world.spatialHash.insert(handle, x, z);
  return handle;
}
