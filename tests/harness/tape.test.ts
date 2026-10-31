import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { encodeTape, decodeTape, record, play, type TapeHeader } from "./tape";

// 14 §3 "Input-tape recorder + player" (R-14.6, R-14.8): record(fn) captures
// InputFrames by seq; play(tape) feeds them tick-by-tick through step(1, frame);
// loadTape/saveTape round-trip the determinism fixtures.
describe("harness/tape", () => {
  const frame = (seq: number, moveY = 0): InputFrame => ({
    move: { x: 0, y: moveY },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  });
  const header: TapeHeader = { runSeed: 12345, contentVersion: "fixture-v0", expectedHash: 0n };

  describe("record", () => {
    it("captures frames in seq order", () => {
      const tape = record(() => [frame(0), frame(1), frame(2)]);
      expect(tape.frames.map((f) => f.seq)).toEqual([0, 1, 2]);
    });

    it("at(seq) returns the frame for a sequence number", () => {
      const tape = record(() => [frame(0, 1), frame(1, 2)]);
      expect(tape.at(1).move.y).toBe(2);
    });

    it("at(seq) clamps to the last frame past the end, so a replay never reads undefined", () => {
      const tape = record(() => [frame(0, 1)]);
      expect(tape.at(99).move.y).toBe(1);
    });
  });

  describe("play", () => {
    it("feeds one frame per tick, in order", () => {
      const tape = record(() => [frame(0, 1), frame(1, 2), frame(2, 3)]);
      const seen: number[] = [];
      play(tape, 3, (_n, f) => seen.push(f.move.y));
      expect(seen).toEqual([1, 2, 3]);
    });
  });

  describe("encode/decode round-trip", () => {
    it("preserves the header and every frame exactly", () => {
      const tape = record(() => [frame(0, 1), frame(1, -1), frame(2, 0.5)]);
      const bytes = encodeTape(header, tape);
      const back = decodeTape(bytes);
      expect(back.header).toEqual(header);
      expect(back.tape.frames).toEqual(tape.frames);
    });

    it("bytes are identical for identical input (deterministic encoding)", () => {
      const tape = record(() => [frame(0, 1)]);
      expect(encodeTape(header, tape)).toEqual(encodeTape(header, tape));
    });

    it("rejects a blob with a bad magic, even when it is long enough to read a header", () => {
      // A 16-byte blob with a wrong magic and no truncation: catches a broken
      // magic check specifically, not a short-read error.
      const wrong = new Uint8Array(16);
      wrong[0] = 0xde;
      wrong[1] = 0xad;
      expect(() => decodeTape(wrong)).toThrow(/magic/i);
    });

    it("rejects a truncated blob rather than decoding garbage", () => {
      expect(() => decodeTape(new Uint8Array([1, 2, 3]))).toThrow(/truncated/i);
    });

    it("rejects an unknown format version rather than misreading frames", () => {
      const bytes = encodeTape(
        header,
        record(() => [frame(0, 1)]),
      );
      // The version is the u16 immediately after the 4-byte magic.
      bytes[4] = 0xff;
      expect(() => decodeTape(bytes)).toThrow(/version/i);
    });
  });
});
