/**
 * Hit flash wiring (`09` §7.3): the sim's `DamageDealt` events reach the renderer's
 * `flashHit` once per frame through a preallocated queue (`AGENTS.md` §4: no per-event
 * allocation on the hot path).
 *
 * The flash is the renderer's cue for the hit, so the record it is handed carries what
 * the cue is made of: the damage `amount` and `wasCrit` (`09` §7.1 — a crit is a
 * brighter flash) and the `sourceHandle`, which the app layer turns into `self` so a
 * hit on the player reads differently from a hit on a minion (`09` §7.3). The queue is
 * one buffer of parallel columns: draining it hands out a reused record, so a frame
 * with hits allocates nothing.
 */
import { describe, expect, it, vi } from "vitest";
import { createHitFlashSink, createRunDriver, createRunSim, P1_RUN_SETUP } from "@/app/run";
import type { EventSink } from "@/core/contracts";
import type { EntityHandle } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import { playerHandleOf } from "@/sim/player";
import type { RunRenderer } from "@/render/scene";
import { createRunUiStore } from "@/ui";
import { minAllocatedBytesPerCall } from "../render/alloc-guard";

function damageDealt(target: number) {
  return {
    kind: "DamageDealt" as const,
    tick: 1,
    sourceHandle: 1 as EntityHandle,
    targetHandle: target as EntityHandle,
    amount: 1,
    overkill: 0,
    element: "Physical" as never,
    wasCrit: false,
    abilityId: "a" as never,
  };
}

describe("createHitFlashSink", () => {
  it("queues only DamageDealt targets and empties on drain", () => {
    const sink = createHitFlashSink(4);
    sink.emit(damageDealt(7));
    sink.emit({ kind: "EntityDespawned", tick: 1, handle: 9 as EntityHandle });
    sink.emit(damageDealt(2 ** 33 + 5));
    const seen: number[] = [];
    sink.drain((h) => seen.push(h));
    expect(seen).toEqual([7, 2 ** 33 + 5]);
    sink.drain((h) => seen.push(h));
    expect(seen).toHaveLength(2);
  });

  it("hands the amount, the crit flag and the source handle of every hit", () => {
    const sink = createHitFlashSink(4);
    sink.emit({ ...damageDealt(7), amount: 12.5, wasCrit: true, sourceHandle: 3 as EntityHandle });
    sink.emit({ ...damageDealt(9), amount: 4, wasCrit: false, sourceHandle: 7 as EntityHandle });
    const seen: {
      handle: number;
      amount: number;
      wasCrit: boolean;
      sourceHandle: number;
    }[] = [];
    sink.drain((handle, info) => {
      // The record is reused across the drain, so a consumer copies what it keeps.
      seen.push({
        handle,
        amount: info.amount,
        wasCrit: info.wasCrit,
        sourceHandle: info.sourceHandle,
      });
    });
    expect(seen).toEqual([
      { handle: 7, amount: 12.5, wasCrit: true, sourceHandle: 3 },
      { handle: 9, amount: 4, wasCrit: false, sourceHandle: 7 },
    ]);
  });

  it("drops hits past its capacity instead of growing", () => {
    const sink = createHitFlashSink(2);
    for (let i = 1; i <= 5; i += 1) sink.emit(damageDealt(i));
    const seen: number[] = [];
    sink.drain((h) => seen.push(h));
    expect(seen).toEqual([1, 2]);
  });

  it("drains a full queue without allocating", () => {
    const sink = createHitFlashSink(64);
    for (let i = 1; i <= 64; i += 1) sink.emit(damageDealt(i));
    let total = 0;
    const bytes = minAllocatedBytesPerCall(() => {
      sink.drain((_handle, info) => {
        total += info.amount;
      });
    }, 200);
    expect(total).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(64);
  });
});

describe("RunDriver hit flash", () => {
  it("flashes the target of a DamageDealt the sim emits, before the frame's draw", () => {
    const order: string[] = [];
    const flashHit = vi.fn((handle: number) => void order.push(`flash:${handle}`));
    let sink: EventSink | null = null;
    const renderer: RunRenderer = {
      canvas: {} as HTMLCanvasElement,
      draw: () => void order.push("draw"),
      flashHit,
      resize() {},
      dispose() {},
    };
    const frame: InputFrame = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };
    let pending: ((nowMs: number) => void) | null = null;
    const driver = createRunDriver({ focus() {} } as unknown as HTMLElement, createRunUiStore(), {
      createRenderer: () => renderer,
      reduceMotion: () => false,
      createInput: () => ({
        sampleFrame: () => frame,
        setSessionPhase() {},
        setCamSensitivity() {},
        setInvertY() {},
        requestPointerLock: () => Promise.resolve(),
        releasePointerLock() {},
        dispose() {},
      }),
      newSeed: () => 0xc1a5_51c0,
      buildSim: (runSeed, events) => {
        sink = events;
        return createRunSim({ ...P1_RUN_SETUP, runSeed }, undefined, events);
      },
      requestFrame: (cb) => {
        pending = cb;
        return 1;
      },
      cancelFrame() {},
    });
    driver.start();
    sink!.emit(damageDealt(42));
    pending!(0);
    expect(order).toEqual(["flash:42", "draw"]);
    pending!(16);
    expect(flashHit).toHaveBeenCalledTimes(1);
    driver.dispose();
  });

  it("hands the flash what the hit was, and says whether the player took it", () => {
    const calls: {
      handle: number;
      amount: number;
      wasCrit: boolean;
      self: boolean;
    }[] = [];
    const frame: InputFrame = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };
    // The driver fills these while it starts.
    const built: {
      sim: ReturnType<typeof createRunSim> | null;
      sink: EventSink | null;
      onFrame: ((nowMs: number) => void) | null;
    } = { sim: null, sink: null, onFrame: null };

    const driver = createRunDriver({ focus() {} } as unknown as HTMLElement, createRunUiStore(), {
      createRenderer: () => ({
        canvas: {} as HTMLCanvasElement,
        draw() {},
        resize() {},
        dispose() {},
        flashHit: (handle, info) => {
          calls.push({ handle, amount: info.amount, wasCrit: info.wasCrit, self: info.self });
        },
      }),
      createInput: () => ({
        sampleFrame: () => frame,
        setSessionPhase() {},
        setCamSensitivity() {},
        setInvertY() {},
        requestPointerLock: () => Promise.resolve(),
        dispose() {},
      }),
      newSeed: () => 0xc1a5_51c0,
      buildSim: (runSeed, events) => {
        const run = createRunSim({ ...P1_RUN_SETUP, runSeed }, undefined, events);
        built.sim = run;
        built.sink = events;
        return run;
      },
      requestFrame: (cb) => {
        built.onFrame = cb;
        return 1;
      },
      cancelFrame() {},
    });
    driver.start();
    const run = built.sim;
    const sink = built.sink;
    const onFrame = built.onFrame;
    if (run === null || sink === null || onFrame === null) {
      throw new Error("driver: the run was never built");
    }
    const player = playerHandleOf(run.world);
    if (player === undefined) throw new Error("driver: the built sim has no player entity");

    // One hit the player dealt and one hit the player took, in the same frame.
    sink.emit({ ...damageDealt(42), amount: 9, wasCrit: false, sourceHandle: player });
    sink.emit({
      ...damageDealt(43),
      amount: 17,
      wasCrit: true,
      sourceHandle: 9_999 as EntityHandle,
    });
    onFrame(0);

    expect(calls).toEqual([
      { handle: 42, amount: 9, wasCrit: false, self: true },
      { handle: 43, amount: 17, wasCrit: true, self: false },
    ]);
    driver.dispose();
  });
});
