/**
 * The world allocates nothing per frame (AGENTS §4, 09 §4.4) and frees everything it creates
 * (the dispose contract of `run-renderer.ts`).
 */
import { describe, expect, it } from "vitest";
import { BufferGeometry, Material, type Object3D } from "three";
import { minAllocatedBytesPerCall } from "../alloc-guard";
import { TELEGRAPH_ROW_FLOATS } from "@/render/world";

/** `13` §5.5 `POOL_CAPACITIES.zone`: the ground rows the publisher writes. */
const GROUND_ROWS = 32;
import { makeFrame, makeWorld } from "./world-fixture";

/** Allowed bytes per frame: double boxing in three.js setters, independent of the row count. */
const MAX_FRAME_BYTES = 400;

describe("render/world per-frame allocation", () => {
  it("update allocates no per-row or per-hazard memory with 32 telegraphs, a portal and hazards live", () => {
    const { world } = makeWorld();
    const rows = new Float32Array(GROUND_ROWS * TELEGRAPH_ROW_FLOATS);
    for (let i = 0; i < GROUND_ROWS; i += 1) rows.set([i, -i, 4, 0, 60 + i], i * 5);
    const portal = { x: 25, y: 0, z: -25, chargeTicks: 30, chargeTicksMax: 90 };
    const frames = [0, 1, 2, 3].map((t) =>
      makeFrame(
        {
          regionIndex: 2,
          telegraphs: rows,
          telegraphCount: GROUND_ROWS,
          portal,
          portalLive: true,
        },
        t * 7,
        0.25,
      ),
    );
    let i = 0;
    const bytes = minAllocatedBytesPerCall(() => {
      world.update(frames[i & 3]!);
      i += 1;
    }, 2000);
    // What remains is the boxing of doubles in three.js's own setters, a few tens of bytes a
    // frame; one literal per telegraph row would add 32 times its size (revert: allocate in the loop).
    expect(bytes).toBeLessThan(MAX_FRAME_BYTES);
    world.dispose();
  });

  it("the allocation check can fail: a region rebuild allocates", () => {
    const { world } = makeWorld();
    const a = makeFrame({ regionIndex: 2 });
    const b = makeFrame({ regionIndex: 3 });
    let flip = false;
    const bytes = minAllocatedBytesPerCall(
      () => {
        world.update(flip ? a : b);
        flip = !flip;
      },
      4,
      2,
    );
    expect(bytes).toBeGreaterThan(1000);
    world.dispose();
  });
});

/** Every geometry and material under `root`, with a flag that flips when it is disposed. */
function track(root: Object3D): { items: { disposed: boolean }[]; shared: Set<Material> } {
  const items: { disposed: boolean }[] = [];
  const seen = new Set<unknown>();
  root.traverse((o) => {
    const mesh = o as unknown as { geometry?: BufferGeometry; material?: Material };
    for (const resource of [mesh.geometry, mesh.material]) {
      if (resource === undefined || seen.has(resource)) continue;
      seen.add(resource);
      const record = { disposed: false };
      items.push(record);
      resource.addEventListener("dispose", () => {
        record.disposed = true;
      });
    }
  });
  return { items, shared: new Set() };
}

describe("render/world dispose", () => {
  it("frees every geometry and material the world made, in every region, and empties its root", () => {
    const { world, body, outline } = makeWorld();
    const sharedDisposed = { body: false, outline: false };
    body.addEventListener("dispose", () => {
      sharedDisposed.body = true;
    });
    outline.addEventListener("dispose", () => {
      sharedDisposed.outline = true;
    });
    world.update(makeFrame({ regionIndex: 3 }));
    world.update(makeFrame({ regionIndex: 2 }));
    const { items } = track(world.root);
    // Floor, box body and hull, hazard decals, telegraph and portal decals and the portal model.
    expect(items.length).toBeGreaterThan(10);
    // The two shared materials are tracked too but belong to the caller.
    const ownedCount = items.length;
    world.dispose();
    const notFreed = items.filter((i) => !i.disposed).length;
    // Exactly the two shared materials stay alive.
    expect(notFreed).toBe(2);
    expect(ownedCount - notFreed).toBeGreaterThan(8);
    expect(sharedDisposed).toEqual({ body: false, outline: false });
    expect(world.root.children).toHaveLength(0);
    // A second dispose and a later update are harmless.
    world.dispose();
    expect(world.update(makeFrame({ regionIndex: 1 }))).toBe(false);
  });
});
