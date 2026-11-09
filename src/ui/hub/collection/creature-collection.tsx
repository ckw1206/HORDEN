/**
 * `ui/hub/collection/creature-collection` — `CreatureCollection` (N4, `08` §4.2). One card per
 * creature: chip, name, starting ability, passive, ultimate and the unlock status. The screen
 * is read-only: a locked card shows its requirement text and has no Select control at all;
 * selection lives only in `CharacterSelect`. A card's "View" is a native disclosure, so it
 * is keyboard operable with no state. No canvas exists on this screen (`08` §3.2).
 */

import { HUB_STRINGS } from "../hub-strings";
import type { CreatureCardView } from "../hub-view";
import { CreatureChip } from "./creature-chip";

export interface CreatureCollectionViewProps {
  readonly cards: readonly CreatureCardView[];
  readonly onBack: () => void;
}

function Row(props: { readonly label: string; readonly children: string; readonly id: string }) {
  return (
    <div className="hz-detail-row" data-testid={props.id}>
      <span className="hz-detail-label">{props.label}</span>
      <span>{props.children}</span>
    </div>
  );
}

function CollectionCard({ card }: { readonly card: CreatureCardView }) {
  const passiveEmpty = card.passive === HUB_STRINGS.passiveNotInPhase;
  return (
    <li
      className="hz-collection-card"
      data-testid={`collection-${card.id}`}
      data-locked={card.locked ? "true" : "false"}
    >
      <div className="hz-collection-head">
        <CreatureChip modelId={card.modelId} locked={card.locked} />
        <h2 className="hz-subtitle" data-testid="collection-name">
          {card.name}
        </h2>
      </div>
      {card.locked ? (
        <p className="hz-banner" data-testid="collection-locked">
          {HUB_STRINGS.locked}: {card.requirement}
        </p>
      ) : (
        <p className="hz-help" data-testid="collection-unlocked">
          {HUB_STRINGS.unlocked}
        </p>
      )}
      <Row id="collection-starting" label={HUB_STRINGS.startingAbility}>
        {card.startingAbility.name}
      </Row>
      <div className="hz-detail-row" data-testid="collection-passive">
        {passiveEmpty ? (
          <span className="hz-detail-label">{card.passive}</span>
        ) : (
          <>
            <span className="hz-detail-label">{HUB_STRINGS.passive}</span>
            <span>{card.passive}</span>
          </>
        )}
      </div>
      <Row id="collection-ultimate" label={HUB_STRINGS.ultimate}>
        {card.ultimate.name}
      </Row>
      <details data-testid="collection-view">
        <summary>{HUB_STRINGS.view}</summary>
        <p>{card.description}</p>
        <Row id="collection-health" label={HUB_STRINGS.maxHealth}>
          {card.maxHealth}
        </Row>
        <Row id="collection-speed" label={HUB_STRINGS.moveSpeed}>
          {card.moveSpeed}
        </Row>
        {card.modifiers.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>{card.startingAbility.description}</p>
        <p>{card.ultimate.description}</p>
      </details>
    </li>
  );
}

export function CreatureCollectionView({ cards, onBack }: CreatureCollectionViewProps) {
  return (
    <main
      className="hz-screen"
      data-testid="creature-collection"
      aria-labelledby="hz-collection-title"
    >
      <h1 id="hz-collection-title" className="hz-title" tabIndex={-1}>
        {HUB_STRINGS.collectionHeading}
      </h1>
      <ul className="hz-collection" aria-label={HUB_STRINGS.roster}>
        {cards.map((card) => (
          <CollectionCard key={card.id} card={card} />
        ))}
      </ul>
      <button
        type="button"
        className="hz-btn"
        data-variant="secondary"
        data-testid="collection-back"
        onClick={onBack}
      >
        {HUB_STRINGS.back}
      </button>
    </main>
  );
}
