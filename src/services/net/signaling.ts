/**
 * `services/net/signaling` — the rendezvous channel two browsers use to set up a WebRTC link.
 * Signalling carries only SDP and ICE text, never gameplay. The real channel is a Supabase Realtime
 * broadcast room named for the lobby (`realtime-signaling.ts`); tests use {@link MemorySignalingHub}.
 */

import { Emitter, type PeerId, type Unsubscribe } from "./peer-transport";

export type SignalPayload =
  | { readonly kind: "hello" }
  | { readonly kind: "bye" }
  | { readonly kind: "offer"; readonly sdp: string }
  | { readonly kind: "answer"; readonly sdp: string }
  | { readonly kind: "ice"; readonly candidate: unknown };

export interface SignalMessage {
  readonly from: PeerId;
  /** `null` is a broadcast to everyone in the room. */
  readonly to: PeerId | null;
  readonly payload: SignalPayload;
}

export interface SignalingChannel {
  readonly localId: PeerId;
  send(to: PeerId | null, payload: SignalPayload): void;
  /** Called for messages from other peers addressed to this one or broadcast. */
  onMessage(listener: (message: SignalMessage) => void): Unsubscribe;
  close(): void;
}

const BARE_KINDS: ReadonlySet<string> = new Set(["hello", "bye"]);
const SDP_KINDS: ReadonlySet<string> = new Set(["offer", "answer"]);
const ICE_KINDS: ReadonlySet<string> = new Set(["ice"]);

/** Whether `value` is a well-formed signal payload. Untrusted input from the network. */
export function isSignalPayload(value: unknown): value is SignalPayload {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const kind = String(v.kind);
  if (BARE_KINDS.has(kind)) return true;
  if (SDP_KINDS.has(kind)) return typeof v.sdp === "string" && v.sdp.length <= 20_000;
  return ICE_KINDS.has(kind) && (typeof v.candidate === "object" || v.candidate === null);
}

/** One in-memory room. Delivery is synchronous, in send order. */
export class MemorySignalingHub {
  private readonly members = new Map<PeerId, Emitter<[SignalMessage]>>();

  join(localId: PeerId): SignalingChannel {
    const inbox = new Emitter<[SignalMessage]>();
    this.members.set(localId, inbox);
    return {
      localId,
      send: (to, payload) => {
        const message: SignalMessage = { from: localId, to, payload };
        for (const [id, box] of [...this.members]) {
          if (id !== localId && (to === null || to === id)) box.emit(message);
        }
      },
      onMessage: (l) => inbox.on(l),
      close: () => {
        this.members.delete(localId);
        inbox.clear();
      },
    };
  }
}
