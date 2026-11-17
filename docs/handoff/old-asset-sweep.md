# Old-asset sweep

Sweep of leftovers from the old look, against dev `06afa25`. Nothing was deleted: each row is either
an intentional fallback (model standard `23`, `09` §11.9) or needs a ruling. Evidence is a grep over
`src`, `tests`, `tools` unless stated.

## Still used — keep

| Item | Where | Why it stays |
|---|---|---|
| Player lanes' procedural recipes (Emberling, Aquafin, Thornback) | `src/render/models/recipes/familiars/*`, `registry.ts` | The drawn lane for a class whose `.glb` failed to load (`09` §11.9). Also the creatures' own model (D-510). The lane is now held at zero size while the class model loads or draws (D-525). |
| Boss recipes `guardian-rootbeast`, `finalboss-rootheart` | `recipes/demons/` | Fallback while a boss `.glb` is missing, and for a lane holding two bosses (`23` §8). |
| Code-built props | `src/render/scene/props.ts` | Fallback for a map with no Nature Kit set, or a set that failed to load (`23` §11). Both shipped maps have a set. Physics session owns this file. |
| Generic loot silhouettes | `recipes/objects/loot.ts`, `loot-actors` | Every pickup that is not a meshed gear item: common to ultimate gear without a mesh, shards, cores, gold. The rarity beam and ring read their rows. |
| All 69 palette tokens | `src/render/models/palette.ts` | A strict quoted-token grep finds each in `src` outside `palette.ts` and `types.ts` (script output was empty). Some are used only by the fallback recipes above, so they leave with those recipes. |
| `public/assets/models/characters/*-icon.png` | `src/ui/hub/collection/creature-chip.tsx:28` | Built from a template string, so a plain filename grep shows 0. |
| `public/fonts/*`, 23 prop `.glb`, 3 class `.glb`, 2 boss `.glb` | font CSS, `nature-props.ts`, `character-actors.ts`, `boss-actors.ts` | Referenced. |
| UI monograms | `src/ui/root/kit/monogram.ts`, `game-icon.tsx`, 4 view files | UI v3 fallback for an `iconId` with no icon (D-523 item 2). In `src/ui`, so not mine. |

## Unused or stale — for the coordinator to rule on

1. **Three loot meshes nothing draws:** `loot_shield.glb`, `loot_hammer.glb`, `loot_dagger.glb` (12 KB each).
   They are in `LOOT_ITEM_FILES`, but `MESH_OF_BASE` maps only the longbow, the axe and the greatsword.
   `LOOT_ITEM_KEYS` is built from `BASE_ITEMS`, so these three are never fetched (no runtime cost),
   only shipped. Delete the files and `loot.py` entries, or map base items to them? I left them.
2. **The `bar` effect primitive has no layer.** `VFX_PRIMS` lists it, and `geometry.ts` and `PRIM_AXIS`
   handle it, but no set in `shapes.ts` uses it. It is one of R-25.9's "fourteen primitives", so removing
   it is a rulebook change (and a draw call: each primitive is one `InstancedMesh`). Needs a ruling.
3. **Nine sprite-atlas cells are unused** by any layer (`SPR.*`): `glow`, `halo`, `wisp`, `flame`, `ring`,
   `crescent`, `streak`, `scorch`, `flare`. Used: `lightning`, `star`, `smoke`, `burst`, `swirl`,
   `debris`, `sparkle`. The cells are positions in a fixed 4×4 PNG, so removing a name shifts the
   indices. Harmless; leave unless the atlas is regenerated.
4. **Stale text in `09-presentation.md`.** I corrected the false lines: §6 "no `render/effects` module",
   §11 "`public/` holds only `fonts/`", and §3.3's "until a GLB lands". Still stale, not touched:
   the build-status paragraph at line 3 ("Not built: effects and particles…", "procedural per-lane models"),
   the traceability rows near lines 1049–1067 ("not built"), and §15 lines about "not built" items
   that have since landed (phase-transition VFX, level-up effect). Needs a full pass by whoever owns `09`.
5. **Old handoff notes:** `docs/handoff/notes-2026-11-07/` and `notes-2026-11-13/` are history, with no
   code referencing them. Keep or archive: your call.
6. **Boss lane still shows the placeholder before its model loads.** `boss-actors` hides the instanced
   boss only once its `.glb` has loaded. Bosses spawn later in a run, so the model is almost always
   ready by then and I did not change it. The player-lane fix (`CharacterActors.awaiting`) has no boss twin.
7. **No dead exports were checked** with a tool: `knip` and `ts-prune` are not installed here, and adding
   one is a dependency change (AGENTS §8). A hand grep found none in `src/render`.

## Rulings applied (coordinator, owner to confirm)

Shield, hammer and dagger: kept, unmapped, content-ready (no off-hand slot, no hammer or dagger weapon
type in `BASE_ITEMS`). `bar` primitive and atlas cells: kept. `09` build status and traceability rows:
reworded. Handoff notes: kept. Boss lane: zero size while its model loads. The white slash beside the
dock is the ultimate's shine (`src/ui/hud/hud-css.ts:144`), reported to the coordinator.

## Follow-up (deferred, coordinator ruling)

The friendly projectile body still draws white (`bolt-friendly`; its tint lane is 0). Tinting it by the
skill's colour needs `onProjectile` in `publish-render-snapshot.ts` to publish a tint, which waits for the
physics branch. Decide after the screenshots whether the white body still reads badly beside the effects.

## Not verified

The four bug fixes are covered by unit tests (`tests/unit/render/scene`, 695 tests pass) and
typecheck and eslint are clean on the changed files. Nothing here has run in the app yet: the
screenshots, the production gates and the skill-effect check (bug 3) wait on the "go".
