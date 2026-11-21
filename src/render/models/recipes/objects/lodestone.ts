/**
 * `render/models/recipes/objects/lodestone` — the Lodestone (`R-23.29`) and the Mending Sigil
 * (`R-23.31`) pickups.
 *
 * The Lodestone is a dark iron U-shaped magnet, its two poles tipped in the rare-drop blue, with
 * a small blue crystal floating between them. The Mending Sigil is a pale disc set with a gold
 * cross and a heal-green jewel. Both are built at unit size and centred on the pivot like the
 * other pickups; `render/scene/loot-actors` gives each its beam. Pickups are unlit with no outline
 * (`16` §12.4), so each part takes a token that contrasts with its neighbour.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { PICKUP_DIAMETER_M, bobOnly, scaledPart } from "./dims";

const d = PICKUP_DIAMETER_M;

/** `R-23.29` — the magnet: a bar over two legs, the poles' tips and the crystal between. */
export const LODESTONE: ModelRecipe = {
  meshKind: MESH_KIND.LOOT_LODESTONE,
  id: "loot_lodestone",
  parts: [
    scaledPart(d, "box", [2.1, 0.5, 0.5], [0, 0.6, 0], "ink"),
    scaledPart(d, "box", [0.5, 1.3, 0.5], [-0.8, -0.1, 0], "ink"),
    scaledPart(d, "box", [0.5, 1.3, 0.5], [0.8, -0.1, 0], "ink"),
    scaledPart(d, "box", [0.56, 0.4, 0.56], [-0.8, -0.95, 0], "drop.rare"),
    scaledPart(d, "box", [0.56, 0.4, 0.56], [0.8, -0.95, 0], "drop.rare"),
    scaledPart(d, "octahedron", [0.45, 0.7, 0.45], [0, -0.6, 0], "drop.rare"),
  ],
  outline: "none",
  anim: bobOnly(0),
};

/** `R-23.31` — the sigil: a standing disc, a cross across its face and a jewel at the centre. */
export const MENDING_SIGIL: ModelRecipe = {
  meshKind: MESH_KIND.LOOT_MENDING_SIGIL,
  id: "loot_mending_sigil",
  parts: [
    scaledPart(d, "cylinder", [1.8, 0.25, 1.8], [0, 0, 0], "drop.common", [90, 0, 0]),
    scaledPart(d, "box", [1.4, 0.3, 0.1], [0, 0, -0.16], "flower_gold"),
    scaledPart(d, "box", [0.3, 1.4, 0.1], [0, 0, -0.16], "flower_gold"),
    scaledPart(d, "octahedron", [0.5, 0.5, 0.3], [0, 0, -0.24], "orb_heal"),
  ],
  outline: "none",
  anim: bobOnly(0),
};
