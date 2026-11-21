import { test, expect, type Page } from "@playwright/test";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";
import { allCueFiles, CUE_DEFS, cueDef, EVENT_BINDINGS } from "@/services/audio";
import { encodeWav, renderSynth, SYNTH_PATHS } from "@/services/audio/synth";

/**
 * `[P1-audio]` — sound reaches the browser's audio engine (`DECISIONS.md` D-540, `R-31.1`,
 * `R-31.13`, `R-31.15`, `R-31.16`).
 *
 * It runs in the `production` project against the built bundle. The shipped page publishes no
 * test API (`DECISIONS.md` D-11), so an init script observes the real WebAudio calls from
 * outside: it subclasses `AudioContext` to keep every context, wraps `fetch` and
 * `decodeAudioData` so each decoded buffer is known by the file it came from, and wraps
 * `AudioBufferSourceNode.start` to log which file each started voice plays; a synthesized
 * sound (`R-31.17`), which is never fetched, is known by the hash of its WAV bytes. A voice is
 * therefore evidence that a cue fired and its file loaded, decoded and reached the output
 * graph, not merely that a counter moved.
 *
 * Nobody listens: this shows the cues fire, not that the mix sounds right.
 *
 * Controls: before the first gesture no context exists (so "running after a click" is not
 * a context that was always there); with `AudioContext` removed the game still runs, silently.
 *
 * The grep tag `@P1-audio` selects this file.
 */

interface Probe {
  contexts: Array<{ state: string }>;
  /** The file of each voice started, in order (`impact/…`, `ui/…`). */
  started: string[];
  /** The synth path each unfetched buffer was known as, in decode order. */
  synthDecoded: string[];
  /** Decoded buffers that were neither fetched nor a known synth path. */
  unknownDecodes: number;
}

/** FNV-1a of a synth path's WAV bytes, as the loader produces them (`R-31.17`), to its path. */
function synthHashes(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const path of SYNTH_PATHS) {
    const bytes = new Uint8Array(encodeWav(renderSynth(path)));
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i += 1) h = Math.imul(h ^ bytes[i]!, 0x01000193);
    out[(h >>> 0).toString(16)] = path;
  }
  return out;
}

function installAudioProbe(synthByHash: Record<string, string>): void {
  const probe: Probe = { contexts: [], started: [], synthDecoded: [], unknownDecodes: 0 };
  (window as unknown as { __audioProbe: Probe }).__audioProbe = probe;
  const Real = window.AudioContext;
  class Spy extends Real {
    constructor(options?: AudioContextOptions) {
      super(options);
      probe.contexts.push(this);
    }
  }
  window.AudioContext = Spy;

  const bufferUrl = new WeakMap<object, string>();
  const decodedUrl = new WeakMap<object, string>();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await realFetch(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const realArrayBuffer = response.arrayBuffer.bind(response);
    response.arrayBuffer = async () => {
      const bytes = await realArrayBuffer();
      bufferUrl.set(bytes, url);
      return bytes;
    };
    return response;
  };
  const realDecode = BaseAudioContext.prototype.decodeAudioData as (
    this: BaseAudioContext,
    data: ArrayBuffer,
  ) => Promise<AudioBuffer>;
  BaseAudioContext.prototype.decodeAudioData = async function decode(
    this: BaseAudioContext,
    data: ArrayBuffer,
  ): Promise<AudioBuffer> {
    // A synthesized sound is never fetched: it is known by the hash of its WAV bytes, taken
    // before the decode detaches them.
    let url = bufferUrl.get(data);
    if (url === undefined) {
      const bytes = new Uint8Array(data);
      let h = 0x811c9dc5;
      for (let i = 0; i < bytes.length; i += 1) h = Math.imul(h ^ bytes[i]!, 0x01000193);
      url = synthByHash[(h >>> 0).toString(16)];
      if (url === undefined) probe.unknownDecodes += 1;
      else probe.synthDecoded.push(url);
    }
    const decoded = await realDecode.call(this, data);
    if (url !== undefined) decodedUrl.set(decoded, url);
    return decoded;
  } as typeof BaseAudioContext.prototype.decodeAudioData;
  const realStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function start(
    this: AudioBufferSourceNode,
    ...args: [number?, number?, number?]
  ): void {
    const url = this.buffer === null ? undefined : decodedUrl.get(this.buffer);
    if (url !== undefined)
      probe.started.push(
        url.startsWith("synth:")
          ? url
          : url.slice(url.indexOf("assets/audio/") + "assets/audio/".length),
      );
    realStart.apply(this, args);
  };
}

async function probeState(page: Page): Promise<Probe> {
  return page.evaluate(() => {
    const p = (window as unknown as { __audioProbe: Probe }).__audioProbe;
    return {
      contexts: p.contexts.map((c) => ({ state: c.state })),
      started: [...p.started],
      synthDecoded: [...p.synthDecoded],
      unknownDecodes: p.unknownDecodes,
    };
  });
}

const filesOf = (...cues: string[]): Set<string> =>
  new Set(cues.flatMap((id) => [...cueDef(id)!.files]));

// The cues an enemy hit can play (`R-31.12`), less the crit ping: the ping only layers over a
// hit's own cue, so hearing it says nothing about which cue the hit chose.
const ENEMY_HIT_CUES = EVENT_BINDINGS.DamageDealt!.cues.filter(
  (cue) => cue !== "player_hurt" && cue !== "hit_crit_ping",
);
const OTHER_FILES = filesOf(
  ...CUE_DEFS.map((def) => def.id).filter((id) => !ENEMY_HIT_CUES.includes(id)),
);
// A file another cue also plays is left out (`hit_earth` shares `cast_area`'s, `hit_slam`
// shares `boss_impact`'s), so a voice of one of these files is a hit and nothing else.
const HIT_FILES = new Set([...filesOf(...ENEMY_HIT_CUES)].filter((f) => !OTHER_FILES.has(f)));
const SYNTH_HIT_FILES = new Set([...HIT_FILES].filter((f) => f.startsWith("synth:")));
const SYNTH_CUE_FILES = allCueFiles()
  .filter((f) => f.startsWith("synth:"))
  .sort();
const KILL_FILES = filesOf("enemy_death");
const CLICK_FILES = filesOf("ui_click", "ui_confirm", "ui_back", "ui_tab", "ui_hover");

const heard = (started: string[], files: Set<string>): boolean => started.some((f) => files.has(f));

test.describe("[P1-audio] sound, production build", () => {
  test("@P1-audio the cue sets this spec reads are distinct, so a hit is not mistaken for a kill or a click", () => {
    expect(KILL_FILES.size).toBeGreaterThan(0);
    for (const file of KILL_FILES) expect(HIT_FILES.has(file) || CLICK_FILES.has(file)).toBe(false);
    for (const file of HIT_FILES) expect(CLICK_FILES.has(file)).toBe(false);
    // No file of a hit is one any other binding plays.
    for (const [kind, binding] of Object.entries(EVENT_BINDINGS)) {
      if (kind === "DamageDealt") continue;
      for (const file of filesOf(...binding!.cues)) expect(HIT_FILES.has(file), file).toBe(false);
    }
    expect(SYNTH_HIT_FILES.size).toBeGreaterThan(0);
    expect(SYNTH_CUE_FILES).toEqual([...SYNTH_PATHS].sort());
    expect(Object.keys(synthHashes())).toHaveLength(SYNTH_PATHS.length);
    expect(CUE_DEFS.length).toBeGreaterThan(20);
    expect(allCueFiles().length).toBeGreaterThan(40);
  });

  test("@P1-audio the context starts on the first gesture, then a UI click, a hit and a kill all sound", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const diagnostics = collectErrors(page);
    await page.addInitScript(installAudioProbe, synthHashes());
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });

    // Control: no gesture yet, so no context and no voice.
    await page.waitForTimeout(500);
    expect(await probeState(page)).toEqual({
      contexts: [],
      started: [],
      synthDecoded: [],
      unknownDecodes: 0,
    });

    // Open the hub (the click is the gesture) and begin a run.
    await beginRun(page);
    const afterClick = await probeState(page);
    expect(afterClick.contexts, "one context, made by the gesture").toHaveLength(1);
    expect(afterClick.contexts[0]!.state).toBe("running");
    expect(heard(afterClick.started, CLICK_FILES), "a menu click sounded").toBe(true);

    // Play: circle among the enemies until a hit and a kill have both sounded.
    await page.locator("[data-game-host]").focus();
    const keys = ["KeyW", "KeyD", "KeyS", "KeyA"] as const;
    const started = Date.now();
    let state = await probeState(page);
    for (let leg = 0; Date.now() - started < 150_000; leg += 1) {
      if (heard(state.started, SYNTH_HIT_FILES) && heard(state.started, KILL_FILES)) break;
      const key = keys[leg % keys.length]!;
      await page.keyboard.down(key);
      await page.waitForTimeout(900);
      await page.keyboard.up(key);
      const skip = page.getByTestId("level-up-skip");
      if (await skip.isVisible()) await skip.click();
      state = await probeState(page);
    }
    expect(heard(state.started, HIT_FILES), "an enemy hit sounded").toBe(true);
    expect(heard(state.started, SYNTH_HIT_FILES), "a synthesized hit voice started").toBe(true);
    // Every buffer that was not fetched was known as one of the cue table's synth paths.
    expect(state.unknownDecodes, "decoded buffers with no file").toBe(0);
    expect([...state.synthDecoded].sort(), "every synth path decoded once").toEqual(
      SYNTH_CUE_FILES,
    );
    expect(heard(state.started, KILL_FILES), "an enemy death sounded").toBe(true);
    expect(state.contexts[0]!.state).toBe("running");
    assertNoErrors(diagnostics);
  });

  test("@P1-audio without AudioContext the game still starts a run, silently", async ({ page }) => {
    test.setTimeout(150_000);
    const diagnostics = collectErrors(page);
    await page.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>)["AudioContext"];
      delete (window as unknown as Record<string, unknown>)["webkitAudioContext"];
    });
    await page.goto("/");
    await beginRun(page);
    await page.locator("[data-game-host]").focus();
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(1500);
    await page.keyboard.up("KeyW");
    await expect(page.getByTestId("hud")).toBeVisible();
    assertNoErrors(diagnostics);
  });
});
