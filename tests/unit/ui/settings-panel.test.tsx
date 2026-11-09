/**
 * Settings panel (`08` §2.4, §10, §11.1, §11.4, §12). Rules: R-4.2 (sensitivity range),
 * R-11.5 (difficulty values), R-14.11 (reduced motion). The panel markup is a hook-free
 * tree, so these tests expand it and read the real handler props.
 */
import type { ReactElement, ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SettingsModel } from "@/core/contracts";
import {
  CAM_SENSITIVITY_RANGE,
  createSettingsActions,
  DISABLED_ROWS,
  SettingsPanelView,
} from "@/ui/settings";
import { createSettingsStore } from "@/ui/store/settings-store";
import { plain } from "./fixtures";

const BASE: SettingsModel = {
  camSensitivity: 1,
  invertY: false,
  uiScale: 1,
  screenShake: true,
  reducedMotion: false,
  difficulty: "Normal",
  locale: "en-US",
  highContrastHud: false,
};

type El = ReactElement<Record<string, unknown>>;

/** Expand function components and collect every host element, in document order. */
function hostElements(node: ReactNode): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) {
      for (const child of n) walk(child as ReactNode);
      return;
    }
    if (typeof n !== "object" || n === null || !("props" in n)) return;
    const el = n as El;
    if (typeof el.type === "function") {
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

function setup(over: Partial<SettingsModel> = {}, inRun = false) {
  const settings = { ...BASE, ...over };
  const store = createSettingsStore(settings);
  const port = { readSettings: () => store.getState().settings, writeSettings: vi.fn() };
  const view = (
    <SettingsPanelView
      settings={settings}
      actions={createSettingsActions(store, port)}
      inRun={inRun}
    />
  );
  return { store, port, view, els: hostElements(view) };
}

const change = (value: Record<string, unknown>) => ({ currentTarget: value });

describe("disabled controls (08 §2.4)", () => {
  const { els, view } = setup();
  const html = plain(renderToString(view));

  it("has the five rows the table names", () => {
    expect(DISABLED_ROWS.map((r) => r.label)).toEqual([
      "Graphics quality — not in this phase",
      "Master volume — not in this phase",
      "Music volume — not in this phase",
      "SFX volume — not in this phase",
      "Damage numbers — not in this phase",
    ]);
  });

  it.each(DISABLED_ROWS.map((row) => [row.id, row.label] as const))(
    "%s is disabled, shows its label and binds no handler",
    (id, label) => {
      const control = byId(els, `setting-${id}-control`);
      expect(control.props["disabled"]).toBe(true);
      for (const handler of ["onClick", "onChange", "onInput", "onKeyDown"]) {
        expect(control.props[handler]).toBeUndefined();
      }
      expect(html).toContain(`>${label}</label>`);
      expect(byId(els, `setting-${id}-label`).props["htmlFor"]).toBe(control.props["id"]);
    },
  );

  it("renders the disabled attribute in the markup", () => {
    expect(html.match(/<(input|select)[^>]*disabled/g)?.length).toBe(5);
  });
});

describe("live controls write the store and call the port", () => {
  it("sensitivity: a slider change", () => {
    const { store, port, els } = setup();
    const onChange = byId(els, "setting-cam-sensitivity-control").props["onChange"] as (
      e: unknown,
    ) => void;
    onChange(change({ valueAsNumber: 2.5 }));
    expect(store.getState().settings.camSensitivity).toBe(2.5);
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ camSensitivity: 2.5 });
  });

  it("sensitivity is clamped to the R-4.2 range before it is written", () => {
    const { store, port, els } = setup();
    const onChange = byId(els, "setting-cam-sensitivity-control").props["onChange"] as (
      e: unknown,
    ) => void;
    onChange(change({ valueAsNumber: 99 }));
    onChange(change({ valueAsNumber: Number.NaN }));
    expect(port.writeSettings).toHaveBeenNthCalledWith(1, {
      camSensitivity: CAM_SENSITIVITY_RANGE.max,
    });
    expect(port.writeSettings).toHaveBeenNthCalledWith(2, {
      camSensitivity: CAM_SENSITIVITY_RANGE.min,
    });
    expect(store.getState().settings.camSensitivity).toBe(CAM_SENSITIVITY_RANGE.min);
  });

  it.each([
    ["setting-invert-y-control", "invertY", true],
    ["setting-screen-shake-control", "screenShake", false],
    ["setting-reduced-motion-control", "reducedMotion", true],
  ] as const)("%s toggles %s", (testId, field, checked) => {
    const { store, port, els } = setup();
    (byId(els, testId).props["onChange"] as (e: unknown) => void)(change({ checked }));
    expect(store.getState().settings[field]).toBe(checked);
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ [field]: checked });
  });

  it("UI scale radios write the chosen scale and leave other fields alone", () => {
    const { store, port, els } = setup();
    (byId(els, "setting-ui-scale-1.25").props["onChange"] as () => void)();
    expect(store.getState().settings).toEqual({ ...BASE, uiScale: 1.25 });
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ uiScale: 1.25 });
  });

  it("difficulty radios write outside a run", () => {
    const { store, port, els } = setup();
    (byId(els, "setting-difficulty-Hard").props["onChange"] as () => void)();
    expect(store.getState().settings.difficulty).toBe("Hard");
    expect(port.writeSettings).toHaveBeenCalledExactlyOnceWith({ difficulty: "Hard" });
  });
});

describe("difficulty inside a run (08 §11.4)", () => {
  const { els, view, port, store } = setup({}, true);
  const html = plain(renderToString(view));

  it("is disabled with no handler and reads 'set at run start'", () => {
    expect(byId(els, "setting-difficulty").props["disabled"]).toBe(true);
    for (const d of ["Easy", "Normal", "Hard"]) {
      expect(byId(els, `setting-difficulty-${d}`).props["onChange"]).toBeUndefined();
    }
    expect(html).toContain("set at run start");
    expect(port.writeSettings).not.toHaveBeenCalled();
    expect(store.getState().settings.difficulty).toBe("Normal");
  });

  it("still shows the current value, and other controls stay live", () => {
    expect(byId(els, "setting-difficulty-Normal").props["checked"]).toBe(true);
    expect(byId(els, "setting-invert-y-control").props["onChange"]).toBeTypeOf("function");
  });

  it("outside a run it does not claim the run-start note", () => {
    const out = plain(renderToString(setup().view));
    expect(out).not.toContain("set at run start");
    expect(out).toContain("Applies at the next run start.");
  });
});

describe("keyboard focus order (08 §10, §12)", () => {
  const FOCUSABLE = ["input", "select", "button", "textarea"];
  const focusable = (els: El[]) =>
    els.filter((el) => FOCUSABLE.includes(el.type as string) && el.props["disabled"] !== true);

  it("tabs through the working controls in the §11.1 order, skipping disabled rows", () => {
    const { els } = setup();
    const ids = focusable(els).map((el) => el.props["data-testid"]);
    expect(ids).toEqual([
      "setting-cam-sensitivity-control",
      "setting-invert-y-control",
      "setting-ui-scale-0.8",
      "setting-ui-scale-1",
      "setting-ui-scale-1.25",
      "setting-ui-scale-1.5",
      "setting-screen-shake-control",
      "setting-reduced-motion-control",
      "setting-difficulty-Easy",
      "setting-difficulty-Normal",
      "setting-difficulty-Hard",
    ]);
  });

  it("uses no positive tabIndex, so document order is tab order", () => {
    const { els } = setup();
    expect(els.filter((el) => ((el.props["tabIndex"] as number | undefined) ?? 0) > 0)).toEqual([]);
  });

  it("gives every control a label that points at it, or a labelled group", () => {
    const { els } = setup();
    const labelFor = new Set(
      els.filter((el) => el.type === "label").map((el) => el.props["htmlFor"]),
    );
    const standalone = els.filter(
      (el) => FOCUSABLE.includes(el.type as string) && el.props["type"] !== "radio",
    );
    for (const el of standalone) expect(labelFor.has(el.props["id"])).toBe(true);
    expect(els.filter((el) => el.type === "legend").length).toBe(2);
  });
});
