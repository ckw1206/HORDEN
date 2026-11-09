/**
 * `ui/hub/character-select` — `CharacterSelect` (N2, `08` §5). The roster is a native radio
 * group, so arrow keys move the highlight and Tab enters and leaves it. A locked creature is
 * fully inspectable (`08` §5.2): its banner shows the requirement, and Select is disabled,
 * carries the requirement as its label and has no click handler. The preview is a 2D chip;
 * no 3D canvas exists outside the run (`08` §3.2). The passive row of a creature with no
 * passive is the `08` §2.4 label.
 */

import { HUB_STRINGS } from "./hub-strings";
import type { CreatureCardView } from "./hub-view";

export interface CharacterSelectViewProps {
  readonly cards: readonly CreatureCardView[];
  readonly highlightedId: string;
  readonly onHighlight: (creatureId: string) => void;
  readonly onSelect: () => void;
  readonly onBack: () => void;
}

function AbilityRow(props: {
  readonly label: string;
  readonly name: string;
  readonly element: string;
  readonly description: string;
  readonly testId: string;
  readonly extra?: string;
}) {
  return (
    <div className="hz-detail-row" data-testid={props.testId}>
      <span className="hz-detail-label">{props.label}</span>
      <span>
        <strong>{props.name}</strong>
        {props.element === "" ? "" : ` · ${props.element}`}
        {props.extra === undefined || props.extra === ""
          ? ""
          : ` · ${HUB_STRINGS.cooldown} ${props.extra}`}
        <br />
        {props.description}
      </span>
    </div>
  );
}

export function CharacterSelectView({
  cards,
  highlightedId,
  onHighlight,
  onSelect,
  onBack,
}: CharacterSelectViewProps) {
  const card = cards.find((candidate) => candidate.id === highlightedId) ?? cards[0];
  return (
    <main
      className="hz-screen hz-select"
      data-testid="character-select"
      aria-labelledby="hz-select-title"
    >
      <h1 id="hz-select-title" className="hz-title" tabIndex={-1}>
        {HUB_STRINGS.characterHeading}
      </h1>
      <div role="radiogroup" aria-label={HUB_STRINGS.roster} className="hz-roster">
        {cards.map((entry) => (
          <label
            key={entry.id}
            className="hz-roster-card"
            data-testid={`roster-${entry.id}`}
            data-locked={entry.locked ? "true" : "false"}
            data-highlighted={entry.id === highlightedId ? "true" : "false"}
          >
            <input
              type="radio"
              name="hz-roster"
              checked={entry.id === highlightedId}
              data-autofocus={entry.id === highlightedId ? "true" : undefined}
              data-testid={`roster-${entry.id}-radio`}
              onChange={() => onHighlight(entry.id)}
            />
            <span className="hz-chip-art" aria-hidden="true">
              {entry.name.slice(0, 1)}
            </span>
            <span>
              <strong>{entry.name}</strong>
              <br />
              {entry.locked ? HUB_STRINGS.locked : HUB_STRINGS.unlocked}
            </span>
          </label>
        ))}
      </div>
      {card === undefined ? null : (
        <section
          className="hz-panel hz-detail"
          data-testid="creature-detail"
          data-creature={card.id}
          data-locked={card.locked ? "true" : "false"}
        >
          <h2 className="hz-subtitle" data-testid="detail-name">
            {card.name}
          </h2>
          <p data-testid="detail-description">{card.description}</p>
          {card.locked ? (
            <p className="hz-banner" role="status" data-testid="locked-banner">
              {HUB_STRINGS.locked}: {card.requirement}
            </p>
          ) : (
            <p className="hz-help" data-testid="unlocked-status">
              {HUB_STRINGS.unlockStatus}: {HUB_STRINGS.unlocked}
            </p>
          )}
          <div className="hz-detail-row" data-testid="detail-stats">
            <span className="hz-detail-label">{HUB_STRINGS.maxHealth}</span>
            <span>{card.maxHealth}</span>
            <span className="hz-detail-label">{HUB_STRINGS.moveSpeed}</span>
            <span>{card.moveSpeed}</span>
            {card.modifiers.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
          <AbilityRow
            label={HUB_STRINGS.startingAbility}
            testId="detail-starting-ability"
            {...card.startingAbility}
          />
          <div className="hz-detail-row" data-testid="detail-passive">
            {card.passive === HUB_STRINGS.passiveNotInPhase ? (
              <span className="hz-detail-label">{card.passive}</span>
            ) : (
              <>
                <span className="hz-detail-label">{HUB_STRINGS.passive}</span>
                <span>{card.passive}</span>
              </>
            )}
          </div>
          <AbilityRow
            label={HUB_STRINGS.ultimate}
            testId="detail-ultimate"
            name={card.ultimate.name}
            element={card.ultimate.element}
            description={card.ultimate.description}
            extra={card.ultimate.cooldown}
          />
        </section>
      )}
      <div className="hz-row">
        {card === undefined || card.locked ? (
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            disabled
            data-testid="select"
          >
            {card === undefined
              ? HUB_STRINGS.select
              : `${HUB_STRINGS.select} — ${card.requirement}`}
          </button>
        ) : (
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-testid="select"
            onClick={onSelect}
          >
            {HUB_STRINGS.select}
          </button>
        )}
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="select-back"
          onClick={onBack}
        >
          {HUB_STRINGS.back}
        </button>
      </div>
    </main>
  );
}
