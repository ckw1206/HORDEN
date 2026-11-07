/**
 * `ui/store/event-banner` — when the round-event banner shows (`08` owns the widget, `09`
 * presentation constants own the duration).
 */

/** `PRES_EVENT_BANNER_S` (`09` presentation constants): how long the banner stays, in seconds. */
export const PRES_EVENT_BANNER_S = 3.0;

/** The banner shows from the event's start until `PRES_EVENT_BANNER_S` have elapsed. */
export function eventBannerVisible(elapsedS: number): boolean {
  return Number.isFinite(elapsedS) && elapsedS < PRES_EVENT_BANNER_S;
}
