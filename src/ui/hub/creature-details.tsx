/**
 * `ui/hub/creature-details` — the creature details window of Camp and the Collection
 * (`08` §4.2, §5.1, §5.2; UI v2 §5.2). Read-only: a locked creature is fully inspectable, with
 * its requirement text in place of "Unlocked". The passive row of a creature with no passive
 * is the `08` §2.4 label. Also the roster strip of creature chips, a native radio group, so the
 * arrow keys move the selection and Tab enters and leaves it. Chips are 2D; no canvas exists
 * outside the run (`08` §3.2).
 */

import { CreatureChip } from "./collection/creature-chip";
import type { HubStrings } from "./hub-strings";
import type { AbilityRowView, CreatureCardView } from "./hub-view";

function AbilityRow(props: {
  readonly label: string;
  readonly ability: AbilityRowView;
  readonly testId: string;
  readonly cooldownLabel: string;
  readonly cooldown?: string;
}) {
  const { name, element, description } = props.ability;
  return (
    <div className="hz-detail-row" data-testid={props.testId}>
      <span className="hz-detail-label">{props.label}</span>
      <span>
        <strong>{name}</strong>
        {element === "" ? "" : ` · ${element}`}
        {props.cooldown === undefined || props.cooldown === ""
          ? ""
          : ` · ${props.cooldownLabel} ${props.cooldown}`}
        <br />
        {description}
      </span>
    </div>
  );
}

/** The details window of one creature. */
export function CreatureDetails({
  card,
  strings,
}: {
  readonly card: CreatureCardView;
  readonly strings: HubStrings;
}) {
  return (
    <section
      className="hz-panel hz-detail"
      data-testid="creature-detail"
      data-creature={card.id}
      data-locked={card.locked ? "true" : "false"}
      aria-labelledby={`hz-detail-${card.id}`}
    >
      <div className="hz-row">
        <h2 id={`hz-detail-${card.id}`} className="hz-subtitle" data-testid="detail-name">
          {card.name}
        </h2>
        <span className="hz-tag" data-testid="detail-status">
          {card.locked ? `${strings.locked}: ${card.requirement}` : `${strings.unlocked} ✓`}
        </span>
      </div>
      <p className="hz-detail-class" data-testid="detail-class">
        <strong>{card.className}</strong>
        {card.roleLine === "" ? "" : ` — ${card.roleLine}`}
      </p>
      <p className="hz-detail-description" data-testid="detail-description">
        {card.description}
      </p>
      <div className="hz-detail-row" data-testid="detail-stats">
        <span className="hz-detail-label">{strings.maxHealth}</span>
        <span>{card.maxHealth}</span>
        <span className="hz-detail-label">{strings.moveSpeed}</span>
        <span>{card.moveSpeed}</span>
        {card.modifiers.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </div>
      <AbilityRow
        label={strings.startingAbility}
        testId="detail-starting-ability"
        cooldownLabel={strings.cooldown}
        ability={card.startingAbility}
      />
      <AbilityRow
        label={strings.ultimate}
        testId="detail-ultimate"
        cooldownLabel={strings.cooldown}
        ability={card.ultimate}
        cooldown={card.ultimate.cooldown}
      />
      <div className="hz-detail-row" data-testid="detail-passive">
        {card.passive === null ? (
          <span className="hz-detail-label">{strings.passiveNotInPhase}</span>
        ) : (
          <>
            <span className="hz-detail-label">{strings.passive}</span>
            <span>{card.passive}</span>
          </>
        )}
      </div>
    </section>
  );
}

export interface RosterStripProps {
  readonly cards: readonly CreatureCardView[];
  readonly selectedId: string;
  /** The radio group's name; unique per screen. */
  readonly name: string;
  /** The test id prefix of each chip (`roster` on Camp, `collection` on the Collection). */
  readonly prefix: string;
  readonly onSelect: (creatureId: string) => void;
  readonly strings: HubStrings;
  /** Gives the selected chip the screen's initial focus. */
  readonly autofocus?: boolean;
}

/** A row (or grid) of creature chips as a radio group; a locked chip stays selectable to inspect. */
export function RosterStrip({
  cards,
  selectedId,
  name,
  prefix,
  onSelect,
  strings,
  autofocus = false,
}: RosterStripProps) {
  return (
    <div role="radiogroup" aria-label={strings.roster} className="hz-roster">
      {cards.map((entry) => (
        <label
          key={entry.id}
          className="hz-roster-card"
          data-testid={`${prefix}-${entry.id}`}
          data-locked={entry.locked ? "true" : "false"}
          data-selected={entry.id === selectedId ? "true" : "false"}
        >
          <input
            type="radio"
            className="hz-visually-hidden"
            name={name}
            checked={entry.id === selectedId}
            data-autofocus={autofocus && entry.id === selectedId ? "true" : undefined}
            data-testid={`${prefix}-${entry.id}-radio`}
            onChange={() => onSelect(entry.id)}
          />
          <CreatureChip modelId={entry.modelId} locked={entry.locked} />
          <span className="hz-roster-name">
            {entry.locked ? "🔒︎ " : ""}
            {entry.name}
          </span>
        </label>
      ))}
    </div>
  );
}
