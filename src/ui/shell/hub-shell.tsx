/**
 * `ui/shell/hub-shell` — mounts the screen the hub store names (`08` §3.1, §3.1a) and routes the
 * hub keys (UI v2 §6). The shell builds no service: content loading, the profile and the settings
 * arrive as props, and starting a run is a callback with the {@link RunSetup} (`app` owns what
 * follows). Esc maps to the store's back target (a non-Camp tab → Camp; inert on Camp, Start and
 * the run); `Q`/`E` cycle the tabs; `←`/`→` switch Camp's creature when focus is not in a control
 * that uses the arrows itself.
 */

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { useStore } from "zustand";
import { CLASS_DEFS } from "@/content/classes";
import { CHARACTER_DEFS, type CharacterDef } from "@/content/creatures";
import type { HubPort, RunSetup } from "@/core/contracts";
import type { HeartwoodInfo } from "../hub";
import {
  ARMORY_CSS,
  Armory,
  buildCreatureCards,
  CampView,
  COLLECTION_CSS,
  CreatureCollection,
  HISTORY_CSS,
  HUB_CSS,
  hubScale,
  regionNames,
  RunHistory,
  SettingsScreen,
  SkillTree,
  STATISTICS_CSS,
  StatisticsScreen,
  TREE_CSS,
} from "../hub";
import { RUN_UI_CSS } from "../root";
import { setMissingKeyFlag, WINDOW_CSS, type Locale } from "../root/kit";
import { BootGate, START_CSS, StartScreen } from "../start";
import {
  isHubTab,
  subscribeMenuPress,
  subscribeTabStep,
  useInput,
  useViewportHeight,
  useViewportWidth,
  type HubState,
  type HubStore,
} from "../store";
import { padMenuPress } from "./pad-menu-nav";
import {
  appliedUiScale,
  CloudConflictDialog,
  LeaderboardNamePrompt,
  NotificationCenter,
  type CloudPort,
} from "../settings";
import type { SettingsStore } from "../store/settings-store";
import { BuildLabel, BUILD_LABEL_CSS } from "./build-label";
import { TopBar } from "./top-bar";

// A string a locale has not translated yet falls back to English; a dev build marks it with ⚠
// so the gap is visible (UI v2 §11.3). Vite replaces the flag with `false` in production.
setMissingKeyFlag(import.meta.env.DEV);

/** Where a key press lands, as far as the hub keys care. */
export interface ShellKeyContext {
  /** The roster's creature ids, in strip order. */
  readonly creatureIds: readonly string[];
  /** True when focus is in an input that uses the arrow keys itself (a radio group, a slider). */
  readonly inField: boolean;
  /** True when focus is where the player types text: every key but Esc is theirs. */
  readonly typing?: boolean;
  /** True when focus is in the language menu, which owns every key but Esc while it has focus. */
  readonly inMenu?: boolean;
  /** True when Ctrl, Alt or Meta is held: such a chord is unbound here and never swallowed (`08` §10.8). */
  readonly modified?: boolean;
}

/** How many held items the Armory has not shown yet (`-1` is "not baselined": none). */
export function newArmoryItems(profile: HubState["profile"], seenUid: number): number {
  if (profile === null || seenUid < 0) return 0;
  return profile.inventory.items.filter((item) => item.uid > seenUid).length;
}

/** The highest item uid held, or `0`. */
export function highestItemUid(profile: HubState["profile"]): number {
  return profile?.inventory.items.reduce((top, item) => Math.max(top, item.uid), 0) ?? 0;
}

/** The Armory's class when no creature is highlighted (`R-20.1`'s first class). */
const DEFAULT_ARMORY_CLASS = CLASS_DEFS[0]?.id ?? "archer";

const NO_HEARTWOODS: Readonly<Record<string, HeartwoodInfo>> = {};

const NO_CONTEXT: ShellKeyContext = { creatureIds: [], inField: false };

/** The hub keys of UI v2 §6 and `08` §2.2; returns true when the key was consumed. */
export function handleShellKey(
  key: string,
  store: HubStore,
  context: ShellKeyContext = NO_CONTEXT,
): boolean {
  const state = store.getState();
  if (key === "Escape") {
    const before = state.screen;
    state.back();
    return store.getState().screen !== before;
  }
  if (
    !isHubTab(state.screen) ||
    context.inMenu === true ||
    context.modified === true ||
    context.typing === true
  ) {
    return false;
  }
  if (key === "q" || key === "Q" || key === "e" || key === "E") {
    state.cycleTab(key === "q" || key === "Q" ? -1 : 1);
    return true;
  }
  if (state.screen !== "camp" || context.inField) return false;
  if (key !== "ArrowLeft" && key !== "ArrowRight") return false;
  const ids = context.creatureIds;
  if (ids.length === 0) return false;
  const index = Math.max(0, ids.indexOf(state.selectedCreatureId));
  const next = ids[(index + (key === "ArrowLeft" ? -1 : 1) + ids.length) % ids.length];
  if (next !== undefined) state.selectCreature(next);
  return true;
}

/** True when focus is outside the shell or on a control that has become disabled. */
export function focusLost(root: HTMLElement): boolean {
  const active = root.ownerDocument.activeElement;
  return !root.contains(active) || (active as { disabled?: boolean } | null)?.disabled === true;
}

/**
 * Focus a new screen's `data-autofocus` control; when there is none, or it cannot take focus
 * (a disabled button), focus the shell itself, so the shell's key handler still receives Esc
 * (`08` §2.1, §10.2, §10.7).
 */
export function focusScreen(root: HTMLElement): void {
  root.querySelector<HTMLElement>('[data-autofocus="true"]')?.focus();
  if (focusLost(root)) root.focus();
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
  /** The heartwood effects by id, for the Tree tab's node card (`R-22.7`); the app reads them from the sim registry. */
  readonly heartwoods?: Readonly<Record<string, HeartwoodInfo>>;
  /** Cloud save (`17` §8); absent when it is not configured, and the hub is then unchanged. */
  readonly cloud?: CloudPort | undefined;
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
  heartwoods = NO_HEARTWOODS,
  cloud,
  regions,
  locale,
  armorySeenUid = -1,
  bestiarySeen,
}: HubShellProps & {
  readonly state: HubState;
  readonly regions: readonly string[];
  readonly locale: Locale;
  /** `SettingsModel.armorySeenUid`: items with a higher uid are new in the Armory. */
  readonly armorySeenUid?: number;
  /** `SettingsModel.bestiarySeen`: the Bestiary entries this device has met. */
  readonly bestiarySeen?: readonly string[];
}) {
  const onLocale = (next: Locale): void => {
    settingsStore.getState().update({ locale: next });
    port.writeSettings({ locale: next });
  };
  if (state.screen === "start" || state.screen === "boot") {
    return (
      <StartScreen onPlay={state.play} locale={locale} onLocale={onLocale} cloud={cloud}>
        {state.screen === "boot" ? (
          <BootGate
            load={async () => {
              await loadContent();
              store.getState().bootResolved(await port.readProfile());
            }}
            onLoaded={() => undefined}
            onBack={state.back}
            locale={locale}
          />
        ) : null}
      </StartScreen>
    );
  }
  if (!isHubTab(state.screen)) return null;
  const cards = buildCreatureCards(characters, state.ownedCreatureIds, undefined, locale);
  const tab = state.screen;
  return (
    <div lang={locale} className="hz-v2 hz-hub" data-testid="hub">
      <TopBar
        active={tab}
        essenceBalance={state.essenceBalance}
        goldBalance={state.goldBalance}
        onTab={state.setScreen}
        alerts={{ armory: newArmoryItems(state.profile, armorySeenUid) }}
        locale={locale}
        onLocale={onLocale}
        notifications={
          cloud?.social === undefined ? undefined : (
            <NotificationCenter port={cloud.social} chat={cloud.friendChat} locale={locale} />
          )
        }
      />
      {tab === "camp" ? (
        <CampView
          cards={cards}
          selectedId={state.selectedCreatureId}
          mode={state.selectedMode}
          difficulty={state.selectedDifficulty}
          challengeId={state.selectedChallengeId}
          onChallenge={state.chooseChallenge}
          mapId={state.selectedMapId}
          onMap={state.chooseMap}
          regions={regions}
          locale={locale}
          onSelect={state.selectCreature}
          onMode={state.chooseMode}
          onDifficulty={(next) => {
            store.getState().chooseDifficulty(next);
            settingsStore.getState().update({ difficulty: next });
            port.writeSettings({ difficulty: next });
          }}
          coop={cloud?.coop}
          social={cloud?.social}
          chat={cloud?.chat}
          onBegin={() => {
            const setup = store.getState().beginRun();
            if (setup !== null) onBeginRun(setup);
          }}
        />
      ) : null}
      {tab === "collection" ? (
        <CreatureCollection
          cards={cards}
          locale={locale}
          {...(bestiarySeen === undefined ? {} : { seen: bestiarySeen })}
        />
      ) : null}
      {tab === "armory" && state.profile !== null ? (
        <Armory
          port={port}
          profile={state.profile}
          classId={
            characters.find((def) => def.id === state.selectedCreatureId)?.classId ??
            DEFAULT_ARMORY_CLASS
          }
          locale={locale}
          seenUid={armorySeenUid}
          onProfileChange={state.profileRefreshed}
        />
      ) : null}
      {tab === "tree" && state.profile !== null ? (
        <SkillTree
          port={port}
          profile={state.profile}
          classId={
            characters.find((def) => def.id === state.selectedCreatureId)?.classId ??
            DEFAULT_ARMORY_CLASS
          }
          heartwoods={heartwoods}
          locale={locale}
          onProfileChange={state.profileRefreshed}
        />
      ) : null}
      {tab === "statistics" && state.profile !== null ? (
        <StatisticsScreen statistics={state.profile.statistics} locale={locale} cloud={cloud} />
      ) : null}
      {tab === "history" ? <RunHistory port={port} locale={locale} /> : null}
      {cloud === undefined ? null : <CloudConflictDialog port={cloud} locale={locale} />}
      {cloud?.leaderboard === undefined ? null : (
        <LeaderboardNamePrompt port={cloud.leaderboard} locale={locale} />
      )}
      {tab === "settings" ? (
        <SettingsScreen
          settings={{
            store: settingsStore,
            port,
            onResetProgress: () => port.resetProgress(),
            resetUnwritable: !port.isSaveWritable(),
          }}
          cloud={cloud}
        />
      ) : null}
    </div>
  );
}

/** True for a key target that uses the arrow keys itself. */
function isField(target: EventTarget): boolean {
  const tag = (target as { tagName?: string }).tagName;
  return tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
}

const NON_TEXT_INPUTS: readonly string[] = [
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
];

/** True for a key target that takes typed text: a text-like input, a textarea, an editable element. */
export function isTextEntry(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
  if (el?.isContentEditable === true || el?.tagName === "TEXTAREA") return true;
  return el?.tagName === "INPUT" && !NON_TEXT_INPUTS.includes((el.type ?? "text").toLowerCase());
}

/** True for a key target inside the language menu (C17). */
function inLocaleMenu(target: EventTarget): boolean {
  return (target as { closest?: (selector: string) => unknown }).closest?.(".hz-locale") != null;
}

/** The shell: subscribes to the store, routes the hub keys, and keeps focus inside the screen. */
export function HubShell(props: HubShellProps) {
  const state = useStore(props.store);
  const root = useRef<HTMLDivElement>(null);
  const characters = props.characters ?? CHARACTER_DEFS;
  const locale = useStore(props.settingsStore, (s) => s.settings.locale);
  const regions = regionNames(locale, state.selectedMapId);
  const inputMethod = useInput((s) => s.method);
  const uiScale = useStore(props.settingsStore, (s) => s.settings.uiScale);
  const armorySeenUid = useStore(props.settingsStore, (s) => s.settings.armorySeenUid);
  const bestiarySeen = useStore(props.settingsStore, (s) => s.settings.bestiarySeen);
  const viewportWidth = useViewportWidth();
  const viewportHeight = useViewportHeight();
  const zoom = hubScale(viewportWidth, viewportHeight, appliedUiScale(uiScale, viewportHeight));

  // The notices strip lives outside the shell and sits under the (zoomed) top bar, so it reads the
  // zoom from the page root.
  useEffect(() => {
    const rootStyle = root.current?.ownerDocument.documentElement.style;
    rootStyle?.setProperty("--hz-hub-scale", String(zoom));
    return () => {
      rootStyle?.removeProperty("--hz-hub-scale");
    };
  }, [zoom]);

  useEffect(() => {
    if (root.current !== null) focusScreen(root.current);
  }, [state.screen]);

  // The Armory's red dot: an old save is baselined silently the first time its profile is read;
  // after that, items above the seen mark are new until the player has opened the Armory and left.
  const profile = state.profile;
  useEffect(() => {
    if (profile === null || armorySeenUid >= 0) return;
    const seen = highestItemUid(profile);
    props.settingsStore.getState().update({ armorySeenUid: seen });
    props.port.writeSettings({ armorySeenUid: seen });
  }, [profile, armorySeenUid, props.settingsStore, props.port]);
  const onArmory = state.screen === "armory";
  useEffect(() => {
    if (!onArmory) return undefined;
    return () => {
      const top = highestItemUid(props.store.getState().profile);
      if (top <= props.settingsStore.getState().settings.armorySeenUid) return;
      props.settingsStore.getState().update({ armorySeenUid: top });
      props.port.writeSettings({ armorySeenUid: top });
    };
  }, [onArmory, props.store, props.settingsStore, props.port]);

  // R-33.17: the bumpers cycle the hub tabs as Q and E do; `cycleTab` acts only on a hub tab.
  useEffect(() => subscribeTabStep((step) => props.store.getState().cycleTab(step)), [props.store]);

  // D-669: the pad moves focus, presses and backs out of every menu outside a run (R-33.10).
  const onRun = state.screen === "run";
  useEffect(() => {
    if (onRun) return undefined;
    return subscribeMenuPress((buttons) => {
      if (root.current !== null) padMenuPress(root.current, buttons);
    });
  }, [onRun]);

  // A selection change can disable the focused Begin run (a locked creature). A disabled
  // control receives no key events, so the shell takes focus back and the hub keys keep working;
  // while the shell itself holds focus, it hands it to the screen's primary control again as soon
  // as that control is enabled, so Enter still begins the run.
  useEffect(() => {
    const el = root.current;
    if (el !== null && (focusLost(el) || el.ownerDocument.activeElement === el)) focusScreen(el);
  });

  if (state.screen === "run") return null;

  return (
    <div
      ref={root}
      className="hz-root hz-shell"
      data-testid="hub-shell"
      data-screen={state.screen}
      data-input-method={inputMethod}
      tabIndex={-1}
      style={{ outline: "none", "--hz-hub-scale": zoom } as CSSProperties}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        const context: ShellKeyContext = {
          creatureIds: characters.map((def) => def.id),
          inField: isField(event.target),
          typing: isTextEntry(event.target),
          inMenu: inLocaleMenu(event.target),
          modified: event.ctrlKey || event.altKey || event.metaKey,
        };
        if (handleShellKey(event.key, props.store, context)) event.preventDefault();
      }}
    >
      <style>
        {RUN_UI_CSS +
          WINDOW_CSS +
          HUB_CSS +
          START_CSS +
          COLLECTION_CSS +
          ARMORY_CSS +
          TREE_CSS +
          STATISTICS_CSS +
          HISTORY_CSS +
          BUILD_LABEL_CSS}
      </style>
      <HubScreens
        {...props}
        state={state}
        regions={regions}
        locale={locale}
        armorySeenUid={armorySeenUid}
        bestiarySeen={bestiarySeen}
      />
      <BuildLabel />
    </div>
  );
}
