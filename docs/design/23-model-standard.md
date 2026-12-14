# 23 — Character model standard

The one standard every character model follows: units, axes, pivot, the named parts and
joints, the poses, the budgets, the file layout, the load-time validator, and how a glTF
model replaces a procedural one. **Every number is a rule in `01-core-rules.md` §27
(`R-27.*`); this document cites the ID and never restates the value** (`AGENTS.md` §1).
Presentation only: nothing here reads or writes sim state or changes the hash (`R-2.12`).

Owner decisions this document implements (`DECISIONS.md` D-507 to D-512): every character
has joints; the hybrid split of §2; the standard must be "manageable and changeable", which
§9 makes mechanical: **add a model = one file + one registry entry**.

## 1. Scope

A *character* is a model that stands on the ground and moves under its own power: the three
familiars (today's player classes), the regular enemies (the five archetypes, the Gilded Imp
and the two elites) and, later, the bosses. Projectiles, pickups, loot, props, the portal
and the ground are not characters; they stay rigid and are governed by `09` §11.11 alone.

## 2. Tiers

| Tier | Used for | Authored as | Joints come from | Status |
|---|---|---|---|---|
| **Procedural jointed** | regular enemies, familiars | a `ModelRecipe` with `joints` (§5) | named parts swung in the vertex shader (§6) | built |
| **glTF rigged** | player classes, bosses | a `.glb` with a skeleton and clips (§8) | skeleton bones, clips | built for the three player classes and both bosses |
| **glTF rigged, baked** | the horde: every non-boss enemy lane | a `.glb` with a skeleton, two levels and clips (§8.1) | bone-matrix texture, skinned in the vertex shader | built for the eight horde lanes |
| **Rigid** | everything that is not a character; a boss whose glTF has not loaded (§8) | a `ModelRecipe` without `joints` | none | built (the boss recipes are the fallback, `16` §6) |

`render/models/registry` decides which lanes must be jointed (`laneRequiresJoints`): every
player lane and every enemy lane except the boss lanes (`R-27.6`). A horde lane's recipe is also
the model that draws while its `.glb` has failed to load (§8.1). When a glTF replaces a
familiar or a boss, the lane stops using its recipe and the requirement is met by the model's
skeleton (§8); no other code changes (`16` §6).

## 3. Frame (`R-27.1`)

Units are metres; the model is authored at its real size with uniform scale 1. Y is up. The
front faces `+Z`, so `rotY = 0` faces `+Z` and no per-model yaw offset exists. The pivot is
the feet centre: the origin is the ground-contact point between the feet, so `y = 0` is the
ground and the instance origin is the entity's XZ position. `09` §11.3 owns these lines for
glTF and `09` §11.11 for recipes; this standard adds the handedness: **the character's left
is `+X`** (the `_l` side).

## 4. Parts and joints (`R-27.2`, `R-27.3`)

A model is a **torso** plus up to six **joints**. The torso is implicit: every part that
names no joint belongs to it, and it has no joint of its own. The hierarchy is two levels:

```
root (feet-centre pivot)
└── torso                      ← bob, squash, lean, waddle: the instance transform (09 §10.10)
    ├── head
    ├── arm_l   arm_r          ← optional, as a pair
    ├── leg_l   leg_r          ← required
    └── tail                   ← optional
```

The only joint names are `head`, `arm_l`, `arm_r`, `leg_l`, `leg_r` and `tail` (`JOINT_NAMES`
in `render/models/joints`). A joint is a pivot (a point in the model frame) and the parts that
turn about it; each joint has one axis: `X` for `head`, the arms and the legs (a swing
fore-aft), `Y` for `tail` (a sway). A held prop (a bow, a staff, a sword and shield) is a part of its
hand's arm joint, so it moves with the hand.

A joint's angle at any instant is the sum of three channels (`R-27.3`):

| Channel | Driven by | Meaning |
|---|---|---|
| walk | the walk phase and the walk amount of `09` §10.10 | feet do not skate: the phase advances by distance, not time |
| idle | the idle bob's phase (`bobHz`, a per-entity phase from the handle) | breathing: a small nod, arm sway, tail wag |
| hit | the hit-flash fraction left (`PRES_HIT_FLASH_S`) | recoil: the head snaps back, the arms fling |

The walk signs alternate so a left leg swings with the right arm. A recipe may scale a joint's
amplitudes with `amp` (at most `MODEL_JOINT_AMP_MAX`); a held-prop arm uses a smaller `amp` so
the prop does not wave about.

## 5. Authoring a procedural jointed model

A `ModelRecipe` (`render/models/types`) gains two optional fields: `joints`, a table
`{ <name>: { pivot, amp? } }`, and, on each `ModelPart`, `joint`, the name of the joint it
moves with. Parts and pivots are in metres in the model frame, like any recipe (`09` §11.11).

The authoring helper `recipes/rig.ts` builds the common case from fractions of the collider's
`W` and `H`:

```ts
const RIG = rig({
  d, lift: 0.1,                           // the upper body stands 0.1 H above the ground
  torso: [ /* parts with no joint */ ],
  head:  { parts: [ /* … */ ], pivot: [0, 0.5, 0.05] },
  arm:   { parts: [ /* left arm */ ], pivot: shoulder, leftOnly: propParts },  // mirrored to arm_r
  tail:  { parts: [ /* … */ ], pivot: [0, 0.26, -0.4] },
  leg:   { x: 0.3, hipY: 0.3, thick: 0.22, color: "demon_imp", footColor: "demon_imp" },
});
export const X_RECIPE: ModelRecipe = { …, parts: RIG.parts, joints: RIG.joints };
```

`rig` lifts the upper body by `lift`, builds each leg from the hip to the ground (a capsule and
a flat foot), mirrors the left arm and leg across `x = 0`, and tags every part. Mirroring is
by negation, so the left-right symmetry tests hold exactly. Collider coverage (`09` §3.4) is
lateral and is unchanged by `lift`.

## 6. How a joint moves at runtime

One draw per lane, as before (`09` §11.11 rule 1, `13` §7.1: the draw budget is unchanged).

1. **Build (once).** For a recipe with `joints`, the builder writes two static per-vertex
   attributes: `jointPivot` (the joint's pivot) and `jointSwing` (the signed walk, idle and hit
   amplitudes in radians, and the axis). A torso vertex carries zeros.
2. **Per frame (CPU).** The animator writes one pose per drawn row,
   `(walkPhase, walkAmount, hitFraction, idlePhase)`, into the lane's instance pool next to
   the matrix and the colour. It allocates nothing (`AGENTS.md` §4); the pose array is sized
   and zeroed with the pool (`13` §5.5).
3. **Per vertex (GPU).** The toon material's and the outline hull's vertex shaders turn each
   vertex and its normal about its pivot by the joint angle, before the instance matrix. A mesh
   without the attributes reads the graphics API's default attribute value (no motion, because
   the angle is zero for it), so props and rigid lanes need no branch. The hull follows the body because it runs the same stage.
4. **LOD.** The coarse level keeps every joint and drops only `detail` parts (`R-27.5`); the
   far pool carries poses too, so a far crowd still walks.

Cost at the horde cap is one 16-byte pose per instance plus a few vertex-shader ALU ops per
vertex; no per-part matrices, no per-part draw calls.

## 7. The load-time validator (`R-27.5`, `R-27.6`)

`render/models/validate` runs for every lane when the registry loads, before a run starts
(`DESIGN-CHARTER.md` §6.4). A failure throws and **names the model's file, the field and the
rule ID**: `src/render/models/recipes/demons/example.ts: joints.leg_l.pivot: … (R-27.6)`.

| Check | Rule |
|---|---|
| every joint name is one of the six; every part's `joint` is declared | `R-27.2` |
| a lane that requires joints declares `head`, `leg_l`, `leg_r`; the arms come as a pair | `R-27.6` |
| every declared joint has at least one part | `R-27.6` |
| a pivot lies within `MODEL_PIVOT_TOL_M` of its parts' bounding box | `R-27.6` |
| a `_l` joint's parts sit at `+x`, a `_r` joint's at `-x` | `R-27.6`, `R-27.1` |
| the lowest leg point is within `MODEL_FOOT_TOL_M` of the ground | `R-27.6` |
| a joint multiplier is within `[0, MODEL_JOINT_AMP_MAX]` | `R-27.6` |
| at most `MODEL_PROC_PARTS_MAX` parts in a jointed recipe | `R-27.5` |
| triangles per lane inside `09` §11.3's row and the enemy-lane bound | `09` §11.11 rule 8 (`tests/unit/render/scene/lod.test.ts`) |

Tests (`tests/unit/render/models/joints.test.ts`) pin both directions: every registry recipe
passes, each bad case above fails with the file, field and rule, the constants equal the
rulebook table, the swing reaches a foot's position and fails if the amplitudes or the pivots
are removed, and the pose pool keeps the pool invariant.

## 8. The glTF tier (`R-27.4`, `R-27.5`)

**Built for the three player classes** (Archer, Mage, Warrior: humans, `DECISIONS.md` D-513);
the two bosses are built the same way (below). A conforming model follows `09` §11.3 (units, `+Z` forward,
feet pivot, uniform scale 1, triangle rows) and adds:

- **Skeleton.** At most `MODEL_BONES_ENEMY_MAX` bones (a regular enemy) or
  `MODEL_BONES_HERO_MAX` (a player class or a boss). Bones named `head`, `leg_l` and `leg_r`
  exist; `arm_l`/`arm_r` come as a pair; `tail` is optional. Other bones are free (spine,
  forearm); the six names are reserved for the standard joints, so a code path (a hit recoil
  on `head`, a prop on `arm_l`) finds them by the same names.
- **Clips.** One clip per pose, named `idle`, `move` (the walk pose), `attack`, `cast`, `hit`
  and `death`; a player class adds `walk`, `sprint`, `jump_start`, `jump_loop`, `jump_land`
  and `roll` (`R-27.9`); bosses add `windup`, `active`, `recovery`, `phase_break` (`09` §11.3).
  No two clips share a name. A player class's clips are sampled at the library's own 30 frames
  per second, so a looping clip closes on its first pose exactly (`R-27.9`).
- **Materials.** No authored textures. One flat colour per palette slot, named `slot_<name>`,
  at most `MODEL_GLTF_MATERIALS_MAX`; the runtime draws each through the game's toon material
  and an outline hull, so a loaded character looks like a code-built one (`09` §10.9).
- **Frame.** Lowest point of the bind pose within `MODEL_FOOT_TOL_M` of `y = 0`; root scale 1.
- **Compression.** `EXT_meshopt_compression`; the decoder ships inside three and needs no
  file served. DRACO and KTX2 are not used.

**Source is the script.** A `.glb` is built, never hand-edited: `tools/models/<class>.py`
runs under Blender (`--background`) and `tools/models/common.py` holds the shared pipeline.
It combines three CC0 packs (sources and licences: `public/assets/models/characters/SOURCES.md`),
drops the leaf bones (the fingers stay), renames the joint bones, flattens materials to palette slots,
decimates to the player cap (`MODEL_PLAYER_TRIANGLES_MAX`, `R-27.5`), builds the class gear (armour, weapons, robe,
bow) from low-poly primitives weighted to one bone each, authors a clip the library lacks
(the Archer's bow draw), samples every clip at 30 frames per second (`COMMON_CLIPS` in
`common.py`; a class names only its `attack` and `cast`) and exports. The command (needs Blender 5 and the three packs
unzipped by hand; nothing is fetched):

```text
tools/models/build.sh "<Universal Base Characters [Standard] dir>" \
  "<Modular Character Outfits - Fantasy [Standard] dir>" "<UAL1_Standard.glb>" "<Medieval Weapons dir>" [preview dir]
```

As built (measured from the committed files; `characters-glb.test.ts` is the source of
truth): Warrior 9,242 triangles, 9,793 vertices, 577 KB, 53 bones; Archer 9,226, 9,979,
597 KB, 53; Mage 8,587, 7,916, 557 KB, 53 (23 standard bones and 30 finger bones); each with
the twelve clips of `R-27.9`; the file-size ceiling of 600 KB holds only because the build
removes the animation channels that restate the bind pose (`R-27.16`). There is no vertex
budget; the split normals of `R-27.16` cost vertices, and the seam weld gives some back.
`characters-skin.test.ts` checks that each file has exactly those 53 bones and every vertex a
total weight of 1 (the Mage once carried a stray `neutral_bone`, from robe weights on bone
names the renamed rig no longer had).

**Shading, seams and the outline (`R-27.16`).** Every mesh the scripts build (classes,
bosses, loot) is exported with hard edges past 35 degrees and split normals. A class carries
the `_OUTLINE` attribute (a baked, shortened outline direction); the hull in
`render/scene/character-model` moves along it, and along the smoothed surface normal for a
model without it. The pieces of a class are decimated one by one, except that the hands are
decimated apart from the sleeves so the fingers keep their geometry. Open-edge vertices of
different pieces within 4 mm are welded. The eyes are the source eye mesh, painted by region
of the source texture; the helm of the Warrior has no thin part in front of the face, because
the 3.5 cm outline of a thin bar draws over the eyes.

**Attach points.** A held or worn prop is baked into the class `.glb`, skinned to one named
bone, so it follows every clip: a one-handed weapon to `hand_r`, a bow to `hand_l`, a shield
to `lowerarm_l`, a quiver and anything worn on the back to `spine_03`, a helm to `head`.
Weapons and shields come from the CC0 Medieval Weapons pack (`SOURCES.md`); the Mage's staff
is built in the script (the pack has none).

**The Mage** (D-700) is built by `tools/models/mage_sheet.py` from a textured mesh and keeps its
base-colour image. Her staff is a separate file, `mage-staff.glb` (`mage_staff.py`), which the
loader hangs from `hand_r` (`render/models` `HELD_PROPS`). The source mesh is not in the
repository.

**Loot-drop meshes.** Three weapon pickups (`sword`, `bow`, `axe`) are built by `tools/models/loot.py` from the same pack into
`public/assets/models/loot/`: static, centred on the pivot, flat palette slots, at most
`MODEL_LOOT_TRIANGLES_MAX` triangles. No drop draws them: a gear pickup draws its rarity's
container, a procedural recipe (`R-24.7`, `DECISIONS.md` D-566). The files and the script stay;
`loot-glb.test.ts` still holds the files to `R-27.5` and `characters-skin.test.ts` reads
`loot_sword.glb` for `R-27.16`. Nothing in the game loads them: there is no item-mesh registry,
the render snapshot's loot row names only its lane (`02` §9.1), and the bridge has no item pool.

**Class icons.** The build also renders a 128-pixel head-and-shoulders still of each class
(`<class>-icon.png`, transparent) for the camp roster and the creature collection, where a
flat picture is needed (`08` §3.2: HTML and CSS only, never a canvas). The camp portrait is
the turntable of §8 below.

**Bosses.** `guardian_rootbeast` (a wide, hunched root colossus with antlers, moss and burning sap) and `finalboss_rootheart`
(a tall robed archfiend with an open ribcage round a glowing root-heart, a crown of spires and a broken halo) are built by
`tools/models/bosses/<boss>.py` over `tools/models/bosses/boss_common.py` (`tools/models/bosses/build.sh`
builds both into `public/assets/models/bosses/<boss>.glb`). Nothing is imported: the meshes are
original, built with the shared shape kit (`tools/models/kit.py`): organic masses fused by voxel
remesh with weights blended across the joints, and hard details (horns, plates, thorns, ridges,
crystals) laid on them, in four palette tokens (the boss cap of `09` §11.3; the Rootbeast `boss_bark`,
`boss_moss`, `demon_horn`, `boss_glow`, the Rootheart `boss_dark`, `boss_main`, `demon_horn`, `boss_heart`); the skeleton is generated from a table of points; the
ten clips (`idle`, `move`, `attack`, `cast`, `hit`, `death`, `windup`, `active`, `recovery`,
`phase_break`) are authored from poses, with the body lifted at every key so no vertex goes
below the ground. Each is drawn on the size ladder (3.5 to 4.5 m): the Rootbeast 18,814 triangles, 21 bones, about 466 KB, 4.07 m tall
(a three-bone `tail`); the Rootheart 14,092 triangles, 18 bones, about 353 KB, 4.4 m with its halo. `tests/unit/render/models/bosses-glb.test.ts`
reads the committed files and runs the validator as a boss.

**Runtime** (`09` §3.3 path 1: one player and one or two bosses are below
`PERF_INSTANCE_THRESHOLD`, so each is an individual `SkinnedMesh` with its own
`AnimationMixer`; no vertex bake is needed):

- `render/models/gltf` loads and validates a `.glb` (`loadCharacterGltf`) and clones it
  (`cloneCharacter`, `SkeletonUtils.clone`, so no two entities share a skeleton).
- `render/scene/character-model` dresses a clone in toon materials and an outline hull and
  plays its clips with a cross-fade (`play`). A model that carries the twelve player clips also
  gets a `rig`: every clip split into an upper-body and a lower-body action (the upper body is
  `UPPER_BODY_BONES`), all looping with time scale 0, so the state machine sets each action's
  weight and time itself, and `warp` turns the hips and spine after the mixer has run.
- `render/scene/player-animation` is the player's state machine: headless, one file, every
  number a rule value (`R-27.11` to `R-27.15`). It takes the interpolated pose and the cues and
  returns slot weights and times: the gait blend by ground speed with the playback rate set so
  the stance foot keeps pace with the ground (`R-27.10`, `R-27.11`), orientation warping with
  the backward switch (`R-27.12`), the named base states `ground`, `jump_start`, `jump_loop`,
  `jump_land`, `roll`, `death` with their fades (`R-27.13`) and the attack, cast and hit layers
  over the upper body (`R-27.14`). `render/scene/skill-action` picks `attack` or `cast` from a
  skill's `deliveryKind`.
- `render/scene/character-actors` draws the player's model in a run and keeps the lane's
  instanced copy at zero size while the model draws and while it is still loading, so the
  procedural player is never seen before the class model; only a model whose load failed
  leaves the procedural model (`09` §11.9), as does a class file without the player clips. It
  feeds `player-animation` the lane's pose and `player.grounded` and the cues `cueSkill`
  (from `skillCast`), `cueHit` (from `flashHit`) and `cueDeath`, and applies the result to the
  model's rig (D-532). The lane is the one the snapshot bridge last drew the player row in;
  once the player despawns (`R-7.6`) the entity block carries no player row and the bridge keeps
  that class lane, so the class model that played the death cue holds its death pose (`R-27.13`)
  through the run-end beat (`R-28.12`) instead of falling back to the `PLAYER` lane's Mage
  (D-589). `stats.playerModel` names the class file drawn last frame. The facing is presentation state (`R-27.20`): a dash's or leap's travel, else a
  cast's target or (for a cast fired along the aim) the aim for the clip and a hold, else the
  heading, else the last facing; the hips turn toward the heading, and a heading more than 115
  degrees off plays the gait backwards (`R-27.12`; this replaces D-525's single reversed
  `move`).
- `render/scene/boss-actors` draws each boss lane's model (`guardian_rootbeast` on `BOSS`,
  `finalboss_rootheart` on `BOSS_FINAL`) and hides that lane's instanced placeholder while it
  is drawn or loading (at zero size, keeping the row's translation); a lane with two live
  bosses, or a model whose load failed, keeps the placeholder (`09` §11.9). The clips are inferred from the snapshot (§10).
- `render/scene/character-preview` is a small turntable canvas for the camp portrait
  (`ui/hub/character-preview`): the same `.glb`, idling, turning slowly. The UI hands it a
  host element and a file name and reads nothing back.

The creatures' procedural jointed models (Maren, Wren, Bram; §5) are now only the
fallback when a class's `.glb` fails to load; the player lane of each class draws that class's
human model.

**Solenne (D-698).** The vigil's goddess is one rigged file, `public/assets/models/goddess/solenne.glb`
(`tools/models/goddess.py`): the hero skeleton and twelve clips, at most `MODEL_GODDESS_TRIANGLES_MAX`
triangles, loaded with the `goddess` role. Her dais and fallback orb are still built in code
(`render/models/recipes/goddess`).

### 8.1 Rigged enemies: the horde (`R-27.17` to `R-27.19`, D-553)

A horde draws up to `MAX_ENEMIES_ALIVE` of one kind at once, so §8's per-entity `SkinnedMesh` and
`AnimationMixer` would cost a draw call and a mixer per enemy (`09` §3.3 path 2 names the way
out). The eight horde lanes are rigged `.glb` files in `public/assets/models/enemies/`, one per
roster `objectId`, and are drawn with **instanced skinning** over a **baked bone texture**:

| Step | Where | What |
|---|---|---|
| Build | `tools/models/enemies.py`, then `tools/models/horde.py` (Blender; `enemies.sh`, `horde.sh`) | the base file of each enemy (a monster of the CC0 Quaternius Ultimate Monsters, `Big` folder: rig, the clips `idle`, `move`, `attack`, `cast`, `hit`, `death` at 30 fps, `strideM`; committed in `tools/models/base/enemies/`), then the finishing pass described below |
| Load | `render/models/gltf` (`loadCharacterGltf`, role `enemy`) then `render/models/enemy-models` (`bakeEnemy`) | the glTF standard as an enemy, then `R-27.17`; every clip is sampled once into a float texture (3 texels per bone, one row per frame) and each level's primitives are merged into one geometry with a vertex colour per slot and four bone indices and weights |
| Draw | `render/scene/baked-skin`, `render/scene/enemy-actors`, the lane's `InstancedMesh` in `create-run-renderer` | the vertex shader reads the rows it needs from the texture and skins the vertex; one body mesh, one outline hull (built from the coarse level) and one coarse mesh per lane, whatever the crowd |

The vertex shader reads, per instance, the same pose the procedural animator writes
(`walkPhase`, `walkAmount`, `recoil`, `idlePhase`) and a second four floats, the **act**
`(clip, time, weight)`. `R-27.19` says which clip each reads as: the gait from the walk phase,
the hit from the recoil, the attack scrubbed by the wind-up fill of the telegraph (`R-30.2`), the
death over the death ghost (`R-28.2`). A lane drawn from its model turns the procedural squash,
waddle and bob off in the animator (`Animator.setLaneBaked`) and takes its walk rate from the
file's measured stride.

Why a bone texture and not a per-vertex animation texture: the texture is `bones × 3` texels
wide and one row per frame (a few hundred rows for a lane), where a vertex bake would be
`vertices × 2` texels per frame, and the skeleton keeps the file small and its clips editable.
The shader mixes two to three poses per vertex with no state kept per enemy; the cost is a few
dozen texture fetches per vertex, not one matrix per enemy.

Load order: the renderer starts every lane's load with the run, and a lane draws nothing until
its file has loaded or failed, so no recipe enemy shows before the model (the same rule as the
bosses, §8). A failed load leaves the lane's recipe, which `render/scene/lod` accounts at the larger of recipe
and file (`ENEMY_MODEL_FILES` states each file's triangles). The `cast` clip is authored and not
played.

**The finishing pass (D-624).** `horde.py` removes the pack's hand weapons and costume pieces,
reshapes each kind's proportions, adds original detail weighted to the surface it sits on, and paints
every face with a palette token (at most six `slot_<token>` materials a model, the colours read from
`palette.ts`). The Gloomlord (`elite_alpha`) keeps the pack's skeleton and clips only: its body is
original, so it is not a larger crawler. `lod0` and `lod1` stay inside `R-27.17`; a rebuild writes
the same bytes (`kit.canonical` fixes the element order the collapse depends on).

**Size ladder.** A model's standing height (the idle pose) is chosen by its role. This is presentation
scale only: colliders (`recipes/demons/dims`) and the sim are unchanged, and a model is never
narrower than its collider (`R-27.17`). Heights in metres; heroes stand 1.8 to 1.95.

| Role | Band | Built |
|---|---|---|
| fast, small, treasure | 0.8 to 1.1 | Flitfiend 0.98, Gilded Imp 1.04 |
| basic horde | 1.0 to 1.3 | Gloomimp 1.18, burster 1.18 |
| tank, ranged | 1.4 to 1.7 | Obsidian Brute 1.62, Bogcaster 1.42 |
| elite | 1.6 to 2.0 | Gloomlord 1.98, Thunderhorn 1.90 |
| boss | 3.5 to 4.5 | §8 |

Tests: `tests/unit/render/models/enemies-glb.test.ts` (every file, the bake, the budgets, both
directions), `tests/unit/render/scene/baked-skin.test.ts` (the shader stage and its driving),
`tests/unit/render/scene/enemy-instancing.test.ts` (the lane stays one mesh whatever the crowd and
a bypass fails it), `tests/browser/enemy-models.spec.ts` (the line-up screenshots).

## 9. Files, palette slots and "add a model = one file + one registry entry"

| Item | Where |
|---|---|
| a recipe | `src/render/models/recipes/<group>/<kebab-id>.ts` (`demons`, `familiars`, `objects`); the file name is the roster `objectId` with `_` as `-` |
| the group's list | `recipes/<group>/index.ts`: one line per recipe (the registry's `R20` entry, `10` §8) |
| the lane | `core/contracts` `MESH_KIND`, one lane per recipe (`16` §12.1) |
| colour | palette tokens only (`09` §10.8, `render/models/palette`); a recipe never carries a hex. A part's token is its material slot: the lane's class picks the shared toon material (`09` §10.13), so a character has no material of its own |
| the helpers | `recipes/rig.ts` (joints), `recipes/demons/part.ts` and `recipes/familiars/scale.ts` (fractions of the collider) |

To add a character: write its recipe file, add one line to its group's list, add its lane to
`MESH_KIND` if it is new. The registry validates it (§7), builds its geometry and joint
attributes, and draws it; no renderer, animator, shader or validator edit is needed. To
change a joint's feel, change the amplitude in `01` §27 (and its constant); to retune one
model, change its `amp`.

## 10. Poses: what is driven today (`R-27.4`, `R-27.9` to `R-27.15`)

| Pose | glTF clip | Procedural jointed |
|---|---|---|
| idle | `idle` | driven (idle channel); the class models play it |
| walk | `walk`, `move` (jog), `sprint` | driven (walk channel); the class models blend the three by ground speed, backwards for a heading far off the facing (`R-27.11`, `R-27.12`) |
| jump, fall, land | `jump_start`, `jump_loop`, `jump_land` | not drawn (the procedural model has no joint to bend); the class models play them from `player.grounded` and the vertical speed (`R-27.13`) |
| dash | `roll` | not drawn; the class models roll while the step speed exceeds `ANIM_ROLL_DETECT_MPS` (`R-27.13`) |
| hit | `hit` | driven (hit channel; with the flash and punch of `09` §10.10); the class models play it over the upper body on a hit |
| attack | `attack` | **not drawn**; the class models play it over the upper body when a `melee_arc` or `projectile` skill fires (`R-27.14`) |
| cast | `cast` | **not drawn**; the class models play it over the upper body for every other delivery (`R-27.14`) |
| death | `death` | **not drawn**; the class models play it from `CharacterActors.cueDeath` and hold the last pose; the run driver does not call it yet (no player-death event reaches the renderer) |

No render-snapshot field was needed: the skill, hit and death cues are events the driver
already drains into the renderer (`skillCast`, `flashHit`), and the jump and the dash are read
from `player.grounded` and the position step (`09` §10.10 rule: animation never reads sim state it
could change). A dash is recognised by its speed; a teleporting blink is one tick long and
reads as a teleport, so the Mage plays no roll for it (`R-27.13`).

**Boss clips.** The boss render row is the player's plus `bosses[]` (handle, HP, phase), the
ground telegraphs and the intro; `boss-actors` plays what those show and nothing more:

| Clip | Shown while |
|---|---|
| `idle`, `move` | standing, walking (the measured speed) |
| `windup`, then `attack` | a ground telegraph near the boss is filling, then a short hold after it ends |
| `hit` | the boss's HP fell (at most once per 1.5 s) |
| `phase_break` | the phase number rose, and during the boss intro |
| `death` | the boss row left the snapshot with its last HP at or under 15 % of max, or falling on its last frame (the model stays about 3 s where it fell); a lane that still holds a live boss never shows one |

`cast`, `active` and `recovery` are authored and not played. A boss that leaves the snapshot
healthy (the run ended) just disappears.

## 11. Imported third-party models

Decorative props and, where the owner rules so, character parts may come from a third-party
pack instead of being built in code. The rules:

- **Licence.** CC0 only, unless the owner rules otherwise for one pack in `DECISIONS.md`.
  Anything with an attribution, share-alike or no-commercial term is refused.
- **Provenance record.** Each pack gets one folder, `public/assets/models/<pack>/`, holding the
  pack's licence file verbatim (`LICENSE.txt`) and a `SOURCE.md` with the pack's official URL,
  the version or download date, the files taken and what was changed. A `DECISIONS.md` entry
  names the pack, the licence and the owner's approval. An import without all three is refused.
- **Normalisation.** An imported `.glb` is brought to §3's frame before it is committed, by a
  committed script (`tools/models/<pack>.py`, Blender in background mode), never by hand and
  never at run time: metres and uniform scale 1; Y up; the front on `+Z`; the pivot at the
  feet centre (props: the base centre); no authored textures kept. Colour comes from the
  palette: each material is re-assigned to a palette token (`09` §10.8) so the model draws
  through the shared toon material and the outline hull like a code-built one. A prop's
  triangles stay inside `09` §11.3's Prop row.
- **Instancing.** A static prop draws as one `InstancedMesh` per distinct model, with its
  placements in the instance matrix (`09` §3.1, `13` §7.4); it is never a scene-graph object
  per prop.
- **Big props block, the rest are decoration.** A tree or a large rock is a sim obstacle: its
  collider is generated by `content/maps/props` from the same position hash the renderer draws
  (`07` §5.6, `DECISIONS.md` D-526), so a drawn tree is a blocking tree. Grass, flowers, bushes,
  logs, stumps and small stones are decoration and never a collider or a pathing input.
- **Original IP.** The pack's licence does not waive `09` §10.6: nothing recognisably from a
  franchise is imported.

**Built:** the props of the Verdant Wilds and the Ashen Highlands are not imported. They are original
geometry built by `tools/models/props/nature.py` over `tools/models/kit.py` (D-625, replacing the
Kenney Nature Kit set of D-522), one file each in `public/assets/models/props/` with the record
`SOURCE.md`, colours read from `palette.ts`, flat facets, positions on a 1/256 m grid and no normals
(the loader computes one per facet, which keeps each file well under `MODEL_PROP_BYTES_MAX`).
`render/models/nature-props` is the per-map registry and `render/scene/nature-props` the loader. A
map's props load on first use; until a set has loaded (or when it cannot) the code-built props of
`09` §10.9 draw. The rules above for licence, provenance and normalisation still govern any future
import.

| Group | Verdant Wilds | Ashen Highlands | Height at scale 1, m |
|---|---|---|---|
| trees (3 or 4 shapes) | broadleaf, oak, birch tiers, pine | forked dead oak, bare spar, snapped bole | 3.8 to 5.0 |
| large rocks | mossy boulder, standing stone | basalt columns, broken slabs, needles | 0.7 to 2.8 |
| bush | berry bush | thorn bush | 0.8 to 0.9 |
| grass, flowers, small stone | tuft, three flowers, stones | dry tuft, stones | 0.25 to 0.4 |
| log, stump | log, stump | log, two stumps | 0.45 to 0.65 |
| signature piece | fairy ring | obsidian shards over an ember crack | 0.4 and 0.95 |

A big prop's trunk or base matches its collider's half-width. Where the size ladder and a collider
disagree, the collider is unchanged and is the sim's: the birch and pine are drawn 5.0 m under
colliders of 6.2 and 6.6 m, and the two low rocks stay about as high as their colliders (0.61 and
0.72 m), under the ladder's 1.0 m for a large rock.

## 12. Open items

- The mixer budget of the glTF draw path (`09` §3.3 path 1): unmeasured, needs a model.
- A player-death event for the renderer, to call `CharacterActors.cueDeath` (the clip, the
  state and the hold are built and tested; nothing triggers them in a run yet).
- A snapshot action state for the enemy and boss poses (the player's are inferred, §10).
- The boss recipes remain as the fallback while a boss model loads; `lod.ts` bounds them by
  the enemy cap, which caps a boss recipe's triangles (`09` §11.11 rule 8).
- A boss action state in the snapshot would play `cast`, `active` and `recovery` and the true
  `attack`; today they are inferred from telegraphs (§10).
- Whether quadrupeds need a second leg pair (the standard has one `leg_l`/`leg_r` pair; the
  fox, the sprite and the cub are drawn as bipeds).
