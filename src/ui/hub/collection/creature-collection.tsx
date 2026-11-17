/**
 * `ui/hub/collection/creature-collection` — `CreatureCollection` (N4, `08` §4.2; UI v2 §5.3).
 * A grid of creature chips over the "owned / total" progress line; selecting a chip shows the
 * same details window as Camp, read-only. The tab never launches a run and never changes
 * Camp's selection: it has no Select or Begin run control at all, and which chip it shows is
 * this component's own state. The Bestiary (UI v2 F4) is a Later-shelf entry (`08` §2.4).
 */

import { useState } from "react";
import { CreatureDetails } from "../creature-details";
import { CollectionChips } from "./collection-chips";
import { DEFAULT_LOCALE, LaterShelf, type Locale } from "../../root/kit";
import { collectionProgress, hubStrings, type HubStrings } from "../hub-strings";
import type { CreatureCardView } from "../hub-view";

/** The Later-shelf entries of this tab (`08` §2.4). */
export function collectionLater(strings: HubStrings) {
  return [{ label: strings.bestiaryNotInPhase, testId: "later-bestiary" }];
}

export interface CreatureCollectionViewProps {
  readonly cards: readonly CreatureCardView[];
  /** The chip whose details are shown. */
  readonly viewedId: string;
  readonly onView: (creatureId: string) => void;
  /** The settings store's locale; English when absent. */
  readonly locale?: Locale;
}

export function CreatureCollectionView({
  cards,
  viewedId,
  onView,
  locale = DEFAULT_LOCALE,
}: CreatureCollectionViewProps) {
  const strings = hubStrings(locale);
  const card = cards.find((candidate) => candidate.id === viewedId) ?? cards[0];
  const owned = cards.filter((entry) => !entry.locked).length;
  return (
    <main
      lang={locale}
      className="hz-tab hz-collection"
      data-testid="creature-collection"
      aria-labelledby="hz-collection-title"
    >
      <section className="hz-window hz-collection-grid">
        <header className="hz-window-bar">
          <h1 id="hz-collection-title" className="hz-window-title">
            {strings.collectionHeading}
          </h1>
        </header>
        <div className="hz-window-body">
          <p className="hz-help" data-testid="collection-progress">
            {collectionProgress(strings, owned, cards.length)}
          </p>
          <div
            className="hz-collection-bar"
            role="progressbar"
            aria-label={strings.collectionHeading}
            aria-valuemin={0}
            aria-valuemax={cards.length}
            aria-valuenow={owned}
            data-testid="collection-bar"
          >
            <span
              className="hz-collection-fill"
              style={{ width: `${cards.length === 0 ? 0 : (owned / cards.length) * 100}%` }}
            />
          </div>
          <CollectionChips
            cards={cards}
            selectedId={card?.id ?? viewedId}
            onSelect={onView}
            strings={strings}
            autofocus
          />
        </div>
      </section>
      {card === undefined ? null : (
        <div className="hz-collection-detail">
          <p className="hz-window-caption" data-testid="collection-readonly">
            {strings.readOnlyCaption}
          </p>
          <CreatureDetails card={card} strings={strings} />
        </div>
      )}
      <LaterShelf locale={locale} testId="collection-later" items={collectionLater(strings)} />
    </main>
  );
}

/** The tab with its own "which chip is shown" state, starting on the first creature. */
export function CreatureCollection({
  cards,
  locale,
}: {
  readonly cards: readonly CreatureCardView[];
  readonly locale?: Locale;
}) {
  const [viewedId, setViewedId] = useState(cards[0]?.id ?? "");
  return (
    <CreatureCollectionView
      cards={cards}
      viewedId={viewedId}
      onView={setViewedId}
      {...(locale === undefined ? {} : { locale })}
    />
  );
}
