import { describe, expect, it } from "vitest";
import { TAPE_FORMAT_VERSION, packTape, unpackTape, type RunTapeHeader } from "@/app/replay";

const base: RunTapeHeader = {
  formatVersion: TAPE_FORMAT_VERSION,
  contentVersion: "c",
  build: "b",
  runSeed: 1,
  mode: "survival",
  difficulty: "Normal",
  creatureId: "emberling",
  reduceMotion: false,
  gear: [],
  nodes: {},
};

describe("tape header playerCount (co-op groundwork)", () => {
  it("treats an absent or 1 playerCount as a solo run", () => {
    expect(unpackTape(packTape(base, new Uint8Array())).ticks).toBe(0);
    expect(unpackTape(packTape({ ...base, playerCount: 1 }, new Uint8Array())).ticks).toBe(0);
  });
  it("refuses a co-op tape until the per-player body exists", () => {
    expect(() => unpackTape(packTape({ ...base, playerCount: 2 }, new Uint8Array()))).toThrow(
      /playerCount/,
    );
  });
});
