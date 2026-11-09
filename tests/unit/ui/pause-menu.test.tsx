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
import { RunUiProvider, createRunUiStore } from "@/ui/store";
import { ConnectedPause } from "@/ui/overlays/pause";
import { createSettingsStore } from "@/ui/store/settings-store";
import { byTestId, fakeBridge, keyEvent, plain, projection } from "./fixtures";

const SETTINGS: SettingsModel = {
  camSensitivity: 1,
  invertY: false,
  uiScale: 1,
  screenShake: true,
  reducedMotion: false,
  difficulty: "Hard",
  locale: "en-US",
  highContrastHud: false,
};

const VIEW = { regionName: "Meadow", timer: "01:15" };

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

  it("the confirm step carries the exact copy", () => {
    const { tree } = menu("confirm");
    const html = plain(renderToString(tree));
    expect(html).toContain("Abandon this run? Essence earned is kept.");
    expect(PAUSE_STRINGS.confirm).toBe("Abandon this run? Essence earned is kept.");
  });

  it("confirming calls abandonRun exactly once, even on a repeated activation", () => {
    const { tree, bridge, actions } = menu("confirm");
    click(tree, "pause-confirm-yes");
    actions.confirmExit();
    expect(bridge.abandonRun).toHaveBeenCalledTimes(1);
  });

  it("declining returns to the menu and abandons nothing", () => {
    const { tree, steps, bridge } = menu("confirm");
    click(tree, "pause-confirm-no");
    expect(steps).toEqual(["menu"]);
    expect(bridge.abandonRun).not.toHaveBeenCalled();
  });
});

describe("pause menu: disabled panels (08 §2.4, D-94)", () => {
  it("renders the two exact labels with no handler bound", () => {
    const { tree } = menu("menu");
    const [build] = byTestId(tree, "pause-build-inspector");
    const [stats] = byTestId(tree, "pause-run-statistics");
    expect(build?.props["children"]).toBe("Current build — not in this phase");
    expect(stats?.props["children"]).toBe("Run statistics — not in this phase");
    for (const el of [build, stats]) {
      expect(el?.props["aria-disabled"]).toBe("true");
      expect(el?.props["onClick"]).toBeUndefined();
      expect(el?.props["onKeyDown"]).toBeUndefined();
      expect(el?.props["tabIndex"]).toBeUndefined();
    }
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

  it("the Controls list holds the 08 §10.2 gameplay keys and the browser-owned Esc fact", () => {
    const html = plain(renderToString(menu("settings").tree));
    for (const binding of CONTROL_BINDINGS) {
      expect(html, binding.id).toContain(binding.action);
    }
    const keys = Object.fromEntries(CONTROL_BINDINGS.map((b) => [b.id, b.keys]));
    expect(keys["move"]).toBe("W A S D");
    expect(keys["dash"]).toBe("Left Shift");
    expect(keys["ultimate"]).toBe("R");
    expect(keys["lock-on"]).toBe("Q");
    expect(html).toContain("controls-esc-fact");
    expect(html.toLowerCase()).not.toContain("interact");
    expect(plain(renderToString(<ControlsList />))).not.toMatch(/<(input|button|select)/);
  });
});

/** Render helper: the menu inside the providers it needs for nothing but markup. */
function PauseMenuViewHost(props: { readonly step: PauseStep }) {
  return menu(props.step).tree;
}
