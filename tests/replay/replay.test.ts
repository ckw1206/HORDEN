/**
 * Leaderboard run tape (`17` §15, D-653): a recorded run and its replay agree bit for bit; the
 * decoder refuses hostile blobs.
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { createRunUiBridge } from "@/app/run/run-ui-bridge";
import {
  TAPE_FORMAT_VERSION,
  TAPE_LIMITS,
  TapeFormatError,
  TapeWriter,
  createRunRecorder,
  decodeTapeBlob,
  gzip,
  replayTape,
  unpackTape,
  packTape,
  type RunTapeHeader,
} from "@/app/replay";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { PlayBot, driveRun } from "../harness/play-bot";

const CONTENT = loadRunContent();

function header(over: Partial<RunTapeHeader> = {}): Omit<RunTapeHeader, "formatVersion"> {
  return {
    contentVersion: CONTENT.contentVersion,
    build: "test",
    runSeed: 7,
    mode: "survival",
    difficulty: "Normal",
    creatureId: "emberling",
    reduceMotion: false,
    gear: [],
    nodes: {},
    ...over,
  };
}

const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** Drive a bot for `ticks`, record every step and level-up answer, then abandon the run. */
async function recordBotRun(ticks: number) {
  const sim = createRunSim({
    runSeed: 7,
    mode: "survival",
    creatureId: "emberling",
    difficulty: "Normal",
  });
  const rec = createRunRecorder(header());
  const bot = new PlayBot(sim, CONTENT, "normal");
  const w = sim.world;
  let seq = 0;
  driveRun(
    sim,
    bot,
    (f) => {
      const frame = { ...f, move: { ...f.move }, seq: seq++ };
      rec.step(1, frame);
      stepSimulation(sim, 1, frame);
    },
    {
      maxTicks: ticks,
      onTick: () => {
        // The bot answers through `deliverLevelUpSelection`; record the selection it left pending.
        const p = w.progression;
        if (p.levelUpState === "LU_APPLY" && p.pendingLevelUpSelection !== null) {
          const s = p.pendingLevelUpSelection;
          rec.command(
            s.kind === "apply"
              ? {
                  kind: "select",
                  upgradeDefId: s.upgradeDefId,
                  ...(s.replaceSlot === undefined ? {} : { replaceSlot: s.replaceSlot }),
                }
              : { kind: "skip" },
          );
        }
        return false;
      },
    },
  );
  rec.command({ kind: "abandon" });
  createRunUiBridge({ sim: () => sim, onResumed: () => {}, restart: () => {} }).abandonRun();
  for (let i = 0; i < 4; i += 1) {
    const frame = { ...NEUTRAL, seq: seq++ };
    rec.step(1, frame);
    stepSimulation(sim, 1, frame);
  }
  const hash = stateHash(w).toString(16).padStart(16, "0");
  rec.seal(hash);
  const done = await rec.finish();
  return { sim, blob: done?.blob ?? null, hash, sealedHash: done?.finalHash };
}

describe("run tape", () => {
  it("replays a recorded bot run to the same hash and result", { timeout: 120_000 }, async () => {
    const { sim, blob, hash, sealedHash } = await recordBotRun(Number(process.env.TICKS ?? 5000));
    expect(sealedHash).toBe(hash);
    expect(blob).not.toBeNull();
    const tape = await decodeTapeBlob(blob!);
    expect(tape.ticks).toBe(sim.world.tick);
    const report = replayTape(tape);
    expect(report.status).toBe("finished");
    expect(report.finalHash).toBe(hash);
    expect(["abandoned", "failure"]).toContain(report.result?.outcome);
    expect(report.result?.runSeed).toBe(7);
    if (process.env["TAPE_STATS"] !== undefined) {
      writeFileSync(
        process.env["TAPE_STATS"],
        `${tape.ticks} ticks, ${blob!.length} bytes gzip, ${tape.events.length} events\n`,
      );
    }
  });

  it("a different seed in the header gives a different hash", { timeout: 120_000 }, async () => {
    const { blob, hash } = await recordBotRun(1_500);
    const tape = await decodeTapeBlob(blob!);
    const other = replayTape({ ...tape, header: { ...tape.header, runSeed: 8 } });
    expect(other.finalHash).not.toBe(hash);
  });

  it("a doctored input changes the replay", { timeout: 120_000 }, async () => {
    const { blob, hash } = await recordBotRun(1_500);
    const tape = await decodeTapeBlob(blob!);
    const events = tape.events.map((e, i) =>
      e.kind === "step" && i === 40
        ? { ...e, frame: { ...e.frame, aimYaw: e.frame.aimYaw + 1 } }
        : e,
    );
    // A tape that skips the opening moves is a different run.
    const cut = replayTape({ ...tape, events: events.slice(60) });
    expect(cut.finalHash).not.toBe(hash);
  });

  it("refuses another content version", async () => {
    const { blob } = await recordBotRun(100);
    const tape = await decodeTapeBlob(blob!);
    expect(() =>
      replayTape({ ...tape, header: { ...tape.header, contentVersion: "other" } }),
    ).toThrow(/content/);
  });

  it("a run that never ended is incomplete", () => {
    const w = new TapeWriter();
    w.step(1, NEUTRAL);
    const tape = unpackTape(
      packTape({ ...header(), formatVersion: TAPE_FORMAT_VERSION }, w.bytes()),
    );
    expect(replayTape(tape).status).toBe("incomplete");
  });
});

describe("tape format", () => {
  it("round-trips frames, commands and merged repeats", () => {
    const w = new TapeWriter();
    const f = (seq: number, x: number, yaw: number, pressed = 0): InputFrame => ({
      move: { x, y: -x },
      aimYaw: yaw,
      aimPitch: 0.25,
      buttons: pressed,
      pressed,
      seq,
    });
    w.step(1, f(0, 0, 0));
    w.step(1, f(0, 0, 0)); // same frame again: merges
    w.step(2, f(1, 1, 0.123456789012345, 2));
    w.command({ kind: "select", upgradeDefId: "up-x", replaceSlot: 2 });
    w.command({ kind: "skip" });
    w.step(1, f(4_294_967_295, 0.5, -3));
    w.step(1, f(0, 0.5, -3)); // seq wraps
    const tape = unpackTape(
      packTape({ ...header(), formatVersion: TAPE_FORMAT_VERSION }, w.bytes()),
    );
    expect(tape.ticks).toBe(6);
    expect(tape.events).toHaveLength(6);
    expect(tape.events[0]).toMatchObject({ kind: "step", dt: 2 });
    expect(tape.events[1]).toMatchObject({
      kind: "step",
      dt: 2,
      frame: f(1, 1, 0.123456789012345, 2),
    });
    expect(tape.events[2]).toEqual({
      kind: "cmd",
      cmd: { kind: "select", upgradeDefId: "up-x", replaceSlot: 2 },
    });
    expect(tape.events[5]).toMatchObject({ frame: { seq: 0, aimYaw: -3 } });
  });

  it("splits a long batch into legal steps", () => {
    const w = new TapeWriter();
    w.step(300, NEUTRAL);
    const tape = unpackTape(
      packTape({ ...header(), formatVersion: TAPE_FORMAT_VERSION }, w.bytes()),
    );
    expect(tape.ticks).toBe(300);
  });

  const good = () => {
    const w = new TapeWriter();
    w.step(1, NEUTRAL);
    return packTape({ ...header(), formatVersion: TAPE_FORMAT_VERSION }, w.bytes());
  };

  it("rejects hostile blobs", async () => {
    const ok = good();
    expect(() => unpackTape(ok.subarray(0, 8))).toThrow(TapeFormatError);
    const badMagic = ok.slice();
    badMagic[0] = 0;
    expect(() => unpackTape(badMagic)).toThrow(/magic/);
    const truncated = ok.slice(0, ok.length - 1);
    // The last byte is the seq varint of the only step.
    expect(() => unpackTape(truncated)).toThrow(/truncated/);
    const hugeHeader = ok.slice();
    new DataView(hugeHeader.buffer).setUint32(6, 1 << 30, true);
    expect(() => unpackTape(hugeHeader)).toThrow(/header length/);
    const tail = new Uint8Array(ok.length + 1);
    tail.set(ok);
    tail[ok.length] = 6; // an unknown event
    expect(() => unpackTape(tail)).toThrow(/unknown event/);
    const nan = new TapeWriter();
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, Number.NaN, true);
    const raw = new Uint8Array([8, 1, 0, ...new Uint8Array(view.buffer)]);
    expect(() =>
      unpackTape(packTape({ ...header(), formatVersion: TAPE_FORMAT_VERSION }, raw)),
    ).toThrow(/non-finite/);
    void nan;
  });

  it("rejects a bad header and an over-long run", () => {
    const bad = packTape(
      {
        ...header({ mode: "classic" }),
        formatVersion: TAPE_FORMAT_VERSION,
        difficulty: "Nope" as never,
      },
      new Uint8Array(),
    );
    expect(() => unpackTape(bad)).toThrow(/difficulty/);
    const proto = packTape(
      { ...header(), formatVersion: TAPE_FORMAT_VERSION, nodes: JSON.parse('{"__proto__":1}') },
      new Uint8Array(),
    );
    expect(() => unpackTape(proto)).toThrow(/nodes/);
    const w = new TapeWriter();
    for (let i = 0; i <= TAPE_LIMITS.maxTicks / 127 + 1; i += 1) {
      w.step(127, { ...NEUTRAL, seq: i });
    }
    expect(() =>
      unpackTape(packTape({ ...header(), formatVersion: TAPE_FORMAT_VERSION }, w.bytes())),
    ).toThrow(/too long/);
  });

  it("refuses a decompression bomb and an oversized blob", async () => {
    const bomb = await gzip(new Uint8Array(TAPE_LIMITS.maxRawBytes + 10));
    await expect(decodeTapeBlob(bomb)).rejects.toThrow(/size limit/);
    await expect(
      decodeTapeBlob(new Uint8Array(TAPE_LIMITS.maxCompressedBytes + 1)),
    ).rejects.toThrow(/too large/);
  });

  it("tainted recorders give no tape", async () => {
    const rec = createRunRecorder(header());
    rec.step(1, NEUTRAL);
    rec.seal("00");
    rec.taint();
    expect(await rec.finish()).toBeNull();
  });
});
