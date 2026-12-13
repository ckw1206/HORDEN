/**
 * `app/replay/tape-format` — the leaderboard run tape (`17-backend-and-services.md` §15.2, D-653).
 * L6, no DOM, no clock: the same file runs in the browser (recording) and in the verifier
 * worker (decoding), so the two can never disagree about the bytes.
 *
 * A tape is everything the deterministic sim needs to replay one run: the run setup and seed,
 * the build folded from gear and tree at launch, the ordered `stepSimulation` calls (one per
 * rendered frame with its latched `InputFrame`) and the UI commands that reached the sim between
 * them (level-up choices, pause, resume, abandon). Nothing else enters the sim (`R-16.3`).
 *
 * Layout (little-endian, then gzip): `u32 magic`, `u16 formatVersion`, `u32 headerLength`, the
 * header as UTF-8 JSON, then the event stream. Events are delta coded against the previous
 * frame: a step carries only the `InputFrame` fields that changed, so a held key or a still
 * mouse costs a few bytes a frame. Every number is stored at full IEEE-754 double width,
 * because a replay must feed the sim the exact bits the live run read.
 *
 * The decoder treats the blob as hostile input: lengths, counts and tick totals are bounded
 * before anything is allocated.
 */

import type { InputFrame } from "@/core/input";
import type { GearLevelled } from "@/content/gear";
import type { TreeAllocation } from "@/content/skill-trees";

export const TAPE_MAGIC = 0x52444852; // "RHDR" little-endian
export const TAPE_FORMAT_VERSION = 1;

/** Hard limits, applied by the decoder and the submission RPC alike. */
export const TAPE_LIMITS = {
  /** Compressed size the client may submit and the server stores. */
  maxCompressedBytes: 3_145_728,
  /** Decompressed size the decoder will expand to (a zip-bomb guard). */
  maxRawBytes: 50_331_648,
  /** Header JSON size. */
  maxHeaderBytes: 32_768,
  /** Total simulated ticks (`R-1.1`: 60 a second), 40 minutes. */
  maxTicks: 40 * 60 * 60,
  /** Event count. */
  maxEvents: 600_000,
} as const;

/** Players a tape may carry (D-680). */
export const MAX_TAPE_PLAYERS = 4;

export type RunTapeMode = "classic" | "survival" | "defense";

/** What the replay needs before the first tick. */
export interface RunTapeHeader {
  readonly formatVersion: number;
  /** `R-16.8`: the content fingerprint the run was recorded against. */
  readonly contentVersion: string;
  /** The client build id; advisory, to tell a stale tape from a bad one. */
  readonly build: string;
  readonly runSeed: number;
  readonly mode: RunTapeMode;
  readonly difficulty: "Easy" | "Normal" | "Hard";
  readonly creatureId: string;
  readonly mapId?: string;
  readonly challengeId?: string;
  /**
   * Players in the run, 1 to 4; absent means 1 (every tape recorded before co-op). A co-op tape
   * carries `co` events for players 1 and up, and the leaderboard verifier refuses it.
   */
  readonly playerCount?: number;
  readonly reduceMotion: boolean;
  /** The class's equipped gear at launch (`R-23.15`); folded by the replay like the client. */
  readonly gear: readonly GearLevelled[];
  /** The class's skill-tree ranks at launch (`R-22.8`). */
  readonly nodes: TreeAllocation;
}

export type TapeCommand =
  | { readonly op: "select"; readonly upgradeDefId: string; readonly replaceSlot?: number }
  | { readonly op: "skip" }
  | { readonly op: "pause" }
  | { readonly op: "resume" }
  | { readonly op: "abandon" }
  /** An altar command of a goddess defense run (D-683): `code` is the command, `arg` its operand. */
  | { readonly op: "altar"; readonly code: number; readonly arg: number };

export type TapeEvent =
  | { readonly op: "step"; readonly dt: number; readonly frame: InputFrame }
  /** Latch co-op player `player`'s frame (1 to 3) for every later step, until the next `co`. */
  | { readonly op: "co"; readonly player: number; readonly frame: InputFrame }
  | { readonly op: "cmd"; readonly cmd: TapeCommand };

export interface RunTape {
  readonly header: RunTapeHeader;
  readonly events: readonly TapeEvent[];
  /** Σ dt over the step events. */
  readonly ticks: number;
}

// Event tag byte: bits 0..2 kind, bits 3..7 field flags (step) or command code (cmd).
const KIND_STEP = 0;
const KIND_CMD = 1;
const KIND_CO = 2;
const F_MOVE_X = 1 << 3;
const F_MOVE_Y = 1 << 4;
const F_YAW = 1 << 5;
const F_PITCH = 1 << 6;
const F_BUTTONS = 1 << 7;
const CMD_CODES = ["select", "skip", "pause", "resume", "abandon", "altar"] as const;
const NO_SLOT = 255;

/** Appends the event stream. The recorder drives it live; tests drive it from arrays. */
export class TapeWriter {
  private buf = new Uint8Array(4096);
  private view = new DataView(this.buf.buffer);
  private len = 0;
  private prevSeq = 0;
  private prevMoveX = 0;
  private prevMoveY = 0;
  private prevYaw = 0;
  private prevPitch = 0;
  private prevButtons = 0;
  private prevPressed = 0;
  private lastStepAt = -1;
  private lastStepEnd = -1;
  private lastStepDt = 0;
  private readonly lastCo: (InputFrame | undefined)[] = [];
  eventCount = 0;
  ticks = 0;

  private ensure(extra: number): void {
    if (this.len + extra <= this.buf.length) return;
    let n = this.buf.length * 2;
    while (n < this.len + extra) n *= 2;
    const next = new Uint8Array(n);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }

  private varint(v: number): void {
    // Unsigned, up to 2^32 - 1.
    let x = v >>> 0;
    while (x >= 0x80) {
      this.buf[this.len++] = (x & 0x7f) | 0x80;
      x >>>= 7;
    }
    this.buf[this.len++] = x;
  }

  /** One `stepSimulation(sim, dt, frame)` call. Allocation-free once the buffer has grown. */
  step(dt: number, frame: InputFrame): void {
    let left = dt;
    while (left > 0) {
      const n = left > 127 ? 127 : left;
      this.stepOnce(n, frame);
      left -= n;
    }
  }

  private stepOnce(dt: number, frame: InputFrame): void {
    this.ticks += dt;
    // The same frame stepped again directly after itself is one longer step.
    if (
      this.len === this.lastStepEnd &&
      this.lastStepDt + dt <= 127 &&
      frame.seq === this.prevSeq &&
      frame.move.x === this.prevMoveX &&
      frame.move.y === this.prevMoveY &&
      frame.aimYaw === this.prevYaw &&
      frame.aimPitch === this.prevPitch &&
      frame.buttons === this.prevButtons &&
      frame.pressed === this.prevPressed
    ) {
      this.lastStepDt += dt;
      this.buf[this.lastStepAt + 1] = this.lastStepDt;
      return;
    }
    this.ensure(48);
    let tag = KIND_STEP;
    if (frame.move.x !== this.prevMoveX) tag |= F_MOVE_X;
    if (frame.move.y !== this.prevMoveY) tag |= F_MOVE_Y;
    if (frame.aimYaw !== this.prevYaw) tag |= F_YAW;
    if (frame.aimPitch !== this.prevPitch) tag |= F_PITCH;
    if (frame.buttons !== this.prevButtons || frame.pressed !== this.prevPressed) tag |= F_BUTTONS;
    this.lastStepAt = this.len;
    this.buf[this.len++] = tag;
    // dt is one byte (1..127) so a repeat of the same frame can extend it in place.
    this.buf[this.len++] = dt;
    this.lastStepDt = dt;
    // Sequence delta, zig-zag: seq normally rises by one a frame.
    const d = (frame.seq - this.prevSeq) | 0;
    this.varint(((d << 1) ^ (d >> 31)) >>> 0);
    if (tag & F_MOVE_X) this.f64(frame.move.x);
    if (tag & F_MOVE_Y) this.f64(frame.move.y);
    if (tag & F_YAW) this.f64(frame.aimYaw);
    if (tag & F_PITCH) this.f64(frame.aimPitch);
    if (tag & F_BUTTONS) {
      this.view.setUint16(this.len, frame.buttons, true);
      this.view.setUint16(this.len + 2, frame.pressed, true);
      this.len += 4;
    }
    this.lastStepEnd = this.len;
    this.prevSeq = frame.seq;
    this.prevMoveX = frame.move.x;
    this.prevMoveY = frame.move.y;
    this.prevYaw = frame.aimYaw;
    this.prevPitch = frame.aimPitch;
    this.prevButtons = frame.buttons;
    this.prevPressed = frame.pressed;
    this.eventCount += 1;
  }

  private f64(v: number): void {
    this.view.setFloat64(this.len, v, true);
    this.len += 8;
  }

  /**
   * Latch co-op player `player`'s frame for the steps that follow. Written only when it differs
   * from that player's last latched frame, so an idle teammate costs nothing.
   */
  coFrame(player: number, frame: InputFrame): void {
    const last = this.lastCo[player];
    if (
      last !== undefined &&
      last.move.x === frame.move.x &&
      last.move.y === frame.move.y &&
      last.aimYaw === frame.aimYaw &&
      last.aimPitch === frame.aimPitch &&
      last.buttons === frame.buttons &&
      last.pressed === frame.pressed &&
      last.seq === frame.seq
    ) {
      return;
    }
    this.lastCo[player] = { ...frame, move: { x: frame.move.x, y: frame.move.y } };
    this.ensure(48);
    this.buf[this.len++] = KIND_CO | (player << 3);
    this.f64(frame.move.x);
    this.f64(frame.move.y);
    this.f64(frame.aimYaw);
    this.f64(frame.aimPitch);
    this.view.setUint16(this.len, frame.buttons, true);
    this.view.setUint16(this.len + 2, frame.pressed, true);
    this.len += 4;
    this.varint(frame.seq);
    this.eventCount += 1;
  }

  /** A UI command that reached the sim between two steps. */
  command(cmd: TapeCommand): void {
    this.ensure(8 + (cmd.op === "select" ? cmd.upgradeDefId.length * 3 : 0));
    this.buf[this.len++] = KIND_CMD | (CMD_CODES.indexOf(cmd.op) << 3);
    if (cmd.op === "select") {
      const bytes = new TextEncoder().encode(cmd.upgradeDefId);
      this.buf[this.len++] = bytes.length;
      this.buf.set(bytes, this.len);
      this.len += bytes.length;
      this.buf[this.len++] = cmd.replaceSlot ?? NO_SLOT;
    } else if (cmd.op === "altar") {
      this.buf[this.len++] = cmd.code & 0xff;
      this.buf[this.len++] = cmd.arg & 0xff;
    }
    this.eventCount += 1;
  }

  bytes(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

/** Header plus event bytes, uncompressed. */
export function packTape(header: RunTapeHeader, events: Uint8Array): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify(header));
  const out = new Uint8Array(10 + head.length + events.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, TAPE_MAGIC, true);
  view.setUint16(4, TAPE_FORMAT_VERSION, true);
  view.setUint32(6, head.length, true);
  out.set(head, 10);
  out.set(events, 10 + head.length);
  return out;
}

export class TapeFormatError extends Error {
  constructor(message: string) {
    super(`tape: ${message}`);
    this.name = "TapeFormatError";
  }
}

const MODES: readonly string[] = ["classic", "survival", "defense"];
const DIFFICULTIES: readonly string[] = ["Easy", "Normal", "Hard"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseHeader(json: string): RunTapeHeader {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new TapeFormatError("header is not JSON");
  }
  if (!isRecord(raw)) throw new TapeFormatError("header is not an object");
  const str = (k: string, max = 64): string => {
    const v = raw[k];
    if (typeof v !== "string" || v.length === 0 || v.length > max) {
      throw new TapeFormatError(`header.${k} is not a short string`);
    }
    return v;
  };
  const optStr = (k: string): string | undefined => (raw[k] === undefined ? undefined : str(k));
  const seed = raw.runSeed;
  if (typeof seed !== "number" || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new TapeFormatError("header.runSeed is not a u32");
  }
  const mode = str("mode");
  const difficulty = str("difficulty");
  if (!MODES.includes(mode)) throw new TapeFormatError("header.mode is unknown");
  if (!DIFFICULTIES.includes(difficulty)) throw new TapeFormatError("header.difficulty is unknown");
  if (raw.formatVersion !== TAPE_FORMAT_VERSION) throw new TapeFormatError("unsupported version");
  if (typeof raw.reduceMotion !== "boolean") throw new TapeFormatError("header.reduceMotion");
  if (!Array.isArray(raw.gear) || raw.gear.length > 64) throw new TapeFormatError("header.gear");
  if (!isRecord(raw.nodes) || Object.keys(raw.nodes).length > 512) {
    throw new TapeFormatError("header.nodes");
  }
  const nodes: Record<string, number> = Object.create(null) as Record<string, number>;
  for (const [id, rank] of Object.entries(raw.nodes)) {
    if (id === "__proto__" || typeof rank !== "number" || !Number.isInteger(rank) || rank < 0) {
      throw new TapeFormatError("header.nodes entry");
    }
    nodes[id] = rank;
  }
  const playerCount = raw.playerCount;
  if (
    playerCount !== undefined &&
    (typeof playerCount !== "number" ||
      !Number.isInteger(playerCount) ||
      playerCount < 1 ||
      playerCount > MAX_TAPE_PLAYERS)
  ) {
    throw new TapeFormatError("header.playerCount is not 1 to 4");
  }
  const mapId = optStr("mapId");
  const challengeId = optStr("challengeId");
  return {
    formatVersion: TAPE_FORMAT_VERSION,
    contentVersion: str("contentVersion"),
    build: str("build"),
    runSeed: seed,
    mode: mode as RunTapeMode,
    difficulty: difficulty as RunTapeHeader["difficulty"],
    creatureId: str("creatureId"),
    ...(mapId === undefined ? {} : { mapId }),
    ...(challengeId === undefined ? {} : { challengeId }),
    ...(playerCount === undefined || playerCount === 1 ? {} : { playerCount }),
    reduceMotion: raw.reduceMotion,
    gear: raw.gear as GearLevelled[],
    nodes,
  };
}

/** Parse an uncompressed tape. Throws {@link TapeFormatError} on anything malformed. */
export function unpackTape(data: Uint8Array): RunTape {
  if (data.length < 10) throw new TapeFormatError("too short");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== TAPE_MAGIC) throw new TapeFormatError("bad magic");
  if (view.getUint16(4, true) !== TAPE_FORMAT_VERSION) throw new TapeFormatError("bad version");
  const headLen = view.getUint32(6, true);
  if (headLen > TAPE_LIMITS.maxHeaderBytes || 10 + headLen > data.length) {
    throw new TapeFormatError("bad header length");
  }
  const header = parseHeader(
    new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(10, 10 + headLen)),
  );

  const events: TapeEvent[] = [];
  let pos = 10 + headLen;
  let ticks = 0;
  let seq = 0;
  let mx = 0;
  let my = 0;
  let yaw = 0;
  let pitch = 0;
  let buttons = 0;
  let pressed = 0;
  const need = (n: number): void => {
    if (pos + n > data.length) throw new TapeFormatError("truncated");
  };
  const readVarint = (): number => {
    let shift = 0;
    let out = 0;
    for (let i = 0; i < 5; i += 1) {
      need(1);
      const b = data[pos++]!;
      out |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) return out >>> 0;
      shift += 7;
    }
    throw new TapeFormatError("varint too long");
  };
  const readF64 = (): number => {
    need(8);
    const v = view.getFloat64(pos, true);
    pos += 8;
    if (!Number.isFinite(v)) throw new TapeFormatError("non-finite input");
    return v;
  };
  while (pos < data.length) {
    if (events.length >= TAPE_LIMITS.maxEvents) throw new TapeFormatError("too many events");
    const tag = data[pos++]!;
    const kind = tag & 7;
    if (kind === KIND_STEP) {
      need(1);
      const dt = data[pos++]!;
      if (dt === 0) throw new TapeFormatError("empty step");
      const z = readVarint();
      seq = (seq + ((z >>> 1) ^ -(z & 1))) >>> 0;
      if (tag & F_MOVE_X) mx = readF64();
      if (tag & F_MOVE_Y) my = readF64();
      if (tag & F_YAW) yaw = readF64();
      if (tag & F_PITCH) pitch = readF64();
      if (tag & F_BUTTONS) {
        need(4);
        buttons = view.getUint16(pos, true);
        pressed = view.getUint16(pos + 2, true);
        pos += 4;
      }
      ticks += dt;
      if (ticks > TAPE_LIMITS.maxTicks) throw new TapeFormatError("run is too long");
      events.push({
        op: "step",
        dt,
        frame: { move: { x: mx, y: my }, aimYaw: yaw, aimPitch: pitch, buttons, pressed, seq },
      });
    } else if (kind === KIND_CO) {
      const player = tag >>> 3;
      if (player < 1 || player >= (header.playerCount ?? 1)) {
        throw new TapeFormatError("co event for a player the tape does not have");
      }
      const move = { x: readF64(), y: readF64() };
      const aimYaw = readF64();
      const aimPitch = readF64();
      need(4);
      const btn = view.getUint16(pos, true);
      const prs = view.getUint16(pos + 2, true);
      pos += 4;
      events.push({
        op: "co",
        player,
        frame: { move, aimYaw, aimPitch, buttons: btn, pressed: prs, seq: readVarint() },
      });
    } else if (kind === KIND_CMD) {
      const code = tag >>> 3;
      const name = CMD_CODES[code];
      if (name === undefined) throw new TapeFormatError("unknown command");
      if (name === "select") {
        need(1);
        const n = data[pos++]!;
        need(n + 1);
        const id = new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(pos, pos + n));
        pos += n;
        const slot = data[pos++]!;
        events.push({
          op: "cmd",
          cmd:
            slot === NO_SLOT
              ? { op: name, upgradeDefId: id }
              : { op: name, upgradeDefId: id, replaceSlot: slot },
        });
      } else if (name === "altar") {
        need(2);
        const altarCode = data[pos++]!;
        const arg = data[pos++]!;
        events.push({ op: "cmd", cmd: { op: name, code: altarCode, arg } });
      } else {
        events.push({ op: "cmd", cmd: { op: name } });
      }
    } else {
      throw new TapeFormatError("unknown event");
    }
  }
  return { header, events, ticks };
}

/** Gzip with the platform's stream (a browser and Node 18+ both have it). */
export async function gzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Gunzip, refusing to expand past `maxBytes`. */
export async function gunzip(data: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      throw new TapeFormatError("expands past the size limit");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** The wire form: gzip of the packed tape. */
export async function encodeTapeBlob(
  header: RunTapeHeader,
  events: Uint8Array,
): Promise<Uint8Array> {
  return gzip(packTape(header, events));
}

/** Parse the wire form. Rejects an oversized blob before inflating it. */
export async function decodeTapeBlob(blob: Uint8Array): Promise<RunTape> {
  if (blob.length > TAPE_LIMITS.maxCompressedBytes) throw new TapeFormatError("blob too large");
  return unpackTape(await gunzip(blob, TAPE_LIMITS.maxRawBytes));
}
