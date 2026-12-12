import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import {
  LockstepSession,
  canonicalInput,
  createLoopbackNetwork,
  decodeMessage,
  encodeMessage,
  neutralInput,
  suggestInputDelay,
} from "@/services/net";

const MS = 1000 / 60;

function frameFor(player: number, tick: number): InputFrame {
  return {
    move: { x: ((player * 31 + tick) % 7) / 7, y: -(tick % 5) / 5 },
    aimYaw: tick * 0.01 + player,
    aimPitch: 0.1,
    buttons: tick % 3,
    pressed: tick % 2,
    seq: tick,
  };
}

function setup(n: number, latencyMs: number, extra: { jitterMs?: number; lossRate?: number } = {}) {
  const net = createLoopbackNetwork({ playerCount: n, latencyMs, seed: 7, ...extra });
  const sessions = net.transports.map(
    (transport, i) => new LockstepSession({ playerCount: n, localPlayer: i, transport }),
  );
  return { net, sessions };
}

/** Drive all sessions for `frames` wall frames; returns the inputs each ran, per tick. */
function drive(n: number, latencyMs: number, frames: number, extra = {}) {
  const { net, sessions } = setup(n, latencyMs, extra);
  const ran: InputFrame[][][] = sessions.map(() => []);
  for (let f = 0; f < frames; f += 1) {
    sessions.forEach((s, i) => {
      const r = s.tick(frameFor(i, s.nextTick));
      if (r.run) ran[i]![r.run.tick] = [...r.run.inputs];
    });
    net.advance(MS);
  }
  return { ran, sessions };
}

describe("net codec", () => {
  it("round-trips an input frame and canonicalises it", () => {
    const f = frameFor(2, 40);
    const msg = decodeMessage(encodeMessage({ kind: "input", tick: 9, player: 2, frame: f }));
    expect(msg).toEqual({ kind: "input", tick: 9, player: 2, frame: canonicalInput(f) });
    expect(canonicalInput(canonicalInput(f))).toEqual(canonicalInput(f));
  });
  it("round-trips a hash and rejects hostile bytes", () => {
    expect(
      decodeMessage(encodeMessage({ kind: "hash", tick: 60, player: 1, hash: 0xdeadbeef })),
    ).toEqual({
      kind: "hash",
      tick: 60,
      player: 1,
      hash: 0xdeadbeef,
    });
    expect(decodeMessage(new Uint8Array([]))).toBeNull();
    expect(decodeMessage(new Uint8Array([1, 2, 3]))).toBeNull();
    const bad = encodeMessage({ kind: "hash", tick: 0, player: 0, hash: 1 });
    bad[5] = 9;
    expect(decodeMessage(bad)).toBeNull();
    expect(() => encodeMessage({ kind: "hash", tick: 0, player: 4, hash: 1 })).toThrow();
  });
});

describe("lockstep", () => {
  it.each([2, 3, 4])("%i players run identical input sequences", (n) => {
    const { ran } = drive(n, 40, 200);
    const len = Math.min(...ran.map((r) => r.length));
    expect(len).toBeGreaterThan(100);
    for (let t = 0; t < len; t += 1) {
      for (let i = 1; i < n; i += 1) expect(ran[i]![t]).toEqual(ran[0]![t]);
    }
    // The first delay ticks are neutral; later ticks carry every player's quantised input.
    expect(ran[0]![0]![0]).toEqual(neutralInput());
    expect(ran[0]![20]![1]).toEqual(canonicalInput(frameFor(1, 14)));
  });

  it("stays identical under jitter and loss", () => {
    const { ran } = drive(3, 30, 400, { jitterMs: 25, lossRate: 0.2 });
    const len = Math.min(...ran.map((r) => r.length));
    expect(len).toBeGreaterThan(50);
    for (let t = 0; t < len; t += 1) expect(ran[1]![t]).toEqual(ran[0]![t]);
  });

  it("stalls while a peer's input is late, then resumes", () => {
    const { net, sessions } = setup(2, 200);
    let stalled = 0;
    for (let f = 0; f < 10; f += 1) {
      const r = sessions[0]!.tick(frameFor(0, sessions[0]!.nextTick));
      if (r.status === "stalled") stalled += 1;
      net.advance(MS);
    }
    expect(stalled).toBeGreaterThan(0);
    let resumed = false;
    for (let f = 0; f < 120 && !resumed; f += 1) {
      sessions[1]!.tick(frameFor(1, sessions[1]!.nextTick));
      resumed = sessions[0]!.tick(frameFor(0, sessions[0]!.nextTick)).status === "running";
      net.advance(MS);
    }
    expect(resumed).toBe(true);
  });

  it("reports a disconnect after the stall limit", () => {
    const { sessions } = setup(2, 50);
    let last = "running";
    for (let f = 0; f < 60; f += 1) last = sessions[0]!.tick(neutralInput()).status;
    expect(last).toBe("disconnected");
  });

  it("detects a desync from a hash mismatch", () => {
    const { net, sessions } = setup(2, 10);
    sessions[0]!.reportHash(60, 111);
    sessions[1]!.reportHash(60, 222);
    net.advance(100);
    expect(sessions[0]!.status).toBe("desynced");
    expect(sessions[1]!.desyncReport).toEqual({ tick: 60, hashes: [111, 222] });
    expect(sessions[0]!.tick(neutralInput()).status).toBe("desynced");
  });

  it("accepts matching hashes", () => {
    const { net, sessions } = setup(2, 10);
    sessions[0]!.reportHash(60, 5);
    sessions[1]!.reportHash(60, 5);
    net.advance(100);
    expect(sessions[0]!.status).toBe("running");
    expect(sessions[0]!.shouldReportHash(120)).toBe(true);
    expect(sessions[0]!.shouldReportHash(61)).toBe(false);
  });

  it("ignores inputs for a stale tick and forged local-player messages", () => {
    const { net, sessions } = setup(2, 10);
    const t = net.transports[1]!;
    t.send(encodeMessage({ kind: "input", tick: 0, player: 1, frame: frameFor(1, 0) }));
    t.send(encodeMessage({ kind: "input", tick: 7, player: 0, frame: frameFor(0, 7) }));
    net.advance(100);
    expect(sessions[0]!.status).toBe("running");
  });

  it("adapts the delay to the round trip within 4..12", () => {
    expect(suggestInputDelay(10)).toBe(4);
    expect(suggestInputDelay(120)).toBe(5);
    expect(suggestInputDelay(5000)).toBe(12);
  });

  it("rejects bad construction", () => {
    const { net } = setup(2, 1);
    expect(
      () => new LockstepSession({ playerCount: 5, localPlayer: 0, transport: net.transports[0]! }),
    ).toThrow();
    expect(
      () => new LockstepSession({ playerCount: 2, localPlayer: 2, transport: net.transports[0]! }),
    ).toThrow();
  });
});
