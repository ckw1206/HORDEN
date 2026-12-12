/**
 * R-33.18: the Controls panel's read-only controller readout. The shell's pad pump publishes one
 * entry per visible pad, only while a readout is mounted and only when a shown value changes;
 * the panel draws each pad's id, mapping, counts, how the game reads it, axes 0 to 3 and the
 * pressed buttons, or the no-controller line.
 */
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import type { SettingsModel } from "@/core/contracts";
import { mountPadPump } from "@/app/shell/pad-pump";
import { createInputDevices } from "@/services/input";
import { ControlsList } from "@/ui/settings";
import {
  createSettingsStore,
  getPadInfo,
  publishPadInfo,
  subscribePadInfo,
  type PadInfo,
} from "@/ui/store";
import { FakeDocument, FakePadSource, press } from "../../harness/fake-pad-source";

const stops: (() => void)[] = [];
afterEach(() => {
  while (stops.length > 0) stops.pop()!();
  publishPadInfo([]);
});

function rig() {
  const source = new FakePadSource();
  const devices = createInputDevices({ padSource: source, doc: new FakeDocument() });
  const frames: ((now: number) => void)[] = [];
  const pump = mountPadPump({
    devices,
    settingsStore: createSettingsStore({ locale: "en-US", keyBindings: {} } as SettingsModel),
    runMounted: () => false,
    requestFrame: (cb) => frames.push(cb),
    cancelFrame: () => undefined,
  });
  stops.push(
    () => pump.dispose(),
    () => devices.dispose(),
  );
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i += 1) frames.shift()!(0);
  };
  return { source, tick };
}

describe("R-33.18 controller readout", () => {
  it("R-33.18: the pump publishes visible pads while a readout is mounted, and only on a change", () => {
    const r = rig();
    const pad = r.source.connect("045e-028e-Microsoft X-Box 360 pad", 0, "standard");
    r.source.connect("0f0d-00c1-Generic USB Joystick", 2, "");
    r.tick();
    expect(getPadInfo(), "nobody watches: nothing is built").toEqual([]);

    let published = 0;
    stops.push(subscribePadInfo(() => (published += 1)));
    r.tick();
    const [a, b] = getPadInfo();
    expect(a).toEqual({
      index: 0,
      id: "045e-028e-Microsoft X-Box 360 pad",
      mapping: "standard",
      axisCount: 4,
      buttonCount: 17,
      layout: "standard",
      axes: [0, 0, 0, 0],
      pressedMask: 0,
    } satisfies PadInfo);
    expect([b!.index, b!.mapping, b!.layout]).toEqual([2, "", "none"]);
    expect(published).toBe(1);

    r.tick(3);
    expect(published, "no change, no republish").toBe(1);
    pad.axes[1] = -0.501;
    press(pad, 4);
    r.tick();
    expect(published).toBe(2);
    expect(getPadInfo()[0]!.axes).toEqual([0, -0.5, 0, 0]);
    expect(getPadInfo()[0]!.pressedMask).toBe(1 << 4);
    pad.axes[1] = -0.499; // the same hundredth
    r.tick();
    expect(published, "noise under a hundredth does not republish").toBe(2);

    r.source.disconnect(0);
    r.source.disconnect(2);
    r.tick();
    expect(getPadInfo()).toEqual([]);
  });

  it("R-33.18: the last readout to unmount clears the list, so a remount draws no stale pads", () => {
    const a = subscribePadInfo(() => undefined);
    const b = subscribePadInfo(() => undefined);
    publishPadInfo([
      {
        index: 0,
        id: "pad",
        mapping: "standard",
        axisCount: 4,
        buttonCount: 17,
        layout: "standard",
        axes: [0, 0, 0, 0],
        pressedMask: 0,
      },
    ]);
    a();
    expect(getPadInfo(), "another readout still watches").toHaveLength(1);
    b();
    expect(getPadInfo()).toEqual([]);
  });

  it("R-33.18: the panel draws each pad's readout, and the no-controller line when none is visible", () => {
    expect(renderToString(<ControlsList />)).toContain(
      "No controller detected — press a button on the controller.",
    );
    publishPadInfo([
      {
        index: 1,
        id: "28de-11ff-Microsoft X-Box 360 pad 0",
        mapping: "",
        axisCount: 8,
        buttonCount: 11,
        layout: "xinput",
        axes: [0.25, -1, -1, 0],
        pressedMask: (1 << 0) | (1 << 7),
      },
    ]);
    const html = renderToString(<ControlsList />);
    expect(html).not.toContain("No controller detected");
    expect(html).toContain("28de-11ff-Microsoft X-Box 360 pad 0");
    expect(html).toContain("8 axes, 11 buttons");
    expect(html).toContain("XInput layout");
    expect(html).toContain("0.25 -1.00 -1.00 0.00");
    expect(html).toMatch(/controls-pad-info-1-mapping">none</);
    expect(html).toMatch(/controls-pad-info-1-pressed">0 7</);
    const zh = renderToString(<ControlsList locale="zh-Hant-TW" />);
    expect(zh).toContain("8 個軸、11 個按鈕");
    expect(zh).toContain("XInput 配置");
  });
});
