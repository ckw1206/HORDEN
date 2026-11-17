/**
 * `ui/hud/ability-bar` — the dock's slot row (`08` §6.2 H6, H7; UI v3 §5.4): one 56px slot per
 * active ability with its icon (the monogram when the def has none, UI v3 §4.2), level badge
 * and ink cooldown sweep, dashed empty sockets up to `SLOTS_ACTIVE_MAX` (`R-5.1`), and the
 * 72px ultimate slot with its keycap on the corner, read from the binding table (`08` §10.2,
 * `R-5.15`), and its whole seconds left under it while it cools. The ability's name is the
 * slot's accessible name, not drawn text. Read-only display: no slot is focusable (`08` §10.7).
 */

import type { CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { GameIcon } from "../root/kit";
import { selectActiveAbilities, useRunUiSelector, type RunUiState } from "../store";
import { useHudLocale, useHudStrings, useUltimateKey } from "./hud-context";
import {
  buildAbilityBarView,
  buildUltimateView,
  type AbilitySlotView,
  type UltimateView,
} from "./ability-view";

/** The slots of a view. Pure: the same slots always render the same markup. */
export function AbilityBarView({ slots }: { readonly slots: readonly AbilitySlotView[] }) {
  const strings = useHudStrings();
  return (
    <div
      className="hz-dock-slots"
      role="list"
      aria-label={strings.abilities}
      data-testid="hud-abilities"
    >
      {slots.map((slot) =>
        slot.state === "empty" ? (
          <div
            key={slot.index}
            className="hz-slot"
            role="listitem"
            aria-label={strings.emptySlot}
            data-testid={`hud-ability-slot-${slot.index}`}
            data-state="empty"
          />
        ) : (
          <div
            key={slot.index}
            className="hz-slot"
            role="listitem"
            aria-label={`${slot.name}, ${strings.levelShort} ${slot.level}`}
            data-testid={`hud-ability-slot-${slot.index}`}
            data-state="filled"
            data-ability-id={slot.abilityId}
            data-level={slot.level}
            style={{ "--hz-cooldown": slot.cooldownPct } as CSSProperties}
          >
            <span className="hz-slot-art" aria-hidden="true">
              <GameIcon iconId={slot.iconId} name={slot.name} size={36} />
            </span>
            <span className="hz-slot-sweep" aria-hidden="true" />
            <span className="hz-slot-badge" aria-hidden="true">
              {slot.level}
            </span>
          </div>
        ),
      )}
    </div>
  );
}

/** H7: the ultimate slot, gold with a ring when the projection says `ready`. */
export function UltimateSlotView({
  view,
  keyLabel,
}: {
  readonly view: UltimateView;
  readonly keyLabel: string;
}) {
  const strings = useHudStrings();
  const state = view.ready
    ? strings.ready
    : view.secondsText === null
      ? strings.cooldown
      : `${strings.cooldown} ${view.secondsText}`;
  return (
    <div
      className="hz-ult"
      role="img"
      aria-label={`${strings.ultimate}: ${view.name}, ${state}`}
      data-testid="hud-ultimate"
      data-ready={view.ready ? "true" : "false"}
      data-ability-id={view.abilityId}
    >
      <div
        className="hz-slot hz-slot-ult"
        style={{ "--hz-cooldown": view.cooldownPct } as CSSProperties}
      >
        <span className="hz-slot-art" aria-hidden="true">
          <GameIcon iconId={view.iconId} name={view.name} size={46} />
        </span>
        <span className="hz-slot-sweep" aria-hidden="true" />
        {view.secondsText !== null ? (
          <span className="hz-slot-seconds" aria-hidden="true" data-testid="hud-ultimate-seconds">
            {view.secondsText}
          </span>
        ) : null}
        <kbd className="hz-key hz-slot-key" aria-hidden="true" data-testid="hud-ultimate-key">
          {keyLabel}
        </kbd>
      </div>
      <span className="hz-ult-caption" aria-hidden="true">
        {view.ready ? <span className="hz-ult-state">{strings.ready}</span> : null}
      </span>
    </div>
  );
}

/** The bar wired to the store: it redraws when the projection republishes (an edge or the heartbeat). */
export function ConnectedAbilityBar() {
  const rows = useRunUiSelector(selectActiveAbilities);
  const locale = useHudLocale();
  return <AbilityBarView slots={buildAbilityBarView(rows, SLOTS_ACTIVE_MAX, locale)} />;
}

function selectUltimate(state: RunUiState) {
  return state.projection?.ultimate ?? null;
}

/** H7 wired to the store. */
export function ConnectedUltimate() {
  const ultimate = useRunUiSelector(useShallow(selectUltimate));
  const keyLabel = useUltimateKey();
  const locale = useHudLocale();
  if (ultimate === null) return null;
  return <UltimateSlotView view={buildUltimateView(ultimate, locale)} keyLabel={keyLabel} />;
}
