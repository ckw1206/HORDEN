/**
 * `ui/hub/mode-region-select` — `ModeRegionSelect` (N3, `08` §5.3, §5.4). Mode and difficulty
 * are native radio groups. The region row is read-only text shown for Classic only; Survival
 * has no regions (`R-1.12`), so the row is absent. Begin run is disabled, with its reason as
 * visible text and no click handler, until a mode is chosen.
 */

import type { RunMode } from "@/core/content-enums";
import type { RunDifficulty } from "@/core/contracts";
import { DIFFICULTY_CHOICES, HUB_STRINGS, MODE_CHOICES } from "./hub-strings";

export interface ModeRegionSelectViewProps {
  /** The creature chosen on N2, for the summary. */
  readonly creatureName: string;
  readonly mode: RunMode | null;
  readonly difficulty: RunDifficulty;
  /** Region display names in route order. */
  readonly regions: readonly string[];
  readonly onMode: (mode: RunMode) => void;
  readonly onDifficulty: (difficulty: RunDifficulty) => void;
  readonly onBegin: () => void;
  readonly onBack: () => void;
}

export function ModeRegionSelectView({
  creatureName,
  mode,
  difficulty,
  regions,
  onMode,
  onDifficulty,
  onBegin,
  onBack,
}: ModeRegionSelectViewProps) {
  const modeLabel = MODE_CHOICES.find((choice) => choice.id === mode)?.label;
  return (
    <main className="hz-screen hz-mode" data-testid="mode-select" aria-labelledby="hz-mode-title">
      <h1 id="hz-mode-title" className="hz-title" tabIndex={-1}>
        {HUB_STRINGS.modeHeading}
      </h1>
      <fieldset className="hz-setting" data-testid="mode-group">
        <legend className="hz-setting-label">{HUB_STRINGS.mode}</legend>
        {MODE_CHOICES.map((choice, index) => (
          <label key={choice.id} className="hz-choice">
            <input
              type="radio"
              name="hz-mode"
              checked={mode === choice.id}
              data-autofocus={index === 0 ? "true" : undefined}
              data-testid={`mode-${choice.id}`}
              onChange={() => onMode(choice.id)}
            />
            {choice.label}
          </label>
        ))}
      </fieldset>
      <fieldset className="hz-setting" data-testid="difficulty-group">
        <legend className="hz-setting-label">{HUB_STRINGS.difficulty}</legend>
        {DIFFICULTY_CHOICES.map((choice) => (
          <label key={choice} className="hz-choice">
            <input
              type="radio"
              name="hz-difficulty"
              checked={difficulty === choice}
              data-testid={`difficulty-${choice}`}
              onChange={() => onDifficulty(choice)}
            />
            {choice}
          </label>
        ))}
      </fieldset>
      {mode === "classic" ? (
        <section className="hz-panel" data-testid="region-row" aria-label={HUB_STRINGS.regions}>
          <h2 className="hz-subtitle">{HUB_STRINGS.regions}</h2>
          <ol className="hz-regions">
            {regions.map((name) => (
              <li key={name} data-testid="region-name">
                {name}
              </li>
            ))}
          </ol>
          <p className="hz-help">{HUB_STRINGS.regionsHelp}</p>
        </section>
      ) : null}
      <p className="hz-help" data-testid="mode-summary">
        {HUB_STRINGS.summary}: {creatureName} · {modeLabel ?? "—"} · {difficulty}
      </p>
      <div className="hz-row">
        {mode === null ? (
          <>
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              disabled
              data-testid="begin-run"
            >
              {HUB_STRINGS.beginRun}
            </button>
            <span className="hz-help" data-testid="begin-run-reason">
              {HUB_STRINGS.beginRunNeedsMode}
            </span>
          </>
        ) : (
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-testid="begin-run"
            onClick={onBegin}
          >
            {HUB_STRINGS.beginRun}
          </button>
        )}
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="mode-back"
          onClick={onBack}
        >
          {HUB_STRINGS.back}
        </button>
      </div>
    </main>
  );
}
