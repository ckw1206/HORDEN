/**
 * `services/audio/mixer` — the WebAudio graph and the rules that keep a crowd's worth of
 * events to a few well-chosen sounds (`09` §9, `R-31`). L3.
 *
 * Graph: each cue's source goes through its own gain (and a stereo panner for a world sound)
 * into its bus (`sfx`, `ui`, `music`), the buses into the master gain, the master through a
 * compressor that works as a limiter (`R-31.4`), then to the destination.
 *
 * A play is admitted or dropped, never queued (`09` §9.5): locked or unavailable audio, an
 * unknown cue, the cue's cooldown, its voice cap, the bus's per-second rate (`R-31.6`), a
 * sound too far away (`R-31.8`), a file that has not decoded, and a full bus whose voices all
 * outrank it (`R-31.5`) each drop it and count a reason. Every clock read is the audio
 * context's own `currentTime`; the sim's clock and streams are never touched, and the jitter
 * stream is a private seeded generator (`R-31.7`). Without WebAudio the mixer is a no-op.
 *
 * Native nodes are created per play (the browser owns them), bounded by the voice caps; the
 * mixer's own records are a preallocated pool, so a play allocates no JavaScript object.
 */

import {
  AUDIO_GAIN_JITTER,
  AUDIO_JITTER_SEED,
  AUDIO_LIMITER_ATTACK_S,
  AUDIO_LIMITER_KNEE_DB,
  AUDIO_LIMITER_RATIO,
  AUDIO_LIMITER_RELEASE_S,
  AUDIO_LIMITER_THRESHOLD_DB,
  AUDIO_MAX_DIST_M,
  AUDIO_MUSIC_BUS_GAIN,
  AUDIO_NEVER_STEAL_PRIORITY,
  AUDIO_PAN_MAX,
  AUDIO_PARAM_RAMP_S,
  AUDIO_PAUSE_MUSIC_GAIN,
  AUDIO_PAUSE_SFX_GAIN,
  AUDIO_PRELOAD_CONCURRENCY,
  AUDIO_RATE_PER_BUS_S,
  AUDIO_REF_DIST_M,
  AUDIO_STREAK_MAX_STEPS,
  AUDIO_STREAK_STEP_SEMITONES,
  AUDIO_STREAK_WINDOW_S,
  AUDIO_UI_BUS_GAIN,
  AUDIO_VOICES_MUSIC,
  AUDIO_VOICES_SFX,
  AUDIO_VOICES_UI,
} from "./constants";
import { allCueFiles, CUE_DEFS, type CueDef } from "./cues";
import type {
  AudioContextLike,
  BufferLike,
  BusId,
  CompressorLike,
  GainLike,
  MixSettings,
  PannerLike,
  PlayOptions,
  SourceLike,
} from "./types";
import { sliderToGain } from "./volume";

/** Why a play did not sound. */
export type DropReason =
  | "locked"
  | "unknown"
  | "cooldown"
  | "voices"
  | "rate"
  | "far"
  | "unloaded"
  | "bus-full"
  | "silent";

const DROP_REASONS: readonly DropReason[] = [
  "locked",
  "unknown",
  "cooldown",
  "voices",
  "rate",
  "far",
  "unloaded",
  "bus-full",
  "silent",
];

/** What the mixer reports about itself, for tests and the browser spec. */
export interface MixerState {
  /** WebAudio exists and a context was created. */
  readonly available: boolean;
  /** The context is running (unlocked and not suspended). */
  readonly running: boolean;
  /** Cue plays that sounded, by cue id. */
  readonly played: Readonly<Record<string, number>>;
  /** Plays that did not sound, by reason. */
  readonly dropped: Readonly<Record<DropReason, number>>;
  /** Voices sounding now. */
  readonly voices: number;
  /** The files decoded so far. */
  readonly loaded: number;
}

export interface MixerDeps {
  /** Make the context, or `null` when WebAudio is unavailable. Called once, on the first gesture. */
  readonly createContext: () => AudioContextLike | null;
  /** Fetch one cue file by its registry path. */
  readonly loadFile: (path: string) => Promise<ArrayBuffer>;
}

export interface Mixer {
  /** A user gesture: create the context on the first call, resume it on later ones. */
  unlock(): void;
  /** Apply the volume settings (`R-31.2`); safe before the unlock. */
  setMix(mix: MixSettings): void;
  /** The run is paused: the world's SFX goes quiet and the music ducks, the UI bus stays (`R-31.10`). */
  setPaused(paused: boolean): void;
  /** The tab is hidden: the context is suspended until it shows again. */
  setHidden(hidden: boolean): void;
  /** The listener: ground position and the camera's forward direction on the ground. */
  setListener(x: number, z: number, forwardX: number, forwardZ: number): void;
  /** Whether `cueId` would sound now at the listener-relative position, without playing it. */
  admits(cueId: string): boolean;
  /** Play a cue; returns whether it sounded. */
  play(cueId: string, options?: PlayOptions): boolean;
  /** A snapshot of the counters. */
  state(): MixerState;
  /** Resolves when every cue file has been fetched and decoded or has failed. */
  loaded(): Promise<void>;
}

interface Voice {
  active: boolean;
  cue: number;
  bus: BusId;
  priority: number;
  startTime: number;
  endTime: number;
  source: SourceLike | null;
  gain: GainLike | null;
  panner: PannerLike | null;
}

const BUS_CAPACITY: Readonly<Record<BusId, number>> = {
  sfx: AUDIO_VOICES_SFX,
  ui: AUDIO_VOICES_UI,
  music: AUDIO_VOICES_MUSIC,
};
const BUS_IDS: readonly BusId[] = ["sfx", "ui", "music"];
const POOL_SIZE = AUDIO_VOICES_SFX + AUDIO_VOICES_UI + AUDIO_VOICES_MUSIC;

/** A small seeded generator (mulberry32): the audio-only jitter stream (`R-31.7`). */
export function createJitter(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build the mixer over a context factory and a file loader. */
export function createMixer(deps: MixerDeps): Mixer {
  const random = createJitter(AUDIO_JITTER_SEED);
  const cueIndex = new Map<string, number>();
  CUE_DEFS.forEach((def, i) => cueIndex.set(def.id, i));

  const played: Record<string, number> = {};
  for (const def of CUE_DEFS) played[def.id] = 0;
  const dropped = {} as Record<DropReason, number>;
  for (const reason of DROP_REASONS) dropped[reason] = 0;

  const lastPlay = new Float64Array(CUE_DEFS.length).fill(-Infinity);
  const lastVariant = new Int32Array(CUE_DEFS.length).fill(-1);
  const streakCount = new Int32Array(CUE_DEFS.length);
  const streakTime = new Float64Array(CUE_DEFS.length).fill(-Infinity);
  const windowStart: Record<BusId, number> = { sfx: -Infinity, ui: -Infinity, music: -Infinity };
  const windowCount: Record<BusId, number> = { sfx: 0, ui: 0, music: 0 };

  const voices: Voice[] = [];
  for (let i = 0; i < POOL_SIZE; i += 1) {
    voices.push({
      active: false,
      cue: 0,
      bus: "sfx",
      priority: 0,
      startTime: 0,
      endTime: 0,
      source: null,
      gain: null,
      panner: null,
    });
  }

  const buffers = new Map<string, BufferLike>();
  let loadPromise: Promise<void> = Promise.resolve();
  let ctx: AudioContextLike | null = null;
  let created = false;
  let master: GainLike | null = null;
  let limiter: CompressorLike | null = null;
  const busGain: Partial<Record<BusId, GainLike>> = {};
  let mix: MixSettings = { master: 1, music: 1, sfx: 1, muted: false };
  let paused = false;
  let hidden = false;
  let listenerX = 0;
  let listenerZ = 0;
  let forwardX = 0;
  let forwardZ = -1;

  function ramp(param: { setTargetAtTime(v: number, t: number, c: number): unknown }, v: number) {
    if (ctx !== null) param.setTargetAtTime(v, ctx.currentTime, AUDIO_PARAM_RAMP_S);
  }

  function applyMix(): void {
    if (ctx === null || master === null) return;
    ramp(master.gain, mix.muted ? 0 : sliderToGain(mix.master));
    const sfx = sliderToGain(mix.sfx);
    ramp(busGain.sfx!.gain, sfx * (paused ? AUDIO_PAUSE_SFX_GAIN : 1));
    ramp(busGain.ui!.gain, sfx * AUDIO_UI_BUS_GAIN);
    ramp(
      busGain.music!.gain,
      sliderToGain(mix.music) * AUDIO_MUSIC_BUS_GAIN * (paused ? AUDIO_PAUSE_MUSIC_GAIN : 1),
    );
  }

  function release(voice: Voice): void {
    voice.source?.disconnect();
    voice.gain?.disconnect();
    voice.panner?.disconnect();
    voice.source = null;
    voice.gain = null;
    voice.panner = null;
    voice.active = false;
  }

  function prune(now: number): void {
    for (const voice of voices) if (voice.active && voice.endTime <= now) release(voice);
  }

  function preload(context: AudioContextLike): void {
    const queue = allCueFiles().slice();
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < queue.length) {
        const path = queue[next++]!;
        try {
          buffers.set(path, await context.decodeAudioData(await deps.loadFile(path)));
        } catch {
          // A file that fails to load or decode leaves its cue silent; the game goes on.
        }
      }
    };
    const workers: Promise<void>[] = [];
    for (let i = 0; i < AUDIO_PRELOAD_CONCURRENCY; i += 1) workers.push(worker());
    loadPromise = Promise.all(workers).then(() => undefined);
  }

  function build(context: AudioContextLike): void {
    limiter = context.createDynamicsCompressor();
    limiter.threshold.value = AUDIO_LIMITER_THRESHOLD_DB;
    limiter.knee.value = AUDIO_LIMITER_KNEE_DB;
    limiter.ratio.value = AUDIO_LIMITER_RATIO;
    limiter.attack.value = AUDIO_LIMITER_ATTACK_S;
    limiter.release.value = AUDIO_LIMITER_RELEASE_S;
    master = context.createGain();
    master.connect(limiter);
    limiter.connect(context.destination);
    for (const id of BUS_IDS) {
      const bus = context.createGain();
      bus.connect(master);
      busGain[id] = bus;
    }
    applyMix();
    preload(context);
  }

  function resumeIfDue(): void {
    if (ctx === null || hidden || ctx.state === "running") return;
    ctx.resume().catch(() => undefined);
  }

  function drop(reason: DropReason): false {
    dropped[reason] += 1;
    return false;
  }

  function busLoad(bus: BusId): number {
    let n = 0;
    for (const voice of voices) if (voice.active && voice.bus === bus) n += 1;
    return n;
  }

  /** The voice a play of `priority` may take on a full bus: lowest priority, then oldest. */
  function victim(bus: BusId, priority: number): Voice | null {
    let best: Voice | null = null;
    for (const voice of voices) {
      if (!voice.active || voice.bus !== bus) continue;
      if (voice.priority >= AUDIO_NEVER_STEAL_PRIORITY || voice.priority > priority) continue;
      if (
        best === null ||
        voice.priority < best.priority ||
        (voice.priority === best.priority && voice.startTime < best.startTime)
      ) {
        best = voice;
      }
    }
    return best;
  }

  /** The reason `def` cannot sound now at `now`, or `null` when it can. Touches no state. */
  function refusal(def: CueDef, index: number, now: number): DropReason | null {
    if (now - lastPlay[index]! < def.cooldownS) return "cooldown";
    let own = 0;
    for (const voice of voices) if (voice.active && voice.cue === index) own += 1;
    if (own >= def.maxVoices) return "voices";
    if (def.priority < AUDIO_NEVER_STEAL_PRIORITY) {
      const inWindow = now - windowStart[def.bus] < 1;
      if (inWindow && windowCount[def.bus] >= AUDIO_RATE_PER_BUS_S) return "rate";
    }
    return null;
  }

  const mixer: Mixer = {
    unlock(): void {
      if (!created) {
        created = true;
        try {
          ctx = deps.createContext();
        } catch {
          ctx = null;
        }
        if (ctx !== null) build(ctx);
      }
      resumeIfDue();
    },

    setMix(next: MixSettings): void {
      mix = next;
      applyMix();
    },

    setPaused(next: boolean): void {
      paused = next;
      applyMix();
    },

    setHidden(next: boolean): void {
      hidden = next;
      if (ctx === null) return;
      if (hidden) ctx.suspend().catch(() => undefined);
      else resumeIfDue();
    },

    setListener(x: number, z: number, fx: number, fz: number): void {
      listenerX = x;
      listenerZ = z;
      forwardX = fx;
      forwardZ = fz;
    },

    admits(cueId: string): boolean {
      const index = cueIndex.get(cueId);
      if (index === undefined || ctx === null || ctx.state !== "running") return false;
      const now = ctx.currentTime;
      prune(now);
      return refusal(CUE_DEFS[index]!, index, now) === null;
    },

    play(cueId: string, options?: PlayOptions): boolean {
      const index = cueIndex.get(cueId);
      if (index === undefined) return drop("unknown");
      const context = ctx;
      if (context === null || master === null || context.state !== "running") return drop("locked");
      const def = CUE_DEFS[index]!;
      const now = context.currentTime;
      prune(now);
      const why = refusal(def, index, now);
      if (why !== null) return drop(why);

      // Distance and pan relative to the listener (`R-31.8`).
      let level = 1;
      let pan = 0;
      const px = options?.x;
      const pz = options?.z;
      if (def.spatial && px !== undefined && pz !== undefined) {
        const dx = px - listenerX;
        const dz = pz - listenerZ;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist >= AUDIO_MAX_DIST_M) return drop("far");
        if (dist > AUDIO_REF_DIST_M)
          level = 1 - (dist - AUDIO_REF_DIST_M) / (AUDIO_MAX_DIST_M - AUDIO_REF_DIST_M);
        if (dist > 0.001) pan = ((dx * -forwardZ + dz * forwardX) / dist) * AUDIO_PAN_MAX;
      }

      // The variant: random, but never the one that just played.
      const count = def.files.length;
      let variant = Math.min(count - 1, Math.floor(random() * count));
      if (count > 1 && variant === lastVariant[index]) variant = (variant + 1) % count;
      const buffer = buffers.get(def.files[variant]!);
      if (buffer === undefined) return drop("unloaded");

      // A full bus gives a place to a lower or equal priority voice, oldest first, else drops.
      let slot: Voice | null = null;
      for (const voice of voices) {
        if (!voice.active) {
          slot = voice;
          break;
        }
      }
      if (busLoad(def.bus) >= BUS_CAPACITY[def.bus] || slot === null) {
        const out = victim(def.bus, def.priority);
        if (out === null) return drop("bus-full");
        out.source?.stop();
        release(out);
        slot = out;
      }

      // Pitch (with the pickup streak) and gain, jittered by the private stream (`R-31.7`).
      let rate = def.pitchMin + (def.pitchMax - def.pitchMin) * random();
      if (def.streak) {
        const steps =
          now - streakTime[index]! <= AUDIO_STREAK_WINDOW_S
            ? Math.min(AUDIO_STREAK_MAX_STEPS, streakCount[index]! + 1)
            : 0;
        streakCount[index] = steps;
        streakTime[index] = now;
        rate *= Math.pow(2, (steps * AUDIO_STREAK_STEP_SEMITONES) / 12);
      }
      const gain = def.gain * level * (1 + (random() * 2 - 1) * AUDIO_GAIN_JITTER);
      if (gain <= 0) return drop("silent");

      const source = context.createBufferSource();
      const voiceGain = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      voiceGain.gain.value = gain;
      source.connect(voiceGain);
      let panner: PannerLike | null = null;
      if (def.spatial && px !== undefined) {
        panner = context.createStereoPanner();
        panner.pan.value = pan;
        voiceGain.connect(panner);
        panner.connect(busGain[def.bus]);
      } else {
        voiceGain.connect(busGain[def.bus]);
      }
      source.start(now);

      slot.active = true;
      slot.cue = index;
      slot.bus = def.bus;
      slot.priority = def.priority;
      slot.startTime = now;
      slot.endTime = now + buffer.duration / rate;
      slot.source = source;
      slot.gain = voiceGain;
      slot.panner = panner;

      lastPlay[index] = now;
      lastVariant[index] = variant;
      if (now - windowStart[def.bus] >= 1) {
        windowStart[def.bus] = now;
        windowCount[def.bus] = 0;
      }
      windowCount[def.bus] += 1;
      played[def.id] = played[def.id]! + 1;
      return true;
    },

    state(): MixerState {
      let active = 0;
      for (const voice of voices) if (voice.active) active += 1;
      return {
        available: ctx !== null,
        running: ctx !== null && ctx.state === "running",
        played,
        dropped,
        voices: active,
        loaded: buffers.size,
      };
    },

    loaded(): Promise<void> {
      return loadPromise;
    },
  };
  return mixer;
}
