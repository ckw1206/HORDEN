/**
 * R-33.17: the bumpers switch the tab strip on screen. The pad pump publishes menu presses
 * between runs, a tab strip hears one step per bumper, and the pause cycles its inspector tabs.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SettingsModel } from "@/core/contracts";
import { mountPadPump } from "@/app/shell/pad-pump";
import { createInputDevices, PAD_BUTTON, padTabStep } from "@/services/input";
import { createPauseActions, handlePausePad, type PauseFocus } from "@/ui/overlays";
import { SETTINGS_SECTIONS, subscribeSectionStep, type SettingsSection } from "@/ui/settings";
import {
  createSettingsStore,
  inputStore,
  publishMenuPress,
  subscribeMenuPress,
  subscribeTabStep,
} from "@/ui/store";
import { FakeDocument, FakePadSource, press, release } from "../../harness/fake-pad-source";
import { fakeBridge } from "./fixtures";

const LB = PAD_BUTTON.LEFT_BUMPER;
const RB = PAD_BUTTON.RIGHT_BUMPER;

describe("R-33.17 bumpers switch tabs", () => {
  it("R-33.17: the left bumper is the previous tab, the right the next, anything else neither", () => {
    expect(padTabStep(LB)).toBe(-1);
    expect(padTabStep(RB)).toBe(1);
    expect(padTabStep(PAD_BUTTON.BOTTOM)).toBe(0);
    expect(padTabStep(PAD_BUTTON.DPAD_RIGHT)).toBe(0);
  });

  it("R-33.17: a tab strip hears one step per bumper and nothing for other buttons", () => {
    const steps = vi.fn();
    const stop = subscribeTabStep(steps);
    publishMenuPress(1 << RB);
    publishMenuPress((1 << LB) | (1 << PAD_BUTTON.BOTTOM));
    publishMenuPress(1 << PAD_BUTTON.DPAD_RIGHT);
    stop();
    publishMenuPress(1 << RB);
    expect(steps.mock.calls).toEqual([[1], [-1]]);
  });

  it("R-33.17: the pause's top step cycles its inspector tabs; Settings and the confirm do not", () => {
    const tabs: number[] = [];
    const focus: PauseFocus = {
      move: () => undefined,
      activate: () => undefined,
      step: () => false,
      tab: (d) => tabs.push(d),
    };
    const actions = createPauseActions(fakeBridge(), () => undefined);
    expect(handlePausePad(RB, "menu", actions, focus)).toBe(true);
    expect(handlePausePad(LB, "menu", actions, focus)).toBe(true);
    expect(handlePausePad(RB, "settings", actions, focus)).toBe(false);
    expect(handlePausePad(RB, "confirm", actions, focus)).toBe(false);
    expect(tabs).toEqual([1, -1]);
  });

  it("R-33.17: the pause's Settings sections step with the bumpers, wrapping; the hub's Settings tab does not subscribe", () => {
    let section: SettingsSection = "controls";
    const set = (next: (current: SettingsSection) => SettingsSection): void => {
      section = next(section);
    };
    const stop = subscribeSectionStep(true, set);
    expect(stop).toBeTypeOf("function");
    publishMenuPress(1 << RB);
    expect(section).toBe("display");
    publishMenuPress(1 << LB);
    publishMenuPress(1 << LB);
    const last = SETTINGS_SECTIONS[SETTINGS_SECTIONS.length - 1]!;
    expect(section, "wraps from the first to the last").toBe(last);
    stop!();
    publishMenuPress(1 << RB);
    expect(section, "unsubscribed").toBe(last);

    // On the hub the outer strip (the hub's top bar) takes the bumpers: the panel adds no listener.
    const hubSet = vi.fn();
    expect(subscribeSectionStep(false, hubSet)).toBeUndefined();
    publishMenuPress(1 << RB);
    expect(hubSet).not.toHaveBeenCalled();
  });

  describe("the pad pump between runs", () => {
    const stops: (() => void)[] = [];
    afterEach(() => {
      while (stops.length > 0) stops.pop()!();
    });

    it("R-33.2: the pump tells the prompts whether the page is a secure context", () => {
      for (const secureContext of [false, true]) {
        const devices = createInputDevices({
          padSource: new FakePadSource(),
          doc: new FakeDocument(),
        });
        const pump = mountPadPump({
          devices,
          settingsStore: createSettingsStore({ locale: "en-US", keyBindings: {} } as SettingsModel),
          runMounted: () => false,
          requestFrame: () => 0,
          cancelFrame: () => undefined,
          secureContext,
        });
        expect(inputStore.getState().padInsecure).toBe(!secureContext);
        pump.dispose();
        devices.dispose();
      }
    });

    function rig() {
      const source = new FakePadSource();
      const devices = createInputDevices({ padSource: source, doc: new FakeDocument() });
      let mounted = false;
      const frames: ((now: number) => void)[] = [];
      const pump = mountPadPump({
        devices,
        settingsStore: createSettingsStore({ locale: "en-US", keyBindings: {} } as SettingsModel), // the pump reads only the locale and the keys
        runMounted: () => mounted,
        requestFrame: (cb) => frames.push(cb),
        cancelFrame: () => undefined,
      });
      const presses: number[] = [];
      stops.push(subscribeMenuPress((mask) => presses.push(mask)));
      stops.push(
        () => pump.dispose(),
        () => devices.dispose(),
      );
      const tick = (n = 1): void => {
        for (let i = 0; i < n; i += 1) frames.shift()!(0);
      };
      return { source, presses, tick, mount: (on: boolean) => (mounted = on) };
    }

    it("R-33.17 with R-33.10: a bumper press in the hub reaches the menu listeners once", () => {
      const r = rig();
      const pad = r.source.connect();
      r.tick(2);
      press(pad, RB);
      r.tick(3);
      expect(r.presses).toEqual([1 << RB]);
    });

    it("R-33.8: a bumper held while a run ends presses nothing until it is released", () => {
      const r = rig();
      const pad = r.source.connect();
      r.tick(2);
      r.mount(true);
      press(pad, RB);
      r.tick(2);
      r.mount(false);
      r.tick(3);
      expect(r.presses, "held across the run's end").toEqual([]);
      release(pad, RB);
      r.tick();
      press(pad, RB);
      r.tick();
      expect(r.presses).toEqual([1 << RB]);
    });
  });
});
