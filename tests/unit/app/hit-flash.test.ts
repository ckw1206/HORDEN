/**
 * Hit flash wiring (`09` §7.3): the sim's `DamageDealt` events reach the renderer's
 * `flashHit` once per frame through a preallocated queue (`AGENTS.md` §4: no per-event
 * allocation on the hot path).
 *
 * The flash is the renderer's cue for the hit, so the record it is handed carries what
 * the cue is made of: the damage `amount` and `wasCrit` (`09` §7.1) and the
 * `sourceHandle` of the hit. The app layer adds the one thing only the run knows —
 * whether the model being flashed is the player's own (`self`) — so that the player
 * taking a hit can read differently from a hit landing on a minion (`09` §5.6, §7.3).
 * The queue is one buffer of parallel columns: draining it hands out a reused record, so
 * a frame with hits allocates nothing.
 */
import { describe, expect, it, vi } from "vitest";
import { createHitFlashSink, createRunDriver, createRunSim, P1_RUN_SETUP } from "@/app/run";
import type { EventSink } from "@/core/contracts";
import type { EntityHandle } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import { playerHandleOf } from "@/sim/player";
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

  it("queues a DamageEvaded on the player as an evaded record with no amount (R-21.5, R-24.3)", () => {
    const sink = createHitFlashSink(4);
    sink.emit({
      kind: "DamageEvaded",
      tick: 1,
      sourceHandle: 3 as EntityHandle,
      targetHandle: 8 as EntityHandle,
      abilityId: "a" as never,
    });
    sink.emit(damageDealt(9));
    const seen: [number, number, boolean, boolean][] = [];
    sink.drain((handle, info) => {
      seen.push([handle, info.amount, info.wasCrit, info.evaded]);
    });
    expect(seen).toEqual([
      [8, 0, false, true],
      [9, expect.any(Number), expect.any(Boolean), false],
    ]);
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

  it("hands one reused record to every hit of every drain, so no hit builds a record", () => {
    // The queue's fields live in typed arrays and the drain fills one record in place, so a
    // frame with hits builds no object per hit (AGENTS.md §4). Record identity is what the
    // consumer must not keep past its callback, and the thing a per-hit record changes: V8's
    // escape analysis hides a short-lived record object from a byte-count guard, so the
    // identity is what a check can actually pin.
    const sink = createHitFlashSink(4);
    sink.emit({ ...damageDealt(7), amount: 12.5, wasCrit: true, sourceHandle: 3 as EntityHandle });
    sink.emit({ ...damageDealt(9), amount: 4, wasCrit: false, sourceHandle: 7 as EntityHandle });
    const handed: object[] = [];
    const take = (_handle: number, info: object): void => {
      handed.push(info);
    };
    sink.drain(take);
    sink.emit(damageDealt(11));
    sink.drain(take);
    expect(handed).toHaveLength(3);
    for (const record of handed) expect(record).toBe(handed[0]);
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
        noteTicksStepped() {},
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
      evaded: boolean;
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
          calls.push({
            handle,
            amount: info.amount,
            wasCrit: info.wasCrit,
            self: info.self,
            evaded: info.evaded,
          });
        },
      }),
      reduceMotion: () => false,
      createInput: () => ({
        sampleFrame: () => frame,
        noteTicksStepped() {},
        setSessionPhase() {},
        setCamSensitivity() {},
        setInvertY() {},
        requestPointerLock: () => Promise.resolve(),
        releasePointerLock() {},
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

    // One hit landing on the player and one the player deals to something else, in the
    // same frame: `self` follows the flashed model, not who dealt the damage.
    sink.emit({
      ...damageDealt(player),
      amount: 9,
      wasCrit: false,
      sourceHandle: 9_999 as EntityHandle,
    });
    sink.emit({ ...damageDealt(43), amount: 17, wasCrit: true, sourceHandle: player });
    onFrame(0);

    expect(calls).toEqual([
      { handle: player, amount: 9, wasCrit: false, self: true, evaded: false },
      { handle: 43, amount: 17, wasCrit: true, self: false, evaded: false },
    ]);
    driver.dispose();
  });
});

describe("createHitFlashSink — element, ability and casts (R-24.1, R-25.1)", () => {
  it("carries the element and ability of a hit, and nothing stale after a drain", () => {
    const sink = createHitFlashSink(4);
    sink.emit({ ...damageDealt(7), element: "Fire" as never, abilityId: "cinder_bolt" as never });
    const seen: [string, string | null][] = [];
    sink.drain((_h, info) => seen.push([info.element, info.abilityId]));
    expect(seen).toEqual([["Fire", "cinder_bolt"]]);
  });

  it("queues an AbilityFired for the cast effect and empties on drain", () => {
    const sink = createHitFlashSink(4);
    sink.emit({
      kind: "AbilityFired",
      tick: 1,
      ownerHandle: 1 as EntityHandle,
      abilityId: "swiftshot" as never,
      slotIndex: 0,
      targetHandle: 9 as EntityHandle,
      origin: { x: 1, y: 2, z: 3 },
    });
    sink.emit(damageDealt(7));
    const casts: [string, number, number, number, number][] = [];
    sink.drainCasts((c) => casts.push([c.skillId, c.x, c.y, c.z, c.targetHandle]));
    expect(casts).toEqual([["swiftshot", 1, 2, 3, 9]]);
    sink.drainCasts((c) => casts.push([c.skillId, 0, 0, 0, 0]));
    expect(casts).toHaveLength(1);
    // The hit was not swallowed by the cast branch.
    const seen: number[] = [];
    sink.drain((h) => seen.push(h));
    expect(seen).toEqual([7]);
  });
});
