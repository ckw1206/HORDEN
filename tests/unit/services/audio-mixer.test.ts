/**
 * The mixer against a fake audio context: R-31.1 (unlock, unavailable audio), R-31.2 (volume
 * scaling), R-31.3 (bus routing), R-31.4 (limiter), R-31.5 (voice caps, eviction), R-31.6
 * (cooldowns, rate), R-31.7 (variation), R-31.8 (distance and pan), R-31.9 (streak), R-31.10
 * (pause, hidden tab) and R-31.13 (preload).
 */
import { describe, expect, it } from "vitest";
import { AUDIO_DEFAULT_MASTER, AUDIO_DEFAULT_MUSIC, AUDIO_DEFAULT_SFX } from "@/core/contracts";
import {
  allCueFiles,
  cueDef,
  createMixer,
  sliderToGain,
  type AudioContextLike,
  type Mixer,
} from "@/services/audio";
import {
  AUDIO_GAIN_JITTER,
  AUDIO_LIMITER_ATTACK_S,
  AUDIO_LIMITER_KNEE_DB,
  AUDIO_LIMITER_RATIO,
  AUDIO_LIMITER_RELEASE_S,
  AUDIO_LIMITER_THRESHOLD_DB,
  AUDIO_MAX_DIST_M,
  AUDIO_MUSIC_BUS_GAIN,
  AUDIO_PAN_MAX,
  AUDIO_PAUSE_MUSIC_GAIN,
  AUDIO_PRELOAD_CONCURRENCY,
  AUDIO_RATE_PER_BUS_S,
  AUDIO_REF_DIST_M,
  AUDIO_STREAK_MAX_STEPS,
  AUDIO_STREAK_STEP_SEMITONES,
  AUDIO_STREAK_WINDOW_S,
  AUDIO_UI_BUS_GAIN,
} from "@/services/audio/constants";
import { FakeContext } from "./audio-fake";

const MIX = { master: 1, music: 1, sfx: 1, muted: false };

interface Rig {
  ctx: FakeContext;
  mixer: Mixer;
  created: () => number;
  /** Advance the audio clock. */
  tick(seconds: number): void;
}

/** A mixer over a fake context; `fileBytes` sets every file's decoded duration (bytes / 1000 s). */
async function rig(fileBytes = 10_000): Promise<Rig> {
  const ctx = new FakeContext();
  let created = 0;
  const mixer = createMixer({
    createContext: () => {
      created += 1;
      return ctx;
    },
    loadFile: () => Promise.resolve(new ArrayBuffer(fileBytes)),
  });
  mixer.setMix(MIX);
  mixer.unlock();
  await mixer.loaded();
  return {
    ctx,
    mixer,
    created: () => created,
    tick: (seconds) => {
      ctx.currentTime += seconds;
    },
  };
}

describe("R-31.1 unlock and unavailable audio", () => {
  it("R-31.1: drops a play before the first gesture, counts it, and builds nothing", () => {
    const ctx = new FakeContext();
    const mixer = createMixer({
      createContext: () => ctx,
      loadFile: () => Promise.resolve(new ArrayBuffer(100)),
    });
    expect(mixer.play("ui_click")).toBe(false);
    expect(mixer.state()).toMatchObject({ available: false, running: false, voices: 0 });
    expect(mixer.state().dropped.locked).toBe(1);
    expect(ctx.gains).toHaveLength(0);
  });

  it("R-31.1: creates the context once on the first gesture and resumes it on later ones", async () => {
    const r = await rig();
    expect(r.created()).toBe(1);
    expect(r.ctx.state).toBe("running");
    r.ctx.state = "suspended";
    r.mixer.unlock();
    expect(r.created()).toBe(1);
    expect(r.ctx.resumes).toBe(2);
    expect(r.ctx.state).toBe("running");
  });

  it("R-31.1: is a silent no-op when WebAudio is unavailable (no context, or a throwing constructor)", async () => {
    for (const createContext of [
      () => null,
      (): AudioContextLike => {
        throw new Error("no audio");
      },
    ]) {
      const mixer = createMixer({ createContext, loadFile: () => Promise.reject(new Error("x")) });
      mixer.setMix({ master: 0.5, music: 0.5, sfx: 0.5, muted: true });
      expect(() => {
        mixer.unlock();
        mixer.setPaused(true);
        mixer.setHidden(true);
        mixer.setListener(0, 0, 0, 1);
      }).not.toThrow();
      expect(mixer.play("hit_light")).toBe(false);
      expect(mixer.admits("hit_light")).toBe(false);
      expect(mixer.state()).toMatchObject({ available: false, running: false });
      await mixer.loaded();
    }
  });

  it("R-31.1: drops an unknown cue and a cue whose files failed to load, and keeps going", async () => {
    const ctx = new FakeContext();
    const mixer = createMixer({
      createContext: () => ctx,
      loadFile: () => Promise.reject(new Error("404")),
    });
    mixer.unlock();
    await mixer.loaded();
    expect(mixer.play("no_such_cue")).toBe(false);
    expect(mixer.play("ui_click")).toBe(false);
    expect(mixer.state().dropped).toMatchObject({ unknown: 1, unloaded: 1 });
    expect(mixer.state().loaded).toBe(0);
  });
});

describe("R-31.2 volume scaling", () => {
  it("R-31.2: is decibel-scaled: full is 0 dB, the floor is silence, equal steps are equal dB", () => {
    expect(sliderToGain(1)).toBe(1);
    expect(sliderToGain(0.5)).toBeCloseTo(0.1, 6);
    expect(sliderToGain(0.01)).toBe(0);
    expect(sliderToGain(0)).toBe(0);
    expect(sliderToGain(Number.NaN)).toBe(0);
    expect(sliderToGain(7)).toBe(1);
    expect(sliderToGain(0.75) / sliderToGain(0.5)).toBeCloseTo(
      sliderToGain(0.5) / sliderToGain(0.25),
      6,
    );
    // Linear scaling would put 0.5 at 0.5; the decibel curve is far quieter.
    expect(sliderToGain(0.5)).toBeLessThan(0.2);
  });

  it("R-31.2: ramps the master, SFX, UI and music gains to the slider values; mute zeroes only the master", async () => {
    const r = await rig();
    r.mixer.setMix({ master: 0.75, music: 0.5, sfx: 0.25, muted: false });
    expect(r.ctx.master.gain.last).toBeCloseTo(sliderToGain(0.75), 9);
    expect(r.ctx.sfxBus.gain.last).toBeCloseTo(sliderToGain(0.25), 9);
    expect(r.ctx.uiBus.gain.last).toBeCloseTo(sliderToGain(0.25) * AUDIO_UI_BUS_GAIN, 9);
    expect(r.ctx.musicBus.gain.last).toBeCloseTo(sliderToGain(0.5) * AUDIO_MUSIC_BUS_GAIN, 9);
    r.mixer.setMix({ master: 0.75, music: 0.5, sfx: 0.25, muted: true });
    expect(r.ctx.master.gain.last).toBe(0);
    expect(r.ctx.sfxBus.gain.last).toBeCloseTo(sliderToGain(0.25), 9);
  });

  it("R-31.2: applies settings made before the unlock once the graph exists", async () => {
    const ctx = new FakeContext();
    const mixer = createMixer({
      createContext: () => ctx,
      loadFile: () => Promise.resolve(new ArrayBuffer(100)),
    });
    mixer.setMix({ master: 0.5, music: 0.5, sfx: 0.5, muted: false });
    mixer.unlock();
    expect(ctx.master.gain.last).toBeCloseTo(0.1, 6);
  });

  it("starts the sliders where the profile does (R-31.3 defaults are in range)", () => {
    for (const p of [AUDIO_DEFAULT_MASTER, AUDIO_DEFAULT_MUSIC, AUDIO_DEFAULT_SFX]) {
      expect(p).toBeGreaterThan(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });
});

describe("R-31.3 and R-31.4 routing and limiter", () => {
  it("R-31.3: routes each bus's cue through its bus, the master and the limiter to the output", async () => {
    const r = await rig();
    expect(r.mixer.play("hit_light")).toBe(true);
    expect(r.mixer.play("ui_click")).toBe(true);
    expect(r.mixer.play("stinger_victory")).toBe(true);
    expect(r.ctx.routeOf(r.ctx.sources[0]!)).toEqual([
      "source",
      "gain",
      "sfx",
      "master",
      "limiter",
      "destination",
    ]);
    expect(r.ctx.routeOf(r.ctx.sources[1]!)).toEqual([
      "source",
      "gain",
      "ui",
      "master",
      "limiter",
      "destination",
    ]);
    expect(r.ctx.routeOf(r.ctx.sources[2]!)).toEqual([
      "source",
      "gain",
      "music",
      "master",
      "limiter",
      "destination",
    ]);
  });

  it("R-31.3: puts a panner in the path of a positioned world sound only", async () => {
    const r = await rig();
    r.mixer.setListener(0, 0, 0, 1);
    r.mixer.play("hit_light", { x: 2, z: 2 });
    r.mixer.play("ui_click", { x: 2, z: 2 });
    r.tick(1);
    r.mixer.play("hit_light");
    expect(r.ctx.routeOf(r.ctx.sources[0]!)).toContain("panner");
    expect(r.ctx.routeOf(r.ctx.sources[1]!)).not.toContain("panner");
    expect(r.ctx.routeOf(r.ctx.sources[2]!)).not.toContain("panner");
  });

  it("R-31.4: sets the limiter from the rule values", async () => {
    const r = await rig();
    const c = r.ctx.compressor!;
    expect(c.threshold.value).toBe(AUDIO_LIMITER_THRESHOLD_DB);
    expect(c.knee.value).toBe(AUDIO_LIMITER_KNEE_DB);
    expect(c.ratio.value).toBe(AUDIO_LIMITER_RATIO);
    expect(c.attack.value).toBe(AUDIO_LIMITER_ATTACK_S);
    expect(c.release.value).toBe(AUDIO_LIMITER_RELEASE_S);
  });
});

describe("R-31.6 cooldowns and the per-bus rate", () => {
  it("R-31.6: drops a cue played inside its cooldown and admits it after", async () => {
    const r = await rig();
    const cd = cueDef("hit_light")!.cooldownS;
    expect(r.mixer.play("hit_light")).toBe(true);
    r.tick(cd / 2);
    expect(r.mixer.play("hit_light")).toBe(false);
    expect(r.mixer.admits("hit_light")).toBe(false);
    r.tick(cd);
    expect(r.mixer.admits("hit_light")).toBe(true);
    expect(r.mixer.play("hit_light")).toBe(true);
    expect(r.mixer.state().dropped.cooldown).toBe(1);
  });

  it("R-31.6: turns a storm of hits into at most AUDIO_RATE_PER_BUS_S sounds a second, then recovers", async () => {
    const r = await rig(10); // 10 ms files: voices never pile up, so only the rate limits
    const storm = ["hit_light", "hit_slash", "hit_projectile", "enemy_death", "cast_projectile"];
    let played = 0;
    for (let i = 0; i < 100; i += 1) {
      for (const cue of storm) if (r.mixer.play(cue)) played += 1;
      r.tick(0.01);
    }
    expect(played).toBe(AUDIO_RATE_PER_BUS_S);
    expect(r.mixer.state().dropped.rate).toBeGreaterThan(0);
    r.tick(1);
    expect(r.mixer.play("hit_light")).toBe(true);
  });

  it("R-31.6: does not count a never-steal cue against the rate (a boss telegraph stays audible)", async () => {
    const r = await rig(10);
    const storm = ["hit_light", "hit_slash", "hit_projectile", "enemy_death", "cast_projectile"];
    for (let i = 0; i < 30; i += 1) {
      for (const cue of storm) r.mixer.play(cue);
      r.tick(0.01);
    }
    expect(r.mixer.play("hit_light")).toBe(false);
    expect(r.mixer.play("boss_telegraph")).toBe(true);
  });

  it("R-31.6: rate-limits each bus on its own", async () => {
    const r = await rig(10);
    const storm = ["hit_light", "hit_slash", "hit_projectile", "enemy_death", "cast_projectile"];
    for (let i = 0; i < 40; i += 1) {
      for (const cue of storm) r.mixer.play(cue);
      r.tick(0.01);
    }
    expect(r.mixer.play("ui_click")).toBe(true);
  });
});

describe("R-31.5 voice caps and priority eviction", () => {
  it("R-31.5: caps a cue at its own voice count while its sounds last", async () => {
    const r = await rig(); // 10 s files
    const def = cueDef("hit_light")!;
    let ok = 0;
    for (let i = 0; i < 6; i += 1) {
      if (r.mixer.play("hit_light")) ok += 1;
      r.tick(def.cooldownS + 0.01);
    }
    expect(ok).toBe(def.maxVoices);
    expect(r.mixer.state().dropped.voices).toBe(6 - def.maxVoices);
    expect(r.mixer.state().voices).toBe(def.maxVoices);
  });

  it("R-31.5: frees a voice when its sound ends and disconnects its nodes", async () => {
    const r = await rig(500); // 0.5 s files
    r.mixer.play("ui_click");
    const source = r.ctx.sources[0]!;
    expect(r.mixer.state().voices).toBe(1);
    r.tick(5);
    expect(r.mixer.admits("ui_click")).toBe(true);
    expect(r.mixer.state().voices).toBe(0);
    expect(source.disconnected).toBe(true);
  });

  /** Fill the UI bus (cap 4) with the cues named, returning each one's source. */
  async function fillUi(cues: string[]) {
    const r = await rig();
    const sources = [];
    for (const cue of cues) {
      expect(r.mixer.play(cue), cue).toBe(true);
      sources.push(r.ctx.sources[r.ctx.sources.length - 1]!);
      r.tick(0.3);
    }
    return { r, sources };
  }

  it("R-31.5: on a full bus evicts the lowest-priority, oldest voice for a higher-priority play", async () => {
    const { r, sources } = await fillUi(["ui_hover", "ui_hover", "ui_confirm", "ui_confirm"]);
    expect(r.mixer.state().voices).toBe(4);
    expect(r.mixer.play("upgrade_chosen")).toBe(true);
    expect(sources[0]!.stopped).toBe(true);
    expect(sources[1]!.stopped).toBe(false);
    expect(sources[2]!.stopped).toBe(false);
    expect(sources[3]!.stopped).toBe(false);
    expect(r.mixer.state().voices).toBe(4);
  });

  it("R-31.5: lets an equal-priority play replace the oldest of its rank", async () => {
    const { r, sources } = await fillUi(["ui_hover", "ui_hover", "ui_click", "ui_click"]);
    expect(r.mixer.play("ui_tab")).toBe(true);
    expect(sources[0]!.stopped).toBe(true);
    expect(sources.slice(1).some((s) => s.stopped)).toBe(false);
  });

  it("R-31.5: drops a play that outranks no voice on a full bus", async () => {
    const { r } = await fillUi(["ui_confirm", "ui_confirm", "ui_error", "upgrade_chosen"]);
    expect(r.mixer.play("ui_hover")).toBe(false);
    expect(r.mixer.state().dropped["bus-full"]).toBe(1);
    expect(r.mixer.state().voices).toBe(4);
  });

  it("R-31.5: never evicts a never-steal voice, whatever the newcomer's priority", async () => {
    const r = await rig();
    expect(r.mixer.play("stinger_level_up")).toBe(true);
    r.tick(1.1);
    expect(r.mixer.play("stinger_victory")).toBe(true);
    r.tick(1.1);
    const before = r.ctx.sources.length;
    expect(r.mixer.play("stinger_defeat")).toBe(false);
    expect(r.ctx.sources).toHaveLength(before);
    expect(r.ctx.sources.some((s) => s.stopped)).toBe(false);
    expect(r.mixer.state().dropped["bus-full"]).toBe(1);
  });

  it("R-31.5: holds the SFX bus to its voice cap under a crowd of distinct cues", async () => {
    const r = await rig();
    const sfx = [
      "hit_light",
      "hit_slash",
      "hit_projectile",
      "hit_area",
      "hit_ultimate",
      "hit_slam",
      "hit_crit_ping",
      "enemy_death",
      "cast_slash",
      "cast_projectile",
      "cast_area",
      "cast_support",
      "dash",
      "jump",
      "land",
      "step",
      "xp_pickup",
      "essence_pickup",
      "loot_drop",
      "loot_pickup",
    ];
    for (let round = 0; round < 3; round += 1) {
      for (const cue of sfx) r.mixer.play(cue);
      r.tick(0.2);
    }
    expect(r.mixer.state().voices).toBeLessThanOrEqual(24);
  });
});

describe("R-31.7 variation", () => {
  it("R-31.7: never repeats a variant back to back and varies pitch and gain inside the rule ranges", async () => {
    const r = await rig(10);
    const def = cueDef("step")!;
    const seen: unknown[] = [];
    const rates: number[] = [];
    const gains: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      expect(r.mixer.play("step")).toBe(true);
      const source = r.ctx.sources[r.ctx.sources.length - 1]!;
      seen.push(source.buffer);
      rates.push(source.playbackRate.value);
      gains.push((source.connections[0] as { gain: { value: number } }).gain.value);
      r.tick(def.cooldownS + 0.01);
    }
    for (let i = 1; i < seen.length; i += 1) expect(seen[i]).not.toBe(seen[i - 1]);
    expect(new Set(seen).size).toBeGreaterThan(1);
    for (const rate of rates) {
      expect(rate).toBeGreaterThanOrEqual(def.pitchMin);
      expect(rate).toBeLessThanOrEqual(def.pitchMax);
    }
    expect(new Set(rates).size).toBeGreaterThan(5);
    for (const g of gains) {
      expect(g).toBeGreaterThanOrEqual(def.gain * (1 - AUDIO_GAIN_JITTER) - 1e-9);
      expect(g).toBeLessThanOrEqual(def.gain * (1 + AUDIO_GAIN_JITTER) + 1e-9);
    }
    expect(new Set(gains).size).toBeGreaterThan(5);
  });

  it("R-31.7: is repeatable: two mixers draw the same sequence from the private seeded stream", async () => {
    const run = async () => {
      const r = await rig(10);
      const out: number[] = [];
      for (let i = 0; i < 10; i += 1) {
        r.mixer.play("step");
        out.push(r.ctx.sources[r.ctx.sources.length - 1]!.playbackRate.value);
        r.tick(1);
      }
      return out;
    };
    expect(await run()).toEqual(await run());
  });
});

describe("R-31.8 distance and pan", () => {
  const gainOf = (r: Rig, i = -1) => {
    const s = r.ctx.sources.at(i)!;
    return (s.connections[0] as { gain: { value: number } }).gain.value;
  };
  const panOf = (r: Rig) => r.ctx.panners.at(-1)!.pan.value;

  it("R-31.8: plays a sound inside the reference distance at full level, centred straight ahead", async () => {
    const r = await rig();
    r.mixer.setListener(10, 10, 0, 1);
    expect(r.mixer.play("hit_light", { x: 10, z: 10 + AUDIO_REF_DIST_M })).toBe(true);
    const def = cueDef("hit_light")!;
    expect(gainOf(r)).toBeGreaterThanOrEqual(def.gain * (1 - AUDIO_GAIN_JITTER) - 1e-9);
    expect(panOf(r)).toBeCloseTo(0, 9);
  });

  it("R-31.8: attenuates linearly between the reference and the maximum distance", async () => {
    const r = await rig();
    r.mixer.setListener(0, 0, 0, 1);
    const mid = (AUDIO_REF_DIST_M + AUDIO_MAX_DIST_M) / 2;
    r.mixer.play("hit_light", { x: 0, z: mid });
    const def = cueDef("hit_light")!;
    expect(gainOf(r)).toBeLessThanOrEqual(def.gain * 0.5 * (1 + AUDIO_GAIN_JITTER) + 1e-9);
    expect(gainOf(r)).toBeGreaterThanOrEqual(def.gain * 0.5 * (1 - AUDIO_GAIN_JITTER) - 1e-9);
  });

  it("R-31.8: drops a sound at or beyond the maximum distance", async () => {
    const r = await rig();
    r.mixer.setListener(0, 0, 0, 1);
    expect(r.mixer.play("hit_light", { x: AUDIO_MAX_DIST_M, z: 0 })).toBe(false);
    expect(r.mixer.state().dropped.far).toBe(1);
    expect(r.mixer.state().voices).toBe(0);
  });

  it("R-31.8: pans by bearing off the camera's forward direction, right positive", async () => {
    const r = await rig(10);
    // Facing +z (forward (0, 1)): the listener's right is -x.
    r.mixer.setListener(0, 0, 0, 1);
    r.mixer.play("hit_light", { x: -5, z: 0 });
    expect(panOf(r)).toBeCloseTo(AUDIO_PAN_MAX, 9);
    r.tick(1);
    r.mixer.play("hit_light", { x: 5, z: 0 });
    expect(panOf(r)).toBeCloseTo(-AUDIO_PAN_MAX, 9);
    r.tick(1);
    // Turn to face +x: the right is now +z.
    r.mixer.setListener(0, 0, 1, 0);
    r.mixer.play("hit_light", { x: 0, z: 5 });
    expect(panOf(r)).toBeCloseTo(AUDIO_PAN_MAX, 9);
    r.tick(1);
    r.mixer.play("hit_light", { x: 0, z: -5 });
    expect(panOf(r)).toBeCloseTo(-AUDIO_PAN_MAX, 9);
  });

  it("R-31.8: ignores the position of a non-spatial cue", async () => {
    const r = await rig();
    r.mixer.setListener(0, 0, 0, 1);
    expect(r.mixer.play("ui_click", { x: 500, z: 500 })).toBe(true);
    expect(r.ctx.panners).toHaveLength(0);
  });
});

describe("R-31.9 pickup streak", () => {
  it("R-31.9: raises the pitch a semitone per quick pickup, caps it, and resets after a gap", async () => {
    const r = await rig(10);
    const def = cueDef("xp_pickup")!;
    const rate = () => r.ctx.sources.at(-1)!.playbackRate.value;
    const step = (n: number) => Math.pow(2, (n * AUDIO_STREAK_STEP_SEMITONES) / 12);
    for (let n = 0; n <= AUDIO_STREAK_MAX_STEPS + 3; n += 1) {
      expect(r.mixer.play("xp_pickup"), `pickup ${n}`).toBe(true);
      const steps = Math.min(n, AUDIO_STREAK_MAX_STEPS);
      expect(rate()).toBeGreaterThanOrEqual(def.pitchMin * step(steps) - 1e-9);
      expect(rate()).toBeLessThanOrEqual(def.pitchMax * step(steps) + 1e-9);
      r.tick(def.cooldownS + 0.01);
    }
    r.tick(AUDIO_STREAK_WINDOW_S + 0.1);
    r.mixer.play("xp_pickup");
    expect(rate()).toBeLessThanOrEqual(def.pitchMax + 1e-9);
  });

  it("R-31.9: leaves a cue without the streak flag at its own pitch range", async () => {
    const r = await rig(10);
    const def = cueDef("hit_light")!;
    for (let i = 0; i < 8; i += 1) {
      r.mixer.play("hit_light");
      expect(r.ctx.sources.at(-1)!.playbackRate.value).toBeLessThanOrEqual(def.pitchMax);
      r.tick(def.cooldownS + 0.01);
    }
  });
});

describe("R-31.10 pause and hidden tab", () => {
  it("R-31.10: silences the world's SFX and ducks the music on pause, leaving the UI bus alone, and restores them", async () => {
    const r = await rig();
    r.mixer.setMix({ master: 1, music: 1, sfx: 1, muted: false });
    const ui = r.ctx.uiBus.gain.last;
    r.mixer.setPaused(true);
    expect(r.ctx.sfxBus.gain.last).toBe(0);
    expect(r.ctx.musicBus.gain.last).toBeCloseTo(AUDIO_MUSIC_BUS_GAIN * AUDIO_PAUSE_MUSIC_GAIN, 9);
    expect(r.ctx.uiBus.gain.last).toBe(ui);
    expect(r.ctx.state).toBe("running");
    expect(r.mixer.play("ui_click")).toBe(true);
    r.mixer.setPaused(false);
    expect(r.ctx.sfxBus.gain.last).toBe(1);
    expect(r.ctx.musicBus.gain.last).toBeCloseTo(AUDIO_MUSIC_BUS_GAIN, 9);
  });

  it("R-31.10: suspends the context while the tab is hidden, drops plays then, and resumes when it shows", async () => {
    const r = await rig();
    r.mixer.setHidden(true);
    expect(r.ctx.suspends).toBe(1);
    expect(r.mixer.state().running).toBe(false);
    expect(r.mixer.play("ui_click")).toBe(false);
    r.mixer.unlock(); // a gesture while hidden does not resume
    expect(r.ctx.state).toBe("suspended");
    r.mixer.setHidden(false);
    expect(r.ctx.state).toBe("running");
    expect(r.mixer.state().running).toBe(true);
    expect(r.mixer.play("ui_click")).toBe(true);
  });
});

describe("R-31.13 preload", () => {
  it("R-31.13: fetches every registry file once, at most AUDIO_PRELOAD_CONCURRENCY at a time", async () => {
    const ctx = new FakeContext();
    let inFlight = 0;
    let peak = 0;
    const requested: string[] = [];
    const mixer = createMixer({
      createContext: () => ctx,
      loadFile: async (path) => {
        requested.push(path);
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await Promise.resolve();
        await Promise.resolve();
        inFlight -= 1;
        return new ArrayBuffer(100);
      },
    });
    mixer.unlock();
    await mixer.loaded();
    expect([...requested].sort()).toEqual([...allCueFiles()].sort());
    expect(peak).toBeLessThanOrEqual(AUDIO_PRELOAD_CONCURRENCY);
    expect(peak).toBeGreaterThan(1);
    expect(mixer.state().loaded).toBe(allCueFiles().length);
  });

  it("R-31.13: silences only the cue whose file failed", async () => {
    const ctx = new FakeContext();
    const mixer = createMixer({
      createContext: () => ctx,
      loadFile: (path) =>
        path.startsWith("ui/click_")
          ? Promise.reject(new Error("x"))
          : Promise.resolve(new ArrayBuffer(100)),
    });
    mixer.unlock();
    await mixer.loaded();
    expect(mixer.play("ui_click")).toBe(false);
    expect(mixer.play("ui_back")).toBe(true);
  });
});
