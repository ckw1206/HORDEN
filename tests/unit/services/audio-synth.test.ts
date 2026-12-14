/**
 * The procedural attack sounds (R-31.17): every recipe renders finite samples under the peak,
 * the same samples on every render (a pinned hash), two variants that differ, and a WAV the
 * loader hands the mixer without a fetch.
 */
import { describe, expect, it } from "vitest";
import { createFileLoader } from "@/services/audio";
import {
  encodeWav,
  renderSynth,
  SYNTH_PATHS,
  SYNTH_PEAK,
  SYNTH_PREFIX,
  SYNTH_SAMPLE_RATE,
  SYNTH_VARIANT_PITCH,
} from "@/services/audio/synth";

/** FNV-1a over the samples quantised to 16 bits, as the WAV stores them. */
function hash(samples: Float32Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < samples.length; i += 1) {
    const q = Math.round(samples[i]! * 32767) & 0xffff;
    h = Math.imul(h ^ (q & 0xff), 0x01000193);
    h = Math.imul(h ^ (q >>> 8), 0x01000193);
  }
  return h >>> 0;
}

describe("R-31.17 procedural attack sounds", () => {
  it("R-31.17: holds the peak and the variant pitch to the rule's values", () => {
    expect(SYNTH_PEAK).toBe(0.9);
    expect(SYNTH_VARIANT_PITCH).toBe(0.94);
  });

  it("R-31.17: renders every recipe to finite samples that peak at SYNTH_PEAK after the fade, never above", () => {
    expect(SYNTH_PATHS.length).toBeGreaterThanOrEqual(26);
    for (const path of SYNTH_PATHS) {
      const samples = renderSynth(path);
      expect(samples.length, path).toBeGreaterThan(0.05 * SYNTH_SAMPLE_RATE);
      // Short sounds, except the Star Fall whistle, which spans the star's 1.2 s fall (D-712).
      const maxS = path.startsWith(`${SYNTH_PREFIX}star_whistle`) ? 1.3 : 0.6;
      expect(samples.length, path).toBeLessThanOrEqual(maxS * SYNTH_SAMPLE_RATE);
      let peak = 0;
      for (const s of samples) {
        expect(Number.isFinite(s), path).toBe(true);
        peak = Math.max(peak, Math.abs(s));
      }
      expect(peak, path).toBeLessThanOrEqual(SYNTH_PEAK + 1e-6);
      expect(peak, path).toBeGreaterThanOrEqual(SYNTH_PEAK - 1e-6);
      // Faded at both ends, so a play does not click.
      expect(Math.abs(samples[0]!), path).toBe(0);
      expect(Math.abs(samples[samples.length - 1]!), path).toBe(0);
    }
  });

  it("R-31.17: renders the same samples every time (seeded noise), pinned by hash", () => {
    const all = SYNTH_PATHS.map((path) => `${path}:${hash(renderSynth(path)).toString(16)}`);
    expect(SYNTH_PATHS.map((path) => `${path}:${hash(renderSynth(path)).toString(16)}`)).toEqual(
      all,
    );
    expect(hash(renderSynth("synth:explosion_a")).toString(16)).toBe("87e3e1d8");
    expect(hash(renderSynth("synth:bow_twang_b")).toString(16)).toBe("42930b1c");
    expect(hash(renderSynth("synth:frost_shatter_a")).toString(16)).toBe("a47e65f4");
  });

  it("R-31.17: gives each recipe two variants that differ", () => {
    const names = new Set(SYNTH_PATHS.map((path) => path.slice(0, -2)));
    for (const name of names) {
      expect(hash(renderSynth(`${name}_a`)), name).not.toBe(hash(renderSynth(`${name}_b`)));
    }
  });

  it("R-31.17: refuses a path with no recipe", () => {
    expect(() => renderSynth("synth:no_such_sound_a")).toThrow(/no synth recipe/);
    expect(() => renderSynth("synth:explosion_c")).toThrow(/no synth recipe/);
  });

  it("R-31.17: encodes a 16-bit mono WAV of the samples", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1]);
    const view = new DataView(encodeWav(samples));
    const text = (at: number) =>
      String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
    expect([text(0), text(8), text(12), text(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(view.byteLength).toBe(44 + 8);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(SYNTH_SAMPLE_RATE);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([
      0, 16384, -16383, 32767,
    ]);
  });

  it("R-31.17: the loader renders a synth path instead of fetching it", async () => {
    const realFetch = globalThis.fetch;
    let fetched = 0;
    globalThis.fetch = (() => {
      fetched += 1;
      throw new Error("no fetch");
    }) as typeof fetch;
    try {
      // The render waits for a later task, so a run of preloads does not hold the page.
      let done = false;
      const pending = createFileLoader("/assets/audio/")("synth:shadow_hit_a").then((b) => {
        done = true;
        return b;
      });
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
      expect(done).toBe(false);
      const bytes = await pending;
      expect(bytes.byteLength).toBe(44 + renderSynth("synth:shadow_hit_a").length * 2);
      expect(fetched).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
