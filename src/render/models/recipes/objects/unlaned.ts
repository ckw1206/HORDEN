/**
 * `render/models/recipes/objects/unlaned` — the recipe shape for models without a snapshot lane.
 *
 * Props and the portal are not mesh-kind lanes (`16` §12.1 lists none for them): the
 * renderer places props from the region's decoration list and the portal as its own
 * mesh (`09` §3.1). They carry everything a {@link ModelRecipe} does except `meshKind`.
 */

import type { ModelRecipe } from "../../types";

/** A recipe whose model is not drawn through a mesh-kind lane. */
export type UnlanedRecipe = Omit<ModelRecipe, "meshKind">;
