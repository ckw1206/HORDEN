import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cueDef, FORGE_CUES, type ForgeResult } from "@/services/audio";
import { encodeWav, renderSynth, SYNTH_PATHS } from "@/services/audio/synth";
import { upgradeOutcomeOf, upgradeRoll } from "@/services/save/inventory";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { openCamp } from "./p2-flow";

/**
 * `@P4-gear` — upgrade risk in the Armory, in a real browser (`08` §16.2; R-23.24 odds, R-23.25
 * upgrade luck, R-23.26 broken, R-23.27 repair).
 *
 * The profile is seeded through the product's own save service: one Ultimate pair of gloves at
 * +5 whose next attempt count R-23.25 rolls a break, one Mending Sigil, and the gold and
 * materials for one attempt. In the Armory the card shows the +5 odds; the attempt breaks the
 * item, the card labels it broken and disables Upgrade; Repair spends the sigil and clears it.
 * The saved item is read back from IndexedDB. Captures: `artifacts/browser/P4-upgrade-broken.png`
 * and `artifacts/browser/P4-upgrade-repaired.png`; `artifacts/browser/P4-upgrade-risk.json`.
 *
 * Forge cues (R-31.19): as in `p1-audio.spec.ts`, an init script wraps `fetch`,
 * `decodeAudioData` and `AudioBufferSourceNode.start` so each started voice is known by its file
 * (a synth sound by the hash of its WAV bytes). The break, the repair and, in a second test, a
 * success must each start a voice of their own cue's files. Nobody listens.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");
const UID = 1;
const LEVEL = 5;

/** The first attempt count whose attempt from +5 breaks the item (R-23.25), found in Node. */
function breakingAttempts(): number {
  for (let attempts = 0; ; attempts += 1) {
    if (upgradeOutcomeOf(LEVEL, upgradeRoll(UID, attempts)) === "break") return attempts;
  }
}

interface AudioProbe {
  /** Every file decoded (`ui/…` or `synth:…`), in order. */
  decoded: string[];
  /** The file of each voice started, in order. */
  started: string[];
}

/** FNV-1a of each synth path's WAV bytes, as the loader renders them (R-31.17), to its path. */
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
  const probe: AudioProbe = { decoded: [], started: [] };
  (window as unknown as { __audioProbe: AudioProbe }).__audioProbe = probe;
  const bufferUrl = new WeakMap<object, string>();
  const decodedUrl = new WeakMap<object, string>();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await realFetch(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const marker = url.indexOf("assets/audio/");
    if (marker < 0) return response;
    const realArrayBuffer = response.arrayBuffer.bind(response);
    response.arrayBuffer = async () => {
      const bytes = await realArrayBuffer();
      bufferUrl.set(bytes, url.slice(marker + "assets/audio/".length));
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
    let file = bufferUrl.get(data);
    if (file === undefined) {
      const bytes = new Uint8Array(data);
      let h = 0x811c9dc5;
      for (let i = 0; i < bytes.length; i += 1) h = Math.imul(h ^ bytes[i]!, 0x01000193);
      file = synthByHash[(h >>> 0).toString(16)];
    }
    const decoded = await realDecode.call(this, data);
    if (file !== undefined) {
      decodedUrl.set(decoded, file);
      probe.decoded.push(file);
    }
    return decoded;
  } as typeof BaseAudioContext.prototype.decodeAudioData;
  const realStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function start(
    this: AudioBufferSourceNode,
    ...args: [number?, number?, number?]
  ): void {
    const file = this.buffer === null ? undefined : decodedUrl.get(this.buffer);
    if (file !== undefined) probe.started.push(file);
    realStart.apply(this, args);
  };
}

async function audioProbe(page: Page): Promise<AudioProbe> {
  return page.evaluate(() => {
    const p = (window as unknown as { __audioProbe: AudioProbe }).__audioProbe;
    return { decoded: [...p.decoded], started: [...p.started] };
  });
}

const forgeFiles = (result: ForgeResult): readonly string[] => cueDef(FORGE_CUES[result])!.files;

/** Wait until every file of the forge cues is decoded, so a play is not dropped as unloaded (R-31.13). */
async function awaitForgeLoaded(page: Page): Promise<void> {
  const all = (Object.keys(FORGE_CUES) as ForgeResult[]).flatMap(forgeFiles);
  await expect
    .poll(
      async () => {
        const { decoded } = await audioProbe(page);
        return all.filter((f) => !decoded.includes(f));
      },
      { timeout: 60_000 },
    )
    .toEqual([]);
}

/** The voices started since `from` that play one of `result`'s cue files. */
async function forgeVoices(page: Page, result: ForgeResult, from: number): Promise<string[]> {
  const files = forgeFiles(result);
  return (await audioProbe(page)).started.slice(from).filter((f) => files.includes(f));
}

/** The first attempt count whose attempt from +5 succeeds (R-23.25), found in Node. */
function succeedingAttempts(): number {
  for (let attempts = 0; ; attempts += 1) {
    if (upgradeOutcomeOf(LEVEL, upgradeRoll(UID, attempts)) === "success") return attempts;
  }
}

interface SeedDoc {
  currency: { goldBalance: number };
  inventory: {
    items: unknown[];
    nextItemUid: number;
    materials: { ember_shard: number; aether_core: number };
    mendingSigils: number;
  };
}

async function seedProfile(page: Page, attempts: number): Promise<void> {
  await page.evaluate(
    async (seed) => {
      const url = "/src/services/save/index.ts";
      const mod = (await import(/* @vite-ignore */ url)) as {
        SaveService: new () => {
          load(): Promise<{ doc: SeedDoc }>;
          saveProfile(doc: unknown): Promise<void>;
        };
      };
      const service = new mod.SaveService();
      const { doc } = await service.load();
      doc.currency.goldBalance = 5000;
      doc.inventory.items = [
        {
          uid: seed.uid,
          baseId: "wildgrip_gloves",
          rarity: "ultimate",
          upgradeLevel: seed.level,
          affixes: [
            { affixId: "honed", q: 0.9 },
            { affixId: "fierce", q: 1 },
            { affixId: "sweeping", q: 0.85 },
          ],
          spent: { ember_shard: 0, aether_core: 0, gold: 0 },
          rerolls: 0,
          attempts: seed.attempts,
          broken: false,
        },
      ];
      doc.inventory.nextItemUid = seed.uid + 1;
      doc.inventory.materials = { ember_shard: 100, aether_core: 10 };
      doc.inventory.mendingSigils = 1;
      await service.saveProfile(doc);
    },
    { uid: UID, level: LEVEL, attempts },
  );
}

/** The stored item and sigil count, read from IndexedDB (`horden-save`). */
async function storedItem(page: Page): Promise<{
  item: { upgradeLevel: number; attempts: number; broken: boolean };
  mendingSigils: number;
}> {
  return page.evaluate(
    () =>
      new Promise((settled, failed) => {
        const request = indexedDB.open("horden-save", 1);
        request.addEventListener("error", () => failed(new Error("could not open horden-save")));
        request.addEventListener("success", () => {
          const db = request.result;
          const get = db.transaction("profile", "readonly").objectStore("profile").get("local");
          get.addEventListener("success", () => {
            db.close();
            const raw = get.result as unknown;
            const envelope = (typeof raw === "string" ? JSON.parse(raw) : raw) as {
              payload: {
                inventory: {
                  items: { upgradeLevel: number; attempts: number; broken: boolean }[];
                  mendingSigils: number;
                };
              };
            };
            const { items, mendingSigils } = envelope.payload.inventory;
            const first = items[0]!;
            settled({
              item: {
                upgradeLevel: first.upgradeLevel,
                attempts: first.attempts,
                broken: first.broken,
              },
              mendingSigils,
            });
          });
          get.addEventListener("error", () => failed(new Error("could not read the profile")));
        });
      }),
  ) as never;
}

test.describe("@P4-gear upgrade risk", () => {
  test.use({ viewport: { width: 1280, height: 720 } });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(installAudioProbe, synthHashes());
  });

  test("R-31.19: the forge cues the probe reads are distinct, so a break is not mistaken for a success", () => {
    const results = Object.keys(FORGE_CUES) as ForgeResult[];
    const files = results.flatMap(forgeFiles);
    expect(results).toHaveLength(5);
    expect(new Set(files).size).toBe(files.length);
    expect(Object.keys(synthHashes())).toHaveLength(SYNTH_PATHS.length);
  });

  test("an attempt from +5 can break an item, the card says so, and a Mending Sigil repairs it", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    const attempts = breakingAttempts();
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seedProfile(page, attempts);
    await openCamp(page);
    await page.getByTestId("tab-armory").click();
    await expect(page.getByTestId("armory")).toBeVisible();
    await expect(page.getByTestId("armory-sigils")).toContainText("1");
    await page.getByTestId("armory-tab-apparel").click();
    await page.getByTestId(`armory-item-${UID}`).click();
    await awaitForgeLoaded(page);

    // R-23.24: the next attempt's odds from +5.
    await expect(page.getByTestId("armory-odds")).toHaveText(
      "Next attempt: Success 75% · No change 22% · Back to +0 2% · Break 1%",
    );
    await expect(page.getByTestId("armory-card-broken")).toHaveCount(0);
    await expect(page.getByTestId("armory-repair")).toHaveCount(0);

    // R-23.25, R-23.26: this attempt count breaks the item; it stays +5, labelled and locked.
    const beforeBreak = (await audioProbe(page)).started.length;
    await page.getByTestId("armory-upgrade").click();
    await expect(page.getByTestId("armory-toast")).toHaveText(/^✕ .*broke at \+5/);
    // R-31.19: the break sounds its own cue, once, and no success or repair cue.
    await expect.poll(() => forgeVoices(page, "break", beforeBreak)).toHaveLength(1);
    expect(await forgeVoices(page, "success", beforeBreak)).toEqual([]);
    expect(await forgeVoices(page, "repair", beforeBreak)).toEqual([]);
    await expect(page.getByTestId("armory-card-broken")).toHaveText("Broken");
    await expect(page.getByTestId("armory-broken-text")).toBeVisible();
    await expect(page.getByTestId("armory-upgrade")).toBeDisabled();
    await expect(page.getByTestId("armory-upgrade-reason")).toHaveText(
      "Repair it before upgrading",
    );
    await expect(page.getByTestId("armory-repair-amount")).toHaveText("1 Mending Sigil · 1 held");
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-upgrade-broken.png") });
    const broken = await storedItem(page);
    expect(broken).toEqual({
      item: { upgradeLevel: LEVEL, attempts: attempts + 1, broken: true },
      mendingSigils: 1,
    });

    // R-23.27: Repair spends the sigil and clears the state.
    const beforeRepair = (await audioProbe(page)).started.length;
    await page.getByTestId("armory-repair").click();
    await expect(page.getByTestId("armory-toast")).toHaveText(/^✓ .*Repaired/);
    // R-31.19: the repair sounds its own cue, once.
    await expect.poll(() => forgeVoices(page, "repair", beforeRepair)).toHaveLength(1);
    expect(await forgeVoices(page, "break", beforeRepair)).toEqual([]);
    await expect(page.getByTestId("armory-card-broken")).toHaveCount(0);
    await expect(page.getByTestId("armory-repair")).toHaveCount(0);
    await expect(page.getByTestId("armory-sigils")).toContainText("0");
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-upgrade-repaired.png") });
    expect(statSync(resolve(ARTIFACTS, "P4-upgrade-repaired.png")).size).toBeGreaterThan(0);
    const repaired = await storedItem(page);
    expect(repaired).toEqual({
      item: { upgradeLevel: LEVEL, attempts: attempts + 1, broken: false },
      mendingSigils: 0,
    });
    writeFileSync(
      resolve(ARTIFACTS, "P4-upgrade-risk.json"),
      `${JSON.stringify({ attempts, broken, repaired }, null, 2)}\n`,
      "utf8",
    );
    assertNoErrors(errors);
  });

  test("R-31.19: a successful attempt from +5 sounds the success cue, not a failure cue", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seedProfile(page, succeedingAttempts());
    await openCamp(page);
    await page.getByTestId("tab-armory").click();
    await expect(page.getByTestId("armory")).toBeVisible();
    await page.getByTestId("armory-tab-apparel").click();
    await page.getByTestId(`armory-item-${UID}`).click();
    await awaitForgeLoaded(page);

    const before = (await audioProbe(page)).started.length;
    await page.getByTestId("armory-upgrade").click();
    await expect(page.getByTestId("armory-toast")).toHaveText(/^✓ .*is now \+6/);
    await expect.poll(() => forgeVoices(page, "success", before)).toHaveLength(1);
    for (const failure of ["fail", "reset", "break"] as const) {
      expect(await forgeVoices(page, failure, before), failure).toEqual([]);
    }
    assertNoErrors(errors);
  });
});
