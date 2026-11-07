/**
 * `ui/store/settings-store` — the in-memory settings the control panel reads (`08` §11.2).
 * L5. A vanilla Zustand store holding the working controls of `08` §11.1 as a
 * {@link SettingsModel}; durability and the lossy `reduceMotion` mapping belong to the
 * settings service behind the port (`12` §5.2), not to this store.
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import type { SettingsModel } from "@/core/contracts/hub-port";

/** What the store holds and the setters that change it. */
export interface SettingsState {
  /** The current value of every working control. */
  readonly settings: SettingsModel;
  /** Merge a patch; fields absent from it keep their value. */
  update(patch: Partial<SettingsModel>): void;
  /** Replace every value, for a re-read of the port. */
  replace(settings: SettingsModel): void;
}

export type SettingsStore = StoreApi<SettingsState>;

/** Create a store seeded with the settings the port currently reports. */
export function createSettingsStore(initial: SettingsModel): SettingsStore {
  return createStore<SettingsState>()((set) => ({
    settings: initial,
    update: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),
    replace: (settings) => set({ settings }),
  }));
}
