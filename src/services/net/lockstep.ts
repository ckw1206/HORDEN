/**
 * `services/net/lockstep` — deterministic lockstep with input delay (`03-coop-backend.md`).
 *
 * Every client runs the sim; only inputs travel. Tick `T` runs once every player's input for `T`
 * is in. A player's own input is sampled for tick `T + delay`, so the network has `delay` ticks
 * to deliver it. Ticks `0..delay-1` start with neutral inputs. A missing input stalls the
 * session (no rollback); after `stallLimitTicks` consecutive failed attempts it reports a
 * disconnect. Every `hashInterval` ticks each client reports its state hash; a mismatch is a
 * desync and freezes the session.
 *
 * No clock and no sim import: the caller owns the loop and supplies the state hash.
 */

import type { InputFrame } from "@/core/input";
import {
  MAX_COOP_PLAYERS,
  canonicalInput,
  decodeMessage,
  encodeMessage,
  neutralInput,
} from "./codec";
import type { Transport } from "./transport";

export type LockstepStatus = "running" | "stalled" | "disconnected" | "desynced";

export interface LockstepOptions {
  readonly playerCount: number;
  readonly localPlayer: number;
  readonly transport: Transport;
  /** Input delay in ticks (default 6, 100 ms at 60 Hz). */
  readonly inputDelay?: number;
  /** Consecutive failed `tick` calls before `disconnected` (default 30, 500 ms at 60 Hz). */
  readonly stallLimitTicks?: number;
  /** State-hash cadence in ticks (default 60). */
  readonly hashInterval?: number;
}

export interface DesyncReport {
  readonly tick: number;
  /** Hash per player index; `null` where that player has not reported. */
  readonly hashes: readonly (number | null)[];
}

export interface TickResult {
  readonly status: LockstepStatus;
  /** The tick to run, with one canonical input per player; absent unless `status` is `running`. */
  readonly run?: { readonly tick: number; readonly inputs: readonly InputFrame[] };
}

/** Bounds from `03`: delay adapts 4..12 ticks to the round trip. */
export const MIN_INPUT_DELAY = 4;
export const MAX_INPUT_DELAY = 12;

/** A delay that covers a round trip of `rttMs` plus a one-tick margin, at 60 Hz. */
export function suggestInputDelay(rttMs: number): number {
  const ticks = Math.ceil(rttMs / (1000 / 60) / 2) + 1;
  return Math.min(MAX_INPUT_DELAY, Math.max(MIN_INPUT_DELAY, ticks));
}

export class LockstepSession {
  private readonly count: number;
  private readonly local: number;
  private readonly transport: Transport;
  private readonly delay: number;
  private readonly stallLimit: number;
  private readonly hashInterval: number;
  /** tick -> per-player input. */
  private readonly inputs = new Map<number, (InputFrame | undefined)[]>();
  private readonly hashes = new Map<number, (number | null)[]>();
  private current = 0;
  private submitted: number; // next tick whose local input has not been sent yet
  private stalls = 0;
  private state: LockstepStatus = "running";
  private desync: DesyncReport | null = null;
  private readonly unsubscribe: () => void;

  constructor(opts: LockstepOptions) {
    if (
      !Number.isInteger(opts.playerCount) ||
      opts.playerCount < 1 ||
      opts.playerCount > MAX_COOP_PLAYERS
    ) {
      throw new RangeError("net: playerCount must be 1..4");
    }
    if (
      !Number.isInteger(opts.localPlayer) ||
      opts.localPlayer < 0 ||
      opts.localPlayer >= opts.playerCount
    ) {
      throw new RangeError("net: localPlayer out of range");
    }
    this.count = opts.playerCount;
    this.local = opts.localPlayer;
    this.transport = opts.transport;
    this.delay = opts.inputDelay ?? 6;
    if (this.delay < 0 || !Number.isInteger(this.delay))
      throw new RangeError("net: bad input delay");
    this.stallLimit = opts.stallLimitTicks ?? 30;
    this.hashInterval = opts.hashInterval ?? 60;
    for (let t = 0; t < this.delay; t += 1) {
      for (let p = 0; p < this.count; p += 1) this.put(t, p, neutralInput());
    }
    this.submitted = this.delay;
    this.unsubscribe = this.transport.onMessage((data) => this.receive(data));
  }

  get status(): LockstepStatus {
    return this.state;
  }

  /** The tick the next successful {@link tick} will run. */
  get nextTick(): number {
    return this.current;
  }

  get desyncReport(): DesyncReport | null {
    return this.desync;
  }

  /** True on ticks where the caller should pass its state hash to {@link reportHash}. */
  shouldReportHash(tick: number): boolean {
    return this.hashInterval > 0 && tick % this.hashInterval === 0;
  }

  /**
   * Call once per frame with the freshly sampled local input. Sends it (once per tick slot) and
   * returns the inputs to run, or the reason it cannot run yet.
   */
  tick(localFrame: InputFrame): TickResult {
    if (this.state === "disconnected" || this.state === "desynced") return { status: this.state };
    if (this.submitted <= this.current + this.delay) {
      const canonical = canonicalInput(localFrame);
      this.put(this.submitted, this.local, canonical);
      this.transport.send(
        encodeMessage({
          kind: "input",
          tick: this.submitted,
          player: this.local,
          frame: canonical,
        }),
      );
      this.submitted += 1;
    }
    const row = this.inputs.get(this.current);
    if (row === undefined || this.missing(row)) {
      this.stalls += 1;
      this.state = this.stalls > this.stallLimit ? "disconnected" : "stalled";
      return { status: this.state };
    }
    this.stalls = 0;
    this.state = "running";
    const run = { tick: this.current, inputs: row as InputFrame[] };
    this.inputs.delete(this.current);
    this.current += 1;
    return { status: "running", run };
  }

  /** Record this client's state hash for `tick` and broadcast it. */
  reportHash(tick: number, hash: number): void {
    this.noteHash(tick, this.local, hash >>> 0);
    this.transport.send(
      encodeMessage({ kind: "hash", tick, player: this.local, hash: hash >>> 0 }),
    );
  }

  close(): void {
    this.unsubscribe();
    this.transport.close();
  }

  private missing(row: (InputFrame | undefined)[]): boolean {
    for (let p = 0; p < this.count; p += 1) if (row[p] === undefined) return true;
    return false;
  }

  private put(tick: number, player: number, frame: InputFrame): void {
    let row = this.inputs.get(tick);
    if (row === undefined) {
      row = new Array<InputFrame | undefined>(this.count).fill(undefined);
      this.inputs.set(tick, row);
    }
    row[player] = frame;
  }

  private receive(data: Uint8Array): void {
    const msg = decodeMessage(data);
    if (msg === null || msg.player >= this.count || msg.player === this.local) return;
    if (msg.kind === "input") {
      // Stale (already run) and far-future inputs are dropped, so a hostile peer cannot grow memory.
      if (msg.tick < this.current || msg.tick > this.current + this.delay + 240) return;
      const row = this.inputs.get(msg.tick);
      if (row?.[msg.player] !== undefined) return;
      this.put(msg.tick, msg.player, msg.frame);
    } else {
      this.noteHash(msg.tick, msg.player, msg.hash);
    }
  }

  private noteHash(tick: number, player: number, hash: number): void {
    let row = this.hashes.get(tick);
    if (row === undefined) {
      row = new Array<number | null>(this.count).fill(null);
      this.hashes.set(tick, row);
    }
    row[player] = hash;
    const reported = row.filter((h): h is number => h !== null);
    if (reported.some((h) => h !== reported[0])) {
      this.state = "desynced";
      this.desync = { tick, hashes: row.slice() };
    } else if (reported.length === this.count) {
      this.hashes.delete(tick);
    }
    // Bound memory: forget hash rows far behind the run.
    for (const t of this.hashes.keys()) if (t < tick - this.hashInterval * 8) this.hashes.delete(t);
  }
}
