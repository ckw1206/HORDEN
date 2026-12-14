/**
 * `app/shell` + `app/run` — the full app flow with a fake save boundary, fake browser seams and
 * the real sim, hub store and settings service; no DOM.
 *
 * Rules protected: R-18.8 (a run settles once, from the results step, never from a tick or the
 * render loop), `12` §8.1.2 (a guest run writes only its rank; "Keep progress?" settles the
 * most recent run once, and an `lastSettledRunId` re-delivery is a no-op), `12` §7.3 (F4/F5
 * leave the save unwritten), R-1.2 and `08` §8.5 (Retry keeps the setup and draws a new seed),
 * R-15.7 (a locked creature cannot start a run), `08` §3.2 (no WebGL context before the first
 * run begins), `08` §3.4 (quit disposes the run and returns to the menu), R-4.2 / `08` §11
 * (sensitivity, invert-Y and reduce-motion reach the run), R-1.22 / `08` §13 (below the run-start
 * floor Begin run and Retry build nothing, the hub returns, and the notice names the minimum).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  paintAfterSettings,
  SETTINGS_FIRST_PAINT_WAIT_MS,
  settleWithin,
} from "@/app/shell/app-shell";
import { START_STRINGS, StartScreen } from "@/ui/start";
import {
  createAppController,
  NOTICE_CREATURE_UNAVAILABLE,
  NOTICE_KEY_RUN_START_FLOOR,
  type AppController,
  type AppSave,
  type NoticeOptions,
} from "@/app/shell";
import { runStartFloorNotice } from "@/ui";
import {
  createRunSim,
  foldCharacterRank,
  NOTICE_KEEP_FAILED,
  RunStartRefusedError,
  START_FAILURE_MESSAGE,
  type RunLifecycle,
  type RunSurface,
} from "@/app/run";
import type { RunHistoryEntry, RunSetup } from "@/core/contracts";
import { treeByClass, type SkillTreeDef } from "@/content/skill-trees";
import { createCampSeam, type CampSeam } from "./hub/camp-seam";
import { itemRecord } from "../ui/gear-profile";
import type { InputFrame } from "@/core/input";
import type { RunRenderer } from "@/render/scene";
import {
  NOTICE_F4_NEWER,
  NOTICE_F5_MIGRATION,
  type CharacterDoc,
  type LoadOutcome,
  type ProfileDoc,
  type SettingsDoc,
} from "@/services/save";
import { defaultCharacter, defaultProfile, defaultSettings } from "@/services/save/defaults";
import type { InputService } from "@/services/input";
import type { RunResult } from "@/sim";

const FRAME_MS = 1000 / 60;
const SEEDS = [0xc1a5_51c0, 0x1234_5678, 0x0bad_f00d];
/** What the fake save banks on a settle, so a re-read of the profile is observable. */
const FAKE_BANKED = 25;

const LOADED: LoadOutcome = { class: "loaded", notice: null, writeBack: false };
/** The Mage's first Ward node, a Max HP % passive next to the start node (R-22.8, R-22.13). */
const MAX_HP_NODE = "mage_ward_t1";
/** `MAX_HP_NODE`'s rank-1 `maxHealthPct`, read from its content record (R-22.19: one entry per rank). */
const MAX_HP_NODE_PCT = (treeByClass("mage") as SkillTreeDef).nodes
  .find((n) => n.id === MAX_HP_NODE)!
  .entries!.find((e) => e.stat === "maxHealthPct")!.value;

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

type SettleLoot = NonNullable<
  Extract<Awaited<ReturnType<AppSave["settleRun"]>>, { alreadySettled: false }>["loot"]
>;

interface FakeSave extends AppSave {
  readonly profile: ProfileDoc;
  readonly rankWrites: Array<{ id: string; doc: CharacterDoc }>;
  readonly settles: RunResult[];
  /** The play history entries the lifecycle recorded (`12` §17), oldest first. */
  readonly histories: RunHistoryEntry[];
  /** The camp operations' seam; its `calls` counts every one that reached it. */
  readonly camp: CampSeam;
  failSettlesRemaining: number;
}

function createFakeSave(
  options: {
    outcome?: LoadOutcome;
    owned?: readonly string[];
    essence?: number;
    settings?: Partial<SettingsDoc>;
    failSettings?: boolean;
    /** Holds the settings read until this resolves. */
    settingsGate?: Promise<void>;
    /** What the fake settle reports as its loot credit (`R-23.14`). */
    loot?: SettleLoot;
    gold?: number;
  } = {},
): FakeSave {
  const profile = defaultProfile();
  profile.unlocks.ownedCreatureIds = [...(options.owned ?? ["emberling"])];
  profile.currency.essenceBalance = options.essence ?? 50;
  profile.currency.goldBalance = options.gold ?? 0;
  let loaded = false;
  const camp = createCampSeam(
    () => profile,
    (doc) => Object.assign(profile, doc),
  );
  const save: FakeSave = {
    profile,
    rankWrites: [],
    settles: [],
    histories: [],
    camp,
    failSettlesRemaining: 0,
    load: () => {
      loaded = true;
      return Promise.resolve({ doc: profile, load: options.outcome ?? LOADED });
    },
    peekProfile: () => (loaded ? profile : null),
    ...camp,
    appendRunHistory: (entry) => {
      save.histories.push(entry);
      return Promise.resolve(true);
    },
    readRunHistory: () => Promise.resolve([...save.histories].reverse()),
    loadSettings: () =>
      options.failSettings === true
        ? Promise.reject(new Error("settings store unavailable"))
        : (options.settingsGate ?? Promise.resolve()).then(() => ({
            doc: { ...defaultSettings(), ...options.settings },
            load: { class: "loaded" as const, notice: null, writeBack: false },
          })),
    saveSettings: () => Promise.resolve(),
    flushSettings: () => Promise.resolve(),
    getCharacter: () =>
      Promise.resolve({
        doc: defaultCharacter(),
        load: { class: "loaded", notice: null, writeBack: false },
      }),
    settleCharacterRank: (id, doc) => {
      save.rankWrites.push({ id, doc });
      return Promise.resolve({ written: true, charId: id, doc });
    },
    settleRun: (result) => {
      save.settles.push(result);
      if (save.failSettlesRemaining > 0) {
        save.failSettlesRemaining -= 1;
        return Promise.reject(new Error("write failed"));
      }
      profile.currency.essenceBalance += FAKE_BANKED;
      return Promise.resolve({
        alreadySettled: false,
        runId: result.runSeed,
        essenceAdded: FAKE_BANKED,
        newBalance: profile.currency.essenceBalance,
        ...(options.loot === undefined ? {} : { loot: options.loot }),
      });
    },
  };
  return save;
}

interface FakeInput extends InputService {
  sensitivity: number;
  invertY: boolean;
  disposed: boolean;
}

function createHarness(
  options: {
    save?: FakeSave;
    failRenderer?: boolean;
    /** The window the run-start floor reads (`R-1.22`); the minimum supported viewport by default. */
    viewport?: { width: number; height: number };
    /** Signed in to cloud save when a run ends. */
    signedIn?: boolean;
  } = {},
) {
  const save = options.save ?? createFakeSave();
  const viewport = options.viewport ?? { width: 1280, height: 720 };
  const notices: string[] = [];
  const noticeOptions: Array<NoticeOptions | undefined> = [];
  const renderers: Array<RunRenderer & { disposed: boolean }> = [];
  const inputs: FakeInput[] = [];
  const surfaces: Array<RunSurface & { attached: number; disposed: boolean }> = [];
  // The lifecycle each surface was handed by `attach`: what the run UI actually drives.
  const attachedLifecycles: RunLifecycle[] = [];
  const pending = new Map<number, (nowMs: number) => void>();
  let nextToken = 1;
  let seedIndex = 0;
  let clock = 0;

  const controller: AppController = createAppController({
    save,
    ...(options.signedIn === undefined ? {} : { signedIn: () => options.signedIn === true }),
    createRenderer: () => {
      if (options.failRenderer === true) throw new Error("WebGL unavailable");
      const renderer = {
        canvas: {} as HTMLCanvasElement,
        disposed: false,
        draw() {},
        resize() {},
        dispose() {
          renderer.disposed = true;
        },
      };
      renderers.push(renderer);
      return renderer;
    },
    createInput: () => {
      const frame: InputFrame = {
        move: { x: 0, y: 0 },
        aimYaw: 0,
        aimPitch: 0,
        buttons: 0,
        pressed: 0,
        seq: 0,
      };
      const input: FakeInput = {
        sensitivity: -1,
        invertY: false,
        disposed: false,
        sampleFrame() {
          frame.seq += 1;
          return frame;
        },
        noteTicksStepped() {},
        setSessionPhase() {},
        setCamSensitivity(value) {
          input.sensitivity = value;
        },
        setInvertY(value) {
          input.invertY = value;
        },
        requestPointerLock: () => Promise.resolve(),
        releasePointerLock() {},
        dispose() {
          input.disposed = true;
        },
      };
      inputs.push(input);
      return input;
    },
    newSeed: () => SEEDS[seedIndex++]!,
    requestFrame: (callback) => {
      const token = nextToken;
      nextToken += 1;
      pending.set(token, callback);
      return token;
    },
    cancelFrame: (token) => void pending.delete(token),
    createRunSurface: () => {
      const surface = {
        host: { focus: vi.fn() } as unknown as HTMLElement,
        attached: 0,
        disposed: false,
        attach(lifecycle: RunLifecycle) {
          surface.attached += 1;
          attachedLifecycles.push(lifecycle);
        },
        dispose() {
          surface.disposed = true;
        },
      };
      surfaces.push(surface);
      return surface;
    },
    // Read live, so a case can resize the window between a run's start and its Retry (`R-1.22`).
    readViewport: () => ({ width: viewport.width, height: viewport.height }),
    onNotice: (text, noticeOpts) => {
      notices.push(text);
      noticeOptions.push(noticeOpts);
    },
    onError: () => undefined,
  });

  /** Advance `frames` rendered frames of real time. */
  const run = (frames: number): void => {
    for (let i = 0; i < frames; i += 1) {
      clock += FRAME_MS;
      const due = [...pending.entries()];
      pending.clear();
      for (const [, callback] of due) callback(clock);
    }
  };

  /** Walk Start → Boot → Camp and choose the creature and mode, stopping before Begin run. */
  async function walkToModeSelect(creatureId: string, mode: "classic" | "survival"): Promise<void> {
    const hub = controller.hubStore;
    expect(hub.getState().screen).toBe("start");
    hub.getState().play();
    expect(hub.getState().screen).toBe("boot");
    await controller.loadContent();
    hub.getState().bootResolved(await controller.port.readProfile());
    expect(hub.getState().screen).toBe("camp");
    hub.getState().selectCreature(creatureId);
    hub.getState().chooseMode(mode);
  }

  /** Begin a run through the hub exactly as the shell's Begin run button does. */
  function begin(): RunSetup | null {
    const setup = controller.hubStore.getState().beginRun();
    if (setup !== null) controller.beginRun(setup);
    return setup;
  }

  /** Abandon the live run and play until its results are in the store. */
  function endRun(): void {
    controller.activeRun()!.bridge.abandonRun();
    run(120);
  }

  return {
    controller,
    save,
    viewport,
    notices,
    noticeOptions,
    renderers,
    inputs,
    surfaces,
    attachedLifecycles,
    run,
    walkToModeSelect,
    begin,
    endRun,
  };
}

describe("the full flow: Start → Boot → Camp → Run → Results → Camp", () => {
  it("walks every screen, settles the rank once, keeps once, and returns with the profile as the run left it", async () => {
    const h = createHarness();
    // No WebGL context, and no run route, before the player begins a run (`08` §3.2).
    await h.walkToModeSelect("emberling", "classic");
    expect(h.renderers).toHaveLength(0);
    expect(h.surfaces).toHaveLength(0);
    expect(h.controller.hubStore.getState().essenceBalance).toBe(50);

    const setup = h.begin();
    expect(setup).toEqual({ mode: "classic", creatureId: "emberling", difficulty: "Normal" });
    expect(h.controller.hubStore.getState().screen).toBe("run");
    expect(h.renderers).toHaveLength(1);
    expect(h.surfaces).toHaveLength(1);
    expect(h.surfaces[0]!.attached).toBe(1);
    expect(h.inputs).toHaveLength(1);

    // Nothing is written while the run is live, however long it plays (R-18.8).
    h.run(180);
    await flush();
    expect(h.save.rankWrites).toHaveLength(0);
    expect(h.save.settles).toHaveLength(0);

    h.endRun();
    await flush();
    const lifecycle = h.controller.activeRun()!;
    expect(lifecycle.store.getState().result?.outcome).toBe("abandoned");
    // The run end saves on its own: the rank once, keyed to the creature that played, then the
    // account half once (`12` §8.1.2), with no prompt.
    expect(h.save.rankWrites).toHaveLength(1);
    expect(h.save.rankWrites[0]!.id).toBe("emberling");
    expect(h.save.settles).toHaveLength(1);
    expect(h.save.settles[0]!.runSeed).toBe(SEEDS[0]);
    expect(lifecycle.persistence()).toEqual({
      guest: true,
      ownedAtStart: ["emberling"],
      saving: false,
      kept: true,
      balance: 50 + FAKE_BANKED,
    });

    // Frames after the results never settle again.
    h.run(300);
    await flush();
    expect(h.save.rankWrites).toHaveLength(1);
    expect(h.save.settles).toHaveLength(1);

    // Camp: the run is disposed and the hub shows the profile as the run left it.
    lifecycle.bridge.quitToMenu();
    await flush();
    expect(h.renderers[0]!.disposed).toBe(true);
    expect(h.inputs[0]!.disposed).toBe(true);
    expect(h.surfaces[0]!.disposed).toBe(true);
    expect(h.controller.activeRun()).toBeNull();
    expect(h.controller.hubStore.getState().screen).toBe("camp");
    expect(h.controller.hubStore.getState().essenceBalance).toBe(50 + FAKE_BANKED);
  });

  it("12-save.md §17: a finished run is recorded in the play history once, from the results step", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.run(180);
    await flush();
    expect(h.save.histories).toHaveLength(0);

    h.endRun();
    await flush();
    expect(h.save.histories).toHaveLength(1);
    const entry = h.save.histories[0]!;
    expect(entry.creatureId).toBe("emberling");
    expect(entry.difficulty).toBe("Normal");
    // The settled result also carries the seal setup (D-696); the history keeps the sim's result.
    expect(h.save.settles[0]).toMatchObject(entry.summary);
    expect(entry.id).toBe(`${entry.endedAt}-${SEEDS[0]}`);
    expect(entry.defense).toBeNull();

    h.run(300);
    await flush();
    expect(h.save.histories).toHaveLength(1);
  });

  it("R-23.8, R-23.17: the automatic save hands the settle's cap report to the results persistence", async () => {
    const loot = {
      added: [],
      salvaged: [
        {
          item: itemRecord(9, { baseId: "wildgrip_gloves", rarity: "common" }),
          refund: { ember_shard: 2, aether_core: 0, gold: 0 },
        },
      ],
      goldDiscarded: 40,
      materialsDiscarded: { ember_shard: 0, aether_core: 0 },
    };
    const h = createHarness({ save: createFakeSave({ loot }) });
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.run(3);
    h.endRun();
    await flush();
    const lifecycle = h.controller.activeRun()!;
    expect(lifecycle.persistence().loot).toBe(loot);
  });

  it("a run that ends signed in to cloud save tells the results screen, so no device-only line shows", async () => {
    for (const signedIn of [true, false]) {
      const h = createHarness({ signedIn });
      await h.walkToModeSelect("emberling", "classic");
      h.begin();
      h.run(3);
      h.endRun();
      await flush();
      expect(h.controller.activeRun()!.persistence().cloud).toBe(signedIn ? true : undefined);
    }
  });

  it("quitting to Camp after the run ends returns the saved profile, rank and Essence both written", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    await flush();
    h.controller.activeRun()!.bridge.quitToMenu();
    await flush();
    expect(h.save.rankWrites).toHaveLength(1);
    expect(h.save.settles).toHaveLength(1);
    expect(h.controller.hubStore.getState().essenceBalance).toBe(50 + FAKE_BANKED);
    expect(h.controller.hubStore.getState().screen).toBe("camp");
  });

  it("a second run from the menu starts a fresh route (the first was disposed)", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    h.controller.activeRun()!.bridge.quitToMenu();
    await flush();
    const hub = h.controller.hubStore.getState();
    hub.chooseMode("survival");
    h.begin();
    expect(h.surfaces).toHaveLength(2);
    expect(h.renderers).toHaveLength(2);
    expect(h.renderers[0]!.disposed).toBe(true);
    expect(h.renderers[1]!.disposed).toBe(false);
  });
});

describe("the run end settles the most recent run once (`12` §8.1.2, R-15.4)", () => {
  it("a repeated bridge keep request is a no-op, in flight and after the automatic save committed", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    await flush();
    const bridge = h.controller.activeRun()!.bridge;
    expect(h.save.settles).toHaveLength(1);
    bridge.keepProgress(); // after it committed
    await flush();
    expect(h.save.settles).toHaveLength(1);
    expect(h.save.profile.currency.essenceBalance).toBe(50 + FAKE_BANKED);
  });

  it("before the run has ended, nothing is saved", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.run(60);
    h.controller.activeRun()!.bridge.keepProgress();
    await flush();
    expect(h.save.settles).toHaveLength(0);
  });

  it("after a Retry, the new run has saved nothing until it ends", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    await flush();
    const bridge = h.controller.activeRun()!.bridge;
    expect(h.save.settles).toHaveLength(1);
    bridge.restartRun();
    bridge.keepProgress();
    await flush();
    expect(h.save.settles).toHaveLength(1);
  });

  it("a commit that fails once is retried automatically, with no notice", async () => {
    const h = createHarness();
    h.save.failSettlesRemaining = 1;
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    await flush();
    const lifecycle = h.controller.activeRun()!;
    expect(h.notices).not.toContain(NOTICE_KEEP_FAILED);
    expect(h.save.settles).toHaveLength(2);
    expect(lifecycle.persistence().kept).toBe(true);
    expect(h.save.profile.currency.essenceBalance).toBe(50 + FAKE_BANKED);
  });

  it("a commit that fails twice shows a notice and leaves the run unsaved", async () => {
    const h = createHarness();
    h.save.failSettlesRemaining = 2;
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    await flush();
    const lifecycle = h.controller.activeRun()!;
    expect(h.notices).toContain(NOTICE_KEEP_FAILED);
    expect(lifecycle.persistence().kept).toBe(false);
    expect(h.save.profile.currency.essenceBalance).toBe(50);
  });
});

describe("a refused save stays unwritten (`12` §7.3, §8.4)", () => {
  const REFUSED: ReadonlyArray<[string, LoadOutcome, string]> = [
    [
      "F4",
      { class: "F4-refused", saveVersion: "9.0", notice: NOTICE_F4_NEWER, writeBack: false },
      NOTICE_F4_NEWER,
    ],
    [
      "F5",
      { class: "F5-refused", detail: "no chain", notice: NOTICE_F5_MIGRATION, writeBack: false },
      NOTICE_F5_MIGRATION,
    ],
  ];

  for (const [name, outcome, line] of REFUSED) {
    it(`${name}: the notice shows at boot, and neither the rank nor the run settle writes`, async () => {
      const h = createHarness({ save: createFakeSave({ outcome }) });
      await h.walkToModeSelect("emberling", "classic");
      expect(h.notices).toContain(line);
      h.begin();
      h.endRun();
      await flush();
      expect(h.save.rankWrites).toHaveLength(0);
      expect(h.save.settles).toHaveLength(0);
      expect(h.controller.activeRun()!.persistence().kept).toBe(false);
      expect(h.notices.filter((text) => text === line).length).toBeGreaterThan(1);
    });
  }

  it("a loaded save with the same flow does write (the control)", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    await flush();
    expect(h.save.rankWrites).toHaveLength(1);
    expect(h.save.settles).toHaveLength(1);
  });
});

describe("a progress reset returns the shell to Start (R-15.14)", () => {
  it("a committed reset drops the hub's profile and lands on Start", async () => {
    const h = createHarness({ save: createFakeSave({ owned: ["emberling", "aquafin"] }) });
    await h.walkToModeSelect("aquafin", "survival");
    expect(h.controller.port.isSaveWritable()).toBe(true);
    expect(await h.controller.port.resetProgress()).toStrictEqual({ ok: true });
    const hub = h.controller.hubStore.getState();
    expect(hub.screen).toBe("start");
    expect(hub.profile).toBeNull();
    expect(hub.essenceBalance).toBe(0);
    expect(hub.selectedCreatureId).toBe("emberling");
    expect(hub.selectedMode).toBe("classic");
    expect(h.save.profile.unlocks.ownedCreatureIds).toStrictEqual(
      defaultProfile().unlocks.ownedCreatureIds,
    );
  });

  it("an F4 boot leaves the save unwritable: the reset is refused and the hub stays put", async () => {
    const outcome: LoadOutcome = {
      class: "F4-refused",
      saveVersion: "9.0",
      notice: NOTICE_F4_NEWER,
      writeBack: false,
    };
    const save = createFakeSave({ outcome });
    const reset = vi.spyOn(save, "resetProgress");
    const h = createHarness({ save });
    await h.walkToModeSelect("emberling", "classic");
    expect(h.controller.port.isSaveWritable()).toBe(false);
    expect(await h.controller.port.resetProgress()).toStrictEqual({
      ok: false,
      reason: "SAVE_UNWRITABLE",
    });
    expect(reset).not.toHaveBeenCalled();
    expect(h.controller.hubStore.getState().screen).toBe("camp");
  });
});

describe("Retry keeps the setup and changes the seed (R-1.2, `08` §8.5)", () => {
  it("keeps creature, mode and difficulty, draws a new seed, and writes each run's rank for its creature", async () => {
    const h = createHarness({ save: createFakeSave({ owned: ["emberling", "aquafin"] }) });
    await h.walkToModeSelect("aquafin", "survival");
    h.controller.settings.write({ difficulty: "Hard" });
    h.begin();
    const lifecycle = h.controller.activeRun()!;
    const startSetup = lifecycle.setup();
    expect(startSetup).toEqual({ mode: "survival", creatureId: "aquafin", difficulty: "Hard" });
    h.endRun();
    await flush();
    const first = lifecycle.store.getState().result!;
    expect(first.runSeed).toBe(SEEDS[0]);

    lifecycle.bridge.restartRun();
    expect(h.renderers[0]!.disposed).toBe(true);
    expect(h.renderers).toHaveLength(2);
    expect(lifecycle.setup()).toEqual(startSetup);
    h.endRun();
    await flush();
    const second = lifecycle.store.getState().result!;
    expect(second.runSeed).toBe(SEEDS[1]);
    expect(second.runSeed).not.toBe(first.runSeed);
    expect(second.mode).toBe("survival");
    expect(h.save.rankWrites.map((write) => write.id)).toEqual(["aquafin", "aquafin"]);
  });
});

describe("a locked creature cannot start a run (R-15.7)", () => {
  it("the sim refuses to build a run for a creature outside the owned list", () => {
    expect(() =>
      createRunSim(
        { mode: "classic", creatureId: "aquafin", difficulty: "Normal", runSeed: 1 },
        undefined,
        undefined,
        { ownedCreatureIds: ["emberling"] },
      ),
    ).toThrow(RunStartRefusedError);
    expect(() =>
      createRunSim(
        { mode: "classic", creatureId: "aquafin", difficulty: "Normal", runSeed: 1 },
        undefined,
        undefined,
        { ownedCreatureIds: ["emberling", "aquafin"] },
      ),
    ).not.toThrow();
  });

  it("a setup for a locked creature leaves the player on the menu with a notice and no renderer", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.controller.beginRun({ mode: "classic", creatureId: "aquafin", difficulty: "Normal" });
    await flush();
    expect(h.notices).toContain(NOTICE_CREATURE_UNAVAILABLE);
    expect(h.renderers).toHaveLength(0);
    expect(h.controller.activeRun()).toBeNull();
    expect(h.surfaces.every((surface) => surface.disposed)).toBe(true);
  });

  it("the hub store refuses to begin a run for a locked creature", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    const hub = h.controller.hubStore;
    hub.setState({ ownedCreatureIds: [] });
    expect(hub.getState().beginRun()).toBeNull();
    expect(hub.getState().screen).toBe("camp");
  });
});

describe("settings before Start (UI v2 F9, 08 §11.1)", () => {
  it("reads the saved locale and difficulty before Play, without loading the profile", async () => {
    const save = createFakeSave({ settings: { locale: "zh-Hant-TW", difficulty: "hard" } });
    const h = createHarness({ save });
    // No call starts the read: the controller began it when it was built.
    await flush();
    expect(h.controller.settingsStore.getState().settings.locale).toBe("zh-Hant-TW");
    expect(h.controller.hubStore.getState().selectedDifficulty).toBe("Hard");
    expect(h.controller.hubStore.getState().screen).toBe("start");
    expect(save.peekProfile()).toBeNull();
  });

  it("the run's setup carries exactly the creature, mode and difficulty, never a UI setting", async () => {
    const save = createFakeSave({ settings: { locale: "zh-Hant-TW", highContrastHud: true } });
    const h = createHarness({ save });
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    const setup = h.controller.activeRun()!.setup();
    expect(setup).not.toBeNull();
    expect(Object.keys(setup!).sort()).toEqual(["creatureId", "difficulty", "mode"]);
  });

  it("a slow read keeps a language the player picked before it arrived, and takes the rest from the save", async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const save = createFakeSave({
      settings: { locale: "en-US", difficulty: "hard" },
      settingsGate: gate,
    });
    const h = createHarness({ save });
    // The player picks a language on Start, as the language menu does, before the read lands.
    h.controller.settingsStore.getState().update({ locale: "zh-Hant-TW" });
    h.controller.port.writeSettings({ locale: "zh-Hant-TW" });
    open();
    await h.controller.settingsReady();
    expect(h.controller.settingsStore.getState().settings.locale).toBe("zh-Hant-TW");
    expect(h.controller.settings.read().locale).toBe("zh-Hant-TW");
    expect(h.controller.settingsStore.getState().settings.difficulty).toBe("Hard");
    expect(h.controller.hubStore.getState().selectedDifficulty).toBe("Hard");
  });

  it("mountApp's first paint waits for the settings read, and never paints after dispose", async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const h = createHarness({
      save: createFakeSave({ settings: { locale: "zh-Hant-TW" }, settingsGate: gate }),
    });
    const localeAtPaint: string[] = [];
    const painted = paintAfterSettings(
      h.controller,
      () => localeAtPaint.push(h.controller.settingsStore.getState().settings.locale),
      () => true,
    );
    await flush();
    expect(localeAtPaint, "nothing paints while the read is pending").toEqual([]);
    open();
    await painted;
    expect(localeAtPaint).toEqual(["zh-Hant-TW"]);

    const gone = createHarness();
    let late = 0;
    await paintAfterSettings(
      gone.controller,
      () => (late += 1),
      () => false,
    );
    expect(late, "a disposed app never paints").toBe(0);
  });

  it("a failing settings read still lets the first paint go ahead, and Start renders in en-US", async () => {
    const h = createHarness({ save: createFakeSave({ failSettings: true }) });
    await expect(h.controller.settingsReady()).rejects.toThrow("settings store unavailable");
    let painted = false;
    await settleWithin(h.controller.settingsReady(), 60_000).then(() => {
      painted = true;
    });
    expect(painted).toBe(true);
    const locale = h.controller.settingsStore.getState().settings.locale;
    expect(locale).toBe("en-US");
    const html = renderToStaticMarkup(createElement(StartScreen, { onPlay: () => {}, locale }));
    expect(html).toContain('lang="en-US"');
    expect(html).toContain(START_STRINGS.play);
    expect(html).toContain("start-helper");
  });

  it("the first-paint wait never outlasts its bound when the read hangs", async () => {
    vi.useFakeTimers();
    try {
      let painted = false;
      void settleWithin(new Promise<never>(() => {}), SETTINGS_FIRST_PAINT_WAIT_MS).then(() => {
        painted = true;
      });
      await vi.advanceTimersByTimeAsync(SETTINGS_FIRST_PAINT_WAIT_MS - 1);
      expect(painted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(painted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("no WebGL before the first run, and a failed start (`08` §3.2)", () => {
  it("boot, Camp and the hub tabs create no renderer and no run surface", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.controller.hubStore.getState().setScreen("collection");
    h.controller.hubStore.getState().setScreen("settings");
    expect(h.renderers).toHaveLength(0);
    expect(h.surfaces).toHaveLength(0);
  });

  it("a renderer that cannot start shows the failure line and returns to the menu", async () => {
    const h = createHarness({ failRenderer: true });
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    await flush();
    expect(h.notices).toContain(START_FAILURE_MESSAGE);
    expect(h.controller.activeRun()).toBeNull();
    expect(h.surfaces[0]!.disposed).toBe(true);
    expect(h.controller.hubStore.getState().screen).toBe("camp");
  });
});

describe("settings reach the run at its start (R-4.2, R-14.11, R-11.5)", () => {
  it("applies the sensitivity and invert-Y to the run's input service, and reads reduce-motion and difficulty", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.controller.settings.write({
      camSensitivity: 2.5,
      invertY: true,
      reducedMotion: true,
      difficulty: "Easy",
    });
    h.begin();
    expect(h.inputs[0]!.sensitivity).toBe(2.5);
    expect(h.inputs[0]!.invertY).toBe(true);
    const lifecycle = h.controller.activeRun()!;
    expect(lifecycle.reduceMotion()).toBe(true);
    expect(lifecycle.setup()!.difficulty).toBe("Easy");
    // A change made mid-run follows the live input service.
    h.controller.settings.write({ camSensitivity: 4 });
    expect(h.inputs[0]!.sensitivity).toBe(4);
  });

  it("the next run starts with the settings the player left (the control)", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.controller.settings.write({ camSensitivity: 3, invertY: true });
    h.begin();
    h.endRun();
    h.controller.activeRun()!.bridge.restartRun();
    expect(h.inputs[1]!.sensitivity).toBe(3);
    expect(h.inputs[1]!.invertY).toBe(true);
  });
});

describe("the rank fold (`12` §2.9.3)", () => {
  it("only raises the two personal bests and carries runsCompleted and tier", () => {
    const base: CharacterDoc = {
      bestRunScore: 100,
      bestSurvivalTimeS: 50,
      runsCompleted: 4,
      tier: 2,
    };
    expect(foldCharacterRank(base, { score: 300, survivalSeconds: 10 })).toEqual({
      bestRunScore: 300,
      bestSurvivalTimeS: 50,
      runsCompleted: 4,
      tier: 2,
    });
    expect(foldCharacterRank(base, { score: 5, survivalSeconds: 90 })).toEqual({
      bestRunScore: 100,
      bestSurvivalTimeS: 90,
      runsCompleted: 4,
      tier: 2,
    });
  });
});

describe("the permanent build reaches the next run (R-22.8, R-18.15)", () => {
  /** The max health the live run's first projection reports. */
  function startingMaxHealth(h: ReturnType<typeof createHarness>): number {
    h.run(8);
    return h.controller.activeRun()!.store.getState().projection!.hpMax;
  }

  async function toCamp(h: ReturnType<typeof createHarness>): Promise<void> {
    const hub = h.controller.hubStore;
    hub.getState().play();
    await h.controller.loadContent();
    hub.getState().bootResolved(await h.controller.port.readProfile());
  }

  function beginFromMenu(h: ReturnType<typeof createHarness>): void {
    const hub = h.controller.hubStore;
    hub.getState().selectCreature("emberling");
    hub.getState().chooseMode("classic");
    const setup = hub.getState().beginRun();
    h.controller.beginRun(setup!);
  }

  it("R-22.8: a Max HP % tree rank raises the next run's starting max health, and a fresh profile does not", async () => {
    const h = createHarness({ save: createFakeSave({ essence: 500 }) });
    await toCamp(h);
    const hub = h.controller.hubStore;

    beginFromMenu(h);
    const base = startingMaxHealth(h);
    await h.controller.quitRun();
    expect(hub.getState().screen).toBe("camp");
    beginFromMenu(h);
    expect(startingMaxHealth(h)).toBe(base); // control: nothing bought, nothing moves
    await h.controller.quitRun();

    hub.getState().setScreen("tree");
    expect(await h.controller.port.allocateTreeNode("mage", MAX_HP_NODE)).toEqual({ ok: true });
    hub.getState().back();

    beginFromMenu(h);
    expect(startingMaxHealth(h)).toBeCloseTo(base * (1 + MAX_HP_NODE_PCT), 6);
  });

  it("R-23.17: a camp action refreshes the hub's gold chip, and is refused while a run is live (R-18.15)", async () => {
    const h = createHarness({ save: createFakeSave({ gold: 500 }) });
    await toCamp(h);
    const hub = h.controller.hubStore;
    expect(hub.getState().goldBalance).toBe(500);
    h.save.profile.inventory.items.push(itemRecord(1));
    h.save.profile.inventory.nextItemUid = 2;
    h.save.profile.inventory.materials.ember_shard = 50;
    expect(await h.controller.port.upgradeItem(1)).toEqual({ ok: true, upgrade: "success" });
    expect(hub.getState().goldBalance).toBeLessThan(500);
    expect(hub.getState().profile?.inventory.items[0]?.upgradeLevel).toBe(1);
    beginFromMenu(h);
    h.run(3);
    expect(await h.controller.port.upgradeItem(1)).toEqual({ ok: false, reason: "RUN_LIVE" });
    expect(h.save.profile.inventory.items[0]?.upgradeLevel).toBe(1);
  });

  it("R-22.13: after a tree point the hub's profile shows the new rank and balance without a reboot", async () => {
    const h = createHarness({ save: createFakeSave({ essence: 500 }) });
    await toCamp(h);
    const hub = h.controller.hubStore;
    expect(hub.getState().essenceBalance).toBe(500);
    hub.getState().setScreen("tree");
    expect(await h.controller.port.allocateTreeNode("mage", MAX_HP_NODE)).toEqual({ ok: true });
    expect(hub.getState().profile?.skillTrees["mage"]?.allocated[MAX_HP_NODE]).toBe(1);
    expect(hub.getState().essenceBalance).toBe(h.save.profile.currency.essenceBalance);
    expect(hub.getState().essenceBalance).toBeLessThan(500);
  });

  it("R-18.15: a tree point while a run is live is refused and writes nothing; it succeeds after the run is left", async () => {
    const h = createHarness({ save: createFakeSave({ essence: 500 }) });
    await toCamp(h);
    beginFromMenu(h);
    h.run(3);
    const before = structuredClone(h.save.profile);
    const hubBefore = structuredClone(h.controller.hubStore.getState().profile);
    const callsBefore = h.save.camp.calls;
    expect(await h.controller.port.allocateTreeNode("mage", MAX_HP_NODE)).toEqual({
      ok: false,
      reason: "RUN_LIVE",
    });
    expect(h.save.camp.calls).toBe(callsBefore);
    expect(h.save.profile).toEqual(before);
    expect(h.controller.hubStore.getState().profile).toEqual(hubBefore);
    expect(
      h.controller.hubStore.getState().profile?.skillTrees["mage"]?.allocated[MAX_HP_NODE],
    ).toBeUndefined();

    await h.controller.quitRun();
    expect(await h.controller.port.allocateTreeNode("mage", MAX_HP_NODE)).toEqual({ ok: true });
    expect(h.save.camp.calls).toBe(callsBefore + 1);
    expect(h.save.profile.skillTrees.byClass.mage.allocated[MAX_HP_NODE]).toBe(1);
  });

  it("R-18.15: a Retry rebuilds from the tree read at run start, not the hub's current profile", async () => {
    const h = createHarness({ save: createFakeSave({ essence: 500 }) });
    await toCamp(h);
    const hub = h.controller.hubStore;
    beginFromMenu(h);
    const base = startingMaxHealth(h);
    await h.controller.quitRun();
    hub.getState().setScreen("tree");
    expect(await h.controller.port.allocateTreeNode("mage", MAX_HP_NODE)).toEqual({ ok: true });
    hub.getState().back();

    beginFromMenu(h);
    const boosted = startingMaxHealth(h);
    expect(boosted).toBeCloseTo(base * (1 + MAX_HP_NODE_PCT), 6);
    const profile = hub.getState().profile!;
    hub.getState().profileRefreshed({
      ...profile,
      skillTrees: { ...profile.skillTrees, mage: { allocated: {}, essenceSpent: 0 } },
    });
    h.endRun();
    await flush();
    h.controller.activeRun()!.bridge.restartRun();
    expect(startingMaxHealth(h)).toBeCloseTo(boosted, 6);
  });
});

describe("the run-start floor refuses Begin run and Retry below it (R-1.22, `08` §13)", () => {
  const BELOW = { width: 900, height: 500 };
  const FLOOR_LINE = runStartFloorNotice("en-US", BELOW);

  it("at 900 × 500 Begin run builds nothing, returns to Camp, and shows the notice once", async () => {
    const h = createHarness({ viewport: { ...BELOW } });
    await h.walkToModeSelect("emberling", "classic");
    const setup = h.begin();
    expect(setup).not.toBeNull();

    // Nothing of the run exists: no surface, renderer, input or lifecycle.
    expect(h.surfaces).toHaveLength(0);
    expect(h.renderers).toHaveLength(0);
    expect(h.inputs).toHaveLength(0);
    expect(h.controller.activeRun()).toBeNull();
    // The hub is back at once, before any read resolves.
    expect(h.controller.hubStore.getState().screen).toBe("camp");
    // One line, naming the minimum and the measured window, in the player's locale.
    expect(h.notices).toEqual([FLOOR_LINE]);
    expect(FLOOR_LINE).toContain("960 × 540");
    expect(FLOOR_LINE).toContain("900 × 500");
    expect(h.noticeOptions).toEqual([{ lang: "en-US", key: NOTICE_KEY_RUN_START_FLOOR }]);

    await flush();
    expect(h.controller.hubStore.getState().screen).toBe("camp");
    h.controller.dispose();
    expect(h.surfaces).toHaveLength(0);
    expect(h.renderers).toHaveLength(0);
    expect(h.inputs).toHaveLength(0);
    expect(h.controller.activeRun()).toBeNull();
  });

  it("names the window in the player's locale", async () => {
    const h = createHarness({ viewport: { ...BELOW } });
    await h.walkToModeSelect("emberling", "classic");
    h.controller.settings.write({ locale: "zh-Hant-TW" });
    h.begin();
    expect(h.notices).toEqual([runStartFloorNotice("zh-Hant-TW", BELOW)]);
    expect(h.noticeOptions[0]?.lang).toBe("zh-Hant-TW");
    h.controller.dispose();
  });

  it("at 960 × 540 Begin run starts the run with no notice", async () => {
    const h = createHarness({ viewport: { width: 960, height: 540 } });
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    expect(h.controller.activeRun()).not.toBeNull();
    expect(h.controller.hubStore.getState().screen).toBe("run");
    expect(h.surfaces).toHaveLength(1);
    expect(h.renderers).toHaveLength(1);
    expect(h.notices).toEqual([]);
    h.controller.dispose();
    expect(h.surfaces[0]!.disposed).toBe(true);
    expect(h.renderers[0]!.disposed).toBe(true);
  });

  it("a Retry under the floor ends the run, builds no new one, and returns to Camp with the notice", async () => {
    const h = createHarness();
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    const lifecycle = h.controller.activeRun()!;
    // The run UI drives the lifecycle `attach` was handed, which must be the guarded one.
    const uiLifecycle = h.attachedLifecycles[0]!;
    expect(uiLifecycle).toBe(lifecycle);
    // The window shrinks under the floor while the run lives; the run itself goes on (R-1.22).
    h.viewport.width = BELOW.width;
    h.viewport.height = BELOW.height;
    h.run(10);
    expect(h.controller.activeRun()).toBe(lifecycle);

    uiLifecycle.bridge.restartRun();
    await flush();
    expect(h.controller.activeRun()).toBeNull();
    expect(h.surfaces).toHaveLength(1);
    expect(h.surfaces[0]!.disposed).toBe(true);
    expect(h.renderers).toHaveLength(1);
    expect(h.renderers[0]!.disposed).toBe(true);
    expect(h.inputs).toHaveLength(1);
    expect(h.controller.hubStore.getState().screen).toBe("camp");
    expect(h.notices).toEqual([FLOOR_LINE]);
  });

  it("a Retry at the floor builds the next run", async () => {
    const h = createHarness({ viewport: { width: 960, height: 540 } });
    await h.walkToModeSelect("emberling", "classic");
    h.begin();
    h.endRun();
    h.attachedLifecycles[0]!.bridge.restartRun();
    expect(h.controller.activeRun()).not.toBeNull();
    expect(h.renderers).toHaveLength(2);
    expect(h.notices).toEqual([]);
    h.controller.dispose();
  });
});
