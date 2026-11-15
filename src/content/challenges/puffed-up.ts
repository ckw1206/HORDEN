/** `puffed_up` — Puffed Up (R-1.18). Render only: hit areas keep their size. */

import { PUFFED_UP_RENDER_SCALE } from "./constants";
import type { ChallengeModifierDef } from "./types";

export const puffedUp: ChallengeModifierDef = {
  id: "puffed_up",
  displayName: "Puffed Up",
  description:
    "Every enemy is inflated like a party balloon. Only the look: they are no easier to hit.",
  nameZhHant: "氣球大軍",
  descriptionZhHant: "每個敵人都像派對氣球一樣膨脹。只是看起來而已：它們並沒有更好打中。",
  effects: { enemyRenderScale: PUFFED_UP_RENDER_SCALE },
};
