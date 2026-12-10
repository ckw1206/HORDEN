/**
 * `sim/abilities/summon-spawn` — placing a summon's guardians (`R-5.16`), on the cast tick or on
 * the due tick of a pending spawn (`R-5.20`). Split from the `summon` behavior so the zone
 * runtime can spawn without importing the behavior that creates its zones.
 */

import type { AbilityDef } from "@/content/abilities";
import { idx, type EntityHandle } from "@/core/ecs";
import type { AbilityDefId } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import type { Sim } from "../bootstrap";
import { summonStoreFor } from "./summon";

/** The `Transform` write used to place a new summon. */
interface TransformWriter {
  set(
    index: number,
    row: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      facingX: number;
      facingZ: number;
      prevX: number;
      prevZ: number;
      prevRotY: number;
    },
  ): void;
}

/**
 * Place `def.summon.count` guardians at `(x, y, z)` facing `(aimX, aimZ)`, each living
 * `summon.lifetimeS` from now; the oldest is evicted at the cap (`R-5.16`). Used on the cast tick,
 * or by a pending spawn (`R-5.20`) on its due tick.
 */
export function spawnSummons(
  sim: Sim,
  def: AbilityDef,
  owner: EntityHandle,
  x: number,
  y: number,
  z: number,
  aimX: number,
  aimZ: number,
): void {
  const spec = def.summon;
  if (spec === null) return;
  const store = summonStoreFor(sim.world);
  const transform = sim.world.stores.byName.get("Transform") as TransformWriter | undefined;
  const lifetimeTicks = secondsToTicks(spec.lifetimeS);
  for (let i = 0; i < spec.count; i += 1) {
    const handle = sim.world.handles.alloc();
    transform?.set(idx(handle), {
      x,
      y,
      z,
      rotY: 0,
      facingX: aimX,
      facingZ: aimZ,
      prevX: x,
      prevZ: z,
      prevRotY: 0,
    });
    const evicted = store.spawn({
      ownerHandle: owner,
      summonHandle: handle,
      purpose: def.id as AbilityDefId,
      lifetimeTicks,
    });
    if (evicted !== null) sim.world.queues.destroy.destroy(evicted);
  }
}
