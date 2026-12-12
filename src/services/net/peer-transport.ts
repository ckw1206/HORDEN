/**
 * `services/net/peer-transport` — the peer-to-peer message pipe the lockstep layer sits on
 * (`docs/design/17-backend-and-services.md` co-op amendment; `next-phase/03-coop-backend.md`).
 *
 * A transport moves opaque byte frames between the players of one lobby over a reliable, ordered
 * channel. It knows nothing about the sim, ticks or inputs: the lockstep layer above frames its own
 * messages. Two implementations exist: WebRTC data channels (`webrtc-transport`) and an in-memory
 * network with simulated latency, jitter and loss for tests (`loopback`).
 */

import type { Transport } from "./transport";

/** A player's stable id for one lobby: their auth user id. */
export type PeerId = string;
export type Unsubscribe = () => void;
export type PeerState = "open" | "closed";

export interface PeerTransport {
  readonly localId: PeerId;
  /** Peers whose channel is open right now, in the order they opened. */
  peers(): readonly PeerId[];
  /** Queue a frame for one peer. Frames to a peer that is not open are dropped (the caller stalls). */
  send(to: PeerId, data: Uint8Array): void;
  /** Send the same frame to every open peer. */
  broadcast(data: Uint8Array): void;
  onMessage(listener: (from: PeerId, data: Uint8Array) => void): Unsubscribe;
  onPeer(listener: (peer: PeerId, state: PeerState) => void): Unsubscribe;
  /** Close every channel and stop listening. Safe to call twice. */
  close(): void;
}

/** A tiny listener set shared by the transports. */
export class Emitter<A extends unknown[]> {
  private readonly listeners = new Set<(...args: A) => void>();
  on(listener: (...args: A) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emit(...args: A): void {
    for (const l of [...this.listeners]) l(...args);
  }
  clear(): void {
    this.listeners.clear();
  }
}

/**
 * Adapt a peer mesh to the lockstep layer's broadcast {@link Transport}: `send` goes to every open
 * peer and `onMessage` drops the sender (lockstep messages carry their own player index).
 */
export function asBroadcastTransport(peers: PeerTransport): Transport {
  return {
    send: (data) => peers.broadcast(data),
    onMessage: (handler) => peers.onMessage((_from, data) => handler(data)),
    close: () => peers.close(),
  };
}
