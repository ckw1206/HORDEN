/**
 * `ui/overlays/results/results-screen` — the run-results screen (N12, `08` §8.3-§8.5).
 * It opens on `RUN_RESULTS` and plays the reveal sequence of §8.4: the headline, every
 * figure of §8.3, the Essence split ticking into its total, the unlock cards, then the
 * actions. Any key or click skips to the end; under reduced motion it opens finished.
 * Retry and Main Menu are live from the first frame. On the guest path a third action,
 * Keep progress?, asks the current run's one conversion, and the §2.5.5 notices render
 * beside it; the "Saving…" chip never appears against a lane that has nothing to save.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { RunResultSummary } from "@/core/contracts";
import { selectResult, selectResultsOpen, useRunUiBridge, useRunUiSelector } from "../../store";
import { RESULTS_STRINGS } from "../overlay-strings";
import { createResultsActions, type ResultsActions } from "./results-actions";
import { RESULTS_CSS } from "./results-css";
import {
  initialReveal,
  nextReveal,
  revealDelayMs,
  REVEAL_FINAL_STAGE,
  finishedReveal,
  type RevealState,
} from "./results-reveal";
import { RESULTS_EXTRA_STRINGS } from "./results-strings";
import { buildResultsView, type ResultsRow, type ResultsView } from "./results-view";

/** Where this run's progress stands (`08` §2.5.5, §8.4); fed by the run owner. */
export interface ResultsPersistence {
  /** The run was played as a guest: nothing is kept unless the player chooses Keep progress. */
  readonly guest: boolean;
  /** A settle write is in flight (a path that has one). */
  readonly saving: boolean;
  /** The commit notification arrived: the run's progress is durable. */
  readonly kept: boolean;
}

const PROFILE_PATH: ResultsPersistence = { guest: false, saving: false, kept: false };

function RowList(props: { readonly rows: readonly ResultsRow[]; readonly testId: string }) {
  return (
    <dl className="hz-stats" data-testid={props.testId}>
      {props.rows.map((row) => (
        <div className="hz-stat" key={row.id} data-testid={`results-${row.id}`}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The sum of the first `count` rows' values; the partial total while the rows tick in. */
function partialTotal(rows: readonly ResultsRow[], count: number): number {
  let total = 0;
  for (let i = 0; i < count && i < rows.length; i += 1) total += Number(rows[i]?.value ?? 0);
  return total;
}

/** The screen's markup. Pure; no hooks. */
export function ResultsScreenView(props: {
  readonly view: ResultsView;
  readonly actions: ResultsActions;
  /** Defaults to the finished reveal. */
  readonly reveal?: RevealState;
  readonly persistence?: ResultsPersistence;
  /** The player pressed Keep progress? (the one-shot request is in flight). */
  readonly keepRequested?: boolean;
  readonly onSkip?: () => void;
  readonly registerRestart?: (element: HTMLButtonElement | null) => void;
}) {
  const { view, actions } = props;
  const persistence = props.persistence ?? PROFILE_PATH;
  const keepRequested = props.keepRequested === true;
  const reveal = props.reveal ?? finishedReveal(view.essenceRows.length);
  const stage = reveal.stage;
  const ticking = stage === 2 && reveal.tick < view.essenceRows.length;
  const essenceRows = stage === 2 ? view.essenceRows.slice(0, reveal.tick) : view.essenceRows;
  const essenceTotal = ticking
    ? String(partialTotal(view.essenceRows, reveal.tick))
    : view.essenceTotal;
  const showChip =
    (!persistence.guest && persistence.saving) ||
    (persistence.guest && keepRequested && !persistence.kept);

  return (
    <div
      className="hz-overlay hz-results"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-results-title"
      data-testid="results-screen"
      data-outcome={view.outcome ?? "none"}
      data-stage={stage}
      onClick={() => props.onSkip?.()}
    >
      <style>{RESULTS_CSS}</style>
      <div className="hz-panel" data-outcome={view.outcome ?? "none"}>
        <h2 id="hz-results-title" className="hz-title" data-testid="results-headline">
          {view.headline}
        </h2>
        {view.subline !== "" ? (
          <p className="hz-subtitle" data-testid="results-subline">
            {view.subline}
          </p>
        ) : null}

        {stage >= 1 && view.rows.length > 0 ? (
          <section aria-label="Run figures" data-testid="results-stats">
            <RowList rows={view.rows} testId="results-stats-list" />
            <h3 className="hz-results-heading">{RESULTS_EXTRA_STRINGS.killsHeading}</h3>
            <RowList rows={view.kills} testId="results-kills-table" />
            <RowList rows={view.identity} testId="results-identity" />
          </section>
        ) : null}

        {stage >= 2 && view.outcome !== null ? (
          <section aria-label="Essence" data-testid="results-essence-section">
            <h3 className="hz-results-heading">{RESULTS_EXTRA_STRINGS.essenceHeading}</h3>
            {view.essenceRows.length === 0 ? (
              <p className="hz-help" data-testid="results-essence-none">
                {RESULTS_EXTRA_STRINGS.essenceNone}
              </p>
            ) : (
              <RowList rows={essenceRows} testId="results-essence-breakdown" />
            )}
            <div className="hz-stat hz-results-total">
              <dt>{RESULTS_EXTRA_STRINGS.essenceTotal}</dt>
              <dd data-testid="results-essence-total">{essenceTotal}</dd>
            </div>
          </section>
        ) : null}

        {stage >= 3 && view.unlocks.length > 0 ? (
          <section aria-label="Unlocks" data-testid="results-unlocks">
            <h3 className="hz-results-heading">{RESULTS_EXTRA_STRINGS.unlocksHeading}</h3>
            <ul className="hz-results-cards">
              {view.unlocks.map((unlock) => (
                <li
                  className="hz-results-card"
                  key={unlock.id}
                  data-testid={`results-unlock-${unlock.id}`}
                >
                  <strong>{unlock.name}</strong>
                  <span>
                    {persistence.guest
                      ? persistence.kept
                        ? RESULTS_EXTRA_STRINGS.unlockKept
                        : RESULTS_EXTRA_STRINGS.unlockNotKept
                      : RESULTS_EXTRA_STRINGS.unlockEarned}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {persistence.guest && stage >= 3 ? (
          <div className="hz-results-notes" data-testid="results-guest-notes">
            <p className="hz-help" data-testid="results-rank-kept">
              {RESULTS_EXTRA_STRINGS.rankKept}
            </p>
            {persistence.kept ? null : (
              <p className="hz-help" data-testid="results-unbanked">
                {RESULTS_EXTRA_STRINGS.unbanked}
              </p>
            )}
          </div>
        ) : null}

        {showChip ? (
          <p className="hz-results-chip" role="status" data-testid="results-saving">
            {RESULTS_EXTRA_STRINGS.saving}
          </p>
        ) : null}
        {persistence.guest && persistence.kept ? (
          <p className="hz-results-chip" role="status" data-testid="results-kept">
            {RESULTS_EXTRA_STRINGS.kept}
          </p>
        ) : null}

        <div className="hz-actions">
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-testid="results-restart"
            ref={(element) => {
              props.registerRestart?.(element);
            }}
            onClick={() => actions.restart()}
          >
            {RESULTS_STRINGS.restart}
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="secondary"
            data-testid="results-main-menu"
            onClick={() => actions.mainMenu()}
          >
            {RESULTS_EXTRA_STRINGS.mainMenu}
          </button>
          {persistence.guest && !persistence.kept ? (
            keepRequested ? (
              <button
                type="button"
                className="hz-btn"
                data-variant="secondary"
                data-testid="results-keep"
                disabled
              >
                {RESULTS_EXTRA_STRINGS.keepRequested}
              </button>
            ) : (
              <button
                type="button"
                className="hz-btn"
                data-variant="secondary"
                data-testid="results-keep"
                onClick={() => actions.keepProgress()}
              >
                {RESULTS_EXTRA_STRINGS.keepProgress}
              </button>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Whether the OS asks for reduced motion. */
function osPrefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** The screen with its reveal timer, skip and focus behaviour. */
export function ResultsScreen(props: {
  readonly summary: RunResultSummary | null;
  readonly persistence?: ResultsPersistence;
  readonly reduceMotion?: boolean;
}) {
  const bridge = useRunUiBridge();
  const view = useMemo(() => buildResultsView(props.summary), [props.summary]);
  const actions = useMemo(() => createResultsActions(bridge), [bridge]);
  const rowCount = view.essenceRows.length;
  const [reveal, setReveal] = useState<RevealState>(() =>
    initialReveal(props.reduceMotion === true || osPrefersReducedMotion(), rowCount),
  );
  const [keepRequested, setKeepRequested] = useState(false);
  const restartButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    restartButton.current?.focus();
  }, []);

  useEffect(() => {
    const delay = revealDelayMs(reveal, rowCount);
    if (delay === null) return undefined;
    const timer = setTimeout(() => setReveal((state) => nextReveal(state, rowCount)), delay);
    return () => clearTimeout(timer);
  }, [reveal, rowCount]);

  const skip = (): void => {
    setReveal((state) => (state.stage >= REVEAL_FINAL_STAGE ? state : finishedReveal(rowCount)));
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.key === "Tab") return;
      // Enter and Space on a focused button are that button's own activation.
      if (event.target instanceof HTMLButtonElement) return;
      setReveal((state) => (state.stage >= REVEAL_FINAL_STAGE ? state : finishedReveal(rowCount)));
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [rowCount]);

  const wired: ResultsActions = useMemo(
    () => ({
      restart: () => actions.restart(),
      mainMenu: () => actions.mainMenu(),
      keepProgress: () => {
        setKeepRequested(true);
        actions.keepProgress();
      },
    }),
    [actions],
  );

  return (
    <ResultsScreenView
      view={view}
      actions={wired}
      reveal={reveal}
      keepRequested={keepRequested}
      onSkip={skip}
      {...(props.persistence === undefined ? {} : { persistence: props.persistence })}
      registerRestart={(element) => {
        restartButton.current = element;
      }}
    />
  );
}

/**
 * The screen wired to the store. Renders nothing unless the session is in `RUN_RESULTS`.
 * `persistence` and `reduceMotion` come from the run owner; absent, the screen is the
 * profile path with the OS motion preference.
 */
export function ConnectedResults(props: {
  readonly persistence?: ResultsPersistence;
  readonly reduceMotion?: boolean;
}) {
  const open = useRunUiSelector(selectResultsOpen);
  const summary = useRunUiSelector(selectResult);
  if (!open) return null;
  return (
    <ResultsScreen
      summary={summary}
      {...(props.persistence === undefined ? {} : { persistence: props.persistence })}
      {...(props.reduceMotion === undefined ? {} : { reduceMotion: props.reduceMotion })}
    />
  );
}
