/**
 * `ui/hub/character-preview` — the camp portrait: the selected class's 3D model, idling and
 * turning slowly (`23` §8, `08` §3.2). The flat chip shows only when WebGL is unavailable or the
 * model did not load, so the stage never flashes a picture other than the model; a locked creature's model is
 * desaturated, as its chip is. The canvas is the render layer's own; the UI passes a model id and reads
 * nothing back. The canvas fills the stage and follows its size; the render layer frames the
 * model so its feet land on the stage's feet line (`--feet`) at any size.
 */

import { useEffect, useRef, useState } from "react";
import { CHARACTER_FILE_OF_MODEL_ID, createCharacterPreview } from "@/render/scene";
import { CreatureChip } from "./collection/creature-chip";

export function CharacterPortrait(props: { readonly modelId: string; readonly locked: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const file = CHARACTER_FILE_OF_MODEL_ID[props.modelId];
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const element = host.current;
    setFallback(false);
    if (element === null || file === undefined) {
      setFallback(true);
      return;
    }
    const preview = createCharacterPreview(
      element,
      file,
      import.meta.env.BASE_URL,
      undefined,
      undefined,
      () => setFallback(true),
    );
    if (preview === null) setFallback(true);
    return () => preview?.dispose();
  }, [file]);
  return (
    <div className="hz-portrait-stack">
      {fallback ? <CreatureChip modelId={props.modelId} locked={props.locked} /> : null}
      <div
        className={props.locked ? "hz-portrait-model hz-portrait-locked" : "hz-portrait-model"}
        ref={host}
        data-testid="camp-portrait-model"
      />
    </div>
  );
}
