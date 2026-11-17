# Nature props — source record

- **Pack:** Nature Kit 2.1 by Kenney (www.kenney.nl), https://kenney.nl/assets/nature-kit
- **Licence:** CC0 1.0, verbatim in `LICENSE.txt` (no attribution needed; recorded anyway).
- **Taken:** `Models/GLTF format/*.glb` from `kenney_nature-kit.zip`, downloaded by the repository
  owner, November 2026. Used: `tree_default`, `tree_oak`, `tree_tall`, `tree_pineTallA`,
  `tree_thin`, `plant_bushLarge`, `grass_leafs`, `flower_purpleA`, `flower_yellowA`,
  `flower_redA`, `rock_largeA`, `rock_tallA`, `log_large`, `stump_round`, `stump_old`,
  `stone_tallA`, `stone_tallE`, `stone_largeA`, `stone_smallA`.
- **Changed:** `tools/models/props/nature.py` (Blender, background mode) re-assigns every material
  to a palette-slot colour (`slot_<token>`), drops the leaf faces of the three dead trees, rescales
  each model to its authored size in metres, puts the pivot at the base centre, keeps flat facets,
  strips textures and UVs, and compresses with meshopt. One `.glb` per prop; the file name is the
  prop id (`render/models` `nature-props`). Decision record: `docs/design/DECISIONS.md` D-522.
