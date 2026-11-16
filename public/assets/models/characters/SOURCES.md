# Character models: sources and licences

The three human player classes are built from three CC0 packs by Quaternius, combined and
changed by committed Blender scripts (`tools/models/`, run with `tools/models/build.sh`;
`docs/design/23-model-standard.md` §8, §11). Each pack's licence file is in `licenses/`
(CC0 1.0 Universal, public-domain dedication).

| Pack (Standard tier)                | Official page                                                                                                      | What is used                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Universal Base Characters           | https://quaternius.com/packs/universalbasecharacters.html                                                          | the male and female body (head only; the outfit covers the rest) and the eyes and eyebrows |
| Modular Character Outfits – Fantasy | https://quaternius.com/packs/modularcharacteroutfitsfantasy.html                                                   | the Peasant outfit parts, the Ranger outfit parts, the ranger hood and pauldron            |
| Universal Animation Library         | https://quaternius.com/packs/universalanimationlibrary.html                                                        | `UAL1_Standard.glb`: idle, jog, sword attack, punch, spell, hit and death clips            |
| Medieval Weapons                    | https://quaternius.com/packs/medievalweapons.html (CC0; no licence file in the download, see `../LICENSE-NOTE.md`) | `Sword` and `Shield_Heater` (Warrior), `Bow_Wooden` and `Arrow` (Archer)                   |

Downloaded from the itch.io pages those pages link to, free tier, by the repository owner, in
November 2026.

## What the scripts change

- Heads are cut from the base body; hair is not used.
- Fingers and leaf bones are folded into the hands (65 bones become 23 or 24); the joint bones are
  renamed to the standard's names (`head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`).
- Textures are dropped; every piece takes one flat palette-slot colour (`slot_<name>`).
- Each piece is decimated so a model is about 7,000 triangles or fewer.
- Authored here, original: the Warrior's cuirass, helm, bracers, greaves and belt; the Archer's
  quiver and its bow-draw `attack` clip (the library has none); the Mage's robe, sash, staff and glowing focus.
- Exported as `.glb` with meshopt compression.
