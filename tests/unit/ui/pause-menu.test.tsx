/**
 * Pause menu and settings overlay (`08` §8.1, §8.2, §10.2, §10.3, §11.1, §2.4). Rules:
 * R-14.9 (pause and resume), R-1.11(c) (abandon), D-94 (disabled panels). The menu markup
 * is a hook-free tree, so these tests read the real handler props.
 */
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SettingsModel, UiProjection } from "@/core/contracts";
import {
  CONTROL_BINDINGS,
  ControlsList,
  createPauseActions,
  handlePauseKey,
  PAUSE_STRINGS,
  PauseMenuView,
  type PauseStep,
} from "@/ui/overlays";
import { buildPauseView, seedShortId, type PauseView } from "@/ui/overlays/pause";
import { createRunTally } from "@/ui/store";
import { Confirm } from "@/ui/root/kit";
import type { UpgradeCopyResolver } from "@/ui/overlays";
import type { GameEvent } from "@/core/events";
import type { EntityHandle, UpgradeDefId } from "@/core/ids";
import { RunUiProvider, createRunUiStore } from "@/ui/store";
import { ConnectedPause } from "@/ui/overlays/pause";
import { createSettingsStore } from "@/ui/store/settings-store";
import { byTestId, fakeBridge, keyEvent, plain, projection } from "./fixtures";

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
  difficulty: "Hard",
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
};

const VIEW: PauseView = {
  ...buildPauseView(null),
  regionName: "Meadow",
  timer: "01:15",
};

function menu(step: PauseStep, bridge = fakeBridge(), withSettings = true) {
  const steps: PauseStep[] = [];
  const actions = createPauseActions(bridge, (next) => steps.push(next));
  const settings = withSettings
    ? {
        store: createSettingsStore(SETTINGS),
        port: { readSettings: () => SETTINGS, writeSettings: vi.fn() },
      }
    : undefined;
  const tree = PauseMenuView({ view: VIEW, step, actions, ...(settings ? { settings } : {}) });
  return { tree, bridge, steps, actions, settings };
}

/** The kit `Confirm` element's props (it is a component, so its buttons are not in the tree). */
function confirmProps(tree: unknown): { onSafe: () => void; onConfirm: () => void } {
  const found: Record<string, unknown>[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n !== "object" || n === null || !("props" in n)) return;
    const el = n as { type: unknown; props: Record<string, unknown> };
    if (el.type === Confirm) found.push(el.props);
    walk(el.props["children"]);
  };
  walk(tree);
  expect(found).toHaveLength(1);
  return found[0] as { onSafe: () => void; onConfirm: () => void };
}

function click(tree: unknown, id: string): void {
  const [el] = byTestId(tree as ReactElement, id);
  expect(el, id).toBeDefined();
  (el?.props["onClick"] as () => void)();
}

describe("pause menu: header and buttons (08 §8.1)", () => {
  it("shows the header, the region, the timer and the three buttons", () => {
    const html = plain(renderToString(<PauseMenuViewHost step="menu" />));
    expect(html).toContain("Paused");
    expect(html).toContain("Meadow");
    expect(html).toContain("01:15");
    for (const label of ["Resume", "Settings", "Exit run"]) expect(html).toContain(label);
  });

  it("Resume calls bridge.resume once, from the click itself (R-14.9, 08 §10.3)", () => {
    const { tree, bridge, actions } = menu("menu");
    click(tree, "pause-resume");
    actions.resume();
    expect(bridge.resume).toHaveBeenCalledTimes(1);
    expect(bridge.abandonRun).not.toHaveBeenCalled();
  });

  it("Settings is not rendered when the host supplies no settings store", () => {
    const { tree } = menu("menu", fakeBridge(), false);
    expect(byTestId(tree, "pause-settings")).toHaveLength(0);
  });

  it("Settings moves to the settings step without touching the bridge", () => {
    const { tree, steps, bridge } = menu("menu");
    click(tree, "pause-settings");
    expect(steps).toEqual(["settings"]);
    expect(bridge.resume).not.toHaveBeenCalled();
  });
});

describe("pause menu: Exit run needs the confirm (08 §8.1, R-1.11(c))", () => {
  it("Exit run only asks; it never calls abandonRun", () => {
    const { tree, steps, bridge } = menu("menu");
    click(tree, "pause-exit");
    expect(steps).toEqual(["confirm"]);
    expect(bridge.abandonRun).not.toHaveBeenCalled();
  });

  it("the confirm step carries the exact copy, and the safe option is the focused primary (C14)", () => {
    const { tree } = menu("confirm");
    const html = plain(renderToString(tree));
    expect(html).toContain("Abandon this run? Essence earned is kept.");
    expect(html).toMatch(/data-variant="primary"[^>]*data-testid="confirm-safe"[^>]*>Keep playing/);
    expect(html).toMatch(/data-variant="danger"[^>]*data-testid="confirm-danger"[^>]*>Abandon</);
    expect(PAUSE_STRINGS.confirm).toBe("Abandon this run? Essence earned is kept.");
  });

  it("confirming calls abandonRun exactly once, even on a repeated activation", () => {
    const { tree, bridge, actions } = menu("confirm");
    confirmProps(tree).onConfirm();
    actions.confirmExit();
    expect(bridge.abandonRun).toHaveBeenCalledTimes(1);
  });

  it("declining returns to the menu and abandons nothing", () => {
    const { tree, steps, bridge } = menu("confirm");
    confirmProps(tree).onSafe();
    expect(steps).toEqual(["menu"]);
    expect(bridge.abandonRun).not.toHaveBeenCalled();
  });
});

describe("pause menu: F2 build inspector and run so far (08 §8.1, UI v2 §5.6)", () => {
  const PLAYER = 1 as EntityHandle;
  const ENEMY = 2 as EntityHandle;
  const pick = (id: string, category: "Attribute" | "Passive" | "NewAbility", newLevel = 1) =>
    ({
      kind: "UpgradeApplied",
      tick: 1,
      upgradeDefId: id as UpgradeDefId,
      category,
      newLevel,
    }) satisfies GameEvent<"UpgradeApplied">;

  function fedTally() {
    const t = createRunTally();
    t.reset(PLAYER, 0x1234a3f2);
    t.ingest(pick("up_new_flame_nova", "NewAbility"));
    t.ingest(pick("tempered", "Attribute"));
    t.ingest(pick("light", "Passive"));
    t.ingest(pick("tempered", "Attribute", 2));
    for (const amount of [9000, 9200]) {
      t.ingest({
        kind: "DamageDealt",
        tick: 1,
        sourceHandle: PLAYER,
        targetHandle: ENEMY,
        amount,
        overkill: 0,
        element: "Physical" as GameEvent<"DamageDealt">["element"],
        wasCrit: false,
        abilityId: "cinder_bolt" as GameEvent<"DamageDealt">["abilityId"],
      });
    }
    t.ingest({ kind: "EntityDied", tick: 1, handle: ENEMY, sourceHandle: PLAYER });
    return t.snapshot();
  }

  const names: UpgradeCopyResolver = (id) => {
    const name = ({ tempered: "Tempered Force", light: "Light Step" } as Record<string, string>)[
      id
    ];
    return name === undefined
      ? undefined
      : { name, description: "", category: "Attribute", ability: null, replaces: [] };
  };

  it("lists actives with level and next step, and attributes/passives in pick order", () => {
    const p = projection({
      phase: "PAUSED",
      activeAbilities: [
        { slotIndex: 0, abilityId: "cinder_bolt", level: 3, cooldownLeft: 0, cooldownMax: 1 },
        { slotIndex: 1, abilityId: "cinder_bolt_x", level: 1, cooldownLeft: 0, cooldownMax: 1 },
      ],
    });
    const view = buildPauseView(p, fedTally(), names);
    expect(view.activeCount).toBe("Active · 2 / 4");
    expect(view.actives[0]).toMatchObject({ name: "Blaze Pillar", level: 3, next: "Next Lv 4" });
    expect(view.actives[0]?.nextText).toBe("Jets one extra pillar.");
    expect(view.actives[1]?.name).toBe("cinder_bolt_x");
    expect(view.picks.map((c) => c.label)).toEqual(["Tempered Force ×2", "Light Step"]);
  });

  it("each active row shows the skill's current effect inline, not only in the tooltip", () => {
    const p = projection({
      activeAbilities: [
        { slotIndex: 0, abilityId: "cinder_bolt", level: 3, cooldownLeft: 0, cooldownMax: 1 },
      ],
    });
    const view = buildPauseView(p, fedTally(), names);
    const actions = createPauseActions(fakeBridge(), () => undefined);
    const html = renderToString(<PauseMenuView view={view} step="menu" actions={actions} />);
    expect(html).toContain("pause-effect-cinder_bolt");
    expect(view.actives[0]?.effectLines.length).toBeGreaterThan(1);
    const labels = view.actives[0]?.stats.map((x) => x.label) ?? [];
    expect(labels).toContain("Attack");
    expect(labels).toContain("CD");
    expect(html).toContain("pause-stats-cinder_bolt");
    for (const line of view.actives[0]?.effectLines ?? []) expect(html).toContain(line);
  });

  it("a maxed evolution ingredient reads Evolves →", () => {
    const p = projection({
      activeAbilities: [
        { slotIndex: 0, abilityId: "cinder_bolt", level: 5, cooldownLeft: 0, cooldownMax: 1 },
      ],
    });
    expect(buildPauseView(p).actives[0]?.next).toBe("Evolves →");
  });

  it("run so far shows kills, compact damage, taken and the projection's wave", () => {
    const view = buildPauseView(projection({ waveIndex: 3 }), fedTally(), names);
    expect(Object.fromEntries(view.stats.map((s) => [s.id, s.value]))).toEqual({
      kills: "1",
      dealt: "18.2K",
      taken: "0",
      wave: "3",
      essence: "0",
      gold: "0",
    });
    expect(buildPauseView(projection()).stats.find((s) => s.id === "wave")?.value).toBe("—");
  });

  it("H8, H8g: run so far carries the settled whole Essence and the run gold (R-15.4, R-23.14)", () => {
    const stat = (p: Parameters<typeof projection>[0], id: string) =>
      buildPauseView(projection(p)).stats.find((s) => s.id === id)?.value;
    expect(stat({ essenceRunTotal: 31 }, "essence")).toBe("31");
    expect(stat({ essenceRunTotal: 742.5 }, "essence")).toBe("742");
    expect(stat({ essenceRunTotal: 0.9999999999999999 }, "essence")).toBe("1");
    expect(stat({ goldRunTotal: 340 }, "gold")).toBe("340");
    const zh = buildPauseView(projection({ goldRunTotal: 5 }), undefined, undefined, "zh-Hant-TW");
    expect(zh.stats.find((s) => s.id === "gold")?.label).toBe("金幣");
  });

  it("the header carries the seed short-id once the run owner supplied it", () => {
    expect(seedShortId(0x1234a3f2)).toBe("#A3F2");
    expect(seedShortId(0xf)).toBe("#000F");
    expect(buildPauseView(projection(), fedTally()).seed).toBe("#A3F2");
    expect(buildPauseView(projection()).seed).toBeNull();
  });

  it("renders both tabs; the Build tab by default, Run so far on request; no 'not in this phase' rows", () => {
    const view = buildPauseView(projection({ waveIndex: 2 }), fedTally(), names);
    const actions = createPauseActions(fakeBridge(), () => undefined);
    const build = plain(
      renderToString(<PauseMenuView view={view} step="menu" actions={actions} />),
    );
    expect(build).toContain("pause-tab-build");
    expect(build).toContain("pause-tab-run");
    expect(build).toContain("Tempered Force ×2");
    expect(build).not.toContain("not in this phase");
    const run = plain(
      renderToString(<PauseMenuView view={view} step="menu" actions={actions} tab="run" />),
    );
    expect(run).toContain("18.2K");
    expect(run).not.toContain("Tempered Force");
  });

  it("the tabs switch on focus, so Tab moves between Build and Run so far (UI v2 §6)", () => {
    const seen: string[] = [];
    const actions = createPauseActions(fakeBridge(), () => undefined);
    const tree = PauseMenuView({
      view: VIEW,
      step: "menu",
      actions,
      onTab: (t) => seen.push(t),
    });
    const [runTab] = byTestId(tree, "pause-tab-run");
    (runTab?.props["onFocus"] as () => void)();
    expect(seen).toEqual(["run"]);
  });
});

describe("pause menu: keys (08 §8.2, §10.2, §10.6, §10.8)", () => {
  it("Esc on the menu resumes, P resumes, repeats and chords are ignored", () => {
    const bridge = fakeBridge();
    const actions = createPauseActions(bridge, () => undefined);
    expect(handlePauseKey(keyEvent("Escape", { repeat: true }), "menu", actions)).toBe(false);
    expect(handlePauseKey(keyEvent("p", { ctrlKey: true }), "menu", actions)).toBe(false);
    expect(bridge.resume).not.toHaveBeenCalled();
    expect(handlePauseKey(keyEvent("p"), "menu", actions)).toBe(true);
    expect(bridge.resume).toHaveBeenCalledTimes(1);
  });

  it("the physical P position resumes whatever the legend prints (`08` §10.2)", () => {
    const bridge = fakeBridge();
    const actions = createPauseActions(bridge, () => undefined);
    expect(handlePauseKey(keyEvent("P"), "menu", actions)).toBe(true); // Shift+P
    expect(handlePauseKey(keyEvent("&", { code: "KeyR" }), "menu", actions)).toBe(false);
    // A printed `p` at another physical position is not the bound position.
    expect(handlePauseKey(keyEvent("p", { code: "KeyL" }), "menu", actions)).toBe(false);
    expect(bridge.resume, "the printed `p` at KeyL issued nothing").toHaveBeenCalledTimes(1);
    // The bound physical position acts whatever character its layout prints there; a fresh
    // actions object, so the one-shot resume guard cannot mask this call.
    const rebind = fakeBridge();
    const rebindActions = createPauseActions(rebind, () => undefined);
    expect(handlePauseKey(keyEvent("§", { code: "KeyP" }), "menu", rebindActions)).toBe(true);
    expect(rebind.resume).toHaveBeenCalledTimes(1);
  });

  it("Esc inside the confirm step cancels it and never abandons or resumes", () => {
    const bridge = fakeBridge();
    const steps: PauseStep[] = [];
    const actions = createPauseActions(bridge, (s) => steps.push(s));
    expect(handlePauseKey(keyEvent("Escape"), "confirm", actions)).toBe(true);
    expect(steps).toEqual(["menu"]);
    expect(bridge.abandonRun).not.toHaveBeenCalled();
    expect(bridge.resume).not.toHaveBeenCalled();
  });

  it("Esc inside the settings step goes back", () => {
    const steps: PauseStep[] = [];
    const actions = createPauseActions(fakeBridge(), (s) => steps.push(s));
    handlePauseKey(keyEvent("Escape"), "settings", actions);
    expect(steps).toEqual(["menu"]);
  });
});

describe("pause menu: visibility", () => {
  const html = (phase: Partial<UiProjection>) =>
    plain(
      renderToString(
        <RunUiProvider
          store={createRunUiStore({ projection: projection({ ...phase, regionNameKey: "" }) })}
          bridge={fakeBridge()}
        >
          <ConnectedPause />
        </RunUiProvider>,
      ),
    );

  it("opens only while PAUSED", () => {
    expect(html({ phase: "PAUSED" })).toContain("pause-menu");
    for (const phase of ["RUN_ACTIVE", "LEVEL_UP", "RUN_RESULTS", "BOOTSTRAP"] as const) {
      expect(html({ phase }), phase).not.toContain("pause-menu");
    }
  });
});

describe("settings overlay inside the pause (08 §11.1, §11.4)", () => {
  it("shows the panel with difficulty read-only, the Controls list and Back", () => {
    const { tree } = menu("settings");
    const html = plain(renderToString(tree));
    expect(html).toContain('data-testid="settings-panel"');
    expect(html).toContain("set at run start");
    expect(html).toContain('data-testid="setting-difficulty" data-disabled="true"');
    expect(html).toContain('data-testid="controls-list"');
    expect(html).toContain("settings-back");
  });

  it("opens Settings as its own window beside the Pause window, not inside it (UI v2 §5.6)", () => {
    const html = renderToString(menu("settings").tree);
    const main = html.indexOf("hz-pause-main");
    const settingsWindow = html.indexOf('data-testid="pause-settings-window"');
    const panel = html.indexOf('data-testid="settings-panel"');
    expect(main).toBeGreaterThanOrEqual(0);
    expect(settingsWindow).toBeGreaterThan(main);
    expect(panel).toBeGreaterThan(settingsWindow);
    // The Pause window's markup closes before the Settings window opens.
    const mainSection = html.slice(main, settingsWindow);
    expect(mainSection).toContain('data-testid="pause-settings"');
    expect(mainSection).not.toContain('data-testid="settings-panel"');
    expect(html).not.toContain('data-testid="pause-inspector"');
  });

  it("the Controls list holds the 08 §10.2 gameplay keys and the browser-owned Esc fact", () => {
    const html = plain(renderToString(menu("settings").tree));
    for (const binding of CONTROL_BINDINGS) {
      expect(html, binding.id).toContain(binding.action);
    }
    const keys = Object.fromEntries(CONTROL_BINDINGS.map((b) => [b.id, b.keys]));
    expect(keys["move"]).toEqual([
      { action: "moveForward" },
      { action: "moveLeft" },
      { action: "moveBack" },
      { action: "moveRight" },
    ]);
    expect(keys["dash"]).toEqual([{ action: "dash" }]);
    expect(keys["ultimate"]).toEqual([{ action: "ultimate" }]);
    // The keycaps come out of the table: W A S D, Left Shift and R.
    expect(html).toMatch(
      /<kbd[^>]*>W<\/kbd><kbd[^>]*>A<\/kbd><kbd[^>]*>S<\/kbd><kbd[^>]*>D<\/kbd>/,
    );
    expect(html).toContain(">Left Shift</kbd>");
    expect(keys).not.toHaveProperty("lock-on"); // lock-on is not listed: `01` Deferred item 16
    expect(html).toContain("controls-esc-fact");
    expect(html.toLowerCase()).not.toContain("interact");
    expect(plain(renderToString(<ControlsList />))).not.toMatch(/<(input|button|select)/);
  });
});

/** Render helper: the menu inside the providers it needs for nothing but markup. */
function PauseMenuViewHost(props: { readonly step: PauseStep }) {
  return menu(props.step).tree;
}
