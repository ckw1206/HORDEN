/**
 * `ui/hud/ability-bar` — the ability bar (`08` §6.2 H6, anchored bottom-centre): one slot
 * per active ability showing its name, level and a cooldown sweep, and empty sockets up to
 * `SLOTS_ACTIVE_MAX` (`R-5.1`). Read-only display: no slot is focusable (`08` §10.7).
 */

import type { CSSProperties } from "react";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { selectActiveAbilities, useRunUiSelector } from "../store";
import { HUD_STRINGS } from "./hud-strings";
import { buildAbilityBarView, type AbilitySlotView } from "./ability-view";

/** The slots of a view. Pure: the same slots always render the same markup. */
export function AbilityBarView({ slots }: { readonly slots: readonly AbilitySlotView[] }) {
  return (
    <div
      className="hz-hud-bottom-centre"
      role="list"
      aria-label={HUD_STRINGS.abilities}
      data-testid="hud-abilities"
    >
      {slots.map((slot) =>
        slot.state === "empty" ? (
          <div
            key={slot.index}
            className="hz-slot"
            role="listitem"
            aria-label={HUD_STRINGS.emptySlot}
            data-testid={`hud-ability-slot-${slot.index}`}
            data-state="empty"
          />
        ) : (
          <div
            key={slot.index}
            className="hz-slot"
            role="listitem"
            aria-label={`${slot.name}, ${HUD_STRINGS.levelShort} ${slot.level}`}
            data-testid={`hud-ability-slot-${slot.index}`}
            data-state="filled"
            data-ability-id={slot.abilityId}
            data-level={slot.level}
            style={{ "--hz-cooldown": slot.cooldownPct } as CSSProperties}
          >
            <span className="hz-slot-sweep" aria-hidden="true" />
            <span className="hz-slot-name">{slot.name}</span>
            <span className="hz-slot-level">
              {HUD_STRINGS.levelShort} {slot.level}
            </span>
          </div>
        ),
      )}
    </div>
  );
}

/** The bar wired to the store: it redraws when the projection republishes (an edge or the heartbeat). */
export function ConnectedAbilityBar() {
  const rows = useRunUiSelector(selectActiveAbilities);
  return <AbilityBarView slots={buildAbilityBarView(rows, SLOTS_ACTIVE_MAX)} />;
}
