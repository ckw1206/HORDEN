import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AUDIO_DEFAULT_MASTER,
  AUDIO_DEFAULT_MUSIC,
  AUDIO_DEFAULT_SFX,
} from "@/core/contracts/audio";
import {
  BLOOM_SETTING_DEFAULT,
  CAM_DISTANCE_SCALE_CHOICES,
  CAM_DISTANCE_SCALE_DEFAULT,
  DAMAGE_NUMBERS_DEFAULT,
  SHAKE_INTENSITY_CHOICES,
  SHAKE_INTENSITY_DEFAULT,
} from "@/core/contracts";
import { collectErrors, assertNoErrors, type PageDiagnostics } from "./m0-canvas.assert";
import { decodePngStats, type PngStats } from "./png-decode";

/**
 * `[M8]` — the save/reload browser gate (`14-testing.md` §8's reload scenario
 * verbatim, §15.5's M8 row).
 *
 * **What runs here.** The real `SaveService` on the real Chromium IndexedDB,
 * behind the dev-gated save lab (`src/app/dev/save-lab.ts`, reached with
 * `/?save=1`), settling a run produced by the **real simulation** —
 * `createSim` + 600 ticks + `R-11.11(c)`'s manual exit → the frozen `RunResult`
 * the registered `RunTerminationSystem` builds. No payload is synthesised in
 * this file: every expected number below was measured headlessly first, by
 * `src/app/dev/save-lab-run.test.ts` (`pnpm exec vitest run src/app/dev`), and is pinned here
 * so a sim change breaks this gate rather than being absorbed by it.
 *
 * **§8's scenario, step for step.** Settle a short run → record `saved()` →
 * `page.reload()` → wait for boot → `saved()` deep-equals the recorded value
 * field-for-field on Essence, unlocks, permanent-upgrade levels and statistics
 * (R-15.1) → no double-credit (R-15.4, R-18.8) → exactly one durable write per
 * discrete event (R-18.8) → zero console errors during reload. §15.5's PASS
 * line is "the before/after JSON deep-equals on every field **and** both PNGs
 * exist"; FAIL is "any field mismatch, a doubled credit, or a second write for
 * one event".
 *
 * **Two write-accounting instruments, deliberately independent.** The lab
 * reports the write-port calls it made and the lane-D events it observed
 * (`window.__horden.writes()`, the accounting half of `14` §8's test API — kept
 * out of `saved()` because §15.5 deep-equals the whole `saved()` document and a
 * per-session counter legitimately differs across a reload). Independently,
 * this spec installs a journal at the **IndexedDB boundary** before the app
 * boots (`installIdbJournal`, wrapping `IDBObjectStore.prototype.put/add/delete`
 * and `IDBDatabase.prototype.transaction`), so "exactly one durable write" is
 * counted where the bytes are actually committed and not by the code being
 * tested. The two must agree; where they do not, the journal wins, and the
 * assertions say so.
 *
 * **The store is SEEDED before the page boots.** A gate
 * whose before/after comparison runs on a store nobody ever wrote compares one set of
 * F1-fresh defaults against the same defaults, and a load defect that DROPPED a group
 * and re-defaulted it — §7.4's repair shape — would deep-equal and pass. So
 * {@link seedDurableProfileFixture} writes a REAL serialized profile record into the
 * store while the page is still the bare `/` route, before the lab's `SaveService`
 * exists, and the lab then boots against it. The record is the shape
 * `save-service.ts`'s `composeWriteText` produces : the envelope built
 * IN THE PAGE by the service's own `constructEnvelope` + `canonicalPayload` +
 * `fnv1a64Hex` at the current `SAVE_VERSION` (`migrations/index.ts`, so no chain
 * step runs and nothing is rewritten), committed by two raw IndexedDB `put`s at
 * `SAVE_LOCAL_KEY` in ONE fixture transaction over the real
 * `profile`+`profile_backup`+`settings`+`settings_backup` store set
 * (`idb.ts`, `save-service.ts`). The `settings` record is part of the
 * fixture because D6 is a
 * SEPARATE record (`12-save.md` §2.6), so it cannot ride the
 * profile payload — and its envelope is built exactly as `composeWriteText` writes a
 * settings-kind record, with the `domainSchemas` map that kind invents, the empty one.
 * Both puts are awaited a full navigation before the
 * lab boots, on the FIRST page's journal instance (init scripts re-run per
 * navigation), so NEITHER fixture write is inside any write-accounting bound the gate
 * reads.
 *
 * **That fixture is a §6 test fixture —
 * not player content, and not a claim that any of these numbers were earned.** It
 * carries `essenceBalance 250`, meta levels `3/2/1/4/2`, a second owned creature id,
 * `progress.stages` with two `completed: false` entries — the second carrying the
 * optional `firstCompletedAt` stamp (NO `completed: true`
 * entry, because §5.4's `stagesCompleted` row recomputes D4's counter from the set,
 * `12-save.md` §2.5/§5.4, and the account-lane expectations below freeze that counter
 * at its fixture value) — and `statistics` at its rulebook values EXCEPT
 * `creaturesUnlocked: 2` (forced by `12-save.md` §5.4's
 * creaturesUnlocked row, `creaturesUnlocked == unlocks.ownedCreatureIds.length` — a fixture
 * that disagreed with it would be REPAIRED, and a repaired load writes back, which
 * would break this gate's own zero-writes-at-boot control) and `lastSettledRunId: 0`
 * ("0 = no run settled yet", `12-save.md` §5.1's `lastSettledRunId` sketch line; the field's grammar is `u32`
 * (`validate.ts`) so `null` is out-of-grammar and would be repaired to 0 —
 * 0 is the legal spelling of "nothing settled"). The settings record it also seeds
 * carries `{camSensitivity: 1.5, difficulty: "hard", reduceMotion: true, locale: "zh-Hant-TW",
 * highContrastHud: true}` — every
 * field off its §2.6 default and every value inside the §2.6 grammar as
 * `validate.ts` enforces it. Every account-lane expectation below
 * (`totalRuns` 0→1→2, playtime, `lastSettledRunId` = SEED_A/SEED_B) therefore holds
 * exactly as it did before the fixture existed.
 *
 * **Which of §15.5's four named groups discriminate now, and which do not — stated,
 * not implied.** Measured against the F1-fresh defaults of `defaults.ts` (essence
 * `0`) (levels all `0`) (`[STARTER_CREATURE_ID]` = `["emberling"]`,
 * `unlocks.ts`):
 *
 * - `currency.essenceBalance` — **discriminates** (250 ≠ 0). Each banked lab run
 *   credits the `R-9.3` Essence its kills earned ({@link labKillEssenceInPage}),
 *   so what must survive the reload is the fixture's 250 plus
 *   run a's Essence; a load that dropped D1 reads 0 and fails on both the
 *   exact-value assert and the explicit `not.toBe(fresh default)`.
 * - `metaUpgrades.levels` — **discriminates** (3/2/1/4/2 ≠ all-zero). Every level is
 *   inside R-15.5's `0 … META_UPGRADE_LEVEL_MAX` (`validate.ts`), so the
 *   grammar accepts it unchanged and no repair fires.
 * - `unlocks.ownedCreatureIds` — **discriminates at THIS revision, for a reason a
 *   later reader must re-check if the lab changes** (`["emberling",
 *   "m8-fixture-second-creature"]` ≠ `["emberling"]`). `validate.ts` accepts
 *   any non-empty string id and only sorts/dedupes/re-adds the starter, and the §6.6.3
 *   registry-id pass — which WOULD drop an id the running registry cannot resolve
 *   (`save-service.ts`) — is the identity function here because this lab
 *   wires no resolver (`save-lab.ts` passes `SaveService` a `log` and nothing
 *   else; `save-service.ts` `this.resolver = options.resolver`). The second id
 *   sorts AFTER `emberling` in UTF-16 order on purpose, so the §5.4 sort/dedupe repair
 *   does not fire either. **Wire a resolver into this lab and the fixture stops being
 *   loadable unchanged** — the boot-class assert (`loaded`, not `repaired`) fails
 *   loudly rather than letting unlocks silently revert to the default.
 * - `statistics` — **discriminates from BOTH the fixture and the fold**: the seed
 *   already differs from the fresh default at capture via `creaturesUnlocked: 2`
 *   (forced by the derivation above, against `1`), and the convert then moves the
 *   group off it again (`totalRuns` 1, `bestRunScore` the run's `RUN_SCORE`, playtime …), so a
 *   dropped-and-re-defaulted D4 is caught by the same deep-equal on both halves.
 * - `progress` — **discriminates** (the two-entry `stages` map ≠ the
 *   fresh `{ stages: {} }` of `defaults.ts`). Both entries are `completed: false`
 *   on purpose: §5.4's derived row (`12-save.md` §2.5's own sentence; recomputed at
 *   `validate.ts`) forces `statistics.stagesCompleted` to the count of
 *   `completed: true` entries, and the account-lane constraint freezes that seeded
 *   counter at 0 — a `true` entry would move D4 or force a repair. The second entry
 *   carries the optional `firstCompletedAt` stamp, whose grammar (`validate.ts`)
 *   is `finite number ≥ 0` with NO coupling to `completed`, so the fixture loads
 *   `loaded` unchanged. The ids are fixture-invented strings: §6.6.3's D5 stage-id
 *   pass (`save-service.ts`) drops ids the running registry cannot resolve
 *   ONLY when a resolver is wired, and this lab wires none — the same caveat, and the
 *   same loud `loaded`-not-`repaired` guard, as `FIXTURE_SECOND_CREATURE_ID` below.
 * - `settings` (the whole `saved().settings` document) — **discriminates**:
 *   every D6 field differs from `defaultSettings()`
 *   (`defaults.ts` — `1.5 ≠ 1.0`, `"hard" ≠ "normal"`, `true ≠ false`, and each
 *   R-31.2 audio setting off its default), each inside the §2.6 grammar. Settings drive real code paths (§2.6: the camera reads
 *   `camSensitivity`, and via the run-start `RunConfig` only `reduceMotion` reaches
 *   the sim — R-4.2/R-11.5/R-14.11), and this gate ran and MEASURED unchanged: the
 *   lab's driven runs build their fixture from `SAVE_LAB_FIXTURES`' hardcoded
 *   `difficulty: "Normal"` (`save-lab-run.ts`/), never from the durable
 *   record. A settings value outside the grammar would read `repaired` and WRITE
 *   BACK — reddening the boot-class assert and the zero-write bounds at once.
 *
 * **Load-bearing: `progress` and `settings` are seeded.** Read at their fresh
 * defaults, an unscoped drop-and-re-default of THOSE groups (§7.4's repair shape)
 * would still deep-equal. This file seeds both with legal non-default values
 * (grammars read from `validate.ts` for D5 and D6 first — every
 * seeded value loads with boot class `loaded`, no repair, which the boot-class and
 * zero-write asserts prove) and asserts each group post-reload by EXACT value AND by
 * `.not`-equality to the fresh default, mirroring the essence/unlocks/levels/
 * statistics arms.
 *
 * **`achievements` stays vacuous, and its vacuity is STRUCTURAL, not closable by
 * seeding:** `12` §2.7 reserves D7 as an always-EMPTY field, and
 * validate.ts's `ACHIEVEMENTS_DECLARED` doc treats a non-empty D7 as "a defect, not
 * a feature" — so seeding one is not legal; it is closable only by a §2.7 amendment
 * or by a raw-store read instead of the deep-equal (the `getAllKeys` idiom backing
 * `characterIds` below).
 *
 * Nothing else §15.5 names is left vacuous by this file's own design beyond
 * `achievements`; the field that WAS vacuous for a reason inside this file was
 * `characterIds`,
 * an echoed lab constant, and it is now backed by a real `getAllKeys` read of the
 * `characters` store ({@link readCharacterStoreKeys}).
 *
 * **The PNG content metric measures the CANVAS REGION, and says what is in it.** The §15.5-named `M8-before-reload.png` and
 * `M8-after-reload.png` stay `fullPage` captures — they are the row's named files, and
 * they are asserted non-empty. They carry no content
 * threshold: a `fullPage` capture of this page is 1288×900, of which 237,600 px are
 * the page background OUTSIDE the canvas, so the "> 5,000 non-background pixels"
 * budget could be paid with no lab mounted at all — while the §15.4 flat control was a
 * capture of the canvas alone. Two capture kinds against one threshold is the §6
 * control-variable trap. Both sides are the SAME capture kind — an element-scoped
 * capture of the canvas clipped to its bounding box (1280×720) — measured: the lab
 * region decodes to 374,879 non-background pixels / 626 colours before the reload and
 * 158,196 / 606 after it, while the same capture of the same canvas with no lab (the
 * bare `/` route) decodes to 0 / 1, so the control fails exactly where the gate passes.
 * **What those pixels are, stated plainly:** the save-lab route renders no game
 * content — the canvas's own pixels read 1 colour / 0 non-background at boot, after a
 * driven run, after the convert and after a reload (read back through a 2D copy, the
 * `m0-canvas.assert.ts` idiom) — so what the lab-side region counts is the lab's own
 * painted surface lying inside the canvas box. The claim the assertion earns is
 * therefore "this capture is of the mounted lab, not of a blank document", which is
 * what §15.4's blank-page control asks of a capture and all §15.5 asks of a PNG
 * ("required as evidence for a human, not as a test oracle", `14-testing.md`).
 *
 * **The controls are load-bearing (`AGENTS.md` §6, `14` §15.4).** Three of them
 * are two-directional, and each is written so the *expected* value cannot
 * coincide with the buggy value:
 *
 * 1. **Zero writes at boot and at reload** vs **exactly one committed
 *    transaction per discrete event** afterwards. A journal that could not see
 *    a real write would make the zero arms vacuous, so the instrument is
 *    self-tested against a write it must count (the `@M8` instrument-control
 *    test), on a scratch database that cannot perturb the gate's counts.
 * 2. **The double-credit control runs both ways.** Re-delivering the SAME run
 *    after the reload must bank nothing, write no profile and emit nothing; and
 *    a DIFFERENT run immediately after it must bank, write exactly once and
 *    emit exactly once. Only the pair rules out both failure modes at once: a
 *    settle path that had been made a permanent no-op would pass the first arm
 *    and fail the second, and an unguarded path would fail the first. The pair
 *    is also why the lab holds two seeds.
 * 3. **The PNG metric is not vacuous, and both sides of it are the same
 *    measurement**: an element-scoped capture of the lab page's canvas bounding box
 *    must clear the content thresholds (measured 374,879 non-background pixels /
 *    626 colours) while the SAME capture of the SAME canvas on the bare `/` route —
 *    the same app, the same canvas, no lab — decodes to 0 / 1 against the same
 *    background colour. Capture kind is the constant; the lab is the variable.
 * 4. **The zero-console-errors clause is shown able to fail.** Without a
 *    test that injects a `console.error` or a `pageerror`, the collectors'
 *    survival across `page.reload()` would be unproven. The §15.4 control test now injects exactly one of
 *    each and requires exactly those two to arrive, then injects one more AFTER a
 *    `page.reload()` and requires that too — the collector lives in Node, so it
 *    surviving navigation is asserted, not assumed. The main test's zero-errors
 *    assertion is untouched.
 *
 * **Guest-path semantics, both directions** (`12-save.md`
 * §8.1.2: a guest settle is
 * T5-alone and D8-only, does not move `lastSettledRunId`, takes no §11.1
 * `SETTLED` transition and **emits nothing**; T6 is the profile-only write with
 * the same account-half shape as T1). So a guest-only settle must leave the
 * profile **byte-equal to the pre-run state**, and a convert must change
 * **exactly** the fold fields — the enumeration of those fields is asserted,
 * not eyeballed.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

/** The lab's route: `import.meta.env.DEV` (the dev server this suite starts)
 * plus its own URL gate (`12`/D-11's dev-surface idiom). */
const LAB_URL = "/?save=1";

/** The M0 shell with no lab on it: a lab page (`?feel=1`) whose `lab` names nothing, which mounts
 * the blank canvas and no lab surface. The bare `/` is the game now, so a lab-less *blank* canvas
 * is reached through this route. */
const LABLESS_URL = "/?feel=1&lab=none";

/** The clear colour of the M0 canvas host — `(0.05, 0.06, 0.09)` → `(13, 15, 23)`,
 * the same constant the M7 spec decodes against. */
const BACKGROUND: readonly [number, number, number] = [13, 15, 23];

/* The content thresholds a capture must clear, named once so the §15.4 control test
 * asserts the SAME numbers rather than re-typing literals that can drift (`14` §15.4:
 * the control must run the real assertions). A flat canvas capture decodes to 0
 * non-background pixels in exactly 1 colour, so a capture with no content fails both. */
const PNG_MIN_NON_BACKGROUND = 5_000;
const PNG_MIN_COLOURS = 3;

/* The two probe messages the §15.4 control test injects to prove the error collector
 * can fire. Distinct strings, so the assertion can require that EXACTLY
 * these arrived and nothing else was collected. */
const ERROR_PROBE_CONSOLE = "m8-vacuity-control console.error probe";
const ERROR_PROBE_PAGEERROR = "m8-vacuity-control pageerror probe";
const ERROR_PROBE_AFTER_RELOAD = "m8-vacuity-control console.error probe after page.reload";

/** An element-scoped capture of the canvas clipped to its bounding box — the SAME
 * capture kind the §15.4 flat control makes. That identity
 * of kind is the point: between the gate and its control the capture kind is the
 * constant and the only variable is whether the lab mounted. */
async function canvasRegionCapture(page: Page, path: string): Promise<void> {
  await page.locator("canvas").first().screenshot({ path });
}

/** The content thresholds, on a canvas-region capture, with the measured numbers in
 * the message so a failure reports what it saw instead of only what it wanted. */
function expectCanvasRegionNonTrivial(stats: PngStats, stage: string): void {
  expect(
    stats.nonBackgroundPixels,
    `${stage}: canvas-region capture ${stats.width}x${stats.height} measured ` +
      `${stats.nonBackgroundPixels} non-background pixels / ${stats.distinctColours} colours ` +
      `— must exceed ${PNG_MIN_NON_BACKGROUND} / ${PNG_MIN_COLOURS}`,
  ).toBeGreaterThan(PNG_MIN_NON_BACKGROUND);
  expect(
    stats.distinctColours,
    `${stage}: colour count (measured ${stats.distinctColours})`,
  ).toBeGreaterThan(PNG_MIN_COLOURS);
}

/* ------------------------------------------------------------------ *
 * the seeded durable profile + settings                                *
 *                                                                      *
 * A §6 TEST FIXTURE. These values are invented for    *
 * this gate and mean nothing in the game: no player earned 250 Essence, *
 * no meta upgrade was purchased, no second creature was unlocked, no    *
 * stage was completed, and no player moved the camera slider or picked  *
 * "hard". They exist so the before/after comparison moves on values      *
 * that are NOT the F1-fresh defaults — see the header for which groups  *
 * that makes discriminate and which it leaves alone (achievements,       *
 * structurally).                                                        *
 * ------------------------------------------------------------------ */

/** D1 — `defaults.ts` is `{ essenceBalance: 0 }`; this is not 0. */
const FIXTURE_ESSENCE_BALANCE = 250;
/** D2 — every level inside R-15.5's `0 … META_UPGRADE_LEVEL_MAX`
 * (`validate.ts`), none of them 0, so the all-zero default of
 * `defaults.ts` is not what a dropped-and-re-defaulted read would return. */
const FIXTURE_META_LEVELS: Readonly<Record<string, number>> = {
  vitality: 3,
  power: 2,
  agility: 1,
  precision: 4,
  recovery: 2,
};
/** D3 — the second owned id. Two constraints, both load-bearing:
 * a non-empty string (`validate.ts` keeps exactly that grammar) and,
 * in UTF-16 code-unit order, AFTER the starter, so §5.4's sorted/unique unlocks rule
 * (`12-save.md`'s sort + dedupe row, applied at `validate.ts`) has nothing to do and
 * the fixture loads as `loaded` rather than `repaired`. */
const FIXTURE_SECOND_CREATURE_ID = "m8-fixture-second-creature";
/** The two envelope stamps: the field grammar is a safe-integer epoch-ms ≥ 0
 * (`envelope.ts`). Fixed rather than `Date.now()` so the two browser
 * runs of this gate produce byte-identical artifacts (`AGENTS.md` §6's
 * reproducibility half); no assertion reads either value — `createdAt` is
 * carried forward by the convert (`save-service.ts`) and `updatedAt` is
 * overwritten by it. */
const FIXTURE_CREATED_AT_MS = 1_750_000_000_000;
const FIXTURE_UPDATED_AT_MS = 1_750_000_000_000;
/** The `domainSchemas` map a real profile write carries: the eight-domain map of
 * `save-service.ts` (with `12-save.md` §16.2's `currency`, `inventory` and
 * `skillTrees` entries) plus the `characters: "1.0"` entry
 * `composeWriteText` adds to every profile write (§6.7.5). The
 * parser tolerates its absence (§6.5's pre-1.1 records) — the fixture carries it
 * because the real write carries it. */
const FIXTURE_DOMAIN_SCHEMAS: Readonly<Record<string, string>> = {
  currency: "1.1",
  metaUpgrades: "1.0",
  unlocks: "1.1",
  statistics: "1.0",
  progress: "1.0",
  achievements: "1.0",
  inventory: "1.0",
  skillTrees: "1.1",
  characters: "1.0",
};
/** D9 and D10 at their `12-save.md` §16.1 defaults: the record is a whole
 * current-version profile, so the loader has nothing to add and nothing to repair. */
const FIXTURE_INVENTORY = {
  nextItemUid: 1,
  items: [],
  equipped: { archer: {}, mage: {}, warrior: {} },
  materials: { ember_shard: 0, aether_core: 0 },
  quarantined: [],
};
const FIXTURE_SKILL_TREES = {
  byClass: {
    archer: { allocated: {}, essenceSpent: 0 },
    mage: { allocated: {}, essenceSpent: 0 },
    warrior: { allocated: {}, essenceSpent: 0 },
  },
};
/** The statistics the fixture seeds: every field at its §2.4/§5.3 rulebook value
 * EXCEPT `creaturesUnlocked`, which `12-save.md` §5.4's derivation row derives from
 * `unlocks.ownedCreatureIds.length` — two ids, so two, or the load repairs it and
 * a repaired load writes back, breaking this gate's zero-writes-at-boot control.
 * Everything else is deliberately the default so the existing account-lane
 * expectations (`totalRuns` 0→1→2, playtime, bests) are unchanged by the fixture. */
const FIXTURE_STATISTICS: Readonly<Record<string, number>> = {
  totalRuns: 0,
  totalKills: 0,
  bossesDefeated: 0,
  stagesCompleted: 0,
  creaturesUnlocked: 2,
  totalPlaytimeS: 0,
  bestSurvivalTimeS: 0,
  bestRunScore: 0,
  totalEssenceEarned: 0,
};
/** D5 — `defaults.ts` is `{ stages: {} }`; this map is not empty, so a
 * dropped-and-re-defaulted D5 cannot coincide with what must survive the reload.
 * Three legality constraints, each verified against `validate.ts`'s D5 builder
 *  before this value was written down:
 *
 * - **Every entry is `completed: false`, on purpose.** §5.4's derived row —
 *   "`stagesCompleted` must equal the count of entries with `completed: true`",
 *   `12-save.md` §2.5, recomputed at `validate.ts` — would otherwise force
 *   `statistics.stagesCompleted` off the fixture's frozen 0 (a `true` entry with the
 *   counter at 0 is a REPAIRED load; matching the counter would move the account-lane
 *   group, which the fixture must hold constant).
 * - **The optional `firstCompletedAt`** is legal per the §2.5 entry grammar
 *   (`Record<StageId, { completed: boolean; firstCompletedAt?: number }>`), which
 *   `validate.ts` checks only as `finite number ≥ 0`, with NO coupling to
 *   `completed` — an invented pairing (§6 fixture), included to put the optional-key
 *   spelling on the reload round-trip path. `FIXTURE_CREATED_AT_MS` is fixed, not
 *   wall-clock, so the artifacts stay byte-stable.
 * - **The ids are fixture-invented strings.** `validate.ts` accepts any key; the
 *   §6.6.3 stage-id pass (`save-service.ts`) drops ids the registry cannot
 *   resolve ONLY when a resolver is wired — and this lab wires none (header). Wire a
 *   resolver and the boot-class assert (`loaded`, not `repaired`/`migrated`) fails
 *   loudly, exactly as for `FIXTURE_SECOND_CREATURE_ID`. */
const FIXTURE_PROGRESS_STAGES: Readonly<
  Record<string, { readonly completed: boolean; readonly firstCompletedAt?: number }>
> = {
  "m8-fixture-stage-a": { completed: false },
  "m8-fixture-stage-b": { completed: false, firstCompletedAt: FIXTURE_CREATED_AT_MS },
};
const FIXTURE_PROGRESS: Readonly<Record<string, unknown>> = { stages: FIXTURE_PROGRESS_STAGES };
/** D6 — the seeded settings record, every field off `defaultSettings()`
 * (`defaults.ts`: `1.0` / `"normal"` / `false`), each value inside the §2.6
 * grammar as `validate.ts` enforces it: `camSensitivity` is a float inside
 * the clamped `[0.1, 5.0]` (R-4.2), `difficulty` a member of the closed
 * `"easy" | "normal" | "hard"` set (R-11.5), `reduceMotion` a boolean (R-14.11).
 * Settings drive real code paths, so this gate ran and MEASURED unchanged: per
 * §2.6 only `reduceMotion` reaches the sim (via the run-start `RunConfig`, R-14.11)
 * and the lab's driven runs build theirs from `SAVE_LAB_FIXTURES`' hardcoded
 * `difficulty: "Normal"` (`save-lab-run.ts`/), never from this record. An
 * illegal value here would load `repaired` and write back — the boot-class assert
 * and the whole-instrument zero-write bounds are the guard, not a comment. */
const FIXTURE_SETTINGS: Readonly<Record<string, unknown>> = {
  camSensitivity: 1.5,
  difficulty: "hard",
  reduceMotion: true,
  locale: "zh-Hant-TW",
  highContrastHud: true,
  // R-31.2's audio settings: each slider inside `[0, 1]`, the mute a boolean.
  masterVolume: 0.5,
  musicVolume: 0.25,
  sfxVolume: 0.75,
  audioMuted: true,
  // The look-and-feel settings (R-28.15, R-29.14, R-24.16, R-4.14): each a legal, non-default choice.
  shakeIntensity: SHAKE_INTENSITY_CHOICES[1],
  bloom: !BLOOM_SETTING_DEFAULT,
  damageNumbers: !DAMAGE_NUMBERS_DEFAULT,
  cameraDistance: CAM_DISTANCE_SCALE_CHOICES[2],
};
/** The `domainSchemas` map a real SETTINGS write carries: `composeWriteText` gives a
 * settings-kind record `{ ...(prior?.domainSchemas ?? {}) }` — an EMPTY map, because
 * "settings/character records invent no domain keys (§6.2's domain set is the
 * profile's)" (`save-service.ts`). The fixture carries the empty map for
 * the same reason the profile fixture carries the nine-entry one: shape parity with
 * what the product writes, not parser tolerance (the parser accepts its absence). */
const FIXTURE_SETTINGS_DOMAIN_SCHEMAS: Readonly<Record<string, string>> = {};

/* The F1-fresh defaults the seeded fixture must NOT coincide with — read off
 * `src/services/save/defaults.ts`, `defaults.ts` and
 * `unlocks.ts`, and spelled here as the spec's own claim about what a
 * dropped-and-re-defaulted read would produce. `characters` is the one store this
 * fixture still does not seed, and the main scenario asserts its F1-fresh read at
 * boot; the F1-fresh arms for `profile` and `settings` — the two stores the fixture
 * DOES seed — live in the gate-control test, which boots a virgin store on a fresh
 * browser context and now asserts all three classes. */
const F1_FRESH_ESSENCE_BALANCE = 0;
const F1_FRESH_META_LEVELS: Readonly<Record<string, number>> = {
  vitality: 0,
  power: 0,
  agility: 0,
  precision: 0,
  recovery: 0,
};
/** `unlocks.ts` — the starter grant, the single spelling in the product. The
 * test asserts the page's own `STARTER_CREATURE_ID` equals this literal, so the
 * two cannot drift apart silently. */
const F1_FRESH_STARTER_ID = "emberling";
const F1_FRESH_OWNED_IDS: readonly string[] = [F1_FRESH_STARTER_ID];
/** The fixture's D3 list, in the order it is written: starter first, so the §5.4
 * sort/dedupe repair has nothing to do (`FIXTURE_SECOND_CREATURE_ID`'s note), and
 * asserted as sorted rather than assumed. */
const FIXTURE_OWNED_IDS: readonly string[] = [F1_FRESH_STARTER_ID, FIXTURE_SECOND_CREATURE_ID];
const F1_FRESH_STATISTICS: Readonly<Record<string, number>> = {
  totalRuns: 0,
  totalKills: 0,
  bossesDefeated: 0,
  stagesCompleted: 0,
  creaturesUnlocked: 1,
  totalPlaytimeS: 0,
  bestSurvivalTimeS: 0,
  bestRunScore: 0,
  totalEssenceEarned: 0,
};
/** `defaults.ts` — the fresh profile owns no completed-stage records at all; the
 * fixture's two-entry map must not coincide with this at capture or after the reload. */
const F1_FRESH_PROGRESS: Readonly<Record<string, unknown>> = { stages: {} };
/** `defaults.ts` — `defaultSettings()` verbatim, the shape a dropped-and-
 * re-defaulted D6 read returns. Every fixture field differs from it. */
const F1_FRESH_SETTINGS: Readonly<Record<string, unknown>> = {
  camSensitivity: 1.0,
  difficulty: "normal",
  reduceMotion: false,
  locale: "en-US",
  highContrastHud: false,
  masterVolume: AUDIO_DEFAULT_MASTER,
  musicVolume: AUDIO_DEFAULT_MUSIC,
  sfxVolume: AUDIO_DEFAULT_SFX,
  audioMuted: false,
  shakeIntensity: SHAKE_INTENSITY_DEFAULT,
  bloom: BLOOM_SETTING_DEFAULT,
  damageNumbers: DAMAGE_NUMBERS_DEFAULT,
  cameraDistance: CAM_DISTANCE_SCALE_DEFAULT,
};
/** What `saved()` must read back for the profile on every read of the pre-run
 * baseline: the fixture accepted UNCHANGED. If the loader repaired anything, this
 * comparison is what says so. */
const FIXTURE_PROFILE: Readonly<Record<string, unknown>> = {
  currency: { essenceBalance: FIXTURE_ESSENCE_BALANCE, goldBalance: 0 },
  metaUpgrades: { levels: FIXTURE_META_LEVELS },
  unlocks: { ownedCreatureIds: FIXTURE_OWNED_IDS },
  statistics: FIXTURE_STATISTICS,
  progress: FIXTURE_PROGRESS,
  achievements: {},
  inventory: FIXTURE_INVENTORY,
  skillTrees: FIXTURE_SKILL_TREES,
  lastSettledRunId: 0,
};

/** What the page-side fixture build reports back, so the spec asserts against the
 * product's own spellings instead of copies of them. */
interface FixtureSeed {
  readonly envelopeText: string;
  readonly readBack: string;
  readonly settingsEnvelopeText: string;
  readonly settingsReadBack: string;
  readonly starterId: string;
  readonly saveVersion: string;
  readonly contentVersion: string;
  readonly dbVersion: number;
  readonly storeNames: readonly string[];
}

/**
 * Write legal, non-default `profile` AND `settings` records into the real save
 * database, BEFORE the lab's `SaveService` has ever opened it, and return what the
 * page read back.
 *
 * **Ordering, because it is the whole point.** Both puts are awaited on a page that
 * is still the bare `/` route — an origin with the same IndexedDB and no code that opens
 * the save database (`main.tsx` mounts only the canvas there; the save graph is
 * imported by the DEV branch but `openSaveDb` is lazy). The lab page
 * is a LATER navigation, so the fixtures are committed before the service's first read
 * and no race is involved; the journal is re-created per navigation, so these writes
 * are not in the counts the gate reads.
 *
 * **The records are built by the product, not transcribed.** `constructEnvelope`,
 * `canonicalPayload`, `fnv1a64Hex`, `SAVE_VERSION`, `SAVE_DB_*`/`SAVE_LOCAL_KEY` and
 * `CONTENT_VERSION` are imported from the dev server by URL — the same idiom
 * `m7-game-render.spec.ts` uses to reach the renderer — and the database is
 * created by `openSaveDb()` itself, so the store set, key and envelope are exactly
 * what `composeWriteText` writes (the settings envelope with its kind's empty
 * `domainSchemas` map, `save-service.ts`) rather than an approximation of
 * them. The FIXTURE VALUES are the spec's (the block above); the SERIALISATION is the
 * product's. The one thing this therefore cannot catch is a canonical-encoding or FNV
 * bug — both halves would have to be wrong the same way — and that is not what this
 * gate claims: the save suite owns those two modules.
 */
async function seedDurableProfileFixture(page: Page): Promise<FixtureSeed> {
  return (await page.evaluate(
    async (fixture) => {
      // The dev server serves any module under the project root. TS cannot resolve a
      // server-absolute specifier, so every import goes through a variable and is
      // typed by its use below — this is browser-only code that never runs under `tsc`.
      const envelopeUrl = "/src/services/save/envelope.ts";
      const canonicalUrl = "/src/services/save/canonical.ts";
      const integrityUrl = "/src/services/save/integrity.ts";
      const migrationsUrl = "/src/services/save/migrations/index.ts";
      const idbUrl = "/src/services/save/idb.ts";
      const unlocksUrl = "/src/services/save/unlocks.ts";
      const registryUrl = "/src/content/registry/resolver.ts";
      const [
        envelopeModule,
        canonicalModule,
        integrityModule,
        migrationsModule,
        idbModule,
        unlocksModule,
        registryModule,
      ] = await Promise.all([
        import(/* @vite-ignore */ envelopeUrl),
        import(/* @vite-ignore */ canonicalUrl),
        import(/* @vite-ignore */ integrityUrl),
        import(/* @vite-ignore */ migrationsUrl),
        import(/* @vite-ignore */ idbUrl),
        import(/* @vite-ignore */ unlocksUrl),
        import(/* @vite-ignore */ registryUrl),
      ]);

      const payload = {
        currency: { essenceBalance: fixture.essenceBalance, goldBalance: 0 },
        metaUpgrades: { levels: fixture.metaLevels },
        unlocks: {
          ownedCreatureIds: [unlocksModule.STARTER_CREATURE_ID, fixture.secondCreatureId],
        },
        statistics: fixture.statistics,
        progress: { stages: { ...fixture.progressStages } },
        achievements: {},
        inventory: fixture.inventory,
        skillTrees: fixture.skillTrees,
        lastSettledRunId: fixture.lastSettledRunId,
      };
      const envelopeText: string = JSON.stringify(
        envelopeModule.constructEnvelope({
          saveVersion: migrationsModule.SAVE_VERSION,
          domainSchemas: fixture.domainSchemas,
          contentVersion: registryModule.CONTENT_VERSION,
          createdAt: fixture.createdAt,
          updatedAt: fixture.updatedAt,
          integrity: {
            algo: "fnv1a64",
            value: integrityModule.fnv1a64Hex(canonicalModule.canonicalPayload(payload)),
          },
          payload,
        }),
      );

      const settingsPayload = { ...fixture.settings };
      const settingsEnvelopeText: string = JSON.stringify(
        envelopeModule.constructEnvelope({
          saveVersion: migrationsModule.SAVE_VERSION,
          // A settings-kind write carries an EMPTY domainSchemas map — the profile's
          // six-domain set is §6.2's and the settings record invents none of it
          // (`save-service.ts`). Shape parity with `composeWriteText`.
          domainSchemas: fixture.settingsDomainSchemas,
          contentVersion: registryModule.CONTENT_VERSION,
          createdAt: fixture.createdAt,
          updatedAt: fixture.updatedAt,
          integrity: {
            algo: "fnv1a64",
            value: integrityModule.fnv1a64Hex(canonicalModule.canonicalPayload(settingsPayload)),
          },
          payload: settingsPayload,
        }),
      );

      const db = await idbModule.openSaveDb();
      // ONE fixture transaction covering both seeded store pairs, before the service
      // exists: two record puts, at `SAVE_LOCAL_KEY` each, no backup put (both stores
      // are empty — the §9.2 promote skips when there is nothing to promote).
      const tx = db.transaction(
        ["profile", "profile_backup", "settings", "settings_backup"],
        "readwrite",
      );
      tx.objectStore("profile").put(envelopeText, idbModule.SAVE_LOCAL_KEY);
      tx.objectStore("settings").put(settingsEnvelopeText, idbModule.SAVE_LOCAL_KEY);
      await tx.done;
      const readBack: string = await db.get("profile", idbModule.SAVE_LOCAL_KEY);
      const settingsReadBack: string = await db.get("settings", idbModule.SAVE_LOCAL_KEY);
      const storeNames: string[] = [];
      for (let i = 0; i < db.objectStoreNames.length; i += 1) {
        storeNames.push(db.objectStoreNames.item(i) as string);
      }
      const dbVersion: number = db.version;
      db.close();
      return {
        envelopeText,
        readBack,
        settingsEnvelopeText,
        settingsReadBack,
        starterId: unlocksModule.STARTER_CREATURE_ID,
        saveVersion: migrationsModule.SAVE_VERSION,
        contentVersion: registryModule.CONTENT_VERSION,
        dbVersion,
        storeNames,
      };
    },
    {
      essenceBalance: FIXTURE_ESSENCE_BALANCE,
      metaLevels: FIXTURE_META_LEVELS,
      secondCreatureId: FIXTURE_SECOND_CREATURE_ID,
      statistics: FIXTURE_STATISTICS,
      progressStages: FIXTURE_PROGRESS_STAGES,
      settings: FIXTURE_SETTINGS,
      settingsDomainSchemas: FIXTURE_SETTINGS_DOMAIN_SCHEMAS,
      lastSettledRunId: 0,
      domainSchemas: FIXTURE_DOMAIN_SCHEMAS,
      inventory: FIXTURE_INVENTORY,
      skillTrees: FIXTURE_SKILL_TREES,
      createdAt: FIXTURE_CREATED_AT_MS,
      updatedAt: FIXTURE_UPDATED_AT_MS,
    },
  )) as FixtureSeed;
}

/**
 * The `characters` store's KEYS, read straight out of IndexedDB with no save-service
 * and no lab in the way. `saved().characterIds` is the
 * LAB's read set — `save-lab.ts` derives it from its own `knownCharacterIds`, so
 * it reports `["emberling"]` on a page that has written nothing at all and cannot
 * evidence durability on its own. This can: it is a `getAllKeys` over the real store.
 * A database that does not exist yet, or exists without the store, reads as empty —
 * the same answer an empty store gives, which is the direction the pre-write
 * assertion wants.
 */
async function readCharacterStoreKeys(page: Page): Promise<string[]> {
  return (await page.evaluate(async () => {
    const idbUrl = "/src/services/save/idb.ts";
    const idbModule = await import(/* @vite-ignore */ idbUrl);
    // `openSaveDb` is the service's own lazy opener, so this read cannot create a
    // half-built database the service would later refuse to upgrade: an absent
    // database becomes the same seven-store database boot would have made it, empty
    // either way.
    const db = await idbModule.openSaveDb();
    try {
      if (!db.objectStoreNames.contains("characters")) return [];
      // The `idb` wrapper's own idiom, the one `storage.ts` uses: a request
      // method awaits to its result, and `tx.done` awaits the COMMIT — so this is the
      // store's real content, read after the writes under test have committed.
      const tx = db.transaction("characters", "readonly");
      const keysPromise = tx.objectStore("characters").getAllKeys();
      await tx.done;
      const keys: readonly IDBValidKey[] = await keysPromise;
      return keys.map((key: IDBValidKey) => String(key)).sort();
    } finally {
      db.close();
    }
  })) as string[];
}

/* ------------------------------------------------------------------ *
 * measured values (from `pnpm exec vitest run src/app/dev`)           *
 * ------------------------------------------------------------------ */

/** `SAVE_LAB_FIXTURES.a.runSeed`. */
const SEED_A = 1521549314; // 0x5ab10002
/** `SAVE_LAB_FIXTURES.b.runSeed` — the arm that MUST credit. */
const SEED_B = 1521549320; // 0x5ab10008
/** Measured `RunResult.runTimeS` == `survivalSeconds` (441 ticks at 1/60 s: the
 * 440 driven ticks plus the one tick `RunTerminationSystem@1500` needs to turn
 * the manual exit into the transition, which `RunTimer@50` has already counted). */
const RUN_TIME_S = 441 / 60;
/** Measured `RunResult.score` of run `a`: R-1.13's Survival time term plus the score its five
 * kills earn (`src/app/dev/save-lab-run.test.ts` pins both runs' kills and scores). The hashed
 * AI and spawn state moved every seed's kill count, so the seeds were re-picked until run `a`
 * (5 kills, 123) was strictly ahead of run `b` (3 kills, 103); the
 * drive is 440 ticks because run `a` levels up at about tick 460, which freezes its run time
 * and would make the two runs last different times. */
const RUN_SCORE = 123;
/** Measured `RunResult.score` of run `b` (3 kills; `src/app/dev/save-lab-run.test.ts`). */
const RUN_SCORE_B = 103;
/** `R-15.6`: a Survival run's scoreboard Essence is `floor(score / 100)`; the lab runs are Survival. */
const SURVIVAL_ESSENCE_DIVISOR = 100;
/** What `tests/harness/lab-kill-essence` returns, named structurally. */
interface LabKillEssence {
  readonly essence: number;
  readonly kills: number;
  readonly allDropsCertain: boolean;
}

/**
 * `R-9.3` — the Essence lab run `key`'s kills bank, derived independently of the
 * lab's payload: `tests/harness/lab-kill-essence` re-drives the same fixture and
 * sums every dying enemy's record `essenceValue`. It runs in the page, imported by
 * URL through the dev server like `readCharacterStoreKeys`' `idb.ts`, because the
 * sim's module graph is built by Vite, not by the spec's own transform.
 */
async function labKillEssenceInPage(page: Page, key: "a" | "b"): Promise<LabKillEssence> {
  return (await page.evaluate(async (runKey: "a" | "b") => {
    const helperUrl = "/tests/harness/lab-kill-essence.ts";
    const helper = await import(/* @vite-ignore */ helperUrl);
    return helper.labKillEssence(runKey);
  }, key)) as LabKillEssence;
}

/* ------------------------------------------------------------------ *
 * structural types for the page-side instruments                      *
 * ------------------------------------------------------------------ *
 * Deliberately NOT `import type … from "@/services/save"`: the M7 spec's
 * precedent (`m7-game-render.spec.ts`) is that a browser spec names only the
 * members it touches, so the code under test stays exactly what the browser
 * loaded and the spec cannot drift into asserting on internals it never reads.
 */

interface DurableCharacter {
  bestRunScore: number;
  bestSurvivalTimeS: number;
  runsCompleted: number;
  tier: number;
}
interface DurableProfile {
  currency: { essenceBalance: number };
  metaUpgrades: { levels: Record<string, number> };
  unlocks: { ownedCreatureIds: string[] };
  statistics: {
    totalRuns: number;
    totalKills: number;
    totalPlaytimeS: number;
    bestRunScore: number;
    bestSurvivalTimeS: number;
    totalEssenceEarned: number;
  };
  /** The §2.5 D5 shape, spelled by the spec (structural-types note above). */
  progress: { stages: Record<string, { completed: boolean; firstCompletedAt?: number }> };
  lastSettledRunId: number;
}
interface DurableSettings {
  camSensitivity: number;
  difficulty: string;
  reduceMotion: boolean;
  locale: string;
  highContrastHud: boolean;
}
/** `window.__horden.saved()` — `14` §8's `PersistedStateView`. */
interface DurableView {
  profile: DurableProfile | null;
  settings: DurableSettings;
  characters: Record<string, DurableCharacter>;
  characterIds: string[];
}
/** `window.__horden.writes()` — the lab's write-accounting port. */
interface WriteAccounting {
  boot: {
    profile: string;
    settings: string;
    characters: Record<string, string>;
    writePortCallsAtBoot: number;
  };
  writePortCalls: Record<string, number>;
  guestSettles: { fired: number; written: number; unchanged: number; rejected: number };
  converts: { attempted: number; banked: number; alreadySettled: number };
  runsDriven: number;
  laneD: Record<string, number>;
  profileChangeNotifications: number;
  lastRun: {
    key: string;
    runSeed: number;
    outcome: string;
    mode: string;
    runTimeS: number;
    survivalSeconds: number;
    score: number;
    essenceEarned: number;
    totalKills: number;
    ticksDriven: number;
    phase: string;
  } | null;
  notices: string[];
  failures: string[];
}
/** The spec-side IndexedDB journal. `committedTx` keys are a transaction's store
 * names, sorted and joined with `+`, so a committed transaction is identified by
 * exactly the stores it could have written. */
interface IdbJournal {
  puts: Record<string, number>;
  adds: Record<string, number>;
  deletes: Record<string, number>;
  readwriteTxStarted: number;
  committedTx: Record<string, number>;
  abortedTx: number;
  /** Raw `IDBObjectStore` `put`/`add`/`delete` calls on any store whose name is NOT on
   * the journal's exact allowlist below — an exact list of names, NOT a prefix test:
   * a store called `horden-scratch` would be counted HERE, not as a save write. In practice it counts the scratch writes the
   * instrument-control test makes, kept out of the gate's per-store counts by name so
   * they cannot inflate them. */
  otherStoreCalls: number;
}

/** The profile lane's committed transaction, as the journal names it (§9.6's
 * one-deep backup rides the same transaction — `writeRecordWithRotation`). */
const PROFILE_TX = "profile+profile_backup";
/** The rank lane's committed transaction. */
const CHARACTERS_TX = "characters+characters_backup";

/* ------------------------------------------------------------------ *
 * the instruments                                                      *
 * ------------------------------------------------------------------ */

/**
 * Install the IndexedDB write journal before any app code runs, on this page and
 * on every navigation after it (Playwright re-runs init scripts on reload, which
 * is exactly what makes the post-reload "zero writes during boot" arm observable
 * rather than inherited from the pre-reload counts).
 *
 * It counts three separate things, because they answer different questions: how
 * many record-level `put`/`add`/`delete` calls each store received; how many
 * `readwrite` transactions were *started*; and how many *committed* (the `complete`
 * event), keyed by the store set. A rolled-back transaction therefore moves the
 * started count and not the committed one, so "exactly one durable write" is a
 * claim about committed bytes.
 */
async function installIdbJournal(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const journal = {
      puts: {} as Record<string, number>,
      adds: {} as Record<string, number>,
      deletes: {} as Record<string, number>,
      readwriteTxStarted: 0,
      committedTx: {} as Record<string, number>,
      abortedTx: 0,
      otherStoreCalls: 0,
    };
    (window as unknown as { __hordenIdbJournal: unknown }).__hordenIdbJournal = journal;

    const bump = (map: Record<string, number>, key: string): void => {
      map[key] = (map[key] ?? 0) + 1;
    };
    // An EXACT allowlist of store names — not a prefix test. The first seven entries are the
    // save layer's own: `SAVE_STORE_NAMES` in `idb.ts` (the store inventory
    // table of `12-save.md` §3.2). The eighth, `meta`, is not a store the save layer
    // creates (`SAVE_STORE_NAMES` has seven entries and the string `"meta"` is not a
    // store name anywhere in `src/`); it is a spare allowlist entry that no real
    // call reaches. Anything not on this list is a test's own scratch store and lands in `otherStoreCalls`
    // instead of the gate's per-store counts, so it cannot be mistaken for a save
    // write. The main scenario asserts that every store the REAL database has is on
    // this list, measured from the fixture's own connection.
    const isSaveStore = (name: string): boolean =>
      [
        "profile",
        "profile_backup",
        "settings",
        "settings_backup",
        "characters",
        "characters_backup",
        "quarantine",
        "meta",
      ].includes(name);

    const storeProto = IDBObjectStore.prototype;
    for (const [method, bucket] of [
      ["put", journal.puts],
      ["add", journal.adds],
    ] as const) {
      const original = (storeProto as unknown as Record<string, (...args: unknown[]) => unknown>)[
        method
      ]!;
      (storeProto as unknown as Record<string, unknown>)[method] = function (
        this: IDBObjectStore,
        ...args: unknown[]
      ): unknown {
        if (isSaveStore(this.name)) {
          bump(bucket, this.name);
        } else {
          journal.otherStoreCalls += 1;
        }
        return original.apply(this, args);
      };
    }
    const originalDelete = (
      storeProto as unknown as Record<string, (...args: unknown[]) => unknown>
    ).delete!;
    (storeProto as unknown as Record<string, unknown>).delete = function (
      this: IDBObjectStore,
      ...args: unknown[]
    ): unknown {
      if (isSaveStore(this.name)) {
        bump(journal.deletes, this.name);
      } else {
        journal.otherStoreCalls += 1;
      }
      return originalDelete.apply(this, args);
    };

    const dbProto = IDBDatabase.prototype;
    const originalTransaction = dbProto.transaction;
    dbProto.transaction = function (
      this: IDBDatabase,
      storeNames: string | string[],
      mode?: IDBTransactionMode,
      options?: IDBTransactionOptions,
    ): IDBTransaction {
      const tx = originalTransaction.call(this, storeNames, mode, options);
      if (mode === "readwrite") {
        journal.readwriteTxStarted += 1;
        const key = (Array.isArray(storeNames) ? storeNames : [storeNames])
          .slice()
          .sort()
          .join("+");
        tx.addEventListener("complete", () => {
          bump(journal.committedTx, key);
        });
        tx.addEventListener("abort", () => {
          journal.abortedTx += 1;
        });
      }
      return tx;
    };
  });
}

/** Read the journal, insisting it exists: a journal that silently read as
 * `undefined` would turn every count assertion below into a vacuous one. */
async function journalOf(page: Page): Promise<IdbJournal> {
  const journal = await page.evaluate(
    () => (window as unknown as { __hordenIdbJournal?: IdbJournal }).__hordenIdbJournal ?? null,
  );
  expect(
    journal,
    "the IndexedDB write journal must be installed before the app boots",
  ).not.toBeNull();
  return journal as IdbJournal;
}

/** `window.__horden.saved()` — and loudly, not `undefined`, when it is absent. */
async function readSaved(page: Page): Promise<DurableView> {
  return (await page.evaluate(async () => {
    const api = (window as unknown as { __horden?: { saved?: () => Promise<DurableView> } })
      .__horden;
    if (api === undefined || typeof api.saved !== "function") {
      throw new Error("window.__horden.saved() is not published on this page");
    }
    return await api.saved();
  })) as DurableView;
}

/** `window.__horden.writes()` — the lab's write-accounting port. */
async function readWrites(page: Page): Promise<WriteAccounting> {
  return (await page.evaluate(async () => {
    const api = (window as unknown as { __horden?: { writes?: () => WriteAccounting } }).__horden;
    if (api === undefined || typeof api.writes !== "function") {
      throw new Error("window.__horden.writes() is not published on this page");
    }
    return api.writes();
  })) as WriteAccounting;
}

/**
 * The WHOLE journal instrument, bounded at one event point.
 * Every earlier point in this file bounded the journal at zero and at two named
 * transaction keys, so a stray SECOND write anywhere else — a settings write riding a
 * settle, a quarantine add, a second profile transaction on a different store set, a
 * `delete`, an `add`, a transaction that aborted instead of committing — passed the
 * gate unnoticed. This asserts the complete instrument: the committed-transaction map
 * by exact key AND value, the number of `readwrite` transactions started, the
 * record-level `put`/`add`/`delete` maps per store, zero aborts, and zero calls on any
 * store outside the save allowlist. The named assertions at each point stay exactly as
 * they were — this bounds them, it does not replace them.
 */
function expectJournalInstrument(
  journal: IdbJournal,
  stage: string,
  expected: {
    readonly committedTx: Record<string, number>;
    readonly readwriteTxStarted: number;
    readonly puts: Record<string, number>;
  },
): void {
  expect(
    journal.committedTx,
    `${stage}: the committed-transaction map, every key and every value, exactly`,
  ).toEqual(expected.committedTx);
  expect(
    journal.readwriteTxStarted,
    `${stage}: readwrite transactions started — more than the committed ones means one aborted`,
  ).toBe(expected.readwriteTxStarted);
  expect(journal.puts, `${stage}: record-level puts, per store, exactly`).toEqual(expected.puts);
  expect(
    journal.adds,
    `${stage}: this service never uses add(), so any add is a stray write`,
  ).toEqual({});
  expect(
    journal.deletes,
    `${stage}: nothing in this scenario deletes a record, so any delete is a stray write`,
  ).toEqual({});
  expect(
    journal.abortedTx,
    `${stage}: no transaction aborted — an aborted write is a failure, not a clean no-op`,
  ).toBe(0);
  expect(
    journal.otherStoreCalls,
    `${stage}: no store outside the save allowlist was touched on this page`,
  ).toBe(0);
}

/**
 * The lab's own write accounting, bounded the same way, at the same points.
 * `failures` is read so that a rejected guest settle, a failed drive or a failed
 * boot fails this gate. `notices` is bounded too — belt-and-braces for THIS spec,
 * not a claim that a notice can see the drift this gate hunts: every class this
 * scenario reads or guards against carries `notice: null` (`loaded`,
 * `repaired`, `F1-fresh` absent a store-read failure; the settings `F1-fresh`
 * arm is null unconditionally). What DOES notify: the profile's
 * recovered/unreadable/refused arms
 * (`NOTICE_F2_RECOVERED`, `NOTICE_F4_NEWER`,
 * `NOTICE_F5_MIGRATION`, `NOTICE_F6_UNREADABLE`) and the character's
 * recovered/reset arms, plus `F1-fresh` ONLY when a store read
 * failed — `NOTICE_F1_STORE` ("Starting a new profile."). The
 * refused classes notify at the profile level alone: the settings reader is null on
 * every one of its arms and the character's F4/F5 arms are null too. Either way the boot-class assert is
 * the real guard and this bound just closes the instrument.
 * `profileChangeNotifications` is deliberately NOT
 * bounded: `notifyProfileChange` fires on a CLEAN profile read as well as on a write
 * so its count is a function of how many times this spec
 * called `saved()` — bounding it would assert on the spec's own reading, not on
 * durability.
 */
function expectWriteAccounting(
  writes: WriteAccounting,
  stage: string,
  expected: {
    readonly writePortCalls: WriteAccounting["writePortCalls"];
    readonly guestSettles: WriteAccounting["guestSettles"];
    readonly converts: WriteAccounting["converts"];
    readonly runsDriven: number;
    readonly laneD: Record<string, number>;
  },
): void {
  expect(writes.writePortCalls, `${stage}: calls to each durable-write port`).toEqual(
    expected.writePortCalls,
  );
  expect(writes.guestSettles, `${stage}: guest-settle outcomes, all four`).toEqual(
    expected.guestSettles,
  );
  expect(writes.converts, `${stage}: convert outcomes, all three`).toEqual(expected.converts);
  expect(writes.runsDriven, `${stage}: runs driven on this page`).toBe(expected.runsDriven);
  expect(writes.laneD, `${stage}: lane D, every kind, exactly`).toEqual({
    RunResultCommitted: 0,
    MetaUpgradePurchased: 0,
    CreatureUnlocked: 0,
    ...expected.laneD,
  });
  expect(writes.failures ?? [], `${stage}: the lab recorded no failure`).toEqual([]);
  expect(writes.notices, `${stage}: the lab surfaced no load notice`).toEqual([]);
}

const labSurface = (page: Page) => page.locator("[data-save-lab]");
const control = (page: Page, action: string) => page.locator(`[data-save-lab-action="${action}"]`);

/** Click a real control and wait for the state machine to reach `state`. */
async function clickAndWait(
  page: Page,
  action: string,
  attribute: string,
  value: string,
): Promise<void> {
  await control(page, action).click();
  await expect(labSurface(page)).toHaveAttribute(attribute, value, { timeout: 30_000 });
}

/** `12` §2.8's fresh profile / `§2.9.1`'s fresh rank record, as the browser read
 * them BEFORE any run — the baseline the guest-settle direction compares to. */
interface Baseline {
  readonly view: DurableView;
  readonly json: string;
}

async function readBaseline(page: Page): Promise<Baseline> {
  const view = await readSaved(page);
  return { view, json: JSON.stringify(view) };
}

/** Write one artifact and assert it is non-empty on disk (`14` §15.5: the gate
 * names the files; §6: read back what was written). */
function writeArtifact(name: string, contents: string): string {
  mkdirSync(ARTIFACTS, { recursive: true });
  const path = resolve(ARTIFACTS, name);
  writeFileSync(path, contents, "utf8");
  expect(statSync(path).size, `${name} must be non-empty on disk`).toBeGreaterThan(0);
  return path;
}

/** The four field groups §15.5's M8 row names — asserted by name so a mismatch
 * says which group moved, before the whole-document comparison. */
function creditFields(view: DurableView): Record<string, unknown> {
  const profile = view.profile;
  if (profile === null) throw new Error("saved().profile is null — nothing durable was read back");
  return {
    essence: profile.currency.essenceBalance,
    unlocks: profile.unlocks.ownedCreatureIds,
    permanentUpgradeLevels: profile.metaUpgrades.levels,
    statistics: profile.statistics,
    lastSettledRunId: profile.lastSettledRunId,
  };
}

/* ------------------------------------------------------------------ *
 * an independent, spec-side diff                                       *
 * ------------------------------------------------------------------ */

/**
 * Every leaf path where two values differ, computed HERE rather than by the
 * mount. The lab also reports a diff (`profileFieldDiff`), and using its own
 * answer to grade itself would make the "differs in precisely the fold fields"
 * assertion circular; this walk is the independent instrument, deliberately
 * generic (it recurses through objects and arrays) so it cannot be blind to a
 * field the lab's named list forgot to name.
 */
function changedPaths(before: unknown, after: unknown, prefix = ""): string[] {
  if (Object.is(before, after)) return [];
  if (
    typeof before !== "object" ||
    typeof after !== "object" ||
    before === null ||
    after === null
  ) {
    return [prefix === "" ? "(root)" : prefix];
  }
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const paths: string[] = [];
  for (const key of keys) {
    const child = prefix === "" ? key : `${prefix}.${key}`;
    paths.push(
      ...changedPaths(
        (before as Record<string, unknown>)[key],
        (after as Record<string, unknown>)[key],
        child,
      ),
    );
  }
  return paths;
}

const PROFILE_FOLD_FIELDS = [
  "lastSettledRunId",
  "statistics.bestRunScore",
  "statistics.bestSurvivalTimeS",
  "statistics.totalKills",
  "statistics.totalPlaytimeS",
  "statistics.totalRuns",
].sort();

/** The fields a settle moves when its run banked Essence (R-15.4, `05` §11.2). */
const ESSENCE_FOLD_FIELDS = ["currency.essenceBalance", "statistics.totalEssenceEarned"];

/** `fields` plus the Essence fields when the banked run earned any, sorted. */
function withEssenceFields(fields: readonly string[], essence: number): string[] {
  return [...fields, ...(essence > 0 ? ESSENCE_FOLD_FIELDS : [])].sort();
}

/* ------------------------------------------------------------------ *
 * the gate                                                             *
 * ------------------------------------------------------------------ */

test.describe("[M8] save and reload (14 §8's scenario, §15.5's M8 row)", () => {
  test(
    [
      "@M8 settle a short run, record saved(), reload, and read back the same durable state",
      " — no double credit, exactly one durable write per event, zero console errors",
    ].join(""),
    async ({ page }) => {
      const diagnostics: PageDiagnostics = collectErrors(page);
      await installIdbJournal(page);
      await page.setViewportSize({ width: 1288, height: 900 });

      // ---- the fixture, written BEFORE the lab exists.
      // The lab-less route shares the origin and its IndexedDB and opens no save
      // surface (`main.tsx` mounts only the blank canvas there), so the put is awaited a
      // full navigation before the service's first read — no race, and the journal is
      // re-created per navigation so this write is not in the counts below.
      await page.goto(LABLESS_URL);
      const seeded = await seedDurableProfileFixture(page);
      // The records really committed: what IndexedDB hands back is the bytes written.
      expect(seeded.readBack, "the fixture record is readable from the store").toBe(
        seeded.envelopeText,
      );
      expect(
        seeded.settingsReadBack,
        "the fixture settings record is readable from the store (2026-11-06, finding F-3)",
      ).toBe(seeded.settingsEnvelopeText);
      // The spec's spelling of the starter is the product's, and the current save
      // version is the one the chain expects, so no migration rewrites the fixture.
      expect(seeded.starterId, "F1_FRESH_STARTER_ID is the product's STARTER_CREATURE_ID").toBe(
        F1_FRESH_STARTER_ID,
      );
      expect(seeded.saveVersion, "the fixture is stamped at the build's SAVE_VERSION").toBe("1.5");
      expect(seeded.contentVersion, "the record carries the running registry fingerprint").toBe(
        "m3-1",
      );
      expect(seeded.dbVersion, "one version, as 12-save.md §3.2's opening note pins").toBe(1);
      // The store set the journal's allowlist claims to know, measured
      // from the real connection rather than from a comment.
      expect([...seeded.storeNames].sort(), "the save database's real stores").toEqual([
        "characters",
        "characters_backup",
        "profile",
        "profile_backup",
        "quarantine",
        "settings",
        "settings_backup",
      ]);
      // The fixture is in the grammar's OWN canonical spelling — sorted, deduped,
      // starter present, levels inside their range — so no §5.4/§7.4 repair is what
      // makes it load. `levels` are `0 … 10` and the ids are sorted UTF-16 order.
      expect(FIXTURE_OWNED_IDS, "the seeded owned-id list is already sorted").toEqual(
        [...FIXTURE_OWNED_IDS].sort(),
      );
      for (const [id, level] of Object.entries(FIXTURE_META_LEVELS)) {
        expect(
          Number.isInteger(level) && level > 0 && level <= 10,
          `${id} level in R-15.5's range`,
        ).toBe(true);
      }

      await page.goto(LAB_URL);

      // ---- "wait for boot" (§8). The attribute is set when `load()`,
      // `loadSettings()` and the rank read have all resolved.
      await expect(labSurface(page)).toHaveAttribute("data-save-lab-booted", "1", {
        timeout: 30_000,
      });

      // ---- control: BOOT writes nothing. §6.8's "defaults are read, never
      // written", and the arm that makes the write counts below meaningful — a
      // journal that could not see a real write is self-tested in the
      // instrument-control test, not here. With a REAL record on disk this is now a
      // stronger claim than it was against an empty store: a durable record was read
      // and NOTHING was written back (§7.1 step 7 writes only when the pipeline
      // changed the document, so this also proves the fixture was not repaired).
      const atBoot = await journalOf(page);
      expect(atBoot.readwriteTxStarted, "boot must not open a single readwrite tx").toBe(0);
      expect(atBoot.committedTx, "boot must commit nothing").toEqual({});
      expect(atBoot.puts, "boot must put nothing").toEqual({});
      // the whole instrument, not just the three fields above.
      expectJournalInstrument(atBoot, "boot", {
        committedTx: {},
        readwriteTxStarted: 0,
        puts: {},
      });

      const writesAtBoot = await readWrites(page);
      expect(
        writesAtBoot.boot.writePortCallsAtBoot,
        "the lab must not call a write port during boot",
      ).toBe(0);
      // The store is no longer virgin, so the profile reads as a real record — and
      // `loaded`, NOT `repaired`: a fixture the loader had to repair would be a
      // fixture that does not prove what it claims, and a repaired load writes back.
      expect(
        writesAtBoot.boot.profile,
        "the seeded profile reads as a real record, not as an F1-fresh default and " +
          "not as a repaired load",
      ).toBe("loaded");
      // …and the SEEDED settings store
      // reads the same way: a real record, not a repair, not the fresh default. An
      // illegal settings value would read `repaired` AND write back — reddening this
      // assert and the zero-write bounds above in the same breath, which is the
      // live guard on the seeded value's legality (same mechanism as the profile's).
      expect(
        writesAtBoot.boot.settings,
        "the seeded settings record reads as a real record, not as an F1-fresh default " +
          "and not as a repaired load",
      ).toBe("loaded");
      // …while the ONE store this fixture still does not seed still reads the
      // defaults — the "a virgin store reads F1-fresh" claim for `profile` and
      // `settings` themselves now lives in the gate-control test, on a fresh
      // context's virgin store.
      expect(
        writesAtBoot.boot.characters,
        "an unseeded characters store reads F1-fresh, per record",
      ).toEqual({ [F1_FRESH_STARTER_ID]: "F1-fresh" });
      expect(writesAtBoot.laneD.RunResultCommitted ?? 0, "boot emits nothing").toBe(0);
      expectWriteAccounting(writesAtBoot, "boot", {
        writePortCalls: { settleCharacterRank: 0, settleRun: 0, purchase: 0, saveSettings: 0 },
        guestSettles: { fired: 0, written: 0, unchanged: 0, rejected: 0 },
        converts: { attempted: 0, banked: 0, alreadySettled: 0 },
        runsDriven: 0,
        laneD: {},
      });

      // ---- the pre-run baseline, read back through the port. It is the FIXTURE,
      // accepted unchanged — every group that must discriminate is
      // asserted against its seeded value AND against the F1-fresh default it must
      // not have collapsed into.
      const preRun = await readBaseline(page);
      expect(preRun.view.profile, "the loader took the fixture exactly as written").toEqual(
        FIXTURE_PROFILE,
      );
      expect(
        preRun.view.profile?.currency.essenceBalance,
        "the seeded D1 balance is not the 0 a dropped-and-re-defaulted read returns",
      ).not.toBe(F1_FRESH_ESSENCE_BALANCE);
      expect(
        preRun.view.profile?.metaUpgrades.levels,
        "the seeded D2 levels are not the all-zero default",
      ).not.toEqual(F1_FRESH_META_LEVELS);
      expect(
        preRun.view.profile?.unlocks.ownedCreatureIds,
        "the seeded D3 set is not the starter-only default",
      ).not.toEqual(F1_FRESH_OWNED_IDS);
      expect(
        preRun.view.profile?.progress,
        "the seeded D5 stages map is not the fresh empty-stages default (2026-11-06, F-3)",
      ).not.toEqual(F1_FRESH_PROGRESS);
      expect(preRun.view.settings, "the loader took the seeded settings as written").toEqual(
        FIXTURE_SETTINGS,
      );
      expect(
        preRun.view.settings,
        "the seeded D6 record is not the defaultSettings() a dropped-and-re-defaulted " +
          "read returns (2026-11-06, F-3)",
      ).not.toEqual(F1_FRESH_SETTINGS);
      expect(preRun.view.profile?.statistics.totalRuns, "nothing has settled yet").toBe(0);
      expect(preRun.view.profile?.lastSettledRunId, "nothing has settled yet").toBe(0);
      expect(
        preRun.view.characters.emberling,
        "the rank record is read as the §2.9.1 default",
      ).toEqual({ bestRunScore: 0, bestSurvivalTimeS: 0, runsCompleted: 0, tier: 0 });

      // ---- the empty direction: nothing is in the `characters` store
      // yet, read from the store itself. `saved().characterIds` already says
      // ["emberling"] here, which is exactly why it cannot be the durability claim.
      expect(
        await readCharacterStoreKeys(page),
        "no rank record is durable before the settle",
      ).toEqual([]);

      // ---- control: the READ path writes nothing either. `saved()` re-runs the
      // service's whole load pipeline, so this is not a trivial claim.
      expect((await journalOf(page)).readwriteTxStarted, "saved() must not write").toBe(0);

      // `R-9.3`: the Essence each lab run's kills bank, derived before any run is
      // driven. Only a certain drop chance has a value derivable without the run's
      // random stream, so that is asserted, not assumed.
      const killA = await labKillEssenceInPage(page, "a");
      const killB = await labKillEssenceInPage(page, "b");
      expect(killA.allDropsCertain && killB.allDropsCertain).toBe(true);
      // `R-15.6`: a Survival run also banks `floor(score / 100)`, on top of its kills' Essence.
      const ESSENCE_A = killA.essence + Math.floor(RUN_SCORE / SURVIVAL_ESSENCE_DIVISOR);
      const ESSENCE_B = killB.essence + Math.floor(RUN_SCORE_B / SURVIVAL_ESSENCE_DIVISOR);
      // Non-vacuity: run a must bank Essence, or a re-credit of it would add 0 and
      // the double-credit control below could not see it.
      expect(ESSENCE_A, "run a's kills bank no Essence").toBeGreaterThan(0);
      expect(
        killA.kills,
        "run a kills something, so the kill tally is not trivially 0",
      ).toBeGreaterThan(0);

      // ==================================================================
      // 1. Settle a short run — the guest settle, `12` §8.1.2's T5-alone case.
      // ==================================================================
      await clickAndWait(page, "drive-a", "data-save-lab-state", "settled");

      const runFacts = (await readWrites(page)).lastRun;
      expect(runFacts, "the lab holds the run it drove").not.toBeNull();
      // The payload is the real terminal payload with the headlessly measured
      // fields — not a synthesised one.
      expect(runFacts?.phase).toBe("RUN_RESULTS");
      expect(runFacts?.outcome).toBe("abandoned");
      expect(runFacts?.runSeed).toBe(SEED_A);
      expect(runFacts?.runTimeS).toBe(RUN_TIME_S);
      expect(runFacts?.survivalSeconds).toBe(RUN_TIME_S);
      expect(runFacts?.score).toBe(RUN_SCORE);
      expect(
        runFacts?.essenceEarned,
        "R-9.3 and R-15.6: the Essence run a's kills and its score banked",
      ).toBe(ESSENCE_A);
      expect(
        runFacts?.totalKills,
        "the run's real kill tally, as the lab's derivation counts it",
      ).toBe(killA.kills);

      const afterGuest = await readSaved(page);
      const guestJournal = await journalOf(page);
      expect(
        guestJournal.committedTx[CHARACTERS_TX] ?? 0,
        "the guest settle is exactly one committed rank-lane write",
      ).toBe(1);
      expect(guestJournal.puts.characters ?? 0, "one record put, no more").toBe(1);
      expect(
        guestJournal.committedTx?.[PROFILE_TX],
        "a guest settle writes NO account profile",
      ).toBeUndefined();
      expect(
        guestJournal.committedTx?.["settings+settings_backup"],
        "a settle touches no settings",
      ).toBeUndefined();
      // the whole instrument at this event. Nothing else committed — and
      // note `characters_backup` is NOT put here, because §9.2's one-deep promote
      // skips the backup when there is no previous record to promote,
      // even though the transaction spans both stores.
      expectJournalInstrument(guestJournal, "after the guest settle", {
        committedTx: { [CHARACTERS_TX]: 1 },
        readwriteTxStarted: 1,
        puts: { characters: 1 },
      });

      // the rank record is DURABLE — read from the store itself, not
      // from the lab's read set. Against the empty store read before the settle,
      // this is the live direction of the same measurement.
      expect(await readCharacterStoreKeys(page), "the rank key is really in the store").toEqual([
        F1_FRESH_STARTER_ID,
      ]);

      // The account half is byte-equal to the pre-run state — not "close": the
      // whole serialised document must match, and the independent path walk must
      // find nothing that moved. This is the guest direction of
      // the asymmetry (`12` §8.1.2 clause 1: the account half is suppressed).
      expect(
        JSON.stringify(afterGuest.profile),
        "the guest settle leaves the account half exactly as it was",
      ).toBe(JSON.stringify(preRun.view.profile));
      expect(
        changedPaths(preRun.view.profile, afterGuest.profile),
        "and moves no field of it, named or unnamed",
      ).toEqual([]);
      expect(
        changedPaths(preRun.view.settings, afterGuest.settings),
        "and writes no setting",
      ).toEqual([]);

      // The rank lane DID persist, carrying the two fields no rule lets it move.
      expect(afterGuest.characters.emberling).toEqual({
        bestRunScore: RUN_SCORE,
        bestSurvivalTimeS: RUN_TIME_S,
        runsCompleted: 0, // E-12.7: no rulebook row says when the count moves
        tier: 0, // E-12.1: no threshold is minted, so nothing crosses
      });

      // A guest settle EMITS NOTHING (`12` §8.1.2: "a guest settle emits
      // nothing, and a converted run's first and only emission is its T6 commit").
      const writesAfterGuest = await readWrites(page);
      expect(writesAfterGuest.laneD.RunResultCommitted ?? 0, "no emission before the commit").toBe(
        0,
      );
      expect(writesAfterGuest.guestSettles.written, "one rank write").toBe(1);
      expect(writesAfterGuest.converts.attempted, "no convert has been offered-and-taken").toBe(0);
      expectWriteAccounting(writesAfterGuest, "after the guest settle", {
        writePortCalls: { settleCharacterRank: 1, settleRun: 0, purchase: 0, saveSettings: 0 },
        guestSettles: { fired: 1, written: 1, unchanged: 0, rejected: 0 },
        converts: { attempted: 0, banked: 0, alreadySettled: 0 },
        runsDriven: 1,
        laneD: {},
      });

      // ==================================================================
      // 2. The convert — the account half folds, through the one queue.
      // ==================================================================
      await clickAndWait(page, "convert", "data-save-lab-convert", "banked");

      const afterConvert = await readSaved(page);
      const convertJournal = await journalOf(page);
      expect(
        convertJournal.committedTx[PROFILE_TX] ?? 0,
        "exactly one committed profile write for the convert",
      ).toBe(1);
      expect(
        convertJournal.committedTx[CHARACTERS_TX] ?? 0,
        "the convert merges with no second rank write",
      ).toBe(1);
      expect(convertJournal.puts.profile ?? 0, "one profile record put").toBe(1);
      // Whole instrument: two committed transactions in total on this page, and
      // the account write puts TWO records — the new profile plus the fixture
      // promoted into `profile_backup` by §9.2's one-deep rotation. The seeded
      // fixture puts the promote on the measured path.
      expectJournalInstrument(convertJournal, "after the convert", {
        committedTx: { [CHARACTERS_TX]: 1, [PROFILE_TX]: 1 },
        readwriteTxStarted: 2,
        puts: { characters: 1, profile: 1, profile_backup: 1 },
      });

      // Precisely the fold fields moved — no more (a stray write would show up),
      // no less (a no-op settle would show nothing, which is the R-15.4 defect).
      expect(changedPaths(preRun.view.profile, afterConvert.profile).sort()).toEqual(
        withEssenceFields(PROFILE_FOLD_FIELDS, ESSENCE_A),
      );
      // R-15.4: the run's whole `R-9.3` Essence lands on the balance and the total.
      expect(afterConvert.profile?.currency.essenceBalance).toBe(
        FIXTURE_ESSENCE_BALANCE + ESSENCE_A,
      );
      expect(afterConvert.profile?.statistics.totalEssenceEarned).toBe(
        (FIXTURE_STATISTICS["totalEssenceEarned"] ?? 0) + ESSENCE_A,
      );
      expect(afterConvert.profile?.lastSettledRunId).toBe(SEED_A);
      expect(afterConvert.profile?.statistics.totalRuns).toBe(1);
      expect(
        afterConvert.profile?.statistics.totalKills,
        "the converted run's kills land on the lifetime counter",
      ).toBe((FIXTURE_STATISTICS["totalKills"] ?? 0) + killA.kills);
      expect(afterConvert.profile?.statistics.bestRunScore).toBe(RUN_SCORE);
      expect(afterConvert.settings, "no settle writes settings").toEqual(preRun.view.settings);

      const writesAfterConvert = await readWrites(page);
      expect(
        writesAfterConvert.laneD.RunResultCommitted,
        "the commit emits exactly one RunResultCommitted",
      ).toBe(1);
      expect(writesAfterConvert.converts).toEqual({
        attempted: 1,
        banked: 1,
        alreadySettled: 0,
      });
      expectWriteAccounting(writesAfterConvert, "after the convert", {
        writePortCalls: { settleCharacterRank: 1, settleRun: 1, purchase: 0, saveSettings: 0 },
        guestSettles: { fired: 1, written: 1, unchanged: 0, rejected: 0 },
        converts: { attempted: 1, banked: 1, alreadySettled: 0 },
        runsDriven: 1,
        laneD: { RunResultCommitted: 1 },
      });

      // ---- the before-reload captures, BOTH kinds, before the JSON is written: the
      // §15.5-named fullPage artifact, and the canvas-region capture the content
      // thresholds are actually asserted on. Decoding the region here is
      // what lets the measured numbers ride into the JSON below, so the evidence on
      // disk carries the figures the gate checked rather than a comment claiming them.
      mkdirSync(ARTIFACTS, { recursive: true });
      const beforePng = resolve(ARTIFACTS, "M8-before-reload.png");
      const beforeRegionPng = resolve(ARTIFACTS, "M8-before-reload-canvas.png");
      await page.screenshot({ path: beforePng, fullPage: true });
      await canvasRegionCapture(page, beforeRegionPng);
      expect(statSync(beforePng).size, "M8-before-reload.png must be non-empty").toBeGreaterThan(0);
      expect(
        statSync(beforeRegionPng).size,
        "M8-before-reload-canvas.png must be non-empty",
      ).toBeGreaterThan(0);
      const beforeRegion = decodePngStats(beforeRegionPng, BACKGROUND);
      const beforeFull = decodePngStats(beforePng, BACKGROUND);
      expectCanvasRegionNonTrivial(beforeRegion, "before the reload");

      // ---- "record `saved()`" (§8).
      const recorded = JSON.stringify(
        {
          scenario: "14-testing.md §8 reload scenario / §15.5's M8 row",
          stage: "before-reload",
          saved: afterConvert,
          runFacts,
          accounting: writesAfterConvert,
          idbJournal: convertJournal,
          capture: {
            note:
              "canvas-region = element-scoped capture of the canvas bounding box, the " +
              "kind the content thresholds are asserted on (fullPage = the §15.5-named " +
              "artifact). The pixels measured are the mounted lab's own surface inside " +
              "the canvas box; this route renders no game content — see the spec header.",
            canvasRegion: beforeRegion,
            fullPage: beforeFull,
          },
          seededFixture: {
            note:
              "§6 test fixture written before the page booted (finding F1; progress and " +
              "settings added 2026-11-06 per fix-delta finding F-3) — invented values, " +
              "not earned progression.",
            essenceBalance: FIXTURE_ESSENCE_BALANCE,
            metaUpgradeLevels: FIXTURE_META_LEVELS,
            ownedCreatureIds: FIXTURE_OWNED_IDS,
            statistics: FIXTURE_STATISTICS,
            progress: FIXTURE_PROGRESS,
            settings: FIXTURE_SETTINGS,
          },
        },
        null,
        2,
      );
      const recordedPath = writeArtifact("M8-saved-before.json", `${recorded}\n`);

      // ==================================================================
      // 3. `page.reload()` → wait for boot → read back.
      // ==================================================================
      await page.reload();
      await expect(labSurface(page)).toHaveAttribute("data-save-lab-booted", "1", {
        timeout: 30_000,
      });

      // ---- control: the reload's own boot banks nothing. The journal is fresh
      // (init scripts re-run per navigation), so these counts are the reload's.
      const reloadJournal = await journalOf(page);
      expect(
        reloadJournal.readwriteTxStarted,
        "R-18.8: a boot/reload performs no durable write of its own",
      ).toBe(0);
      expect(reloadJournal.committedTx, "the reload commits nothing").toEqual({});
      expectJournalInstrument(reloadJournal, "after the reload", {
        committedTx: {},
        readwriteTxStarted: 0,
        puts: {},
      });

      const writesAfterReload = await readWrites(page);
      expect(
        writesAfterReload.boot.writePortCallsAtBoot,
        "the reloaded lab calls no write port at boot",
      ).toBe(0);
      expect(writesAfterReload.boot.profile, "the profile is now a real record").toBe("loaded");
      // The settings record SURVIVED the navigation as a durable record: this class
      // comes from the reloaded page's own `loadSettings()`, so `loaded` here means
      // the bytes on disk decoded clean — not the fixture riding a warm cache.
      expect(writesAfterReload.boot.settings, "the settings record is still a real record").toBe(
        "loaded",
      );
      expect(writesAfterReload.laneD.RunResultCommitted ?? 0, "a reload emits nothing").toBe(0);
      expectWriteAccounting(writesAfterReload, "after the reload", {
        writePortCalls: { settleCharacterRank: 0, settleRun: 0, purchase: 0, saveSettings: 0 },
        guestSettles: { fired: 0, written: 0, unchanged: 0, rejected: 0 },
        converts: { attempted: 0, banked: 0, alreadySettled: 0 },
        runsDriven: 0,
        laneD: {},
      });

      // the rank key SURVIVED the navigation, read out of the store and
      // not out of the lab's read set.
      expect(
        await readCharacterStoreKeys(page),
        "the rank key is still durable across the navigation",
      ).toEqual([F1_FRESH_STARTER_ID]);

      // ---- the gate's headline: deep equality on every field.
      const afterReload = await readSaved(page);
      for (const group of ["essence", "unlocks", "permanentUpgradeLevels", "statistics"] as const) {
        expect(
          creditFields(afterReload)[group],
          `saved() must deep-equal the recorded value on ${group}`,
        ).toEqual(creditFields(afterConvert)[group]);
      }
      expect(
        afterReload,
        "§15.5: PASS iff the before/after JSON deep-equals on EVERY field",
      ).toEqual(afterConvert);
      expect(changedPaths(afterConvert, afterReload)).toEqual([]);

      // ---- the per-group asserts that make the fixture earn its keep.
      // Each group the fixture moved OFF its F1-fresh default must still be off it
      // after the reload. Both halves are assertions and both can fail: a load that
      // dropped the domain and re-defaulted it (§7.4's repair shape) reads the fresh
      // value, which reddens the `not.toBe` AND misses the exact value. The full
      // document deep-equal above stays exactly where it was.
      expect(
        afterReload.profile?.currency.essenceBalance,
        "essence: the §15.5 group carries the seeded balance plus run a's banked Essence across the reload",
      ).toBe(FIXTURE_ESSENCE_BALANCE + ESSENCE_A);
      expect(
        afterReload.profile?.currency.essenceBalance,
        "essence: a dropped-and-re-defaulted D1 would read the fresh default 0",
      ).not.toBe(F1_FRESH_ESSENCE_BALANCE);
      expect(
        afterReload.profile?.metaUpgrades.levels,
        "permanent-upgrade levels: the seeded levels carry across the reload",
      ).toEqual(FIXTURE_META_LEVELS);
      expect(
        afterReload.profile?.metaUpgrades.levels,
        "levels: a dropped-and-re-defaulted D2 would read the all-zero default",
      ).not.toEqual(F1_FRESH_META_LEVELS);
      expect(
        afterReload.profile?.unlocks.ownedCreatureIds,
        "unlocks: both seeded ids carry across the reload",
      ).toEqual(FIXTURE_OWNED_IDS);
      expect(
        afterReload.profile?.unlocks.ownedCreatureIds,
        "unlocks: a dropped-and-re-defaulted D3 would read starter-only",
      ).not.toEqual(F1_FRESH_OWNED_IDS);
      expect(
        afterReload.profile?.statistics,
        "statistics: non-default at capture via the seeded creaturesUnlocked (2 vs the " +
          "fresh 1) AND moved off it again by the convert (totalRuns 1, bestRunScore RUN_SCORE, " +
          "playtime, best survival) — see the header: this group discriminates from BOTH " +
          "the fixture and the fold",
      ).not.toEqual(F1_FRESH_STATISTICS);
      // …and the two groups D5 and D6, held to the same standard: exact value AND `.not`-equality to the fresh default, so an
      // unscoped drop-and-re-default of D5 or D6 reddens the gate on both halves.
      expect(
        afterReload.profile?.progress,
        "progress: the seeded two-entry stages map — including its optional " +
          "firstCompletedAt stamp — carries across the reload",
      ).toEqual(FIXTURE_PROGRESS);
      expect(
        afterReload.profile?.progress,
        "progress: a dropped-and-re-defaulted D5 would read the fresh { stages: {} }",
      ).not.toEqual(F1_FRESH_PROGRESS);
      expect(
        afterReload.settings,
        "settings: all three seeded D6 fields (1.5 / hard / true) carry across the reload",
      ).toEqual(FIXTURE_SETTINGS);
      expect(
        afterReload.settings,
        "settings: a dropped-and-re-defaulted D6 would read defaultSettings() " +
          "(1.0 / normal / false)",
      ).not.toEqual(F1_FRESH_SETTINGS);

      // ---- the after-reload captures, both kinds, before the JSON is written (the
      // measured numbers ride into the artifact).
      const afterPng = resolve(ARTIFACTS, "M8-after-reload.png");
      const afterRegionPng = resolve(ARTIFACTS, "M8-after-reload-canvas.png");
      await page.screenshot({ path: afterPng, fullPage: true });
      await canvasRegionCapture(page, afterRegionPng);
      expect(statSync(afterPng).size, "M8-after-reload.png must be non-empty").toBeGreaterThan(0);
      expect(
        statSync(afterRegionPng).size,
        "M8-after-reload-canvas.png must be non-empty",
      ).toBeGreaterThan(0);
      const afterRegion = decodePngStats(afterRegionPng, BACKGROUND);
      const afterFull = decodePngStats(afterPng, BACKGROUND);
      expectCanvasRegionNonTrivial(afterRegion, "after the reload");
      // The named fullPage artifact is the same page the region was measured on: it
      // contains that region, so it cannot hold fewer distinct colours than it does.
      expect(
        beforeFull.distinctColours >= beforeRegion.distinctColours,
        `the before artifact (${beforeFull.distinctColours} colours) must contain at least the ` +
          `region's ${beforeRegion.distinctColours}`,
      ).toBe(true);
      expect(
        afterFull.distinctColours >= afterRegion.distinctColours,
        `the after artifact (${afterFull.distinctColours} colours) must contain at least the ` +
          `region's ${afterRegion.distinctColours}`,
      ).toBe(true);

      // ---- `deepEqualsRecorded` is COMPUTED, never a typed-in literal — from the
      // before-reload artifact as it stands ON DISK, by the same
      // independent path walk the gate uses — and the after file is written only
      // AFTER that comparison. The file-vs-file comparison below then re-runs on the
      // final bytes, so nothing in the artifact is a claim the gate did not make.
      const beforeArtifact = JSON.parse(readFileSync(recordedPath, "utf8")) as {
        saved: DurableView;
        stage: string;
      };
      expect(beforeArtifact.stage).toBe("before-reload");
      const deepEqualsRecorded = changedPaths(beforeArtifact.saved, afterReload).length === 0;
      expect(
        deepEqualsRecorded,
        "the recorded document read back off disk must differ from the reloaded read on no path",
      ).toBe(true);

      // §15.5's M8 row names the four artifacts, and this is the second of them:
      // `M8-saved-after.json` (the recorded value read back after the reload).
      const afterPath = writeArtifact(
        "M8-saved-after.json",
        `${JSON.stringify(
          {
            scenario: "14-testing.md §8 reload scenario / §15.5's M8 row",
            stage: "after-reload",
            saved: afterReload,
            accounting: writesAfterReload,
            idbJournal: reloadJournal,
            deepEqualsRecorded,
            capture: {
              note:
                "canvas-region = element-scoped capture of the canvas bounding box, the " +
                "kind the content thresholds are asserted on (fullPage = the §15.5-named " +
                "artifact). The pixels measured are the mounted lab's own surface inside " +
                "the canvas box; this route renders no game content — see the spec header.",
              canvasRegion: afterRegion,
              fullPage: afterFull,
            },
          },
          null,
          2,
        )}\n`,
      );
      // §6: read back what was written, and let the two FILES on disk be the
      // things compared — that is the pair §15.5's PASS line speaks of, so the
      // gate is about the artifacts and not only about in-memory values.
      const afterArtifact = JSON.parse(readFileSync(afterPath, "utf8")) as {
        saved: DurableView;
        stage: string;
        deepEqualsRecorded: boolean;
      };
      expect(afterArtifact.stage).toBe("after-reload");
      expect(
        afterArtifact.deepEqualsRecorded,
        "the flag written into the artifact is the computed one, not a typed literal",
      ).toBe(true);
      expect(
        afterArtifact.saved,
        "M8-saved-after.json must deep-equal M8-saved-before.json on every field",
      ).toEqual(beforeArtifact.saved);
      expect(changedPaths(beforeArtifact.saved, afterArtifact.saved)).toEqual([]);

      // ==================================================================
      // 4. The double-credit control, direction 1: the SAME run again must bank
      //    nothing. Direction 2 follows immediately after; only the pair
      //    distinguishes "the guard works" from "the settle path is a no-op".
      //    Both arms live in THIS scenario because they must share one store: a
      //    second test would get a fresh IndexedDB and could not re-deliver a run
      //    that a previous test had already banked.
      // ==================================================================
      await clickAndWait(page, "drive-a", "data-save-lab-state", "settled");
      const redrive = (await readWrites(page)).lastRun;
      // Re-driving the seed across a reload reproduces the payload exactly —
      // which is what makes "the same run was re-delivered" a fact rather than
      // an assumption (`AGENTS.md` §4).
      expect(redrive).toEqual(runFacts);

      const afterRedrive = await readSaved(page);
      expect(
        afterRedrive.characters.emberling,
        "the rank fold is a max-fold of the same payload, so it writes no new bytes",
      ).toEqual(afterReload.characters.emberling);
      // The journal re-installed itself on reload, so this count is the POST-RELOAD
      // page's alone: a re-delivered run's rank fold is a max-fold of bytes that
      // are already on disk, so the T5 port takes its no-op arm
      // (`written: false, reason: "unchanged"`) and commits NOTHING. §8.1's "a
      // durable write happens on exactly six events" is honoured by not writing
      // when the event changes no value.
      expect(
        (await journalOf(page)).committedTx[CHARACTERS_TX] ?? 0,
        "the re-delivered rank fold changed nothing, so it committed nothing",
      ).toBe(0);
      // not just the rank-lane key — the WHOLE post-reload journal is
      // still empty, so no stray write of any kind happened on this page either.
      expectJournalInstrument(await journalOf(page), "after the re-delivered drive", {
        committedTx: {},
        readwriteTxStarted: 0,
        puts: {},
      });
      expectWriteAccounting(await readWrites(page), "after the re-delivered drive", {
        writePortCalls: { settleCharacterRank: 1, settleRun: 0, purchase: 0, saveSettings: 0 },
        guestSettles: { fired: 1, written: 0, unchanged: 1, rejected: 0 },
        converts: { attempted: 0, banked: 0, alreadySettled: 0 },
        runsDriven: 1,
        laneD: {},
      });
      // one key, unchanged — no second record snuck in on the re-drive.
      expect(
        await readCharacterStoreKeys(page),
        "the store still holds exactly one rank key",
      ).toEqual([F1_FRESH_STARTER_ID]);

      await clickAndWait(page, "convert", "data-save-lab-convert", "already-settled");
      const dupJournal = await journalOf(page);
      expect(
        dupJournal.committedTx[PROFILE_TX] ?? 0,
        "R-15.4/§11.1: a re-delivered run writes the profile ZERO more times",
      ).toBe(0);
      expect(
        dupJournal.puts.profile,
        "no profile record put for a rejected settle",
      ).toBeUndefined();
      const writesAfterDup = await readWrites(page);
      expect(writesAfterDup.converts, "the guard reported the duplicate").toEqual({
        attempted: 1,
        banked: 0,
        alreadySettled: 1,
      });
      expect(writesAfterDup.laneD.RunResultCommitted ?? 0, "and emitted nothing for it").toBe(0);
      // the rejected convert leaves the whole post-reload journal empty —
      // no profile write, no settings write, no quarantine add, no abort, nothing on
      // any other store. This is the arm that catches a guard that "reports" the
      // duplicate but still writes.
      expectJournalInstrument(dupJournal, "after the rejected re-delivery", {
        committedTx: {},
        readwriteTxStarted: 0,
        puts: {},
      });
      expectWriteAccounting(writesAfterDup, "after the rejected re-delivery", {
        writePortCalls: { settleCharacterRank: 1, settleRun: 1, purchase: 0, saveSettings: 0 },
        guestSettles: { fired: 1, written: 0, unchanged: 1, rejected: 0 },
        converts: { attempted: 1, banked: 0, alreadySettled: 1 },
        runsDriven: 1,
        laneD: {},
      });
      expect(await readSaved(page), "nothing moved in the durable state").toEqual(afterReload);

      // ==================================================================
      // 5. The double-credit control, direction 2: a DIFFERENT run immediately
      //    after must credit — exactly one write, one emission, one credit. With
      //    the arm above this is the pair that distinguishes "§11.1's guard
      //    works" from "the settle path is a permanent no-op", and it also proves
      //    the instrument can see a real write (AGENTS §6: the control variable
      //    must actually vary the thing it claims to vary).
      // ==================================================================
      await clickAndWait(page, "drive-b", "data-save-lab-state", "settled");
      const secondRun = (await readWrites(page)).lastRun;
      expect(secondRun?.runSeed, "a different seed is a different run").toBe(SEED_B);
      await clickAndWait(page, "convert", "data-save-lab-convert", "banked");

      const secondJournal = await journalOf(page);
      expect(
        secondJournal.committedTx[PROFILE_TX] ?? 0,
        "a different run commits exactly ONE profile write",
      ).toBe(1);
      expect(secondJournal.puts.profile ?? 0, "one profile record put").toBe(1);
      expect(
        secondJournal.committedTx[CHARACTERS_TX] ?? 0,
        "measured, and pinned by src/app/dev/save-lab-run.test.ts: " +
          "seed b scores below seed a, and the rank record keeps the best, so seed b's fold is " +
          "byte-identical to what seed a already wrote. The rank lane commits nothing " +
          "here — which is precisely why the double-credit control keys on the account " +
          "lane, where the two runs DO differ.",
      ).toBe(0);

      const writesAfterSecond = await readWrites(page);
      // These counters are per page, and this is the post-reload page: one
      // rejected re-delivery, then one banked convert. The DURABLE counters are
      // the ones that span the reload, and the gap between the two views is
      // itself the double-credit evidence.
      expect(writesAfterSecond.converts, "the second run banked").toEqual({
        attempted: 2,
        banked: 1,
        alreadySettled: 1,
      });
      expect(
        writesAfterSecond.laneD.RunResultCommitted,
        "exactly one RunResultCommitted on this page — the rejected re-delivery emitted none",
      ).toBe(1);
      // the whole instrument for the banked run — exactly one committed
      // transaction (the profile pair), two records put (the new profile and the
      // previous one rotated into `profile_backup`), and the rank lane still at zero.
      expectJournalInstrument(secondJournal, "after the second run banks", {
        committedTx: { [PROFILE_TX]: 1 },
        readwriteTxStarted: 1,
        puts: { profile: 1, profile_backup: 1 },
      });
      expectWriteAccounting(writesAfterSecond, "after the second run banks", {
        writePortCalls: { settleCharacterRank: 2, settleRun: 2, purchase: 0, saveSettings: 0 },
        guestSettles: { fired: 2, written: 0, unchanged: 2, rejected: 0 },
        converts: { attempted: 2, banked: 1, alreadySettled: 1 },
        runsDriven: 2,
        laneD: { RunResultCommitted: 1 },
      });
      expect(await readCharacterStoreKeys(page), "and the rank store still holds one key").toEqual([
        F1_FRESH_STARTER_ID,
      ]);

      const credited = await readSaved(page);
      expect(
        credited.profile?.statistics.totalRuns,
        "durable: one run banked before the reload and one after — the rejected " +
          "re-delivery added nothing, even though this page's own counter says attempted 2",
      ).toBe(2);
      expect(credited.profile?.lastSettledRunId).toBe(SEED_B);
      expect(credited.profile?.statistics.totalPlaytimeS).toBeCloseTo(2 * RUN_TIME_S, 9);
      expect(
        credited.profile?.currency.essenceBalance,
        "the essence lane credits each banked run's R-9.3 Essence exactly once: the seeded " +
          "balance plus run a's and run b's, across two banks and a reload. A re-credited " +
          "run a would add its Essence twice; a dropped-and-re-defaulted D1 would read 0.",
      ).toBe(FIXTURE_ESSENCE_BALANCE + ESSENCE_A + ESSENCE_B);
      expect(
        credited.profile?.currency.essenceBalance,
        "and still not the fresh default, two banks and one reload later",
      ).not.toBe(F1_FRESH_ESSENCE_BALANCE);
      expect(
        changedPaths(afterReload.profile, credited.profile).sort(),
        "the second bank moved exactly the counter fields (kills when run b made any), and the Essence fields when run b banked any",
      ).toEqual(
        withEssenceFields(
          [
            "lastSettledRunId",
            ...(killB.kills > 0 ? ["statistics.totalKills"] : []),
            "statistics.totalPlaytimeS",
            "statistics.totalRuns",
          ],
          ESSENCE_B,
        ),
      );

      // ==================================================================
      // 6. Both §15.5-named PNGs exist and are non-empty (§15.5's PASS half,
      //    "both PNGs exist"), and they are tied to the measured captures: the
      //    fullPage artifact contains the canvas region it was taken beside, so it
      //    must hold at least as many non-background pixels as that region did.
      //    The content thresholds themselves were asserted on the canvas-REGION
      //    captures — the same capture kind the §15.4 flat control
      //    uses, which is what makes the pair a control instead of two unrelated
      //    measurements. Measured values travel inside both JSON artifacts, under
      //    `capture`, so the figures are on disk rather than only in a comment.
      // ==================================================================
      for (const png of [beforePng, afterPng, beforeRegionPng, afterRegionPng]) {
        expect(
          statSync(png).size,
          `${png.split("/").pop()} must exist and be non-empty (§15.5's PASS line)`,
        ).toBeGreaterThan(0);
      }
      expect(
        beforeFull.nonBackgroundPixels >= beforeRegion.nonBackgroundPixels,
        `the before artifact measured ${beforeFull.nonBackgroundPixels} non-background px, the ` +
          `region inside it measured ${beforeRegion.nonBackgroundPixels} — a capture that ` +
          `contains a region cannot measure fewer`,
      ).toBe(true);
      expect(
        afterFull.nonBackgroundPixels >= afterRegion.nonBackgroundPixels,
        `the after artifact measured ${afterFull.nonBackgroundPixels} non-background px, the ` +
          `region inside it measured ${afterRegion.nonBackgroundPixels}`,
      ).toBe(true);

      // The terminal journal bound. ~15 assertions run AFTER the last journal bound
      // above, and that tail includes a `readSaved()` whose read path CAN write on
      // a CORRUPT record — `getCharacter`'s repaired arm writes the repaired doc
      // and the F6-fresh recovery arm re-puts a
      // default, both firing only when a record EXISTS but decodes
      // bad with no good backup. A plain miss writes nothing: raw `undefined`
      // returns F1-fresh with `writeBack: false`. Neither arm is
      // legal on this clean path, so a same-key re-put triggered by a trailing
      // read would otherwise go uncounted. Re-read the instrument once and hold it
      // to the SAME exact whole map as the last bound above (same helper, same
      // expected values): this bound pins that no such write occurs — a
      // legitimate-looking trailing write reddens this gate on purpose, and that
      // is the point, not something to relax.
      expectJournalInstrument(await journalOf(page), "at the end of the gate", {
        committedTx: { [PROFILE_TX]: 1 },
        readwriteTxStarted: 1,
        puts: { profile: 1, profile_backup: 1 },
      });

      assertNoErrors(diagnostics);
    },
  );

  /**
   * The gate's other direction: the lab must be **absent** where it is not
   * asked for. Two things depend on this. `14` §15.4's vacuity requirement — a
   * spec that passes when its surface is missing is asserting nothing — and the
   * shipping `/` route, which shows the Start screen and nothing of a lab. A save
   * lab that mounted unconditionally would put a test surface in front of the
   * player, so the gate is asserted, not hoped for (`AGENTS.md` §6: test both
   * directions).
   */
  test("@M8 gate control: the lab and the test API exist only behind ?save=1", async ({ page }) => {
    // Direction 1: the shipping route publishes nothing and mounts nothing.
    await page.goto("/");
    await expect(page.locator("[data-save-lab]")).toHaveCount(0);
    // The shipping route is the player's Start screen, not a lab surface.
    await expect(page.getByTestId("start-screen")).toBeVisible();
    const bare = await page.evaluate(() =>
      typeof (window as unknown as { __horden?: unknown }).__horden !== "undefined"
        ? "published"
        : "absent",
    );
    expect(bare, "window.__horden must not exist on the bare route").toBe("absent");
    await expect(
      readSaved(page),
      "the saved() read must FAIL where the lab did not mount — the main spec's " +
        "assertions are not vacuous",
    ).rejects.toThrow();

    // Direction 2: the lab route mounts the real surface with real controls.
    await page.goto(LAB_URL);
    await expect(labSurface(page)).toHaveAttribute("data-save-lab-booted", "1", {
      timeout: 30_000,
    });
    await expect(control(page, "drive-a")).toBeEnabled();
    await expect(control(page, "drive-b")).toBeEnabled();
    // §5's legal partial state: the convert is offered only from the results
    // step, so it starts visibly disabled rather than rendering as a button
    // that does nothing (§8.1.2's reachability rule).
    await expect(control(page, "convert")).toBeDisabled();
    // The main scenario seeds `profile` AND `settings`, so the "a virgin store reads F1-fresh on every record, writing nothing" claim
    // lives HERE — this test gets a fresh browser context, the fixture never runs on
    // it, and every boot class below is a read of an EMPTY store.
    const virginBoot = await readWrites(page);
    expect(
      virginBoot.boot,
      "with nothing seeded, all three read paths report F1-fresh and boot writes nothing",
    ).toEqual({
      profile: "F1-fresh",
      settings: "F1-fresh",
      characters: { [F1_FRESH_STARTER_ID]: "F1-fresh" },
      writePortCallsAtBoot: 0,
    });
    // `saved().characterIds` is the LAB's read set, not a durable
    // enumeration — `save-lab.ts`/ build it from `knownCharacterIds`, the ids
    // this page has asked `getCharacter` for, so it answers `["emberling"]` on a page
    // whose `characters` store is provably empty. Echoing that literal proved nothing.
    // Both halves are asserted now: what the lab claims, and what IndexedDB actually
    // holds. The durable direction — the key REALLY there after a settle and across a
    // reload — is asserted in the main scenario, where it is a fact about bytes.
    const freshView = await readSaved(page);
    expect(freshView.characterIds, "the lab reports the character it read during boot").toEqual([
      F1_FRESH_STARTER_ID,
    ]);
    expect(
      await readCharacterStoreKeys(page),
      "…while the durable characters store holds NOTHING: §6.8's defaults are read, never " +
        "written. That gap between the two reads is exactly why characterIds was the wrong " +
        "durability claim.",
    ).toEqual([]);
  });

  /**
   * `14` §15.4's empty-document control, run against **this** spec's own
   * instrument: a server serving an empty document must make the M8 read fail.
   * Plus the triviality half of the PNG metric — a capture of a genuinely flat
   * page must decode to one colour and zero non-background pixels, so a blank
   * `M8-*.png` could not pass the main test's thresholds — captured with the SAME
   * instrument the thresholds run on. And the half that was missing
   * entirely: a demonstration that the zero-console-errors clause can
   * actually fire, and that the collector survives a navigation.
   */
  test("@M8 vacuity control: an empty document and a flat capture both fail the M8 assertions", async ({
    page,
  }) => {
    const diagnostics: PageDiagnostics = collectErrors(page);
    await installIdbJournal(page);
    // §15.4's procedure, verbatim: run the spec against a server serving an
    // empty document. The control variable must actually vary (AGENTS §6), so
    // first prove the app bundle is genuinely not being served.
    await page.route("**/", (route) => {
      void route.fulfill({ contentType: "text/html", body: "<!doctype html><title></title>" });
    });
    await page.goto("/");
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator("script[src='/src/app/main.tsx']")).toHaveCount(0);
    await expect(labSurface(page)).toHaveCount(0);
    await expect(readSaved(page), "the M8 spec must FAIL on an empty document").rejects.toThrow();

    // ---- instrument self-test (AGENTS §6: prove the control variable actually
    // varies). Every "zero writes" assertion in the main scenario is a null
    // result, and a null result is only evidence once the same instrument has
    // been shown to count a write. This opens a SCRATCH database — a different
    // database from the save layer's, so it cannot inflate the gate's counts —
    // writes one record in one readwrite transaction, and requires the journal
    // to have seen exactly that, while the save stores stay at zero.
    await page.unroute("**/");
    await page.setViewportSize({ width: 1288, height: 900 });
    await page.goto(LABLESS_URL);
    await expect(page.locator("canvas")).toHaveCount(1);
    await page.evaluate(
      () =>
        new Promise<void>((resolvePromise, rejectPromise) => {
          const request = indexedDB.open("m8-instrument-control", 1);
          request.onupgradeneeded = () => {
            request.result.createObjectStore("scratch");
          };
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction("scratch", "readwrite");
            tx.objectStore("scratch").put("a-value", "a-key");
            tx.oncomplete = () => {
              db.close();
              resolvePromise();
            };
            tx.onerror = () => {
              db.close();
              rejectPromise(new Error("scratch transaction failed"));
            };
          };
          request.onerror = () => rejectPromise(new Error("scratch database failed to open"));
        }),
    );
    const probe = await journalOf(page);
    expect(probe.readwriteTxStarted, "the journal sees a readwrite transaction").toBe(1);
    expect(probe.committedTx.scratch, "and sees that it committed").toBe(1);
    expect(probe.otherStoreCalls, "counted as a non-save store, not as a save write").toBe(1);
    expect(probe.puts, "and the save stores are still untouched").toEqual({});

    // ---- the zero-console-errors clause, SHOWN ABLE TO FAIL.
    // The main scenario's `assertNoErrors` only proves something if it can observe an
    // injected `console.error` or `pageerror`, and if its listeners survive a
    // navigation. Both halves are measured here, with the same collector the main
    // scenario uses.
    expect(diagnostics.errors, "nothing has errored on this page so far").toEqual([]);
    await page.evaluate((message: string) => console.error(message), ERROR_PROBE_CONSOLE);
    await page.evaluate(
      (message: string) =>
        new Promise<void>((resolvePromise) => {
          // Thrown outside the evaluate's own promise chain, so it reaches the page
          // as a genuine uncaught exception (a `pageerror`) rather than as this
          // call's rejection. The probe text travels as the evaluate ARGUMENT: a
          // page-side function is serialized by source and cannot close over a
          // Node-side constant.
          window.setTimeout(() => {
            throw new Error(message);
          }, 0);
          resolvePromise();
        }),
      ERROR_PROBE_PAGEERROR,
    );
    // Delivery is out of band (CDP), so the wait is a poll; the CONTENT assertion is
    // the strict one — exactly these two, nothing else, order-insensitive because the
    // two arrive over different channels.
    await expect
      .poll(() => diagnostics.errors.length, {
        message: "the injected console.error and pageerror must both be collected",
        timeout: 10_000,
      })
      .toBe(2);
    expect(
      [...diagnostics.errors].sort(),
      "exactly the two injected errors arrive — the collector neither drops nor invents",
    ).toEqual(
      [`console.error: ${ERROR_PROBE_CONSOLE}`, `pageerror: ${ERROR_PROBE_PAGEERROR}`].sort(),
    );

    // …and it survives a navigation: the collector lives in Node, and after a real
    // `page.reload()` a fresh error is STILL collected, alongside the two already in
    // the array. Without this, the main scenario's zero-error clause across
    // `page.reload()` could have been watching a dead listener set.
    await page.reload();
    await expect(page.locator("canvas")).toHaveCount(1);
    expect(
      diagnostics.errors.length,
      "the two errors collected before the navigation are still there",
    ).toBe(2);
    await page.evaluate((message: string) => console.error(message), ERROR_PROBE_AFTER_RELOAD);
    await expect
      .poll(() => diagnostics.errors.length, {
        message: "the console listener still fires after page.reload()",
        timeout: 10_000,
      })
      .toBe(3);
    expect(
      diagnostics.errors[2],
      "and the post-navigation error is the third one collected, in order",
    ).toBe(`console.error: ${ERROR_PROBE_AFTER_RELOAD}`);

    // ---- the flat-capture control (`14` §15.4's triviality half), captured and
    // decoded EXACTLY the way the main scenario captures and decodes the thing it
    // thresholds: an element-scoped capture of the canvas clipped to its bounding box,
    // the same helper, the same background colour, the same `PNG_MIN_*` constants.
    // The gate and the control must use the same capture kind: a `fullPage` gate
    // capture against a canvas-only control would vary the lab AND the measurement
    // at once, and the lab's budget would be payable by the page background that
    // lies outside the canvas.
    mkdirSync(ARTIFACTS, { recursive: true });
    const flatPath = resolve(ARTIFACTS, "M8-control-flat-canvas.png");
    await canvasRegionCapture(page, flatPath);
    const flat = decodePngStats(flatPath, BACKGROUND);
    expect(
      flat.nonBackgroundPixels,
      `a lab-less canvas-region capture (${flat.width}x${flat.height}) reads as blank`,
    ).toBe(0);
    expect(flat.distinctColours, "one flat colour, per 15 §5 M0").toBe(1);
    // The closing claim, now about what the gate actually measures: the main scenario
    // asserts `> PNG_MIN_NON_BACKGROUND` and `> PNG_MIN_COLOURS` on THIS capture kind,
    // and a capture of this kind fails BOTH — which is what makes the pair a control
    // instead of two unrelated numbers.
    expect(
      flat.nonBackgroundPixels > PNG_MIN_NON_BACKGROUND,
      `the gate's pixel threshold must EXCLUDE a lab-less canvas-region capture ` +
        `(measured ${flat.nonBackgroundPixels} of ${flat.width * flat.height} px; the lab side's ` +
        `measured figures are in the two JSON artifacts, under capture.canvasRegion)`,
    ).toBe(false);
    expect(
      flat.distinctColours > PNG_MIN_COLOURS,
      `the gate's colour threshold must EXCLUDE it too (measured ${flat.distinctColours} colour)`,
    ).toBe(false);
    // Stated plainly, because the numbers above invite the wrong reading: the lab-side
    // region's non-background pixels are the lab's OWN painted surface lying inside the
    // canvas box. This route renders no game content into the canvas at all — its
    // pixels read 1 colour / 0 non-background at boot, after a driven run, after the
    // convert and after a reload — so what this control earns is "the gate ran against
    // the mounted lab, not a blank document", which is §15.4's requirement of a capture
    // and §15.5's own stated use for a PNG (`14-testing.md`). The persistence claim
    // is the JSON deep-equal and the write journal, not these pixels.
  });
});
