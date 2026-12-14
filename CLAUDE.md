# CLAUDE.md

Read `AGENTS.md` first (the operating manual for every session). This file adds the locked skill-VFX decisions.

## Skill VFX: locked decisions (owner, 2026-12-09; design: `docs/design/23-skill-vfx-redesign-spec.md`)

Quality bar: every skill effect has a Core layer, a Flow/Shell layer and an Environment layer; custom shaders with a
3-stop Rim / Body / Hot Core ramp, depth-based soft intersections and a screen-space distortion pass; procedural GPU
particles and SDF shapes; strict pooling, fixed light budget, shader pre-compile and explicit disposal. Hybrid rule:
baked Blender flipbooks/textures for organic shapes (plumes, smoke, splashes, shatter masks, rune decals), procedural
shaders for ribbons, trails, distortion, glows, Fresnel shells and debris; a baked texture's greyscale always feeds the
ramp, soft depth and bloom, never a raw unlit PNG.

1. **Horde-scale pipeline:** one shared half-resolution `DistortionPass` for all active effects; zero dynamic lights on
   normal skills (HDR emissive + bloom + additive ground decals only); strict `InstancedMesh` and material batching,
   2-3 draw calls at most per normal skill.
2. **Ultimates:** four. Mage = Pyre Cataclysm (meteor), Archer = Quickening Gale (tornado to the sky), Warrior =
   Sundering Arc (giant crescent), Verdant Maw (4th ultimate) with a Poison + Earth palette (`#1f592c / #6fcf3a /
#eaffd6` and `#543d22 / #8a6a3c / #e6c88a`), erupting fissure decals, instanced jagged maw/thorns and a baked
   spore/mist flipbook base.
3. **Ultimate budget:** up to 12 draw calls, 1 shared distortion shockwave, 1 pre-pooled `PointLight` per ultimate,
   parked at intensity 0 at boot and never added or removed at runtime.
4. **Art direction:** keep the high-contrast moody backdrop so effects read in hordes, but push the world toward a
   stylised, hand-painted / gradient look rather than dark realism. Distortion stays subtle and masked to shockwaves
   and cores.
5. **Quality tiers:** `HIGH` and `LOW`. `LOW` disables the depth pre-pass, the distortion pass and bloom, cuts particle
   counts to 35%, and keeps the 3-stop shaders.
6. **Production order:** the four ultimate Blender assets and flipbooks first (they fix the UV conventions and visual
   benchmark), then normal skills hero by hero, reusing the shared shaders and atlases.

Pushes and PRs still need the owner; local commits are fine. Run targeted tests per step; full suite and Playwright
once before the combined PR.

## Models, characters and environment (owner, 2026-12-09)

1. **Texture-free toon + rim:** characters, horde enemies and environment props use texture-free toon shading with a Fresnel
   rim light, driven by vertex colours, palette colours and shading bands. Image textures are reserved for VFX
   (flipbooks, noise masks, decals). Exception (D-702): the Mage keeps one base-colour texture. Keep terrain and horde enemies muted and lower in saturation so heroes and HDR
   3-stop VFX stay readable.
2. **Horde-scale rendering:** `InstancedMesh` is the default for horde enemies, repeated props and clutter. Use
   `BatchedMesh` only when profiling shows it cuts draw calls across distinct geometries. All enemy blob shadows go through
   one shared `InstancedMesh` decal for the whole horde; no per-enemy shadow meshes or dynamic shadow casters. Hit flashes
   and elemental tints are per-instance attributes (`aFlash`, `aTint`), never cloned or swapped materials. Temporary
   procedural stand-ins are compound silhouettes merged with `mergeGeometries` and vertex colours, not bare capsules or
   boxes.
3. **Assets:** `.glb` follows 1 unit = 1 m, pivot at bottom-centre `(0, 0, 0)`, forward +Z (`09` §11.3). Meshopt
   compression by default; Draco only for a specific asset that needs it.
4. **Backlog:** a central `AssetLoader` that configures `MeshoptDecoder`, applies the toon + rim shader automatically and
   enforces explicit disposal (`disposeHierarchy`). Today loading is spread across `render/models/gltf.ts`, nature props and
   effects; this is a separate small refactor, not part of the VFX work.

## Skills

`.claude/skills/ponytail/` (vendored, see its `SOURCE.md`) is the lazy-senior-dev skill: smallest complete change,
reuse before writing. It never overrides the rules in this file or `AGENTS.md` (tests, decision ids, VFX/art decisions).
