import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import type { DefenseUiCommand } from "@/core/contracts";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { createRunUiBridge } from "@/app/run/run-ui-bridge";
import { altarToTape, tapeToAltar } from "@/app/replay/altar-codec";
import { createRunRecorder, decodeTapeBlob, replayTape } from "@/app/replay";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { defenseHash } from "@/sim/defense";

const CONTENT = loadRunContent();
const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

describe("altar commands on the tape (D-683)", () => {
  it("every command survives the tape encoding", () => {
    const all: DefenseUiCommand[] = [
      { kind: "buy", branch: 2 },
      { kind: "kindling" },
      { kind: "skipPrep" },
      { kind: "vow", index: 1 },
      { kind: "vow", index: -1 },
      { kind: "kindle", endless: true },
      { kind: "kindle", endless: false },
    ];
    for (const c of all) {
      const { code, arg } = altarToTape(c);
      expect(tapeToAltar(code, arg)).toEqual(c);
    }
    expect(tapeToAltar(99, 0)).toBeNull();
  });

  it("a recorded defense run replays to the same hash, altar commands included", async () => {
    const setup = {
      runSeed: 11,
      mode: "defense",
      creatureId: "emberling",
      difficulty: "Normal",
    } as const;
    const sim = createRunSim(setup, CONTENT);
    const rec = createRunRecorder({
      contentVersion: CONTENT.contentVersion,
      build: "test",
      runSeed: 11,
      mode: "defense",
      difficulty: "Normal",
      creatureId: "emberling",
      reduceMotion: false,
      gear: [],
      nodes: {},
    });
    const bridge = createRunUiBridge({ sim: () => sim, onResumed: () => {}, restart: () => {} });
    const send = (c: DefenseUiCommand): void => {
      rec.command({ op: "altar", ...altarToTape(c) });
      bridge.defense?.(c);
    };
    let seq = 0;
    for (let t = 0; t < 1500; t += 1) {
      if (t === 30) send({ kind: "buy", branch: 0 });
      if (t === 60) send({ kind: "skipPrep" });
      const frame = { ...NEUTRAL, seq: seq++ };
      rec.step(1, frame);
      stepSimulation(sim, 1, frame);
    }
    const hash = stateHash(sim.world).toString(16).padStart(16, "0");
    rec.seal(hash);
    const done = await rec.finish();
    expect(done).not.toBeNull();
    const tape = await decodeTapeBlob(done!.blob);
    expect(tape.events.filter((e) => e.op === "cmd")).toHaveLength(2);
    const report = replayTape(tape);
    expect(report.finalHash).toBe(hash);
    // Skipping prep started the assault at once, so the run really took the command.
    expect(sim.defense!.phase).toBe("ASSAULT");
    expect(defenseHash(sim.defense!)).toBeGreaterThan(0);
  });
});
