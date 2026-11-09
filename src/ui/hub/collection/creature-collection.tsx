/**
 * `ui/hub/collection/creature-collection` — `CreatureCollection` (N4, `08` §4.2; UI v2 §5.3).
 * A grid of creature chips over the "owned / total" progress line; selecting a chip shows the
 * same details window as Camp, read-only. The tab never launches a run and never changes
 * Camp's selection: it has no Select or Begin run control at all, and which chip it shows is
 * this component's own state. The Bestiary (UI v2 F4) is a Later-shelf entry (`08` §2.4).
 */

import { useState } from "react";
import { CreatureDetails, RosterStrip } from "../creature-details";
import { HUB_STRINGS } from "../hub-strings";
import type { CreatureCardView } from "../hub-view";

/** The Later-shelf entries of this tab (`08` §2.4). */
export const COLLECTION_LATER: readonly { readonly label: string; readonly testId: string }[] = [
  { label: HUB_STRINGS.bestiaryNotInPhase, testId: "later-bestiary" },
];

export interface CreatureCollectionViewProps {
  readonly cards: readonly CreatureCardView[];
  /** The chip whose details are shown. */
  readonly viewedId: string;
  readonly onView: (creatureId: string) => void;
}

export function CreatureCollectionView({ cards, viewedId, onView }: CreatureCollectionViewProps) {
  const card = cards.find((candidate) => candidate.id === viewedId) ?? cards[0];
  const owned = cards.filter((entry) => !entry.locked).length;
  return (
    <main
      className="hz-tab hz-collection"
      data-testid="creature-collection"
      aria-labelledby="hz-collection-title"
    >
      <section className="hz-panel hz-collection-grid">
        <h1 id="hz-collection-title" className="hz-subtitle">
          {HUB_STRINGS.collectionHeading}
        </h1>
        <p className="hz-help" data-testid="collection-progress">
          {HUB_STRINGS.collectionProgress(owned, cards.length)}
        </p>
        <RosterStrip
          cards={cards}
          selectedId={card?.id ?? viewedId}
          name="hz-collection"
          prefix="collection"
          onSelect={onView}
          autofocus
        />
      </section>
      {card === undefined ? null : <CreatureDetails card={card} />}
      <section className="hz-later" data-testid="collection-later">
        <h2 className="hz-later-title">{HUB_STRINGS.later}</h2>
        {COLLECTION_LATER.map((item) => (
          <button
            key={item.testId}
            type="button"
            className="hz-later-item"
            disabled
            data-testid={item.testId}
          >
            {item.label}
          </button>
        ))}
      </section>
    </main>
  );
}

/** The tab with its own "which chip is shown" state, starting on the first creature. */
export function CreatureCollection({ cards }: { readonly cards: readonly CreatureCardView[] }) {
  const [viewedId, setViewedId] = useState(cards[0]?.id ?? "");
  return <CreatureCollectionView cards={cards} viewedId={viewedId} onView={setViewedId} />;
}
