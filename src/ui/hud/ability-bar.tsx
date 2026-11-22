/**
 * `ui/hud/ability-bar` — the dock's slot row (`08` §6.2 H6, H7; UI v3 §5.4): one 56px slot per
 * active ability with its icon (the monogram when the def has none, UI v3 §4.2), level badge
 * and ink cooldown sweep, dashed empty sockets up to `SLOTS_ACTIVE_MAX` (`R-5.1`), and the
 * 72px ultimate slot with its prompt on the corner (`InputPrompt`: the key or the button, `R-33.11`), and its whole seconds left under it while it cools. The ability's name is the
 * slot's accessible name, not drawn text. Read-only display: no slot is focusable (`08` §10.7).
 */

import type { CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { GameIcon, InputPrompt } from "../root/kit";
import {
  selectActiveAbilities,
  selectArrowAttribute,
  useRunUiSelector,
  type RunUiState,
} from "../store";
import { useHudLocale, useHudStrings } from "./hud-context";
import {
  buildAbilityBarView,
  buildArrowAttributeView,
  buildUltimateView,
  type AbilitySlotView,
  type ArrowAttributeView,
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
export function UltimateSlotView({ view }: { readonly view: UltimateView }) {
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
        <InputPrompt action="ultimate" className="hz-slot-key" testId="hud-ultimate-key" hidden />
      </div>
      <span className="hz-ult-caption" aria-hidden="true">
        {view.ready ? <span className="hz-ult-state">{strings.ready}</span> : null}
      </span>
    </div>
  );
}

/**
 * `R-21.14`: the arrow attribute badge, its own socket beside the skill slots: the active
 * attribute's icon, its name as the accessible name. Nothing draws while no attribute is active.
 */
export function ArrowAttributeBadgeView({ view }: { readonly view: ArrowAttributeView | null }) {
  const strings = useHudStrings();
  if (view === null) return null;
  return (
    <div
      className="hz-slot hz-slot-attr"
      role="img"
      aria-label={`${strings.arrowAttribute}: ${view.name}`}
      title={view.name}
      data-testid="hud-arrow-attribute"
      data-attribute-id={view.attributeId}
    >
      <span className="hz-slot-art" aria-hidden="true">
        <GameIcon iconId={view.iconId} name={view.name} size={26} />
      </span>
    </div>
  );
}

/** The bar wired to the store: it redraws when the projection republishes (an edge or the heartbeat). */
export function ConnectedAbilityBar() {
  const rows = useRunUiSelector(selectActiveAbilities);
  const attribute = useRunUiSelector(selectArrowAttribute);
  const locale = useHudLocale();
  return (
    <>
      <AbilityBarView slots={buildAbilityBarView(rows, SLOTS_ACTIVE_MAX, locale)} />
      <ArrowAttributeBadgeView view={buildArrowAttributeView(attribute, locale)} />
    </>
  );
}

function selectUltimate(state: RunUiState) {
  return state.projection?.ultimate ?? null;
}

/** H7 wired to the store. */
export function ConnectedUltimate() {
  const ultimate = useRunUiSelector(useShallow(selectUltimate));
  const locale = useHudLocale();
  if (ultimate === null) return null;
  return <UltimateSlotView view={buildUltimateView(ultimate, locale)} />;
}
