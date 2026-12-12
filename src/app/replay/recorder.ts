/**
 * `app/replay/recorder` — records one live run into a tape (`17` §15.2, D-653). L6.
 *
 * The run driver calls {@link RunRecorder.step} from the loop's step seam and
 * {@link RunRecorder.command} from the UI bridge, so the tape holds exactly the calls the sim
 * saw. The recorder never reads the sim and never touches the clock. A run the dev admin
 * overlay or a scripted scenario touched is {@link RunRecorder.taint}ed and yields no tape.
 */

import type { InputFrame } from "@/core/input";
import {
  TapeWriter,
  TAPE_FORMAT_VERSION,
  TAPE_LIMITS,
  encodeTapeBlob,
  type RunTapeHeader,
  type TapeCommand,
} from "./tape-format";

export interface RunRecorder {
  step(dt: number, frame: InputFrame): void;
  /** Latch co-op player `player`'s (1 to 3) frame for the steps that follow (D-672). */
  coFrame(player: number, frame: InputFrame): void;
  command(cmd: TapeCommand): void;
  /** Mark the run unrankable (a dev override, a scripted scene, an over-long run). */
  taint(): void;
  readonly tainted: boolean;
  readonly ticks: number;
  /**
   * The run reached `RUN_RESULTS`: stop recording and keep the `R-16.5` hash of that exact
   * moment, so the tape and the hash always describe the same tick.
   */
  seal(finalHash: string): void;
  readonly sealed: boolean;
  /** The gzip blob and the sealed hash, or `null` when unsealed, tainted or over the size limit. */
  finish(): Promise<RecordedTape | null>;
}

export interface RecordedTape {
  readonly blob: Uint8Array;
  readonly finalHash: string;
  readonly ticks: number;
}

export type RunRecorderInit = Omit<RunTapeHeader, "formatVersion">;

export function createRunRecorder(init: RunRecorderInit): RunRecorder {
  const writer = new TapeWriter();
  let tainted = false;
  let sealedHash: string | null = null;
  return {
    step(dt, frame) {
      if (tainted || sealedHash !== null) return;
      writer.step(dt, frame);
      if (writer.ticks > TAPE_LIMITS.maxTicks) tainted = true;
    },
    coFrame(player, frame) {
      if (tainted || sealedHash !== null) return;
      writer.coFrame(player, frame);
    },
    command(cmd) {
      if (!tainted && sealedHash === null) writer.command(cmd);
    },
    taint() {
      tainted = true;
    },
    seal(finalHash) {
      if (sealedHash === null) sealedHash = finalHash;
    },
    get sealed() {
      return sealedHash !== null;
    },
    get tainted() {
      return tainted;
    },
    get ticks() {
      return writer.ticks;
    },
    async finish() {
      if (tainted || sealedHash === null) return null;
      const finalHash = sealedHash;
      const ticks = writer.ticks;
      const blob = await encodeTapeBlob(
        { ...init, formatVersion: TAPE_FORMAT_VERSION },
        writer.bytes(),
      );
      return blob.length > TAPE_LIMITS.maxCompressedBytes ? null : { blob, finalHash, ticks };
    },
  };
}
