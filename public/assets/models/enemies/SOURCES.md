# Enemy models: sources and licence

The eight horde enemy models are built from one CC0 pack by Quaternius, changed by a committed
Blender script (`tools/models/enemies.py`, run with `tools/models/enemies.sh`;
`docs/design/23-model-standard.md` §8.1, `docs/design/DECISIONS.md` D-553).

| Pack                                     | Official page                                      | Licence                                                                                                              | What is used                                                                                                                                                                     |
| ---------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ultimate Monsters (50 animated monsters) | https://quaternius.com/packs/ultimatemonsters.html | CC0 1.0 Universal; the page's License field reads "CC0" and links https://creativecommons.org/publicdomain/zero/1.0/ | the `glTF` files of the `Big` download: `Orc`, `Birb`, `Yeti`, `Cactoro`, `MushroomKing`, `Demon`, `Orc_Skull`, `BlueDemon`, and the shared `Atlas_Monsters.png` colour swatches |

The pack was downloaded as three folders (Big, Blob, Flying; 16, 17 and 17 models, Blends, FBX, OBJ
and glTF each) by the repository owner in November 2026. The downloads carry no licence file, so the
pack's own page is the record: it was read on 2026-11-20 and its statement is copied verbatim into
`licenses/UltimateMonsters-LICENSE.txt`. Only the `Big` folder is used; the `Blob` and `Flying`
folders are not shipped.

| File                   | Source model | Role                                                              |
| ---------------------- | ------------ | ----------------------------------------------------------------- |
| `basic_crawler.glb`    | Orc          | the horde's common melee fodder                                   |
| `fast_skitter.glb`     | Birb         | the fast, light swarmer                                           |
| `tank_bulwark.glb`     | Yeti         | the slow, heavy tank                                              |
| `ranged_spitter.glb`   | Cactoro      | the ranged kind: a cactus that shoots its spines                  |
| `explosive_bloom.glb`  | MushroomKing | the kind that bursts: a mushroom that releases spores             |
| `treasure_imp.glb`     | Demon        | the Gilded Imp (the red body recoloured to the `elite_gold` gold) |
| `elite_alpha.glb`      | Orc_Skull    | the Gloomlord: the crawler's family with a skull helm             |
| `elite_stormshell.glb` | BlueDemon    | the Thunderhorn: a horned brute, blue like its lightning          |

## What the script changes

- The colour atlas is a sheet of flat 32 px swatches, so each face's colour is read from the swatch
  under its UV centre and kept as one flat `slot_<hex>` material (at most six per model). No texture
  and no UV set ships (`R-27.5`).
- Fingers and leaf bones are folded into the hands, helper bones with no weights are dropped, and
  the joint bones are renamed to the standard's names (`head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`).
  The 43-bone rig becomes 19 bones.
- Each model is scaled to its collider, stood on `y = 0` and kept facing `+Z` (`R-27.1`).
- The six clips of `R-27.4` are sampled at 30 frames per second from the pack's own clips: `Idle`,
  `Walk` (`Run` for the Birb and the Demon), `Punch`, `Weapon`, `HitReact`, `Death`. The other
  source clips are not kept.
- Two skinned meshes share the skeleton: `lod0` (at most 1,500 triangles) and `lod1` (at most 500).
- The planted foot's speed is measured and written to the armature as `strideM`, the metres of
  ground one `move` cycle covers (`R-27.10`).
- Exported as `.glb` with meshopt compression.

The names in the table above are the game's own (`objectId`s); the pack's monster names are not
shown anywhere in the game.
