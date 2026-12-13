/**
 * `tests/determinism/replay-harness` — tape load, replay, and hash compare for
 * the M1 determinism gate (`14-testing.md` §3/§6; `02` §7.3, §10.3;
 * `15-roadmap.md` §5).
 *
 * **The tape format is locked here** (`02` Deferred item 5: struct-packed binary
 * under `tests/fixtures/replays/`, as `14` Deferred item 2 records consumer-side). The file is
 * a **run-start-config prologue** followed by the `tests/harness/tape` blob, so
 * the tape carries everything `02` §7.3 names: `runSeed`, the content version
 * string, the ordered `InputFrame` sequence, and the run-start config
 * (`mode`/`difficulty`/`creatureId`/`reduceMotion`). The four gameplay stream
 * states are **not** stored — a reader reconstructs them by seeding from
 * `runSeed` and replaying the inputs (`02` §7.3).
 *
 * The prologue exists because `tests/harness/tape.ts`'s `TapeHeader` predates
 * M1 and carries only `runSeed`/`contentVersion`/`expectedHash`; `14` §6
 * requires the run config be part of the tape. M0 owned that file and M1's
 * write scope is `tests/determinism/**`, so the config rides in the harness's
 * envelope rather than amending M0's header. The frame encoding itself is
 * unchanged and reused verbatim from `tape.ts`.
 *
 * Determinism (`14` §3): replay reads a committed byte blob, a fixed-version
 * stub registry and a manual clock. Nothing here reads a wall clock or an
 * unseeded RNG.
 */

import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { stateHash } from "@/sim/hash";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EventSink } from "@/core/contracts";
import type { ContentRegistry } from "@/content/registry";
import type { InputFrame } from "@/core/input";
import type { RunMode } from "@/core/content-enums";
import { FIX_VERSION, createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";
import { decodeTape, encodeTape, type InputTape, type TapeHeader } from "../harness/tape";
import { DEFAULT_STORE_SEED, seedComponentStores, type StoreSeed } from "../harness/component-seed";

/** The run-start config `02` §7.3 requires a tape to carry (R-14.11, R-11.5). */
export interface RunStartConfig {
  /** The run mode (R-1.3). */
  readonly mode: RunMode;
  /** The starting difficulty (`02` §10.1). */
  readonly difficulty: "Easy" | "Normal" | "Hard";
  /** The creature the run starts as (R-15.8). */
  readonly creatureId: string;
  /** Render-motion reduction (R-11.5); carried for parity, no sim effect. */
  readonly reduceMotion: boolean;
}

/** A fully-parsed replay fixture: header, frame tape, and run-start config. */
export interface ReplayFixture {
  /** The tape header (`runSeed`, content version, expected hash). */
  readonly header: TapeHeader;
  /** The `seq`-keyed frame tape (`02` §10.1). */
  readonly tape: InputTape;
  /** The run-start config the tape was recorded under (`02` §7.3). */
  readonly config: RunStartConfig;
}

/** The neutral frame a replay holds past the tape's end (R-14.6). */
export const NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** Prologue field tags, so a mode/difficulty rename is a one-line change. */
const MODE_CODES: Readonly<Record<RunMode, number>> = { classic: 0, survival: 1, defense: 2 };
const MODE_BY_CODE: Readonly<Record<number, RunMode>> = {
  0: "classic",
  1: "survival",
  2: "defense",
};
const DIFFICULTY_CODES: Readonly<Record<RunStartConfig["difficulty"], number>> = {
  Easy: 0,
  Normal: 1,
  Hard: 2,
};
const DIFFICULTY_BY_CODE: Readonly<Record<number, RunStartConfig["difficulty"]>> = {
  0: "Easy",
  1: "Normal",
  2: "Hard",
};

/** A writer over a growable byte buffer, matching `tape`'s little-endian layout. */
class PrologueWriter {
  private readonly bytes: number[] = [];
  u8(v: number): void {
    this.bytes.push(v & 0xff);
  }
  str(s: string): void {
    const utf8 = new TextEncoder().encode(s);
    this.u8(utf8.length);
    for (const b of utf8) this.bytes.push(b);
  }
  finish(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

/** Encode the run-start config prologue. */
function encodeConfig(config: RunStartConfig): Uint8Array {
  const w = new PrologueWriter();
  w.u8(MODE_CODES[config.mode]);
  w.u8(DIFFICULTY_CODES[config.difficulty]);
  w.str(config.creatureId);
  w.u8(config.reduceMotion ? 1 : 0);
  return w.finish();
}

/**
 * Encode a replay fixture to the locked struct-packed binary: the config
 * prologue, then the `tape.ts` blob (header + frames), all little-endian.
 */
export function encodeReplayFixture(fixture: ReplayFixture): Uint8Array {
  const prologue = encodeConfig(fixture.config);
  const blob = encodeTape(fixture.header, fixture.tape);
  const out = new Uint8Array(prologue.length + blob.length);
  out.set(prologue, 0);
  out.set(blob, prologue.length);
  return out;
}

/** Parse the config prologue and return it plus the tape blob's offset. */
function decodeConfig(bytes: Uint8Array): { config: RunStartConfig; tapeOffset: number } {
  let pos = 0;
  const readU8 = (): number => {
    if (pos >= bytes.length) throw new Error("replay: fixture truncated in config prologue");
    return bytes[pos++]!;
  };
  const modeCode = readU8();
  const mode = MODE_BY_CODE[modeCode];
  if (mode === undefined) throw new Error(`replay: unknown run mode code ${modeCode}`);
  const difficultyCode = readU8();
  const difficulty = DIFFICULTY_BY_CODE[difficultyCode];
  if (difficulty === undefined) {
    throw new Error(`replay: unknown difficulty code ${difficultyCode}`);
  }
  const creatureLen = readU8();
  if (pos + creatureLen > bytes.length) {
    throw new Error("replay: fixture truncated in config prologue");
  }
  const creatureId = new TextDecoder().decode(bytes.subarray(pos, pos + creatureLen));
  pos += creatureLen;
  const reduceMotion = readU8() === 1;
  return { config: { mode, difficulty, creatureId, reduceMotion }, tapeOffset: pos };
}

/** Parse a replay fixture written by {@link encodeReplayFixture}. */
export function loadReplayFixture(bytes: Uint8Array): ReplayFixture {
  const { config, tapeOffset } = decodeConfig(bytes);
  const { header, tape } = decodeTape(bytes.subarray(tapeOffset));
  return { header, tape, config };
}

/**
 * One scripted scenario step: `apply` runs against the live sim immediately before
 * `tick` is stepped. A step edits the world only through production entry points
 * (the same idioms the unit suites use to reach a state the input tape cannot), so a
 * replay is a pure function of the tape, the seed and this script.
 */
export interface ScriptStep {
  /** The tick this step runs before; steps must be listed in ascending tick order. */
  readonly tick: number;
  /** The world edit. */
  readonly apply: (sim: Sim) => void;
}

/** Options for one replay (`02` §10.1 driven by the harness). */
export interface ReplayOptions {
  /** Step this many ticks past the tape's frames — the vacuity control's mutation. */
  readonly extraTicks?: number;
  /** Cap the replayed frames (a smaller value drives fewer ticks). */
  readonly maxTicks?: number;
  /** The content registry; the fixed-version stub by default. */
  readonly content?: ContentRegistry;
  /**
   * The component-store seed the replayed world carries when the hash is taken.
   * Defaults to {@link DEFAULT_STORE_SEED}, so the gate exercises `R-16.5`
   * step 2's store fold. `null` leaves the world empty — the fold's vacuity
   * control (a world with no stores has nothing to fold).
   */
  readonly seed?: StoreSeed | null;
  /** Scripted world edits applied between ticks; see {@link ScriptStep}. */
  readonly script?: readonly ScriptStep[];
  /**
   * Derive each tick's frame from the live sim instead of reading the tape. Used only
   * to record a tape: the derived frames are handed to `onFrame` and the recording is
   * what gets committed and replayed.
   */
  readonly frameFor?: (sim: Sim, tick: number) => InputFrame;
  /** Receives every frame stepped, in order. */
  readonly onFrame?: (frame: InputFrame) => void;
}

/** The result of one replay: the R-16.5 hash and how many ticks were stepped. */
export interface ReplayResult {
  /** The `R-16.5` state hash at the current tick. */
  readonly hash: bigint;
  /** The whole ticks `stepSimulation` advanced. */
  readonly ticks: number;
}

/** A capturing sink; the sim's event seam is injected, never imported. */
function capturingSink(): EventSink {
  return { emit: () => {} };
}

/** Build the sim a fixture describes, from injected, non-global seams. */
function simForReplay(fixture: ReplayFixture, content: ContentRegistry) {
  // R-16.8: the content version is folded into the hash seed, so replaying a
  // tape against different content is a different run. A tape whose recorded
  // version does not match the registry must fail loudly rather than replay to
  // a hash that silently means something else (`02` §10.3).
  if (content.contentVersion !== fixture.header.contentVersion) {
    throw new Error(
      `replay: tape recorded against content "${fixture.header.contentVersion}" ` +
        `but the registry is "${content.contentVersion}" (R-16.8)`,
    );
  }
  const deps: SimDeps = {
    rng: { create: (runSeed: number): RngStreams => createRngStreams(runSeed) },
    clock: createFixedClock(),
    content,
    events: capturingSink(),
    config: {
      mode: fixture.config.mode,
      difficulty: fixture.config.difficulty,
      creatureId: fixture.config.creatureId,
      runSeed: fixture.header.runSeed,
      reduceMotion: fixture.config.reduceMotion,
    },
  };
  return createSim(deps);
}

/**
 * Replay a fixture: build a sim from its header/config, then feed one tape frame
 * per whole tick through `stepSimulation` (`02` §10.3's shape). Returns the
 * `R-16.5` hash and the tick count, so a caller can compare two runs and see the
 * tick that produced each hash.
 */
export function replayTape(fixture: ReplayFixture, opts: ReplayOptions = {}): ReplayResult {
  const content = opts.content ?? createFixtureSpec().build();
  const sim = simForReplay(fixture, content);
  // R-16.5 step 2: the store fold only contributes if the world actually holds
  // entities in component stores, so the harness seeds literal rows through the
  // world's `stores.byName` seam before stepping.
  //
  // **The seed is required.** Dropping it would **silently gut R-16.5 step 2's
  // fold coverage**: the replay would still hash and still compare equal across
  // two runs, so nothing would fail — the fold would simply stop covering anything.
  //
  // The reason is independent of which spawn system exists: a replay is a
  // recorded **input tape**, not a population. The tape drives *player input*
  // (`02` §10.3), so a replay with no live spawn pressure leaves the component
  // stores empty, and an empty fold contributes nothing to the hash. Seeding
  // rows here is what makes step 2's fold non-vacuous regardless of M4+ content.
  seedComponentStores(sim.world, opts.seed === undefined ? DEFAULT_STORE_SEED : opts.seed);

  const tapeTicks = Math.max(0, Math.min(fixture.tape.frames.length, opts.maxTicks ?? Infinity));
  const total = tapeTicks + (opts.extraTicks ?? 0);
  const script = opts.script ?? [];
  let nextStep = 0;
  for (let tick = 0; tick < total; tick++) {
    while (nextStep < script.length && script[nextStep]!.tick <= tick) {
      script[nextStep]!.apply(sim);
      nextStep += 1;
    }
    const frame = opts.frameFor === undefined ? fixture.tape.at(tick) : opts.frameFor(sim, tick);
    opts.onFrame?.(frame);
    stepSimulation(sim, 1, frame);
  }

  return { hash: stateHash(sim.world), ticks: total };
}

/** The content version every stub fixture folds in (R-16.8). */
export { FIX_VERSION };

/**
 * The deterministic component-store seed the replayed world carries (R-16.5
 * step 2), and the one-cell mutation helper — re-exported here so a determinism
 * test has one import surface for the gate's world contents.
 */
export { DEFAULT_STORE_SEED, withStoreField } from "../harness/component-seed";
export type { StoreSeed, StoreSeedStore, StoreSeedRow } from "../harness/component-seed";

/** The seed the golden tape is recorded under (a literal, not a random draw). */
export const GOLDEN_RUN_SEED = 0x5eed0001;

/**
 * The fixed 8-frame input pattern of the golden tape: a small, deterministic
 * movement sweep. A literal array, so the tape is reproducible from source
 * alone (`14` §3's binding rule 2 — no unseeded randomness).
 */
export function goldenFrames(): InputFrame[] {
  return [
    { move: { x: 0, y: 1 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: 0 },
    { move: { x: 0, y: 1 }, aimYaw: 0, aimPitch: 0, buttons: 1, pressed: 1, seq: 1 },
    { move: { x: 1, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 1, pressed: 0, seq: 2 },
    { move: { x: 1, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: 3 },
    { move: { x: 0, y: 0 }, aimYaw: 0.5, aimPitch: 0, buttons: 0, pressed: 0, seq: 4 },
    { move: { x: 0, y: -1 }, aimYaw: 0.5, aimPitch: 0, buttons: 2, pressed: 2, seq: 5 },
    { move: { x: 0, y: -1 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: 6 },
    { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: 7 },
  ];
}

/**
 * Build the golden fixture, recording one replay's hash as `expectedHash`
 * (`02` §10.3's shape: the tape's recorded value equals a replay's hash).
 */
export function buildGoldenFixture(): ReplayFixture {
  const frames = goldenFrames();
  const base: ReplayFixture = {
    header: { runSeed: GOLDEN_RUN_SEED, contentVersion: FIX_VERSION, expectedHash: 0n },
    tape: {
      frames,
      at: (seq: number) => frames.find((f) => f.seq === seq) ?? frames[frames.length - 1]!,
    },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      reduceMotion: false,
    },
  };
  return { ...base, header: { ...base.header, expectedHash: replayTape(base).hash } };
}
