/**
 * `ui/overlays/pause/pause-menu` — `PauseMenu` (N10, `08` §8.1). Opens while the session is
 * `PAUSED`. The header shows the region and the frozen timer; the buttons are Resume,
 * Settings and Exit run. Exit run asks to confirm before `bridge.abandonRun()`. The build
 * inspector and the in-pause statistics are rendered disabled and labelled, with no handler
 * (`08` §2.4, D-94).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { UiProjection } from "@/core/contracts";
import { useRunUiBridge, useRunUiSelector } from "../../store";
import type { SettingsPort } from "../../settings";
import type { SettingsStore } from "../../store/settings-store";
import { SettingsOverlay } from "../settings/settings-overlay";
import {
  createPauseActions,
  handlePauseKey,
  type PauseActions,
  type PauseStep,
} from "./pause-actions";
import { PAUSE_CSS } from "./pause-css";
import { PAUSE_STRINGS } from "./pause-strings";
import { buildPauseView, type PauseView } from "./pause-view";

/** The markup for one step. Pure; no hooks. Every enabled control calls `actions`. */
export function PauseMenuView(props: {
  readonly view: PauseView;
  readonly step: PauseStep;
  readonly actions: PauseActions;
  readonly settings?: { readonly store: SettingsStore; readonly port: SettingsPort };
  readonly registerFocus?: (element: HTMLButtonElement | null) => void;
}) {
  const { view, step, actions } = props;
  return (
    <div
      className="hz-overlay hz-pause"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-pause-title"
      data-testid="pause-menu"
      data-step={step}
    >
      <style>{PAUSE_CSS}</style>
      <div className="hz-panel">
        <h2 id="hz-pause-title" className="hz-title" data-testid="pause-title">
          {PAUSE_STRINGS.heading}
        </h2>
        <p className="hz-subtitle" data-testid="pause-header">
          {view.regionName !== null ? (
            <span data-testid="pause-region">
              {PAUSE_STRINGS.region}: {view.regionName}
              {" · "}
            </span>
          ) : null}
          <span data-testid="pause-timer">
            {PAUSE_STRINGS.time}: {view.timer}
          </span>
        </p>

        {step === "menu" ? (
          <>
            <div className="hz-actions hz-pause-buttons">
              <button
                type="button"
                className="hz-btn"
                data-variant="primary"
                data-testid="pause-resume"
                ref={(element) => {
                  props.registerFocus?.(element);
                }}
                onClick={() => actions.resume()}
              >
                {PAUSE_STRINGS.resume}
              </button>
              {props.settings !== undefined ? (
                <button
                  type="button"
                  className="hz-btn"
                  data-variant="secondary"
                  data-testid="pause-settings"
                  onClick={() => actions.openSettings()}
                >
                  {PAUSE_STRINGS.settings}
                </button>
              ) : null}
              <button
                type="button"
                className="hz-btn"
                data-variant="secondary"
                data-testid="pause-exit"
                onClick={() => actions.askExit()}
              >
                {PAUSE_STRINGS.exitRun}
              </button>
            </div>
            <div className="hz-pause-disabled">
              <p
                className="hz-pause-panel"
                aria-disabled="true"
                data-disabled="true"
                data-testid="pause-build-inspector"
              >
                {PAUSE_STRINGS.buildInspector}
              </p>
              <p
                className="hz-pause-panel"
                aria-disabled="true"
                data-disabled="true"
                data-testid="pause-run-statistics"
              >
                {PAUSE_STRINGS.runStatistics}
              </p>
            </div>
          </>
        ) : null}

        {step === "confirm" ? (
          <div role="alertdialog" aria-labelledby="hz-pause-confirm" data-testid="pause-confirm">
            <p id="hz-pause-confirm" className="hz-pause-confirm-text">
              {PAUSE_STRINGS.confirm}
            </p>
            <div className="hz-actions">
              <button
                type="button"
                className="hz-btn"
                data-variant="primary"
                data-testid="pause-confirm-no"
                ref={(element) => {
                  props.registerFocus?.(element);
                }}
                onClick={() => actions.cancelExit()}
              >
                {PAUSE_STRINGS.confirmNo}
              </button>
              <button
                type="button"
                className="hz-btn"
                data-variant="secondary"
                data-testid="pause-confirm-yes"
                onClick={() => actions.confirmExit()}
              >
                {PAUSE_STRINGS.confirmYes}
              </button>
            </div>
          </div>
        ) : null}

        {step === "settings" && props.settings !== undefined ? (
          <SettingsOverlay
            store={props.settings.store}
            port={props.settings.port}
            onBack={() => actions.closeSettings()}
            {...(props.registerFocus === undefined ? {} : { registerBack: props.registerFocus })}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * The menu with its behaviour: focus moves to the first control of each step, `Esc` goes
 * back or resumes, `P` resumes (`08` §8.2, §10.7).
 */
export function PauseMenu(props: {
  readonly projection: UiProjection | null;
  readonly settings?: { readonly store: SettingsStore; readonly port: SettingsPort };
}) {
  const bridge = useRunUiBridge();
  const [step, setStep] = useState<PauseStep>("menu");
  const actions = useMemo(() => createPauseActions(bridge, setStep), [bridge]);
  const view = useMemo(() => buildPauseView(props.projection), [props.projection]);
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
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <PauseMenuView
      view={view}
      step={step}
      actions={actions}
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
}) {
  const projection = useRunUiSelector((state) => state.projection);
  if (projection === null || projection.phase !== "PAUSED") return null;
  return (
    <PauseMenu
      projection={projection}
      {...(props.settings === undefined ? {} : { settings: props.settings })}
    />
  );
}
