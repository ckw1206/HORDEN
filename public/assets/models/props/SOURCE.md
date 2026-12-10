# Map props: source record

- **Source:** original work. Every prop is built from numbers by `tools/models/props/nature.py`
  (Blender, background mode) with the shared shape kit `tools/models/kit.py`. Nothing is imported or
  downloaded, so no third-party licence applies. The Kenney Nature Kit props these replace
  (`docs/design/DECISIONS.md` D-522) are no longer in the repository.
- **Form:** flat facets, one `slot_<token>` material per palette colour used (read from
  `src/render/models/palette.ts`), pivot at the base centre, positions on a 1/256 m grid, no normals
  (the game computes one per facet), meshopt compression, no textures.
- **Files:** one `.glb` per prop; the file name is the prop id (`render/models` `nature-props`).
  A rebuild writes the same bytes. Decision record: `docs/design/DECISIONS.md` D-625.
