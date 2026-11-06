/**
 * `app/dev/save-lab.ts` — the M8.1 dev save lab: a dev-gated surface that boots
 * the real `SaveService` on the browser's real IndexedDB, drives the real sim to
 * a frozen `RunResult` (`./save-lab-run`), fires the guest settle, and offers
 * the owner-decided "keep progress?" conversion as a real clickable action
 * (`12-save.md` §8.1.2 owner decision O-2, 2026-11-05; `14-testing.md` §8's
 * reload scenario and §15.5's M8 row; `docs/evidence/M8.1/MOUNT-RUN.md`).
 *
 * **This is a lab, not a player screen, and it says so on screen.** `14` §15.5
 * assigns M8 the persistence evidence and `15` §3.1 assigns the *browser
 * surface* of a pre-playable milestone to a dev-gated lab (the M2–M5 feel-check
 * harness precedent, D-11's gating mechanism). Building the real run/results UI
 * is M7/M9's, not this task's, and a fake results screen is forbidden outright
 * (`AGENTS.md` §5). So the surface is labelled `DEV SURFACE`, gated on
 * `import.meta.env.DEV` **and** `?save=1`, reached only through `main.tsx`'s
 * existing DEV-guarded dynamic import — which keeps this whole graph out of a
 * production bundle (D-11, `15` §5 M1's "tree-shaken, not merely hidden"). The
 * gating is also load-bearing for `14` §15.4's controls: the shipping `/` route
 * stays free of buttons (`tests/browser/m0-canvas.assert.ts`'s
 * `FORBIDDEN_UI_SELECTORS`), and `window.__horden` stays absent there.
 *
 * **Every control does something.** Four real `<button>`s with handlers, in the
 * `dev-entry.ts` idiom ("real DOM buttons with handlers, not labels that do
 * nothing (`AGENTS.md` §5)"): drive run `a`, drive run `b`, convert, re-deliver.
 * A control that renders and does nothing is fake functionality; a control that
 * is disabled and labelled is the legal partial state — the convert control
 * starts disabled and says why (`"run a drive first"`), because T6 is reachable
 * only from the results step (§8.1.2's reachability rule, R-18.8). The
 * re-deliver control likewise stays disabled until a convert has ACTUALLY
 * happened (`converts.attempted > 0`), with its reason on the title:
 * first-clicked it would BE the first delivery — banking while labelled a
 * re-delivery that must no-op — corrupting the double-credit measurement it
 * exists to take.
 *
 * **The two durable lanes, kept apart on purpose.** A driven run ends → the
 * guest settle fires, writing `characters[charId]` and nothing else (§8.1.2
 * clause 1; `SaveService.settleCharacterRank`), emitting nothing (clause: "a
 * guest settle emits nothing"). Only the convert click folds the account half
 * (D1–D5 + `lastSettledRunId`) through the existing `settleRun` queue — that IS
 * T6's shape ("the same shape as T1's account half", §8.1.2 clause 3), and this
 * mount deliberately does not add a second account-write port to the service to
 * rename it.
 *
 * **Determinism (`AGENTS.md` §4).** Nothing on this path reads a wall clock,
 * `Math.random` or `performance.now`. The run driver is headless-deterministic;
 * the only non-determinism in the file is *which* control the operator clicked.
 */

import type { RunResult } from "@/sim";
import {
  SaveService,
  type CharacterDoc,
  type LaneDEventKind,
  type LoadResult,
  type ProfileDoc,
  type SettingsDoc,
} from "@/services/save";
import {
  SAVE_LAB_CREATURE_ID,
  SAVE_LAB_RUN_KEYS,
  SAVE_LAB_TICKS,
  driveSaveLabRun,
  type SaveLabRun,
  type SaveLabRunKey,
} from "./save-lab-run";

/** The URL parameter the lab is opt-in behind, alongside the DEV flag (D-11). */
export const SAVE_LAB_PARAM = "save";
/** The marker string `15` §5-style greps look for, and the class/marker prefix. */
export const SAVE_LAB_MARKER = "dev-save-lab";
/** Set on the surface once boot has completed — the spec's "wait for boot". */
export const SAVE_LAB_BOOTED_ATTRIBUTE = "data-save-lab-booted";
/** The state machine's current step, mirrored to an attribute so a browser spec
 * waits on the machine rather than on a status string it would have to parse.
 * `booting` → `booted` → (`busy` →) `settled` → `converted` | `already-settled`. */
export const SAVE_LAB_STATE_ATTRIBUTE = "data-save-lab-state";
/** The last T5 (guest-settle) outcome: `written` | `unchanged` | `rejected`. */
export const SAVE_LAB_RANK_WRITE_ATTRIBUTE = "data-save-lab-rank-write";
/** The last T6 (convert) outcome: `banked` | `already-settled` | `rejected`. */
export const SAVE_LAB_CONVERT_ATTRIBUTE = "data-save-lab-convert";
/** The `runSeed` of the payload the lab currently holds, as a string. */
export const SAVE_LAB_HELD_SEED_ATTRIBUTE = "data-save-lab-held-seed";

/** Whether the URL asks for the lab. `1` is required, as with `?debug=1`/`?feel=1`. */
export function urlRequestsSaveLab(search: URLSearchParams): boolean {
  return search.get(SAVE_LAB_PARAM) === "1";
}

/** Whether the build-time flag allows the lab at all (`D-11`). */
export function buildAllowsSaveLab(dev: boolean | undefined): boolean {
  return dev === true;
}

/* ------------------------------------------------------------------ *
 * the D8 fold the guest settle writes                                  *
 * ------------------------------------------------------------------ */

/**
 * Fold a frozen `RunResult` onto a `CharacterDoc` — the D8 half of a settle
 * (`12-save.md` §2.9.1's four fields, §2.9.2's "an aggregate of a finished run
 * … is a legal D8 field, written at settle").
 *
 * **Two of the four fields are deliberately not folded, and that is not an
 * oversight — it is the no-invention rule (`AGENTS.md` §1):**
 *
 * - `tier` is **carried unchanged**. The tier's "names, thresholds and
 *   effects are `05`'s … and the numbers are `01`'s" (§2.9.1), and E-12.1
 *   records that they were never minted. A tier crossing needs a threshold;
 *   there is none to read, so computing one would be inventing rulebook numbers.
 *   The rank *record* persists; the rank *number* cannot move yet. That is
 *   stated on screen too, not hidden in a comment.
 * - `runsCompleted` is **carried unchanged**. §2.9.1 glosses it as a
 *   "per-character run count" but no rulebook row says when it moves — `grep`
 *   for `runsCompleted` across `docs/design/05-progression-meta.md` returns
 *   **nothing** (measured; 05 §11.2's nine-counter table has no such row), and
 *   §5.4's cross-record row `characters[*].runsCompleted ≤
 *   statistics.totalRuns` is a pending owner call (E-12.7, whose repairs are
 *   unimplemented in this tree). Folding a count with no minted rule, on a run
 *   the account lane never counted, would write bytes the design has already
 *   said a loader may clamp away.
 *
 * What *is* folded — `bestRunScore`, `bestSurvivalTimeS` — is the pair §2.9.1
 * defines as the personal record that "mirrors D4's account-wide field for this
 * creature only", and D4's own rules for those two fields are max-folds of the
 * same `RunResult` fields (05 §11.2 `:780`, `:781`; mirrored in
 * `services/save/stats.ts`). So the fold is a rulebook fold, and it is
 * idempotent by construction: re-delivering one run re-writes the same two
 * maxima, which is why the absence of a D8 dedupe key (§6.9.3: "D8 adds no
 * second idempotency key and no second guard") does not put double-counted
 * bytes on disk on this path.
 */
export function foldCharacterRank(previous: CharacterDoc, result: RunResult): CharacterDoc {
  return {
    bestRunScore: Math.max(previous.bestRunScore, result.score),
    bestSurvivalTimeS: Math.max(previous.bestSurvivalTimeS, result.survivalSeconds),
    runsCompleted: previous.runsCompleted,
    tier: previous.tier,
  };
}

/**
 * The field-level diff between two profiles — the enumeration the browser spec
 * needs for the guest/convert asymmetry ("after guest-only settle the profile
 * equals the pre-run state **exactly**; after convert it differs **in precisely
 * the fold fields**"). It walks D1–D5 by name rather than diffing generically,
 * so a field that moved outside the fold's named set is a finding, not a miss.
 */
export function profileFieldDiff(before: ProfileDoc, after: ProfileDoc): string[] {
  const changed: string[] = [];
  const push = (path: string, a: unknown, b: unknown): void => {
    if (a !== b) changed.push(path);
  };
  push("currency.essenceBalance", before.currency.essenceBalance, after.currency.essenceBalance);
  for (const key of Object.keys(before.metaUpgrades.levels)) {
    push(
      `metaUpgrades.levels.${key}`,
      before.metaUpgrades.levels[key as keyof ProfileDoc["metaUpgrades"]["levels"]],
      after.metaUpgrades.levels[key as keyof ProfileDoc["metaUpgrades"]["levels"]],
    );
  }
  push(
    "unlocks.ownedCreatureIds",
    before.unlocks.ownedCreatureIds.join("\u0000"),
    after.unlocks.ownedCreatureIds.join("\u0000"),
  );
  for (const key of Object.keys(before.statistics) as (keyof ProfileDoc["statistics"])[]) {
    push(`statistics.${key}`, before.statistics[key], after.statistics[key]);
  }
  push(
    "progress.stages",
    Object.keys(before.progress.stages).sort().join("\u0000"),
    Object.keys(after.progress.stages).sort().join("\u0000"),
  );
  push(
    "achievements",
    Object.keys(before.achievements).sort().join("\u0000"),
    Object.keys(after.achievements).sort().join("\u0000"),
  );
  push("lastSettledRunId", before.lastSettledRunId, after.lastSettledRunId);
  return changed;
}

/* ------------------------------------------------------------------ *
 * the published test-API shapes                                        *
 * ------------------------------------------------------------------ */

/**
 * `14` §8's `saved(): PersistedStateView` — the durable state, **read back
 * through the save service's own public read ports** (`loadProfile`/
 * `loadSettings`/`getCharacter`), so it is the bytes on disk and not the
 * service's cache (`peekProfile` is the cache mirror; it is deliberately not
 * used here). Only durable fields appear: `14` §15.5's M8 gate is
 * "PASS iff the before/after JSON deep-equals on every field", so a counter or
 * a load-class stamp inside this view would make the gate compare things that
 * legitimately differ across a reload. Those live in {@link
 * SaveLabWriteAccounting}, exposed as `window.__horden.writes()`.
 */
export interface PersistedStateView {
  /** `null` only when the profile read itself failed (§7.1 step 1's F1 arm
   * with `storeError`); a clean absent store yields the §2.8 defaults. */
  readonly profile: ProfileDoc | null;
  /** `loadSettings` always yields a document (§2.6's three fields, defaults
   * read on an absent store), so this one is never null. */
  readonly settings: SettingsDoc;
  readonly characters: Readonly<Record<string, CharacterDoc>>;
  /** Sorted — the ids this session read. The barrel exposes no key
   * enumeration for `characters` (only `getCharacter(id)`), so the view names
   * which ids it covers instead of implying it covered the store. */
  readonly characterIds: readonly string[];
}

/** The write-accounting half of the test API. Volatile by design (§8.1's
 * events are per session); asserted in-test, never deep-equalled across a
 * reload. */
export interface SaveLabWriteAccounting {
  /** The load classes boot read — `"F1-fresh"` on a virgin store. */
  readonly boot: {
    readonly profile: string;
    readonly settings: string;
    readonly characters: Readonly<Record<string, string>>;
    readonly writePortCallsAtBoot: number;
  };
  /** Calls made to each durable-write port. The service's writes are awaited
   * through to `tx.done` (`storage.ts`), so a count here is a committed write,
   * not an attempt. The browser spec checks these against an independent
   * IndexedDB-boundary instrument. */
  readonly writePortCalls: {
    readonly settleCharacterRank: number;
    readonly settleRun: number;
    readonly purchase: number;
    readonly saveSettings: number;
  };
  readonly guestSettles: {
    readonly fired: number;
    readonly written: number;
    readonly unchanged: number;
    readonly rejected: number;
  };
  readonly converts: {
    readonly attempted: number;
    readonly banked: number;
    readonly alreadySettled: number;
  };
  readonly runsDriven: number;
  readonly laneD: Readonly<Record<LaneDEventKind, number>>;
  readonly profileChangeNotifications: number;
  /** The measured facts of the most recently driven run. */
  readonly lastRun: {
    readonly key: SaveLabRunKey;
    readonly runSeed: number;
    readonly outcome: string;
    readonly mode: string;
    readonly runTimeS: number;
    readonly survivalSeconds: number;
    readonly score: number;
    readonly essenceEarned: number;
    readonly totalKills: number;
    readonly ticksDriven: number;
    readonly phase: string;
  } | null;
  readonly notices: readonly string[];
  readonly failures: readonly string[];
}

/** The lab instance: the surface, the two test-API reads, and a dispose hook. */
export interface SaveLab {
  readonly surface: HTMLElement;
  readonly service: SaveService;
  saved(): Promise<PersistedStateView>;
  writes(): SaveLabWriteAccounting;
  /** The last driven run, or null before the first drive. */
  lastRun(): SaveLabRun | null;
  dispose(): void;
}

/* ------------------------------------------------------------------ *
 * the mount                                                            *
 * ------------------------------------------------------------------ */

const LANE_D_KINDS: readonly LaneDEventKind[] = [
  "RunResultCommitted",
  "MetaUpgradePurchased",
  "CreatureUnlocked",
];

/**
 * Build the lab: boot the service, publish the test API, wire the controls.
 *
 * Boot reads only — `load()` + `loadSettings()` + one `getCharacter()`. A clean
 * store writes nothing (§6.8's "defaults are read, never written"; §7.1's F1
 * absent arm), and `writePortCallsAtBoot` records that the lab itself made zero
 * write-port calls before any control was clicked. Both are asserted in
 * `tests/browser/m8-save-reload.spec.ts`, and the second one is what makes
 * "the boot path banks nothing" a falsifiable claim rather than a hope.
 */
export function createSaveLab(root: HTMLElement): SaveLab {
  const doc = root.ownerDocument;
  const knownCharacterIds = new Set<string>([SAVE_LAB_CREATURE_ID]);

  const log: string[] = [];
  const notices: string[] = [];
  const failures: string[] = [];
  const laneD: Record<LaneDEventKind, number> = {
    RunResultCommitted: 0,
    MetaUpgradePurchased: 0,
    CreatureUnlocked: 0,
  };
  const writePortCalls = {
    settleCharacterRank: 0,
    settleRun: 0,
    purchase: 0,
    saveSettings: 0,
  };
  const guestSettles = { fired: 0, written: 0, unchanged: 0, rejected: 0 };
  const converts = { attempted: 0, banked: 0, alreadySettled: 0 };
  let runsDriven = 0;
  let profileChangeNotifications = 0;
  let writePortCallsAtBoot = 0;
  let bootClasses = {
    profile: "(pending)",
    settings: "(pending)",
    characters: {} as Record<string, string>,
  };
  let driven: SaveLabRun | null = null;
  let busy = false;
  let disposed = false;

  const service = new SaveService({
    log: (entry) => {
      // Structured, in-panel, and NOT the console: the M8 gate requires zero
      // error-level console messages across a reload, and diagnostics belong in
      // the panel the operator is reading.
      log.push(JSON.stringify(entry));
      if (log.length > 40) log.shift();
    },
  });

  const subscriptions: Array<() => void> = [];
  for (const kind of LANE_D_KINDS) {
    subscriptions.push(
      service.subscribeLaneD(kind, () => {
        laneD[kind] += 1;
      }),
    );
  }
  subscriptions.push(
    service.subscribeProfileChange(() => {
      profileChangeNotifications += 1;
    }),
  );

  /* ------------------------------ the surface ------------------------------ */

  const surface = doc.createElement("div");
  surface.className = SAVE_LAB_MARKER;
  surface.setAttribute("data-save-lab", SAVE_LAB_MARKER);
  surface.setAttribute("aria-label", "Developer save lab");
  surface.setAttribute(SAVE_LAB_STATE_ATTRIBUTE, "booting");
  surface.setAttribute(
    "style",
    "position:fixed;left:8px;top:8px;z-index:10;max-width:560px;padding:10px 12px;" +
      "background:rgba(10,12,20,0.92);color:#e8ecf6;font:12px/1.45 ui-monospace,Menlo,monospace;" +
      "border:1px solid #4b5a7a;border-radius:6px;",
  );
  root.appendChild(surface);

  const title = doc.createElement("div");
  title.setAttribute("data-save-lab-title", "1");
  title.textContent =
    "DEV SURFACE — save lab (not a player screen). " +
    `Drives the real sim for ${SAVE_LAB_TICKS} ticks, settles the guest run's rank only (T5), ` +
    "then offers the owner-decided convert (T6).";
  surface.appendChild(title);

  const status = doc.createElement("pre");
  status.setAttribute("data-save-lab-status", "1");
  status.setAttribute(
    "style",
    "white-space:pre-wrap;margin:8px 0 0;padding:6px;background:#080b13;" +
      "border:1px solid #2a3348;color:#c9d4ea;max-height:260px;overflow:auto;",
  );
  status.textContent = "booting…";
  surface.appendChild(status);

  const bar = doc.createElement("div");
  bar.setAttribute("data-save-lab-controls", "1");
  bar.setAttribute("style", "display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;");
  surface.appendChild(bar);

  const controls = new Map<string, HTMLButtonElement>();
  const control = (name: string, label: string, onClick: () => void): HTMLButtonElement => {
    const el = doc.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.setAttribute("data-save-lab-action", name);
    el.setAttribute(
      "style",
      "font:12px ui-monospace,Menlo,monospace;padding:4px 8px;cursor:pointer;" +
        "background:#1a2233;color:#e8ecf6;border:1px solid #4b5a7a;border-radius:4px;",
    );
    el.addEventListener("click", () => {
      void onClick();
    });
    bar.appendChild(el);
    controls.set(name, el);
    return el;
  };

  control("drive-a", `Drive deterministic run (seed a · ${SAVE_LAB_TICKS} ticks)`, () =>
    drive("a"),
  );
  control("drive-b", "Drive a DIFFERENT run (seed b · control)", () => drive("b"));
  const convertControl = control(
    "convert",
    "Keep progress? (dev save-lab — converts guest run to local profile)",
    () => convert(),
  );
  convertControl.disabled = true;
  convertControl.title = "T6 is reachable only from the results step (§8.1.2) — drive a run first";
  // Titles for the double-credit control. The re-deliver button is a CONTROL,
  // not a delivery: first-clicked it would BE the first convert — banking
  // while labelled a re-delivery that must no-op, corrupting the very
  // double-credit measurement it exists to take (§5 label-vs-behaviour). It
  // therefore opens only once `converts.attempted > 0`, and until then stays
  // visibly disabled with its reason on the title — §5's legal partial state,
  // mirrored from the convert control's pattern.
  const REDLIVER_NEEDS_DRIVE_TITLE = "Drive a run first — this control fires AFTER a real delivery";
  const REDLIVER_NEEDS_CONVERT_TITLE =
    "Convert once first — this control fires AFTER a real delivery";
  const REDLIVER_ARMED_TITLE =
    "Fires settleRun with the SAME frozen payload: R-15.4/§11.1 must make it a no-op";
  const redeliverControl = control("re-deliver", "Re-deliver this run's settle (control)", () =>
    convert(),
  );
  redeliverControl.disabled = true;
  redeliverControl.title = REDLIVER_NEEDS_DRIVE_TITLE;

  const render = (lines: readonly string[]): void => {
    status.textContent = lines.join("\n");
  };

  const emit = (line: string): void => {
    log.push(line);
    if (log.length > 40) log.shift();
    render(log);
  };

  const setBusy = (value: boolean): void => {
    busy = value;
    for (const [name, el] of controls) {
      if (name === "convert") {
        el.disabled = value || driven === null;
      } else if (name === "re-deliver") {
        // A re-delivery requires a delivery: `converts.attempted` counts every
        // call that reached `settleRun` (banked OR already-settled), so `> 0`
        // is exactly "a first convert has happened". Until then the control is
        // disabled-with-a-reason, never live-but-mislabelled.
        el.disabled = value || driven === null || converts.attempted === 0;
        if (!value) {
          el.title =
            driven === null
              ? REDLIVER_NEEDS_DRIVE_TITLE
              : converts.attempted === 0
                ? REDLIVER_NEEDS_CONVERT_TITLE
                : REDLIVER_ARMED_TITLE;
        }
      } else {
        el.disabled = value;
      }
    }
  };

  /**
   * Mirror the state machine to the DOM. The browser gate drives this surface by
   * clicking real controls, so it needs something to wait on that is not a
   * human-readable sentence; these attributes are that contract, and they are
   * what makes the spec's waits assertions about the machine instead of about
   * copy.
   */
  const setState = (
    state: "booting" | "booted" | "busy" | "settled" | "converted" | "already-settled" | "failed",
  ): void => {
    surface.setAttribute(SAVE_LAB_STATE_ATTRIBUTE, state);
  };

  /* ------------------------------ the actions ------------------------------ */

  /**
   * Drive the real sim, then fire the guest settle — the run's rank lane and
   * nothing else (§8.1.2 clause 1: T1 with its `profile` write suppressed,
   * i.e. §8.1.1's T5-alone case).
   */
  async function drive(key: SaveLabRunKey): Promise<void> {
    if (busy) return;
    setBusy(true);
    setState("busy");
    try {
      await boot;
      const run = driveSaveLabRun(key);
      driven = run;
      runsDriven += 1;
      const result = run.result;
      emit(
        `run ${key}: ${run.ticksDriven} ticks · phase ${run.phase} · seed ${result.runSeed} · ` +
          `outcome ${result.outcome} · runTimeS ${result.runTimeS} · score ${result.score} · ` +
          `essenceEarned ${result.essenceEarned} · totalKills ${result.totalKills}`,
      );

      // The guest settle. The base is the durable record (§6.8: a missing one
      // is a default READ, not a write), the fold is `foldCharacterRank`, and
      // the key is the creature THIS lab ran — see SAVE_LAB_CREATURE_ID's note
      // on F-7, which is why the caller names it and the payload cannot.
      knownCharacterIds.add(SAVE_LAB_CREATURE_ID);
      const base: LoadResult<CharacterDoc> = await service.getCharacter(SAVE_LAB_CREATURE_ID);
      const folded = foldCharacterRank(base.doc, result);
      writePortCalls.settleCharacterRank += 1;
      const write = await service.settleCharacterRank(SAVE_LAB_CREATURE_ID, folded);
      guestSettles.fired += 1;
      if (write.written) {
        guestSettles.written += 1;
      } else if (write.reason === "unchanged") {
        guestSettles.unchanged += 1;
      } else {
        guestSettles.rejected += 1;
        failures.push(`guest settle rejected: ${write.detail}`);
      }
      surface.setAttribute(
        SAVE_LAB_RANK_WRITE_ATTRIBUTE,
        write.written ? "written" : write.reason === "unchanged" ? "unchanged" : "rejected",
      );
      emit(
        `guest settle (T5, characters["${SAVE_LAB_CREATURE_ID}"] only): ` +
          `${write.written ? "written" : `no-op (${write.reason})`} · ` +
          `base load ${base.load.class} · bestRunScore ${folded.bestRunScore} · ` +
          `bestSurvivalTimeS ${folded.bestSurvivalTimeS} · tier ${folded.tier} (carried: ` +
          `E-12.1 mints no threshold) · runsCompleted ${folded.runsCompleted} (carried: no ` +
          `rulebook row names when it moves)`,
      );
      const account = await service.loadProfile();
      emit(
        "account half after the guest settle (must be untouched): " +
          `essence ${account?.currency.essenceBalance} · ` +
          `totalRuns ${account?.statistics.totalRuns} · ` +
          `lastSettledRunId ${account?.lastSettledRunId}`,
      );
      emit('convert offered: press "Keep progress?" to fold the account half (T6).');
      surface.setAttribute(SAVE_LAB_HELD_SEED_ATTRIBUTE, String(result.runSeed));
      setState("settled");
    } catch (error) {
      failures.push(`drive(${key}): ${error instanceof Error ? error.message : String(error)}`);
      emit(`FAILED drive(${key}): ${String(error)}`);
      setState("failed");
    } finally {
      setBusy(false);
    }
  }

  /**
   * T6 — the convert. `settleRun` IS the account-half fold (§8.1.2 clause 3:
   * "the same shape as T1's account half"), so the convert calls the existing
   * single-writer port rather than asking for a renamed second one. §11.1's
   * `lastSettledRunId` guard makes a second call for the same run a no-op, and
   * the button stays live precisely so the spec can click it and watch that be
   * true (R-15.4, R-18.8).
   */
  async function convert(): Promise<void> {
    if (busy) return;
    const run = driven;
    if (run === null) return; // unreachable through the UI: the control is disabled
    setBusy(true);
    setState("busy");
    try {
      await boot;
      writePortCalls.settleRun += 1;
      const before = await service.loadProfile();
      const result = await service.settleRun(run.result);
      converts.attempted += 1;
      if (result.alreadySettled) {
        converts.alreadySettled += 1;
      } else {
        converts.banked += 1;
      }
      const after = await service.loadProfile();
      const diff =
        before !== null && after !== null ? profileFieldDiff(before, after) : ["(no profile read)"];
      surface.setAttribute(
        SAVE_LAB_CONVERT_ATTRIBUTE,
        result.alreadySettled ? "already-settled" : "banked",
      );
      setState(result.alreadySettled ? "already-settled" : "converted");
      emit(
        `convert (T6, seed ${run.result.runSeed}): ${
          result.alreadySettled ? "alreadySettled — NO write, no emission (§11.1)" : "banked"
        } · ` +
          (result.alreadySettled
            ? "profile unchanged"
            : `essenceAdded ${result.essenceAdded} · newBalance ${result.newBalance}`) +
          ` · changed fields: ${diff.length === 0 ? "(none)" : diff.join(", ")}`,
      );
    } catch (error) {
      failures.push(`convert: ${error instanceof Error ? error.message : String(error)}`);
      emit(`FAILED convert: ${String(error)}`);
      surface.setAttribute(SAVE_LAB_CONVERT_ATTRIBUTE, "rejected");
      setState("failed");
    } finally {
      setBusy(false);
    }
  }

  /* ------------------------------ the reads ------------------------------ */

  async function saved(): Promise<PersistedStateView> {
    // Boot first: `saved()` before boot would read the store through a second
    // pipeline while the first is still in flight, and the point of the port is
    // that it reports what the service read back.
    await boot;
    const profile = await service.loadProfile();
    const settings = (await service.loadSettings()).doc;
    const ids = [...knownCharacterIds].sort();
    const characters: Record<string, CharacterDoc> = {};
    for (const id of ids) {
      characters[id] = (await service.getCharacter(id)).doc;
    }
    return { profile, settings, characters, characterIds: ids };
  }

  function writes(): SaveLabWriteAccounting {
    const result = driven?.result;
    return {
      boot: {
        profile: bootClasses.profile,
        settings: bootClasses.settings,
        characters: bootClasses.characters,
        writePortCallsAtBoot,
      },
      writePortCalls: { ...writePortCalls },
      guestSettles: { ...guestSettles },
      converts: { ...converts },
      runsDriven,
      laneD: { ...laneD },
      profileChangeNotifications,
      lastRun:
        driven !== null && result !== undefined
          ? {
              key: driven.key,
              runSeed: result.runSeed,
              outcome: result.outcome,
              mode: result.mode,
              runTimeS: result.runTimeS,
              survivalSeconds: result.survivalSeconds,
              score: result.score,
              essenceEarned: result.essenceEarned,
              totalKills: result.totalKills,
              ticksDriven: driven.ticksDriven,
              phase: driven.phase,
            }
          : null,
      notices,
      failures,
    };
  }

  /* ------------------------------ boot ------------------------------ */

  const boot = (async (): Promise<void> => {
    const profile = await service.load();
    const settings = await service.loadSettings();
    const character = await service.getCharacter(SAVE_LAB_CREATURE_ID);
    knownCharacterIds.add(SAVE_LAB_CREATURE_ID);
    bootClasses = {
      profile: profile.load.class,
      settings: settings.load.class,
      characters: { [SAVE_LAB_CREATURE_ID]: character.load.class },
    };
    writePortCallsAtBoot =
      writePortCalls.settleCharacterRank +
      writePortCalls.settleRun +
      writePortCalls.purchase +
      writePortCalls.saveSettings;
    if (profile.load.notice !== null) notices.push(profile.load.notice);
    if (settings.load.notice !== null) notices.push(settings.load.notice);
    if (character.load.notice !== null) notices.push(character.load.notice);
    setState("booted");
    emit(
      `boot (real IndexedDB, one SaveService writer): profile ${profile.load.class} · ` +
        `settings ${settings.load.class} · characters["${SAVE_LAB_CREATURE_ID}"] ` +
        `${character.load.class} · write-port calls at boot ${writePortCallsAtBoot} · ` +
        `runs available: ${SAVE_LAB_RUN_KEYS.join(", ")}`,
    );
    surface.setAttribute(SAVE_LAB_BOOTED_ATTRIBUTE, "1");
  })().catch((error: unknown) => {
    failures.push(`boot: ${error instanceof Error ? error.message : String(error)}`);
    emit(`FAILED boot: ${String(error)}`);
    surface.setAttribute(SAVE_LAB_BOOTED_ATTRIBUTE, "failed");
    setState("failed");
  });

  return {
    surface,
    service,
    saved: () => saved(),
    writes,
    lastRun: () => driven,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const unsubscribe of subscriptions) unsubscribe();
      void boot;
      surface.remove();
    },
  };
}

/**
 * The `14` §8 test API. `saved()` is §8's declared member and is implemented
 * here for real. §8 declares four more (`uiState`, `phase`,
 * `dispatchSelection`, `isRunning`) plus a sixth (`renderStats`, §15.3): **none
 * of them are stubbed**, because the UI and renderer surfaces they read belong
 * to M7/M9's real screens and a member that returns a placeholder is the fake
 * functionality `AGENTS.md` §5 forbids. `writes()` is this lab's own addition —
 * the write-accounting port the M8 gate needs to assert "exactly one durable
 * write per discrete event" (R-18.8) without putting a counter in the save
 * module.
 */
export interface HordenTestApi {
  saved(): Promise<PersistedStateView>;
  writes(): SaveLabWriteAccounting;
}

/** Publish (or extend) `window.__horden`. Dev-only by construction: the only
 * caller is `main.tsx`'s DEV-guarded dynamic import. */
function publishTestApi(lab: SaveLab): void {
  const scope = window as unknown as { __horden?: Partial<HordenTestApi> };
  scope.__horden = { ...scope.__horden, saved: () => lab.saved(), writes: () => lab.writes() };
}

/**
 * Mount the save lab when both gates pass. Returns `true` when it mounted, so a
 * test can assert the gate in both directions (`AGENTS.md` §6) — a page without
 * `?save=1`, or a production build, mounts nothing and publishes nothing.
 */
export function mountSaveLab(
  root: HTMLElement,
  isDev: boolean | undefined,
  search: URLSearchParams,
): boolean {
  if (!buildAllowsSaveLab(isDev) || !urlRequestsSaveLab(search)) return false;
  const lab = createSaveLab(root);
  publishTestApi(lab);
  (window as unknown as { __saveLab?: SaveLab }).__saveLab = lab;
  return true;
}
