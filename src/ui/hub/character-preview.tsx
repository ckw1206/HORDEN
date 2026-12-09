/**
 * `ui/hub/character-preview` — the camp portrait: the selected class's 3D model, idling and
 * turning slowly (`23` §8, `08` §3.2). The flat chip shows while the model loads and when
 * WebGL is unavailable, so the screen is never empty; a locked creature's model is
 * desaturated, as its chip is. The canvas is the render layer's own; the UI passes a model id and reads
 * nothing back.
 */

import { useEffect, useRef, useState } from "react";
import { CHARACTER_FILE_OF_MODEL_ID, createCharacterPreview } from "@/render/scene";
import { CreatureChip } from "./collection/creature-chip";

/** The preview canvas in CSS px; the stage disc in `hub-css` sits under the model's feet. */
const PREVIEW_SIZE = { width: 300, height: 360 };

export function CharacterPortrait(props: { readonly modelId: string; readonly locked: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const file = CHARACTER_FILE_OF_MODEL_ID[props.modelId];
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = host.current;
    setReady(false);
    if (element === null || file === undefined) return;
    const preview = createCharacterPreview(
      element,
      file,
      import.meta.env.BASE_URL,
      PREVIEW_SIZE,
      () => setReady(true),
    );
    return () => preview?.dispose();
  }, [file]);
  return (
    <div className="hz-portrait-stack">
      {ready ? null : <CreatureChip modelId={props.modelId} locked={props.locked} />}
      <div
        className={props.locked ? "hz-portrait-model hz-portrait-locked" : "hz-portrait-model"}
        ref={host}
        data-testid="camp-portrait-model"
      />
    </div>
  );
}
