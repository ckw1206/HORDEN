/**
 * Settings panel (`08` §2.4, §10, §11.1, §11.4, §12; UI v2 §4 C8/C9/C16, §5.3, F9). Rules:
 * R-4.2 (sensitivity range), R-11.5 (difficulty values), R-14.11 (reduced motion). The panel
 * markup is a hook-free tree apart from the kit's language menu, so these tests expand it,
 * keep the menu as a leaf, and read the real handler props.
 */
import type { ReactElement, ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SettingsModel } from "@/core/contracts";
import { LocaleMenu, missingKeys } from "@/ui/root/kit";
import { KeyRebinder } from "@/ui/settings/key-rebinder";
import {
  CAM_SENSITIVITY_RANGE,
  CONTROLS_CATALOG,
  ControlsList,
  controlBindings,
  createSettingsActions,
  PROGRESS_IDLE,
  progressControls,
  SETTINGS_CATALOG,
  SettingsPanelView,
  stepChoice,
  type ProgressControls,
  type ProgressState,
  type SettingsSection,
} from "@/ui/settings";
import { patchInput, resetInputStore } from "@/ui/store";
import { createSettingsStore } from "@/ui/store/settings-store";
import { plain } from "./fixtures";

const BASE: SettingsModel = {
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

type El = ReactElement<Record<string, unknown>>;

/** Expand function components (the language menu and the key rebinder, which hold state, stay leaves) and collect elements in order. */
function hostElements(node: ReactNode): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) {
      for (const child of n) walk(child as ReactNode);
      return;
    }
    if (typeof n !== "object" || n === null || !("props" in n)) return;
    const el = n as El;
    if (typeof el.type === "function" && el.type !== LocaleMenu && el.type !== KeyRebinder) {
      walk((el.type as (props: unknown) => ReactNode)(el.props));
      return;
    }
    out.push(el);
    walk(el.props["children"] as ReactNode);
  };
  walk(node);
  return out;
}

const byId = (els: El[], id: string): El => {
  const found = els.find((el) => el.props["data-testid"] === id);
  if (found === undefined) throw new Error(`no element ${id}`);
  return found;
};

function setup(
  over: Partial<SettingsModel> = {},
  inRun = false,
  section: SettingsSection = "controls",
) {
  const settings = { ...BASE, ...over };
  const store = createSettingsStore(settings);
  const port = { readSettings: () => store.getState().settings, writeSettings: vi.fn() };
  const onSection = vi.fn();
  const view = (
    <SettingsPanelView
      settings={settings}
      actions={createSettingsActions(store, port)}
      inRun={inRun}
      section={section}
      onSection={onSection}
    />
  );
  return { store, port, view, onSection, els: hostElements(view) };
}

const click = (el: El) => (el.props["onClick"] as () => void)();

describe("graphics quality, threat markers and low-health warning (D-666)", () => {
  it("shows graphics quality in Look and feel with Auto, High and Low, and writes the store then the port", () => {
    const { store, port, els } = setup({}, false, "look");
    expect(byId(els, "setting-graphics-auto").props["aria-checked"]).toBe(true);
    click(byId(els, "setting-graphics-low"));
    expect(store.getState().settings.graphicsQuality).toBe("low");
    expect(port.writeSettings).toHaveBeenCalledWith({ graphicsQuality: "low" });
  });

  it.each([
    ["accessibility", "setting-threat-markers-control", "threatMarkers"],
    ["accessibility", "setting-low-health-warning-control", "lowHealthWarning"],
  ] as const)("%s %s is a live toggle for %s", (section, testId, field) => {
    const { store, els } = setup({}, false, section);
    const control = byId(els, testId);
    expect(control.props["aria-pressed"]).toBe(true);
    click(control);
    expect(store.getState().settings[field]).toBe(false);
  });

  it("no longer carries a Later shelf or a not-in-this-phase string", () => {
    for (const section of ["display", "look", "accessibility", "audio"] as const) {
      const { view } = setup({}, false, section);
      const html = plain(renderToString(view));
      expect(html, section).not.toContain("settings-later");
      expect(html, section).not.toContain("not in this phase");
    }
  });
});

describe("sections (UI v2 §5.3)", () => {
  it("lists Controls, Display and Accessibility and marks the shown one", () => {
    const { els, onSection } = setup({}, false, "display");
    expect(byId(els, "settings-section-display").props["aria-current"]).toBe("true");
    expect(byId(els, "settings-section-controls").props["aria-current"]).toBeUndefined();
    click(byId(els, "settings-section-accessibility"));
    expect(onSection).toHaveBeenCalledExactlyOnceWith("accessibility");
  });

  it.each([
    ["controls", ["cam-sensitivity", "invert-y", "difficulty"]],
    ["display", ["language", "ui-scale"]],
    ["look", ["shake-intensity", "graphics", "bloom", "camera-distance", "damage-numbers"]],
    [
      "accessibility",
      ["reduced-motion", "high-contrast-hud", "threat-markers", "low-health-warning"],
    ],
  ] as const)("%s shows exactly its rows", (section, rows) => {
    const { els } = setup({}, false, section);
    const shown = els
      .filter((el) => el.props["className"] === "hz-setting")
      .map((el) => el.props["data-testid"]);
    expect(shown).toEqual(rows.map((r) => `setting-${r}`));
  });

  it("the Controls section carries the read-only key list", () => {
    const html = plain(renderToString(setup().view));
    expect(html).toContain('data-testid="controls-list"');
    expect(html).toMatch(
      /<kbd[^>]*>W<\/kbd><kbd[^>]*>A<\/kbd><kbd[^>]*>S<\/kbd><kbd[^>]*>D<\/kbd>/,
    );
  });

  it("the panel carries the icon credit the CC BY 3.0 and MIT licences ask for (UI v3 §4.2)", () => {
    const sections: SettingsSection[] = ["controls", "display", "look", "accessibility"];
    const credited = sections
      .map((s) => plain(renderToString(setup({}, false, s).view)))
      .filter((html) => html.includes('data-testid="settings-credits"'));
    expect(credited.length).toBeGreaterThan(0);
    expect(credited[0]).toContain("game-icons.net");
    expect(credited[0]).toContain("CC BY 3.0");
    expect(credited[0]).toContain("Pixelarticons");
  });
});

describe("C9 toggles always read ON or OFF, and write the store then the port", () => {
  it.each([
    ["controls", "setting-invert-y-control", "invertY", false],
    ["look", "setting-bloom-control", "bloom", true],
    ["look", "setting-damage-numbers-control", "damageNumbers", true],
    ["accessibility", "setting-reduced-motion-control", "reducedMotion", false],
    ["accessibility", "setting-high-contrast-hud-control", "highContrastHud", false],
    ["audio", "setting-audio-muted-control", "audioMuted", false],
  ] as const)("%s %s flips %s", (section, testId, field, before) => {
    const { store, port, els } = setup({}, false, section);
    const control = byId(els, testId);
    expect(control.props["aria-pressed"]).toBe(before);
    expect(control.props["children"]).toBe(before ? "On" : "Off");
    click(control);
    expect(store.getState().settings[field]).toBe(!before);
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ [field]: !before });
  });

  it("the Language and High-contrast HUD rows carry no session-only label: both are durable (12 §5.2)", () => {
    const display = plain(renderToString(setup({}, false, "display").view));
    const access = plain(renderToString(setup({}, false, "accessibility").view));
    for (const html of [display, access]) {
      expect(html).not.toContain("not saved between sessions");
    }
    expect(display).toContain("setting-language");
    expect(access).toContain("setting-high-contrast-hud");
  });
});

describe("volume sliders (R-31.2)", () => {
  it.each([
    ["setting-master-volume-control", "masterVolume"],
    ["setting-music-volume-control", "musicVolume"],
    ["setting-sfx-volume-control", "sfxVolume"],
  ] as const)(
    "%s is a live range input that writes %s to the store and the port",
    (testId, field) => {
      const { store, port, els } = setup({}, false, "audio");
      const control = byId(els, testId);
      expect(control.props["type"]).toBe("range");
      expect(control.props["min"]).toBe(0);
      expect(control.props["max"]).toBe(1);
      expect(control.props["disabled"]).toBeUndefined();
      const change = control.props["onChange"] as (e: unknown) => void;
      change({ currentTarget: { valueAsNumber: 0.35 } });
      expect(store.getState().settings[field]).toBe(0.35);
      expect(port.writeSettings).toHaveBeenLastCalledWith({ [field]: 0.35 });
      change({ currentTarget: { valueAsNumber: 7 } });
      expect(store.getState().settings[field]).toBe(1);
      change({ currentTarget: { valueAsNumber: Number.NaN } });
      expect(store.getState().settings[field]).toBe(0);
    },
  );

  it("shows each position as a percentage and the Audio section by name", () => {
    const html = plain(renderToString(setup({ masterVolume: 0.5 }, false, "audio").view));
    expect(html).toContain("50%");
    expect(html).toContain("Master volume");
    expect(html).toContain("Mute all sound");
    expect(html).toContain(">Audio</button>");
  });
});

describe("two-column panel, caption and SESSION ONLY tags (08 Deferred 12, 12 §5.2)", () => {
  const tag = (section: SettingsSection, id: string) =>
    setup({}, false, section).els.find((el) => el.props["data-testid"] === id);

  it("tags exactly the session-only rows: Invert Y and UI scale", () => {
    expect(tag("controls", "setting-invert-y-session")?.props["children"]).toBe("Session only");
    expect(tag("display", "setting-ui-scale-session")?.props["children"]).toBe("Session only");
    expect(tag("display", "setting-language-session")).toBeUndefined();
    expect(tag("look", "setting-shake-intensity-session")).toBeUndefined();
    expect(tag("controls", "setting-cam-sensitivity-session")).toBeUndefined();
    expect(tag("controls", "setting-difficulty-session")).toBeUndefined();
    expect(tag("accessibility", "setting-high-contrast-hud-session")).toBeUndefined();
  });

  it("names the saved-on-this-device caption", () => {
    const { els } = setup();
    expect(byId(els, "settings-caption").props["children"]).toBe("Saved on this device");
    const layout = els.find((el) => el.props["className"] === "hz-settings-layout")!;
    const inLayout = hostElements(layout.props["children"] as ReactNode);
    expect(inLayout.some((el) => el.props["data-testid"] === "settings-later")).toBe(false);
    expect(inLayout.some((el) => el.props["data-testid"] === "settings-credits")).toBe(false);
  });

  it("splits each row into label text and control", () => {
    const { els } = setup({}, false, "accessibility");
    const row = els.find((el) => el.props["data-testid"] === "setting-reduced-motion")!;
    const kids = (row.props["children"] as El[]).map((c) => c.props["className"]);
    expect(kids).toEqual(["hz-setting-text", "hz-toggle"]);
  });
});

describe("C9 slider: sensitivity (R-4.2)", () => {
  it("writes a change and shows its value", () => {
    const { store, port, els } = setup({ camSensitivity: 1.5 });
    const slider = byId(els, "setting-cam-sensitivity-control");
    expect(slider.props["className"]).toBe("hz-slider");
    expect(plain(renderToString(setup({ camSensitivity: 1.5 }).view))).toContain(">1.5</output>");
    (slider.props["onChange"] as (e: unknown) => void)({ currentTarget: { valueAsNumber: 2.5 } });
    expect(store.getState().settings.camSensitivity).toBe(2.5);
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ camSensitivity: 2.5 });
  });

  it("clamps to the R-4.2 range before it is written", () => {
    const { store, port, els } = setup();
    const onChange = byId(els, "setting-cam-sensitivity-control").props["onChange"] as (
      e: unknown,
    ) => void;
    onChange({ currentTarget: { valueAsNumber: 99 } });
    onChange({ currentTarget: { valueAsNumber: Number.NaN } });
    expect(port.writeSettings).toHaveBeenNthCalledWith(1, {
      camSensitivity: CAM_SENSITIVITY_RANGE.max,
    });
    expect(port.writeSettings).toHaveBeenNthCalledWith(2, {
      camSensitivity: CAM_SENSITIVITY_RANGE.min,
    });
    expect(store.getState().settings.camSensitivity).toBe(CAM_SENSITIVITY_RANGE.min);
  });
});

describe("C8 segmented: UI scale and difficulty", () => {
  it("a click writes the chosen scale and leaves other fields alone", () => {
    const { store, port, els } = setup({}, false, "display");
    click(byId(els, "setting-ui-scale-1.25"));
    expect(store.getState().settings).toEqual({ ...BASE, uiScale: 1.25 });
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ uiScale: 1.25 });
  });

  it("notes the scale a short window applies, and leaves the setting as chosen (08 §11.1)", () => {
    const store = createSettingsStore({ ...BASE, uiScale: 1.5 });
    const port = { readSettings: () => store.getState().settings, writeSettings: vi.fn() };
    const render = (locale: SettingsModel["locale"], viewportHeight: number): string =>
      plain(
        renderToString(
          <SettingsPanelView
            settings={{ ...BASE, uiScale: 1.5, locale }}
            actions={createSettingsActions(store, port)}
            inRun
            section="display"
            viewportHeight={viewportHeight}
          />,
        ),
      );
    expect(render("en-US", 470)).toContain("Limited to 1 by window size");
    expect(render("en-US", 600)).toContain("Limited to 1.25 by window size");
    expect(render("zh-Hant-TW", 600)).toContain("受視窗大小限制為 1.25");
    expect(render("en-US", 720)).not.toContain("setting-ui-scale-note");
    expect(render("en-US", 470)).toMatch(
      /aria-checked="true"[^>]*data-testid="setting-ui-scale-1\.5"/,
    );
  });

  it("only the chosen option is in the tab order (roving focus)", () => {
    const { els } = setup({}, false, "display");
    expect(byId(els, "setting-ui-scale-1").props["tabIndex"]).toBe(0);
    expect(byId(els, "setting-ui-scale-0.8").props["tabIndex"]).toBe(-1);
    expect(byId(els, "setting-ui-scale-1").props["aria-checked"]).toBe(true);
  });

  it("arrow keys step through the choices and stop at the ends", () => {
    const scales = [0.8, 1, 1.25, 1.5];
    expect(stepChoice(scales, 1, "ArrowRight")).toBe(1.25);
    expect(stepChoice(scales, 1, "ArrowLeft")).toBe(0.8);
    expect(stepChoice(scales, 0.8, "ArrowLeft")).toBe(0.8);
    expect(stepChoice(scales, 1.5, "ArrowRight")).toBe(1.5);
    expect(stepChoice(scales, 1, "Enter")).toBeNull();
  });

  it("an arrow key on the group writes the next choice", () => {
    const { port, els } = setup({}, false, "display");
    const group = els.find(
      (el) =>
        el.props["role"] === "radiogroup" &&
        el.props["aria-labelledby"] === "hz-set-ui-scale-label",
    );
    if (group === undefined) throw new Error("no group");
    const focus = vi.fn();
    (group.props["onKeyDown"] as (e: unknown) => void)({
      key: "ArrowRight",
      preventDefault: () => undefined,
      currentTarget: { querySelector: () => ({ focus }) },
    });
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ uiScale: 1.25 });
    expect(focus).toHaveBeenCalledOnce();
  });

  it("difficulty writes outside a run", () => {
    const { store, port, els } = setup();
    click(byId(els, "setting-difficulty-Hard"));
    expect(store.getState().settings.difficulty).toBe("Hard");
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ difficulty: "Hard" });
  });
});

describe("difficulty inside a run (08 §11.4)", () => {
  const { els, view, port, store } = setup({}, true);
  const html = plain(renderToString(view));

  it("is disabled with no handler and reads 'set at run start'", () => {
    expect(byId(els, "setting-difficulty").props["data-disabled"]).toBe("true");
    for (const d of ["Easy", "Normal", "Hard"]) {
      const option = byId(els, `setting-difficulty-${d}`);
      expect(option.props["disabled"]).toBe(true);
      expect(option.props["onClick"]).toBeUndefined();
    }
    const group = els.find((el) => el.props["role"] === "radiogroup");
    expect(group?.props["onKeyDown"]).toBeUndefined();
    expect(html).toContain("set at run start");
    expect(port.writeSettings).not.toHaveBeenCalled();
    expect(store.getState().settings.difficulty).toBe("Normal");
  });

  it("still shows the current value, and other controls stay live", () => {
    expect(byId(els, "setting-difficulty-Normal").props["aria-checked"]).toBe(true);
    expect(byId(els, "setting-invert-y-control").props["onClick"]).toBeTypeOf("function");
  });

  it("outside a run it does not claim the run-start note", () => {
    const out = plain(renderToString(setup().view));
    expect(out).not.toContain("set at run start");
    expect(out).toContain("Applies at the next run start.");
  });
});

describe("Language (UI v2 F9, C17)", () => {
  it("the Display section's first row is the language menu, wired to setLocale", () => {
    const { store, port, els } = setup({}, false, "display");
    const menu = els.find((el) => el.type === LocaleMenu);
    if (menu === undefined) throw new Error("no menu");
    expect(menu.props["locale"]).toBe("en-US");
    (menu.props["onChange"] as (l: string) => void)("zh-Hant-TW");
    expect(store.getState().settings.locale).toBe("zh-Hant-TW");
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ locale: "zh-Hant-TW" });
  });

  it("zh-Hant-TW renders the panel in Traditional Chinese, with every key drafted", () => {
    expect(missingKeys(SETTINGS_CATALOG, "zh-Hant-TW")).toEqual([]);
    expect(missingKeys(CONTROLS_CATALOG, "zh-Hant-TW")).toEqual([]);
    const html = plain(renderToString(setup({ locale: "zh-Hant-TW" }).view));
    expect(html).toContain('lang="zh-Hant-TW"');
    expect(html).toContain(SETTINGS_CATALOG["zh-Hant-TW"].heading);
    expect(html).not.toContain(">Settings<");
    expect(html).toContain(`>${SETTINGS_CATALOG["zh-Hant-TW"].difficultyHard}</button>`);
  });
});

describe("keyboard focus order (08 §10, §12)", () => {
  const FOCUSABLE = ["input", "select", "button", "textarea"];
  const tabbable = (els: El[]) =>
    els.filter(
      (el) =>
        FOCUSABLE.includes(el.type as string) &&
        el.props["disabled"] !== true &&
        el.props["tabIndex"] !== -1,
    );

  it("tabs through the section list, then the Controls rows, skipping the shelf", () => {
    const { els } = setup();
    expect(tabbable(els).map((el) => el.props["data-testid"])).toEqual([
      "settings-section-controls",
      "settings-section-display",
      "settings-section-look",
      "settings-section-accessibility",
      "settings-section-audio",
      "settings-section-progress",
      "setting-cam-sensitivity-control",
      "setting-invert-y-control",
      "setting-difficulty-Normal",
    ]);
  });

  it("uses no positive tabIndex, so document order is tab order", () => {
    for (const section of ["controls", "display", "accessibility", "audio"] as const) {
      const { els } = setup({}, false, section);
      expect(els.filter((el) => ((el.props["tabIndex"] as number | undefined) ?? 0) > 0)).toEqual(
        [],
      );
    }
  });

  it("gives every live control a label that points at it, or a labelled group", () => {
    for (const section of ["controls", "display", "accessibility", "audio"] as const) {
      const { els } = setup({}, false, section);
      const labelFor = new Set(
        els.filter((el) => el.type === "label").map((el) => el.props["htmlFor"]),
      );
      const ids = new Set(els.map((el) => el.props["id"]));
      for (const el of tabbable(els)) {
        const id = el.props["data-testid"] as string;
        if (id.startsWith("settings-section-")) continue;
        if (el.props["role"] === "radio") {
          const group = els.find(
            (g) => g.props["role"] === "radiogroup" && ids.has(g.props["aria-labelledby"]),
          );
          expect(group, id).toBeDefined();
          continue;
        }
        expect(labelFor.has(el.props["id"]), id).toBe(true);
      }
    }
  });
});

afterEach(() => resetInputStore());

describe("Controls key names in a locale (UI v2 F9)", () => {
  it("names worded keys from the catalog, keeps key letters as they are, and leaves English unchanged", () => {
    // Key names are keycaps drawn from the bindings table (R-33.11), so only the words around
    // them are catalog text.
    const zh = Object.fromEntries(controlBindings("zh-Hant-TW").map((b) => [b.id, b.keys]));
    const en = Object.fromEntries(controlBindings("en-US").map((b) => [b.id, b.keys]));
    expect(zh["look"]).toEqual([{ text: "移動滑鼠" }]);
    expect(zh["confirm"]).toEqual([{ action: "confirm" }, { text: "或點擊" }]);
    expect(zh["jump"]).toEqual([{ action: "jump" }]);
    expect(en["look"]).toEqual([{ text: "Mouse move" }]);
    expect(en["pause"]).toEqual([
      { action: "pause", slot: 0 },
      { text: "or" },
      { action: "pause", slot: 1 },
    ]);
    expect(missingKeys(CONTROLS_CATALOG, "zh-Hant-TW")).toEqual([]);
  });

  it("draws the worded keycaps in the locale and redraws them when it changes (R-33.11)", () => {
    const cell = (html: string, id: string): string =>
      new RegExp(`data-testid="control-${id}-keys">([\\s\\S]*?)</dd>`).exec(html)![1]!;
    patchInput({ locale: "zh-Hant-TW" });
    const zh = renderToString(<ControlsList locale="zh-Hant-TW" />);
    expect(cell(zh, "jump")).toContain(">空白鍵</kbd>");
    expect(cell(zh, "dash")).toContain(">左 Shift</kbd>");
    patchInput({ locale: "en-US" });
    const en = renderToString(<ControlsList locale="en-US" />);
    expect(cell(en, "jump")).toContain(">Space</kbd>");
    expect(cell(en, "dash")).toContain(">Left Shift</kbd>");
  });
});

describe("Look and feel section (R-28.15, R-29.14, R-24.16, R-4.14)", () => {
  it("the shake row offers off, low and normal, marks the current one, and writes the store then the port", () => {
    const { store, port, els } = setup({ shakeIntensity: 1 }, false, "look");
    expect(byId(els, "setting-shake-intensity-1").props["aria-checked"]).toBe(true);
    expect(byId(els, "setting-shake-intensity-0").props["children"]).toBe("Off");
    click(byId(els, "setting-shake-intensity-0.5"));
    expect(store.getState().settings.shakeIntensity).toBe(0.5);
    expect(port.writeSettings).toHaveBeenLastCalledWith({ shakeIntensity: 0.5 });
    click(byId(els, "setting-shake-intensity-0"));
    expect(port.writeSettings).toHaveBeenLastCalledWith({ shakeIntensity: 0 });
  });

  it("the camera row offers close, normal and far and writes the multiplier", () => {
    const { store, port, els } = setup({}, false, "look");
    expect(byId(els, "setting-camera-distance-1").props["aria-checked"]).toBe(true);
    click(byId(els, "setting-camera-distance-1.25"));
    expect(store.getState().settings.cameraDistance).toBe(1.25);
    expect(port.writeSettings).toHaveBeenLastCalledWith({ cameraDistance: 1.25 });
    click(byId(els, "setting-camera-distance-0.8"));
    expect(port.writeSettings).toHaveBeenLastCalledWith({ cameraDistance: 0.8 });
  });

  it("bloom and damage numbers are live toggles, not shelved: no disabled control, no not-in-this-phase label", () => {
    const html = plain(renderToString(setup({}, false, "look").view));
    expect(html).not.toContain("Bloom — not in this phase");
    expect(html).not.toContain("Damage numbers — not in this phase");
    const { els } = setup({}, false, "look");
    for (const id of ["setting-bloom-control", "setting-damage-numbers-control"]) {
      expect(byId(els, id).props["disabled"]).toBeUndefined();
    }
  });

  it("the actions clamp a stray value to the rulebook ranges", () => {
    const { store, port } = setup();
    const actions = createSettingsActions(store, port);
    actions.setShakeIntensity(7);
    actions.setCameraDistance(0.2);
    expect(store.getState().settings).toMatchObject({ shakeIntensity: 1, cameraDistance: 0.8 });
  });
});

describe("Progress section: reset progress (R-15.14)", () => {
  function progressView(progress: ProgressControls | undefined, locale: "en-US" | "zh-Hant-TW") {
    const settings = { ...BASE, locale };
    const store = createSettingsStore(settings);
    const port = { readSettings: () => store.getState().settings, writeSettings: vi.fn() };
    const view = (
      <SettingsPanelView
        settings={settings}
        actions={createSettingsActions(store, port)}
        inRun={progress === undefined}
        section="progress"
        {...(progress === undefined ? {} : { progress })}
      />
    );
    return { view, els: hostElements(view) };
  }
  const controls = (over: Partial<ProgressControls> = {}): ProgressControls => ({
    confirming: false,
    pending: false,
    failure: null,
    unwritable: false,
    ask: vi.fn(),
    cancel: vi.fn(),
    confirm: vi.fn(),
    ...over,
  });

  it("outside a run the button is live and asks for confirmation", () => {
    const progress = controls();
    const { els } = progressView(progress, "en-US");
    const button = byId(els, "setting-reset-progress-control");
    expect(button.props["disabled"]).toBe(false);
    click(button);
    expect(progress.ask).toHaveBeenCalledOnce();
    expect(els.some((el) => el.props["data-testid"] === "reset-progress-confirm")).toBe(false);
  });

  it("inside a run the button is disabled with no handler and says why", () => {
    const { els } = progressView(undefined, "en-US");
    const button = byId(els, "setting-reset-progress-control");
    expect(button.props["disabled"]).toBe(true);
    expect(button.props["onClick"]).toBeUndefined();
    expect(byId(els, "setting-reset-progress-help").props["children"]).toBe(
      SETTINGS_CATALOG["en-US"].resetProgressInRun,
    );
  });

  it("the confirm names what is erased, that settings stay and that it cannot be undone; Cancel holds focus", () => {
    const progress = controls({ confirming: true });
    const { els, view } = progressView(progress, "en-US");
    const html = plain(renderToString(view));
    expect(html).toContain("Essence and gold, unlocked heroes, items, skill trees");
    expect(html).toContain("Your settings are kept.");
    expect(html).toContain("This can&#x27;t be undone.");
    const safe = byId(els, "confirm-safe");
    expect(safe.props["autoFocus"]).toBe(true);
    expect(safe.props["children"]).toBe("Cancel");
    expect(byId(els, "confirm-danger").props["autoFocus"]).toBeUndefined();
    click(safe);
    expect(progress.cancel).toHaveBeenCalledOnce();
    click(byId(els, "confirm-danger"));
    expect(progress.confirm).toHaveBeenCalledOnce();
    expect(progress.ask).not.toHaveBeenCalled();
  });

  it("zh-Hant-TW renders the section and the confirm in Traditional Chinese", () => {
    const html = plain(
      renderToString(progressView(controls({ confirming: true }), "zh-Hant-TW").view),
    );
    const zh = SETTINGS_CATALOG["zh-Hant-TW"];
    for (const text of [
      zh.sectionProgress,
      zh.resetProgress,
      zh.resetConfirmTitle,
      zh.resetCancel,
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("Reset progress");
  });

  it("a failed reset says that nothing was erased", () => {
    const { els, view } = progressView(controls({ failure: "WRITE_FAILED" }), "en-US");
    expect(els.some((el) => el.props["data-testid"] === "reset-progress-failed")).toBe(true);
    expect(plain(renderToString(view))).toContain(SETTINGS_CATALOG["en-US"].resetFailed);
  });

  it("an unwritable save disables the button and says why, in both locales", () => {
    for (const locale of ["en-US", "zh-Hant-TW"] as const) {
      const { els } = progressView(controls({ unwritable: true }), locale);
      const button = byId(els, "setting-reset-progress-control");
      expect(button.props["disabled"], locale).toBe(true);
      expect(byId(els, "setting-reset-progress-help").props["children"], locale).toBe(
        SETTINGS_CATALOG[locale].resetUnwritable,
      );
    }
    expect(SETTINGS_CATALOG["zh-Hant-TW"].resetUnwritable).not.toBe(
      SETTINGS_CATALOG["en-US"].resetUnwritable,
    );
  });

  it("a reset refused as SAVE_UNWRITABLE shows its own reason, not the failed-write line", () => {
    const { view } = progressView(controls({ failure: "SAVE_UNWRITABLE" }), "en-US");
    const html = plain(renderToString(view));
    expect(html).toContain(SETTINGS_CATALOG["en-US"].resetUnwritable.replace("'", "&#x27;"));
    expect(html).not.toContain(SETTINGS_CATALOG["en-US"].resetFailed);
  });

  it("the button is disabled while a reset is in flight", () => {
    const { els } = progressView(controls({ pending: true }), "en-US");
    expect(byId(els, "setting-reset-progress-control").props["disabled"]).toBe(true);
  });
});

describe("progressControls: the connected reset control (R-15.14)", () => {
  /** The control over a state that `update` really changes, rebuilt like a re-render. */
  function harness(
    reset: () => Promise<import("@/core/contracts").ResetProgressOutcome>,
    inRun = false,
  ) {
    let state: ProgressState = PROGRESS_IDLE;
    const build = () =>
      progressControls({ inRun, unwritable: false, reset }, state, (patch) => {
        state = { ...state, ...patch };
      });
    return { build, state: () => state };
  }

  it("is absent inside a run, so the button is disabled, even with a reset handler", () => {
    const reset = vi.fn(() => Promise.resolve({ ok: true as const }));
    expect(harness(reset, true).build()).toBeUndefined();
    expect(harness(reset, false).build()).toBeDefined();
    expect(
      progressControls(
        { inRun: false, unwritable: false, reset: undefined },
        PROGRESS_IDLE,
        vi.fn(),
      ),
    ).toBeUndefined();
  });

  it("a confirm while a reset is in flight does not start a second one", async () => {
    let settle!: (outcome: { ok: true }) => void;
    const reset = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          settle = resolve;
        }),
    );
    const h = harness(reset);
    h.build()!.ask();
    h.build()!.confirm();
    expect(h.state()).toStrictEqual({ confirming: false, pending: true, failure: null });
    expect(h.build()!.pending).toBe(true);
    h.build()!.confirm();
    expect(reset).toHaveBeenCalledOnce();
    settle({ ok: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(h.state().pending).toBe(false);
  });

  it("keeps the refusal reason, and a rejected reset reads as a failed write", async () => {
    const refused = harness(() => Promise.resolve({ ok: false, reason: "SAVE_UNWRITABLE" }));
    refused.build()!.confirm();
    await vi.waitFor(() => expect(refused.state().failure).toBe("SAVE_UNWRITABLE"));
    expect(refused.state().pending).toBe(false);
    const thrown = harness(() => Promise.reject(new Error("boom")));
    thrown.build()!.confirm();
    await vi.waitFor(() => expect(thrown.state().failure).toBe("WRITE_FAILED"));
    refused.build()!.ask();
    expect(refused.state()).toMatchObject({ confirming: true, failure: null });
  });
});
