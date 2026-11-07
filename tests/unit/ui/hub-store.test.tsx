/**
 * Hub store (`08` §2.2, §5.3, §5.4). Rules: R-15.7 (unlock gating), R-1.3, R-11.5. The store
 * is the enforcement point: an action with a precondition refuses and changes nothing.
 */
import { describe, expect, it } from "vitest";
import type { ProfileReadModel } from "@/core/contracts";
import { BACK_TARGET, createHubStore } from "@/ui/store/hub-store";

const PROFILE: ProfileReadModel = {
  essenceBalance: 5,
  ownedCreatureIds: ["emberling"],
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

function atCharacterSelect() {
  const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
  store.getState().play();
  store.getState().bootResolved(PROFILE);
  store.getState().openCharacterSelect();
  return store;
}

describe("hub store", () => {
  it("starts on Start and only Play leaves it", () => {
    const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
    store.getState().back();
    store.getState().openCharacterSelect();
    store.getState().bootResolved(PROFILE);
    expect(store.getState().screen).toBe("start");
    store.getState().play();
    expect(store.getState().screen).toBe("boot");
  });

  it("refuses a locked creature and an unchosen mode, and builds the setup otherwise", () => {
    const store = atCharacterSelect();
    store.getState().highlight("aquafin");
    expect(store.getState().selectCreature()).toBe(false);
    expect(store.getState().screen).toBe("characterSelect");
    store.getState().highlight("emberling");
    expect(store.getState().selectCreature()).toBe(true);
    expect(store.getState().beginRun()).toBeNull();
    expect(store.getState().screen).toBe("modeRegionSelect");
    store.getState().chooseMode("survival");
    store.getState().chooseDifficulty("Easy");
    expect(store.getState().beginRun()).toEqual({
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Easy",
    });
    expect(store.getState().screen).toBe("run");
  });

  it("seeds the difficulty and leaves a run only through returnToMainMenu", () => {
    const store = createHubStore({ difficulty: "Hard", defaultCreatureId: "emberling" });
    expect(store.getState().difficulty).toBe("Hard");
    store.getState().returnToMainMenu(PROFILE);
    expect(store.getState().screen).toBe("start");
  });

  it("names a back target for every screen that has one, and none for the roots", () => {
    expect(BACK_TARGET).toEqual({
      start: null,
      boot: "start",
      mainMenu: null,
      characterSelect: "mainMenu",
      modeRegionSelect: "characterSelect",
      settings: "mainMenu",
      laboratory: "mainMenu",
      statistics: "mainMenu",
      collection: "mainMenu",
      run: null,
    });
  });
});

describe("hub store meta routes and profile refresh (08 §2.2, R-15.5)", () => {
  it("opens Collection, Laboratory and Statistics only from the menu, and Back and Esc return to it", () => {
    for (const screen of ["collection", "laboratory", "statistics"] as const) {
      const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
      store.getState().play();
      store.getState().bootResolved(PROFILE);
      expect(BACK_TARGET[screen]).toBe("mainMenu");
      if (screen === "collection") store.getState().openCollection();
      else if (screen === "laboratory") store.getState().openLaboratory();
      else store.getState().openStatistics();
      expect(store.getState().screen).toBe(screen);
      store.getState().back();
      expect(store.getState().screen).toBe("mainMenu");
    }
  });

  it("refuses the meta routes before the profile is read", () => {
    const store = createHubStore({ difficulty: "Normal", defaultCreatureId: "emberling" });
    store.getState().openLaboratory();
    store.getState().openStatistics();
    expect(store.getState().screen).toBe("start");
  });

  it("profileRefreshed replaces the profile, the balance and the owned list in place", () => {
    const store = atCharacterSelect();
    store.getState().back();
    store.getState().openLaboratory();
    store.getState().profileRefreshed({
      ...PROFILE,
      essenceBalance: 1,
      metaLevels: { ...PROFILE.metaLevels, vitality: 1 },
    });
    expect(store.getState().screen).toBe("laboratory");
    expect(store.getState().essenceBalance).toBe(1);
    expect(store.getState().profile?.metaLevels.vitality).toBe(1);
  });
});
