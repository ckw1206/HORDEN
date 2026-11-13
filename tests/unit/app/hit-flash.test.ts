/**
 * Hit flash wiring (`09` §7.3): the sim's `DamageDealt` events reach the renderer's
 * `flashHit` once per frame through a preallocated queue (`AGENTS.md` §4: no per-event
 * allocation on the hot path).
 */
import { describe, expect, it, vi } from "vitest";
import { createHitFlashSink, createRunDriver, createRunSim, P1_RUN_SETUP } from "@/app/run";
import type { EventSink } from "@/core/contracts";
import type { EntityHandle } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import type { RunRenderer } from "@/render/scene";
import { createRunUiStore } from "@/ui";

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

  it("drops hits past its capacity instead of growing", () => {
    const sink = createHitFlashSink(2);
    for (let i = 1; i <= 5; i += 1) sink.emit(damageDealt(i));
    const seen: number[] = [];
    sink.drain((h) => seen.push(h));
    expect(seen).toEqual([1, 2]);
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
});
