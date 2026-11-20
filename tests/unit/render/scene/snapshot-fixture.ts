import type { RenderSnapshot } from "@/core/contracts";
import { allocHandle, NULL_HANDLE } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import type { InstancePool } from "@/render/scene";

/** The world fields of a frame with no region machine, no portal, no telegraph and no intro. */
export function emptyWorldFields(): Pick<
  RenderSnapshot,
  | "regionIndex"
  | "portal"
  | "portalLive"
  | "telegraphs"
  | "telegraphCount"
  | "telegraphKeys"
  | "attackRows"
  | "attackKeys"
  | "attackCount"
  | "bossIntro"
> {
  return {
    regionIndex: 0,
    portal: { x: 0, y: 0, z: 0, chargeTicks: 0, chargeTicksMax: 0 },
    portalLive: false,
    telegraphs: new Float32Array(0),
    telegraphCount: 0,
    // The publisher always sets the attack fields, so a frame always has them (one object shape).
    telegraphKeys: [],
    attackRows: new Float32Array(0),
    attackKeys: [],
    attackCount: 0,
    bossIntro: { handle: NULL_HANDLE, ticksLeft: 0, ticksTotal: 0 },
  };
}

/** One packed row of a test snapshot. */
export interface RowSpec {
  index: number;
  /** Handle generation; defaults to 0. */
  gen?: number;
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  meshKind: number;
  tint?: number;
}

/** The player a test snapshot carries. */
export interface PlayerSpec {
  index: number;
  x?: number;
  y?: number;
  z?: number;
  rotY?: number;
}

export interface SnapshotOptions {
  tick: number;
  alpha: number;
  player?: PlayerSpec;
}

/** Build a `RenderSnapshot` from rows, ascending by `index` as the sim publishes them. */
export function makeSnapshot(rows: readonly RowSpec[], opts: SnapshotOptions): RenderSnapshot {
  const entities = new Float32Array(rows.length * 7);
  const entityHandles = new Float64Array(rows.length);
  rows.forEach((row, i) => {
    const base = i * 7;
    entities[base] = row.index;
    entities[base + 1] = row.x;
    entities[base + 2] = row.y ?? 0;
    entities[base + 3] = row.z;
    entities[base + 4] = row.rotY ?? 0;
    entities[base + 5] = row.meshKind;
    entities[base + 6] = row.tint ?? 0;
    entityHandles[i] = allocHandle(row.index, row.gen ?? 0);
  });
  const p = opts.player ?? { index: 9999 };
  const handle: EntityHandle = allocHandle(p.index, 0);
  return {
    tick: opts.tick,
    alpha: opts.alpha,
    entities,
    entityHandles,
    player: {
      handle,
      x: p.x ?? 0,
      y: p.y ?? 0,
      z: p.z ?? 0,
      rotY: p.rotY ?? 0,
      grounded: true,
      stunned: false,
    },
    lockOnHandle: null,
    bosses: [],
    ...emptyWorldFields(),
  };
}

/** The translation column of the matrix in `slot`. */
export function translationOf(pool: InstancePool, slot: number): [number, number, number] {
  const o = slot * 16;
  return [pool.matrices[o + 12]!, pool.matrices[o + 13]!, pool.matrices[o + 14]!];
}
