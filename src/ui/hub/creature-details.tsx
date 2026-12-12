/**
 * `ui/hub/creature-details` — the creature details window of Camp and the Collection
 * (`08` §4.2, §5.1, §5.2; UI v3 §5.2): a sand title strip with the name, the class tag and the
 * unlock state, then two columns: the two stats and the class's attack range (`R-20.13`), and the icon
 * rows of the basic attack, ultimate, dash and weapon. Read-only: a locked creature is fully inspectable, with its requirement text in
 * place of "Unlocked". The passive row of a creature with no passive is the `08` §2.4 label. Also the roster strip of creature chips, a native radio group, so the
 * arrow keys move the selection and Tab enters and leaves it. Chips are 2D; no canvas exists
 * outside the run (`08` §3.2).
 */

import type { CSSProperties, ReactNode } from "react";
import { fill, GameIcon, Glyph, SkillIconImg, skillIconSrc } from "../root/kit";
import { CreatureChip } from "./collection/creature-chip";
import { heroEmblemSrc, heroFrameColor, heroPortraitSrc } from "./hero-art";
import type { HubStrings } from "./hub-strings";
import type { AbilityRowView, CreatureCardView } from "./hub-view";

/** One stat row: the label and the value. */
function StatRow(props: {
  readonly label: string;
  readonly value: string;
  readonly testId: string;
}) {
  return (
    <div className="hz-detail-stat" data-testid={props.testId}>
      <span className="hz-detail-label">{props.label}</span>
      <span className="hz-detail-stat-value">{props.value}</span>
    </div>
  );
}

/** One ability row: an icon in a slot, the label and the name (and element or cooldown when known). */
function AbilityTile(props: {
  readonly label: string;
  readonly name: string;
  readonly testId: string;
  readonly icon: ReactNode;
  readonly sub?: string;
  readonly title?: string;
  readonly featured?: boolean;
  /** The icon is a v2 full-colour card: the slot is a navy well it fills. */
  readonly card?: boolean;
}) {
  return (
    <div className="hz-ability-tile" data-testid={props.testId} title={props.title}>
      <div
        className="hz-slot"
        data-featured={props.featured === true ? "true" : undefined}
        data-icon={props.card === true ? "card" : undefined}
      >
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

/** An ability's icon: the v2 card when it has one, else its game-icon in ink. */
function abilityIcon(ability: AbilityRowView): ReactNode {
  const src = skillIconSrc(ability.iconId);
  return src === null ? (
    <GameIcon iconId={ability.iconId} name={ability.name} size={33} />
  ) : (
    <SkillIconImg src={src} />
  );
}

/** The hub string of a stat modifier's key; the key itself for a stat the catalog has no label for. */
function traitLabel(strings: HubStrings, stat: string): string {
  const key = `stat_${stat}` as keyof HubStrings;
  return key in strings ? strings[key] : stat;
}

/** `+25%` or `−35%` (a true minus sign); zero reads `0%`. */
function signedPercent(percent: number): string {
  if (percent === 0) return "0%";
  return `${percent > 0 ? "+" : "\u2212"}${Math.abs(percent)}%`;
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
        </p>
        <p className="hz-detail-description" data-testid="detail-description">
          {card.roleLine === "" ? card.description : card.roleLine}
        </p>
        <div className="hz-detail-columns">
          <div className="hz-stats" data-testid="detail-stats">
            <StatRow label={strings.maxHealth} value={card.maxHealth} testId="detail-max-health" />
            <StatRow label={strings.moveSpeed} value={card.moveSpeed} testId="detail-move-speed" />
            {card.attackRangeM === null ? null : (
              <p className="hz-detail-range" data-testid="detail-attack-range">
                {fill(strings.attackRange, { m: card.attackRangeM })}
              </p>
            )}
          </div>
          <div className="hz-ability-grid">
            <AbilityTile
              label={strings.basicAttack}
              name={card.startingAbility.name}
              testId="detail-starting-ability"
              sub={abilitySub(card.startingAbility, strings.cooldown)}
              title={card.startingAbility.description}
              card={skillIconSrc(card.startingAbility.iconId) !== null}
              icon={abilityIcon(card.startingAbility)}
            />
            <AbilityTile
              label={strings.ultimate}
              name={card.ultimate.name}
              testId="detail-ultimate"
              sub={abilitySub(card.ultimate, strings.cooldown, card.ultimate.cooldown)}
              title={card.ultimate.description}
              featured
              card={skillIconSrc(card.ultimate.iconId) !== null}
              icon={abilityIcon(card.ultimate)}
            />
            {card.dashStyle === null ? null : (
              <AbilityTile
                label={strings.movement}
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
        </div>
        {card.traits.length === 0 ? null : (
          <div className="hz-traits" data-testid="detail-traits">
            <span className="hz-detail-label">{strings.traits}</span>
            <ul className="hz-traits-list">
              {card.traits.map((trait) => (
                <li key={trait.stat} data-testid={`detail-trait-${trait.stat}`}>
                  <span>{traitLabel(strings, trait.stat)}</span>
                  <b data-sign={trait.percent < 0 ? "minus" : "plus"}>
                    {signedPercent(trait.percent)}
                  </b>
                </li>
              ))}
            </ul>
          </div>
        )}
        {card.passive === null ? null : (
          <div className="hz-detail-passive" data-testid="detail-passive">
            <span className="hz-detail-label">{strings.passive}</span>
            <b data-testid="detail-passive-name">{card.passive.name}</b>
            <span data-testid="detail-passive-description">{card.passive.description}</span>
          </div>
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
          className="hz-roster-card hz-charcard"
          data-hero={entry.classId}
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
          <CharacterCardFace entry={entry} strings={strings} selected={entry.id === selectedId} />
        </label>
      ))}
    </div>
  );
}

/**
 * The inside of a roster card (design system, CharacterCard): the hero's portrait in a frame of
 * the hero's colour, the class emblem top-left, the hero name with the class beside it, and a state
 * tag. A hero with no drawn portrait or emblem yet keeps the flat chip in the same frame. The card
 * is the same size in every state.
 */
function CharacterCardFace({
  entry,
  strings,
  selected,
}: {
  readonly entry: CreatureCardView;
  readonly strings: HubStrings;
  readonly selected: boolean;
}) {
  const emblem = heroEmblemSrc(entry.classId);
  const portrait = heroPortraitSrc(entry.classId);
  const frame = heroFrameColor(entry.classId);
  return (
    <>
      <span
        className="hz-charcard-art"
        style={
          frame === undefined || entry.locked ? undefined : ({ "--hero": frame } as CSSProperties)
        }
      >
        {portrait === null ? (
          <CreatureChip modelId={entry.modelId} locked={entry.locked} />
        ) : (
          <img className="hz-charcard-portrait" src={portrait} alt="" draggable={false} />
        )}
      </span>
      {emblem === null ? null : (
        <img className="hz-charcard-emblem" src={emblem} alt="" draggable={false} />
      )}
      {entry.locked ? (
        <span className="hz-roster-lock">
          <Glyph name="lock" size={16} label={strings.locked} />
        </span>
      ) : null}
      <span className="hz-charcard-name hz-roster-name">
        {entry.name}
        <small>{entry.className}</small>
      </span>
      <span
        className="hz-charcard-tag hz-tag"
        data-kind="category"
        data-state={entry.locked ? "locked" : selected ? "selected" : "unlocked"}
      >
        {entry.locked ? strings.locked : selected ? strings.selectedTag : strings.unlocked}
      </span>
    </>
  );
}
