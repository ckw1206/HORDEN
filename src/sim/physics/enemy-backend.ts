/**
 * `sim/physics/enemy-backend` — an {@link EnemyMoveBackend} that resolves each enemy step in the
 * engine's static world (`DECISIONS.md` D-528). Install it with `setEnemyMoveBackend`; the stock
 * run never does, so nothing changes until a caller opts in.
 *
 * One {@link StaticWorld} per region record, built on first use and cached by record identity. The
 * world holds only a value derived from immutable content, never run state.
 */

import {
  solidsFor,
  type Bounds,
  type EnemyMoveBackend,
  type RegionGeometry,
  type SlideOut,
} from "@/sim/world";
import { StaticWorld } from "./static-world";

export class EngineEnemyMoveBackend implements EnemyMoveBackend {
  private readonly worlds = new WeakMap<object, StaticWorld>();

  /** The static world for a region record, building it on first request. */
  worldFor(region: RegionGeometry, bounds: Bounds): StaticWorld {
    let world = this.worlds.get(region);
    if (world === undefined) {
      world = new StaticWorld(solidsFor(region), bounds);
      this.worlds.set(region, world);
    }
    return world;
  }

  move(
    _index: number,
    region: RegionGeometry,
    bounds: Bounds,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
    height: number,
    out: SlideOut,
  ): void {
    this.worldFor(region, bounds).slide(bounds, fromX, fromZ, toX, toZ, radius, height, out);
  }
}
