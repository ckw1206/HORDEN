/**
 * Hub screens (`08` §2.2–§2.5, §4.1, §5, §10; UI v2 §5.0–§5.3, §6). Rules: R-15.7 (a locked
 * creature cannot start a run), R-1.3 (modes), R-1.12 (Survival has no regions), R-11.5
 * (difficulty), R-13.1 (the three regions). The screens are hook-free trees, so these tests expand them and call the
 * real handler props. A disabled control is unreachable by keyboard, so the driver refuses
 * to activate one.
 */
import { Bestiary } from "@/ui/hub/bestiary/bestiary";
import { GEAR_PROFILE_FIELDS } from "./fixtures";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { CHARACTER_DEFS } from "@/content/creatures";
import { VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import type { HubPort, ProfileReadModel, RunSetup, SettingsModel } from "@/core/contracts";
import { BootGate, BootScreenView, START_STRINGS } from "@/ui/start";
import {
  CreatureCollection,
  COLLECTION_CSS,
  CreatureCollectionView,
  HUB_CATALOG,
  HUB_CSS,
  STATISTICS_CSS,
  SettingsScreen,
  Armory,
  SkillTree,
  RunHistory,
  HISTORY_CSS,
} from "@/ui/hub";
import { CONTENT_VERSION } from "@/content/registry";
import { LocaleMenu, missingKeys, WINDOW_CSS } from "@/ui/root/kit";
import {
  focusScreen,
  HubScreens,
  HubShell,
  handleShellKey,
  isTextEntry,
  SCREEN_EDGES,
  screensWithExit,
} from "@/ui/shell";
import { renderToStaticMarkup } from "react-dom/server";
import { SETTINGS_CSS } from "@/ui/settings";
import { START_CSS } from "@/ui/start";
import { createHubStore, HUB_TABS, type HubStore, type ShellScreen } from "@/ui/store/hub-store";
import { createSettingsStore } from "@/ui/store/settings-store";
import { CharacterPortrait } from "@/ui/hub/character-preview";

type El = ReactElement<Record<string, unknown>>;

/** Components that use hooks stay opaque; everything else expands to host elements. */
const OPAQUE: readonly unknown[] = [
  BootGate,
  CharacterPortrait,
  CreatureCollection,
  Bestiary,
  LocaleMenu,
  SettingsScreen,
  Armory,
  SkillTree,
  RunHistory,
];

function expand(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) expand(child as ReactNode, out);
    return out;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return out;
  const el = node as El;
  if (typeof el.type === "function" && !OPAQUE.includes(el.type)) {
    return expand((el.type as (props: unknown) => ReactNode)(el.props), out);
  }
  if (typeof el.type !== "symbol") out.push(el);
  if (typeof el.type !== "function") expand(el.props["children"] as ReactNode, out);
  return out;
}

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((child) => textOf(child as ReactNode)).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node !== "object" || node === null || !("props" in node)) return "";
  const el = node as El;
  if (typeof el.type === "function" && !OPAQUE.includes(el.type)) {
    return textOf((el.type as (props: unknown) => ReactNode)(el.props));
  }
  return textOf(el.props["children"] as ReactNode);
}

const SETTINGS: SettingsModel = {
  camSensitivity: 1,
  invertY: false,
  uiScale: 1,
  shakeIntensity: 1,
  bloom: true,
  damageNumbers: true,
  cameraDistance: 1,
  armorySeenUid: -1,
  bestiarySeen: [],
  keyBindings: {},
  graphicsQuality: "auto",
  threatMarkers: true,
  lowHealthWarning: true,
  reducedMotion: false,
  difficulty: "Normal",
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
};

const OWNED: ProfileReadModel = {
  essenceBalance: 120,
  ...GEAR_PROFILE_FIELDS,
  ownedCreatureIds: ["emberling", "aquafin"],
  bestRunScore: 0,
  statistics: {
    totalRuns: 0,
    totalKills: 0,
    bossesDefeated: 0,
    stagesCompleted: 0,
    creaturesUnlocked: 1,
    totalPlaytimeS: 0,
    bestSurvivalTimeS: 0,
    bestRunScore: 0,
    totalEssenceEarned: 0,
  },
};

interface Rig {
  readonly store: HubStore;
  readonly port: HubPort & { readonly writeSettings: ReturnType<typeof vi.fn> };
  readonly onBeginRun: ReturnType<typeof vi.fn<(setup: RunSetup) => void>>;
  readonly loadContent: ReturnType<typeof vi.fn<() => Promise<void>>>;
  screen(): El[];
  byId(id: string): El;
  has(id: string): boolean;
}

function rig(profile: ProfileReadModel = OWNED, loadContent?: () => Promise<void>): Rig {
  const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
  const settingsStore = createSettingsStore(SETTINGS);
  const port = {
    readProfile: vi.fn(() => Promise.resolve(profile)),
    readSettings: () => settingsStore.getState().settings,
    writeSettings: vi.fn(),
    equipItem: vi.fn(() => Promise.resolve({ ok: true as const })),
    upgradeItem: vi.fn(() => Promise.resolve({ ok: true as const })),
    awakenItem: vi.fn(() => Promise.resolve({ ok: true as const })),
    socketGlyph: vi.fn(() => Promise.resolve({ ok: true as const })),
    fuseGlyph: vi.fn(() => Promise.resolve({ ok: true as const })),
    rerollGlyph: vi.fn(() => Promise.resolve({ ok: true as const })),
    repairItem: vi.fn(() => Promise.resolve({ ok: true as const })),
    rerollAffix: vi.fn(() => Promise.resolve({ ok: true as const })),
    salvageItem: vi.fn(() => Promise.resolve({ ok: true as const })),
    allocateTreeNode: vi.fn(() => Promise.resolve({ ok: true as const })),
    resetSkillTree: vi.fn(() => Promise.resolve({ ok: true as const })),
    resetProgress: vi.fn(() => Promise.resolve({ ok: true as const })),
    isSaveWritable: vi.fn(() => true),
    readRunHistory: vi.fn(() => Promise.resolve([])),
  };
  const onBeginRun = vi.fn<(setup: RunSetup) => void>();
  const load = vi.fn<() => Promise<void>>(loadContent ?? (() => Promise.resolve()));
  const screen = (): El[] =>
    expand(
      <HubScreens
        state={store.getState()}
        store={store}
        port={port}
        settingsStore={settingsStore}
        loadContent={load}
        onBeginRun={onBeginRun}
        regions={VERDANT_REGIONS.map((region) => region.displayName)}
        locale={settingsStore.getState().settings.locale}
      />,
    );
  const find = (id: string): El | undefined =>
    screen().find((el) => el.props["data-testid"] === id);
  return {
    store,
    port,
    onBeginRun,
    loadContent: load,
    screen,
    has: (id) => find(id) !== undefined,
    byId: (id) => {
      const found = find(id);
      if (found === undefined) throw new Error(`no element ${id} on ${store.getState().screen}`);
      return found;
    },
  };
}

/** A keyboard activation: Enter or Space on a button, an arrow or Space on a radio. */
function activate(el: El): void {
  if (el.props["disabled"] === true) throw new Error("a disabled control cannot be focused");
  const handler = (el.type === "input" ? el.props["onChange"] : el.props["onClick"]) as
    ((event?: unknown) => void) | undefined;
  if (handler === undefined) throw new Error(`no handler on ${String(el.props["data-testid"])}`);
  handler({ currentTarget: {} });
}

async function toCamp(r: Rig): Promise<void> {
  r.store.getState().play();
  const gate = r.screen().find((el) => el.type === BootGate);
  await (gate?.props["load"] as () => Promise<void>)();
}

const IDS = CHARACTER_DEFS.map((def) => def.id);

/** Server rendering reads a store's initial state; point it at the live one for the shell. */
function liveForServer(store: HubStore): HubStore {
  store.getInitialState = store.getState;
  return store;
}

describe("Start (08 §2.4, §2.5; UI v2 §5.1)", () => {
  it("shows C1 and C2 and the content version; without a cloud port there is no account row", () => {
    const r = rig();
    expect(textOf(r.byId("start-helper"))).toBe(START_STRINGS.helper);
    expect(START_STRINGS.helper).toContain('"Keep progress?"');
    expect(textOf(r.byId("start-tagline"))).toBe(
      "No account needed — runs are kept only if you keep them. Rank is always kept.",
    );
    expect(r.screen().map((el) => el.props["data-testid"])).not.toContain("start-sign-in");
    expect(textOf(r.byId("start-version"))).toContain(CONTENT_VERSION);
  });

  it("Play is the one primary control", () => {
    const r = rig();
    const primaries = r.screen().filter((el) => el.props["data-variant"] === "primary");
    expect(primaries.map((el) => el.props["data-testid"])).toEqual(["start-play"]);
    expect(r.byId("start-play").props["data-autofocus"]).toBe("true");
  });

  it("Boot renders inside the Start window in place of its body (08 §2.5)", () => {
    const r = rig();
    activate(r.byId("start-play"));
    expect(r.store.getState().screen).toBe("boot");
    expect(r.has("start-screen")).toBe(true);
    expect(r.screen().some((el) => el.type === BootGate)).toBe(true);
    expect(r.has("start-play")).toBe(false);
    expect(r.has("start-sign-in")).toBe(false);
  });

  it("has no disabled control with a handler on any screen (08 §2.4)", async () => {
    const r = rig();
    const check = (): void => {
      for (const el of r.screen()) {
        if (el.props["disabled"] !== true) continue;
        expect(Object.keys(el.props).filter((key) => /^on[A-Z]/.test(key))).toEqual([]);
      }
    };
    check();
    await toCamp(r);
    for (const id of IDS) {
      r.store.getState().selectCreature(id);
      check();
    }
    for (const tab of HUB_TABS) {
      r.store.getState().setScreen(tab);
      check();
    }
  });
});

describe("Boot (08 §2.3, §2.5.3)", () => {
  it("offers Retry and Back on the failure panel, both live", () => {
    const onRetry = vi.fn();
    const onBack = vi.fn();
    const els = expand(
      <BootScreenView status="failed" message="bad record" onRetry={onRetry} onBack={onBack} />,
    );
    const byId = (id: string): El => els.find((el) => el.props["data-testid"] === id) as El;
    expect(textOf(byId("boot-failure-message"))).toBe("bad record");
    activate(byId("boot-retry"));
    activate(byId("boot-back"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("keeps Back live while loading", () => {
    const onBack = vi.fn();
    const els = expand(
      <BootScreenView status="loading" message="" onRetry={vi.fn()} onBack={onBack} />,
    );
    activate(els.find((el) => el.props["data-testid"] === "boot-back") as El);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("stays on Boot when the content load fails, and reaches Camp once it resolves", async () => {
    let fail = true;
    const r = rig(
      OWNED,
      vi.fn(() => (fail ? Promise.reject(new Error("registry invalid")) : Promise.resolve())),
    );
    r.store.getState().play();
    const gate = (): (() => Promise<void>) =>
      r.screen().find((el) => el.type === BootGate)?.props["load"] as () => Promise<void>;
    await expect(gate()()).rejects.toThrow("registry invalid");
    expect(r.store.getState().screen).toBe("boot");
    fail = false;
    await gate()();
    expect(r.store.getState().screen).toBe("camp");
    expect(r.store.getState().essenceBalance).toBe(120);
  });
});

describe("top bar (08 §4.1, UI v2 §5.2)", () => {
  it("is on every hub tab with one live button per tab, the active one marked, and the Essence chip", async () => {
    const r = rig();
    await toCamp(r);
    for (const tab of HUB_TABS) {
      r.store.getState().setScreen(tab);
      expect(textOf(r.byId("hub-essence"))).toContain("120");
      for (const other of HUB_TABS) {
        const button = r.byId(`tab-${other}`);
        expect(button.props["disabled"]).not.toBe(true);
        expect(button.props["aria-current"]).toBe(other === tab ? "page" : undefined);
      }
    }
    activate(r.byId("tab-armory"));
    expect(r.store.getState().screen).toBe("armory");
    activate(r.byId("tab-camp"));
    expect(r.store.getState().screen).toBe("camp");
  });

  it("R-23.17: the gold chip sits beside the Essence chip on every hub tab and follows a refresh", async () => {
    const r = rig({ ...OWNED, goldBalance: 12_345 });
    await toCamp(r);
    for (const tab of HUB_TABS) {
      r.store.getState().setScreen(tab);
      expect(textOf(r.byId("hub-gold"))).toContain("12,345");
      expect(textOf(r.byId("hub-essence"))).toContain("120");
    }
    r.store.getState().profileRefreshed({ ...OWNED, goldBalance: 99 });
    expect(textOf(r.byId("hub-gold"))).toContain("99");
    expect(textOf(r.byId("hub-gold"))).not.toContain("12,345");
  });

  it("mounts the Armory on the hub's profile and port, opened on the highlighted creature's class (08 §16.2)", async () => {
    const r = rig();
    await toCamp(r);
    r.store.getState().selectCreature("emberling");
    r.store.getState().setScreen("armory");
    const armory = r.screen().find((el) => el.type === Armory);
    expect(armory?.props["port"]).toBe(r.port);
    expect(armory?.props["classId"]).toBe(
      CHARACTER_DEFS.find((d) => d.id === "emberling")?.classId,
    );
    r.store.getState().setScreen("camp");
    r.store.getState().setScreen("armory");
    activate(r.byId("tab-camp"));
    expect(r.store.getState().screen).toBe("camp");
  });

  it("mounts the Skill Tree on the hub's profile and port, opened on the highlighted creature's class (08 §16.3)", async () => {
    const r = rig();
    await toCamp(r);
    r.store.getState().selectCreature("emberling");
    r.store.getState().setScreen("tree");
    const tree = r.screen().find((el) => el.type === SkillTree);
    expect(tree?.props["port"]).toBe(r.port);
    expect(tree?.props["classId"]).toBe(CHARACTER_DEFS.find((d) => d.id === "emberling")?.classId);
    expect(tree?.props["profile"]).toBe(r.store.getState().profile);
  });

  it("mounts the real Skill Tree, Statistics and Settings on the hub's profile and port", async () => {
    const r = rig({ ...OWNED, statistics: { ...OWNED.statistics, totalKills: 321 } });
    await toCamp(r);
    r.store.getState().setScreen("tree");
    const tree = r.screen().find((el) => el.type === SkillTree);
    expect(tree?.props["port"]).toBe(r.port);
    expect((tree?.props["profile"] as ProfileReadModel).essenceBalance).toBe(120);
    // A tree point hands the re-read profile back, and the top-bar chip shows its balance.
    (tree?.props["onProfileChange"] as (p: ProfileReadModel) => void)({
      ...(tree?.props["profile"] as ProfileReadModel),
      essenceBalance: 7,
    });
    expect(textOf(r.byId("hub-essence"))).toContain("7");
    expect(textOf(r.byId("hub-essence"))).not.toContain("120");
    r.store.getState().setScreen("statistics");
    expect(textOf(r.byId("statistics-value-totalKills"))).toBe("321");
    expect(r.byId("statistics-screen").props["lang"]).toBe("en-US");
    expect(r.has("statistics-back")).toBe(false);
    r.store.getState().setScreen("settings");
    expect(r.screen().some((el) => el.type === SettingsScreen)).toBe(true);
  });

  it("12-save.md §17: the History tab mounts the play history on the hub's port and locale", async () => {
    const r = rig();
    await toCamp(r);
    r.store.getState().setScreen("history");
    const history = r.screen().find((el) => el.type === RunHistory);
    expect(history?.props["port"]).toBe(r.port);
    expect(history?.props["locale"]).toBe("en-US");
  });

  it("the Settings tab wires the reset to the port and disables it while the save is unwritable (R-15.14)", async () => {
    const r = rig();
    await toCamp(r);
    r.store.getState().setScreen("settings");
    const settingsOf = () =>
      (r.screen().find((el) => el.type === SettingsScreen)?.props["settings"] ?? {}) as {
        onResetProgress?: () => Promise<unknown>;
        resetUnwritable?: boolean;
      };
    expect(settingsOf().resetUnwritable).toBe(false);
    await settingsOf().onResetProgress?.();
    expect(r.port.resetProgress).toHaveBeenCalledOnce();
    vi.mocked(r.port.isSaveWritable).mockReturnValue(false);
    expect(settingsOf().resetUnwritable).toBe(true);
  });

  it("loads each stylesheet once on every hub tab", async () => {
    const r = rig();
    await toCamp(r);
    const sheets = {
      WINDOW_CSS,
      HUB_CSS,
      START_CSS,
      COLLECTION_CSS,
      STATISTICS_CSS,
      HISTORY_CSS,
      SETTINGS_CSS,
    };
    for (const tab of HUB_TABS) {
      r.store.getState().setScreen(tab);
      const html = renderToStaticMarkup(
        <HubShell
          store={liveForServer(r.store)}
          port={r.port}
          settingsStore={createSettingsStore(SETTINGS)}
          loadContent={r.loadContent}
          onBeginRun={r.onBeginRun}
        />,
      );
      expect(html, tab).toContain(`data-screen="${tab}"`);
      for (const [name, css] of Object.entries(sheets)) {
        const probe = css.trim().slice(0, 120);
        expect(html.split(probe).length - 1, `${name} on ${tab}`).toBe(1);
      }
    }
  });

  it("the Collection tab mounts the collection with every creature card", async () => {
    const r = rig();
    await toCamp(r);
    r.store.getState().setScreen("collection");
    const collection = r.screen().find((el) => el.type === CreatureCollection);
    const cards = collection?.props["cards"] as readonly { id: string; locked: boolean }[];
    expect(cards.map((card) => card.id)).toEqual(IDS);
    expect(cards.find((card) => card.id === "thornback")?.locked).toBe(true);
  });
});

describe("Camp (08 §5, R-15.7, UI v2 §5.2)", () => {
  it("draws the roster strip, the details window and the creature's passive trait", async () => {
    const r = rig();
    await toCamp(r);
    for (const id of IDS) expect(r.has(`roster-${id}`)).toBe(true);
    expect(r.byId("roster-emberling").props["data-selected"]).toBe("true");
    expect(textOf(r.byId("detail-passive-name"))).toBe("Ember Attunement");
    expect(textOf(r.byId("detail-passive-description"))).toContain("5% chance");
    expect(textOf(r.byId("detail-ultimate"))).toContain("Pyre Cataclysm");
  });

  it("a locked creature is inspectable; Begin run is disabled, unhandled and labelled with the requirement", async () => {
    const r = rig();
    await toCamp(r);
    activate(r.byId("roster-thornback-radio"));
    expect(r.byId("creature-detail").props["data-creature"]).toBe("thornback");
    expect(r.byId("creature-detail").props["data-locked"]).toBe("true");
    const begin = r.byId("begin-run");
    expect(begin.props["disabled"]).toBe(true);
    expect(begin.props["onClick"]).toBeUndefined();
    expect(textOf(begin)).toContain("Complete a Classic run");
    expect(textOf(r.byId("detail-status"))).toContain("Complete a Classic run");
    expect(() => activate(begin)).toThrow();
    expect(r.store.getState().beginRun()).toBeNull();
    expect(r.onBeginRun).not.toHaveBeenCalled();
  });

  it("Begin run is the one primary control and takes initial focus on an unlocked creature", async () => {
    const r = rig();
    await toCamp(r);
    const primaries = r.screen().filter((el) => el.props["data-variant"] === "primary");
    expect(primaries.map((el) => el.props["data-testid"])).toEqual(["begin-run"]);
    expect(r.byId("begin-run").props["data-autofocus"]).toBe("true");
  });

  it("shows the three region names as plain text for Classic and no region row for Survival", async () => {
    const r = rig();
    await toCamp(r);
    const names = r
      .screen()
      .filter((el) => el.props["data-testid"] === "region-name")
      .map((el) => textOf(el));
    expect(names).toEqual(VERDANT_REGIONS.map((region) => region.displayName));
    expect(names).toHaveLength(3);
    const inside = expand(r.byId("region-row").props["children"] as ReactNode);
    expect(
      inside.filter((el) => ["input", "button", "select"].includes(el.type as string)),
    ).toEqual([]);
    activate(r.byId("mode-survival"));
    expect(r.has("region-row")).toBe(false);
  });

  it("writes a changed difficulty through the port", async () => {
    const r = rig();
    await toCamp(r);
    activate(r.byId("difficulty-Hard"));
    expect(r.store.getState().selectedDifficulty).toBe("Hard");
    expect(r.port.writeSettings).toHaveBeenCalledWith({ difficulty: "Hard" });
  });
});

describe("Collection (08 §4.2, UI v2 §5.3)", () => {
  it("is read-only: no primary or launch control, a progress line, and the Bestiary under the chips", async () => {
    const r = rig();
    await toCamp(r);
    r.store.getState().setScreen("collection");
    const collection = r.screen().find((el) => el.type === CreatureCollection);
    const els = expand(
      <CreatureCollectionView
        cards={collection?.props["cards"] as never}
        viewedId="thornback"
        onView={vi.fn()}
      />,
    );
    const byId = (id: string): El => els.find((el) => el.props["data-testid"] === id) as El;
    expect(textOf(byId("collection-progress"))).toBe("2 / 3 characters");
    expect(textOf(byId("collection-heading"))).toBe("Characters");
    expect(els.some((el) => el.props["data-testid"] === "begin-run")).toBe(false);
    expect(els.some((el) => el.props["data-variant"] === "primary")).toBe(false);
    expect(els.some((el) => el.type === Bestiary)).toBe(true);
    expect(els.some((el) => el.props["data-testid"] === "later-bestiary")).toBe(false);
    expect(byId("creature-detail").props["data-creature"]).toBe("thornback");
  });
});

describe("hub keys (UI v2 §6, 08 §2.2)", () => {
  const ctx = { creatureIds: IDS, inField: false };

  it("Q and E cycle the tabs; Esc returns a non-Camp tab to Camp and is inert on Camp, Start and the run", async () => {
    const r = rig();
    expect(handleShellKey("Escape", r.store, ctx)).toBe(false);
    expect(handleShellKey("e", r.store, ctx)).toBe(false);
    expect(r.store.getState().screen).toBe("start");
    await toCamp(r);
    expect(handleShellKey("Escape", r.store, ctx)).toBe(false);
    expect(handleShellKey("e", r.store, ctx)).toBe(true);
    expect(r.store.getState().screen).toBe("collection");
    expect(handleShellKey("E", r.store, ctx)).toBe(true);
    expect(r.store.getState().screen).toBe("armory");
    expect(handleShellKey("q", r.store, ctx)).toBe(true);
    expect(r.store.getState().screen).toBe("collection");
    expect(handleShellKey("Escape", r.store, ctx)).toBe(true);
    expect(r.store.getState().screen).toBe("camp");
    r.store.getState().beginRun();
    expect(handleShellKey("Escape", r.store, ctx)).toBe(false);
    expect(handleShellKey("e", r.store, ctx)).toBe(false);
    expect(r.store.getState().screen).toBe("run");
  });

  it("while the language menu has focus, Q/E and ←/→ stay with it; Esc still leaves a tab", async () => {
    const r = rig();
    await toCamp(r);
    const menu = { ...ctx, inMenu: true };
    for (const key of ["q", "e", "ArrowLeft", "ArrowRight"]) {
      expect(handleShellKey(key, r.store, menu), key).toBe(false);
    }
    expect(r.store.getState().screen).toBe("camp");
    expect(r.store.getState().selectedCreatureId).toBe("emberling");
    r.store.getState().setScreen("settings");
    expect(handleShellKey("Escape", r.store, menu)).toBe(true);
    expect(r.store.getState().screen).toBe("camp");
  });

  it("a Ctrl/Alt/Meta chord of Q/E/←/→ is unbound and not consumed (08 §10.8); Esc still leaves a tab", async () => {
    const r = rig();
    await toCamp(r);
    const chord = { ...ctx, modified: true };
    for (const key of ["q", "Q", "e", "E", "ArrowLeft", "ArrowRight"]) {
      expect(handleShellKey(key, r.store, chord), key).toBe(false);
    }
    expect(r.store.getState().screen).toBe("camp");
    expect(r.store.getState().selectedCreatureId).toBe("emberling");
    expect(handleShellKey("e", r.store, { ...ctx, modified: false })).toBe(true);
    expect(r.store.getState().screen).toBe("collection");
    expect(handleShellKey("Escape", r.store, chord)).toBe(true);
    expect(r.store.getState().screen).toBe("camp");
  });

  it("while the player types in a text box, Q/E/←/→ stay in it; Esc still leaves a tab", async () => {
    const r = rig();
    await toCamp(r);
    const typing = { ...ctx, typing: true };
    for (const key of ["q", "Q", "e", "E", "ArrowLeft", "ArrowRight"]) {
      expect(handleShellKey(key, r.store, typing), key).toBe(false);
    }
    expect(r.store.getState().screen).toBe("camp");
    expect(r.store.getState().selectedCreatureId).toBe("emberling");
    r.store.getState().setScreen("settings");
    expect(handleShellKey("e", r.store, typing)).toBe(false);
    expect(r.store.getState().screen).toBe("settings");
    expect(handleShellKey("Escape", r.store, typing)).toBe(true);
    expect(r.store.getState().screen).toBe("camp");
  });

  it("text boxes, textareas and editable elements count as typing; sliders and buttons do not", () => {
    const input = (type?: string) => ({
      tagName: "INPUT",
      ...(type === undefined ? {} : { type }),
    });
    for (const target of [
      input(),
      input("text"),
      input("search"),
      input("email"),
      { tagName: "TEXTAREA" },
      { tagName: "DIV", isContentEditable: true },
    ]) {
      expect(isTextEntry(target as unknown as EventTarget), JSON.stringify(target)).toBe(true);
    }
    for (const target of [
      input("range"),
      input("checkbox"),
      input("radio"),
      { tagName: "BUTTON" },
      { tagName: "DIV", isContentEditable: false },
      null,
    ]) {
      expect(isTextEntry(target as unknown as EventTarget), JSON.stringify(target)).toBe(false);
    }
  });

  it("←/→ switch Camp's creature, wrapping, except inside a field or on another tab", async () => {
    const r = rig();
    await toCamp(r);
    expect(handleShellKey("ArrowRight", r.store, ctx)).toBe(true);
    expect(r.store.getState().selectedCreatureId).toBe(IDS[1]);
    expect(handleShellKey("ArrowLeft", r.store, ctx)).toBe(true);
    expect(handleShellKey("ArrowLeft", r.store, ctx)).toBe(true);
    expect(r.store.getState().selectedCreatureId).toBe(IDS[IDS.length - 1]);
    expect(handleShellKey("ArrowRight", r.store, { ...ctx, inField: true })).toBe(false);
    expect(r.store.getState().selectedCreatureId).toBe(IDS[IDS.length - 1]);
    r.store.getState().setScreen("collection");
    expect(handleShellKey("ArrowRight", r.store, ctx)).toBe(false);
    expect(handleShellKey("Enter", r.store, ctx)).toBe(false);
  });
});

describe("keyboard-only route (08 §10, UI v2 §5.0)", () => {
  it("reaches the first run in two activations: Play, then Begin run", async () => {
    const r = rig();
    activate(r.byId("start-play"));
    const gate = r.screen().find((el) => el.type === BootGate);
    await (gate?.props["load"] as () => Promise<void>)();
    activate(r.byId("begin-run"));
    expect(r.onBeginRun).toHaveBeenCalledWith({
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    expect(r.store.getState().screen).toBe("run");
    expect(r.screen()).toEqual([]);
  });

  it("produces the setup the choices name", async () => {
    const r = rig();
    await toCamp(r);
    activate(r.byId("roster-aquafin-radio"));
    activate(r.byId("mode-survival"));
    activate(r.byId("difficulty-Hard"));
    activate(r.byId("begin-run"));
    expect(r.onBeginRun).toHaveBeenCalledTimes(1);
    expect(r.onBeginRun).toHaveBeenCalledWith({
      mode: "survival",
      creatureId: "aquafin",
      difficulty: "Hard",
    });
  });
});

describe("navigation graph (08 §2.2, §2.3)", () => {
  async function arrive(r: Rig, screen: ShellScreen): Promise<void> {
    if (screen === "start") return;
    if (screen === "boot") return r.store.getState().play();
    await toCamp(r);
    if (screen === "run") {
      r.store.getState().beginRun();
      return;
    }
    r.store.getState().setScreen(screen);
  }

  it("takes every edge by its control or key", async () => {
    for (const edge of SCREEN_EDGES) {
      const r = rig();
      await arrive(r, edge.from);
      expect(r.store.getState().screen).toBe(edge.from);
      const key = `${edge.from}>${edge.to}`;
      if (edge.from === "start") activate(r.byId("start-play"));
      else if (edge.from === "boot") {
        const gate = r.screen().find((el) => el.type === BootGate);
        if (edge.to === "camp") await (gate?.props["load"] as () => Promise<void>)();
        else (gate?.props["onBack"] as () => void)();
      } else if (edge.from === "run") r.store.getState().returnToMainMenu(OWNED);
      else if (edge.trigger === "Begin run") activate(r.byId("begin-run"));
      else if (edge.trigger === "tab") activate(r.byId(`tab-${edge.to}`));
      else if (edge.trigger === "Esc") {
        expect(handleShellKey("Escape", r.store)).toBe(true);
      } else throw new Error(`no driver for ${key}`);
      expect(r.store.getState().screen, key).toBe(edge.to);
    }
  });

  it("has a tab edge between every ordered pair of tabs and an Esc edge to Camp from every other tab", () => {
    for (const from of HUB_TABS) {
      for (const to of HUB_TABS) {
        if (from === to) continue;
        expect(
          SCREEN_EDGES.some((e) => e.from === from && e.to === to && e.trigger === "tab"),
        ).toBe(true);
      }
      expect(SCREEN_EDGES.some((e) => e.from === from && e.trigger === "Esc")).toBe(
        from !== "camp",
      );
    }
  });

  it("gives every node but the app-owned run an exit", () => {
    const exits = screensWithExit();
    for (const node of ["start", "boot", ...HUB_TABS] as const) {
      expect(exits.has(node), `${node} is a dead end`).toBe(true);
    }
  });

  it("08 §2.1: a screen whose autofocus control is missing or disabled focuses the shell, so Esc still reaches it", () => {
    function fakeRoot(target: "none" | "disabled" | "enabled") {
      const doc = { activeElement: null as unknown };
      const root = {
        ownerDocument: doc,
        focus: vi.fn(() => {
          doc.activeElement = root;
        }),
        contains: (el: unknown) => el === root || el === button,
        querySelector: () => (target === "none" ? null : button),
      };
      const button = {
        focus: vi.fn(() => {
          if (target === "enabled") doc.activeElement = button;
        }),
      };
      focusScreen(root as unknown as HTMLElement);
      return { root, button, doc };
    }
    for (const target of ["none", "disabled"] as const) {
      const { root, doc } = fakeRoot(target);
      expect(root.focus, target).toHaveBeenCalledTimes(1);
      expect(doc.activeElement).toBe(root);
    }
    const ok = fakeRoot("enabled");
    expect(ok.button.focus).toHaveBeenCalledTimes(1);
    expect(ok.root.focus).not.toHaveBeenCalled();
    expect(ok.doc.activeElement).toBe(ok.button);
  });
});

describe("module boundary (IR-5)", () => {
  it("imports nothing from sim in the hub, start, shell or the hub store", () => {
    const roots = ["src/ui/hub", "src/ui/start", "src/ui/shell"];
    const filesUnder = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? filesUnder(path) : [path];
      });
    const files = roots.flatMap(filesUnder);
    files.push("src/ui/store/hub-store.ts");
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/from\s+["'][^"']*\/sim(\/|["'])/);
      expect(source, file).not.toMatch(/from\s+["']@\/(sim|services|app)/);
    }
  });
});

describe("hub copy in a locale (UI v2 F9)", () => {
  it("the Statistics tab follows the settings locale", async () => {
    const r = rig();
    await toCamp(r);
    const zhStore = createSettingsStore({ ...SETTINGS, locale: "zh-Hant-TW" });
    const render = (): string =>
      renderToStaticMarkup(
        <HubShell
          store={liveForServer(r.store)}
          port={r.port}
          settingsStore={zhStore}
          loadContent={r.loadContent}
          onBeginRun={r.onBeginRun}
        />,
      );
    r.store.getState().setScreen("statistics");
    const stats = render();
    expect(stats).toMatch(
      /data-testid="statistics-screen"[^>]*lang="zh-Hant-TW"|lang="zh-Hant-TW"[^>]*data-testid="statistics-screen"/,
    );
    expect(stats).toContain(">統計<");
  });

  it("drafts every hub string in zh-Hant-TW and renders Camp and the top bar in it", async () => {
    expect(missingKeys(HUB_CATALOG, "zh-Hant-TW")).toEqual([]);
    const r = rig();
    await toCamp(r);
    const zh = expand(
      <HubScreens
        state={r.store.getState()}
        store={r.store}
        port={r.port}
        settingsStore={createSettingsStore({ ...SETTINGS, locale: "zh-Hant-TW" })}
        loadContent={r.loadContent}
        onBeginRun={r.onBeginRun}
        regions={VERDANT_REGIONS.map((region) => region.displayName)}
        locale="zh-Hant-TW"
      />,
    );
    const byId = (id: string): El => zh.find((el) => el.props["data-testid"] === id) as El;
    expect(textOf(byId("tab-camp"))).toBe("營地");
    expect(textOf(byId("begin-run"))).toContain("開始冒險");
    expect(byId("camp").props["lang"]).toBe("zh-Hant-TW");
    expect(textOf(byId("tab-camp"))).not.toBe(textOf(r.byId("tab-camp")));
  });
});
