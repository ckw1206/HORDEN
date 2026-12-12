/**
 * `ui/hub/bestiary/bestiary` — the Bestiary window of the Characters tab (D-667): a grid of the
 * enemies, elites and bosses with a silhouette and "???" for each one not met yet, and a details
 * panel for the one picked. Read-only; a native radio group, so the arrow keys move the pick.
 */

import { useState } from "react";
import { DEFAULT_LOCALE, type Locale } from "../../root/kit";
import { bestiaryStrings } from "./bestiary-strings";
import { bestiaryProgress, buildBestiary, type BestiaryEntryView } from "./bestiary-view";

export interface BestiaryViewProps {
  /** The ids this device has seen. */
  readonly seen: readonly string[];
  /** The entry whose details show. */
  readonly pickedId: string;
  readonly onPick: (id: string) => void;
  readonly locale?: Locale;
}

/** The details of one entry. */
function Details({ entry, note }: { readonly entry: BestiaryEntryView; readonly note: string }) {
  return (
    <div className="hz-bestiary-detail" data-testid="bestiary-detail" data-entry={entry.id}>
      <h3 className="hz-setting-heading" data-testid="bestiary-detail-name">
        {entry.name}
      </h3>
      <span className="hz-tag" data-kind="status">
        {entry.kindLabel}
      </span>
      <p className="hz-help" data-testid="bestiary-detail-blurb">
        {entry.blurb}
      </p>
      {entry.stats.length === 0 ? null : (
        <>
          <dl className="hz-bestiary-stats" data-testid="bestiary-detail-stats">
            {entry.stats.map((stat) => (
              <div key={stat.id} data-testid={`bestiary-stat-${stat.id}`}>
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
          <p className="hz-help">{note}</p>
        </>
      )}
    </div>
  );
}

/** The Bestiary for a set of sightings. Pure: the same props always render the same markup. */
export function BestiaryView({
  seen,
  pickedId,
  onPick,
  locale = DEFAULT_LOCALE,
}: BestiaryViewProps) {
  const strings = bestiaryStrings(locale);
  const entries = buildBestiary(seen, locale);
  const picked = entries.find((entry) => entry.id === pickedId) ?? entries[0];
  return (
    <section className="hz-bestiary" aria-labelledby="hz-bestiary-title" data-testid="bestiary">
      <h2 id="hz-bestiary-title" className="hz-setting-heading" data-testid="bestiary-heading">
        {strings.heading}
      </h2>
      <span className="hz-collection-count" data-testid="bestiary-progress">
        {bestiaryProgress(strings, seen)}
      </span>
      <div role="radiogroup" aria-label={strings.heading} className="hz-bestiary-grid">
        {entries.map((entry) => (
          <label
            key={entry.id}
            className="hz-bestiary-card"
            data-testid={`bestiary-${entry.id}`}
            data-seen={entry.seen ? "true" : "false"}
            data-selected={entry.id === picked?.id ? "true" : "false"}
          >
            <input
              type="radio"
              name="bestiary-entry"
              className="hz-visually-hidden"
              checked={entry.id === picked?.id}
              onChange={() => onPick(entry.id)}
            />
            <span className="hz-bestiary-portrait" aria-hidden="true" />
            <span className="hz-bestiary-name">{entry.name}</span>
          </label>
        ))}
      </div>
      {picked === undefined ? null : <Details entry={picked} note={strings.statsNote} />}
      {seen.length === 0 ? (
        <p className="hz-help" data-testid="bestiary-hint">
          {strings.hint}
        </p>
      ) : null}
    </section>
  );
}

/** The Bestiary with its own "which entry is shown" state. */
export function Bestiary({
  seen,
  locale,
}: {
  readonly seen: readonly string[];
  readonly locale?: Locale;
}) {
  const [pickedId, setPickedId] = useState("");
  return (
    <BestiaryView
      seen={seen}
      pickedId={pickedId}
      onPick={setPickedId}
      {...(locale === undefined ? {} : { locale })}
    />
  );
}
