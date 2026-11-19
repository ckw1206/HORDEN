/**
 * `sim/physics/enemy-backend` — the engine's {@link EnemyMoveBackend}: enemy slides, boss slides and
 * boss feeler casts, resolved in the region's {@link StaticWorld} (`DECISIONS.md` D-528, D-529).
 * `initPhysics` installs it, so every run after the wasm loads uses it.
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
import { SEES_BOSS, SEES_ENEMY, SEES_PLAYER, StaticWorld } from "./static-world";

export class EngineEnemyMoveBackend implements EnemyMoveBackend {
  private readonly worlds = new WeakMap<object, StaticWorld>();

  /** The static world for a region record, building it on first request. */
  worldFor(region: RegionGeometry, bounds: Bounds): StaticWorld {
    let world = this.worlds.get(region);
    if (world === undefined) {
      world = new StaticWorld(solidsFor(region), bounds, region.elevation.length);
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
    this.worldFor(region, bounds).slide(
      bounds,
      SEES_ENEMY,
      fromX,
      fromZ,
      toX,
      toZ,
      radius,
      height,
      out,
    );
  }

  moveBoss(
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
    this.worldFor(region, bounds).slide(
      bounds,
      SEES_BOSS,
      fromX,
      fromZ,
      toX,
      toZ,
      radius,
      height,
      out,
    );
  }

  bossFeelerBlocked(
    region: RegionGeometry,
    bounds: Bounds,
    x: number,
    z: number,
    mx: number,
    mz: number,
    radius: number,
    height: number,
    fraction: number,
  ): boolean {
    return this.worldFor(region, bounds).castCapsuleBlocked(
      SEES_BOSS,
      x,
      z,
      mx,
      mz,
      radius,
      height,
      fraction,
    );
  }

  slidePlayerAxis(
    region: RegionGeometry,
    bounds: Bounds,
    fromX: number,
    feetY: number,
    fromZ: number,
    dx: number,
    dz: number,
    radius: number,
    height: number,
    out: SlideOut,
  ): boolean {
    return this.worldFor(region, bounds).slidePlayerAxis(
      SEES_PLAYER,
      fromX,
      feetY,
      fromZ,
      dx,
      dz,
      radius,
      height,
      out,
    );
  }
}
