import type { RtcChannelLike, RtcConnectionLike } from "@/services/net";

/** A fake RTC "universe": connections find each other through the SDP text, which is just an id. */
export class FakeRtcUniverse {
  private seq = 0;
  readonly connections = new Map<string, FakeConnection>();
  /** Set to make every connection fail to open (a strict NAT). */
  blocked = false;

  create(): RtcConnectionLike {
    const c = new FakeConnection(`pc${this.seq++}`, this);
    this.connections.set(c.id, c);
    return c;
  }
}

class FakeChannel implements RtcChannelLike {
  binaryType = "blob";
  readyState = "connecting";
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  other: FakeChannel | null = null;
  send(data: Uint8Array): void {
    const peer = this.other;
    if (this.readyState !== "open" || peer === null) throw new Error("channel not open");
    const copy = data.slice().buffer;
    queueMicrotask(() => peer.onmessage?.({ data: copy }));
  }
  open(): void {
    this.readyState = "open";
    this.onopen?.();
  }
  close(): void {
    if (this.readyState === "closed") return;
    this.readyState = "closed";
    const peer = this.other;
    this.other = null;
    this.onclose?.();
    if (peer !== null) queueMicrotask(() => peer.close());
  }
}

class FakeConnection implements RtcConnectionLike {
  onicecandidate: ((e: { candidate: unknown }) => void) | null = null;
  ondatachannel: ((e: { channel: RtcChannelLike }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  connectionState = "new";
  private channel: FakeChannel | null = null;
  private remoteId = "";
  readonly iceAdded: unknown[] = [];
  remoteSet = false;
  constructor(
    readonly id: string,
    private readonly universe: FakeRtcUniverse,
  ) {}

  createDataChannel(): RtcChannelLike {
    this.channel = new FakeChannel();
    return this.channel;
  }
  createOffer() {
    return Promise.resolve({ sdp: this.id });
  }
  createAnswer() {
    return Promise.resolve({ sdp: this.id });
  }
  setLocalDescription() {
    // An ICE candidate trickles out after the local description, as in a browser.
    queueMicrotask(() =>
      this.onicecandidate?.({
        candidate: { candidate: `candidate:1 1 udp 2 203.0.113.9 3478 typ relay`, from: this.id },
      }),
    );
    return Promise.resolve();
  }
  setRemoteDescription(d: { type: "offer" | "answer"; sdp?: string }) {
    this.remoteSet = true;
    this.remoteId = d.sdp ?? "";
    if (d.type === "answer" && !this.universe.blocked) {
      const remote = this.universe.connections.get(this.remoteId)!;
      const mine = this.channel!;
      const theirs = new FakeChannel();
      mine.other = theirs;
      theirs.other = mine;
      remote.channel = theirs;
      queueMicrotask(() => {
        remote.ondatachannel?.({ channel: theirs });
        theirs.open();
        mine.open();
      });
    }
    return Promise.resolve();
  }
  addIceCandidate(c: unknown) {
    if (!this.remoteSet) return Promise.reject(new Error("no remote description"));
    this.iceAdded.push(c);
    return Promise.resolve();
  }
  close(): void {
    this.connectionState = "closed";
    this.channel?.close();
  }
}
