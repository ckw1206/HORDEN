/**
 * `services/net/loopback` — an in-memory network for tests: every link has a base latency, jitter
 * and a loss rate, all on a virtual clock the test advances by hand, so a run is deterministic.
 *
 * The channel is reliable and ordered like the real one: a "lost" frame is not dropped, it is
 * retransmitted after one extra round trip, and a frame never overtakes an earlier one on the same
 * link (head-of-line blocking, as in TCP and reliable SCTP).
 */

import { Emitter, type PeerId, type PeerState, type PeerTransport } from "./peer-transport";

export interface LinkProfile {
  /** One-way delay in ms. */
  readonly latencyMs: number;
  /** Uniform extra delay in [0, jitterMs]. */
  readonly jitterMs: number;
  /** Chance in [0, 1) a frame needs one retransmission (adds 2 x latency). */
  readonly lossRate: number;
}

export const PERFECT_LINK: LinkProfile = { latencyMs: 0, jitterMs: 0, lossRate: 0 };

interface Pending {
  readonly at: number;
  readonly seq: number;
  readonly run: () => void;
}

/** A small deterministic generator (mulberry32) so tests do not depend on `Math.random`. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PeerLoopbackNetwork {
  private now = 0;
  private seq = 0;
  private queue: Pending[] = [];
  private readonly nodes = new Map<PeerId, LoopbackTransport>();
  private readonly lastArrival = new Map<string, number>();
  private readonly cut = new Set<string>();
  private readonly random: () => number;

  constructor(
    private readonly profile: LinkProfile = PERFECT_LINK,
    seed = 1,
  ) {
    this.random = seededRandom(seed);
  }

  /** Virtual time in ms. */
  get time(): number {
    return this.now;
  }

  /** Join the network and connect to every node already on it. */
  join(id: PeerId): PeerTransport {
    if (this.nodes.has(id)) throw new Error(`loopback: ${id} already joined`);
    const node = new LoopbackTransport(id, this);
    this.nodes.set(id, node);
    for (const other of this.nodes.values()) {
      if (other.localId === id) continue;
      this.schedule(this.delayOne(), () => this.openLink(node, other));
    }
    return node;
  }

  /** Break the link between two peers: both sides see it close, and later frames are dropped. */
  partition(a: PeerId, b: PeerId): void {
    this.cut.add(linkKey(a, b));
    this.nodes.get(a)?.setPeer(b, "closed");
    this.nodes.get(b)?.setPeer(a, "closed");
  }

  /** Run everything due within the next `ms` of virtual time, in order. */
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      this.queue.sort((x, y) => x.at - y.at || x.seq - y.seq);
      const next = this.queue[0];
      if (next === undefined || next.at > end) break;
      this.queue.shift();
      this.now = next.at;
      next.run();
    }
    this.now = end;
  }

  /** @internal */
  deliver(from: PeerId, to: PeerId, data: Uint8Array): void {
    const key = linkKey(from, to);
    if (this.cut.has(key)) return;
    const loss = this.random() < this.profile.lossRate ? 2 * this.profile.latencyMs : 0;
    const wanted = this.now + this.delayOne() + loss;
    // Ordered: never arrive before the previous frame on this directed link.
    const dir = `${from}>${to}`;
    const at = Math.max(wanted, this.lastArrival.get(dir) ?? 0);
    this.lastArrival.set(dir, at);
    const copy = data.slice();
    this.schedule(at - this.now, () => {
      if (this.cut.has(key)) return;
      this.nodes.get(to)?.receive(from, copy);
    });
  }

  /** @internal */
  leave(id: PeerId): void {
    this.nodes.delete(id);
    for (const other of this.nodes.values()) other.setPeer(id, "closed");
  }

  private delayOne(): number {
    return this.profile.latencyMs + this.random() * this.profile.jitterMs;
  }

  private schedule(delay: number, run: () => void): void {
    this.queue.push({ at: this.now + delay, seq: this.seq++, run });
  }

  private openLink(a: LoopbackTransport, b: LoopbackTransport): void {
    if (this.cut.has(linkKey(a.localId, b.localId))) return;
    if (this.nodes.get(a.localId) !== a || this.nodes.get(b.localId) !== b) return;
    a.setPeer(b.localId, "open");
    b.setPeer(a.localId, "open");
  }
}

function linkKey(a: PeerId, b: PeerId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

class LoopbackTransport implements PeerTransport {
  private readonly open: PeerId[] = [];
  private readonly messages = new Emitter<[PeerId, Uint8Array]>();
  private readonly states = new Emitter<[PeerId, PeerState]>();
  private closed = false;

  constructor(
    readonly localId: PeerId,
    private readonly net: PeerLoopbackNetwork,
  ) {}

  peers(): readonly PeerId[] {
    return this.open;
  }
  send(to: PeerId, data: Uint8Array): void {
    if (this.closed || !this.open.includes(to)) return;
    this.net.deliver(this.localId, to, data);
  }
  broadcast(data: Uint8Array): void {
    for (const p of [...this.open]) this.send(p, data);
  }
  onMessage(listener: (from: PeerId, data: Uint8Array) => void) {
    return this.messages.on(listener);
  }
  onPeer(listener: (peer: PeerId, state: PeerState) => void) {
    return this.states.on(listener);
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.net.leave(this.localId);
    for (const p of [...this.open]) this.setPeer(p, "closed");
    this.messages.clear();
    this.states.clear();
  }

  /** @internal */
  receive(from: PeerId, data: Uint8Array): void {
    if (!this.closed && this.open.includes(from)) this.messages.emit(from, data);
  }
  /** @internal */
  setPeer(peer: PeerId, state: PeerState): void {
    const i = this.open.indexOf(peer);
    if (state === "open" && i < 0) {
      this.open.push(peer);
      this.states.emit(peer, "open");
    } else if (state === "closed" && i >= 0) {
      this.open.splice(i, 1);
      this.states.emit(peer, "closed");
    }
  }
}
