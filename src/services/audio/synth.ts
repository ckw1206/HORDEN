/**
 * `services/audio/synth` — the procedurally made attack, card-deal, forge and Star Fall sounds (`R-31.17`, `R-31.19`, `09` §9.3). L3.
 *
 * A cue file that starts with `synth:` is not fetched: the loader renders it here, once, at
 * preload, into a 16-bit mono WAV that the mixer decodes like any other file, so the mixer and
 * the cue path do not know the difference. Each sound is a recipe of layers (a tone, filtered
 * noise, a crackle of noise pops, a plucked string), summed, faded at both ends so it does
 * not click, then peak-normalised to `SYNTH_PEAK`. Noise comes from a seeded generator, so the
 * same recipe renders the same samples every time. Original work: no third-party source.
 *
 * Every recipe has two variants, `_a` and `_b`; `_b` takes another seed and every frequency
 * times `SYNTH_VARIANT_PITCH`, so back-to-back plays differ (`R-31.7`). The layer values are
 * this content's data records (`09` §9.3).
 */

import { createJitter } from "./mixer";

export const SYNTH_PREFIX = "synth:";
/** The sample rate the recipes render at; `decodeAudioData` resamples to the context's. */
export const SYNTH_SAMPLE_RATE = 44100;
/** `R-31.17`: every rendered sound peaks at this linear level. */
export const SYNTH_PEAK = 0.9;
/** `R-31.17`: the `_b` variant's frequency factor. */
export const SYNTH_VARIANT_PITCH = 0.94;
const FADE_S = 0.004;

/** An envelope: a linear rise over `attack` seconds, then exponential decay with time constant `decay`. */
interface Env {
  readonly gain: number;
  readonly attack: number;
  readonly decay: number;
  /** Seconds after the sound's start before this layer begins. */
  readonly delay?: number;
}
interface Tone extends Env {
  readonly kind: "tone";
  readonly shape: "sine" | "square" | "saw";
  /** Frequency at the start and at the end, swept exponentially, Hz. */
  readonly f0: number;
  readonly f1: number;
}
interface Noise extends Env {
  readonly kind: "noise";
  readonly filter: "low" | "band";
  /** Cutoff (low-pass) or centre (band-pass) at the start and the end, Hz. */
  readonly f0: number;
  readonly f1: number;
  readonly q: number;
}
interface Crackle extends Env {
  readonly kind: "crackle";
  /** Mean pops per second. */
  readonly rate: number;
  /** Time constant of one pop, seconds. */
  readonly pop: number;
}
interface Pluck extends Env {
  readonly kind: "pluck";
  readonly f0: number;
  /** Feedback of the string loop, below 1. */
  readonly damping: number;
}
type Layer = Tone | Noise | Crackle | Pluck;

interface Recipe {
  readonly seconds: number;
  /** Render backwards: a swell that ends on the attack. */
  readonly reverse?: boolean;
  readonly layers: readonly Layer[];
}

const tone = (shape: Tone["shape"], f0: number, f1: number, gain: number, attack: number, decay: number, delay = 0): Tone => ({ kind: "tone", shape, f0, f1, gain, attack, decay, delay }); // prettier-ignore
const noise = (filter: Noise["filter"], f0: number, f1: number, q: number, gain: number, attack: number, decay: number, delay = 0): Noise => ({ kind: "noise", filter, f0, f1, q, gain, attack, decay, delay }); // prettier-ignore
const crackle = (rate: number, pop: number, gain: number, attack: number, decay: number): Crackle => ({ kind: "crackle", rate, pop, gain, attack, decay }); // prettier-ignore
const pluck = (f0: number, damping: number, gain: number): Pluck => ({ kind: "pluck", f0, damping, gain, attack: 0.0005, decay: 1 }); // prettier-ignore

/** The recipes, by name; the cue table (`R-31.14`) names `synth:<name>_a` and `synth:<name>_b`. */
// prettier-ignore
const RECIPES: Readonly<Record<string, Recipe>> = {
  slash_swish: { seconds: 0.16, layers: [noise("band", 3800, 900, 1.6, 1, 0.012, 0.04), noise("low", 1200, 400, 0.7, 0.4, 0.01, 0.05)] },
  frost_cast: { seconds: 0.2, layers: [noise("band", 2500, 6000, 2.5, 0.6, 0.015, 0.05), tone("sine", 1568, 2093, 0.35, 0.002, 0.06), tone("sine", 2349, 3136, 0.25, 0.002, 0.05, 0.02)] },
  heavy_thump: { seconds: 0.18, layers: [tone("sine", 60, 42, 1, 0.004, 0.07), noise("low", 900, 150, 0.7, 0.5, 0.001, 0.02)] },
  bow_twang: { seconds: 0.12, layers: [pluck(196, 0.996, 1), noise("band", 2500, 1200, 1.5, 0.15, 0.001, 0.02), tone("sine", 150, 110, 0.4, 0.001, 0.03)] },
  arrow_thunk: { seconds: 0.1, layers: [noise("low", 2500, 400, 0.8, 0.8, 0.0005, 0.015), tone("sine", 180, 90, 0.7, 0.001, 0.03)] },
  fire_whoosh: { seconds: 0.22, layers: [noise("band", 300, 2200, 2, 1, 0.05, 0.08), noise("low", 400, 400, 0.7, 0.3, 0.04, 0.1)] },
  fire_crackle: { seconds: 0.25, layers: [crackle(120, 0.004, 0.45, 0.001, 0.12), noise("low", 800, 300, 0.7, 0.7, 0.002, 0.08)] },
  frost_shatter: { seconds: 0.25, layers: [noise("band", 5000, 3000, 1, 0.7, 0.0005, 0.03), tone("sine", 2637, 2637, 0.4, 0.0005, 0.06), tone("sine", 3520, 3520, 0.3, 0.0005, 0.05), tone("sine", 4699, 4699, 0.25, 0.0005, 0.04), crackle(200, 0.002, 0.4, 0.0005, 0.06)] },
  shock_zap: { seconds: 0.2, layers: [tone("square", 110, 70, 0.5, 0.002, 0.08), tone("saw", 880, 220, 0.3, 0.001, 0.05), crackle(300, 0.002, 0.5, 0.001, 0.08)] },
  shock_crackle: { seconds: 0.1, layers: [crackle(600, 0.0015, 1, 0.0005, 0.04), noise("band", 3500, 2500, 1, 0.4, 0.0005, 0.02)] },
  earth_rumble: { seconds: 0.3, layers: [noise("low", 220, 90, 0.8, 1, 0.03, 0.12), tone("sine", 48, 38, 0.6, 0.01, 0.1)] },
  poison_bubble: { seconds: 0.25, layers: [tone("sine", 320, 640, 0.6, 0.002, 0.03), tone("sine", 380, 760, 0.5, 0.002, 0.03, 0.07), tone("sine", 300, 600, 0.55, 0.002, 0.03, 0.14)] },
  poison_splat: { seconds: 0.15, layers: [noise("low", 1500, 250, 1.2, 1, 0.001, 0.03), tone("sine", 140, 70, 0.5, 0.001, 0.04)] },
  shadow_swell: { seconds: 0.22, reverse: true, layers: [noise("band", 600, 200, 3, 0.8, 0.002, 0.1), tone("sine", 110, 55, 0.5, 0.002, 0.12), tone("sine", 116, 58, 0.4, 0.002, 0.12)] },
  shadow_hit: { seconds: 0.2, layers: [tone("sine", 90, 45, 0.7, 0.002, 0.06), tone("sine", 95, 47, 0.5, 0.002, 0.06), noise("band", 400, 150, 2, 0.5, 0.001, 0.05)] },
  star_whistle: { seconds: 1.25, layers: [tone("sine", 2600, 620, 0.55, 1.05, 0.08), noise("band", 1400, 380, 1.4, 0.7, 1.1, 0.06), tone("sine", 2093, 2093, 0.18, 0.01, 0.25), tone("sine", 2637, 2637, 0.14, 0.01, 0.2, 0.08)] },
  star_impact: { seconds: 0.6, layers: [tone("sine", 70, 32, 1, 0.004, 0.22), noise("low", 3000, 150, 0.7, 0.8, 0.002, 0.16), crackle(90, 0.006, 0.35, 0.002, 0.18), tone("sine", 1568, 1568, 0.3, 0.002, 0.35), tone("sine", 2349, 2349, 0.22, 0.002, 0.3, 0.01), tone("sine", 3136, 3136, 0.15, 0.002, 0.25, 0.02)] },
  explosion: { seconds: 0.6, layers: [noise("low", 2400, 120, 0.7, 1, 0.003, 0.18), tone("sine", 55, 30, 0.7, 0.005, 0.15), crackle(60, 0.01, 0.3, 0.003, 0.2)] },
  forge_chime: { seconds: 0.6, layers: [tone("sine", 2093, 2093, 0.35, 0.001, 0.04), tone("sine", 523, 523, 0.6, 0.003, 0.1), tone("sine", 659, 659, 0.6, 0.003, 0.1, 0.07), tone("sine", 784, 784, 0.6, 0.003, 0.12, 0.14), tone("sine", 1047, 1047, 0.7, 0.003, 0.18, 0.21), tone("sine", 2094, 2094, 0.2, 0.003, 0.15, 0.21)] },
  forge_fizzle: { seconds: 0.35, layers: [tone("square", 392, 392, 0.35, 0.004, 0.06), tone("square", 330, 311, 0.35, 0.004, 0.1, 0.11), noise("low", 1200, 300, 0.7, 0.2, 0.005, 0.05)] },
  forge_slide: { seconds: 0.55, layers: [tone("saw", 600, 150, 0.3, 0.005, 0.15), tone("square", 392, 392, 0.35, 0.004, 0.07), tone("square", 311, 311, 0.35, 0.004, 0.07, 0.12), tone("square", 262, 196, 0.4, 0.004, 0.14, 0.24)] },
  forge_shatter: { seconds: 0.6, layers: [tone("sine", 70, 35, 1, 0.003, 0.18), noise("low", 2000, 100, 0.7, 0.8, 0.002, 0.15), noise("band", 5000, 2500, 1, 0.6, 0.0005, 0.06), crackle(250, 0.003, 0.5, 0.001, 0.12), tone("saw", 220, 55, 0.35, 0.003, 0.2)] },
};

/** Every synth path a cue may name: `synth:<recipe>_a` and `synth:<recipe>_b`. */
export const SYNTH_PATHS: readonly string[] = Object.keys(RECIPES).flatMap((name) => [
  `${SYNTH_PREFIX}${name}_a`,
  `${SYNTH_PREFIX}${name}_b`,
]);

/**
 * A layer's envelope, one value per sample. The decay is stepped by a constant factor per
 * sample rather than an `exp` per sample, so a render costs little at preload (`09` §9.3).
 */
function envelope(layer: Env, n: number): Float64Array {
  const env = new Float64Array(n);
  const delay = layer.delay ?? 0;
  const fall = Math.exp(-1 / (layer.decay * SYNTH_SAMPLE_RATE));
  let level = -1;
  for (let i = 0; i < n; i += 1) {
    const local = i / SYNTH_SAMPLE_RATE - delay;
    if (local < 0) continue;
    if (local < layer.attack) {
      env[i] = (layer.gain * local) / layer.attack;
      continue;
    }
    level = level < 0 ? layer.gain * Math.exp(-(local - layer.attack) / layer.decay) : level * fall;
    env[i] = level;
  }
  return env;
}

/** `f0` swept exponentially to `f1` over `n` samples, times `pitch`: a constant step per sample. */
function sweep(f0: number, f1: number, pitch: number, n: number): Float64Array {
  const out = new Float64Array(n);
  const step = Math.pow(f1 / f0, 1 / n);
  let f = f0 * pitch;
  for (let i = 0; i < n; i += 1) {
    out[i] = f;
    f *= step;
  }
  return out;
}

type Render = (layer: never, out: Float32Array, pitch: number, random: () => number) => void;

const WAVES: Readonly<Record<Tone["shape"], (phase: number) => number>> = {
  sine: (phase) => Math.sin(2 * Math.PI * phase),
  square: (phase) => (phase < 0.5 ? 1 : -1),
  saw: (phase) => 2 * phase - 1,
};

const RENDER: Readonly<Record<Layer["kind"], Render>> = {
  tone: ((layer: Tone, out, pitch) => {
    const env = envelope(layer, out.length);
    const freq = sweep(layer.f0, layer.f1, pitch, out.length);
    const wave = WAVES[layer.shape];
    let phase = 0;
    for (let i = 0; i < out.length; i += 1) {
      phase = (phase + freq[i]! / SYNTH_SAMPLE_RATE) % 1;
      out[i]! += wave(phase) * env[i]!;
    }
  }) as Render,
  noise: ((layer: Noise, out, pitch, random) => {
    // A state-variable filter (Chamberlin), cutoff swept exponentially.
    const env = envelope(layer, out.length);
    const freq = sweep(layer.f0, layer.f1, pitch, out.length);
    const lowPass = layer.filter === "low";
    let low = 0;
    let band = 0;
    const damp = 1 / layer.q;
    for (let i = 0; i < out.length; i += 1) {
      const f = 2 * Math.sin((Math.PI * Math.min(6000, freq[i]!)) / SYNTH_SAMPLE_RATE);
      const input = random() * 2 - 1;
      low += f * band;
      const high = input - low - damp * band;
      band += f * high;
      out[i]! += (lowPass ? low : band) * env[i]!;
    }
  }) as Render,
  crackle: ((layer: Crackle, out, _pitch, random) => {
    const env = envelope(layer, out.length);
    const fall = Math.exp(-1 / (layer.pop * SYNTH_SAMPLE_RATE));
    const chance = layer.rate / SYNTH_SAMPLE_RATE;
    let level = 0;
    for (let i = 0; i < out.length; i += 1) {
      if (random() < chance) level = 0.3 + 0.7 * random();
      level *= fall;
      out[i]! += level * (random() * 2 - 1) * env[i]!;
    }
  }) as Render,
  pluck: ((layer: Pluck, out, pitch, random) => {
    // Karplus-Strong: a noise burst circulating through an averaging delay line.
    const env = envelope(layer, out.length);
    const line = new Float32Array(Math.max(2, Math.round(SYNTH_SAMPLE_RATE / (layer.f0 * pitch))));
    for (let j = 0; j < line.length; j += 1) line[j] = random() * 2 - 1;
    let k = 0;
    for (let i = 0; i < out.length; i += 1) {
      const next = (k + 1) % line.length;
      const y = line[k]!;
      line[k] = layer.damping * 0.5 * (y + line[next]!);
      k = next;
      out[i]! += y * env[i]!;
    }
  }) as Render,
};

/** Render a synth path (`synth:<recipe>_a` or `_b`) to samples in `[-SYNTH_PEAK, SYNTH_PEAK]`. */
export function renderSynth(path: string): Float32Array {
  const id = path.startsWith(SYNTH_PREFIX) ? path.slice(SYNTH_PREFIX.length) : path;
  const variant = id.slice(-2);
  const recipe = RECIPES[id.slice(0, -2)];
  if (recipe === undefined || (variant !== "_a" && variant !== "_b")) {
    throw new Error(`audio: no synth recipe for ${path}`);
  }
  const b = variant === "_b";
  const pitch = b ? SYNTH_VARIANT_PITCH : 1;
  const random = createJitter(b ? 0x5eed0002 : 0x5eed0001);
  const out = new Float32Array(Math.round(recipe.seconds * SYNTH_SAMPLE_RATE));
  for (const layer of recipe.layers) RENDER[layer.kind](layer as never, out, pitch, random);
  if (recipe.reverse === true) out.reverse();

  // Fade first, then normalise, so a peak inside a fade still ends at `SYNTH_PEAK`.
  const fade = Math.round(FADE_S * SYNTH_SAMPLE_RATE);
  let peak = 0;
  for (let i = 0; i < out.length; i += 1) {
    out[i] = out[i]! * Math.min(1, i / fade, (out.length - 1 - i) / fade);
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  const scale = peak > 0 ? SYNTH_PEAK / peak : 0;
  for (let i = 0; i < out.length; i += 1) out[i] = out[i]! * scale;
  return out;
}

/** The samples as a 16-bit PCM mono WAV file, which every `decodeAudioData` reads. */
export function encodeWav(samples: Float32Array): ArrayBuffer {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SYNTH_SAMPLE_RATE, true);
  view.setUint32(28, SYNTH_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), true);
  }
  return bytes;
}
