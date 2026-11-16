/**
 * `ui/hub/collection/creature-chip` — the still picture of a creature's class (`08` §3.2,
 * §4.2): HTML and CSS only, never a canvas. It is the class model's committed head-and-shoulders
 * icon (`23` §8) when the class has one, and the CSS silhouette when it has none. Locked chips
 * are desaturated but identifiable.
 */

import { CHARACTER_FILE_OF_MODEL_ID } from "@/render/scene";

import { chipTokens } from "./chip-palette";

export function CreatureChip(props: { readonly modelId: string; readonly locked: boolean }) {
  chipTokens(props.modelId);
  const file = CHARACTER_FILE_OF_MODEL_ID[props.modelId];
  return (
    <span
      className={`hz-silhouette hz-silhouette-${props.modelId}${file === undefined ? "" : " hz-has-icon"}`}
      data-locked={props.locked ? "true" : "false"}
      data-testid="creature-chip"
      aria-hidden="true"
    >
      <span className="hz-silhouette-ear" />
      <span className="hz-silhouette-body" />
      <span className="hz-silhouette-belly" />
      {file === undefined ? null : (
        <img
          className="hz-class-icon"
          src={`${import.meta.env.BASE_URL}assets/models/characters/${file}-icon.png`}
          alt=""
          draggable={false}
        />
      )}
    </span>
  );
}
