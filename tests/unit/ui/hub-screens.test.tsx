/**
 * Hub screens (`08` §2.2–§2.5, §4.1, §5, §10). Rules: R-15.7 (a locked creature cannot start
 * a run), R-1.3 (modes), R-1.12 (Survival has no regions), R-11.5 (difficulty), R-13.1 (the
 * three regions). The screens are hook-free trees, so these tests expand them and call the
 * real handler props. A disabled control is unreachable by keyboard, so the driver refuses
 * to activate one.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { CHARACTER_DEFS } from "@/content/creatures";
import { VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import type { HubPort, ProfileReadModel, RunSetup, SettingsModel } from "@/core/contracts";
import { BootGate, BootScreenView, START_STRINGS } from "@/ui/start";
import { HUB_STRINGS, SettingsScreen, UpgradeLaboratory } from "@/ui/hub";
import { focusScreen, HubScreens, handleShellKey, SCREEN_EDGES, screensWithExit } from "@/ui/shell";
import { BACK_TARGET, createHubStore, type HubStore, type ShellScreen } from "@/ui/store/hub-store";
import { createSettingsStore } from "@/ui/store/settings-store";

type El = ReactElement<Record<string, unknown>>;

/** Components that use hooks stay opaque; everything else expands to host elements. */
const OPAQUE: readonly unknown[] = [BootGate, SettingsScreen, UpgradeLaboratory];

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
  screenShake: true,
  reducedMotion: false,
  difficulty: "Normal",
  locale: "en-US",
  highContrastHud: false,
};

const OWNED: ProfileReadModel = {
  essenceBalance: 120,
  ownedCreatureIds: ["emberling", "aquafin"],
  bestRunScore: 0,
  metaLevels: { vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0 },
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
    purchaseUpgrade: vi.fn(() => Promise.resolve({ ok: true as const })),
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

async function bootTo(r: Rig, screen: ShellScreen): Promise<void> {
  r.store.getState().play();
  const gate = r.screen().find((el) => el.type === BootGate);
  await (gate?.props["load"] as () => Promise<void>)();
  if (screen === "mainMenu") return;
  if (screen === "settings") return r.store.getState().openSettings();
  if (screen === "collection") return r.store.getState().openCollection();
  if (screen === "laboratory") return r.store.getState().openLaboratory();
  if (screen === "statistics") return r.store.getState().openStatistics();
  r.store.getState().openCharacterSelect();
  if (screen === "characterSelect") return;
  r.store.getState().selectCreature();
}

describe("Start (08 §2.4, §2.5)", () => {
  it("shows C1 and C2 and the two exact account labels", () => {
    const r = rig();
    expect(textOf(r.byId("start-helper"))).toBe(START_STRINGS.helper);
    expect(START_STRINGS.helper).toContain('"Keep progress?"');
    expect(textOf(r.byId("start-tagline"))).toBe(
      "No account needed — runs are kept only if you keep them. Rank is always kept.",
    );
    expect(textOf(r.byId("start-sign-in"))).toBe("Sign in — not in this phase");
    expect(textOf(r.byId("start-create-account"))).toBe("Create account — not in this phase");
  });

  it("renders the account rows disabled with no handler of any kind", () => {
    const r = rig();
    for (const id of ["start-sign-in", "start-create-account"]) {
      const el = r.byId(id);
      expect(el.props["disabled"]).toBe(true);
      expect(Object.keys(el.props).filter((key) => /^on[A-Z]/.test(key))).toEqual([]);
    }
    expect(() => activate(r.byId("start-sign-in"))).toThrow();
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
    await bootTo(r, "characterSelect");
    r.store.getState().highlight("thornback");
    check();
    r.store.getState().selectCreature();
    r.store.getState().highlight("aquafin");
    r.store.getState().selectCreature();
    check();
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

  it("stays on Boot when the content load fails, and reaches the menu once it resolves", async () => {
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
    expect(r.store.getState().screen).toBe("mainMenu");
    expect(r.store.getState().essenceBalance).toBe(120);
  });
});

describe("MainMenu (08 §4.1)", () => {
  it("ships Play and the meta row, each live and none disabled", async () => {
    const r = rig();
    await bootTo(r, "mainMenu");
    const buttons = r
      .screen()
      .filter((el) => el.type === "button")
      .map((el) => el.props["data-testid"]);
    expect(buttons).toEqual([
      "menu-play",
      "menu-collection",
      "menu-laboratory",
      "menu-statistics",
      "menu-settings",
    ]);
    for (const id of buttons) {
      const button = r.byId(id as string);
      expect(button.props["disabled"], `${String(id)} is disabled`).not.toBe(true);
      expect(typeof button.props["onClick"], `${String(id)} has no handler`).toBe("function");
    }
    expect(textOf(r.byId("menu-essence"))).toContain("120");
    activate(r.byId("menu-settings"));
    expect(r.store.getState().screen).toBe("settings");
  });

  it("Creature Collection draws one card per creature of the profile and its Back reaches the menu", async () => {
    const r = rig();
    await bootTo(r, "mainMenu");
    activate(r.byId("menu-collection"));
    expect(r.store.getState().screen).toBe("collection");
    for (const def of CHARACTER_DEFS) expect(r.has(`collection-${def.id}`)).toBe(true);
    expect(r.byId("collection-aquafin").props["data-locked"]).toBe("false");
    expect(r.byId("collection-thornback").props["data-locked"]).toBe("true");
    activate(r.byId("collection-back"));
    expect(r.store.getState().screen).toBe("mainMenu");
  });

  it("Upgrade Laboratory mounts the real screen on the hub's profile and the port", async () => {
    const r = rig();
    await bootTo(r, "mainMenu");
    activate(r.byId("menu-laboratory"));
    expect(r.store.getState().screen).toBe("laboratory");
    const lab = r.screen().find((el) => el.type === UpgradeLaboratory);
    expect(lab?.props["profile"]).toBe(OWNED);
    expect(lab?.props["port"]).toBe(r.port);
    (lab?.props["onBack"] as () => void)();
    expect(r.store.getState().screen).toBe("mainMenu");
  });

  it("Statistics draws the profile's nine counters and its Back reaches the menu", async () => {
    const r = rig({
      ...OWNED,
      statistics: { ...OWNED.statistics, totalKills: 321, totalPlaytimeS: 3725 },
    });
    await bootTo(r, "mainMenu");
    activate(r.byId("menu-statistics"));
    expect(r.store.getState().screen).toBe("statistics");
    expect(textOf(r.byId("statistics-value-totalKills"))).toBe("321");
    expect(textOf(r.byId("statistics-value-totalPlaytimeS"))).toBe("01:02:05");
    activate(r.byId("statistics-back"));
    expect(r.store.getState().screen).toBe("mainMenu");
  });

  it("the meta screens open only from the menu", async () => {
    const r = rig();
    await bootTo(r, "characterSelect");
    r.store.getState().openCollection();
    r.store.getState().openLaboratory();
    r.store.getState().openStatistics();
    expect(r.store.getState().screen).toBe("characterSelect");
  });
});

describe("CharacterSelect (08 §5, R-15.7)", () => {
  it("draws one roster card per record and the passive label for a null passive", async () => {
    const r = rig();
    await bootTo(r, "characterSelect");
    for (const def of CHARACTER_DEFS) expect(r.has(`roster-${def.id}`)).toBe(true);
    expect(textOf(r.byId("detail-passive"))).toBe("Passive — not in this phase");
    expect(textOf(r.byId("detail-ultimate"))).toContain("Pyre Cataclysm");
  });

  it("cannot advance on a locked creature: Select is disabled, unhandled, and the store refuses", async () => {
    const r = rig();
    await bootTo(r, "characterSelect");
    activate(r.byId("roster-thornback-radio"));
    const select = r.byId("select");
    expect(select.props["disabled"]).toBe(true);
    expect(select.props["onClick"]).toBeUndefined();
    expect(textOf(select)).toContain("Complete a Classic run");
    expect(textOf(r.byId("locked-banner"))).toContain("Complete a Classic run");
    expect(() => activate(select)).toThrow();
    expect(r.store.getState().selectCreature()).toBe(false);
    expect(r.store.getState().screen).toBe("characterSelect");
    expect(r.store.getState().selectedCreatureId).toBeNull();
  });

  it("keeps the highlight across Back", async () => {
    const r = rig();
    await bootTo(r, "characterSelect");
    activate(r.byId("roster-aquafin-radio"));
    activate(r.byId("select"));
    activate(r.byId("mode-back"));
    expect(r.store.getState().screen).toBe("characterSelect");
    expect(r.store.getState().highlightedCreatureId).toBe("aquafin");
  });
});

describe("ModeRegionSelect (08 §5.3, §5.4)", () => {
  it("disables Begin run until a mode is chosen, with the reason shown", async () => {
    const r = rig();
    await bootTo(r, "modeRegionSelect");
    const begin = r.byId("begin-run");
    expect(begin.props["disabled"]).toBe(true);
    expect(begin.props["onClick"]).toBeUndefined();
    expect(textOf(r.byId("begin-run-reason"))).toBe(HUB_STRINGS.beginRunNeedsMode);
    expect(r.store.getState().beginRun()).toBeNull();
    expect(r.store.getState().screen).toBe("modeRegionSelect");
    expect(r.onBeginRun).not.toHaveBeenCalled();
  });

  it("shows the three region names as plain text for Classic and no region row for Survival", async () => {
    const r = rig();
    await bootTo(r, "modeRegionSelect");
    expect(r.has("region-row")).toBe(false);
    activate(r.byId("mode-classic"));
    const names = r
      .screen()
      .filter((el) => el.props["data-testid"] === "region-name")
      .map((el) => textOf(el));
    expect(names).toEqual(VERDANT_REGIONS.map((region) => region.displayName));
    expect(names).toHaveLength(3);
    const row = r.byId("region-row");
    const inside = expand(row.props["children"] as ReactNode);
    expect(
      inside.filter((el) => ["input", "button", "select"].includes(el.type as string)),
    ).toEqual([]);
    activate(r.byId("mode-survival"));
    expect(r.has("region-row")).toBe(false);
  });

  it("writes a changed difficulty through the port", async () => {
    const r = rig();
    await bootTo(r, "modeRegionSelect");
    activate(r.byId("difficulty-Hard"));
    expect(r.store.getState().difficulty).toBe("Hard");
    expect(r.port.writeSettings).toHaveBeenCalledWith({ difficulty: "Hard" });
  });
});

describe("keyboard-only route (08 §10)", () => {
  it("walks Start to Begin run and produces the chosen RunSetup", async () => {
    const r = rig();
    activate(r.byId("start-play"));
    const gate = r.screen().find((el) => el.type === BootGate);
    await (gate?.props["load"] as () => Promise<void>)();
    activate(r.byId("menu-play"));
    activate(r.byId("roster-aquafin-radio"));
    activate(r.byId("select"));
    activate(r.byId("mode-survival"));
    activate(r.byId("difficulty-Hard"));
    activate(r.byId("begin-run"));
    expect(r.onBeginRun).toHaveBeenCalledTimes(1);
    expect(r.onBeginRun).toHaveBeenCalledWith({
      mode: "survival",
      creatureId: "aquafin",
      difficulty: "Hard",
    });
    expect(r.store.getState().screen).toBe("run");
    expect(r.screen()).toEqual([]);
  });

  it("produces a different setup for a different route (the setup follows the choices)", async () => {
    const r = rig();
    await bootTo(r, "characterSelect");
    activate(r.byId("select"));
    activate(r.byId("mode-classic"));
    activate(r.byId("begin-run"));
    expect(r.onBeginRun).toHaveBeenCalledWith({
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
  });
});

describe("navigation graph (08 §2.2, §2.3)", () => {
  /** The control that takes each edge, by the screen it is on. */
  const CONTROL: Readonly<Record<string, string>> = {
    "start>boot": "start-play",
    "mainMenu>characterSelect": "menu-play",
    "mainMenu>settings": "menu-settings",
    "mainMenu>collection": "menu-collection",
    "mainMenu>laboratory": "menu-laboratory",
    "mainMenu>statistics": "menu-statistics",
    "characterSelect>modeRegionSelect": "select",
    "modeRegionSelect>run": "begin-run",
    "boot>start": "boot-back",
    "characterSelect>mainMenu": "select-back",
    "modeRegionSelect>characterSelect": "mode-back",
    "settings>mainMenu": "settings-back",
    "collection>mainMenu": "collection-back",
    "laboratory>mainMenu": "lab-back",
    "statistics>mainMenu": "statistics-back",
  };

  async function arrive(r: Rig, screen: ShellScreen): Promise<void> {
    if (screen === "start") return;
    if (screen === "boot") return r.store.getState().play();
    if (screen === "modeRegionSelect") {
      await bootTo(r, "modeRegionSelect");
      return r.store.getState().chooseMode("classic");
    }
    if (screen === "run") {
      await arrive(r, "modeRegionSelect");
      r.store.getState().beginRun();
      return;
    }
    await bootTo(r, screen);
  }

  function settingsBack(r: Rig): void {
    const screen = r.screen().find((el) => el.type === SettingsScreen);
    (screen?.props["onBack"] as () => void)();
  }

  function laboratoryBack(r: Rig): void {
    const screen = r.screen().find((el) => el.type === UpgradeLaboratory);
    (screen?.props["onBack"] as () => void)();
  }

  it("takes every edge by its control, forward and back", async () => {
    for (const edge of SCREEN_EDGES) {
      const r = rig();
      await arrive(r, edge.from);
      expect(r.store.getState().screen).toBe(edge.from);
      const key = `${edge.from}>${edge.to}`;
      if (edge.from === "boot" && edge.to === "mainMenu") {
        const gate = r.screen().find((el) => el.type === BootGate);
        await (gate?.props["load"] as () => Promise<void>)();
      } else if (edge.from === "run") {
        r.store.getState().returnToMainMenu(OWNED);
      } else if (edge.from === "settings") {
        settingsBack(r);
      } else if (edge.from === "laboratory") {
        laboratoryBack(r);
      } else if (edge.from === "boot") {
        const gate = r.screen().find((el) => el.type === BootGate);
        (gate?.props["onBack"] as () => void)();
      } else {
        const id = CONTROL[key];
        expect(id, `no control mapped for ${key}`).toBeDefined();
        activate(r.byId(id as string));
      }
      expect(r.store.getState().screen, key).toBe(edge.to);
    }
  });

  it("reaches the stated node with Esc from every Back edge, and Esc is inert on the roots", async () => {
    for (const edge of SCREEN_EDGES.filter((candidate) => candidate.trigger === "Back")) {
      const r = rig();
      await arrive(r, edge.from);
      expect(handleShellKey("Escape", r.store)).toBe(true);
      expect(r.store.getState().screen).toBe(edge.to);
    }
    for (const root of ["start", "mainMenu", "run"] as const) {
      const r = rig();
      await arrive(r, root);
      expect(handleShellKey("Escape", r.store)).toBe(false);
      expect(r.store.getState().screen).toBe(root);
    }
    expect(handleShellKey("Enter", rig().store)).toBe(false);
  });

  it("gives every node an exit that is live on the rendered screen", async () => {
    const exits = screensWithExit();
    const screens: ShellScreen[] = [
      "start",
      "mainMenu",
      "characterSelect",
      "modeRegionSelect",
      "statistics",
      "collection",
    ];
    for (const screen of screens) {
      expect(exits.has(screen)).toBe(true);
      const r = rig();
      await arrive(r, screen);
      if (screen === "modeRegionSelect") r.store.getState().chooseMode("classic");
      const live = r
        .screen()
        .filter(
          (el) =>
            el.type === "button" &&
            el.props["disabled"] !== true &&
            typeof el.props["onClick"] === "function",
        );
      const before = r.store.getState().screen;
      expect(live.length, `${screen} has no live control`).toBeGreaterThan(0);
      {
        // At least one live control leaves the node.
        let left = false;
        for (const button of live) {
          const probe = rig();
          await arrive(probe, screen);
          if (screen === "modeRegionSelect") probe.store.getState().chooseMode("classic");
          const target = probe
            .screen()
            .find((el) => el.props["data-testid"] === button.props["data-testid"]);
          if (target !== undefined) activate(target);
          if (probe.store.getState().screen !== before) left = true;
        }
        expect(left, `${screen} cannot be left`).toBe(true);
      }
    }
    expect(exits.has("boot")).toBe(true);
    expect(exits.has("settings")).toBe(true);
  });

  it("every meta screen (Collection, Laboratory, Statistics) has a live Back control and an Esc edge to the menu, and no node lacks an exit", async () => {
    const exits = screensWithExit();
    for (const screen of ["collection", "laboratory", "statistics"] as const) {
      expect(exits.has(screen)).toBe(true);
      expect(BACK_TARGET[screen]).toBe("mainMenu");
      const r = rig();
      await arrive(r, screen);
      expect(r.store.getState().screen).toBe(screen);
      expect(handleShellKey("Escape", r.store)).toBe(true);
      expect(r.store.getState().screen).toBe("mainMenu");
      // Forward and back through the menu's own control reaches the same node.
      activate(r.byId(`menu-${screen}`));
      expect(r.store.getState().screen).toBe(screen);
    }
    // Every routed node but the run (app-owned) has an outgoing edge.
    for (const node of Object.keys(BACK_TARGET) as ShellScreen[]) {
      if (node === "run") continue;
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
