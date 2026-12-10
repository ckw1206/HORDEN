/**
 * `ui/hub/character-preview` — the camp portrait: the selected class's 3D model, idling and
 * turning slowly (`23` §8, `08` §3.2). The flat chip shows while the model loads and when
 * WebGL is unavailable, so the screen is never empty; a locked creature's model is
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
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = host.current;
    setReady(false);
    if (element === null || file === undefined) return;
    const preview = createCharacterPreview(element, file, import.meta.env.BASE_URL, undefined, () =>
      setReady(true),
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
