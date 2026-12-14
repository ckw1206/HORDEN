/**
 * `ui/store/hub-store` — the hub's screens and selections (`08` §2.2, §3.1, §5; UI v2 §5.0,
 * §11.2). L5. A vanilla Zustand store: UI-only state, no sim, no storage, no services. Every
 * move between screens is an action here, and an action with a precondition (a locked
 * creature, a screen that is not Camp) refuses and changes nothing, so a control cannot
 * bypass the rule by being enabled by mistake.
 *
 * The screens are the pre-route pair (`start`, `boot`), the six hub tabs (Camp is N1 and
 * merges the former N2 and N3; Collection, Armory, Skill Tree, Statistics and Settings) and
 * `run`, the node the app owns (N8). The tabs have no history: every tab reaches every other
 * one, and Esc on a tab other than Camp returns to Camp (`08` §2.2). The profile read model the
 * tabs draw lives here and is refreshed after a camp or tree action and after a run, so the next
 * run starts from the durable profile (`R-18.15`). There is deliberately no sign-in or create-account
 * member (`08` §2.5.1).
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import { DEFAULT_MAP_ID, mapById } from "@/content/maps";
import type { RunMode } from "@/core/content-enums";
import type { ProfileReadModel, RunDifficulty, RunSetup } from "@/core/contracts";

/** The hub's tabs, in top-bar order (`08` §4.1); `Q`/`E` cycle in this order (UI v2 §6). */
export const HUB_TABS = [
  "camp",
  "collection",
  "armory",
  "tree",
  "statistics",
  "history",
  "leaderboard",
  "settings",
] as const;

/** One hub tab (`08` §3.1 `HubScreen`). */
export type HubTab = (typeof HUB_TABS)[number];

/** The nodes this store routes between. */
export type ShellScreen = "start" | "boot" | HubTab | "run";

/** Where Esc goes from each screen (`08` §2.1, §2.2); `null` is a root or an app-owned node. */
export const BACK_TARGET: Readonly<Record<ShellScreen, ShellScreen | null>> = {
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
};

/** True for the hub tabs. */
export function isHubTab(screen: ShellScreen): screen is HubTab {
  return (HUB_TABS as readonly ShellScreen[]).includes(screen);
}

/** The creature, mode and difficulty of the last run begun this session (UI v2 F1). */
export interface Loadout {
  readonly creatureId: string;
  readonly mode: RunMode;
  readonly difficulty: RunDifficulty;
  /** `R-1.17` — the challenge laid over the run; `null` for none. */
  readonly challengeId: string | null;
  /** `R-26.1` — the map of the run. */
  readonly mapId: string;
}

/** What the store is created with. */
export interface HubSeed {
  /** `R-11.5` — the difficulty the next run starts at (`SettingsModel.difficulty`). */
  readonly difficulty: RunDifficulty;
  /** The creature Camp shows before the player moves the selection. */
  readonly defaultCreatureId: string;
}

/** State and actions. */
export interface HubState {
  readonly screen: ShellScreen;
  /** `R-15.7` — the creatures the profile owns; empty until the profile is read. */
  readonly ownedCreatureIds: readonly string[];
  /** `R-15.4` — the Essence balance shown on the top bar. */
  readonly essenceBalance: number;
  /** `R-23.17` — the gold balance shown beside the Essence chip on every tab. */
  readonly goldBalance: number;
  /**
   * The durable profile as last read (`08` §4.6): `null` until Boot reads it. The Armory, the
   * Skill Tree and Statistics draw from it and a run reads its build once, at its start (`R-22.8`).
   */
  readonly profile: ProfileReadModel | null;
  /** The creature Camp shows; any creature, locked or not, may be selected to inspect it (`08` §5.2). */
  readonly selectedCreatureId: string;
  /** `R-1.3`. */
  readonly selectedMode: RunMode;
  /** `R-11.5`. */
  readonly selectedDifficulty: RunDifficulty;
  /** `R-1.17` — the `ChallengeDef.id` laid over the next run; `null` for none. */
  readonly selectedChallengeId: string | null;
  /** `R-26.1` — the `MapDef.id` the next run plays; Verdant Wilds by default. */
  readonly selectedMapId: string;
  /**
   * UI v2 F1: the loadout of the last run begun, restored on Camp when the run ends. Session
   * memory only; of its four fields only the difficulty is durable, through
   * `SettingsDoc.difficulty` (`08` §3.1, §11.1).
   */
  readonly lastLoadout: Loadout | null;

  /** `Start` → `Boot`: the only live edge out of `Start`. */
  play(): void;
  /** Esc: move to the screen's back target; inert at a root. */
  back(): void;
  /** `Boot` → `Camp` once content and profile are loaded. */
  bootResolved(profile: ProfileReadModel): void;
  /** Any hub tab → `tab` (the top bar). */
  setScreen(tab: HubTab): void;
  /** `Q` (−1) and `E` (+1): the previous or next tab, wrapping (UI v2 §6). */
  cycleTab(step: -1 | 1): void;
  /** Replace the profile the hub shows with a fresh read, on whichever tab (`08` §4.6). */
  profileRefreshed(profile: ProfileReadModel): void;
  /** Camp's roster: show any creature, locked or not (`08` §5.2). */
  selectCreature(creatureId: string): void;
  chooseMode(mode: RunMode): void;
  chooseDifficulty(difficulty: RunDifficulty): void;
  chooseChallenge(challengeId: string | null): void;
  chooseMap(mapId: string): void;
  /** `Camp` → `Run`; `null`, and no move, unless on Camp with an unlocked creature (`08` §5.4). */
  beginRun(): RunSetup | null;
  /** `Run` → `Camp`, with the profile as the run left it and the last loadout restored. */
  returnToMainMenu(profile: ProfileReadModel): void;
  /**
   * `R-15.14` — any hub tab → `Start` after a progress reset: the profile figures and the
   * session's loadout are dropped, so the next Boot reads the fresh profile. The difficulty is a
   * setting and is kept.
   */
  progressReset(): void;
}

export type HubStore = StoreApi<HubState>;

/** Create a hub store on `Start`. */
export function createHubStore(seed: HubSeed): HubStore {
  return createStore<HubState>()((set, get) => {
    const onCamp = (): boolean => get().screen === "camp";
    const withProfile = (profile: ProfileReadModel) => ({
      ownedCreatureIds: profile.ownedCreatureIds,
      essenceBalance: profile.essenceBalance,
      goldBalance: profile.goldBalance,
      profile,
    });
    return {
      screen: "start",
      ownedCreatureIds: [],
      essenceBalance: 0,
      goldBalance: 0,
      profile: null,
      selectedCreatureId: seed.defaultCreatureId,
      selectedMode: "classic",
      selectedDifficulty: seed.difficulty,
      selectedChallengeId: null,
      selectedMapId: DEFAULT_MAP_ID,
      lastLoadout: null,

      play: () => {
        if (get().screen === "start") set({ screen: "boot" });
      },
      back: () => {
        const target = BACK_TARGET[get().screen];
        if (target !== null) set({ screen: target });
      },
      bootResolved: (profile) => {
        if (get().screen === "boot") set({ screen: "camp", ...withProfile(profile) });
      },
      setScreen: (tab) => {
        if (isHubTab(get().screen)) set({ screen: tab });
      },
      cycleTab: (step) => {
        const screen = get().screen;
        if (!isHubTab(screen)) return;
        const index = HUB_TABS.indexOf(screen);
        const next = HUB_TABS[(index + step + HUB_TABS.length) % HUB_TABS.length];
        if (next !== undefined) set({ screen: next });
      },
      profileRefreshed: (profile) => {
        if (get().profile !== null) set(withProfile(profile));
      },
      selectCreature: (creatureId) => {
        if (onCamp()) set({ selectedCreatureId: creatureId });
      },
      chooseMode: (mode) => {
        if (onCamp()) set({ selectedMode: mode });
      },
      chooseDifficulty: (difficulty) => {
        if (onCamp()) set({ selectedDifficulty: difficulty });
      },
      chooseChallenge: (challengeId) => {
        if (onCamp()) set({ selectedChallengeId: challengeId });
      },
      chooseMap: (mapId) => {
        if (onCamp() && mapById(mapId) !== undefined) set({ selectedMapId: mapId });
      },
      beginRun: () => {
        const {
          selectedCreatureId,
          selectedMode,
          selectedDifficulty,
          selectedChallengeId,
          selectedMapId,
          ownedCreatureIds,
        } = get();
        if (!onCamp() || !ownedCreatureIds.includes(selectedCreatureId)) return null;
        const loadout: Loadout = {
          creatureId: selectedCreatureId,
          mode: selectedMode,
          difficulty: selectedDifficulty,
          challengeId: selectedChallengeId,
          mapId: selectedMapId,
        };
        set({ screen: "run", lastLoadout: loadout });
        return {
          mode: selectedMode,
          creatureId: selectedCreatureId,
          difficulty: selectedDifficulty,
          ...(selectedChallengeId === null ? {} : { challengeId: selectedChallengeId }),
          ...(selectedMapId === DEFAULT_MAP_ID ? {} : { mapId: selectedMapId }),
        };
      },
      progressReset: () => {
        if (!isHubTab(get().screen)) return;
        set({
          screen: "start",
          ownedCreatureIds: [],
          essenceBalance: 0,
          goldBalance: 0,
          profile: null,
          selectedCreatureId: seed.defaultCreatureId,
          selectedMode: "classic",
          selectedChallengeId: null,
          selectedMapId: DEFAULT_MAP_ID,
          lastLoadout: null,
        });
      },
      returnToMainMenu: (profile) => {
        const { screen, lastLoadout } = get();
        if (screen !== "run") return;
        set({
          screen: "camp",
          ...withProfile(profile),
          ...(lastLoadout === null
            ? {}
            : {
                selectedCreatureId: lastLoadout.creatureId,
                selectedMode: lastLoadout.mode,
                selectedDifficulty: lastLoadout.difficulty,
                selectedChallengeId: lastLoadout.challengeId,
                selectedMapId: lastLoadout.mapId,
              }),
        });
      },
    };
  });
}
