/**
 * `services/net/codec` — the wire format for co-op lockstep (`03-coop-backend.md`, D1).
 *
 * Every client must feed the sim bit-identical inputs, including a player's own. So a local
 * frame is first {@link canonicalInput}-quantised (encode then decode) and the quantised frame
 * is what the sim sees on every machine. Messages are little-endian bytes, so the same
 * format fits a WebRTC data channel and a Realtime broadcast relay.
 */

import type { InputFrame } from "@/core/input";

/** Players per session (`03` §Sim refactor). */
export const MAX_COOP_PLAYERS = 4;

export const MSG_INPUT = 1;
export const MSG_HASH = 2;

export type NetMessage =
  | {
      readonly kind: "input";
      readonly tick: number;
      readonly player: number;
      readonly frame: InputFrame;
    }
  | {
      readonly kind: "hash";
      readonly tick: number;
      readonly player: number;
      readonly hash: number;
    };

const INPUT_BYTES = 1 + 4 + 1 + 1 + 1 + 4 + 4 + 2 + 2 + 4;
const HASH_BYTES = 1 + 4 + 1 + 4;

/** A neutral frame: nothing held, centred stick. */
export function neutralInput(seq = 0): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

function clampUnit(v: number): number {
  return v > 1 ? 1 : v < -1 ? -1 : v;
}

/** Encode a message. Throws on a player index or field outside the wire range. */
export function encodeMessage(msg: NetMessage): Uint8Array {
  if (!Number.isInteger(msg.player) || msg.player < 0 || msg.player >= MAX_COOP_PLAYERS) {
    throw new RangeError("net: player index out of range");
  }
  if (msg.kind === "hash") {
    const out = new Uint8Array(HASH_BYTES);
    const v = new DataView(out.buffer);
    out[0] = MSG_HASH;
    v.setUint32(1, msg.tick >>> 0, true);
    out[5] = msg.player;
    v.setUint32(6, msg.hash >>> 0, true);
    return out;
  }
  const f = msg.frame;
  const out = new Uint8Array(INPUT_BYTES);
  const v = new DataView(out.buffer);
  out[0] = MSG_INPUT;
  v.setUint32(1, msg.tick >>> 0, true);
  out[5] = msg.player;
  v.setInt8(6, Math.round(clampUnit(f.move.x) * 127));
  v.setInt8(7, Math.round(clampUnit(f.move.y) * 127));
  v.setFloat32(8, f.aimYaw, true);
  v.setFloat32(12, f.aimPitch, true);
  v.setUint16(16, f.buttons & 0xffff, true);
  v.setUint16(18, f.pressed & 0xffff, true);
  v.setUint32(20, f.seq >>> 0, true);
  return out;
}

/** Decode a message from an untrusted peer. Returns `null` when it is malformed. */
export function decodeMessage(data: Uint8Array): NetMessage | null {
  if (data.length === 0) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data[0] === MSG_HASH && data.length === HASH_BYTES) {
    const player = data[5]!;
    if (player >= MAX_COOP_PLAYERS) return null;
    return { kind: "hash", tick: v.getUint32(1, true), player, hash: v.getUint32(6, true) };
  }
  if (data[0] === MSG_INPUT && data.length === INPUT_BYTES) {
    const player = data[5]!;
    if (player >= MAX_COOP_PLAYERS) return null;
    const yaw = v.getFloat32(8, true);
    const pitch = v.getFloat32(12, true);
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return null;
    return {
      kind: "input",
      tick: v.getUint32(1, true),
      player,
      frame: {
        move: { x: v.getInt8(6) / 127, y: v.getInt8(7) / 127 },
        aimYaw: yaw,
        aimPitch: pitch,
        buttons: v.getUint16(16, true),
        pressed: v.getUint16(18, true),
        seq: v.getUint32(20, true),
      },
    };
  }
  return null;
}

/** The frame every peer (the sender included) feeds the sim: quantised to wire precision. */
export function canonicalInput(frame: InputFrame): InputFrame {
  const msg = decodeMessage(encodeMessage({ kind: "input", tick: 0, player: 0, frame }));
  if (msg === null || msg.kind !== "input") throw new Error("net: input did not round-trip");
  return msg.frame;
}
