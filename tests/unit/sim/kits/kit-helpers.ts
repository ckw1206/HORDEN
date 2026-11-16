/** Shared helpers of the class-kit behaviour tests (`R-21.6`–`R-21.10`). */
import type { EntityHandle } from "@/core/ids";
import { healthStoreFor } from "@/sim/systems/health-system";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import type { Sim } from "@/sim/bootstrap";
import type { StatusInstance } from "@/sim/combat";

/**
 * Stand the player at `(x, z)`. The player has no `Transform` row in these runs, so the abilities
 * read the HUD mirror `progression.playerX/Z` as the muzzle.
 */
export function placePlayer(sim: Sim, x: number, z: number): void {
  sim.world.progression.playerX = x;
  sim.world.progression.playerZ = z;
}

/** The live instances of `kind` on `handle`, creation order. */
export function statusesOf(sim: Sim, handle: EntityHandle, kind: string): StatusInstance[] {
  const container = statusStoreFor(sim.world).peek(handle);
  return container === undefined ? [] : container.instances.filter((i) => i.kind === kind);
}

/** Put `handle` at zero health so the health system kills it on the next tick. */
export function slay(sim: Sim, handle: EntityHandle): void {
  healthStoreFor(sim.world).recordFor(handle).health = 0;
}
