import { describe, expect, it } from "vitest";
import {
  MemorySignalingHub,
  WebRtcTransport,
  isRelayCandidate,
  parseIceConfig,
  relayRtcConfiguration,
  stripNonRelayCandidates,
} from "@/services/net";
import { FakeRtcUniverse } from "./fake-rtc";

const HOST = "candidate:1 1 udp 2122260223 192.168.1.5 54321 typ host generation 0";
const SRFLX =
  "candidate:2 1 udp 1686052607 203.0.113.7 54321 typ srflx raddr 192.168.1.5 rport 54321";
const PRFLX = "candidate:3 1 udp 1686052607 203.0.113.7 54322 typ prflx";
const RELAY = "candidate:4 1 udp 41885439 198.51.100.2 49170 typ relay raddr 0.0.0.0 rport 0";

const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

describe("isRelayCandidate", () => {
  it("accepts only relay candidates, as strings, RTCIceCandidate-likes and JSON", () => {
    expect(isRelayCandidate(RELAY)).toBe(true);
    expect(isRelayCandidate({ candidate: RELAY, sdpMid: "0" })).toBe(true);
    for (const c of [HOST, SRFLX, PRFLX]) {
      expect(isRelayCandidate(c)).toBe(false);
      expect(isRelayCandidate({ candidate: c })).toBe(false);
    }
  });

  it("rejects the end-of-candidates marker, junk and a relay-looking address in a non-relay line", () => {
    for (const c of ["", { candidate: "" }, null, undefined, 7, {}, { candidate: 5 }]) {
      expect(isRelayCandidate(c)).toBe(false);
    }
    expect(isRelayCandidate("candidate:9 1 udp 1 10.0.0.1 1 typ host raddr relay")).toBe(false);
  });
});

describe("stripNonRelayCandidates", () => {
  it("removes host, srflx and prflx lines and keeps relay lines and everything else", () => {
    const sdp = [
      "v=0",
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
      `a=${HOST}`,
      `a=${SRFLX}`,
      `a=${PRFLX}`,
      `a=${RELAY}`,
      "a=end-of-candidates",
      "",
    ].join("\r\n");
    expect(stripNonRelayCandidates(sdp)).toBe(
      [
        "v=0",
        "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
        `a=${RELAY}`,
        "a=end-of-candidates",
        "",
      ].join("\r\n"),
    );
  });
});

describe("parseIceConfig", () => {
  const ok = {
    iceServers: [
      {
        urls: ["turn:t.example:3478?transport=udp", "turns:t.example:443"],
        username: "9:u",
        credential: "x",
      },
    ],
    expiresAt: 5,
  };
  it("accepts TURN servers and normalises a single url string", () => {
    expect(parseIceConfig(ok)?.iceServers[0]?.urls).toHaveLength(2);
    const one = parseIceConfig({ ...ok, iceServers: [{ ...ok.iceServers[0], urls: "turn:t:1" }] });
    expect(one?.iceServers[0]?.urls).toEqual(["turn:t:1"]);
  });
  it("rejects stun, missing credentials, empty lists and non-objects", () => {
    expect(
      parseIceConfig({ ...ok, iceServers: [{ ...ok.iceServers[0], urls: ["stun:s:1"] }] }),
    ).toBeNull();
    expect(
      parseIceConfig({ ...ok, iceServers: [{ urls: ["turn:t:1"], username: "u" }] }),
    ).toBeNull();
    expect(parseIceConfig({ ...ok, iceServers: [] })).toBeNull();
    expect(parseIceConfig({ ...ok, expiresAt: "soon" })).toBeNull();
    expect(parseIceConfig(null)).toBeNull();
    expect(parseIceConfig("x")).toBeNull();
  });
  it("builds a relay-only RTC configuration and refuses an empty server list", () => {
    const cfg = relayRtcConfiguration(parseIceConfig(ok)!);
    expect(cfg.iceTransportPolicy).toBe("relay");
    expect(cfg.iceServers[0]).toMatchObject({ username: "9:u", credential: "x" });
    expect(() => relayRtcConfiguration({ iceServers: [], expiresAt: 0 })).toThrow();
  });
});

describe("WebRtcTransport relay-only guard", () => {
  it("never sends a host or reflexive candidate, and sends relay ones", async () => {
    const universe = new FakeRtcUniverse();
    const hub = new MemorySignalingHub();
    const sent: unknown[] = [];
    const channel = hub.join("a");
    const send = channel.send.bind(channel);
    channel.send = (to, payload) => {
      if (payload.kind === "ice") sent.push(payload.candidate);
      send(to, payload);
    };
    const a = new WebRtcTransport({
      signaling: channel,
      createConnection: () => {
        const pc = universe.create();
        const original = pc.setLocalDescription.bind(pc);
        pc.setLocalDescription = (d) => {
          for (const c of [HOST, SRFLX, PRFLX, RELAY])
            pc.onicecandidate?.({ candidate: { candidate: c } });
          return original(d);
        };
        return pc;
      },
    });
    new WebRtcTransport({ signaling: hub.join("b"), createConnection: () => universe.create() });
    await flush();
    expect(a.peers()).toEqual(["b"]);
    const lines = sent.map((c) => (c as { candidate?: string }).candidate).filter(Boolean);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toContain("typ relay");
  });

  it("drops an incoming host candidate and strips candidates from incoming SDP", async () => {
    const universe = new FakeRtcUniverse();
    const hub = new MemorySignalingHub();
    const logs: unknown[] = [];
    const b = new WebRtcTransport({
      signaling: hub.join("b"),
      createConnection: () => universe.create(),
      log: (e) => logs.push(e),
    });
    const evil = hub.join("a");
    evil.send("b", { kind: "hello" });
    await flush();
    // "a" < "b", so a would offer; here the evil peer offers with a leaky SDP and a host candidate.
    evil.send("b", { kind: "offer", sdp: `pc0\r\na=${HOST}\r\n` });
    await flush();
    evil.send("b", { kind: "ice", candidate: { candidate: HOST } });
    evil.send("b", { kind: "ice", candidate: { candidate: RELAY } });
    await flush();
    const conn = [...universe.connections.values()].at(-1)!;
    expect(conn.iceAdded).toEqual([{ candidate: RELAY }]);
    expect(logs).toContainEqual({ event: "ice-dropped", peer: "a" });
    b.close();
  });
});
