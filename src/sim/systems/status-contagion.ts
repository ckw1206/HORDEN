/**
 * `sim/systems/status-contagion` — the on-death spread of a contagious status (`R-21.10`).
 *
 * An enemy that died on the previous tick and still carries an instance applied with
 * `contagion: true` passes that status on: for each such kind, up to
 * `CONTAGION_MAX_TARGETS` nearest living enemies within `CONTAGION_RADIUS_M` of the corpse
 * (ascending distance, lowest entity index on ties) each take one new instance with the
 * largest `sourceDamage` among the corpse's contagious instances of that kind, a fresh base
 * duration and `contagion: true`. The spread is one tick after the death (`R-5.14`,
 * `R-18.6`) and goes through the ordinary status gate, so the target's stacking rules apply
 * (`R-8.4`).
 *
 * **No queue.** A death tick is `dyingUntilTick − DEATH_DURATION_TICKS` (`R-7.6`), which the
 * hash already folds, and the corpse keeps its status container for the whole `DYING` window,
 * so "died last tick" is read from existing state instead of a pending list that would need
 * its own cap and fold. `DamageSystem` runs it first each tick, ahead of that tick's expiry. No random draw is made. Spreads are collected first and applied after
 * the walk, because applying a status can create a container and the store is mid-walk.
 */

import { CONTAGION_MAX_TARGETS, CONTAGION_RADIUS_M } from "@/content/classes";
import type { EffectKind } from "@/content/keys";
import type { Element } from "@/core/content-enums";
import { idx, type EntityHandle } from "@/core/ecs";
import type { Sim } from "../bootstrap";
import { NO_TICK } from "../combat";
import { DEATH_DURATION_TICKS } from "../lifecycle";
import type { StatusApplicationContext } from "../abilities/status-application";
import type { StatusStore } from "../combat";
import { createHostileList, gatherHostiles } from "./ability-targets";
import { healthStoreFor } from "./health-system";

/** One corpse's contagious status of one kind. */
interface Spread {
  x: number;
  z: number;
  corpse: EntityHandle;
  kind: EffectKind;
  sourceHandle: EntityHandle | null;
  sourceDamage: number;
  element: Element;
  magnitude: number;
}

/** Reused across ticks; grown on the first tick that needs more, never shrunk. */
const spreads: Spread[] = [];
let spreadCount = 0;

const hostiles = createHostileList();

/** The nearest targets of one spread, ascending distance; `CONTAGION_MAX_TARGETS` slots. */
const nearestHandle: EntityHandle[] = [];
const nearestDist: number[] = [];
for (let i = 0; i < CONTAGION_MAX_TARGETS; i += 1) {
  nearestHandle.push(0 as EntityHandle);
  nearestDist.push(0);
}

function slotFor(corpse: EntityHandle, kind: EffectKind): Spread | null {
  for (let i = 0; i < spreadCount; i += 1) {
    const s = spreads[i]!;
    if (s.corpse === corpse && s.kind === kind) return s;
  }
  return null;
}

function nextSlot(): Spread {
  if (spreadCount === spreads.length) {
    spreads.push({
      x: 0,
      z: 0,
      corpse: 0 as EntityHandle,
      kind: "Poison",
      sourceHandle: null,
      sourceDamage: 0,
      element: "Physical",
      magnitude: 0,
    });
  }
  const slot = spreads[spreadCount]!;
  spreadCount += 1;
  return slot;
}

/** `R-21.10` — spread the contagious statuses of the enemies that died on the previous tick. */
export function spreadContagion(sim: Sim, ctx: StatusApplicationContext): void {
  const { world } = sim;
  const health = healthStoreFor(world);
  const transform = world.stores.byName.get("Transform") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const diedAt = world.tick - 1;
  spreadCount = 0;
  const statuses = world.stores.byName.get("StatusEffects") as StatusStore | undefined;
  if (statuses === undefined) return;
  statuses.forEachAscending((handle, container) => {
    const instances = container.instances;
    if (instances.length === 0) return;
    const record = health.peek(handle);
    if (record === undefined || record.dyingUntilTick === NO_TICK) return;
    if (record.dyingUntilTick - DEATH_DURATION_TICKS !== diedAt) return;
    const at = transform?.get(idx(handle));
    if (at === undefined) return;
    for (let i = 0; i < instances.length; i += 1) {
      const instance = instances[i]!;
      if (!instance.contagion) continue;
      // A strictly larger `S` replaces the kept one, so an equal one keeps the older instance.
      const kept = slotFor(handle, instance.kind);
      if (kept !== null && kept.sourceDamage >= instance.sourceDamage) continue;
      const slot = kept ?? nextSlot();
      slot.x = at["x"] ?? 0;
      slot.z = at["z"] ?? 0;
      slot.corpse = handle;
      slot.kind = instance.kind;
      slot.sourceHandle = instance.sourceHandle;
      slot.sourceDamage = instance.sourceDamage;
      slot.element = instance.element;
      slot.magnitude = instance.magnitude;
    }
  });
  if (spreadCount === 0) return;
  const radius2 = CONTAGION_RADIUS_M * CONTAGION_RADIUS_M;
  for (let s = 0; s < spreadCount; s += 1) {
    const spread = spreads[s]!;
    gatherHostiles(sim, spread.x, spread.z, CONTAGION_RADIUS_M, hostiles);
    let found = 0;
    // Ascending entity index in, so inserting after every equal distance keeps the lowest index first.
    for (let i = 0; i < hostiles.count; i += 1) {
      const hit = hostiles.items[i]!;
      if (hit.handle === spread.corpse) continue;
      const dx = hit.x - spread.x;
      const dz = hit.z - spread.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > radius2) continue;
      let at = found;
      while (at > 0 && nearestDist[at - 1]! > d2) at -= 1;
      if (at >= CONTAGION_MAX_TARGETS) continue;
      const last = found < CONTAGION_MAX_TARGETS ? found : CONTAGION_MAX_TARGETS - 1;
      for (let k = last; k > at; k -= 1) {
        nearestHandle[k] = nearestHandle[k - 1]!;
        nearestDist[k] = nearestDist[k - 1]!;
      }
      nearestHandle[at] = hit.handle;
      nearestDist[at] = d2;
      if (found < CONTAGION_MAX_TARGETS) found += 1;
    }
    for (let k = 0; k < found; k += 1) {
      ctx.applyStatus(nearestHandle[k]!, spread.kind, {
        sourceHandle: spread.sourceHandle,
        sourceDamage: spread.sourceDamage,
        nowTick: world.tick,
        element: spread.element,
        magnitude: spread.magnitude,
        contagion: true,
      });
    }
  }
}
