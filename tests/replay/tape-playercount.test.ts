import { describe, expect, it } from "vitest";
import {
  TAPE_FORMAT_VERSION,
  TapeWriter,
  packTape,
  replayTape,
  unpackTape,
  type RunTapeHeader,
} from "@/app/replay";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import type { InputFrame } from "@/core/input";

const CONTENT = loadRunContent();

const base: RunTapeHeader = {
  formatVersion: TAPE_FORMAT_VERSION,
  contentVersion: CONTENT.contentVersion,
  build: "b",
  runSeed: 1,
  mode: "survival",
  difficulty: "Normal",
  creatureId: "emberling",
  reduceMotion: false,
  gear: [],
  nodes: {},
};

const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

describe("tape header playerCount and co events (D-672)", () => {
  it("treats an absent or 1 playerCount as a solo run", () => {
    expect(unpackTape(packTape(base, new Uint8Array())).header.playerCount).toBeUndefined();
    expect(
      unpackTape(packTape({ ...base, playerCount: 1 }, new Uint8Array())).header.playerCount,
    ).toBeUndefined();
  });

  it("refuses a playerCount outside 1 to 4", () => {
    for (const bad of [0, 5, 1.5]) {
      expect(() => unpackTape(packTape({ ...base, playerCount: bad }, new Uint8Array()))).toThrow(
        /playerCount/,
      );
    }
  });

  it("refuses a co event for a player the tape does not have", () => {
    const w = new TapeWriter();
    w.coFrame(1, { ...NEUTRAL, seq: 1 });
    expect(() => unpackTape(packTape(base, w.bytes()))).toThrow(/co event/);
    expect(() => unpackTape(packTape({ ...base, playerCount: 2 }, w.bytes()))).not.toThrow();
  });

  it("round-trips co frames and writes an unchanged frame once", () => {
    const w = new TapeWriter();
    const walk: InputFrame = { ...NEUTRAL, move: { x: 0.5, y: 1 }, aimYaw: 1.25, seq: 3 };
    w.coFrame(1, walk);
    w.coFrame(1, { ...walk, move: { ...walk.move } });
    w.step(1, NEUTRAL);
    const tape = unpackTape(packTape({ ...base, playerCount: 2 }, w.bytes()));
    expect(tape.events.map((e) => e.op)).toEqual(["co", "step"]);
    expect(tape.events[0]).toEqual({ op: "co", player: 1, frame: walk });
  });

  it("replays a two-player run to the same hash it was recorded at", { timeout: 120_000 }, () => {
    const setup = {
      runSeed: 5,
      mode: "survival" as const,
      creatureId: "emberling",
      difficulty: "Normal" as const,
      playerCount: 2,
    };
    const live = createRunSim(setup);
    const w = new TapeWriter();
    for (let t = 0; t < 240; t += 1) {
      const co: InputFrame = {
        ...NEUTRAL,
        move: { x: t < 120 ? 1 : -1, y: 0.5 },
        aimYaw: t * 0.01,
        seq: t,
      };
      const lead: InputFrame = { ...NEUTRAL, move: { x: 0, y: 1 }, seq: t };
      w.coFrame(1, co);
      w.step(1, lead);
      stepSimulation(live, 1, lead, [co]);
    }
    const header: RunTapeHeader = { ...base, runSeed: 5, playerCount: 2 };
    const tape = unpackTape(packTape(header, w.bytes()));
    const report = replayTape(tape, CONTENT);
    expect(report.finalHash).toBe(stateHash(live.world).toString(16).padStart(16, "0"));
    expect(live.world.progression.coPlayers[0]!.playerX).not.toBe(0);
  });
});
