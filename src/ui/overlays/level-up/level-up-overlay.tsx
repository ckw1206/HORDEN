/**
 * `ui/overlays/level-up/level-up-overlay` — the level-up modal (`08` §7). Opens when the
 * projection reports `LEVEL_UP` with an offer; lists the candidates; selection by click
 * or the digit keys calls the bridge through {@link LevelUpActions}.
 *
 * Reroll and banish render only while their budget is above zero; there is no disabled
 * stand-in (`AGENTS.md` §5). Skip is always rendered: it has no budget and is always
 * available (`R-9.10`, `08` §7.3).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { selectChoice, selectLevelUpOpen, useRunUiBridge, useRunUiSelector } from "../../store";
import { LEVEL_UP_STRINGS } from "../overlay-strings";
import { createLevelUpActions, type LevelUpActions } from "./level-up-actions";
import { clampIndex, handleLevelUpKey, type LevelUpKeyContext } from "./level-up-keys";
import { buildLevelUpView, offerKey, type LevelUpView } from "./level-up-view";
import { contentUpgradeCopy, type UpgradeCopyResolver } from "./upgrade-copy";

/** The overlay's markup and the handlers it wires to its controls. Pure; no hooks. */
export interface LevelUpOverlayViewProps {
  readonly view: LevelUpView;
  readonly focusedIndex: number;
  readonly actions: LevelUpActions;
  readonly onFocusCard?: (index: number) => void;
  readonly registerCard?: (index: number, element: HTMLButtonElement | null) => void;
}

/** Render the overlay for a view. Every control calls the handler in `actions`. */
export function LevelUpOverlayView(props: LevelUpOverlayViewProps) {
  const { view, actions } = props;
  const focused = view.cards[clampIndex(props.focusedIndex, view.cards.length)];
  return (
    <div
      className="hz-overlay hz-level-up"
      data-source={view.source}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-level-up-title"
      data-testid="level-up-overlay"
    >
      <div className="hz-panel">
        <h2 id="hz-level-up-title" className="hz-title" data-testid="level-up-title">
          {view.source === "round"
            ? LEVEL_UP_STRINGS.roundHeading(view.roundIndex ?? 0)
            : `${LEVEL_UP_STRINGS.heading} ${view.level}`}
        </h2>
        {view.source === "round" ? null : <p className="hz-subtitle">{LEVEL_UP_STRINGS.prompt}</p>}
        <div className="hz-cards">
          {view.cards.map((card, index) => (
            <button
              key={`${card.upgradeDefId}:${card.drawnIndex}`}
              type="button"
              className="hz-card"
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
              onMouseEnter={() => props.onFocusCard?.(index)}
              onClick={() => actions.select(card.upgradeDefId)}
            >
              <span className="hz-card-head">
                {card.hotkey !== null ? <span className="hz-hotkey">{card.hotkey}</span> : null}
                <span className="hz-rarity" data-testid={`level-up-rarity-${index}`}>
                  <span aria-hidden="true">{card.rarityGlyph}</span> {card.rarity}
                </span>
              </span>
              <span className="hz-card-name">{card.name}</span>
              {card.description !== "" ? (
                <span className="hz-card-desc">{card.description}</span>
              ) : null}
              {card.categoryLabel !== null ? (
                <span className="hz-card-tag">{card.categoryLabel}</span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="hz-actions">
          {view.rerolls > 0 ? (
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-testid="level-up-reroll"
              aria-keyshortcuts="R"
              onClick={() => actions.reroll()}
            >
              {LEVEL_UP_STRINGS.reroll} ({view.rerolls}) <span className="hz-hotkey">R</span>
            </button>
          ) : null}
          {view.banishes > 0 && focused !== undefined ? (
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-testid="level-up-banish"
              aria-keyshortcuts="B"
              onClick={() => actions.banish(focused.upgradeDefId)}
            >
              {LEVEL_UP_STRINGS.banish} ({view.banishes}) <span className="hz-hotkey">B</span>
            </button>
          ) : null}
          <button
            type="button"
            className="hz-btn"
            data-variant="secondary"
            data-testid="level-up-skip"
            aria-keyshortcuts="S"
            onClick={() => actions.skip()}
          >
            {LEVEL_UP_STRINGS.skip} <span className="hz-hotkey">S</span>
          </button>
        </div>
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
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <LevelUpOverlayView
      view={view}
      focusedIndex={focusedIndex}
      actions={actions}
      onFocusCard={setFocusedIndex}
      registerCard={(index, element) => {
        cardRefs.current[index] = element;
      }}
    />
  );
}

/** The overlay wired to the store and the bridge. Renders nothing unless `LEVEL_UP` has an offer. */
export function ConnectedLevelUp(props: { readonly resolveCopy?: UpgradeCopyResolver }) {
  const open = useRunUiSelector(selectLevelUpOpen);
  const choice = useRunUiSelector(selectChoice);
  const bridge = useRunUiBridge();
  const resolveCopy = props.resolveCopy ?? contentUpgradeCopy;
  const view = useMemo(
    () => (open && choice !== null ? buildLevelUpView(choice, resolveCopy) : null),
    [open, choice, resolveCopy],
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
