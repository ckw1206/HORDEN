/**
 * `ui/overlays/results/results-screen` — the run-results screen (N12, `08` §8.3-§8.5, UI v2
 * §5.7). It opens on `RUN_RESULTS` and plays the §8.4 reveal left to right across three
 * windows (This run, Essence, Unlocked · Recap), with a 1–5 step rail. Any key or click
 * skips to the end; under reduced motion it opens finished. The actions are live from the
 * first frame. Profile path: Retry is the primary and the committed balance shows once it
 * arrives. Guest path: Keep progress? is the primary, the §2.5.5 notices sit beside it, and
 * the "Saving…" chip shows only while an accepted conversion is in flight (`08` §2.5.5).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { DefenseUiView, RunResultSummary } from "@/core/contracts";
import { forEachPress } from "@/services/input";
import {
  selectResult,
  selectResultsOpen,
  selectTally,
  subscribeMenuPress,
  useRunUiBridge,
  useRunUiSelector,
  type BuildPick,
} from "../../store";
import { contentUpgradeCopy } from "../level-up/upgrade-copy";
import { fill } from "../overlay-strings";
import { formatNumber, GameIcon, InputPrompt, Notice, type Locale } from "../../root/kit";
import { leaderboardStrings, SUBMISSION_STATUS_KEY, type SubmissionView } from "../../settings";
import {
  createResultsActions,
  handleResultsKey,
  handleResultsPad,
  type ResultsActions,
  type ResultsKeyContext,
} from "./results-actions";
import { RESULTS_CSS } from "./results-css";
import {
  initialReveal,
  nextReveal,
  revealDelayMs,
  REVEAL_FINAL_STAGE,
  finishedReveal,
  type RevealState,
} from "./results-reveal";
import { STEP_RAIL } from "./results-strings";
import {
  buildLootSettleLines,
  buildResultsView,
  revealEssenceTotal,
  type ResultsLootSettle,
  type ResultsPick,
  type ResultsRow,
  type ResultsView,
} from "./results-view";

/** Where this run's progress stands (`08` §2.5.5, §8.4); fed by the run owner. */
export interface ResultsPersistence {
  /** The run was played as a guest: nothing is kept unless the player chooses Keep progress. */
  readonly guest: boolean;
  /** A settle write is in flight (a path that has one). */
  readonly saving: boolean;
  /** The commit notification arrived: the run's progress is durable. */
  readonly kept: boolean;
  /** The committed balance from `RunResultCommitted`, once it arrived (`08` §8.4 step 3). */
  readonly balance?: number;
  /** What the loot credit did at the cap, once the loot is banked (`08` §16.4). */
  readonly loot?: ResultsLootSettle;
  /** Set when the run was modified by the dev admin overlay: the line to show, and no Keep progress (`D-541`). */
  readonly modifiedNotice?: string;
  /** Set on the `13` §10 stress scene (D-557): the run saves nothing, says so, and offers no Keep progress. */
  readonly stressScene?: boolean;
  /** The creature ids the profile owned when the run started; unlocks among them are not new. */
  readonly ownedAtStart?: readonly string[];
  /** Signed in to cloud save: progress syncs, so no line says it stayed on this device. */
  readonly cloud?: boolean;
  /** This run's leaderboard submission (`17` §15.5); absent when the run was not submitted. */
  readonly rank?: ResultsRank;
}

/** Where a submitted run stands on its board: the verdict, then the player's place once verified. */
export interface ResultsRank {
  readonly status: SubmissionView;
  /** The player's place on the run's board, once the run is verified and the board has a row. */
  readonly place?: number;
}

/** A past run re-opened from the play history: the Back action that closes it. */
export interface ResultsReview {
  readonly backLabel: string;
  readonly onBack: () => void;
}

/** The rank row: the place once known, otherwise the board's own word for the verdict. */
function rankRow(rank: ResultsRank, locale: Locale): ResultsRow {
  const lb = leaderboardStrings(locale);
  return {
    id: "rank",
    label: lb.yourPlace,
    value: rank.place === undefined ? lb[SUBMISSION_STATUS_KEY[rank.status]] : `#${rank.place}`,
  };
}

function PickMark(props: { readonly pick: ResultsPick }) {
  return (
    <span className="hz-results-mark" aria-hidden="true">
      <GameIcon iconId={props.pick.iconId} name={props.pick.name} size={22} />
    </span>
  );
}

const NO_PICKS: readonly BuildPick[] = [];

const PROFILE_PATH: ResultsPersistence = { guest: false, saving: false, kept: false };

function Cells(props: { readonly rows: readonly ResultsRow[]; readonly testId: string }) {
  return (
    <dl className="hz-results-cells" data-testid={props.testId}>
      {props.rows.map((row) => (
        <div className="hz-stat" key={row.id} data-testid={`results-${row.id}`}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Ledger(props: { readonly rows: readonly ResultsRow[]; readonly testId: string }) {
  return (
    <dl className="hz-ledger" data-testid={props.testId}>
      {props.rows.map((row) => (
        <div className="hz-ledger-row" key={row.id} data-testid={`results-${row.id}`}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The key and pad context. */
export function buildResultsKeyContext(
  finished: boolean,
  actions: ResultsActions,
  skip: () => void,
): ResultsKeyContext {
  return {
    finished,
    actions,
    skip,
  };
}

/** The screen's markup. Pure; no hooks. */
export function ResultsScreenView(props: {
  readonly view: ResultsView;
  readonly actions: ResultsActions;
  /** Defaults to the finished reveal. */
  readonly reveal?: RevealState;
  readonly persistence?: ResultsPersistence;
  readonly onSkip?: () => void;
  /** Receives the primary action, which takes initial focus (UI v2 §6). */
  readonly registerPrimary?: (element: HTMLButtonElement | null) => void;
  /**
   * Set when the screen re-opens a past run from the play history (`12` §17, `08` §4.4a): no
   * reveal rail and one Back action in place of Retry and Camp, since the run is over.
   */
  readonly review?: ResultsReview;
}) {
  const { view, actions } = props;
  const t = view.strings;
  const persistence = props.persistence ?? PROFILE_PATH;
  const guest = persistence.guest;
  const newUnlocks =
    persistence.ownedAtStart === undefined
      ? view.unlocks
      : view.unlocks.filter((unlock) => !persistence.ownedAtStart?.includes(unlock.id));
  const reveal = props.reveal ?? finishedReveal(view.essenceRows.length);
  const stage = reveal.stage;
  const ticking = stage === 2 && reveal.tick < view.essenceRows.length;
  const essenceRows = stage === 2 ? view.essenceRows.slice(0, reveal.tick) : view.essenceRows;
  const essenceTotal = ticking ? revealEssenceTotal(view, reveal.tick) : view.essenceTotal;
  // The chip renders only while the run's automatic save is in flight.
  const showChip = persistence.saving && !persistence.kept;
  const unsaved = persistence.modifiedNotice !== undefined || persistence.stressScene === true;
  const settleLines =
    persistence.loot === undefined ? [] : buildLootSettleLines(persistence.loot, view.locale);
  const register = (element: HTMLButtonElement | null): void => {
    props.registerPrimary?.(element);
  };

  return (
    <div
      className="hz-overlay hz-results hz-v2"
      lang={view.locale}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-results-title"
      data-testid="results-screen"
      data-outcome={view.outcome ?? "none"}
      data-path={guest ? "guest" : "profile"}
      data-stage={stage}
      onClick={() => props.onSkip?.()}
    >
      <style>{RESULTS_CSS}</style>
      <header className="hz-results-head">
        <h2 id="hz-results-title" className="hz-results-headline" data-testid="results-headline">
          {view.headline}
        </h2>
        {view.subline !== "" ? (
          <p className="hz-results-subline" data-testid="results-subline">
            {view.subline}
          </p>
        ) : null}
      </header>
      {props.review === undefined ? (
        <ol className="hz-results-rail" data-testid="results-rail" aria-label="Reveal">
          {STEP_RAIL.map((key, index) => (
            <li
              key={key}
              data-state={index < stage ? "done" : index === stage ? "current" : "todo"}
              aria-current={index === stage ? "step" : undefined}
            >
              <span className="hz-results-rail-n">{index + 1}</span> {t[key]}
            </li>
          ))}
        </ol>
      ) : null}

      <div className="hz-results-windows">
        {stage >= 1 && view.cells.length > 0 ? (
          <section className="hz-window" data-testid="results-stats" aria-labelledby="hz-r-run">
            <div className="hz-window-bar">
              <h3 id="hz-r-run" className="hz-window-title">
                {t.thisRunHeading}
              </h3>
            </div>
            <div className="hz-window-body">
              <Cells rows={view.cells} testId="results-stats-list" />
              {persistence.rank === undefined ? null : (
                <Ledger rows={[rankRow(persistence.rank, view.locale)]} testId="results-rank" />
              )}
              <details className="hz-results-details" data-testid="results-details">
                <summary>{t.details}</summary>
                <Ledger rows={view.details} testId="results-details-list" />
                <h4 className="hz-results-sub">{t.killsHeading}</h4>
                <Ledger rows={view.kills} testId="results-kills-table" />
                <Ledger rows={view.identity} testId="results-identity" />
              </details>
            </div>
          </section>
        ) : null}

        {stage >= 2 && view.outcome !== null ? (
          <section
            className="hz-window"
            data-testid="results-essence-section"
            aria-labelledby="hz-r-essence"
          >
            <div className="hz-window-bar">
              <h3 id="hz-r-essence" className="hz-window-title">
                {t.essenceHeading}
              </h3>
            </div>
            <div className="hz-window-body">
              {view.essenceRows.length === 0 ? (
                <p className="hz-results-none" data-testid="results-essence-none">
                  {t.essenceNone}
                </p>
              ) : (
                <Ledger rows={essenceRows} testId="results-essence-breakdown" />
              )}
              {!ticking && view.essenceZeroLabel !== null ? (
                <div className="hz-ledger-row hz-ledger-zero" data-testid="results-essence-zero">
                  <dt>{view.essenceZeroLabel}</dt>
                  <dd>0</dd>
                </div>
              ) : null}
              <div className="hz-ledger-row hz-ledger-total">
                <dt>{t.essenceTotal}</dt>
                <dd>
                  <span aria-hidden="true">◆ </span>
                  <span data-testid="results-essence-total">{essenceTotal}</span>
                </dd>
              </div>
            </div>
          </section>
        ) : null}

        {stage >= 2 && view.loot !== null ? (
          <section className="hz-window" data-testid="results-loot" aria-labelledby="hz-r-loot">
            <div className="hz-window-bar">
              <h3 id="hz-r-loot" className="hz-window-title">
                {t.lootHeading}
              </h3>
            </div>
            <div className="hz-window-body">
              <dl className="hz-ledger">
                <div className="hz-ledger-row" data-testid="results-loot-gold">
                  <dt>{t.lootGold}</dt>
                  <dd>
                    <span className="hz-coin" aria-hidden="true" /> {view.loot.gold}
                  </dd>
                </div>
              </dl>
              <h4 className="hz-results-sub">{t.lootItems}</h4>
              {view.loot.items.length === 0 ? (
                <p className="hz-results-none" data-testid="results-loot-no-items">
                  {t.lootNoItems}
                </p>
              ) : (
                <ul className="hz-results-loot-items" data-testid="results-loot-items">
                  {view.loot.items.map((item) => (
                    <li
                      key={item.id}
                      className="hz-results-loot-item"
                      data-rarity={item.rarity}
                      data-testid="results-loot-item"
                    >
                      <span>{item.name}</span>
                      <span className="hz-tag" data-testid="results-loot-rarity">
                        {item.rarityWord}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {view.loot.materials === null ? null : (
                <dl className="hz-ledger">
                  <div className="hz-ledger-row" data-testid="results-loot-materials">
                    <dt>{t.lootMaterials}</dt>
                    <dd>{view.loot.materials}</dd>
                  </div>
                </dl>
              )}
              {settleLines.length === 0 ? null : (
                <ul className="hz-results-loot-notes" data-testid="results-loot-settle">
                  {settleLines.map((row) => (
                    <li key={row.id} data-testid={`results-${row.id}`}>
                      {row.value}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ) : null}

        {stage >= 3 ? (
          <section className="hz-window" data-testid="results-recap" aria-labelledby="hz-r-recap">
            <div className="hz-window-bar">
              <h3 id="hz-r-recap" className="hz-window-title">
                {newUnlocks.length > 0 ? t.recapHeading : t.recapOnlyHeading}
              </h3>
            </div>
            <div className="hz-window-body">
              {newUnlocks.length > 0 ? (
                <ul className="hz-results-cards" data-testid="results-unlocks">
                  {newUnlocks.map((unlock) => (
                    <li
                      className="hz-results-card"
                      key={unlock.id}
                      data-testid={`results-unlock-${unlock.id}`}
                      data-state={guest && !persistence.kept ? "unkept" : undefined}
                    >
                      <strong>{unlock.name}</strong>
                      {unlock.role === null ? null : (
                        <span
                          className="hz-tag"
                          data-kind="category"
                          data-testid={`results-unlock-role-${unlock.id}`}
                        >
                          {unlock.role}
                        </span>
                      )}
                      <span className="hz-tag" data-kind={persistence.kept ? "kept" : undefined}>
                        {guest
                          ? persistence.kept
                            ? t.unlockKept
                            : t.unlockNotKept
                          : t.unlockEarned}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div data-testid="results-picks">
                <h4 className="hz-results-sub">
                  {t.buildHeading}
                  {view.recap.length > 0 ? (
                    <span className="hz-results-sub-count">
                      {" · "}
                      {fill(t.picksCount, { count: view.recap.length })}
                    </span>
                  ) : null}
                </h4>
                {view.recap.length === 0 ? (
                  <p className="hz-results-none">{t.noPicks}</p>
                ) : (
                  <>
                    <ul className="hz-results-recap" data-testid="results-picks-groups">
                      {view.recapGroups.map((group) => (
                        <li key={group.name}>
                          <span className="hz-results-n">
                            {fill(t.pickTimes, { count: group.count })}
                          </span>
                          <PickMark pick={group} />
                          <span className="hz-results-pick-name">{group.name}</span>
                          <span className="hz-tag" data-kind="category">
                            {fill(t.pickLevel, { level: group.level })}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <details className="hz-results-details" data-testid="results-picks-order">
                      <summary>{t.picksHeading}</summary>
                      <ol className="hz-results-recap" data-testid="results-picks-list">
                        {view.recap.map((pick, index) => (
                          <li key={`${pick.mark}-${index}`}>
                            <span className="hz-results-n" aria-hidden="true">
                              {index + 1}
                            </span>
                            <PickMark pick={pick} />
                            <span className="hz-results-pick-name">{pick.name}</span>
                            <span className="hz-tag" data-kind="category">
                              {fill(t.pickLevel, { level: pick.level })}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  </>
                )}
              </div>
            </div>
          </section>
        ) : null}
      </div>

      <div className="hz-results-actions" data-testid="results-actions">
        {persistence.stressScene === true ? (
          <Notice text={t.stressSceneNotice} testId="results-modified" />
        ) : persistence.modifiedNotice === undefined ? null : (
          <Notice text={persistence.modifiedNotice} testId="results-modified" />
        )}
        {guest && stage >= 3 && !unsaved && persistence.cloud !== true ? (
          <div className="hz-results-notes" data-testid="results-guest-notes">
            <Notice text={t.rankKept} tone="kept" testId="results-rank-kept" />
          </div>
        ) : null}
        {showChip ? (
          <p className="hz-results-chip" role="status" data-testid="results-saving">
            {t.saving}
          </p>
        ) : null}
        {guest && persistence.kept ? (
          <p className="hz-results-chip" role="status" data-testid="results-kept">
            {t.kept}
          </p>
        ) : null}
        {persistence.balance !== undefined ? (
          <p className="hz-results-chip" role="status" data-testid="results-balance">
            {fill(t.balanceKept, { balance: formatNumber(persistence.balance, view.locale) })}
          </p>
        ) : null}
        {props.review !== undefined ? (
          <div className="hz-results-buttons">
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-testid="results-back"
              ref={register}
              onClick={props.review.onBack}
            >
              {props.review.backLabel}
            </button>
          </div>
        ) : (
          <div className="hz-results-buttons">
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-testid="results-restart"
              ref={register}
              onClick={() => actions.restart()}
            >
              {t.restart} <InputPrompt action="retry" />
            </button>
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-testid="results-main-menu"
              onClick={() => actions.mainMenu()}
            >
              {t.camp} <InputPrompt action="camp" />
            </button>
          </div>
        )}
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
  /** The F2 build tally's picks, frozen at `RunEnded` (F5). */
  readonly picks?: readonly BuildPick[];
  readonly persistence?: ResultsPersistence;
  readonly reduceMotion?: boolean;
  readonly locale?: Locale;
  /** The goddess defense view when the run was a defense run. */
  readonly defense?: DefenseUiView | null;
}) {
  const bridge = useRunUiBridge();
  const locale = props.locale ?? "en-US";
  const picks = props.picks ?? NO_PICKS;
  const view = useMemo(
    () => buildResultsView(props.summary, picks, contentUpgradeCopy, locale, props.defense ?? null),
    [props.summary, picks, locale, props.defense],
  );
  const actions = useMemo(() => createResultsActions(bridge), [bridge]);
  const rowCount = view.essenceRows.length;
  const [reveal, setReveal] = useState<RevealState>(() =>
    initialReveal(props.reduceMotion === true || osPrefersReducedMotion(), rowCount),
  );
  const primaryButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    primaryButton.current?.focus();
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

  const wired: ResultsActions = useMemo(
    () => ({
      restart: () => actions.restart(),
      mainMenu: () => actions.mainMenu(),
    }),
    [actions],
  );

  const keyContext = useRef<ResultsKeyContext | null>(null);
  keyContext.current = buildResultsKeyContext(reveal.stage >= REVEAL_FINAL_STAGE, wired, skip);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (keyContext.current === null) return;
      handleResultsKey(
        {
          key: event.key,
          code: event.code,
          repeat: event.repeat,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
          onButton: event.target instanceof HTMLButtonElement,
          preventDefault: () => event.preventDefault(),
        },
        keyContext.current,
      );
    };
    document.addEventListener("keydown", onKeyDown);
    const onButton = (button: number): void => {
      if (keyContext.current !== null) handleResultsPad(button, keyContext.current);
    };
    const stopPad = subscribeMenuPress((buttons) => forEachPress(buttons, onButton));
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      stopPad();
    };
  }, []);

  return (
    <ResultsScreenView
      view={view}
      actions={wired}
      reveal={reveal}
      onSkip={skip}
      {...(props.persistence === undefined ? {} : { persistence: props.persistence })}
      registerPrimary={(element) => {
        primaryButton.current = element;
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
  /** The active UI locale (UI v2 F9); English when absent. */
  readonly locale?: Locale;
}) {
  const open = useRunUiSelector(selectResultsOpen);
  const summary = useRunUiSelector(selectResult);
  const tally = useRunUiSelector(selectTally);
  const defense = useRunUiSelector((state) => state.defense);
  if (!open) return null;
  return (
    <ResultsScreen
      summary={summary}
      picks={tally.picks}
      defense={defense}
      {...(props.locale === undefined ? {} : { locale: props.locale })}
      {...(props.persistence === undefined ? {} : { persistence: props.persistence })}
      {...(props.reduceMotion === undefined ? {} : { reduceMotion: props.reduceMotion })}
    />
  );
}
