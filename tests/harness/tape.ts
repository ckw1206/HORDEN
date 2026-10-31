/**
 * `tests/harness/tape` — the input-tape recorder and player (14-testing.md §3,
 * "Input-tape recorder + player"; R-14.6, R-14.8).
 *
 * `record(fn)` captures a `seq`-ordered `InputFrame[]` (R-14.6). `play(tape, n,
 * step)` feeds one frame per tick through the sim's `step(1, frame)`, so input is
 * deterministic by construction (R-14.8). `encodeTape`/`decodeTape` round-trip
 * the `.bin` determinism fixtures under `tests/fixtures/replays/`.
 *
 * **File format.** `02` Deferred item 5 leaves the tape encoding open, with
 * `[DEFAULT — OPEN-QUESTIONS]` = struct-packed binary. This is that default made
 * concrete: a versioned little-endian header plus fixed-width frames. It is a
 * documented in-file layout, not a design decision taken silently — M1 may
 * re-encode it, and the magic+version header exists so a future format is
 * rejected rather than misread. See this task's report concerns.
 */

import type { InputFrame } from "@/core/input";

/** The `InputTape` shape `02` §10.1 consumes: frames plus an `at(seq)` lookup. */
export interface InputTape {
  readonly frames: readonly InputFrame[];
  /** The frame for a sequence number; clamps to the last frame past the end. */
  at(frameSeq: number): InputFrame;
}

/** The recorded-run metadata a replay fixture carries (`02` §10.3, §3). */
export interface TapeHeader {
  /** The run seed (u32) the tape was recorded under (R-16.1). */
  readonly runSeed: number;
  /** The content version the tape was recorded against (R-16.8). */
  readonly contentVersion: string;
  /** The expected state hash at the recorded tick (R-16.5). */
  readonly expectedHash: bigint;
}

/** The 4-byte magic identifying a tape blob. */
const MAGIC = 0x48524454; // "HRDT"
/** The format version; bump when the frame layout changes. */
const FORMAT_VERSION = 1;
/** Header field sizes, in bytes. */
const U32 = 4;
const U16 = 2;
const F64 = 8;

function tapeAt(frames: readonly InputFrame[], frameSeq: number): InputFrame {
  if (frames.length === 0) {
    throw new Error("tape: no frames recorded");
  }
  for (const f of frames) {
    if (f.seq === frameSeq) {
      return f;
    }
  }
  // Past the end: a replay must not read `undefined`, so hold the last frame.
  return frames[frames.length - 1]!;
}

/** Capture the frames `fn` produces as a tape, in the order given (`seq`-keyed). */
export function record(fn: () => InputFrame[]): InputTape {
  const frames = fn();
  return { frames, at: (seq: number) => tapeAt(frames, seq) };
}

/** The stepping seam `play` drives; `Sim.step` satisfies it (`02` §10.1). */
export type TapeStep = (n: number, frame: InputFrame) => void;

/**
 * Feed `ticks` frames to `step`, one whole tick at a time, taking each frame
 * from `tape.at(tick)`. No wall clock and no timer is involved (binding rule 1).
 */
export function play(tape: InputTape, ticks: number, step: TapeStep): void {
  for (let tick = 0; tick < ticks; tick++) {
    step(1, tape.at(tick));
  }
}

/** A writer over a growable byte buffer with the layout's fixed-width fields. */
class ByteWriter {
  private bytes: number[] = [];
  u32(v: number): void {
    this.bytes.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  }
  u16(v: number): void {
    this.bytes.push(v & 0xff, (v >>> 8) & 0xff);
  }
  f64(v: number): void {
    const buf = new DataView(new ArrayBuffer(F64));
    buf.setFloat64(0, v, true);
    for (let i = 0; i < F64; i++) {
      this.bytes.push(buf.getUint8(i));
    }
  }
  str(s: string): void {
    const utf8 = new TextEncoder().encode(s);
    this.u16(utf8.length);
    for (const b of utf8) {
      this.bytes.push(b);
    }
  }
  finish(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

/** Serialise a header plus frames to a `.bin` byte blob (deterministic). */
export function encodeTape(header: TapeHeader, tape: InputTape): Uint8Array {
  const w = new ByteWriter();
  w.u32(MAGIC);
  w.u16(FORMAT_VERSION);
  w.u32(header.runSeed);
  w.str(header.contentVersion);
  w.u32(Number(header.expectedHash & 0xffffffffn));
  w.u32(Number((header.expectedHash >> 32n) & 0xffffffffn));
  w.u32(tape.frames.length);
  for (const f of tape.frames) {
    w.f64(f.move.x);
    w.f64(f.move.y);
    w.f64(f.aimYaw);
    w.f64(f.aimPitch);
    w.u16(f.buttons);
    w.u16(f.pressed);
    w.u32(f.seq);
  }
  return w.finish();
}

/** A reader over the tape blob; throws on a short or misplaced read. */
class ByteReader {
  private pos = 0;
  constructor(private readonly view: DataView) {}
  private need(n: number): void {
    if (this.pos + n > this.view.byteLength) {
      throw new Error("tape: blob is truncated");
    }
  }
  u32(): number {
    this.need(U32);
    const v = this.view.getUint32(this.pos, true);
    this.pos += U32;
    return v;
  }
  u16(): number {
    this.need(U16);
    const v = this.view.getUint16(this.pos, true);
    this.pos += U16;
    return v;
  }
  f64(): number {
    this.need(F64);
    const v = this.view.getFloat64(this.pos, true);
    this.pos += F64;
    return v;
  }
  str(): string {
    const len = this.u16();
    this.need(len);
    const slice = new Uint8Array(this.view.buffer, this.view.byteOffset + this.pos, len);
    this.pos += len;
    return new TextDecoder().decode(slice);
  }
  get done(): boolean {
    return this.pos >= this.view.byteLength;
  }
}

/** Parse a tape blob written by {@link encodeTape}. Throws on an unknown format. */
export function decodeTape(bytes: Uint8Array): { header: TapeHeader; tape: InputTape } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const r = new ByteReader(view);
  if (r.u32() !== MAGIC) {
    throw new Error("tape: not a HORDEN tape blob (bad magic)");
  }
  const version = r.u16();
  if (version !== FORMAT_VERSION) {
    throw new Error(`tape: unsupported format version ${version}`);
  }
  const runSeed = r.u32();
  const contentVersion = r.str();
  const lo = BigInt(r.u32());
  const hi = BigInt(r.u32());
  const expectedHash = lo | (hi << 32n);
  const count = r.u32();
  const frames: InputFrame[] = [];
  for (let i = 0; i < count; i++) {
    frames.push({
      move: { x: r.f64(), y: r.f64() },
      aimYaw: r.f64(),
      aimPitch: r.f64(),
      buttons: r.u16(),
      pressed: r.u16(),
      seq: r.u32(),
    });
  }
  if (!r.done) {
    throw new Error("tape: trailing bytes after the last frame");
  }
  return { header: { runSeed, contentVersion, expectedHash }, tape: record(() => frames) };
}
