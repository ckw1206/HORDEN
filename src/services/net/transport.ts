/**
 * `services/net/transport` — the byte pipe lockstep runs over, plus a deterministic loopback
 * for tests. A real transport (WebRTC data channel, Realtime broadcast) lands in D3; it only
 * has to be reliable and deliver to every other player.
 */

export interface Transport {
  /** Send to every other player. Reliable; ordering is not required. */
  send(data: Uint8Array): void;
  /** Subscribe to incoming bytes; returns the unsubscribe function. */
  onMessage(handler: (data: Uint8Array) => void): () => void;
  close(): void;
}

export interface LoopbackOptions {
  readonly playerCount: number;
  /** One-way delay in ms. */
  readonly latencyMs: number;
  /** Extra delay in `[0, jitterMs]`, drawn from the seeded stream. */
  readonly jitterMs?: number;
  /** Fraction of messages that need a retransmit, which costs a further round trip. */
  readonly lossRate?: number;
  readonly seed?: number;
}

export interface LoopbackNetwork {
  readonly transports: readonly Transport[];
  /** Advance the simulated clock and deliver everything that is due. */
  advance(ms: number): void;
  readonly nowMs: number;
}

/** mulberry32: a tiny seeded stream so a test run is reproducible. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An in-memory network with latency, jitter and loss, driven by {@link LoopbackNetwork.advance}. */
export function createLoopbackNetwork(opts: LoopbackOptions): LoopbackNetwork {
  const rand = rng(opts.seed ?? 1);
  const handlers: Set<(d: Uint8Array) => void>[] = [];
  const queue: { at: number; order: number; to: number; data: Uint8Array }[] = [];
  let now = 0;
  let order = 0;
  const closed: boolean[] = [];

  const transports: Transport[] = [];
  for (let i = 0; i < opts.playerCount; i += 1) {
    handlers.push(new Set());
    closed.push(false);
    transports.push({
      send(data) {
        if (closed[i]) return;
        for (let to = 0; to < opts.playerCount; to += 1) {
          if (to === i) continue;
          let delay = opts.latencyMs + rand() * (opts.jitterMs ?? 0);
          if (rand() < (opts.lossRate ?? 0)) delay += opts.latencyMs * 2;
          queue.push({ at: now + delay, order: order++, to, data: data.slice() });
        }
      },
      onMessage(handler) {
        handlers[i]!.add(handler);
        return () => handlers[i]!.delete(handler);
      },
      close() {
        closed[i] = true;
      },
    });
  }

  return {
    transports,
    get nowMs() {
      return now;
    },
    advance(ms) {
      now += ms;
      queue.sort((a, b) => a.at - b.at || a.order - b.order);
      while (queue.length > 0 && queue[0]!.at <= now) {
        const m = queue.shift()!;
        if (closed[m.to]) continue;
        for (const h of handlers[m.to]!) h(m.data);
      }
    },
  };
}
