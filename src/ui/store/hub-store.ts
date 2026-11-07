/**
 * `ui/store/hub-store` — the hub's screen stack and selections (`08` §2.2, §3.1, §5.3). L5.
 * A vanilla Zustand store: UI-only state, no sim, no storage, no services. Every move
 * between screens is an action here, and an action with a precondition (a locked creature,
 * no mode chosen) refuses and changes nothing, so a control cannot bypass the rule by being
 * enabled by mistake.
 *
 * The screens are the pre-route pair (`Start`, `Boot`), the hub nodes N1, N2, N3, N4, N5, N6
 * and N7, and `run`, the node the app owns (N8). The profile read model the meta screens draw
 * lives here and is refreshed after a purchase and after a run, so the next run starts from the
 * durable levels (`R-18.15`). There is deliberately no sign-in or create-account
 * member (`08` §2.5.1).
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import type { RunMode } from "@/core/content-enums";
import type { ProfileReadModel, RunDifficulty, RunSetup } from "@/core/contracts";

/** The nodes this store routes between. */
export type ShellScreen =
  | "start"
  | "boot"
  | "mainMenu"
  | "characterSelect"
  | "modeRegionSelect"
  | "settings"
  | "collection"
  | "laboratory"
  | "statistics"
  | "run";

/** Where Esc and Back go from each screen (`08` §2.1, §2.2); `null` is a root or an app-owned node. */
export const BACK_TARGET: Readonly<Record<ShellScreen, ShellScreen | null>> = {
  start: null,
  boot: "start",
  mainMenu: null,
  characterSelect: "mainMenu",
  modeRegionSelect: "characterSelect",
  settings: "mainMenu",
  collection: "mainMenu",
  laboratory: "mainMenu",
  statistics: "mainMenu",
  run: null,
};

/** What the store is created with. */
export interface HubSeed {
  /** `R-11.5` — the difficulty the next run starts at (`SettingsModel.difficulty`). */
  readonly difficulty: RunDifficulty;
  /** The creature highlighted before the player moves the highlight. */
  readonly defaultCreatureId: string;
}

/** State and actions. */
export interface HubState {
  readonly screen: ShellScreen;
  /** `R-15.7` — the creatures the profile owns; empty until the profile is read. */
  readonly ownedCreatureIds: readonly string[];
  /** `R-15.4` — the Essence balance shown on the main menu. */
  readonly essenceBalance: number;
  /**
   * The durable profile as last read (`08` §4.6): `null` until Boot reads it. The Laboratory
   * and Statistics draw from it and a run reads its meta levels once, at its start (`R-15.13`).
   */
  readonly profile: ProfileReadModel | null;
  /** The creature the roster highlights; kept across Back (`08` §2.1). */
  readonly highlightedCreatureId: string;
  /** The creature `Select` committed, or `null` before one was. */
  readonly selectedCreatureId: string | null;
  /** `R-1.3` — `null` until the player chooses. */
  readonly mode: RunMode | null;
  readonly difficulty: RunDifficulty;

  /** `Start` → `Boot`: the only live edge out of `Start`. */
  play(): void;
  /** Esc and Back: move to the screen's back target; inert at a root. */
  back(): void;
  /** `Boot` → `MainMenu` once content and profile are loaded. */
  bootResolved(profile: ProfileReadModel): void;
  /** `MainMenu` → `CharacterSelect`. */
  openCharacterSelect(): void;
  /** `MainMenu` → `SettingsHub`. */
  openSettings(): void;
  /** `MainMenu` → `CreatureCollection` (N4). */
  openCollection(): void;
  /** `MainMenu` → `UpgradeLaboratory` (N5). */
  openLaboratory(): void;
  /** `MainMenu` → `Statistics` (N6). */
  openStatistics(): void;
  /** Replace the profile the hub shows with a fresh read, on whichever screen (`R-15.5`). */
  profileRefreshed(profile: ProfileReadModel): void;
  /** Move the roster highlight to any creature, locked or not (`08` §5.2). */
  highlight(creatureId: string): void;
  /** `CharacterSelect` → `ModeRegionSelect`; refuses a locked creature (`R-15.7`). */
  selectCreature(): boolean;
  chooseMode(mode: RunMode): void;
  chooseDifficulty(difficulty: RunDifficulty): void;
  /** `ModeRegionSelect` → `Run`; `null`, and no move, until a creature and a mode are chosen (`08` §5.4). */
  beginRun(): RunSetup | null;
  /** `Run` → `MainMenu`, with the profile as the run left it. */
  returnToMainMenu(profile: ProfileReadModel): void;
}

export type HubStore = StoreApi<HubState>;

/** Create a hub store on `Start`. */
export function createHubStore(seed: HubSeed): HubStore {
  return createStore<HubState>()((set, get) => ({
    screen: "start",
    ownedCreatureIds: [],
    essenceBalance: 0,
    profile: null,
    highlightedCreatureId: seed.defaultCreatureId,
    selectedCreatureId: null,
    mode: null,
    difficulty: seed.difficulty,

    play: () => {
      if (get().screen === "start") set({ screen: "boot" });
    },
    back: () => {
      const target = BACK_TARGET[get().screen];
      if (target !== null) set({ screen: target });
    },
    bootResolved: (profile) => {
      if (get().screen !== "boot") return;
      set({
        screen: "mainMenu",
        ownedCreatureIds: profile.ownedCreatureIds,
        essenceBalance: profile.essenceBalance,
        profile,
      });
    },
    openCharacterSelect: () => {
      if (get().screen === "mainMenu") set({ screen: "characterSelect" });
    },
    openSettings: () => {
      if (get().screen === "mainMenu") set({ screen: "settings" });
    },
    openCollection: () => {
      if (get().screen === "mainMenu") set({ screen: "collection" });
    },
    openLaboratory: () => {
      if (get().screen === "mainMenu" && get().profile !== null) set({ screen: "laboratory" });
    },
    openStatistics: () => {
      if (get().screen === "mainMenu" && get().profile !== null) set({ screen: "statistics" });
    },
    profileRefreshed: (profile) => {
      if (get().profile === null) return;
      set({
        ownedCreatureIds: profile.ownedCreatureIds,
        essenceBalance: profile.essenceBalance,
        profile,
      });
    },
    highlight: (creatureId) => {
      if (get().screen === "characterSelect") set({ highlightedCreatureId: creatureId });
    },
    selectCreature: () => {
      const { screen, highlightedCreatureId, ownedCreatureIds } = get();
      if (screen !== "characterSelect" || !ownedCreatureIds.includes(highlightedCreatureId)) {
        return false;
      }
      set({ selectedCreatureId: highlightedCreatureId, screen: "modeRegionSelect" });
      return true;
    },
    chooseMode: (mode) => {
      if (get().screen === "modeRegionSelect") set({ mode });
    },
    chooseDifficulty: (difficulty) => {
      if (get().screen === "modeRegionSelect") set({ difficulty });
    },
    beginRun: () => {
      const { screen, selectedCreatureId, mode, difficulty, ownedCreatureIds } = get();
      if (
        screen !== "modeRegionSelect" ||
        selectedCreatureId === null ||
        mode === null ||
        !ownedCreatureIds.includes(selectedCreatureId)
      ) {
        return null;
      }
      set({ screen: "run" });
      return { mode, creatureId: selectedCreatureId, difficulty };
    },
    returnToMainMenu: (profile) => {
      if (get().screen !== "run") return;
      set({
        screen: "mainMenu",
        ownedCreatureIds: profile.ownedCreatureIds,
        essenceBalance: profile.essenceBalance,
        profile,
      });
    },
  }));
}
