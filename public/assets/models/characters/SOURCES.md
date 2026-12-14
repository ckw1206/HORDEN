# Character models: sources and licences

The Mage (`mage.glb`, `mage-staff.glb`) is described in the last section. The Archer and the
Warrior are built from three CC0 packs by Quaternius, combined and
changed by committed Blender scripts (`tools/models/`, run with `tools/models/build.sh`;
`docs/design/23-model-standard.md` §8, §11). Each pack's licence file is in `licenses/`
(CC0 1.0 Universal, public-domain dedication).

| Pack (Standard tier)                | Official page                                                                                                      | What is used                                                                                                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Universal Base Characters           | https://quaternius.com/packs/universalbasecharacters.html                                                          | the male and female body (head only; the outfit covers the rest) and the eyes and eyebrows                                                                                                                            |
| Modular Character Outfits – Fantasy | https://quaternius.com/packs/modularcharacteroutfitsfantasy.html                                                   | the Peasant outfit parts, the Ranger outfit parts, the ranger hood and pauldron                                                                                                                                       |
| Universal Animation Library         | https://quaternius.com/packs/universalanimationlibrary.html                                                        | `UAL1_Standard.glb`: idle, walk, jog, sprint, jump (start, loop, land), roll, sword attack, punch, spell (shoot, enter, exit), hit and death clips; `UAL1_Standard_RM.glb` (root motion) only to measure stride speed |
| Medieval Weapons                    | https://quaternius.com/packs/medievalweapons.html (CC0; no licence file in the download, see `../LICENSE-NOTE.md`) | `Sword` and `Shield_Heater` (Warrior), `Bow_Wooden` and `Arrow` (Archer)                                                                                                                                              |

Downloaded from the itch.io pages those pages link to, free tier, by the repository owner, in
November 2026.

## What the scripts change

- Heads are cut from the base body; hair is not used.
- Leaf bones are folded into their parents (65 bones become 53); the fingers keep their three bones
  each and their geometry; the joint bones are renamed to the standard's names (`head`, `arm_l`,
  `arm_r`, `leg_l`, `leg_r`).
- Eyes: the source eye mesh, its faces painted white, iris or pupil by the region of the source eye
  texture they fall in (palette slots, no image kept). Nothing is drawn or modelled for them here.
- Textures are dropped; every piece takes one flat palette-slot colour (`slot_<name>`).
- Each piece is decimated so a model has at most `MODEL_PLAYER_TRIANGLES_MAX` triangles; the hands
  are decimated apart from the sleeves so the fingers stay; the shield and sword are cleaned of
  coincident vertices and zero-area faces first.
- Authored here, original: the Warrior's cuirass, helm (a dome, a brim and a crest), bracers, greaves and belt; the Archer's
  quiver and its bow-draw `attack` clip (the library has none); (the Mage's parts are below).
- Exported as `.glb` with meshopt compression.

## Animation clips and the stride measurement (`R-27.9`, `R-27.10`)

Every clip of a class file is sampled from the library at its own 30 frames per second by
`tools/models/common.py` (`bake_clip`, `COMMON_CLIPS`); the build fixes the scene to 30 fps
before export (a glTF import resets it to 24). Nothing was resampled at 24 fps.

The stride values in `R-27.10` were measured, not chosen, with Blender 5.3 on the free tier's
`UAL1_Standard_RM.glb` (the root bone's travel over one loop, taken as the posed root's distance
from the first to the last frame: walk 1.3 m, jog 5.0 m, sprint 5.5 m, roll 4.99 m) and on the
in-place `UAL1_Standard.glb` (the left ankle's foot-to-hips speed while it is planted; the
cycle fraction at which that foot is furthest forward). The class files' own planted-foot
speed was measured in the game's loader (`tests/unit/render/scene/character-model.test.ts`
re-measures it on every run). The scripts were throw-away Blender and Python files kept
outside the repository; the archive was extracted into a fresh empty directory outside it.

## The Mage (D-702)

Made for this repository from the owner's character sheet: the mesh with Hunyuan3D 2.1 and its
texture with UltraTex and FLUX.2 Klein, both run on the owner's own machine; rigged by
`tools/models/mage_sheet.py`, which takes its skeleton and clips from the Universal Animation
Library (CC0, above). The staff is modelled by `tools/models/mage_staff.py`. The textured source
mesh is not in the repository, so `mage.glb` cannot be rebuilt from a clone.

**Licences not yet checked:** the terms of Hunyuan3D 2.1 (its community licence limits the
territories it covers) and of the FLUX.2 Klein model (some sizes are non-commercial) need reading
before a public release.
