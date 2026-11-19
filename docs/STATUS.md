# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Measured 2026-11-17 on `dev` @ `012b5cf`: local
arm64 runs; determinism also checked per hash-moving branch in a linux/amd64
`node:26.13.0-slim` container. Older notes: git history.

## Headline

- Every open branch and issue from the 2026-11-16 handoff is built and on `dev`, fast-forward
  only, with no PRs and no GitHub CI. In order of landing:

  | Item | Commit | Decision |
  |---|---|---|
  | #34 design docs | `f85eaa5` | D-480 |
  | #35 B1 combat feedback | `be3f042` | D-481 |
  | #41 Ashen Highlands map | `665b724` | D-500 |
  | #36 rule compliance | `6775855` | — |
  | #43 B2 class roles | `b0d2613` | D-501 |
  | #37 B3 class skill kits | `2517a59` | D-502 |
  | #40 B6 per-skill VFX | `6576750` | D-503 |
  | #38 B4 gear, gold, inventory, save 1.2 | `d365a8b` | D-505 |
  | #39 B5 skill tree, save 1.3 | `25eb342` | D-506 |
  | #42 boss probe-and-steer | `a23b2ac` | D-504 |
  | Skill VFX look pass + Kenney Particle Pack sprites | `03bd32e`, `7f0c238` | D-520, D-521 |
  | Model standard (`23`), jointed enemies and familiars, human player classes, weapons, loot meshes, 3D class portrait | `589e672` | D-507–D-518 |
  | Boss models (Rootbeast, Rootheart) | `f1db087` | D-518 |
  | Nature Kit map props (Verdant, Ashen) | `012b5cf` | D-522 |
  | Frame-allocation fix (loot pickups) | `b73021c` | — |
  | UI v3: open-source icons, compact Dock HUD | `35bd6ae` | D-523 |
  | Browser-gate probe fix (rigged lane drawn at zero size) | `06afa25` | — |
  | UI v3 gap pass: seven-tab top bar, hub tabs, flow states, aligned to the canvas | `ada1c93` | D-524 |
  | Stress-scene ring made literal (cross-platform hash) | `5c41d90` | — |
  | Render bugs: skill casts reach the renderer (`AbilityFired`), backward walk, loot phase, no old model at run start, boss placeholder hidden, HUD shine slash, bolt tinted by skill | `65ff237`, `edb05bd`, `61692a0` | D-525 |
  | Collision: spawns on the real region, big props block (4.5 m boss lane), shots stop at walls and props (R-5.11), enemies drawn on platforms; gate seeds re-picked, golden re-recorded on amd64 | `e22c9a0` | D-526 |
  | Rapier adopted, migration phase 1: `@dimforge/rapier3d-deterministic-compat` 0.21.0 pinned with its wasm SHA (R-16.5), cross-platform hash gate `pnpm run test:physics-hash`; engine not yet in `src` or the tick | `1fe757f` | D-527 |
  | Rapier phase 2: `src/sim/physics` static world (region solids, solid props, arena walls) behind the enemy-move seam, uninstalled in runs; repro suite passes 36/36 on the engine backend; R-16.6 platform-safe set with a ratchet over ten files | `c90aa63` | D-528 |
  | Rapier phase 3: enemies and bosses move in the engine's static world in every run (group-filtered slides, boss feeler casts, push-out); 0 landings inside solids over 1.74 M moves (stock: 7,432); p95 0.91 ms; golden, rich and M2 labs re-recorded on amd64; bot seeds p2-classic-victory 2, control-tape 3, ashen-highlands-guardian 1 | `3e56a66` | D-529 |
  | Grounding and impact: blob shadows under every actor, death ghosts and puffs, screen shake wired to hurt/crit/ultimate/boss events, hit pause, eased enemy recoil, damped enemy turning, per-enemy walk phase (R-28) | `e23bc9e` | D-531 |
  | Player animation: 12 clips per class at 30 fps, a state machine (ground, jump, roll, death), gait blend matched to ground speed, hips turned to the heading with the chest on the aim, upper-body attack/cast/hit layers (R-27.9–R-27.15); death clip not yet triggered in a run | `5ba9f8d` | D-532 |
  | Rapier phase 4: the player's engine path is built and tested but not installed (58 of 62 contract cases; 4 wall contacts rest 1 cm short), so the player stays on the stock sweep; aim yaw to direction through a table-based `sinCosOf` (platform-safe); `golden.bin` re-recorded on amd64 | `b5e41bb` | D-530 |
  | Stale-content cleanup: handoff notes, research pack, ui-v2 canvas export and dead exports removed; docs corrected; duplicate-decision test | `7dfee66` | D-534 |
  | Model build fixes: Mage robe follows the legs (23 bones, no stray bone), hard edges past 35° with split normals on classes, bosses and loot, piece seams welded, unmapped loot meshes removed, player death clip cued, dash roll tested (R-27.16) | `5d8947a` | D-535 |
  | Glow and colour grading: half-float post chain with bloom, vignette and Neutral tone mapping, HDR effect cores, re-graded toon ramp and lights, per-map sun, fog and exposure read, 128 px Silkscreen damage numbers, post off on software renderers (R-29) | `360b854` | D-533 |
  | Admin overlay (dev builds only): docked panel with a live readout, 167 balance values behind one override seam, debug controls (god mode, spawn, grants, jump to wave or time, time scale, single step), content toggles, preset export and import, and a "Modified run" badge; absent from production bundles | `a2547a7` | D-541 |
  | Audio: Web Audio mixer, 35 cues from four CC0 Kenney packs, event and menu bindings, master, music and SFX sliders and mute saved in settings (R-31) | `aff7210` | D-540 |
  | Skill effect upgrade: a flipbook atlas, effect bodies attached to projectiles, per-skill looks, ground fade and marks, a pixel spec per element, contact sheets (R-32); plus a headless pin of every R-29 constant | `a856fb6` | D-538 |
  | Attack telegraphs and status looks: ground decals by attack shape with wind-up fill and burst, the attacker's tell, status tints and sprites on the horde, attack rows in the render snapshot with no state-hash change (R-30) | `4b0cdb1` | D-536 |
  | Reward loop and camera feel: level-up burst, pickup arcs and sparkles, dash streaks, essence wisps, look-ahead and FOV kicks with the player held inside a frame bound (R-4.13), a run-end push-in that keeps the player visible, HUD reactions | `3c60522` | D-537 |
  | Skill tree screen rebuilt on the current tree data: three colour-coded lanes per class, node tiers, an original pixel icon per node, rank chips, a detail panel with allocate, wheel/pinch zoom and drag pan with limits (R-22.11), class tabs, points and reset in the header, zh-Hant with no English names, a vertical phone layout | `9014077` | D-545 |
  | Playtest fixes: projectile effect bodies turn along their travel (every one faced +Z before), enemy shots draw as the hostile bolt on their own lane with no state-hash change, the Archer's swiftshot arrow is steel instead of near-white; the allocation guard no longer flakes | `b88ef9f` | D-546 |
  | Skill tree redesign: forked lanes per direction, ranks, tunings of kit abilities, three crossings, nine keystones, a signature ability guaranteed in the first level-up offer for up to two invested directions, load-time shape checks, save 1.4 with a one-time free reset, a phone view that shows one direction at a time (R-22.10–R-22.20). Three independent reviews, one fix round, a clean second round; full headless suite 7,247 passed, determinism 134, tree browser specs 9, no fixture moved | `4db6422` | D-545 |
  | Black flicker on attack fixed: every `pow()` base in the effect shader clamped at 0, no `atan()` or `normalize()` fed a zero vector, and a bloom bright-pass backstop that zeroes a NaN or infinite texel by its exponent bits (R-29.13). One independent review (no Blocker or High), one polish round; full headless suite 7,252 passed, determinism 134, rule coverage and the post-on browser specs green. Blank-frame spec is GPU-only evidence (`GPU_EVIDENCE=1`, headed) | `b6ba512` | D-548 |
  | Run-end beat and save gate: the defeat beat starts on the player's death (not at `RUN_RESULTS`); over it the camera rises and non-boss enemies near the fallen player shrink away with their shadows, status sprites, telegraph decals and damage-number heights (one-shot hit marks and impacts stay, by rule); the factor table is emptied every clearing and keyed by full handle; `@P2 save` gate updated for the live volume sliders and asserts master volume and mute persist (R-28.14, R-31.2). Two review rounds and two fix passes; full headless suite 7,272 passed, determinism 134, chromium browser 66 passed with 2 inherited reds (below), P2 save gate passed | `100afc6` | D-547 |
  | Audio: `services/audio` mixer (buses, limiter, voice caps, rate limits, distance and pan), 35 cues from four CC0 Kenney packs, event bindings, menu sounds, dash/jump/land/steps from the drawn player, Audio settings section with saved volumes and a mute; stingers only, no looping music; **nobody has listened to the mix** | `feat/audio` | D-540 |

- Third-party assets, all CC0, each recorded with its source URL in `DECISIONS.md` and a
  licence file beside the assets: Kenney Particle Pack, Kenney Nature Kit, Kenney Impact Sounds, RPG
  Audio, Interface Sounds and Music Jingles (D-540), Quaternius Universal
  Base Characters, Modular Character Outfits – Fantasy, Universal Animation Library and Medieval
  Weapons (free tiers only). Models are built by committed Blender scripts under `tools/models/`
  (Blender 5.3, `/Applications/Blender.app/Contents/MacOS/Blender --background --python`).
- GitHub Actions stays off (quota). All verdicts below are local.

## Verification at `012b5cf`

- **Typecheck and lint:** both exit 0 (lint includes depcruise and prettier).
- **Full `vitest run`, arm64:** 5 failed | 6188 passed, across 484 files.
  - The three golden-hash platform tests (`golden-tape`, `replay`, `store-fold`) and
    `p2-classic-victory` (seed 7 is pinned on x64) fail only on arm64.
  - `create-run-renderer-draw` "allocates next to nothing per frame" also fails.
- **linux/amd64 container**, determinism plus those two tests: 167 passed, 1 failed.
  - All of determinism (134 tests) and `p2-classic-victory` pass.
  - The allocation test failed on amd64 too. The loot pickup pass boxed a double per effect
    row in a call the compiler did not inline; the next commit fixes it (now about 300–800
    bytes a frame against a 2,048 limit, five runs out of five).
- **Production browser gates (p1, p1.5, p2, p3):** 16 of 16 pass locally after two fixes. Since
  the rigged player model landed, the lane's instanced copy was hidden, so the gates' WebGL
  probe never saw the player move; the copy is now drawn at zero size and still uploads the
  position. The p1 Retry check expected 100 HP, but the default Mage has 80 (`R-20.2`); it now
  checks current equal to max.

## Owner to confirm

Taken as the smallest reversible option while the owner was away; each is recorded in
`DECISIONS.md`:

- D-481: no damage-number off switch and no tier selection.
- D-500: Ashen Highlands shares one stage id, so an Ashen win counts as Verdant.
- D-501: the nine B2 class choices; `DamageEvaded.abilityId` may be null.
- D-502: Thornstorm Flurry is a fixed-origin sweep at ticks 0/7/14/21.
- D-503: damage-number aggregation at 0.25 s (R-24); lingers from content durations; dash icon
  wired, dash cue not built (no dash state in the snapshot).
- D-504: boss feelers 4.0 m, 30-tick commit; the Classic headless gate moved to seed 7.
- D-505: gold rounds up per upgrade step; a universal item sits in one class at a time.
- D-506: an invalid saved allocation resets and refunds the whole class tree; locked nodes stay
  selectable.
- D-507–D-518: model standard choices. Joints turn in the vertex shader (one draw per lane);
  Warrior and Archer use the male base body and the Mage the female one; Archer carries Bow_Wooden,
  Warrior a Sword and Shield_Heater, and the Mage a script-built staff. The `R-27` constants are
  untuned defaults.
- D-520–D-522: VFX primitives and sprite atlas; prop selection per map.
- D-524: UI gap-pass choices, including "Creatures unlocked" as n / N and 3D class portraits over the canvas blobs.
- D-525: the `AbilityFired` emit, backward walk by reversing `move`, the bolt tint.
- D-526: solid big props and the 4.5 m clearance (owner ruled), shots blocked by walls (owner ruled), R-27.8 amended, and the new seeds: control-tape 8, p2-classic-victory 11, p2-gate 0xc1a551c1, p15-gate 0xc1a551c3. The browser seed evidence is one run each.
- D-527: Rapier adopted (owner ruled); `-compat` package with the wasm inlined, the amd64 gate run emulated in docker (native amd64 and browser hash runs unverified), the hot-path vector wrapper deferred to phase 3, and `sin`/`cos`/`atan2` to be kept out of every value fed to the engine from phase 2.
- D-528: the engine backend stays uninstalled until phase 3; ramps are not colliders; the seam passes the region record; the ten-file `sin`/`cos`/`atan2` ratchet.
- D-529: enemies pass platform sides (no enemy height yet); step-height obstacles are not colliders; spawn directions quantised to 1,024 steps; a 1 cm controller skin; the boss uses the controller's slide; the engine binding still allocates about 1.2–5.7 KB per near-solid call (`AGENTS.md` §4 deviation, bounded by `engine-mover-allocation.test.ts`); re-picked bot seeds.
- D-531: blob shadows instead of shadow maps; hit pause on crit kills, crit hits on a boss and boss defeat only; a heavy hit is `KnockbackApplied` on the player; every R-28 number. Props, loot and ghosts have no shadow.
- D-532: `melee_arc` and `projectile` skills play `attack`, every other delivery plays `cast`; Mage blink plays no roll; R-27.15 thresholds and fades tuned by eye.
- D-530: **owner ruled: move the player onto the engine with a proper fix, not by accepting a 1 cm gap.** Plan to try first: inset the player's collider by the controller skin so the capsule rests on the rulebook contact (`wall - radius`), with the rest position computed in f64 from the touched box, and all 62 contract cases passing with their expected values unchanged. Unproven; D-530 records two earlier failed attempts that must be read first. Not started; queued behind the skill tree redesign because both re-record the golden fixtures.
- D-540: pause ducks the world's SFX and the music instead of suspending the context; the UI bus follows the SFX slider; dash, jump and steps are read off the drawn player; every cue file and number was chosen by proxy and needs an owner playtest; looping music and ambience are open.
- D-538: the gain over the old effects is modest on the contact sheets and there is no in-fight capture of the new bodies. Two playtest defects found after it shipped are fixed in D-546.
- D-536: decal sizes, colours and the 16 m and 32-row limits are tuned by eye on staged scenes; not playtested in a real fight.
- D-537: every camera and timing number is tuned by eye; the dash-streak shot is staged, the dash and run-end shots are from real runs on both maps. Not playtested for feel.
- D-547: the run-end frames are from real runs on both maps (pinned seed, a crowd at 2.5 to 3.5 m), retaken after the review fixes; not playtested for feel. The pivot lowering was measured to protect nothing and removed.
- D-548: on the Apple M4 (Metal) the blank-frame spec showed 243 of 360 frames blank before the fix and 0 after; that was measured with the earlier `isnan` backstop, and the exponent-bit backstop has not been re-measured on a GPU. D3D and Linux GPUs not checked. The cause (a negative `pow()` base giving NaN) is inferred from the shader text, not read out of the GPU. Owner to re-check in play.
- D-545: the redesigned tree is on `dev` (`4db6422`). Owner chose branching inside each direction, a guaranteed signature ability in the first level-up offer, and a one-time free reset with a save bump to 1.4; owner confirmed the 30-point cap and the cost curve until played. Coordinator calls to confirm: `TREE_GUARANTEE_MAX` 2, nine keystones, crossings let a build change lanes, no per-node refund, the tunings' values and abilities, `statusChanceAdd` raising only an ability's first status (R-22.16), the phone view at 600 px or narrower showing one direction at a time, and the names, including the renames Thistledrift, Quakeswing and Driving Blow, which replace names that belong to other games.
- D-546: fixes the owner's two reports (white object on ranged attacks, wrong skill direction). Evidence is per-frame captures on the Mage plus the Archer and Warrior basic attacks; `umbral_darts`, `umbral_tempest` and `storm_arrow` were never seen in frame, and skills were not captured on the Archer or Warrior. The Warrior's `wheeling_blade` is still a light-grey disc (Physical colour, unchanged). Owner to re-check in play.
- D-535: the 35° edge angle and 4 mm weld; no fingers on the Warrior and Archer (sources exceed the 8,000-triangle Player row); the Mage's raised piece budgets; the three unmapped loot meshes deleted. The Warrior still shows torn, jagged geometry around the shield arm, and the death clip has no end-to-end evidence in a real run.
- D-533: Neutral tone mapping; every bloom, gain and grade number in R-29 is tuned by eye against pixel limits on staged scenes; GPU frame cost is unmeasured (the test browser is a software rasteriser; use `?gputime=1` on a GPU); Verdant reads about 17% darker than before; `FX_CORE_GAIN` is guarded only by the browser pixel spec.
- D-541: the admin overlay's look-and-feel group is not built; those options go to the player Settings menu (D-543, not started). The optional GPU ms readout is not built. The override seam routes sim reads through `LIVE_TUNING`; the determinism suite passes with no fixture change.
- D-540: lifts the D-32 audio exclusion. Nobody has listened to the mix: tests prove cues fire, not that they sound right. No music loop, only jingles. Volume fields were added to settings with no save-version bump.
- The design values D-460–D-476 from the earlier design pass.

## Open

- **Red on `dev`, inherited** (fail identically at `d68a3e7`, before today's flicker and save/camera ships; not yet traced to a commit):
  - `tests/browser/m8-save-reload.spec.ts` `@M8 settle a short run…`: expects the fixture stamped `1.1`, the build's `SAVE_VERSION` is `1.4`.
  - `tests/browser/p4-vfx.spec.ts` `@P4-vfx the gallery draws one distinct cell per set`: `vfx_umbral_darts` vs `vfx_umbral_tempest` colour distance 2.84, needs more than 4.
- **Run-end camera, left from review:** the wiring of `headIn` to the clearing factor is covered by typecheck only; under reduce-motion the crowd can still hide the fallen player (owner to confirm); `src/sim/ai/index.ts` is a new public entrypoint added for the dev admin readout (owner to confirm).
- **Skill tree, Low findings left from review:**
  - R-20.1 and R-23.17 in `01`, and a header comment in `src/services/save/validate.ts`, still cite retired R-22.1–R-22.4.
  - The frozen 1.3→1.4 step reads the live content registry, so a future class with a tree would migrate an old 1.3 save differently.
  - `docs/design/research/skill-tree-redesign.md` still uses the old names.
  - `TREE_PHONE_MAX_WIDTH` lives in the UI and a content test imports it.
  - The archer keystone's internal id is still `windwalker`; only its shown name changed.
- **`bulwark_tide` grants no shield.** The design gives no value for it; it was not built.
- **Untuned visuals.** No owner playtest has judged the new character models, boss models, VFX or
  props. The `R-27` values are defaults.
- **Boss-steering ramp test.** It does not exercise steering (Medium). The Ashen seed stall seen
  earlier did not reproduce.
- **Mipmap bleed.** The Kenney atlas cells have no padding, so neighbouring cells can bleed at
  heavy minification (cosmetic).
- **Physics engine migration (D-527).** Phases 1–4 are on `dev`. Enemies and bosses move in the
  engine; the player stays on the custom sweep (D-530). Phases 5–6 (projectiles and pickups,
  retire the custom path) stay paused until the visual queue (rigged enemies, player model, world) is done; owner ruled.
- **Open collision repros** (`it.fails` in `tests/headless/collision-repro.test.ts`): enemies
  still walk through raised platforms at y = 0 (07 §4.4, sim-side y not built), and spawn-margin
  depenetration (F2) is not built.
- **Arena props are sparse** at the 4.5 m clearance. Owner playtest.
- **Older items from the previous status that still stand:**
  - no Verdant Maw taunt;
  - no player stun source (R-8.9, R-3.11);
  - Frost Shard has no L4 track entry;
  - ability zones are not in the R-16.5 fold;
  - `poolGrowthEvents` has no producer;
  - `13` §10 says the boss comes at 60 s, but R-1.12 says 180 s;
  - `hasLineOfSight: () => true` is a permissive stub;
  - `08` Deferred item 15 (focus loss without pointer lock).
- **Owner-only:**
  - playtests of P1–P3 and of the new art;
  - closing #28;
  - disabling the CI workflow files in the Actions UI, and Dependabot if wanted;
  - GPU frame timings;
  - a listening playtest of the audio mix (D-540), and licensed looping music.
- **Browser reds** (known-flaky set; all pass on rerun): `p15-gate.spec.ts:248`,
  `p3-perf.spec.ts:240`, `p2-gate.spec.ts:756`, `m0-controls.spec.ts:66`. Read a red set by test
  name, never by count, and compare it with the base revision.

## Rules overridden this session (owner instruction)

- `AGENTS.md` §7: branches went straight to `dev` by fast-forward, without PRs.
- `AGENTS.md` §2.3: one review round per branch; the coordinator re-checked fixes itself instead
  of running a second round.
- `AGENTS.md` §5: branches ran out of strict phase order, in parallel where their write scopes
  were disjoint.
- Lighter gate: typecheck, lint, the unit and render suites, determinism and the touched browser
  specs, not the full browser matrix.
