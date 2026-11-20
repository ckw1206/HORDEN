import { describe, expect, it } from "vitest";
import type { RenderSnapshot } from "@/core/contracts";
import { emptyWorldFields } from "../render/scene/snapshot-fixture";

/**
 * `02` §9.1 declares `camera?: never` ("render owns the camera; sim never
 * publishes one"). This file makes that a **compile-time** guarantee: the
 * `@ts-expect-error` lines below fail `pnpm run typecheck` unless the interface
 * actually rejects a camera. Deleting `camera?: never` from `RenderSnapshot`
 * turns these into "unused '@ts-expect-error'" errors — a type-level non-vacuity
 * control (`AGENTS.md` §4: a test that still passes when the guard is removed
 * tests nothing).
 *
 * The runtime test is trivial on purpose; the assertion that matters is checked
 * by `tsc`, not at run time.
 */
describe("02 §9.1 — camera?: never is enforced by the type", () => {
  it("rejects a snapshot that carries a camera", () => {
    const base: RenderSnapshot = {
      tick: 0,
      alpha: 0,
      entities: new Float32Array(0),
      entityHandles: new Float64Array(0),
      player: { handle: 0 as never, x: 0, y: 0, z: 0, rotY: 0, grounded: true, stunned: false },
      lockOnHandle: null,
      bosses: [],
      ...emptyWorldFields(),
    };

    // A producer may not add a camera: the field is `never`.
    // @ts-expect-error — `camera` must be `never`, so a real camera is rejected.
    const withCamera: RenderSnapshot = { ...base, camera: { fov: 60 } };
    expect(withCamera.tick).toBe(0);

    // Reading `camera` yields `never | undefined`, so a consumer cannot use it.
    const c: undefined = base.camera;
    expect(c).toBeUndefined();
  });
});
