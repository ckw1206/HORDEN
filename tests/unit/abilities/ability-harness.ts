/**
 * Shared fixtures for the ability delivery tests: a headless sim, dummy hostile
 * units placed at exact positions, a loadout setter and an input tape.
 */

import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import { INPUT_BUTTON } from "@/core/input";
import type { AbilityDef } from "@/content/abilities";
import type { GameEvent } from "@/core/events";
import {
  casterHandleFor,
  createAbilityInstance,
  setAbilitySlots,
  type AbilityInstance,
} from "@/sim/abilities";
import { healthStoreFor } from "@/sim/systems/health-system";
import type { Sim } from "@/sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/** A fresh headless sim at `RUN_ACTIVE` with no loadout. */
export function newHarness(seed = 4242, answerLevelUps = false): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: seed,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
    answerLevelUps,
  });
}

/** Hit points a dummy carries, large enough that no test kills it. */
export const DUMMY_HP = 1_000_000;

/** Place a hostile `Enemy` unit at `(x, z)` with a `Health` row and no AI. */
export function spawnDummy(sim: Sim, x: number, z: number, hp = DUMMY_HP): EntityHandle {
  const handle = sim.world.handles.alloc();
  const stores = sim.world.stores.byName;
  (stores.get("Enemy") as { set(i: number, row: Record<string, number>): void }).set(idx(handle), {
    archetypeId: 0,
    faction: 0,
    spawnAnchorIdx: 0,
    tier: 0,
  });
  (stores.get("Transform") as { set(i: number, row: Record<string, number>): void }).set(
    idx(handle),
    { x, y: 0, z, rotY: 0, facingX: 0, facingZ: 1, prevX: x, prevZ: z, prevRotY: 0 },
  );
  const record = healthStoreFor(sim.world).recordFor(handle);
  record.maxHealth = hp;
  record.health = hp;
  return handle;
}

/** Current health of `handle`. */
export function healthOf(sim: Sim, handle: EntityHandle): number {
  return healthStoreFor(sim.world).recordFor(handle).health;
}

/** Give the player an effectively unlimited health pool so a long run is not cut short. */
export function immortal(sim: Sim): void {
  const caster = casterHandleFor(sim);
  if (caster === null) throw new Error("harness: no player entity");
  const record = healthStoreFor(sim.world).recordFor(caster);
  record.maxHealth = 1e12;
  record.health = 1e12;
}

/** Install a loadout of `active` defs (slot order) and an optional ultimate. */
export function equip(
  sim: Sim,
  active: readonly AbilityDef[],
  ultimate: AbilityDef | null = null,
  levels: readonly number[] = [],
): { active: AbilityInstance[]; ultimate: AbilityInstance | null } {
  const instances: (AbilityInstance | null)[] = [null, null, null, null];
  active.forEach((def, i) => {
    instances[i] = createAbilityInstance(def, i, levels[i] ?? 1);
  });
  const ult = ultimate === null ? null : createAbilityInstance(ultimate, -2, 1);
  setAbilitySlots(sim.world, { active: instances, passive: [], ultimate: ult });
  return { active: instances.filter((i): i is AbilityInstance => i !== null), ultimate: ult };
}

/** One tape frame: aim `yaw`, optionally the ultimate pressed on every tick. */
export function tape(yaw = 0, pressUltimate = false): { at(seq: number): InputFrame } {
  return {
    at: () => ({
      move: { x: 0, y: 0 },
      aimYaw: yaw,
      aimPitch: 0,
      buttons: pressUltimate ? INPUT_BUTTON.ULTIMATE : 0,
      pressed: pressUltimate ? INPUT_BUTTON.ULTIMATE : 0,
      seq: 0,
    }),
  };
}

/**
 * Advance `ticks` ticks one at a time with the round event's damage buff pinned to
 * `buff` before every tick (the round system rewrites it at the end of each tick,
 * so a test that wants an exact `R-6.2` pool sets it each time).
 */
export function drive(
  h: SimHarness,
  ticks: number,
  input: { at(seq: number): InputFrame } = tape(),
  buff = 0,
): void {
  for (let i = 0; i < ticks; i += 1) {
    h.sim.world.round.buffDamagePct = buff;
    h.step(1, input);
  }
}

/** `DamageDealt` events from `events`, optionally only those on `target`. */
export function damageEvents(
  events: readonly GameEvent[],
  target?: EntityHandle,
): { amount: number; tick: number; targetHandle: number; abilityId: string }[] {
  const out: { amount: number; tick: number; targetHandle: number; abilityId: string }[] = [];
  for (const e of events) {
    if (e.kind !== "DamageDealt") continue;
    const p = e as unknown as {
      amount: number;
      tick: number;
      targetHandle: number;
      abilityId: string;
    };
    if (target === undefined || p.targetHandle === target) out.push(p);
  }
  return out;
}
