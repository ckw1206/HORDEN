/**
 * `ui/overlays/level-up/level-up-overlay` — the level-up modal (`08` §7). Opens when the
 * projection reports `LEVEL_UP` with an offer; lists the candidates; selection by click
 * or the digit keys calls the bridge through {@link LevelUpActions}.
 *
 * Reroll and Banish are always rendered; while their budget is 0 they are disabled and read
 * "No rerolls" / "No banishes", the legal partial state of `08` §7.3. Skip is always enabled
 * and always shows its keycap (`R-9.10`). There is no close; `Esc` skips the offer
 * (`08` §7.4).
 *
 * Cards deal in, in drawn order (UI v2 §7), on the first offer this overlay shows; a queued
 * next level or a reroll reopens with no entry motion (`08` §7.6). Reduced motion is the CSS
 * media query's job.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  selectActiveAbilities,
  selectChoice,
  selectLevelUpOpen,
  selectTally,
  subscribeMenuPress,
  useRunUiBridge,
  useRunUiSelector,
} from "../../store";
import { GameIcon, InputPrompt, type Locale } from "../../root/kit";
import { LEVEL_UP_CSS } from "./level-up-css";
import { createLevelUpActions, type LevelUpActions } from "./level-up-actions";
import { forEachPress } from "@/services/input";
import {
  clampIndex,
  handleLevelUpKey,
  handleLevelUpPad,
  type LevelUpKeyContext,
} from "./level-up-keys";
import { buildLevelUpView, offerKey, type LevelUpView } from "./level-up-view";
import { contentUpgradeCopy, type UpgradeCopyResolver } from "./upgrade-copy";

/** The overlay's markup and the handlers it wires to its controls. Pure; no hooks. */
export interface LevelUpOverlayViewProps {
  readonly view: LevelUpView;
  readonly focusedIndex: number;
  readonly actions: LevelUpActions;
  readonly onFocusCard?: (index: number) => void;
  /** Hover moves real focus too, so one card holds the ring (`08` §7.4 "hover / click: focus"). */
  readonly onHoverCard?: (index: number) => void;
  readonly registerCard?: (index: number, element: HTMLButtonElement | null) => void;
  /** Play the deal-in; false for a queued reopen (`08` §7.6). */
  readonly dealIn?: boolean;
}

/**
 * An XP level-up heading ends in the level, which the canvas draws as a gold chip; a heading
 * that does not end in it (a round-end line, another locale's word order) stays whole.
 */
function splitLevelHeading(view: LevelUpView): { title: string; level: string | null } {
  const level = String(view.level);
  if (view.source !== "level" || !view.heading.endsWith(` ${level}`)) {
    return { title: view.heading, level: null };
  }
  return { title: view.heading.slice(0, -level.length - 1), level };
}

/** Render the overlay for a view. Every control calls the handler in `actions`. */
export function LevelUpOverlayView(props: LevelUpOverlayViewProps) {
  const { view, actions } = props;
  const focused = view.cards[clampIndex(props.focusedIndex, view.cards.length)];
  const headingParts = splitLevelHeading(view);
  return (
    <div
      className="hz-overlay hz-level-up hz-v2"
      lang={view.locale}
      data-source={view.source}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-level-up-title"
      data-testid="level-up-overlay"
    >
      <style>{LEVEL_UP_CSS}</style>
      <header className="hz-level-up-head">
        <h2 id="hz-level-up-title" className="hz-level-up-title" data-testid="level-up-title">
          {headingParts.title}
          {headingParts.level === null ? null : (
            <>
              {" "}
              <span className="hz-level-up-level">{headingParts.level}</span>
            </>
          )}
        </h2>
        {view.prompt === null ? null : <p className="hz-level-up-prompt">{view.prompt}</p>}
      </header>
      <div className="hz-cards" data-deal={props.dealIn === true ? "in" : "none"}>
        {view.cards.map((card, index) => (
          <button
            key={`${card.upgradeDefId}:${card.drawnIndex}`}
            type="button"
            className="hz-card"
            style={{ "--hz-deal-i": index } as CSSProperties}
            data-testid={`level-up-card-${index}`}
            data-upgrade-id={card.upgradeDefId}
            data-rarity={card.rarity}
            data-kind={card.category ?? undefined}
            data-focused={focused === card ? "true" : "false"}
            aria-keyshortcuts={card.hotkey ?? undefined}
            ref={(element) => {
              props.registerCard?.(index, element);
            }}
            onFocus={() => props.onFocusCard?.(index)}
            onMouseEnter={() => (props.onHoverCard ?? props.onFocusCard)?.(index)}
            onClick={() => actions.select(card.upgradeDefId)}
          >
            <span className="hz-card-head">
              {card.hotkey !== null ? (
                <InputPrompt action="cardPick" index={index} padHidden={focused !== card} />
              ) : null}
              <span
                className="hz-tag"
                data-rarity={card.rarity}
                data-testid={`level-up-rarity-${index}`}
              >
                <span aria-hidden="true">{card.rarityGlyph}</span> {card.rarityLabel}
              </span>
            </span>
            <span className="hz-card-id">
              <span className="hz-card-icon" aria-hidden="true">
                <GameIcon iconId={card.iconId} name={card.name} size={52} />
              </span>
              <span className="hz-card-name">{card.name}</span>
              {card.levelLine !== null ? (
                <span
                  className="hz-card-level"
                  data-kind={card.levelKind ?? undefined}
                  data-testid={`level-up-level-${index}`}
                >
                  {card.levelLine}
                </span>
              ) : null}
            </span>
            <span className="hz-card-effect">{card.effectText ?? card.description}</span>
            {card.compare !== null ? (
              <span className="hz-card-compare" data-testid={`level-up-compare-${index}`}>
                {card.compare.now !== null ? (
                  <>
                    <span>{card.compare.now}</span>
                    <span aria-hidden="true"> → </span>
                  </>
                ) : null}
                <strong>{card.compare.next}</strong>
              </span>
            ) : null}
            {card.rangeLine !== null ? (
              <span className="hz-card-desc" data-testid={`level-up-range-${index}`}>
                {card.rangeLine}
              </span>
            ) : null}
            {card.effectText !== null && card.description !== "" ? (
              <span className="hz-card-desc">{card.description}</span>
            ) : null}
            {card.categoryLabel !== null ? (
              <span className="hz-tag" data-kind="category">
                {card.categoryLabel}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <div className="hz-level-up-actions">
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="level-up-reroll"
          aria-keyshortcuts="R"
          disabled={view.rerolls <= 0}
          onClick={() => actions.reroll()}
        >
          {view.rerollLabel}
          {view.rerolls > 0 ? <InputPrompt action="reroll" /> : null}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="level-up-banish"
          aria-keyshortcuts="B"
          disabled={view.banishes <= 0 || focused === undefined}
          onClick={() => {
            if (focused !== undefined) actions.banish(focused.upgradeDefId);
          }}
        >
          {view.banishLabel}
          {view.banishes > 0 ? <InputPrompt action="banish" /> : null}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="level-up-skip"
          aria-keyshortcuts="Escape"
          onClick={() => actions.skip()}
        >
          {view.skipLabel}
          <InputPrompt action="skip" />
        </button>
      </div>
    </div>
  );
}

/**
 * The overlay with its behaviour: focus moves to card 1 on open and on each new offer and
 * returns to the previously focused element on close (`08` §10.7); keys go through
 * {@link handleLevelUpKey}.
 */
export function LevelUpOverlay(props: {
  readonly view: LevelUpView;
  readonly actions: LevelUpActions;
}) {
  const { view, actions } = props;
  const [focusedIndex, setFocusedIndex] = useState(0);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const key = offerKey(view);
  const firstKey = useRef(key);

  const focusCard = (index: number): void => {
    setFocusedIndex(index);
    cardRefs.current[index]?.focus();
  };

  const keyContext = useRef<LevelUpKeyContext | null>(null);
  keyContext.current = { view, focusedIndex, actions, focusCard };

  useEffect(() => {
    const previous = document.activeElement;
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  useEffect(() => {
    setFocusedIndex(0);
    cardRefs.current[0]?.focus();
  }, [key]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (keyContext.current !== null) handleLevelUpKey(event, keyContext.current);
    };
    document.addEventListener("keydown", onKeyDown);
    const onButton = (button: number): void => {
      if (keyContext.current !== null) handleLevelUpPad(button, keyContext.current);
    };
    const stopPad = subscribeMenuPress((buttons) => forEachPress(buttons, onButton));
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      stopPad();
    };
  }, []);

  return (
    <LevelUpOverlayView
      view={view}
      focusedIndex={focusedIndex}
      actions={actions}
      dealIn={key === firstKey.current}
      onFocusCard={setFocusedIndex}
      onHoverCard={focusCard}
      registerCard={(index, element) => {
        cardRefs.current[index] = element;
      }}
    />
  );
}

/** The overlay wired to the store and the bridge. Renders nothing unless `LEVEL_UP` has an offer. */
export function ConnectedLevelUp(props: {
  readonly resolveCopy?: UpgradeCopyResolver;
  /** The active UI locale (UI v2 F9); English when absent. */
  readonly locale?: Locale;
}) {
  const locale = props.locale ?? "en-US";
  const open = useRunUiSelector(selectLevelUpOpen);
  const choice = useRunUiSelector(selectChoice);
  const activeAbilities = useRunUiSelector(selectActiveAbilities);
  const tally = useRunUiSelector(selectTally);
  const bridge = useRunUiBridge();
  const resolveCopy = props.resolveCopy ?? contentUpgradeCopy;
  const view = useMemo(
    () =>
      open && choice !== null
        ? buildLevelUpView(choice, resolveCopy, { activeAbilities, picks: tally.picks }, locale)
        : null,
    [open, choice, resolveCopy, activeAbilities, tally.picks, locale],
  );
  const key = view === null ? null : offerKey(view);
  // One actions object per offer, so the resolved latch resets exactly when the offer changes.
  const cached = useRef<{ key: string; actions: LevelUpActions } | null>(null);
  if (view !== null && key !== null && cached.current?.key !== key) {
    cached.current = { key, actions: createLevelUpActions(bridge, view) };
  }
  const actions = view === null ? null : (cached.current?.actions ?? null);
  if (view === null || actions === null) return null;
  return <LevelUpOverlay view={view} actions={actions} />;
}
