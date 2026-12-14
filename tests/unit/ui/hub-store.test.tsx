/**
 * Hub store (`08` §2.2, §3.1, §5.3, §5.4; UI v2 §5.0, §6, F1). Rules: R-15.7 (unlock gating),
 * R-1.3, R-11.5. The store is the enforcement point: an action with a precondition refuses and
 * changes nothing.
 */
import { describe, expect, it } from "vitest";
import type { ProfileReadModel } from "@/core/contracts";
import { BACK_TARGET, createHubStore, HUB_TABS } from "@/ui/store/hub-store";
import { GEAR_PROFILE_FIELDS } from "./fixtures";

const PROFILE: ProfileReadModel = {
  essenceBalance: 5,
  ...GEAR_PROFILE_FIELDS,
  ownedCreatureIds: ["emberling", "aquafin"],
  bestRunScore: 0,
  statistics: {
    totalRuns: 0,
    totalKills: 0,
    bossesDefeated: 0,
    stagesCompleted: 0,
    creaturesUnlocked: 2,
    totalPlaytimeS: 0,
    bestSurvivalTimeS: 0,
    bestRunScore: 0,
    totalEssenceEarned: 0,
  },
};

function atCamp(difficulty: "Easy" | "Normal" | "Hard" = "Normal") {
  const store = createHubStore({ difficulty, defaultCreatureId: "emberling" });
  store.getState().play();
  store.getState().bootResolved(PROFILE);
  return store;
}

describe("hub store: Start, Boot and Camp", () => {
  it("starts on Start; only Play leaves it, and Boot resolves to Camp", () => {
    const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
    store.getState().back();
    store.getState().bootResolved(PROFILE);
    store.getState().setScreen("armory");
    store.getState().cycleTab(1);
    expect(store.getState().screen).toBe("start");
    store.getState().play();
    expect(store.getState().screen).toBe("boot");
    store.getState().setScreen("camp");
    expect(store.getState().screen).toBe("boot");
    store.getState().bootResolved(PROFILE);
    expect(store.getState().screen).toBe("camp");
    expect(store.getState().essenceBalance).toBe(5);
  });

  it("defaults to Classic with the seeded difficulty, so the first run is two activations (UI v2 §5.0)", () => {
    const store = atCamp("Hard");
    expect(store.getState().selectedMode).toBe("classic");
    expect(store.getState().selectedDifficulty).toBe("Hard");
    expect(store.getState().beginRun()).toEqual({
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Hard",
    });
  });

  it("R-15.7: a locked creature can be selected to inspect but cannot begin a run", () => {
    const store = atCamp();
    store.getState().selectCreature("thornback");
    expect(store.getState().selectedCreatureId).toBe("thornback");
    expect(store.getState().beginRun()).toBeNull();
    expect(store.getState().screen).toBe("camp");
    expect(store.getState().lastLoadout).toBeNull();
  });

  it("builds the setup from the selections and records it as the last loadout", () => {
    const store = atCamp();
    store.getState().selectCreature("aquafin");
    store.getState().chooseMode("survival");
    store.getState().chooseDifficulty("Easy");
    const setup = store.getState().beginRun();
    expect(setup).toEqual({ mode: "survival", creatureId: "aquafin", difficulty: "Easy" });
    expect(store.getState().screen).toBe("run");
    expect(store.getState().lastLoadout).toEqual({
      creatureId: "aquafin",
      mode: "survival",
      difficulty: "Easy",
      challengeId: null,
      mapId: "map_verdant_wilds",
    });
  });

  it("R-26.1: the map choice reaches the run setup, Verdant Wilds is the default and omitted", () => {
    const store = atCamp();
    expect(store.getState().selectedMapId).toBe("map_verdant_wilds");
    store.getState().chooseMap("map_nowhere");
    expect(store.getState().selectedMapId).toBe("map_verdant_wilds");
    store.getState().chooseMap("map_ashen_highlands");
    expect(store.getState().beginRun()).toMatchObject({ mapId: "map_ashen_highlands" });
  });

  it("F1: returning from a run lands on Camp with the last loadout selected", () => {
    const store = atCamp();
    store.getState().selectCreature("aquafin");
    store.getState().chooseMode("survival");
    store.getState().chooseDifficulty("Hard");
    store.getState().beginRun();
    store.setState({ selectedCreatureId: "emberling", selectedMode: "classic" });
    store.getState().returnToMainMenu({ ...PROFILE, essenceBalance: 77 });
    const state = store.getState();
    expect(state.screen).toBe("camp");
    expect(state.essenceBalance).toBe(77);
    expect([state.selectedCreatureId, state.selectedMode, state.selectedDifficulty]).toEqual([
      "aquafin",
      "survival",
      "Hard",
    ]);
    expect(state.beginRun()).toEqual({
      mode: "survival",
      creatureId: "aquafin",
      difficulty: "Hard",
    });
  });

  it("selections change only on Camp, and a run is left only through returnToMainMenu", () => {
    const store = atCamp();
    store.getState().setScreen("collection");
    store.getState().selectCreature("aquafin");
    store.getState().chooseMode("survival");
    store.getState().chooseDifficulty("Easy");
    expect(store.getState().beginRun()).toBeNull();
    expect(store.getState().selectedCreatureId).toBe("emberling");
    expect(store.getState().selectedMode).toBe("classic");
    expect(store.getState().selectedDifficulty).toBe("Normal");
    const fresh = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
    fresh.getState().returnToMainMenu(PROFILE);
    expect(fresh.getState().screen).toBe("start");
  });
});

describe("hub store: tabs (08 §2.2, UI v2 §6)", () => {
  it("names Camp as the back target of every other tab, and none for the roots", () => {
    expect(BACK_TARGET).toEqual({
      start: null,
      boot: "start",
      camp: null,
      collection: "camp",
      armory: "camp",
      tree: "camp",
      statistics: "camp",
      history: "camp",
      leaderboard: "camp",
      settings: "camp",
      run: null,
    });
  });

  it("reaches every tab from every tab, and back returns to Camp", () => {
    for (const from of HUB_TABS) {
      for (const to of HUB_TABS) {
        const store = atCamp();
        store.getState().setScreen(from);
        store.getState().setScreen(to);
        expect(store.getState().screen).toBe(to);
        store.getState().back();
        expect(store.getState().screen).toBe("camp");
      }
    }
  });

  it("R-15.15: the hub has eight tabs, Leaderboard among them, and no Laboratory (08 §2, D-706)", () => {
    expect(HUB_TABS).toEqual([
      "camp",
      "collection",
      "armory",
      "tree",
      "statistics",
      "history",
      "leaderboard",
      "settings",
    ]);
  });

  it("Q/E cycle the tabs in top-bar order, wrapping both ways", () => {
    const store = atCamp();
    const seen: string[] = [];
    for (let i = 0; i < HUB_TABS.length; i++) {
      store.getState().cycleTab(1);
      seen.push(store.getState().screen);
    }
    expect(seen).toEqual([
      "collection",
      "armory",
      "tree",
      "statistics",
      "history",
      "leaderboard",
      "settings",
      "camp",
    ]);
    store.getState().cycleTab(-1);
    expect(store.getState().screen).toBe("settings");
  });

  it("profileRefreshed replaces the profile, the balance and the owned list in place", () => {
    const store = atCamp();
    store.getState().setScreen("tree");
    store.getState().profileRefreshed({
      ...PROFILE,
      essenceBalance: 1,
      skillTrees: { mage: { allocated: { mage_ward_t1: 1 }, essenceSpent: 30 } },
    });
    expect(store.getState().screen).toBe("tree");
    expect(store.getState().essenceBalance).toBe(1);
    expect(store.getState().profile?.skillTrees["mage"]?.essenceSpent).toBe(30);
  });
});

describe("progress reset (R-15.14)", () => {
  it("returns a hub tab to Start with no profile figures and the session loadout dropped", () => {
    const store = atCamp("Hard");
    store.getState().selectCreature("aquafin");
    store.getState().chooseMode("survival");
    store.getState().setScreen("settings");
    store.getState().progressReset();
    expect(store.getState()).toMatchObject({
      screen: "start",
      ownedCreatureIds: [],
      essenceBalance: 0,
      goldBalance: 0,
      profile: null,
      selectedCreatureId: "emberling",
      selectedMode: "classic",
      selectedDifficulty: "Hard",
      lastLoadout: null,
    });
  });

  it("does nothing outside the hub tabs", () => {
    const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
    store.getState().play();
    store.getState().progressReset();
    expect(store.getState().screen).toBe("boot");
  });
});
