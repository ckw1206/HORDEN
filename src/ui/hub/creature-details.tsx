/**
 * `ui/hub/creature-details` — the creature details window of Camp and the Collection
 * (`08` §4.2, §5.1, §5.2; UI v3 §5.2): a sand title strip with the name, the class tag and the
 * unlock state, the two stat bars, the class's attack range (`R-20.13`), and a 2x2 grid of icon tiles (basic attack, ultimate, dash,
 * weapon). Read-only: a locked creature is fully inspectable, with its requirement text in
 * place of "Unlocked". The passive row of a creature with no passive is the `08` §2.4 label. Also the roster strip of creature chips, a native radio group, so the
 * arrow keys move the selection and Tab enters and leaves it. Chips are 2D; no canvas exists
 * outside the run (`08` §3.2).
 */

import type { ReactNode } from "react";
import { fill, GameIcon, Glyph } from "../root/kit";
import { CreatureChip } from "./collection/creature-chip";
import type { HubStrings } from "./hub-strings";
import type { AbilityRowView, CreatureCardView } from "./hub-view";

/** One stat row: the label, a bar whose length is the creature's share of the roster's best, and the value. */
function StatRow(props: {
  readonly label: string;
  readonly value: string;
  readonly ratio: number;
  readonly testId: string;
}) {
  return (
    <div className="hz-detail-stat" data-testid={props.testId}>
      <span className="hz-detail-label">{props.label}</span>
      <div className="hz-bar" aria-hidden="true">
        <i style={{ width: `${Math.round(props.ratio * 100)}%` }} />
      </div>
      <span className="hz-detail-stat-value">{props.value}</span>
    </div>
  );
}

/** One tile of the 2x2 grid: an icon in a slot, the label and the name (and element or cooldown when known). */
function AbilityTile(props: {
  readonly label: string;
  readonly name: string;
  readonly testId: string;
  readonly icon: ReactNode;
  readonly sub?: string;
  readonly title?: string;
  readonly featured?: boolean;
}) {
  return (
    <div className="hz-ability-tile" data-testid={props.testId} title={props.title}>
      <div className="hz-slot" data-featured={props.featured === true ? "true" : undefined}>
        {props.icon}
      </div>
      <span className="hz-ability-text">
        <span className="hz-detail-label">{props.label}</span>
        <strong className="hz-ability-name">{props.name}</strong>
        {props.sub === undefined || props.sub === "" ? null : (
          <span className="hz-ability-sub">{props.sub}</span>
        )}
      </span>
    </div>
  );
}

function abilitySub(ability: AbilityRowView, cooldownLabel: string, cooldown?: string): string {
  const parts = [ability.element];
  if (cooldown !== undefined && cooldown !== "") parts.push(`${cooldownLabel} ${cooldown}`);
  return parts.filter((part) => part !== "").join(" · ");
}

/**
 * The details window of one creature. `readOnly` adds the Collection's read-only mark to the
 * title strip (`08` §4.2).
 */
export function CreatureDetails({
  card,
  strings,
  readOnly = false,
}: {
  readonly card: CreatureCardView;
  readonly strings: HubStrings;
  readonly readOnly?: boolean;
}) {
  return (
    <section
      className="hz-window hz-detail"
      data-testid="creature-detail"
      data-creature={card.id}
      data-locked={card.locked ? "true" : "false"}
      aria-labelledby={`hz-detail-${card.id}`}
    >
      <header className="hz-window-bar">
        <h2 id={`hz-detail-${card.id}`} className="hz-detail-name" data-testid="detail-name">
          {card.name}
        </h2>
        <span className="hz-tag" data-kind="category" data-testid="detail-class-tag">
          {card.className}
        </span>
        <span
          className="hz-tag"
          data-state={card.locked ? "locked" : "unlocked"}
          data-testid="detail-status"
        >
          {card.locked ? `${strings.locked}: ${card.requirement}` : `${strings.unlocked} ✓`}
        </span>
        {readOnly ? (
          <span className="hz-detail-readonly" data-testid="collection-readonly">
            {strings.readOnlyCaption}
          </span>
        ) : null}
      </header>
      <div className="hz-window-body">
        <p className="hz-detail-class" data-testid="detail-class">
          <strong>{card.className}</strong>
          {card.roleLine === "" ? "" : ` — ${card.roleLine}`}
        </p>
        <p className="hz-detail-description" data-testid="detail-description">
          {card.description}
        </p>
        <div className="hz-stats" data-testid="detail-stats">
          <StatRow
            label={strings.maxHealth}
            value={card.maxHealth}
            ratio={card.maxHealthRatio}
            testId="detail-max-health"
          />
          <StatRow
            label={strings.moveSpeed}
            value={card.moveSpeed}
            ratio={card.moveSpeedRatio}
            testId="detail-move-speed"
          />
        </div>
        {card.attackRangeM === null ? null : (
          <p className="hz-detail-class" data-testid="detail-attack-range">
            {fill(strings.attackRange, { m: card.attackRangeM })}
          </p>
        )}
        <div className="hz-ability-grid">
          <AbilityTile
            label={strings.basicAttack}
            name={card.startingAbility.name}
            testId="detail-starting-ability"
            sub={abilitySub(card.startingAbility, strings.cooldown)}
            title={card.startingAbility.description}
            icon={
              <GameIcon
                iconId={card.startingAbility.iconId}
                name={card.startingAbility.name}
                size={33}
              />
            }
          />
          <AbilityTile
            label={strings.ultimate}
            name={card.ultimate.name}
            testId="detail-ultimate"
            sub={abilitySub(card.ultimate, strings.cooldown, card.ultimate.cooldown)}
            title={card.ultimate.description}
            featured
            icon={<GameIcon iconId={card.ultimate.iconId} name={card.ultimate.name} size={33} />}
          />
          {card.dashStyle === null ? null : (
            <AbilityTile
              label={strings[`dash_${card.dashStyle}`]}
              name={strings[`dash_${card.dashStyle}`]}
              testId="detail-dash"
              icon={<span className="hz-dash-mark" aria-hidden="true" />}
            />
          )}
          {card.weaponType === null ? null : (
            <AbilityTile
              label={strings.weapon}
              name={strings[`weapon_${card.weaponType}`]}
              testId="detail-weapon"
              icon={<GameIcon iconId="gear_weapon" name={strings.weapon} size={33} />}
            />
          )}
        </div>
        <div className="hz-detail-passive" data-testid="detail-passive">
          {card.passive === null ? (
            <span className="hz-detail-label">{strings.passiveNotInPhase}</span>
          ) : (
            <>
              <span className="hz-detail-label">{strings.passive}</span>
              <span>{card.passive}</span>
            </>
          )}
        </div>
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
          title={entry.locked ? `${strings.locked}: ${entry.requirement}` : undefined}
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
          {entry.locked ? (
            <span className="hz-roster-lock">
              <Glyph name="lock" size={16} label={strings.locked} />
            </span>
          ) : null}
          <CreatureChip modelId={entry.modelId} locked={entry.locked} />
          <span className="hz-roster-name">{entry.name}</span>
          <span className="hz-tag" data-kind="category">
            {entry.className}
          </span>
        </label>
      ))}
    </div>
  );
}
