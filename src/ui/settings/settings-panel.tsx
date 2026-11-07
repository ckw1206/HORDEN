/**
 * `ui/settings/settings-panel` — the settings control panel (`08` §4.5, §11), one component
 * for `SettingsHub` and `SettingsOverlay`. Working controls call {@link SettingsActions};
 * the five disabled rows carry their full label as visible text and no handler
 * (`08` §2.4). Inside a run the difficulty control is disabled and reads "set at run start"
 * (`08` §11.4). Native inputs give the keyboard behaviour: tab order is document order,
 * arrow keys move within a radio group, space toggles a checkbox (`08` §10, §12).
 */

import { useMemo, type ReactNode } from "react";
import { useStore } from "zustand";
import type { SettingsModel } from "@/core/contracts";
import type { SettingsStore } from "../store/settings-store";
import { SETTINGS_STRINGS } from "./settings-strings";
import {
  CAM_SENSITIVITY_RANGE,
  createSettingsActions,
  DIFFICULTY_CHOICES,
  DISABLED_ROWS,
  UI_SCALE_CHOICES,
  type DisabledRow,
  type SettingsActions,
  type SettingsPort,
} from "./settings-view";

/** The markup and the handlers it wires. Pure; no hooks. */
export interface SettingsPanelViewProps {
  readonly settings: SettingsModel;
  readonly actions: SettingsActions;
  /** True while a run is in progress: difficulty is then read-only. */
  readonly inRun: boolean;
}

/** How each disabled kind draws its control; no handler is bound on any of them. */
const DISABLED_CONTROLS: Record<DisabledRow["kind"], (id: string, testId: string) => ReactNode> = {
  select: (id, testId) => (
    <select id={id} disabled data-testid={testId}>
      <option>Auto</option>
    </select>
  ),
  slider: (id, testId) => (
    <input
      id={id}
      type="range"
      min={0}
      max={100}
      defaultValue={100}
      disabled
      data-testid={testId}
    />
  ),
  toggle: (id, testId) => <input id={id} type="checkbox" disabled data-testid={testId} />,
};

function DisabledControl({ row }: { readonly row: DisabledRow }) {
  const id = `hz-set-${row.id}`;
  return (
    <div className="hz-setting" data-testid={`setting-${row.id}`} data-disabled="true">
      <label htmlFor={id} className="hz-setting-label" data-testid={`setting-${row.id}-label`}>
        {row.label}
      </label>
      {DISABLED_CONTROLS[row.kind](id, `setting-${row.id}-control`)}
    </div>
  );
}

function disabledRow(id: string): DisabledRow {
  const row = DISABLED_ROWS.find((candidate) => candidate.id === id);
  if (row === undefined) throw new Error(`unknown disabled settings row: ${id}`);
  return row;
}

/** Render the panel for a settings value. */
export function SettingsPanelView({ settings, actions, inRun }: SettingsPanelViewProps) {
  return (
    <section
      className="hz-settings"
      aria-labelledby="hz-settings-title"
      data-testid="settings-panel"
    >
      <h2 id="hz-settings-title" className="hz-title">
        {SETTINGS_STRINGS.heading}
      </h2>

      <DisabledControl row={disabledRow("graphics")} />
      <DisabledControl row={disabledRow("master-volume")} />
      <DisabledControl row={disabledRow("music-volume")} />
      <DisabledControl row={disabledRow("sfx-volume")} />

      <div className="hz-setting" data-testid="setting-cam-sensitivity">
        <label htmlFor="hz-set-cam-sensitivity" className="hz-setting-label">
          {SETTINGS_STRINGS.camSensitivity}
        </label>
        <input
          id="hz-set-cam-sensitivity"
          type="range"
          min={CAM_SENSITIVITY_RANGE.min}
          max={CAM_SENSITIVITY_RANGE.max}
          step={CAM_SENSITIVITY_RANGE.step}
          value={settings.camSensitivity}
          data-testid="setting-cam-sensitivity-control"
          onChange={(event) => actions.setCamSensitivity(event.currentTarget.valueAsNumber)}
        />
        <output htmlFor="hz-set-cam-sensitivity">{settings.camSensitivity.toFixed(1)}</output>
      </div>

      <div className="hz-setting" data-testid="setting-invert-y">
        <label htmlFor="hz-set-invert-y" className="hz-setting-label">
          {SETTINGS_STRINGS.invertY}
        </label>
        <input
          id="hz-set-invert-y"
          type="checkbox"
          checked={settings.invertY}
          data-testid="setting-invert-y-control"
          onChange={(event) => actions.setInvertY(event.currentTarget.checked)}
        />
      </div>

      <fieldset className="hz-setting" data-testid="setting-ui-scale">
        <legend className="hz-setting-label">{SETTINGS_STRINGS.uiScale}</legend>
        {UI_SCALE_CHOICES.map((scale) => (
          <label key={scale} className="hz-choice">
            <input
              type="radio"
              name="hz-set-ui-scale"
              checked={settings.uiScale === scale}
              data-testid={`setting-ui-scale-${scale}`}
              onChange={() => actions.setUiScale(scale)}
            />
            {scale}
          </label>
        ))}
      </fieldset>

      <div className="hz-setting" data-testid="setting-screen-shake">
        <label htmlFor="hz-set-screen-shake" className="hz-setting-label">
          {SETTINGS_STRINGS.screenShake}
        </label>
        <input
          id="hz-set-screen-shake"
          type="checkbox"
          checked={settings.screenShake}
          aria-describedby="hz-set-screen-shake-help"
          data-testid="setting-screen-shake-control"
          onChange={(event) => actions.setScreenShake(event.currentTarget.checked)}
        />
        <p id="hz-set-screen-shake-help" className="hz-help">
          {SETTINGS_STRINGS.screenShakeHelp}
        </p>
      </div>

      <DisabledControl row={disabledRow("damage-numbers")} />

      <div className="hz-setting" data-testid="setting-reduced-motion">
        <label htmlFor="hz-set-reduced-motion" className="hz-setting-label">
          {SETTINGS_STRINGS.reducedMotion}
        </label>
        <input
          id="hz-set-reduced-motion"
          type="checkbox"
          checked={settings.reducedMotion}
          aria-describedby="hz-set-reduced-motion-help"
          data-testid="setting-reduced-motion-control"
          onChange={(event) => actions.setReducedMotion(event.currentTarget.checked)}
        />
        <p id="hz-set-reduced-motion-help" className="hz-help">
          {SETTINGS_STRINGS.reducedMotionHelp}
        </p>
      </div>

      <fieldset
        className="hz-setting"
        data-testid="setting-difficulty"
        data-disabled={inRun ? "true" : "false"}
        disabled={inRun}
      >
        <legend className="hz-setting-label">{SETTINGS_STRINGS.difficulty}</legend>
        {DIFFICULTY_CHOICES.map((difficulty) => (
          <label key={difficulty} className="hz-choice">
            <input
              type="radio"
              name="hz-set-difficulty"
              checked={settings.difficulty === difficulty}
              data-testid={`setting-difficulty-${difficulty}`}
              {...(inRun
                ? { readOnly: true }
                : { onChange: () => actions.setDifficulty(difficulty) })}
            />
            {difficulty}
          </label>
        ))}
        <p className="hz-help" data-testid="setting-difficulty-note">
          {inRun ? SETTINGS_STRINGS.difficultyInRun : SETTINGS_STRINGS.difficultyHelp}
        </p>
      </fieldset>
    </section>
  );
}

/** Props of the connected panel. */
export interface SettingsPanelProps {
  readonly store: SettingsStore;
  readonly port: SettingsPort;
  readonly inRun: boolean;
}

/** The panel bound to a settings store and a port. */
export function SettingsPanel({ store, port, inRun }: SettingsPanelProps) {
  const settings = useStore(store, (state) => state.settings);
  const actions = useMemo(() => createSettingsActions(store, port), [store, port]);
  return <SettingsPanelView settings={settings} actions={actions} inRun={inRun} />;
}
