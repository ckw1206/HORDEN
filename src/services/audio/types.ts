/** `services/audio/types` — the mixer's shared types and the narrow slice of WebAudio it needs. L3. */

export type BusId = "sfx" | "ui" | "music";

/** What the mixer reads of an `AudioParam`. */
export interface ParamLike {
  value: number;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
}

export interface NodeLike {
  connect(destination: unknown): unknown;
  disconnect(): unknown;
}

export interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}

export interface PannerLike extends NodeLike {
  readonly pan: ParamLike;
}

export interface CompressorLike extends NodeLike {
  readonly threshold: ParamLike;
  readonly knee: ParamLike;
  readonly ratio: ParamLike;
  readonly attack: ParamLike;
  readonly release: ParamLike;
}

export interface BufferLike {
  readonly duration: number;
}

export interface SourceLike extends NodeLike {
  buffer: BufferLike | null;
  readonly playbackRate: ParamLike;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

/** The slice of `AudioContext` the mixer uses; a test passes a fake. */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: "suspended" | "running" | "closed" | "interrupted";
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  createGain(): GainLike;
  createStereoPanner(): PannerLike;
  createDynamicsCompressor(): CompressorLike;
  createBufferSource(): SourceLike;
  decodeAudioData(data: ArrayBuffer): Promise<BufferLike>;
}

/** What a play may add to its cue: a world position, and a level or pitch trim. */
export interface PlayOptions {
  /** World ground position of a spatial cue; omitted, the cue plays centred at full level. */
  readonly x?: number;
  readonly z?: number;
}

/** The settings the mixer applies (`R-31.2`): slider positions in `[0, 1]` and the mute. */
export interface MixSettings {
  readonly master: number;
  readonly music: number;
  readonly sfx: number;
  readonly muted: boolean;
}
