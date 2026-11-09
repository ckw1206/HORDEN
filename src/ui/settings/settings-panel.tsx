/**
 * `ui/settings/settings-panel` — the settings panel (`08` §4.5, §11; UI v2 §5.3), one
 * component for `SettingsHub` and `SettingsOverlay`. A section list (Controls, Display,
 * Accessibility) picks which rows show; the rows are C9 toggles that always read ON/OFF, a C9
 * slider that shows its value, and C8 segmented choices that ←/→ move through. The `08` §2.4
 * entries sit in one C16 Later shelf, last in focus order, with no handler. Inside a run the
 * difficulty control is disabled and reads "set at run start" (`08` §11.4).
 */

import { useMemo, useState, type KeyboardEvent, type ReactElement } from "react";
import { useStore } from "zustand";
import type { RunDifficulty, SettingsModel, UiScale } from "@/core/contracts";
import { LaterShelf, LocaleMenu, WINDOW_CSS } from "../root/kit";
import { SETTINGS_CSS } from "./settings-css";
import type { SettingsStore } from "../store/settings-store";
import { ControlsList } from "./controls-list";
import { settingsStrings, type SettingsStrings } from "./settings-strings";
import {
  CAM_SENSITIVITY_RANGE,
  createSettingsActions,
  DIFFICULTY_CHOICES,
  LATER_ROWS,
  SETTINGS_SECTIONS,
  stepChoice,
  UI_SCALE_CHOICES,
  type SettingsActions,
  type SettingsPort,
  type SettingsSection,
} from "./settings-view";

const SECTION_KEY: Readonly<Record<SettingsSection, keyof SettingsStrings>> = {
  controls: "sectionControls",
  display: "sectionDisplay",
  accessibility: "sectionAccessibility",
};

/** The markup and the handlers it wires. Pure; no hooks. */
export interface SettingsPanelViewProps {
  readonly settings: SettingsModel;
  readonly actions: SettingsActions;
  /** True while a run is in progress: difficulty is then read-only. */
  readonly inRun: boolean;
  /** The section whose rows show; Controls when omitted. */
  readonly section?: SettingsSection;
  readonly onSection?: (section: SettingsSection) => void;
}

interface ToggleProps {
  readonly id: string;
  readonly label: string;
  readonly value: boolean;
  readonly strings: SettingsStrings;
  readonly onChange: (value: boolean) => void;
  readonly help?: string;
}

/** C9 toggle: a pressed button whose text is always ON or OFF. */
function Toggle({ id, label, value, strings, onChange, help }: ToggleProps) {
  const controlId = `hz-set-${id}`;
  const helpId = `${controlId}-help`;
  return (
    <div className="hz-setting" data-testid={`setting-${id}`}>
      <label htmlFor={controlId} className="hz-setting-label">
        {label}
      </label>
      <button
        id={controlId}
        type="button"
        className="hz-toggle"
        aria-pressed={value}
        aria-describedby={help === undefined ? undefined : helpId}
        data-testid={`setting-${id}-control`}
        onClick={() => onChange(!value)}
      >
        {value ? strings.on : strings.off}
      </button>
      {help === undefined ? null : (
        <p id={helpId} className="hz-help">
          {help}
        </p>
      )}
    </div>
  );
}

interface SegmentedProps<T extends string | number> {
  readonly id: string;
  readonly label: string;
  readonly choices: readonly T[];
  readonly value: T;
  /** `null` renders every option disabled with no handler. */
  readonly onChange: ((value: T) => void) | null;
  readonly note?: string;
  /** The visible text of each choice; the choice itself when absent. */
  readonly labels?: Readonly<Record<string, string>>;
}

/** C8 segmented: radio buttons in one group; ←/→ move the choice. */
function Segmented<T extends string | number>({
  id,
  label,
  choices,
  value,
  onChange,
  note,
  labels,
}: SegmentedProps<T>) {
  const labelId = `hz-set-${id}-label`;
  const onKeyDown =
    onChange === null
      ? undefined
      : (event: KeyboardEvent<HTMLDivElement>) => {
          const next = stepChoice(choices, value, event.key);
          if (next === null) return;
          event.preventDefault();
          if (next !== value) onChange(next);
          const target = event.currentTarget.querySelector<HTMLButtonElement>(
            `[data-choice="${String(next)}"]`,
          );
          target?.focus();
        };
  return (
    <div
      className="hz-setting"
      data-testid={`setting-${id}`}
      data-disabled={onChange === null ? "true" : "false"}
    >
      <span id={labelId} className="hz-setting-label">
        {label}
      </span>
      <div className="hz-seg" role="radiogroup" aria-labelledby={labelId} onKeyDown={onKeyDown}>
        {choices.map((choice) => {
          const checked = choice === value;
          return (
            <button
              key={String(choice)}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              disabled={onChange === null}
              data-choice={String(choice)}
              data-testid={`setting-${id}-${String(choice)}`}
              onClick={onChange === null ? undefined : () => onChange(choice)}
            >
              {labels?.[String(choice)] ?? String(choice)}
            </button>
          );
        })}
      </div>
      {note === undefined ? null : (
        <p className="hz-help" data-testid={`setting-${id}-note`}>
          {note}
        </p>
      )}
    </div>
  );
}

function ControlsRows({ settings, actions, inRun, strings }: RowsProps) {
  return (
    <>
      <div className="hz-setting" data-testid="setting-cam-sensitivity">
        <label htmlFor="hz-set-cam-sensitivity" className="hz-setting-label">
          {strings.camSensitivity}
        </label>
        <input
          id="hz-set-cam-sensitivity"
          className="hz-slider"
          type="range"
          min={CAM_SENSITIVITY_RANGE.min}
          max={CAM_SENSITIVITY_RANGE.max}
          step={CAM_SENSITIVITY_RANGE.step}
          value={settings.camSensitivity}
          data-testid="setting-cam-sensitivity-control"
          onChange={(event) => actions.setCamSensitivity(event.currentTarget.valueAsNumber)}
        />
        <output htmlFor="hz-set-cam-sensitivity" className="hz-slider-value">
          {settings.camSensitivity.toFixed(1)}
        </output>
      </div>
      <Toggle
        id="invert-y"
        label={strings.invertY}
        value={settings.invertY}
        strings={strings}
        onChange={actions.setInvertY}
      />
      <Segmented<RunDifficulty>
        id="difficulty"
        label={strings.difficulty}
        choices={DIFFICULTY_CHOICES}
        value={settings.difficulty}
        onChange={inRun ? null : actions.setDifficulty}
        note={inRun ? strings.difficultyInRun : strings.difficultyHelp}
        labels={{
          Easy: strings.difficultyEasy,
          Normal: strings.difficultyNormal,
          Hard: strings.difficultyHard,
        }}
      />
      <ControlsList locale={settings.locale} />
    </>
  );
}

function DisplayRows({ settings, actions, strings }: RowsProps) {
  return (
    <>
      <div className="hz-setting" data-testid="setting-language">
        <span className="hz-setting-label">{strings.language}</span>
        <LocaleMenu
          locale={settings.locale}
          onChange={actions.setLocale}
          testId="setting-language-control"
        />
        <p className="hz-help">{strings.sessionOnlyHelp}</p>
      </div>
      <Segmented<UiScale>
        id="ui-scale"
        label={strings.uiScale}
        choices={UI_SCALE_CHOICES}
        value={settings.uiScale}
        onChange={actions.setUiScale}
      />
      <Toggle
        id="screen-shake"
        label={strings.screenShake}
        value={settings.screenShake}
        strings={strings}
        onChange={actions.setScreenShake}
        help={strings.screenShakeHelp}
      />
    </>
  );
}

function AccessibilityRows({ settings, actions, strings }: RowsProps) {
  return (
    <>
      <Toggle
        id="reduced-motion"
        label={strings.reducedMotion}
        value={settings.reducedMotion}
        strings={strings}
        onChange={actions.setReducedMotion}
        help={strings.reducedMotionHelp}
      />
      <Toggle
        id="high-contrast-hud"
        label={strings.highContrastHud}
        value={settings.highContrastHud}
        strings={strings}
        onChange={actions.setHighContrastHud}
        help={strings.sessionOnlyHelp}
      />
    </>
  );
}

interface RowsProps {
  readonly settings: SettingsModel;
  readonly actions: SettingsActions;
  readonly inRun: boolean;
  readonly strings: SettingsStrings;
}

const ROWS: Readonly<Record<SettingsSection, (props: RowsProps) => ReactElement>> = {
  controls: ControlsRows,
  display: DisplayRows,
  accessibility: AccessibilityRows,
};

/** Render the panel for a settings value. */
export function SettingsPanelView({
  settings,
  actions,
  inRun,
  section = "controls",
  onSection,
}: SettingsPanelViewProps) {
  const strings = settingsStrings(settings.locale);
  const Rows = ROWS[section];
  return (
    <section
      className="hz-v2 hz-window hz-settings"
      lang={settings.locale}
      aria-labelledby="hz-settings-title"
      data-testid="settings-panel"
    >
      <style>{WINDOW_CSS + SETTINGS_CSS}</style>
      <header className="hz-window-bar">
        <h2 id="hz-settings-title" className="hz-window-title">
          {strings.heading}
        </h2>
      </header>
      <div className="hz-window-body">
        <div className="hz-settings-layout">
          <nav className="hz-settings-nav" aria-label={strings.sections}>
            {SETTINGS_SECTIONS.map((id) => (
              <button
                key={id}
                type="button"
                className="hz-settings-tab"
                aria-current={id === section ? "true" : undefined}
                data-testid={`settings-section-${id}`}
                onClick={onSection === undefined ? undefined : () => onSection(id)}
              >
                {strings[SECTION_KEY[id]]}
              </button>
            ))}
          </nav>
          <div className="hz-settings-rows" data-testid={`settings-rows-${section}`}>
            <Rows settings={settings} actions={actions} inRun={inRun} strings={strings} />
          </div>
        </div>
        <LaterShelf
          items={LATER_ROWS.map((row) => ({
            label: strings[row.key],
            testId: `setting-${row.id}-control`,
          }))}
          locale={settings.locale}
          testId="settings-later"
        />
      </div>
    </section>
  );
}

/** Props of the connected panel. */
export interface SettingsPanelProps {
  readonly store: SettingsStore;
  readonly port: SettingsPort;
  readonly inRun: boolean;
}

/** The panel bound to a settings store and a port; the section is local view state. */
export function SettingsPanel({ store, port, inRun }: SettingsPanelProps) {
  const settings = useStore(store, (state) => state.settings);
  const actions = useMemo(() => createSettingsActions(store, port), [store, port]);
  const [section, setSection] = useState<SettingsSection>("controls");
  return (
    <SettingsPanelView
      settings={settings}
      actions={actions}
      inRun={inRun}
      section={section}
      onSection={setSection}
    />
  );
}
