/**
 * `ui/overlays/results/results-screen` — the minimal run-results screen (`08` §8.3): the
 * outcome headline, the summary figures, and a Retry button that calls
 * `bridge.restartRun()`. Opens on `RUN_RESULTS`; focus moves to the button (`08` §10.7).
 * Main Menu, the reward reveal and the guest-progress offer belong to later milestones
 * and are not rendered.
 */

import { useEffect, useMemo, useRef } from "react";
import type { RunResultSummary } from "@/core/contracts";
import { selectResult, selectResultsOpen, useRunUiBridge, useRunUiSelector } from "../../store";
import { RESULTS_STRINGS } from "../overlay-strings";
import { createResultsActions, type ResultsActions } from "./results-actions";
import { buildResultsView, type ResultsView } from "./results-view";

/** The screen's markup. Pure; no hooks. */
export function ResultsScreenView(props: {
  readonly view: ResultsView;
  readonly actions: ResultsActions;
  readonly registerRestart?: (element: HTMLButtonElement | null) => void;
}) {
  const { view, actions } = props;
  return (
    <div
      className="hz-overlay hz-results"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-results-title"
      data-testid="results-screen"
    >
      <div className="hz-panel">
        <h2 id="hz-results-title" className="hz-title" data-testid="results-headline">
          {view.headline}
        </h2>
        {view.rows.length > 0 ? (
          <dl className="hz-stats" data-testid="results-stats">
            {view.rows.map((row) => (
              <div className="hz-stat" key={row.id} data-testid={`results-${row.id}`}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="hz-actions">
          <button
            type="button"
            className="hz-button hz-button-primary"
            data-testid="results-restart"
            ref={(element) => {
              props.registerRestart?.(element);
            }}
            onClick={() => actions.restart()}
          >
            {RESULTS_STRINGS.restart}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The screen with its focus behaviour. */
export function ResultsScreen(props: { readonly summary: RunResultSummary | null }) {
  const bridge = useRunUiBridge();
  const view = useMemo(() => buildResultsView(props.summary), [props.summary]);
  const actions = useMemo(() => createResultsActions(bridge), [bridge]);
  const restartButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    restartButton.current?.focus();
  }, []);
  return (
    <ResultsScreenView
      view={view}
      actions={actions}
      registerRestart={(element) => {
        restartButton.current = element;
      }}
    />
  );
}

/** The screen wired to the store. Renders nothing unless the session is in `RUN_RESULTS`. */
export function ConnectedResults() {
  const open = useRunUiSelector(selectResultsOpen);
  const summary = useRunUiSelector(selectResult);
  if (!open) return null;
  return <ResultsScreen summary={summary} />;
}
