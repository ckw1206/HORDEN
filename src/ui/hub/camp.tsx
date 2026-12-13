/**
 * `ui/hub/camp` — `Camp` (N1, `08` §4.1, §5), laid out as the design system's CampScreen: one
 * band of roster cards, the large preview of the selected creature and its details, above one
 * run-setup panel with map, mode, difficulty, challenge, a read-back summary and Begin run. The
 * preview's two round buttons step through the roster, as `←`/`→` do. Map, mode and difficulty
 * are native radio groups (C8 segmented), so the arrows move inside them. The route is read-only
 * text shown for Classic only; Survival has no regions (`R-1.12`), so it is absent. Begin run is
 * the one primary control and takes initial focus, so `Enter` begins the run; on a locked
 * creature it is disabled, carries the requirement text as its label and has no click handler
 * (`08` §5.4). The Challenge chip group lays an optional modifier set over either mode
 * (`R-1.17`); the chosen challenge's description is shown under it.
 */

import type { RunMode } from "@/core/content-enums";
import type { RunDifficulty } from "@/core/contracts";
import { CharacterPortrait } from "./character-preview";
import { CreatureDetails, RosterStrip } from "./creature-details";
import { heroEmblemSrc } from "./hero-art";
import { DEFAULT_LOCALE, Hint, InputPrompt, pickLocalized, type Locale } from "../root/kit";
import { DEFAULT_MAP_ID, MAP_DEFS } from "@/content/maps";
import { DIFFICULTY_CHOICES, hubStrings, MODE_CHOICES } from "./hub-strings";
import {
  CoopButton,
  SocialButton,
  type ChatPort,
  type CoopPort,
  type SocialPort,
} from "../settings";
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
  /** The "Play together" lobby; the button shows only when the backend offers one. */
  readonly coop?: CoopPort | undefined;
  /** The Friends window; the button shows only when the backend offers it. */
  readonly social?: SocialPort | undefined;
  /** Lobby chat, shown inside the Play together window. */
  readonly chat?: ChatPort | undefined;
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
  coop,
  social,
  chat,
  locale = DEFAULT_LOCALE,
}: CampViewProps) {
  const strings = hubStrings(locale);
  const card = cards.find((candidate) => candidate.id === selectedId) ?? cards[0];
  const challenge = CHALLENGE_DEFS.find((def) => def.id === challengeId);
  const challengeName =
    challenge === undefined
      ? null
      : pickLocalized(locale, challenge.displayName, challenge.nameZhHant);
  const map = MAP_DEFS.find((def) => def.id === mapId);
  const summary = [
    map === undefined ? null : pickLocalized(locale, map.displayName, map.nameZhHant),
    strings[`mode_${mode}`],
    // R-23.38: a challenge that forces a difficulty plays at it, whatever the setting holds.
    strings[`difficulty_${challenge?.forcedDifficulty ?? difficulty}`],
    challengeName,
  ].filter((part): part is string => part !== null);
  const step = (by: -1 | 1): void => {
    const index = cards.findIndex((candidate) => candidate.id === card?.id);
    const next = cards[(index + by + cards.length) % cards.length];
    if (next !== undefined) onSelect(next.id);
  };
  return (
    <main lang={locale} className="hz-tab hz-camp" data-testid="camp" aria-label={strings.tab_camp}>
      <section className="hz-camp-roster hz-camp-panel" data-testid="camp-roster">
        <header className="hz-camp-panel-head">
          <h2>{strings.heroes}</h2>
          <span className="hz-camp-panel-count" data-testid="roster-count">
            {cards.filter((entry) => !entry.locked).length} / {cards.length}
          </span>
        </header>
        <RosterStrip
          cards={cards}
          selectedId={selectedId}
          name="hz-roster"
          prefix="roster"
          onSelect={onSelect}
          strings={strings}
        />
        <p className="hz-help hz-roster-hint">
          <Hint text={strings.rosterHint} />
        </p>
      </section>
      <section className="hz-stage" aria-label={strings.portrait} data-testid="camp-stage">
        <svg
          className="hz-stage-ridge"
          data-far="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            vectorEffect="non-scaling-stroke"
            d="M0 60 L14 30 L27 58 L41 18 L55 52 L69 26 L82 56 L100 34 L100 100 L0 100 Z"
          />
        </svg>
        <svg
          className="hz-stage-ridge"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            vectorEffect="non-scaling-stroke"
            d="M0 72 L9 44 L19 64 L31 22 L46 60 L58 34 L71 62 L84 28 L100 58 L100 100 L0 100 Z"
          />
        </svg>
        <span className="hz-stage-ground" aria-hidden="true" />
        <span className="hz-stage-disc" data-testid="camp-stage-disc" aria-hidden="true" />
        <div className="hz-portrait" data-testid="camp-portrait">
          {card === undefined ? null : (
            <CharacterPortrait modelId={card.modelId} locked={card.locked} />
          )}
        </div>
        {card === undefined ? null : (
          <div className="hz-stage-plate" data-testid="camp-stage-plate">
            {heroEmblemSrc(card.classId) === null ? null : (
              <img src={heroEmblemSrc(card.classId) ?? undefined} alt="" draggable={false} />
            )}
            <b>{card.name}</b>
            <small>{card.className}</small>
          </div>
        )}
        <div className="hz-stage-ctrl">
          <button
            type="button"
            className="hz-round-btn"
            aria-label={strings.prevCreature}
            data-testid="camp-prev"
            onClick={() => step(-1)}
          >
            ‹
          </button>
          <button
            type="button"
            className="hz-round-btn"
            aria-label={strings.nextCreature}
            data-testid="camp-next"
            onClick={() => step(1)}
          >
            ›
          </button>
        </div>
      </section>
      {card === undefined ? null : <CreatureDetails card={card} strings={strings} />}
      <section className="hz-launch" data-testid="launch-bar" aria-label={strings.runSetup}>
        <div className="hz-launch-fields">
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
          {onChallenge === undefined ? null : (
            <div className="hz-launch-challenge" data-testid="challenge-row">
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
        </div>
        <div className="hz-launch-go">
          <dl className="hz-summary" data-testid="run-summary">
            <dt>{strings.summary}</dt>
            <dd>
              {summary.map((part) => (
                <span key={part}>{part}</span>
              ))}
            </dd>
          </dl>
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
              <span className="hz-start-label">{strings.beginRun}</span>
              <InputPrompt action="confirm" />
            </button>
          )}
          {coop === undefined ? null : <CoopButton port={coop} locale={locale} chat={chat} />}
          {social === undefined ? null : <SocialButton port={social} locale={locale} />}
        </div>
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
      </section>
    </main>
  );
}
