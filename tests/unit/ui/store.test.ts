/**
 * Store and selector logic (`08` §3.4, §6.1). Rules: R-1.14 (session phase decides which
 * surface is open), R-1.15 (timer basis), R-9.9 (offer carried by the projection).
 */
import { describe, expect, it, vi } from "vitest";
import { shallow } from "zustand/shallow";
import type { SessionPhase } from "@/core/content-enums";
import {
  createRunUiStore,
  selectChoice,
  selectHudView,
  selectHudVisible,
  selectLevelUpOpen,
  selectPhase,
  selectResult,
  selectResultsOpen,
} from "@/ui/store";
import { choice, levelUpProjection, projection, summary } from "./fixtures";

describe("run UI store", () => {
  it("starts empty and every selector reads the empty state (R-1.14)", () => {
    const state = createRunUiStore().getState();
    expect(state.projection).toBeNull();
    expect(state.result).toBeNull();
    expect(selectPhase(state)).toBeNull();
    expect(selectHudView(state)).toBeNull();
    expect(selectChoice(state)).toBeNull();
    expect(selectLevelUpOpen(state)).toBe(false);
    expect(selectResultsOpen(state)).toBe(false);
    expect(selectHudVisible(state)).toBe(false);
    expect(selectResult(state)).toBeNull();
  });

  it("setProjection replaces the projection and notifies subscribers once", () => {
    const store = createRunUiStore();
    const listener = vi.fn();
    store.subscribe(listener);
    const p = projection({ hp: 55 });
    store.getState().setProjection(p);
    expect(store.getState().projection).toBe(p);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("setResult holds the summary and clears with null", () => {
    const store = createRunUiStore();
    store.getState().setResult(summary);
    expect(selectResult(store.getState())).toBe(summary);
    store.getState().setResult(null);
    expect(selectResult(store.getState())).toBeNull();
  });

  it("setProjectionAndResult changes both fields in one notification (08 §8.3)", () => {
    const store = createRunUiStore();
    const seen: Array<{ phase: string | null; hasResult: boolean }> = [];
    store.subscribe((state) => {
      seen.push({ phase: state.projection?.phase ?? null, hasResult: state.result !== null });
    });
    const p = projection({ phase: "RUN_RESULTS" });
    store.getState().setProjectionAndResult(p, summary);
    expect(seen).toEqual([{ phase: "RUN_RESULTS", hasResult: true }]);
    expect(store.getState().projection).toBe(p);
    expect(store.getState().result).toBe(summary);
  });

  it("reset empties both fields for a fresh run (08 §8.5)", () => {
    const store = createRunUiStore({ projection: projection(), result: summary });
    store.getState().reset();
    expect(store.getState().projection).toBeNull();
    expect(store.getState().result).toBeNull();
  });

  it("a seed becomes the initial state", () => {
    const p = projection();
    const store = createRunUiStore({ projection: p, result: summary });
    expect(store.getInitialState().projection).toBe(p);
    expect(store.getState().result).toBe(summary);
  });
});

describe("selectors", () => {
  it("selectHudView carries the HUD fields and floors the timer to whole seconds (R-1.15)", () => {
    const view = selectHudView(
      createRunUiStore({
        projection: projection({
          hp: 12,
          hpMax: 90,
          shield: 4,
          level: 9,
          xp: 5,
          xpToNext: 50,
          runTimeS: 61.9,
          essenceRunTotal: 27,
        }),
      }).getState(),
    );
    expect(view).toEqual({
      hp: 12,
      hpMax: 90,
      shield: 4,
      level: 9,
      xp: 5,
      xpToNext: 50,
      runTimeS: 61,
      essenceRunTotal: 27,
      goldRunTotal: 0,
    });
  });

  it("two heartbeats inside one second select shallow-equal HUD fields, so the HUD does not re-render", () => {
    const a = selectHudView(
      createRunUiStore({ projection: projection({ runTimeS: 75.1 }) }).getState(),
    );
    const b = selectHudView(
      createRunUiStore({ projection: projection({ runTimeS: 75.9 }) }).getState(),
    );
    const c = selectHudView(
      createRunUiStore({ projection: projection({ runTimeS: 76.0 }) }).getState(),
    );
    expect(shallow(a, b)).toBe(true);
    expect(shallow(a, c)).toBe(false);
  });

  it("the level-up overlay is open only when phase is LEVEL_UP and an offer exists (08 §7.7)", () => {
    const open = createRunUiStore({ projection: levelUpProjection() }).getState();
    const phaseOnly = createRunUiStore({
      projection: projection({ phase: "LEVEL_UP" }),
    }).getState();
    const offerOnly = createRunUiStore({ projection: projection({ choice: choice() }) }).getState();
    expect(selectLevelUpOpen(open)).toBe(true);
    expect(selectLevelUpOpen(phaseOnly)).toBe(false);
    expect(selectLevelUpOpen(offerOnly)).toBe(false);
    expect(selectChoice(open)).toBe(open.projection?.choice);
  });

  it("the results screen opens on RUN_RESULTS only (08 §8.3)", () => {
    const open = createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }) }).getState();
    const live = createRunUiStore({ projection: projection() }).getState();
    expect(selectResultsOpen(open)).toBe(true);
    expect(selectResultsOpen(live)).toBe(false);
  });

  it("the HUD is hidden in BOOTSTRAP and RUN_RESULTS and shown in the live phases (08 §6.5)", () => {
    const visible = (phase: SessionPhase) =>
      selectHudVisible(createRunUiStore({ projection: projection({ phase }) }).getState());
    expect(visible("BOOTSTRAP")).toBe(false);
    expect(visible("RUN_RESULTS")).toBe(false);
    for (const phase of [
      "RUN_ACTIVE",
      "LEVEL_UP",
      "PAUSED",
      "BOSS_INTRO",
      "REGION_TRANSITION",
    ] as const) {
      expect(visible(phase)).toBe(true);
    }
  });
});
