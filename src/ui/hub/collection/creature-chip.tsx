/**
 * `ui/hub/collection/creature-chip` — the still 2D silhouette of a creature (`08` §3.2,
 * §4.2): HTML and CSS only, never a canvas. Locked chips are desaturated but identifiable.
 */

import { chipTokens } from "./chip-palette";

export function CreatureChip(props: { readonly modelId: string; readonly locked: boolean }) {
  chipTokens(props.modelId);
  return (
    <span
      className={`hz-silhouette hz-silhouette-${props.modelId}`}
      data-locked={props.locked ? "true" : "false"}
      data-testid="creature-chip"
      aria-hidden="true"
    >
      <span className="hz-silhouette-ear" />
      <span className="hz-silhouette-body" />
      <span className="hz-silhouette-belly" />
    </span>
  );
}
