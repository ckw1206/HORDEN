# Enemy models: sources and licence

The eight horde enemy models start from one CC0 pack by Quaternius and are finished by committed
Blender scripts (`docs/design/23-model-standard.md` §8.1, `docs/design/DECISIONS.md` D-553, D-624):

1. `tools/models/enemies.py` (run with `tools/models/enemies.sh`) builds each base file, the rig,
   the six clips and the body, from the pack into `tools/models/base/enemies/`. The base files are
   committed, so the second step needs no download.
2. `tools/models/horde.py` (run with `tools/models/horde.sh`) finishes the shipped files here from
   those bases.

| Pack                                     | Official page                                      | Licence                                                                                                              | What is used                                                                                                                                                                     |
| ---------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ultimate Monsters (50 animated monsters) | https://quaternius.com/packs/ultimatemonsters.html | CC0 1.0 Universal; the page's License field reads "CC0" and links https://creativecommons.org/publicdomain/zero/1.0/ | the `glTF` files of the `Big` download: `Orc`, `Birb`, `Yeti`, `Cactoro`, `MushroomKing`, `Demon`, `Orc_Skull`, `BlueDemon`, and the shared `Atlas_Monsters.png` colour swatches |

The pack was downloaded as three folders (Big, Blob, Flying; 16, 17 and 17 models, Blends, FBX, OBJ
and glTF each) by the repository owner in November 2026. The downloads carry no licence file, so the
pack's own page is the record: it was read on 2026-11-20 and its statement is copied verbatim into
`licenses/UltimateMonsters-LICENSE.txt`. Only the `Big` folder is used; the `Blob` and `Flying`
folders are not shipped.

| File                   | Source model | Role                                                          |
| ---------------------- | ------------ | ------------------------------------------------------------- |
| `basic_crawler.glb`    | Orc          | the Gloomimp, the common melee fodder                         |
| `fast_skitter.glb`     | Birb         | the Flitfiend, the fast, light swarmer                        |
| `tank_bulwark.glb`     | Yeti         | the Obsidian Brute, the slow, heavy tank                      |
| `ranged_spitter.glb`   | Cactoro      | the Bogcaster, a cactus that spits from a barrel snout        |
| `explosive_bloom.glb`  | MushroomKing | the kind that bursts, a fungus hung with swollen sacs         |
| `treasure_imp.glb`     | Demon        | the Gilded Imp, hauling a sack of coins                       |
| `elite_alpha.glb`      | Orc_Skull    | the Gloomlord; only the rig and clips come from the pack      |
| `elite_stormshell.glb` | BlueDemon    | the Thunderhorn, a storm brute under a shell of crackling ore |

## What the base step changes

- The colour atlas is a sheet of flat 32 px swatches, so each face's colour is read from the swatch
  under its UV centre and kept as one flat material. No texture and no UV set ships (`R-27.5`).
- Fingers and leaf bones are folded into the hands, helper bones with no weights are dropped, and
  the joint bones are renamed to the standard's names (`head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`).
  The 43-bone rig becomes 19 bones.
- The six clips of `R-27.4` are sampled at 30 frames per second from the pack's own clips: `Idle`,
  `Walk` (`Run` for the Birb and the Demon), `Punch`, `Weapon`, `HitReact`, `Death`.
- The planted foot's speed is measured and written to the armature as `strideM` (`R-27.10`).

## What the finishing step changes

- The pack's hand weapons and costume pieces are removed.
- Proportions are reshaped per kind and original detail is added (eyes, horns, claws, stone plates,
  feathers, spore sacs, the coin sack), so the eight silhouettes differ (`09` §10.2). The
  Gloomlord's body is original work on the pack's skeleton.
- Every material is a `slot_<token>` of `src/render/models/palette.ts`, at most six per model; the
  script reads the colours from that file.
- Each model is scaled to its height of the size ladder (`23` §8.1), stood on `y = 0` and kept
  facing `+Z` (`R-27.1`); `strideM` scales with it. Colliders are unchanged.
- Two skinned meshes share the skeleton: `lod0` (at most 1,500 triangles) and `lod1` (at most 500).
- Exported as `.glb` with meshopt compression. A rebuild writes the same bytes.

The names in the table above are the game's own (`objectId`s); the pack's monster names are not
shown anywhere in the game.
