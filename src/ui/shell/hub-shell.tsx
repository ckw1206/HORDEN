/**
 * `ui/shell/hub-shell` — mounts the screen the hub store names (`08` §3.1, §3.1a) and routes
 * Esc. The shell builds no service: content loading, the profile and the settings arrive as
 * props, and starting a run is a callback with the {@link RunSetup} (`app` owns what follows).
 * Esc maps to the store's Back; it is inert on the roots and on the run node.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useStore } from "zustand";
import { CHARACTER_DEFS, type CharacterDef } from "@/content/creatures";
import type { HubPort, RunSetup } from "@/core/contracts";
import {
  buildCreatureCards,
  CharacterSelectView,
  COLLECTION_CSS,
  CreatureCollectionView,
  HUB_CSS,
  LAB_CSS,
  MainMenu,
  ModeRegionSelectView,
  regionNames,
  SettingsScreen,
  StatisticsScreen,
  UpgradeLaboratory,
} from "../hub";
import { RUN_UI_CSS } from "../root";
import { SETTINGS_CSS } from "../settings";
import { BootGate, StartScreen } from "../start";
import type { HubState, HubStore } from "../store/hub-store";
import type { SettingsStore } from "../store/settings-store";

/** Esc is Back (`08` §10.2); returns true when the key was consumed. */
export function handleShellKey(key: string, store: HubStore): boolean {
  if (key !== "Escape") return false;
  const before = store.getState().screen;
  store.getState().back();
  return store.getState().screen !== before;
}

/**
 * Focus a new screen's `data-autofocus` control; when there is none, or it cannot take focus
 * (a disabled button), focus the shell itself, so the shell's key handler still receives Esc
 * (`08` §2.1, §10.2, §10.7).
 */
export function focusScreen(root: HTMLElement): void {
  root.querySelector<HTMLElement>('[data-autofocus="true"]')?.focus();
  if (!root.contains(root.ownerDocument.activeElement)) root.focus();
}

export interface HubShellProps {
  readonly store: HubStore;
  /** The profile and settings port; the app implements it. */
  readonly port: HubPort;
  /** The store behind the settings panel, seeded from `port.readSettings()`. */
  readonly settingsStore: SettingsStore;
  /** Resolves when the content registry is validated and loaded; rejects to show the failure. */
  readonly loadContent: () => Promise<void>;
  /** Called once with the setup when Begin run is pressed. */
  readonly onBeginRun: (setup: RunSetup) => void;
  /** Creature records; the shipped catalogue by default. */
  readonly characters?: readonly CharacterDef[];
}

/** The screen `state.screen` names, wired to the store and the port. Hook-free: the markup depends only on its props. */
export function HubScreens({
  state,
  store,
  port,
  settingsStore,
  loadContent,
  onBeginRun,
  characters = CHARACTER_DEFS,
  regions,
}: HubShellProps & { readonly state: HubState; readonly regions: readonly string[] }) {
  const cards = buildCreatureCards(characters, state.ownedCreatureIds);
  const chosen = cards.find((card) => card.id === state.selectedCreatureId);
  return (
    <>
      {state.screen === "start" ? <StartScreen onPlay={state.play} /> : null}
      {state.screen === "boot" ? (
        <BootGate
          load={async () => {
            await loadContent();
            store.getState().bootResolved(await port.readProfile());
          }}
          onLoaded={() => undefined}
          onBack={state.back}
        />
      ) : null}
      {state.screen === "mainMenu" ? (
        <MainMenu
          essenceBalance={state.essenceBalance}
          onPlay={state.openCharacterSelect}
          onCollection={state.openCollection}
          onLaboratory={state.openLaboratory}
          onStatistics={state.openStatistics}
          onSettings={state.openSettings}
        />
      ) : null}
      {state.screen === "characterSelect" ? (
        <CharacterSelectView
          cards={cards}
          highlightedId={state.highlightedCreatureId}
          onHighlight={state.highlight}
          onSelect={() => {
            store.getState().selectCreature();
          }}
          onBack={state.back}
        />
      ) : null}
      {state.screen === "modeRegionSelect" ? (
        <ModeRegionSelectView
          creatureName={chosen === undefined ? "" : chosen.name}
          mode={state.mode}
          difficulty={state.difficulty}
          regions={regions}
          onMode={state.chooseMode}
          onDifficulty={(next) => {
            store.getState().chooseDifficulty(next);
            settingsStore.getState().update({ difficulty: next });
            port.writeSettings({ difficulty: next });
          }}
          onBegin={() => {
            const setup = store.getState().beginRun();
            if (setup !== null) onBeginRun(setup);
          }}
          onBack={state.back}
        />
      ) : null}
      {state.screen === "settings" ? (
        <SettingsScreen settings={{ store: settingsStore, port }} onBack={state.back} />
      ) : null}
      {state.screen === "collection" ? (
        <CreatureCollectionView cards={cards} onBack={state.back} />
      ) : null}
      {state.screen === "laboratory" && state.profile !== null ? (
        <UpgradeLaboratory port={port} profile={state.profile} onBack={state.back} />
      ) : null}
      {state.screen === "statistics" && state.profile !== null ? (
        <StatisticsScreen statistics={state.profile.statistics} onBack={state.back} />
      ) : null}
    </>
  );
}

/** The shell: subscribes to the store, routes Esc, and moves focus to each screen's primary control. */
export function HubShell(props: HubShellProps) {
  const state = useStore(props.store);
  const root = useRef<HTMLDivElement>(null);
  const [regions] = useState(regionNames);

  useEffect(() => {
    if (root.current !== null) focusScreen(root.current);
  }, [state.screen]);

  if (state.screen === "run") return null;

  return (
    <div
      ref={root}
      className="hz-root hz-shell"
      data-testid="hub-shell"
      data-screen={state.screen}
      tabIndex={-1}
      style={{ outline: "none" }}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (handleShellKey(event.key, props.store)) event.preventDefault();
      }}
    >
      <style>{RUN_UI_CSS + SETTINGS_CSS + HUB_CSS + COLLECTION_CSS + LAB_CSS}</style>
      <HubScreens {...props} state={state} regions={regions} />
    </div>
  );
}
