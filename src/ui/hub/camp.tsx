/**
 * `ui/hub/camp` — `Camp` (N1, `08` §4.1, §5; UI v2 §5.2): the roster strip and the details
 * window of the selected creature above the launch bar. Mode and difficulty are native radio
 * groups (C8 segmented), so `←`/`→` move inside them. The route is read-only text shown for
 * Classic only; Survival has no regions (`R-1.12`), so the row is absent. Begin run is the one
 * primary control and takes initial focus, so `Enter` begins the run; on a locked creature it is
 * disabled, carries the requirement text as its label and has no click handler (`08` §5.4).
 */

import type { RunMode } from "@/core/content-enums";
import type { RunDifficulty } from "@/core/contracts";
import { CreatureChip } from "./collection/creature-chip";
import { CreatureDetails, RosterStrip } from "./creature-details";
import { DEFAULT_LOCALE, type Locale } from "../root/kit";
import { DIFFICULTY_CHOICES, hubStrings, MODE_CHOICES } from "./hub-strings";
import type { CreatureCardView } from "./hub-view";

export interface CampViewProps {
  readonly cards: readonly CreatureCardView[];
  readonly selectedId: string;
  readonly mode: RunMode;
  readonly difficulty: RunDifficulty;
  /** Region display names in route order. */
  readonly regions: readonly string[];
  readonly onSelect: (creatureId: string) => void;
  readonly onMode: (mode: RunMode) => void;
  readonly onDifficulty: (difficulty: RunDifficulty) => void;
  readonly onBegin: () => void;
  /** The settings store's locale; English when absent. */
  readonly locale?: Locale;
}

function Segmented<T extends string>(props: {
  readonly legend: string;
  readonly name: string;
  readonly testId: string;
  readonly options: readonly { readonly id: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}) {
  return (
    <fieldset className="hz-seg" data-testid={props.testId}>
      <legend className="hz-seg-legend">{props.legend}</legend>
      {props.options.map((option) => (
        <label key={option.id} className="hz-seg-option" data-checked={option.id === props.value}>
          <input
            type="radio"
            className="hz-visually-hidden"
            name={props.name}
            checked={option.id === props.value}
            data-testid={`${props.name}-${option.id}`}
            onChange={() => props.onChange(option.id)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

export function CampView({
  cards,
  selectedId,
  mode,
  difficulty,
  regions,
  onSelect,
  onMode,
  onDifficulty,
  onBegin,
  locale = DEFAULT_LOCALE,
}: CampViewProps) {
  const strings = hubStrings(locale);
  const card = cards.find((candidate) => candidate.id === selectedId) ?? cards[0];
  return (
    <main lang={locale} className="hz-tab hz-camp" data-testid="camp" aria-label={strings.tab_camp}>
      <section className="hz-camp-roster">
        <div className="hz-portrait" data-testid="camp-portrait">
          {card === undefined ? null : <CreatureChip modelId={card.modelId} locked={card.locked} />}
        </div>
        <RosterStrip
          cards={cards}
          selectedId={selectedId}
          name="hz-roster"
          prefix="roster"
          onSelect={onSelect}
          strings={strings}
        />
        <p className="hz-help">{strings.rosterHint}</p>
      </section>
      {card === undefined ? null : <CreatureDetails card={card} strings={strings} />}
      <section className="hz-launch" data-testid="launch-bar">
        <Segmented
          legend={strings.mode}
          name="mode"
          testId="mode-group"
          options={MODE_CHOICES.map((id) => ({ id, label: strings[`mode_${id}`] }))}
          value={mode}
          onChange={onMode}
        />
        <Segmented
          legend={strings.difficulty}
          name="difficulty"
          testId="difficulty-group"
          options={DIFFICULTY_CHOICES.map((id) => ({ id, label: strings[`difficulty_${id}`] }))}
          value={difficulty}
          onChange={onDifficulty}
        />
        {mode === "classic" ? (
          <section className="hz-route" data-testid="region-row" aria-label={strings.route}>
            <p className="hz-route-caption">{strings.route}</p>
            <ol className="hz-regions">
              {regions.map((name) => (
                <li key={name} data-testid="region-name">
                  {name}
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {card === undefined || card.locked ? (
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            disabled
            data-testid="begin-run"
          >
            {card === undefined ? strings.beginRun : `🔒︎ ${card.requirement}`}
          </button>
        ) : (
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-autofocus="true"
            data-testid="begin-run"
            onClick={onBegin}
          >
            {strings.beginRun} <kbd className="hz-key">Enter</kbd>
          </button>
        )}
      </section>
    </main>
  );
}
