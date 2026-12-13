/**
 * `ui/hub/history/history-detail` — one past run re-opened from the History tab (`08` §4.4a): the
 * results screen (`08` §8.3-§8.5) rebuilt from the stored entry (`12` §17), finished on open,
 * with Back in place of Retry and Camp. Esc closes it too, before the hub's own Esc sees the key.
 */

import { useEffect, useRef, type KeyboardEvent } from "react";
import type { RunHistoryEntry } from "@/core/contracts";
import {
  buildResultsView,
  contentUpgradeCopy,
  ResultsScreenView,
  type ResultsActions,
} from "../../overlays";
import { DEFAULT_LOCALE, type Locale } from "../../root/kit";

/** Retry and Camp are not drawn in review (the run is over), so nothing reaches these. */
const NO_ACTIONS: ResultsActions = { restart: () => {}, mainMenu: () => {} };

/** Esc closes the detail and stops there, so the hub's Esc does not also leave the tab. */
export function closeOnEscape(onBack: () => void) {
  return (event: Pick<KeyboardEvent, "key" | "stopPropagation" | "preventDefault">): void => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    event.preventDefault();
    onBack();
  };
}

export interface RunHistoryDetailProps {
  readonly entry: RunHistoryEntry;
  readonly locale?: Locale;
  readonly backLabel: string;
  readonly onBack: () => void;
}

export function RunHistoryDetail({
  entry,
  locale = DEFAULT_LOCALE,
  backLabel,
  onBack,
}: RunHistoryDetailProps) {
  const back = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    back.current?.focus();
  }, []);
  const view = buildResultsView(
    entry.summary,
    entry.picks,
    contentUpgradeCopy,
    locale,
    entry.defense,
  );
  return (
    <div
      className="hz-history-detail"
      data-testid="history-detail"
      onKeyDown={closeOnEscape(onBack)}
    >
      <ResultsScreenView
        view={view}
        actions={NO_ACTIONS}
        review={{ backLabel, onBack }}
        registerPrimary={(element) => {
          back.current = element;
        }}
      />
    </div>
  );
}
