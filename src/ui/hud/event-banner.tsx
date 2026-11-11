/**
 * `ui/hud/event-banner` — the round-event banner and the round indicator (`R-19.7`; the
 * banner's duration is `PRES_EVENT_BANNER_S`). The name and the one-line description are
 * the event record's `displayName` and `description` (`11` §5.21). Neither element takes
 * focus or the pointer.
 */

import { ROUND_EVENT_DEFS } from "@/content/events";
import { pickLocalized, type Locale } from "../root/kit";
import { useHudLocale, useHudStrings } from "./hud-context";
import { selectEventBannerId, selectRoundIndex, useRunUiSelector } from "../store";

/** The authored copy for an event id in `locale` (`11` §4 (11.4.9)); `undefined` with no record. */
export function eventCopy(
  id: string,
  locale: Locale = "en-US",
): { readonly name: string; readonly description: string } | undefined {
  for (let i = 0; i < ROUND_EVENT_DEFS.length; i += 1) {
    const def = ROUND_EVENT_DEFS[i];
    if (def !== undefined && def.id === id) {
      return {
        name: pickLocalized(locale, def.displayName, def.nameZhHant),
        description: pickLocalized(locale, def.description, def.descriptionZhHant),
      };
    }
  }
  return undefined;
}

/** The banner for an event id. A missing record renders the id, so a content gap shows. */
export function EventBannerView({ eventId }: { readonly eventId: string }) {
  const copy = eventCopy(eventId, useHudLocale());
  return (
    <div
      className="hz-event-banner"
      role="status"
      data-testid="event-banner"
      data-event-id={eventId}
    >
      <span className="hz-event-name" data-testid="event-banner-name">
        {copy?.name ?? eventId}
      </span>
      {copy !== undefined ? (
        <span className="hz-event-desc" data-testid="event-banner-desc">
          {copy.description}
        </span>
      ) : null}
    </div>
  );
}

/** The banner wired to the store; renders nothing outside its window. */
export function ConnectedEventBanner() {
  const id = useRunUiSelector(selectEventBannerId);
  return id === null ? null : <EventBannerView eventId={id} />;
}

/** The "Round N" indicator for a round index. */
export function RoundIndicatorView({ index }: { readonly index: number }) {
  const strings = useHudStrings();
  return (
    <div className="hz-round" data-testid="hud-round">
      <span className="hz-label">{strings.round}</span> {index}
    </div>
  );
}

/** The indicator wired to the store; renders nothing before the first round starts. */
export function ConnectedRoundIndicator() {
  const index = useRunUiSelector(selectRoundIndex);
  return index === null ? null : <RoundIndicatorView index={index} />;
}
