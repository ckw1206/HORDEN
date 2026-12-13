/**
 * `ui/settings/settings-panel` — the settings panel (`08` §4.5, §11; UI v2 §5.3), one
 * component for `SettingsHub` and `SettingsOverlay`. A section list (Controls, Display,
 * Accessibility) picks which rows show; the rows are C9 toggles that always read ON/OFF, a C9
 * slider that shows its value, and C8 segmented choices that ←/→ move through. Inside a run the
 * difficulty control is disabled and reads "set at run start" (`08` §11.4).
 */

import { useEffect, useMemo, useState, type KeyboardEvent, type ReactElement } from "react";
import { useStore } from "zustand";
import type {
  GraphicsQuality,
  ResetProgressOutcome,
  RunDifficulty,
  SettingsModel,
  UiScale,
} from "@/core/contracts";
import { Confirm, formatNumber, LocaleMenu, Notice } from "../root/kit";
import { subscribeTabStep, useViewportHeight } from "../store";
import type { SettingsStore } from "../store/settings-store";
import {
  CloudRows,
  CloudUnavailableRows,
  privacyHref,
  SettingsCaption,
  termsHref,
} from "./cloud-panel";
import type { CloudPort } from "./cloud-view";
import { ControlsList } from "./controls-list";
import { settingsStrings, type SettingsStrings } from "./settings-strings";
import {
  appliedUiScale,
  CAM_DISTANCE_SCALE_CHOICES,
  CAM_SENSITIVITY_RANGE,
  createSettingsActions,
  DIFFICULTY_CHOICES,
  GRAPHICS_QUALITY_CHOICES,
  SETTINGS_SECTIONS,
  SHAKE_INTENSITY_CHOICES,
  stepChoice,
  UI_SCALE_CHOICES,
  PROGRESS_IDLE,
  progressControls,
  type ProgressControls,
  type ProgressState,
  type ResetProgressFailure,
  type SettingsActions,
  type SettingsPort,
  type SettingsSection,
} from "./settings-view";

const SECTION_KEY: Readonly<Record<SettingsSection, keyof SettingsStrings>> = {
  controls: "sectionControls",
  display: "sectionDisplay",
  look: "sectionLook",
  accessibility: "sectionAccessibility",
  audio: "sectionAudio",
  progress: "sectionProgress",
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
  /** `R-15.14` — the reset control; absent in a run, where the control is disabled with a reason. */
  readonly progress?: ProgressControls;
  /** The viewport's height, for the UI scale the run applies (`08` §11.1); unclamped when omitted. */
  readonly viewportHeight?: number;
  /** The cloud-save port; its rows show in Progress when given (hub only). */
  readonly cloud?: CloudPort | undefined;
}

interface ToggleProps {
  readonly id: string;
  readonly label: string;
  readonly value: boolean;
  readonly strings: SettingsStrings;
  readonly onChange: (value: boolean) => void;
  readonly help?: string;
  /** Marks a value that lives for the session only (`08` Deferred 12). */
  readonly sessionOnly?: boolean;
}

/** The SESSION ONLY tag of a row whose value is not saved (`08` Deferred 12). */
function SessionTag({ id, strings }: { readonly id: string; readonly strings: SettingsStrings }) {
  return (
    <span className="hz-tag" data-kind="status" data-testid={`setting-${id}-session`}>
      {strings.sessionOnly}
    </span>
  );
}

/** C9 toggle: a pressed button whose text is always ON or OFF. */
function Toggle({ id, label, value, strings, onChange, help, sessionOnly }: ToggleProps) {
  const controlId = `hz-set-${id}`;
  const helpId = `${controlId}-help`;
  return (
    <div className="hz-setting" data-testid={`setting-${id}`}>
      <div className="hz-setting-text">
        <label htmlFor={controlId} className="hz-setting-label">
          {label}
        </label>
        {sessionOnly === true ? <SessionTag id={id} strings={strings} /> : null}
        {help === undefined ? null : (
          <p id={helpId} className="hz-help">
            {help}
          </p>
        )}
      </div>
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
  /** Set to tag the row SESSION ONLY. */
  readonly sessionTag?: SettingsStrings;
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
  sessionTag,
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
      <div className="hz-setting-text">
        <span id={labelId} className="hz-setting-label">
          {label}
        </span>
        {sessionTag === undefined ? null : <SessionTag id={id} strings={sessionTag} />}
        {note === undefined ? null : (
          <p className="hz-help" data-testid={`setting-${id}-note`}>
            {note}
          </p>
        )}
      </div>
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
    </div>
  );
}

function ControlsRows({ settings, actions, inRun, strings }: RowsProps) {
  return (
    <>
      <div className="hz-setting" data-testid="setting-cam-sensitivity">
        <div className="hz-setting-text">
          <label htmlFor="hz-set-cam-sensitivity" className="hz-setting-label">
            {strings.camSensitivity}
          </label>
        </div>
        <div className="hz-setting-slider">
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
            {formatNumber(settings.camSensitivity, settings.locale)}
          </output>
        </div>
      </div>
      <Toggle
        id="invert-y"
        label={strings.invertY}
        value={settings.invertY}
        strings={strings}
        onChange={actions.setInvertY}
        sessionOnly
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
      <ControlsList
        locale={settings.locale}
        keys={settings.keyBindings}
        onKeys={actions.setKeyBindings}
      />
    </>
  );
}

function DisplayRows({ settings, actions, strings, viewportHeight }: RowsProps) {
  const applied = appliedUiScale(settings.uiScale, viewportHeight ?? Number.POSITIVE_INFINITY);
  return (
    <>
      <div className="hz-setting" data-testid="setting-language">
        <div className="hz-setting-text">
          <span className="hz-setting-label">{strings.language}</span>
        </div>
        <LocaleMenu
          locale={settings.locale}
          onChange={actions.setLocale}
          testId="setting-language-control"
        />
      </div>
      <Segmented<UiScale>
        id="ui-scale"
        label={strings.uiScale}
        choices={UI_SCALE_CHOICES}
        value={settings.uiScale}
        onChange={actions.setUiScale}
        sessionTag={strings}
        {...(applied === settings.uiScale
          ? {}
          : { note: strings.uiScaleLimited.replace("{scale}", String(applied)) })}
      />
    </>
  );
}

function LookRows({ settings, actions, strings }: RowsProps) {
  return (
    <>
      <Segmented<number>
        id="shake-intensity"
        label={strings.shakeIntensity}
        choices={SHAKE_INTENSITY_CHOICES}
        value={settings.shakeIntensity}
        onChange={actions.setShakeIntensity}
        note={strings.shakeIntensityHelp}
        labels={{ "0": strings.shakeOff, "0.5": strings.shakeLow, "1": strings.shakeNormal }}
      />
      <Segmented<GraphicsQuality>
        id="graphics"
        label={strings.graphics}
        choices={GRAPHICS_QUALITY_CHOICES}
        value={settings.graphicsQuality}
        onChange={actions.setGraphicsQuality}
        note={strings.graphicsHelp}
        labels={{
          auto: strings.graphicsAuto,
          high: strings.graphicsHigh,
          low: strings.graphicsLow,
        }}
      />
      <Toggle
        id="bloom"
        label={strings.bloom}
        value={settings.bloom}
        strings={strings}
        onChange={actions.setBloom}
        help={strings.bloomHelp}
      />
      <Segmented<number>
        id="camera-distance"
        label={strings.cameraDistance}
        choices={CAM_DISTANCE_SCALE_CHOICES}
        value={settings.cameraDistance}
        onChange={actions.setCameraDistance}
        labels={{
          "0.8": strings.cameraClose,
          "1": strings.cameraNormal,
          "1.25": strings.cameraFar,
        }}
      />
      <Toggle
        id="damage-numbers"
        label={strings.damageNumbers}
        value={settings.damageNumbers}
        strings={strings}
        onChange={actions.setDamageNumbers}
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
      />
      <Toggle
        id="threat-markers"
        label={strings.threatMarkers}
        value={settings.threatMarkers}
        strings={strings}
        onChange={actions.setThreatMarkers}
        help={strings.threatMarkersHelp}
      />
      <Toggle
        id="low-health-warning"
        label={strings.lowHealthWarning}
        value={settings.lowHealthWarning}
        strings={strings}
        onChange={actions.setLowHealthWarning}
        help={strings.lowHealthWarningHelp}
      />
    </>
  );
}

interface VolumeRowProps {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}

/** One volume slider: a position in `[0, 1]`, shown as a percentage (`R-31.2`). */
function VolumeRow({ id, label, value, onChange }: VolumeRowProps) {
  const controlId = `hz-set-${id}`;
  return (
    <div className="hz-setting" data-testid={`setting-${id}`}>
      <div className="hz-setting-text">
        <label htmlFor={controlId} className="hz-setting-label">
          {label}
        </label>
      </div>
      <div className="hz-setting-slider">
        <input
          id={controlId}
          className="hz-slider"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={value}
          data-testid={`setting-${id}-control`}
          onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        />
        <output htmlFor={controlId} className="hz-slider-value">
          {`${Math.round(value * 100)}%`}
        </output>
      </div>
    </div>
  );
}

function AudioRows({ settings, actions, strings }: RowsProps) {
  return (
    <>
      <VolumeRow
        id="master-volume"
        label={strings.masterVolume}
        value={settings.masterVolume}
        onChange={actions.setMasterVolume}
      />
      <VolumeRow
        id="music-volume"
        label={strings.musicVolume}
        value={settings.musicVolume}
        onChange={actions.setMusicVolume}
      />
      <VolumeRow
        id="sfx-volume"
        label={strings.sfxVolume}
        value={settings.sfxVolume}
        onChange={actions.setSfxVolume}
      />
      <Toggle
        id="audio-muted"
        label={strings.audioMuted}
        value={settings.audioMuted}
        strings={strings}
        onChange={actions.setAudioMuted}
        help={strings.audioHelp}
      />
    </>
  );
}

interface RowsProps {
  readonly settings: SettingsModel;
  readonly actions: SettingsActions;
  readonly inRun: boolean;
  readonly strings: SettingsStrings;
  readonly progress?: ProgressControls | undefined;
  readonly viewportHeight?: number | undefined;
  readonly cloud?: CloudPort | undefined;
}

/** `R-15.14` — the line a failed or refused reset shows; each says that nothing was erased. */
const FAILURE_KEY: Readonly<Record<ResetProgressFailure, keyof SettingsStrings>> = {
  RUN_LIVE: "resetProgressInRun",
  SAVE_UNWRITABLE: "resetUnwritable",
  WRITE_FAILED: "resetFailed",
};

/** `R-15.14` — the reset button and its confirm; the safe choice holds focus when it opens. */
function ProgressRows({ strings, progress, cloud, settings }: RowsProps) {
  const helpId = "hz-set-reset-progress-help";
  const help =
    progress === undefined
      ? strings.resetProgressInRun
      : progress.unwritable
        ? strings.resetUnwritable
        : strings.resetProgressHelp;
  return (
    <>
      <div className="hz-setting" data-testid="setting-reset-progress">
        <div className="hz-setting-text">
          <span className="hz-setting-label">{strings.resetProgress}</span>
          <p className="hz-help" id={helpId} data-testid="setting-reset-progress-help">
            {help}
          </p>
        </div>
        <button
          type="button"
          className="hz-btn"
          data-variant="danger"
          data-testid="setting-reset-progress-control"
          aria-describedby={helpId}
          disabled={progress === undefined || progress.unwritable || progress.pending}
          onClick={progress?.ask}
        >
          {strings.resetProgress}
        </button>
      </div>
      {progress === undefined || progress.failure === null ? null : (
        <Notice
          text={strings[FAILURE_KEY[progress.failure]]}
          tone="warning"
          testId="reset-progress-failed"
        />
      )}
      {progress?.confirming === true ? (
        <Confirm
          testId="reset-progress-confirm"
          title={strings.resetConfirmTitle}
          message={strings.resetConfirmMessage}
          safeLabel={strings.resetCancel}
          confirmLabel={strings.resetConfirm}
          onSafe={progress.cancel}
          onConfirm={progress.confirm}
        />
      ) : null}
      {cloud === undefined ? (
        // Hub only: in a run `progress` is absent and the section stays as it was.
        progress === undefined ? null : (
          <CloudUnavailableRows locale={settings.locale} />
        )
      ) : (
        <CloudRows
          port={cloud}
          locale={settings.locale}
          privacyUrl={privacyHref(import.meta.env.BASE_URL)}
          termsUrl={termsHref(import.meta.env.BASE_URL)}
        />
      )}
    </>
  );
}

const ROWS: Readonly<Record<SettingsSection, (props: RowsProps) => ReactElement>> = {
  controls: ControlsRows,
  display: DisplayRows,
  look: LookRows,
  accessibility: AccessibilityRows,
  audio: AudioRows,
  progress: ProgressRows,
};

/** Render the panel for a settings value. */
export function SettingsPanelView({
  settings,
  actions,
  inRun,
  section = "controls",
  onSection,
  progress,
  viewportHeight,
  cloud,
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
      <header className="hz-window-bar">
        <h2 id="hz-settings-title" className="hz-window-title">
          {strings.heading}
        </h2>
        <span className="hz-settings-caption" data-testid="settings-caption">
          {cloud === undefined ? (
            strings.caption
          ) : (
            <SettingsCaption port={cloud} locale={settings.locale} fallback={strings.caption} />
          )}
        </span>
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
            <h3 className="hz-settings-group">{strings[SECTION_KEY[section]]}</h3>
            <Rows
              settings={settings}
              actions={actions}
              inRun={inRun}
              strings={strings}
              progress={progress}
              cloud={cloud}
              viewportHeight={viewportHeight}
            />
          </div>
        </div>
        <p className="hz-settings-credits" data-testid="settings-credits">
          {strings.iconCredits}
        </p>
      </div>
    </section>
  );
}

/**
 * R-33.17: in a run's pause the bumpers switch the sections, wrapping; in the hub they switch
 * the hub's own tabs, the outer strip, as Q and E do, so nothing subscribes. Returns the
 * unsubscribe, or `undefined` outside a run.
 */
export function subscribeSectionStep(
  inRun: boolean,
  setSection: (next: (current: SettingsSection) => SettingsSection) => void,
): (() => void) | undefined {
  if (!inRun) return undefined;
  return subscribeTabStep((step) =>
    setSection((current) => {
      const n = SETTINGS_SECTIONS.length;
      return SETTINGS_SECTIONS[(SETTINGS_SECTIONS.indexOf(current) + step + n) % n]!;
    }),
  );
}

/** Props of the connected panel. */
export interface SettingsPanelProps {
  readonly store: SettingsStore;
  readonly port: SettingsPort;
  readonly inRun: boolean;
  /** `R-15.14` — erase all progress; given only outside a run (the hub's Settings tab). */
  readonly onResetProgress?: () => Promise<ResetProgressOutcome>;
  /** `R-15.14` — the profile is unwritable this session, so the reset is disabled with a reason. */
  readonly resetUnwritable?: boolean;
  /** The cloud-save port, when cloud save is configured. */
  readonly cloud?: CloudPort | undefined;
}

/** The panel bound to a settings store and a port; the section and the reset dialog are local view state. */
export function SettingsPanel({
  store,
  port,
  inRun,
  onResetProgress,
  resetUnwritable = false,
  cloud,
}: SettingsPanelProps) {
  const settings = useStore(store, (state) => state.settings);
  const actions = useMemo(() => createSettingsActions(store, port), [store, port]);
  const [section, setSection] = useState<SettingsSection>("controls");
  const [progressState, setProgressState] = useState<ProgressState>(PROGRESS_IDLE);
  const progress = progressControls(
    { inRun, unwritable: resetUnwritable, reset: onResetProgress },
    progressState,
    (patch) => setProgressState((current) => ({ ...current, ...patch })),
  );
  useEffect(() => subscribeSectionStep(inRun, setSection), [inRun]);
  const viewportHeight = useViewportHeight();
  return (
    <SettingsPanelView
      settings={settings}
      actions={actions}
      inRun={inRun}
      viewportHeight={viewportHeight}
      section={section}
      onSection={setSection}
      cloud={cloud}
      {...(progress === undefined ? {} : { progress })}
    />
  );
}
