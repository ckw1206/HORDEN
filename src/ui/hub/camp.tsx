/**
 * `ui/hub/camp` — `Camp` (N1, `08` §4.1, §5; UI v2 §5.2): the roster strip and the details
 * window of the selected creature above the launch bar. Mode and difficulty are native radio
 * groups (C8 segmented), so `←`/`→` move inside them. The route is read-only text shown for
 * Classic only; Survival has no regions (`R-1.12`), so the row is absent. Begin run is the one
 * primary control and takes initial focus, so `Enter` begins the run; on a locked creature it is
 * disabled, carries the requirement text as its label and has no click handler (`08` §5.4).
 * The meadow band behind the launch bar and the window looks are the stylesheet's. The launch bar is two rows (UI v3 §5.2): the map, mode, difficulty, route and Begin run, then
 * the Challenge chip group, which lays an optional modifier set over either mode (`R-1.17`); the
 * chosen challenge's description is shown under it.
 */

import type { RunMode } from "@/core/content-enums";
import type { RunDifficulty } from "@/core/contracts";
import { CharacterPortrait } from "./character-preview";
import { CreatureDetails, RosterStrip } from "./creature-details";
import { DEFAULT_LOCALE, pickLocalized, type Locale } from "../root/kit";
import { DEFAULT_MAP_ID, MAP_DEFS } from "@/content/maps";
import { DIFFICULTY_CHOICES, hubStrings, MODE_CHOICES } from "./hub-strings";
import type { CreatureCardView } from "./hub-view";
import { CHALLENGE_DEFS } from "@/content/challenges";

/** The Challenge group's option id for "no challenge". */
const NO_CHALLENGE_OPTION = "none";

export interface CampViewProps {
  readonly cards: readonly CreatureCardView[];
  readonly selectedId: string;
  readonly mode: RunMode;
  readonly difficulty: RunDifficulty;
  /** `R-1.17` — the selected challenge id; `null` for none. */
  readonly challengeId?: string | null;
  /** Region display names in route order. */
  readonly regions: readonly string[];
  readonly onSelect: (creatureId: string) => void;
  readonly onMode: (mode: RunMode) => void;
  readonly onDifficulty: (difficulty: RunDifficulty) => void;
  readonly onChallenge?: (challengeId: string | null) => void;
  /** `R-26.1` — the selected map id; Verdant Wilds when absent. */
  readonly mapId?: string;
  readonly onMap?: (mapId: string) => void;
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
      <div className="hz-seg-track">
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
      </div>
    </fieldset>
  );
}

/** The Challenge control: the Segmented radiogroup's semantics and keys, drawn as a wrapping chip group (UI v3 §5.2). */
function ChipGroup(props: {
  readonly legend: string;
  readonly name: string;
  readonly testId: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <fieldset className="hz-chips" data-testid={props.testId}>
      <legend className="hz-seg-legend">{props.legend}</legend>
      <div className="hz-chips-track">
        {props.options.map((option) => (
          <label key={option.id} className="hz-chip-opt" data-checked={option.id === props.value}>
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
      </div>
    </fieldset>
  );
}

export function CampView({
  cards,
  selectedId,
  mode,
  difficulty,
  challengeId = null,
  mapId = DEFAULT_MAP_ID,
  regions,
  onSelect,
  onMode,
  onDifficulty,
  onChallenge,
  onMap,
  onBegin,
  locale = DEFAULT_LOCALE,
}: CampViewProps) {
  const strings = hubStrings(locale);
  const card = cards.find((candidate) => candidate.id === selectedId) ?? cards[0];
  const challenge = CHALLENGE_DEFS.find((def) => def.id === challengeId);
  return (
    <main lang={locale} className="hz-tab hz-camp" data-testid="camp" aria-label={strings.tab_camp}>
      <section className="hz-camp-roster">
        <div className="hz-portrait" data-testid="camp-portrait">
          {card === undefined ? null : (
            <CharacterPortrait modelId={card.modelId} locked={card.locked} />
          )}
        </div>
        <RosterStrip
          cards={cards}
          selectedId={selectedId}
          name="hz-roster"
          prefix="roster"
          onSelect={onSelect}
          strings={strings}
        />
        <p className="hz-help hz-roster-hint">
          <kbd className="hz-key">←</kbd>
          <kbd className="hz-key">→</kbd> {strings.rosterHint}
        </p>
      </section>
      {card === undefined ? null : <CreatureDetails card={card} strings={strings} />}
      <section className="hz-launch" data-testid="launch-bar">
        <div className="hz-launch-row">
          {onMap === undefined ? null : (
            <Segmented
              legend={strings.map}
              name="map"
              testId="map-group"
              options={MAP_DEFS.map((def) => ({
                id: def.id,
                label: pickLocalized(locale, def.displayName, def.nameZhHant),
              }))}
              value={mapId}
              onChange={onMap}
            />
          )}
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
        </div>
        {onChallenge === undefined ? null : (
          <div className="hz-launch-row hz-launch-challenge" data-testid="challenge-row">
            <ChipGroup
              legend={`${strings.challenge} · ${strings.challengeHint}`}
              name="challenge"
              testId="challenge-group"
              options={[
                { id: NO_CHALLENGE_OPTION, label: strings.challenge_none },
                ...CHALLENGE_DEFS.map((def) => ({
                  id: def.id,
                  label: pickLocalized(locale, def.displayName, def.nameZhHant),
                })),
              ]}
              value={challenge?.id ?? NO_CHALLENGE_OPTION}
              onChange={(id) => onChallenge(id === NO_CHALLENGE_OPTION ? null : id)}
            />
            {challenge === undefined ? null : (
              <p className="hz-challenge-description" data-testid="challenge-description">
                {pickLocalized(locale, challenge.description, challenge.descriptionZhHant)}
              </p>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
