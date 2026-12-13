/**
 * `services/net/webrtc-transport` — a full mesh of reliable, ordered WebRTC data channels between
 * the players of one lobby (2 to 4 players: at most 3 links each). Signalling goes through a
 * {@link SignalingChannel}; the browser's `RTCPeerConnection` is injected so tests can fake it.
 *
 * Glare is avoided by role, not by negotiation: for each pair the peer with the smaller id makes
 * the offer and the data channel, the other answers. Every peer says "hello" when it joins and
 * answers a hello it has not yet acted on, so the order peers arrive in does not matter.
 */

import {
  isSignalPayload,
  type SignalMessage,
  type SignalPayload,
  type SignalingChannel,
} from "./signaling";
import { isRelayCandidate, stripNonRelayCandidates } from "./ice";
import { Emitter, type PeerId, type PeerState, type PeerTransport } from "./peer-transport";

/** The slice of `RTCDataChannel` this module uses. */
export interface RtcChannelLike {
  binaryType: string;
  readyState: string;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  send(data: Uint8Array): void;
  close(): void;
}

/** The slice of `RTCPeerConnection` this module uses. */
export interface RtcConnectionLike {
  onicecandidate: ((event: { candidate: unknown }) => void) | null;
  ondatachannel: ((event: { channel: RtcChannelLike }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  readonly connectionState: string;
  createDataChannel(label: string, init?: { ordered?: boolean }): RtcChannelLike;
  createOffer(): Promise<{ sdp?: string }>;
  createAnswer(): Promise<{ sdp?: string }>;
  setLocalDescription(description: { type: "offer" | "answer"; sdp?: string }): Promise<void>;
  setRemoteDescription(description: { type: "offer" | "answer"; sdp?: string }): Promise<void>;
  addIceCandidate(candidate: unknown): Promise<void>;
  close(): void;
}

export interface WebRtcTransportOptions {
  readonly signaling: SignalingChannel;
  readonly createConnection: () => RtcConnectionLike;
  /** Give up on a link that has not opened after this long (ms). Default 15 000. */
  readonly connectTimeoutMs?: number;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  /**
   * Drop every non-relay ICE candidate, outgoing and incoming, and strip them from incoming SDP.
   * Default `true`: a player's IP address must never reach another player (D-690). Only a test of
   * the transport itself should turn it off.
   */
  readonly relayOnly?: boolean;
  readonly log?: (entry: Record<string, unknown>) => void;
}

const CHANNEL_LABEL = "lockstep";

interface Link {
  readonly peer: PeerId;
  readonly pc: RtcConnectionLike;
  channel: RtcChannelLike | null;
  /** ICE candidates that arrived before the remote description. */
  queued: unknown[];
  haveRemote: boolean;
  opened: boolean;
  timer: unknown;
}

export class WebRtcTransport implements PeerTransport {
  readonly localId: PeerId;
  private readonly links = new Map<PeerId, Link>();
  private readonly order: PeerId[] = [];
  private readonly messages = new Emitter<[PeerId, Uint8Array]>();
  private readonly states = new Emitter<[PeerId, PeerState]>();
  private readonly stopListening: () => void;
  private closed = false;
  private readonly relayOnly: boolean;

  constructor(private readonly opts: WebRtcTransportOptions) {
    this.localId = opts.signaling.localId;
    this.relayOnly = opts.relayOnly ?? true;
    this.stopListening = opts.signaling.onMessage((m) => this.onSignal(m));
    opts.signaling.send(null, { kind: "hello" });
  }

  peers(): readonly PeerId[] {
    return this.order;
  }

  send(to: PeerId, data: Uint8Array): void {
    const ch = this.links.get(to)?.channel;
    if (ch?.readyState === "open") ch.send(data);
  }

  broadcast(data: Uint8Array): void {
    for (const p of this.order) this.send(p, data);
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
    this.opts.signaling.send(null, { kind: "bye" });
    this.stopListening();
    for (const peer of [...this.links.keys()]) this.drop(peer);
    this.messages.clear();
    this.states.clear();
  }

  private onSignal(message: SignalMessage): void {
    if (this.closed || message.from === this.localId) return;
    if (message.to !== null && message.to !== this.localId) return;
    if (!isSignalPayload(message.payload)) return;
    const { from, payload } = message;
    const handlers: Record<SignalPayload["kind"], () => void> = {
      hello: () => this.onHello(from),
      bye: () => this.drop(from),
      offer: () => void this.onOffer(from, this.cleanSdp((payload as { sdp: string }).sdp)),
      answer: () => void this.onAnswer(from, this.cleanSdp((payload as { sdp: string }).sdp)),
      ice: () => void this.onIce(from, (payload as { candidate: unknown }).candidate),
    };
    handlers[payload.kind]();
  }

  private onHello(from: PeerId): void {
    if (this.links.has(from)) return;
    if (this.localId < from) {
      void this.initiate(from);
    } else {
      // The other side makes the offer; tell it we are here (it may have missed our broadcast).
      this.opts.signaling.send(from, { kind: "hello" });
    }
  }

  private makeLink(peer: PeerId): Link {
    const pc = this.opts.createConnection();
    const link: Link = {
      peer,
      pc,
      channel: null,
      queued: [],
      haveRemote: false,
      opened: false,
      timer: null,
    };
    this.links.set(peer, link);
    pc.onicecandidate = (e) => {
      if (e.candidate !== null && (!this.relayOnly || isRelayCandidate(e.candidate)))
        this.opts.signaling.send(peer, { kind: "ice", candidate: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") this.drop(peer);
    };
    const setTimer = this.opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    link.timer = setTimer(() => {
      if (!link.opened) {
        this.opts.log?.({ event: "connect-timeout", peer });
        this.drop(peer);
      }
    }, this.opts.connectTimeoutMs ?? 15_000);
    return link;
  }

  private attach(link: Link, channel: RtcChannelLike): void {
    link.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.onmessage = (e) => {
      const d = e.data;
      if (d instanceof ArrayBuffer) this.messages.emit(link.peer, new Uint8Array(d));
      else if (d instanceof Uint8Array) this.messages.emit(link.peer, d);
      // Text frames are never sent by us; ignore them.
    };
    channel.onclose = () => this.drop(link.peer);
    const opened = (): void => {
      if (link.opened || this.closed) return;
      link.opened = true;
      this.order.push(link.peer);
      this.states.emit(link.peer, "open");
    };
    channel.onopen = opened;
    if (channel.readyState === "open") opened();
  }

  private async initiate(peer: PeerId): Promise<void> {
    const link = this.makeLink(peer);
    try {
      this.attach(link, link.pc.createDataChannel(CHANNEL_LABEL, { ordered: true }));
      const offer = await link.pc.createOffer();
      await link.pc.setLocalDescription({ type: "offer", sdp: offer.sdp ?? "" });
      this.opts.signaling.send(peer, { kind: "offer", sdp: offer.sdp ?? "" });
    } catch (error) {
      this.fail(peer, error);
    }
  }

  private async onOffer(from: PeerId, sdp: string): Promise<void> {
    // Only the larger id answers; an offer from a larger id is a protocol error and is ignored.
    if (!(from < this.localId) || this.links.has(from)) return;
    const link = this.makeLink(from);
    link.pc.ondatachannel = (e) => this.attach(link, e.channel);
    try {
      await link.pc.setRemoteDescription({ type: "offer", sdp });
      await this.flush(link);
      const answer = await link.pc.createAnswer();
      await link.pc.setLocalDescription({ type: "answer", sdp: answer.sdp ?? "" });
      this.opts.signaling.send(from, { kind: "answer", sdp: answer.sdp ?? "" });
    } catch (error) {
      this.fail(from, error);
    }
  }

  private async onAnswer(from: PeerId, sdp: string): Promise<void> {
    const link = this.links.get(from);
    if (link === undefined || link.haveRemote || !(this.localId < from)) return;
    try {
      await link.pc.setRemoteDescription({ type: "answer", sdp });
      await this.flush(link);
    } catch (error) {
      this.fail(from, error);
    }
  }

  private cleanSdp(sdp: string): string {
    return this.relayOnly ? stripNonRelayCandidates(sdp) : sdp;
  }

  private async onIce(from: PeerId, candidate: unknown): Promise<void> {
    const link = this.links.get(from);
    if (link === undefined) return;
    if (this.relayOnly && !isRelayCandidate(candidate)) {
      this.opts.log?.({ event: "ice-dropped", peer: from });
      return;
    }
    if (!link.haveRemote) {
      if (link.queued.length < 64) link.queued.push(candidate);
      return;
    }
    try {
      await link.pc.addIceCandidate(candidate);
    } catch (error) {
      this.opts.log?.({ event: "ice-failed", peer: from, error: String(error) });
    }
  }

  private async flush(link: Link): Promise<void> {
    link.haveRemote = true;
    const queued = link.queued;
    link.queued = [];
    for (const c of queued) {
      try {
        await link.pc.addIceCandidate(c);
      } catch (error) {
        this.opts.log?.({ event: "ice-failed", peer: link.peer, error: String(error) });
      }
    }
  }

  private fail(peer: PeerId, error: unknown): void {
    this.opts.log?.({ event: "negotiation-failed", peer, error: String(error) });
    this.drop(peer);
  }

  private drop(peer: PeerId): void {
    const link = this.links.get(peer);
    if (link === undefined) return;
    this.links.delete(peer);
    const clearTimer =
      this.opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    clearTimer(link.timer);
    if (link.channel !== null) {
      link.channel.onclose = null;
      link.channel.onmessage = null;
      link.channel.onopen = null;
      link.channel.close();
    }
    link.pc.onicecandidate = null;
    link.pc.onconnectionstatechange = null;
    link.pc.close();
    const i = this.order.indexOf(peer);
    if (i >= 0) {
      this.order.splice(i, 1);
      this.states.emit(peer, "closed");
    }
  }
}

/** The signalling payloads this module sends, exported for the Realtime adapter's validation. */
export type { SignalPayload };
