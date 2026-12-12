/**
 * `ui/overlays/pause/pause-menu` — `PauseMenu` (N10, `08` §8.1). Opens while the session is
 * `PAUSED`. Left window (UI v2 §5.6): the header (region, frozen timer, seed short-id) and
 * Resume, Settings and Exit run; Exit run opens the confirm, whose default focus is the safe
 * option, before `bridge.abandonRun()`. Right window: the F2 build inspector and run-so-far
 * tabs, fed by the UI-side tally (`08` §8.1).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { UiProjection } from "@/core/contracts";
import {
  EMPTY_RUN_TALLY,
  selectTally,
  subscribeMenuPress,
  useInput,
  useRunUiBridge,
  useRunUiSelector,
} from "../../store";
import type { RunTallySnapshot } from "../../store";
import { contentUpgradeCopy } from "../level-up/upgrade-copy";
import type { SettingsPort } from "../../settings";
import { memo } from "react";
import type { SettingsStore } from "../../store/settings-store";
import { SettingsOverlay } from "../settings/settings-overlay";
import { forEachPress } from "@/services/input";
import {
  createPauseActions,
  handlePauseKey,
  handlePausePad,
  type PauseActions,
  type PauseFocus,
  type PauseStep,
} from "./pause-actions";
import { PAUSE_CSS } from "./pause-css";
import { Confirm, GameIcon, Hint, InputPrompt, Tooltip, type Locale } from "../../root/kit";
import { buildPauseView, type PauseView } from "./pause-view";

/** The two F2 tabs of the right-hand window (UI v2 §5.6). */
export type PauseTab = "build" | "run";

function BuildTab(props: { readonly view: PauseView }) {
  const { view } = props;
  const t = view.strings;
  return (
    <div className="hz-pause-build" data-testid="pause-build">
      <h3 className="hz-pause-sub">{view.activeCount}</h3>
      <ul className="hz-pause-actives">
        {view.actives.map((row) => (
          <li key={row.abilityId} data-testid={`pause-active-${row.abilityId}`}>
            <Tooltip
              id={`hz-pause-tip-${row.abilityId}`}
              content={
                <>
                  <strong>{row.name}</strong>
                  {row.currentText !== null ? <span>{row.currentText}</span> : null}
                  {row.nextText !== null ? <span>→ {row.nextText}</span> : null}
                </>
              }
            >
              <span
                className="hz-pause-active"
                tabIndex={0}
                aria-describedby={`hz-pause-tip-${row.abilityId}`}
              >
                <span className="hz-slot hz-pause-icon" aria-hidden="true">
                  <GameIcon iconId={row.iconId} name={row.name} size={30} />
                </span>
                <span className="hz-pause-name">
                  {row.name}
                  {row.stats.length > 0 ? (
                    <ul className="hz-pause-stats-row" data-testid={`pause-stats-${row.abilityId}`}>
                      {row.stats.map((stat) => (
                        <li key={stat.label} className="hz-tag">
                          {stat.label} {stat.value}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {row.effectLines.length > 0 ? (
                    <ul className="hz-pause-effect" data-testid={`pause-effect-${row.abilityId}`}>
                      {row.effectLines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                </span>
                <span className="hz-pause-level">{row.levelLine}</span>
              </span>
            </Tooltip>
          </li>
        ))}
      </ul>
      <h3 className="hz-pause-sub">{t.picksHeading}</h3>
      {view.picks.length === 0 ? (
        <p className="hz-pause-none">{t.noPicks}</p>
      ) : (
        <ul className="hz-pause-chips" data-testid="pause-picks">
          {view.picks.map((chip) => (
            <li key={chip.upgradeDefId} className="hz-tag">
              {chip.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RunTab(props: { readonly view: PauseView }) {
  return (
    <dl className="hz-pause-stats" data-testid="pause-run-so-far">
      {props.view.stats.map((stat) => (
        <div key={stat.id} className="hz-stat" data-testid={`pause-stat-${stat.id}`}>
          <dt>{stat.label}</dt>
          <dd>{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The markup for one step. Pure; no hooks. Every enabled control calls `actions`. */
/** The line that tells a pad player their controller went away (R-33.2); a memo so the view stays hook-free. */
const PadLostNotice = memo(function PadLostNotice({ text }: { readonly text: string }) {
  const lost = useInput((s) => s.padLost);
  return lost ? (
    <p className="hz-help" role="status" data-testid="pause-pad-lost">
      <Hint text={text} />
    </p>
  ) : null;
});

export function PauseMenuView(props: {
  readonly view: PauseView;
  readonly step: PauseStep;
  readonly actions: PauseActions;
  readonly tab?: PauseTab;
  readonly onTab?: (tab: PauseTab) => void;
  readonly settings?: { readonly store: SettingsStore; readonly port: SettingsPort };
  readonly registerFocus?: (element: HTMLButtonElement | null) => void;
}) {
  const { view, step, actions } = props;
  const t = view.strings;
  const tab = props.tab ?? "build";
  const register = (element: HTMLButtonElement | null): void => {
    props.registerFocus?.(element);
  };
  return (
    <div
      className="hz-overlay hz-pause hz-v2"
      lang={view.locale}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-pause-title"
      data-testid="pause-menu"
      data-step={step}
    >
      <style>{PAUSE_CSS}</style>
      <section className="hz-window hz-pause-main">
        <div className="hz-window-bar">
          <h2 id="hz-pause-title" className="hz-window-title" data-testid="pause-title">
            {t.heading}
          </h2>
        </div>
        <div className="hz-window-body">
          <dl className="hz-pause-header" data-testid="pause-header">
            {view.regionName !== null ? (
              <div className="hz-stat">
                <dt>{t.region}</dt>
                <dd data-testid="pause-region">{view.regionName}</dd>
              </div>
            ) : null}
            <div className="hz-stat">
              <dt>{t.time}</dt>
              <dd data-testid="pause-timer">{view.timer}</dd>
            </div>
            {view.seed !== null ? (
              <div className="hz-stat">
                <dt>{t.seed}</dt>
                <dd data-testid="pause-seed">{view.seed}</dd>
              </div>
            ) : null}
          </dl>

          {step === "menu" ? <PadLostNotice text={t.padLost} /> : null}
          {step === "menu" || step === "settings" ? (
            <div className="hz-pause-buttons">
              <button
                type="button"
                className="hz-btn"
                data-variant="primary"
                data-testid="pause-resume"
                ref={step === "menu" ? register : undefined}
                onClick={() => actions.resume()}
              >
                {t.resume} <InputPrompt action="pause" />
              </button>
              {props.settings !== undefined ? (
                <button
                  type="button"
                  className="hz-btn"
                  data-variant="secondary"
                  data-testid="pause-settings"
                  aria-expanded={step === "settings"}
                  onClick={() => actions.openSettings()}
                >
                  {t.settings}
                </button>
              ) : null}
              <button
                type="button"
                className="hz-btn"
                data-variant="danger"
                data-testid="pause-exit"
                onClick={() => actions.askExit()}
              >
                {t.exitRun}
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {step === "settings" && props.settings !== undefined ? (
        <section className="hz-window hz-pause-settings" data-testid="pause-settings-window">
          <div className="hz-window-bar">
            <h2 className="hz-window-title">{t.settings}</h2>
          </div>
          <div className="hz-window-body">
            <SettingsOverlay
              store={props.settings.store}
              port={props.settings.port}
              onBack={() => actions.closeSettings()}
              {...(props.registerFocus === undefined ? {} : { registerBack: props.registerFocus })}
            />
          </div>
        </section>
      ) : null}

      {step !== "settings" ? (
        <section className="hz-window hz-pause-inspector" data-testid="pause-inspector">
          <div className="hz-window-bar" role="tablist" aria-label={t.heading}>
            {(["build", "run"] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`hz-pause-tab-${id}`}
                className="hz-pause-tab"
                aria-selected={tab === id}
                aria-controls="hz-pause-tabpanel"
                data-testid={`pause-tab-${id}`}
                onFocus={() => props.onTab?.(id)}
                onClick={() => props.onTab?.(id)}
              >
                {id === "build" ? t.tabBuild : t.tabRunSoFar}
              </button>
            ))}
          </div>
          <div
            className="hz-window-body"
            role="tabpanel"
            id="hz-pause-tabpanel"
            aria-labelledby={`hz-pause-tab-${tab}`}
          >
            {tab === "build" ? <BuildTab view={view} /> : <RunTab view={view} />}
          </div>
        </section>
      ) : null}

      {step === "confirm" ? (
        <div className="hz-pause-confirm-scrim">
          <Confirm
            title={t.confirmTitle}
            message={t.confirm}
            safeLabel={t.confirmNo}
            confirmLabel={t.confirmYes}
            onSafe={() => actions.cancelExit()}
            onConfirm={() => actions.confirmExit()}
            testId="pause-confirm"
          />
        </div>
      ) : null}
    </div>
  );
}

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), [role='radio']:not(:disabled)";

/** The controls the pad moves between: the confirm dialog while it is open, else the main window. */
function padScope(step: PauseStep): Element | null {
  const root = document.querySelector('[data-testid="pause-menu"]');
  if (root === null) return null;
  return step === "confirm"
    ? root.querySelector('[data-testid="pause-confirm"]')
    : root.querySelector(step === "settings" ? ".hz-pause-settings" : ".hz-pause-main");
}

/** The step the pad handler is acting on; `PAD_FOCUS` reads it, so one object serves every press. */
let padStep: PauseStep = "menu";

/** The focusable controls of the step on screen and the index of the focused one (-1 when none). */
function focusIndex(list: NodeListOf<HTMLElement>): number {
  const active = document.activeElement;
  for (let i = 0; i < list.length; i += 1) if (list[i] === active) return i;
  return -1;
}

/**
 * Pad focus over the DOM: no wrap, and a press with nothing focused in scope lands on the first
 * control. A left or right press on a focused range input steps its value instead (`step`).
 * The only per-press allocation is the DOM's own `querySelectorAll` result.
 */
const PAD_FOCUS: PauseFocus = {
  move(delta) {
    const scope = padScope(padStep);
    if (scope === null) return;
    const list = scope.querySelectorAll<HTMLElement>(FOCUSABLE);
    const at = focusIndex(list);
    const next = at < 0 ? 0 : Math.min(list.length - 1, Math.max(0, at + delta));
    list[next]?.focus();
  },
  activate() {
    const scope = padScope(padStep);
    if (scope === null) return;
    const list = scope.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (focusIndex(list) >= 0) (document.activeElement as HTMLElement).click();
    else list[0]?.focus();
  },
  step(delta) {
    const active = document.activeElement;
    if (!(active instanceof HTMLInputElement) || !active.matches('[type="range"]')) return false;
    const before = active.value;
    if (delta > 0) active.stepUp();
    else active.stepDown();
    if (active.value !== before) {
      // The events a key press on a range sends, so the control's own handlers run and persist.
      active.dispatchEvent(new Event("input", { bubbles: true }));
      active.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return true;
  },
};

/**
 * The menu with its behaviour: focus moves to the first control of each step, `Esc` goes
 * back or resumes, `P` resumes (`08` §8.2, §10.7).
 */
export function PauseMenu(props: {
  readonly projection: UiProjection | null;
  readonly tally?: RunTallySnapshot;
  readonly locale?: Locale;
  readonly settings?: { readonly store: SettingsStore; readonly port: SettingsPort };
}) {
  const bridge = useRunUiBridge();
  const [step, setStep] = useState<PauseStep>("menu");
  const [tab, setTab] = useState<PauseTab>("build");
  const tally = props.tally ?? EMPTY_RUN_TALLY;
  // The language can change from the Settings step, so the locale follows the store live.
  const settingsStore = props.settings?.store;
  const [storeLocale, setStoreLocale] = useState(() => settingsStore?.getState().settings.locale);
  useEffect(
    () => settingsStore?.subscribe((state) => setStoreLocale(state.settings.locale)),
    [settingsStore],
  );
  const locale = storeLocale ?? props.locale ?? "en-US";
  const actions = useMemo(() => createPauseActions(bridge, setStep), [bridge]);
  const view = useMemo(
    () => buildPauseView(props.projection, tally, contentUpgradeCopy, locale),
    [props.projection, tally, locale],
  );
  const focusTarget = useRef<HTMLButtonElement | null>(null);
  const latest = useRef({ step, actions });
  latest.current = { step, actions };

  useEffect(() => {
    focusTarget.current?.focus();
  }, [step]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      handlePauseKey(event, latest.current.step, latest.current.actions);
    };
    document.addEventListener("keydown", onKeyDown);
    // R-33.10: the pad's presses while paused, through the same bindings table the keys read.
    // R-33.17: the bumpers switch the inspector's two tabs.
    const focus: PauseFocus = {
      ...PAD_FOCUS,
      tab: () => setTab((current) => (current === "build" ? "run" : "build")),
    };
    const onButton = (button: number): void => {
      const { step: current, actions: handlers } = latest.current;
      padStep = current;
      handlePausePad(button, current, handlers, focus);
    };
    const stopPad = subscribeMenuPress((buttons) => forEachPress(buttons, onButton));
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      stopPad();
    };
  }, []);

  return (
    <PauseMenuView
      view={view}
      step={step}
      actions={actions}
      tab={tab}
      onTab={setTab}
      {...(props.settings === undefined ? {} : { settings: props.settings })}
      registerFocus={(element) => {
        focusTarget.current = element;
      }}
    />
  );
}

/**
 * The menu wired to the store and the bridge. Renders nothing unless the session is
 * `PAUSED`. `settings` is the store and port the Settings step edits.
 */
export function ConnectedPause(props: {
  readonly settings?: { readonly store: SettingsStore; readonly port: SettingsPort };
  /** The UI locale when no settings store is supplied (UI v2 F9). */
  readonly locale?: Locale;
}) {
  const projection = useRunUiSelector((state) => state.projection);
  const tally = useRunUiSelector(selectTally);
  if (projection === null || projection.phase !== "PAUSED") return null;
  return (
    <PauseMenu
      projection={projection}
      tally={tally}
      {...(props.locale === undefined ? {} : { locale: props.locale })}
      {...(props.settings === undefined ? {} : { settings: props.settings })}
    />
  );
}
