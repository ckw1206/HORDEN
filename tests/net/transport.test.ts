import { describe, expect, it } from "vitest";
import {
  asBroadcastTransport,
  PeerLoopbackNetwork,
  MemorySignalingHub,
  WebRtcTransport,
  type PeerTransport,
} from "@/services/net";
import { FakeRtcUniverse } from "./fake-rtc";

const enc = (n: number) => new Uint8Array([n]);
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe("PeerLoopbackNetwork", () => {
  it("delivers in order with latency, even when a frame needs a retransmission", () => {
    const net = new PeerLoopbackNetwork({ latencyMs: 50, jitterMs: 30, lossRate: 0.5 }, 7);
    const a = net.join("a");
    const b = net.join("b");
    net.advance(200);
    expect(b.peers()).toEqual(["a"]);
    const got: number[] = [];
    b.onMessage((_f, d) => got.push(d[0]!));
    for (let i = 0; i < 40; i++) a.send("b", enc(i));
    net.advance(30);
    expect(got).toEqual([]); // nothing arrives before the latency
    net.advance(2000);
    expect(got).toEqual(Array.from({ length: 40 }, (_, i) => i));
  });

  it("is deterministic for one seed", () => {
    const run = (): number[] => {
      const net = new PeerLoopbackNetwork({ latencyMs: 20, jitterMs: 40, lossRate: 0.3 }, 3);
      const a = net.join("a");
      const b = net.join("b");
      net.advance(100);
      const times: number[] = [];
      b.onMessage(() => times.push(net.time));
      for (let i = 0; i < 10; i++) {
        a.send("b", enc(i));
        net.advance(7);
      }
      net.advance(500);
      return times;
    };
    expect(run()).toEqual(run());
  });

  it("reports a partition to both sides and drops later frames", () => {
    const net = new PeerLoopbackNetwork();
    const a = net.join("a");
    const b = net.join("b");
    net.advance(1);
    const events: string[] = [];
    a.onPeer((p, s) => events.push(`a:${p}:${s}`));
    b.onPeer((p, s) => events.push(`b:${p}:${s}`));
    net.partition("a", "b");
    expect(events.sort()).toEqual(["a:b:closed", "b:a:closed"]);
    expect(a.peers()).toEqual([]);
    a.send("b", enc(1)); // no throw
  });

  it("tells peers when one closes", () => {
    const net = new PeerLoopbackNetwork();
    const a = net.join("a");
    const b = net.join("b");
    net.advance(1);
    const closed: string[] = [];
    a.onPeer((p, s) => s === "closed" && closed.push(p));
    b.close();
    expect(closed).toEqual(["b"]);
    expect(() => b.close()).not.toThrow();
  });
});

describe("WebRtcTransport (faked RTCPeerConnection)", () => {
  async function mesh(ids: string[], universe = new FakeRtcUniverse()) {
    const hub = new MemorySignalingHub();
    const transports: PeerTransport[] = [];
    for (const id of ids) {
      transports.push(
        new WebRtcTransport({ signaling: hub.join(id), createConnection: () => universe.create() }),
      );
      await flush();
    }
    await flush();
    return { transports, universe, hub };
  }

  it("connects three players in a full mesh whatever the join order", async () => {
    const { transports } = await mesh(["m", "z", "c"]);
    for (const t of transports)
      expect([...t.peers()].sort()).toEqual(["c", "m", "z"].filter((x) => x !== t.localId));
  });

  it("moves bytes both ways and broadcasts", async () => {
    const { transports } = await mesh(["a", "b", "c"]);
    const [a, b, c] = transports as [PeerTransport, PeerTransport, PeerTransport];
    const got: string[] = [];
    b.onMessage((f, d) => got.push(`b<${f}:${d[0]}`));
    c.onMessage((f, d) => got.push(`c<${f}:${d[0]}`));
    a.broadcast(enc(9));
    b.send("c", enc(5));
    await flush();
    expect(got.sort()).toEqual(["b<a:9", "c<a:9", "c<b:5"]);
  });

  it("emits open and closed, and close() says bye", async () => {
    const universe = new FakeRtcUniverse();
    const hub = new MemorySignalingHub();
    const a = new WebRtcTransport({
      signaling: hub.join("a"),
      createConnection: () => universe.create(),
    });
    const events: string[] = [];
    a.onPeer((p, s) => events.push(`${p}:${s}`));
    const b = new WebRtcTransport({
      signaling: hub.join("b"),
      createConnection: () => universe.create(),
    });
    await flush();
    b.close();
    await flush();
    expect(events).toEqual(["b:open", "b:closed"]);
    expect(a.peers()).toEqual([]);
  });

  it("queues ICE that arrives before the remote description", async () => {
    const { transports, universe } = await mesh(["a", "b"]);
    expect(transports[0]!.peers()).toEqual(["b"]);
    for (const c of universe.connections.values()) expect(c.remoteSet).toBe(true);
  });

  it("gives up on a link that never opens", async () => {
    const universe = new FakeRtcUniverse();
    universe.blocked = true;
    const timers: (() => void)[] = [];
    const hub = new MemorySignalingHub();
    const logs: unknown[] = [];
    const mk = (id: string) =>
      new WebRtcTransport({
        signaling: hub.join(id),
        createConnection: () => universe.create(),
        setTimer: (fn) => timers.push(fn),
        clearTimer: () => undefined,
        log: (e) => logs.push(e),
      });
    const a = mk("a");
    mk("b");
    await flush();
    expect(a.peers()).toEqual([]);
    timers.forEach((t) => t());
    expect(logs).toContainEqual({ event: "connect-timeout", peer: "b" });
  });

  it("ignores malformed signals", async () => {
    const hub = new MemorySignalingHub();
    const universe = new FakeRtcUniverse();
    const t = new WebRtcTransport({
      signaling: hub.join("a"),
      createConnection: () => universe.create(),
    });
    const evil = hub.join("evil");
    evil.send(null, { kind: "offer", sdp: "x".repeat(30_000) });
    evil.send("a", { kind: "nope" } as never);
    await flush();
    expect(t.peers()).toEqual([]);
    expect(universe.connections.size).toBe(0);
  });
});

describe("asBroadcastTransport", () => {
  it("lets the lockstep layer's Transport ride a peer mesh", () => {
    const net = new PeerLoopbackNetwork();
    const a = asBroadcastTransport(net.join("a"));
    const b = asBroadcastTransport(net.join("b"));
    net.advance(1);
    const got: number[] = [];
    b.onMessage((d) => got.push(d[0]!));
    a.send(enc(7));
    net.advance(1);
    expect(got).toEqual([7]);
  });
});
