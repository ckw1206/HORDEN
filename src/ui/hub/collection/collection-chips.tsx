/**
 * `ui/hub/collection/collection-chips` — the large C11 chips of the Collection (`08` §4.2; UI
 * v3 §5.3): portrait, name, class tag and an Unlocked / Locked tag; a locked chip adds the lock
 * glyph and the `UnlockDef` requirement text. A native radio group, like Camp's roster, so the
 * arrow keys move the selection and a locked chip stays selectable to inspect it.
 */

import { Glyph } from "../../root/kit";
import type { HubStrings } from "../hub-strings";
import type { CreatureCardView } from "../hub-view";
import { CreatureChip } from "./creature-chip";

export interface CollectionChipsProps {
  readonly cards: readonly CreatureCardView[];
  readonly selectedId: string;
  readonly onSelect: (creatureId: string) => void;
  readonly strings: HubStrings;
  /** Gives the selected chip the screen's initial focus. */
  readonly autofocus?: boolean;
}

export function CollectionChips({
  cards,
  selectedId,
  onSelect,
  strings,
  autofocus = false,
}: CollectionChipsProps) {
  return (
    <div role="radiogroup" aria-label={strings.roster} className="hz-roster">
      {cards.map((entry) => (
        <label
          key={entry.id}
          className="hz-roster-card hz-collection-chip"
          data-testid={`collection-${entry.id}`}
          data-locked={entry.locked ? "true" : "false"}
          data-selected={entry.id === selectedId ? "true" : "false"}
        >
          <input
            type="radio"
            className="hz-visually-hidden"
            name="hz-collection"
            checked={entry.id === selectedId}
            data-autofocus={autofocus && entry.id === selectedId ? "true" : undefined}
            data-testid={`collection-${entry.id}-radio`}
            onChange={() => onSelect(entry.id)}
          />
          <CreatureChip modelId={entry.modelId} locked={entry.locked} />
          <span className="hz-roster-name">{entry.name}</span>
          <span
            className="hz-tag"
            data-kind="category"
            data-testid={`collection-class-${entry.id}`}
          >
            {entry.className}
          </span>
          <span
            className="hz-tag"
            data-kind="status"
            data-state={entry.locked ? "locked" : "unlocked"}
            data-testid={`collection-status-${entry.id}`}
          >
            {entry.locked ? <Glyph name="lock" size={12} /> : null}
            {entry.locked ? strings.locked : strings.unlocked}
          </span>
          {entry.locked ? (
            <span className="hz-collection-req" data-testid={`collection-req-${entry.id}`}>
              {entry.requirement}
            </span>
          ) : null}
        </label>
      ))}
    </div>
  );
}
