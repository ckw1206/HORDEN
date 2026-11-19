# Physics-engine spike: can HORDEN move all physics onto a deterministic engine?

Status: **adopted** by `DECISIONS.md` D-527 (owner decision, 2026-11-17), which reverses D-90. This
note is the spike's record; its prototype code stays on the throwaway branch `wip/physics-engine-1e780b`
and is not in the tree. Migration (§7) is under way: **phase 1 (pin and prove) is done by D-527**
(`pnpm run test:physics-hash`); phases 2 to 6 are not started. Where the text below says
"if go" or "conditional go", the owner's answer is go.

## 1. Answer

**Yes, technically; whether to do it is the owner's call.**

- Rapier's deterministic build (`@dimforge/rapier3d-deterministic-compat@0.21.0`) holds the sim
  tick budget with all ~250 enemies as kinematic bodies. It is bit-identical between darwin arm64
  and linux/amd64 over 3000 ticks of the real stress scene (section 4b).
- The fallback the brief asked about (horde on the custom hash, engine for the rest) is not needed
  for budget. It stays the cheaper choice, because the engine buys nothing for enemy-enemy contact
  (section 6).
- Every wall and tree pass-through the coordinator's review found is also fixable in the custom
  code (the review's own fix commit `6b06172`). The engine is not required to stop pass-through. What it
  adds is general geometry (rotated and round props, cliffs, ramps, a real contact normal) at a
  cost of about 1.2 MB brotli, a pinned WASM artifact and some open upstream determinism issues.

Recommendation, section 7: **conditional go.** Adopt only if the owner wants geometry the AABB set
cannot express. If AABB props are enough, finish the custom fix and keep D-90.

## 2. Sources

All fetched 2026-11-16. Items marked (unverified) were not confirmed against a primary source.

| Claim | Source |
|---|---|
| Version 0.21.0 of `rapier3d-deterministic` (2026-09-25; wasm 3,105,893 B) and `-compat` (inlined base64 wasm) | https://registry.npmjs.org/@dimforge/rapier3d-deterministic and https://registry.npmjs.org/@dimforge/rapier3d-deterministic-compat |
| JS build is "fully cross-platform deterministic" for the same Rapier version, identical initial conditions and identical add/remove order; `Math.sin`/`cos` inputs are not guaranteed; verify by hashing `takeSnapshot()` | https://rapier.rs/docs/user_guides/javascript/determinism |
| `enhanced-determinism` feature: IEEE 754-2008 platforms (includes WASM); cannot combine with `simd8`; use nalgebra `ComplexField`/`RealField` for sin/cos/sqrt | https://rapier.rs/docs/user_guides/rust/determinism/ |
| Plain `rapier3d` npm packages are built without enhanced determinism; the `-deterministic` flavour is "less optimized but with a guarantee of cross-platform deterministic execution" | https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-deterministic@0.19.3/README.md (also the same text in the installed 0.21.0 README) |
| `rapier-compat` builds a `deterministic` flavour; `+simd128` is added only for the `simd` flavour | https://raw.githubusercontent.com/dimforge/rapier.js/master/rapier-compat/build-rust.sh |
| Open determinism issues: #1054 (about 20 platform float-function sites in Rapier/Parry 0.36.1; soft bodies, joint limits, multibody motors, BVH `log2`, `ConvexPolyhedron` sin_cos), #797 (divergence after `setRotation`), #1053 (restored-world plus reused pipeline) | https://github.com/dimforge/rapier/issues/1054, /issues/797, /issues/1053 |
| `restoreSnapshot` leaks about 1.7 KB per call (#990); #910 BVH after restore fixed in Rapier 0.33 | https://github.com/dimforge/rapier/issues/990, /issues/910 |
| Snapshot bytes are not stable across Rapier versions (0.36.0 note) | https://raw.githubusercontent.com/dimforge/rapier/master/CHANGELOG.md |
| The JS bindings repo is archived (maintenance risk) | https://github.com/dimforge/rapier.js (archived banner) |
| Jolt: `CROSS_PLATFORM_DETERMINISTIC` build option, precise FP and no FMA, single binary, broadphase queries and listener callbacks not deterministic | https://jrouwe.github.io/JoltPhysics/#deterministic-simulation |
| `jolt-physics` 1.1.1 (2026-10-23); wasm 2,024,218 B; the README documents `-DCROSS_PLATFORM_DETERMINISTIC=ON` only as an optional flag to its own build script | https://registry.npmjs.org/jolt-physics and https://github.com/jrouwe/JoltPhysics.js/blob/main/README.md |
| Prebuilt Jolt npm builds do not set the deterministic flag (medium confidence, second-hand) | https://developer.playcanvas.com/user-manual/physics/ammo-alternatives/ |
| Box2D 3.1 deterministic mode is 2D only (not opened; (unverified)); Bullet/ammo.js, cannon-es, PhysX WASM, Havok: no documented cross-platform guarantee (unverified, from memory) | none |
| `.d.ts` of 0.21.0: `KinematicCharacterController.computeColliderMovement`, `enableAutostep`, `enableSnapToGround`, `World.castShape`, `intersectionsWithShape`, `intersectionWithShape`, `takeSnapshot`, `restoreSnapshot` | read from the installed package: `node_modules/@dimforge/rapier3d-deterministic-compat/dist/**/*.d.ts` |

**Choice: Rapier deterministic.** It is the only candidate whose docs promise cross-platform
determinism for the prebuilt JS/WASM artifact, and it has the character controller, shape casts,
sensors and snapshots we need. Jolt is the stronger engine, but its prebuilt WASM is not documented
as built deterministic and would need a custom Emscripten build. The other candidates make no
documented cross-platform guarantee.

## 3. Prototype (throwaway, behind a seam)

Pinned: `@dimforge/rapier3d-deterministic-compat` 0.21.0 (exact, in `package.json`). `-compat` was
used because it inlines the wasm and loads under Node, Vite and the browser with no plugin.

| File | What |
|---|---|
| `src/sim/world/move-backend.ts` | the seam: `setEnemyMoveBackend(null)` is the stock path; one `else if` in `src/sim/ai/enemy-movement-system.ts` calls it instead of `slideXZ`. Removing the spike = delete this file, the barrel lines and that branch. |
| `src/sim/physics-spike/rapier-world.ts` | engine world: region solids as fixed cuboid colliders, 4 boundary walls; enemy mover (character controller, autostep 0.4 m, no engine randomness, fixed `1/60` timestep); explicit push-out; FNV hash helper. Two modes: `shared` (one probe capsule per size, teleported per enemy; enemies are not bodies) and `bodies` (one kinematic body and capsule per enemy index, `setNextKinematicTranslation`, `world.step()` once per tick). |
| `src/sim/physics-spike/scenario.ts` | stand-alone seeded all-engine scenario: player character controller (gravity, jump, autostep, snap-to-ground, grounded), 250 kinematic enemies, 900 projectiles (swept ball vs static world, overlap vs enemy colliders), 200 pickup sensors, per-tick hash of every body. |
| `src/sim/physics-spike/meter.ts`, `depen-probe.ts` | instruments: counts landings inside a blocking box; starts a capsule inside a rock. |
| `tools/perf-sim.mjs` (extended) | `--physics off\|shared\|bodies`, `--meter`, `--hash-out`, `--warmup`. Stock behaviour unchanged. |
| `tools/physics-spike-scenario.mjs`, `tools/physics-spike-depen.mjs` | runners. |
| `tests/headless/collision-repro-engine.test.ts` | the review's collision-repro scenarios (from `af06165`) driven through the engine. |
| `tests/fixtures/replays/stress.scene.ts`, `tests/headless/stress-ring.test.ts` | separate commit, independent of the engine decision: the load driver's `RING` was built with `Math.cos`/`Math.sin`, which differ between platforms (section 4b). Now literal values, pinned by a test. |

What is wired into the real sim: **enemy movement only**. The player, projectiles and pickups are
prototyped in the stand-alone scenario (real engine calls, real region, seeded), not inside
`ProjectileSystem`, the player controller or the loot system. Section 8 lists what that leaves
unproven.

Not in the prototype by design: enemy-enemy contact. Enemies are filtered out of each other's
queries and keep the existing steering separation (R-11.8).

## 4. Measurements

Host: Apple M-series arm64 laptop, Node 26.13.1. Container: `node:26.13.0-slim`, `--platform`
linux/amd64, pnpm 10.33.0, `--rm --name horden-spike`.

### 4a. Sim tick cost (`tools/perf-sim.mjs`, `13` §10 stress scene)

Stock stress scene: 120 s window, 245 to 250 enemies alive, projectiles at cap. Six interleaved
rounds (off, shared, bodies, in that order, each round) on a quiet machine (load average under 5
at the start); rounds taken while other sessions ran gates were discarded. `PERF_SIM_BUDGET_MS` =
5.45 (13 §2.1).

| Backend | p50 per round (ms) | median p50 | median p95 | p95 range | median p99 |
|---|---|---|---|---|---|
| Custom slide (stock `dev`) | 0.646 0.639 0.643 0.634 0.654 0.644 | **0.644** | **0.716** | 0.707 to 0.731 | 0.861 |
| Rapier, `shared` probe (with push-out) | 0.986 0.984 0.995 0.984 0.989 0.987 | **0.987** | **1.102** | 1.097 to 1.112 | 1.230 |
| Rapier, `bodies` (all 250 enemies in the engine; with push-out) | 1.225 1.227 1.220 1.224 1.224 1.208 | **1.224** | **1.370** | 1.355 to 1.376 | 1.493 |

All three are far under 5.45 ms at p95. The engine costs about +0.34 ms (`shared`) and +0.58 ms
(`bodies`) at p50 on this host. This is a laptop, not the target machine (13 §1.2); a pass here is
necessary and not sufficient.

Caveats, stated plainly:
- The `bodies` row was measured before one extra `collider.setTranslation` call was added to its
  push-out path (a fix for stale contact poses, section 4e). The call is trivial; a clean
  re-measure was blocked by other sessions' load. Treat `bodies` as about 1.2 to 1.3 ms.
- The tick counts only enemy movement through the engine. Projectile and pickup queries run in the
  stand-alone scenario below, not in this number.

Owner ruling relayed by the coordinator: projectiles must hit walls and solid props (R-5.11). The cost of that query is already inside the figure below: every one of the 900 projectiles does a swept-ball cast against the static world each tick (p50 0.74 ms).

Stand-alone all-engine scenario (3600 ticks; player, 250 enemy bodies, 900 projectiles with a swept
cast each and an overlap test on a quarter of them, 200 pickup sensors, `world.step()`), host,
quiet run: **total p50 1.48 ms, p95 2.01 ms**; by part, p50: enemies 0.59, projectiles 0.74,
step 0.15, player 0.007, pickups 0.001. Two later runs on a loaded machine read 4.3 to 4.5 ms at p95. Adding
the projectile and pickup parts to the stress-scene number gives about 2 ms p50 and under 4 ms p95,
still under the budget (an estimate, not one measurement).

Two cost traps found on the way (both in the scenario, both avoidable):
- A large floor collider in the same collision group as the enemies raised the enemy cost from 0.56
  to 4.7 ms per tick, and let enemies end up inside boxes. The floor now has its own group that only
  the player queries.
- The research sub-run measured 36 ms per tick for 250 controller calls with autostep, snap-to-ground,
  no filtering and a 250-body broadphase. Group filtering plus no snap-to-ground for enemies is what
  brings it to 0.6 ms. Collision-group filtering is mandatory, not an optimisation.

### 4b. Determinism (darwin arm64 vs linux/amd64)

Method: the real stress scene, 3000 ticks (600 warmup plus 2400), `R-16.5` `stateHash` of the
whole sim after every tick, written to a file on each platform; `diff` of the two files.

| Run | Ticks | Differing ticks | Distinct hashes | Final hash |
|---|---|---|---|---|
| Custom (no engine) | 3000 | **0** | 3000 | `16098fcfeec799c5` |
| Rapier `shared` | 3000 | **0** | 3000 | `a22ab0dde92d2f01` |
| Rapier `bodies` (re-run after the last prototype edit) | 3000 | **0** | 3000 | `a22ab0dde92d2f01` |
| Stand-alone scenario, per-tick hash of all bodies | 3600 | **0** | 3600 | `30994266ab984ffa` |
| Same scenario, `takeSnapshot()` bytes hashed every 60 ticks | 60 samples | **0** | | |
| Push-out probe output | 12 lines | identical | | |

Controls: the engine runs differ from the custom run on every tick on the same platform (2999 of
3000 hashes), so the check is not vacuous; the hash changes every tick (3000 distinct values).

**Finding that matters regardless of the engine.** Before I patched the driver, the stock stress
scene diverged between the platforms from tick 7 *with no engine*. Cause: `RING` in
`tests/fixtures/replays/stress.scene.ts` uses `Math.cos`/`Math.sin`. A direct test of V8 on both
platforms shows `sin`, `cos`, `atan2`, `log`, `pow` and `tan` return different bits on arm64 and
x64; `exp`, `hypot`, `sqrt` and `cbrt` matched (script `trig-platform-diff.mjs` and its per-platform output are in the coordinator's shared notes folder, `physics-spike/`; arm64 and x64 `sin` hash prefixes were `449ec7` and `44b2ab`). R-16.6 already bans
transcendentals in the sim; the test driver was outside that ban. The sim core itself was clean:
0 differing ticks once the driver used literals.

**Second finding, inherited and not investigated.** On the base revision (`35bd6ae`) three
determinism tests are red on this darwin arm64 laptop: `golden-tape` (golden.bin byte-identity),
`replay` (recorded `expectedHash` 1307033869909039848 vs 11121291495325179825 computed here) and
`store-fold`. The same three fail with the spike applied (same names, so inherited, not caused by
this branch). The committed golden hashes were recorded on linux CI, so the golden tape path is
platform-sensitive on this host. The cause was not traced (the stress-scene trig is one instance of
the class). It matters for adoption: a golden re-record must be done on the CI platform, and
"identical across machines" has to be re-proven on the golden tapes, not only on the stress scene.

Limits of this evidence:
- **The linux/amd64 run is emulated** on this arm64 laptop by Docker (OrbStack printed the platform
  mismatch warning). It executes real x86-64 code paths in V8 and WASM, which is the point of the
  test, but it is not a native amd64 CPU. A native-amd64 CI job is still owed (AGENTS §6: platform
  claims are checked on the CI platform).
- Only Node was tested for determinism. Browser engines (Chrome, Firefox, Safari)
  are not tested. The Rapier docs claim browser parity; we did not verify it.
- 3000 ticks of one seed. The open upstream issues (#1054, #797) concern rotations, joints,
  soft bodies and convex shapes; the prototype uses none of them (upright capsules, balls, boxes,
  no runtime rotation changes).

### 4c. Bundle size

Baseline `vite build` (`dev` plus the branch's non-imported spike code): main chunk
`index-*.js` 1,750.91 kB (gzip 515.25 kB); `dist/` 4,584 kB total.

The spike is not imported by the app, so the delta was measured with a minimal Vite library build
that imports only the engine:

| Artifact | Raw | gzip | brotli |
|---|---|---|---|
| `-compat` JS with the base64 wasm (minified) | 4,406,575 B | 1,660,330 B | **1,201,832 B** |
| Plain `-deterministic` wasm file (non-compat) | 3,105,893 B | 1,173,133 B | 855,167 B |

Adoption would add about **1.2 MB brotli (1.66 MB gzip)** with `-compat`, about 0.86 MB brotli with
the separate `.wasm` file (not built or loaded in this spike; needs a wasm asset path in Vite and
the CSP token noted in D-90).

### 4d. WASM load time

- Node 26.13.1 arm64: `RAPIER.init()` 18 to 77 ms across runs (median about 35 ms).
- Headless Chromium 156 (local server, `-compat` ES module): module import 23 to 29 ms plus
  `init()` 24 to 26 ms, five loads, about 50 ms total. No network time included.

Cheap, and it can run behind the loading screen.

### 4e. Pass-through: do the wall and tree bugs go away?

The review's four root causes (`docs/handoff/collision-review.md` in the review worktree):
(1) spawns land inside blockers and the sweep ignores a box already overlapped; (2) platforms never
block enemies; (3) projectiles never hit the world; (4) props have no colliders.

Meter: every enemy move in the full stress run, 1.72 million moves, counted when the capsule centre
ends deeper than 5 cm inside a blocking box (tall obstacles only):

| Backend | Moves ending inside a box | Moves that went from outside to inside (a pass-through) | Max depth |
|---|---|---|---|
| Custom (stock) | 5126 | **27** | 1.50 m |
| Rapier `shared` (with push-out) | **0** | **0** | 0 |
| Rapier `bodies` (with push-out and the pose fix) | **0** | **0** | 0 |

The raw character controller alone did not depenetrate: before the push-out was added, `shared`
still left 2480 landings inside boxes (0 entries from outside) and `bodies` 2334. The fix is an
explicit push-out along the engine's contact normal (`intersectionWithShape` plus
`contactCollider`), with a nearest-face fallback when the normal is vertical. The `bodies` mode
needed the attached collider's pose refreshed by hand before computing contacts; without that, 106
landings stayed inside.

Push-out probe (a capsule placed inside the largest blocker, 300 ticks at 3 m/s):

| Case | Custom | Engine |
|---|---|---|
| 0.5 m inside, walking out | out | out |
| 0.5 m inside, walking deeper | **exits on the far side (pass-through)** | out |
| centre of a rock, walking | out | out |
| centre of a rock, standing still | **stays inside, depth 2.0 m** | out |

The review's shared repro suite, driven through the engine (`collision-repro-engine.test.ts`):
**34 passed, 2 expected-fail, 0 failed (36 tests)**. Mapping:
- LEGAL_START, SPAWN_MARGIN, SPAWN_CENTRE: pass with the engine. SPAWN_MARGIN and SPAWN_CENTRE fail on
  stock code.
- PLATFORM: passes when the engine world is built from `solidsFor` (platforms and ramps included).
  That is a content choice, not an engine property: the custom set could include them too.
- PROJECTILE: passes through an engine swept-ball adapter in the test, not through `ProjectileSystem`.
  The `worldHit` flag in `ProjectileSystem` is still `false` on this branch.
- DIRECTOR_SPAWN (the review session's F1 fix, a real spawn surface, makes the two failing regions pass once it is on `dev`; it is independent of the engine): `region_verdant_outer` passes (the enemy is pushed out on its first move);
  `region_verdant_deep` and `region_ashen_foothills` still fail. The spawn director places enemies
  using a stub surface with no obstacles; the engine does not move that decision.
- One adaptation to the shared assertion: a round capsule at a box corner sits inside the
  square-inflated footprint without touching the box. For the engine variant the "inside" test
  uses the true capsule-to-box distance (5 mm tolerance). The custom code's axis-aligned sweep passes
  the square test. This is the only change to the assertions.

Trees and walls: both pass-through bugs the review found vanish in this prototype once (a) the
engine world contains the colliders and (b) push-out is on. Props with no collider in the content
(the 4th root cause) are still absent; the engine only collides with what is registered.

## 5. What the engine does not give you

- A deterministic spawn policy (director placement is still ours).
- Enemy-enemy separation. Engine kinematic bodies do not collide with each other; resolving 250
  overlapping capsules with a solver is a different scene (dynamic bodies, solver cost) that this
  spike did not build and the determinism docs do not endorse for large counts.
- Hit detection against 250 enemies for 900 projectiles. The scenario ran overlap queries on a
  quarter of the projectiles each tick to bound cost; the existing spatial hash does this today.
  Full-rate overlap against enemy colliders is unmeasured.

## 6. Why the horde stays on steering

The enemy mover uses the engine for one thing: sweeping a capsule against static geometry. Enemy
contact is steering separation in `enemy-movement-system` (R-11.8), a rule the golden hashes pin.
Moving that into the engine would change gameplay feel and every golden, and would use dynamic
bodies and the solver, the part of Rapier with the open issues. `bodies` mode proves all 250 can be in the broadphase within budget; it
does not prove they should resolve each other there.

## 7. Recommendation and migration plan

**Conditional go (the owner chose go; D-527).** The decision turns on one question for the owner: *do you need geometry the AABB
set cannot express?* (rotated rocks, round props, cliffs, true ramps, shaped colliders, a general
contact normal.)

- **Yes:** adopt Rapier deterministic for static world queries and for the movement of the player,
  enemies, bosses, projectiles and pickups, with the horde's separation staying custom. Budget,
  determinism (host plus emulated amd64) and pass-through are all met in the prototype.
- **No (AABB props are enough):** do not adopt. The custom fix (review commit `6b06172`: props block,
  spawns placed on the real region, projectiles stop at the arena wall) closes the owner's visible
  bugs without a 1.2 MB artifact, a pinned WASM and upstream risk. Keep D-90.

Do not adopt on determinism grounds alone: the custom code is already deterministic (0 differing
ticks on both platforms).

### Migration plan (adopted by D-527; phase 1 done)

Phases, each ending in a gate; none starts until the previous works (AGENTS §5).

1. **Pin and prove (done, D-527; run by `pnpm run test:physics-hash` in docker because the owner's rule is no GitHub CI; a native amd64 run and browser engines remain unverified).** Decision record reversing D-90 (research is in section 2). Pin
   `@dimforge/rapier3d-deterministic-compat` 0.21.0 exact and re-pin R-16.5's dormant "Physics
   artifact constraint" to its wasm SHA. Add a CI job that runs the 3000-tick stress hash on **native**
   linux/amd64 and darwin/arm64 runners and diffs (this spike's emulated run is not that), plus the
   CSP token (`19` §9). Gate: the diff job is green on both CI platforms.
2. **World colliders.** Build the engine world from region data (`StaticSet` replaced or fed from it); add colliders for
   big props in content (D-524 already starts this on the custom side); small props stay
   decoration. Creation order fixed by authored order (the docs require identical add order). Gate: the repro suite passes with the engine
   behind the seam; collision-pair table in the review updated.
3. **Enemies and bosses.** Make the seam permanent (`EnemyMoveBackend`), port `boss-movement.ts`
   feelers (D-504) to engine casts; keep steering separation. Include push-out. Group-filter every query; no floor in the enemy group.
   Gate: stress scene p95 under budget (re-measured native, quiet), meter shows 0 landings inside.
4. **Player.** Port `player/kinematics/controller.ts` (jump, coyote, dash sweeps, ramps, platforms, step
   rule) onto the character controller. This is the largest and riskiest phase: dash at 40 m/s and ground rules
   are R-2.9 contract items. Gate: `tests/determinism/player-kinematics.test.ts` re-recorded and reviewed
   by feel (`pnpm feel`).
5. **Projectiles and pickups.** Wire `worldHit` and the XP-orb segment test to engine casts;
   pickups as sensors with a group. Gate: projectile repro passes inside `ProjectileSystem`.
6. **Retire the custom path** (`sweep.ts`, `slide.ts`, static grid) once nothing reads it.

Rules and docs that change: R-2.7 (primitives: AABB static plus capsule), R-2.9 (controller contract),
R-2.10 (static grid), R-5.11 (projectile world-hit), R-11.2 (enemy capsule), R-11.15 (spawn rejection,
which must use the engine set), R-16.5/R-16.6 (the dormant physics clauses become binding), charter
§2.5 and §6.4, D-90 reversed, D-451 and D-504 superseded in part, `07` §3.2/§3.3, `10` §3.2, `13` §8
(A6 measures the engine step), `14` §6.

**Golden re-record.** Every replay that moves a unit changes: `golden.bin` and `rich.bin` expected
hashes, the stress tape, `player-kinematics`, `enemy-solids-determinism`, boss and round tests.
Engine and custom runs differed on 2999 of 3000 ticks. Re-record once at the end of phases 3 and 4, review the
diffs by behaviour (positions near solids), not by hash.

### Risks

| Risk | Evidence | Mitigation |
|---|---|---|
| Upstream determinism bugs (#1054, #797, #1053) | issues open at the time of writing | Only boxes, balls and upright capsules; no joints, soft bodies, convex hulls, runtime rotation; native two-platform CI hash job; pin exact version |
| Archived JS repo; snapshot format changes per version | rapier.js archived; 0.36.0 changelog | Pin; do not persist engine snapshots in saves; re-hash on upgrade |
| Emulated amd64 only in this spike | section 4b | Phase 1 gate on native runners |
| Browser engines untested | section 4b | Add Playwright Chromium and Firefox hash runs to the CI job |
| Character controller cost trap | section 4a | Group filters, no snap-to-ground for enemies, measure per phase |
| Controller does not depenetrate | section 4e | Push-out is part of the mover; test starts inside every blocker |
| Hot-path allocation: the JS binding allocates vectors and results per call | seen in API (`computedMovement()` returns a vector; `intersectionWithShape` returns a collider handle wrapper) | Measure GC in the browser; AGENTS §4 forbids hot-path allocation, so this needs an owner decision or a wrapper that reuses vectors |
| Transcendental divergence: V8 `Math.sin`, `cos`, `atan2`, `log`, `pow`, `tan` differ on arm64 vs x64; `exp`, `hypot`, `sqrt`, `cbrt` matched (section 4b). Rapier's guide requires deterministic inputs, so any sim value that reaches the engine (positions, desired movement, shape sizes) must avoid the first group | section 4b | Keep R-16.6 and extend it to everything fed to the engine; allow only `+ - * /`, `sqrt`, `exp`, `hypot`, `cbrt`; lint test drivers too (found a violation in `stress.scene.ts`, fixed in its own commit). The spike's scenario uses `Math.sqrt` only |
| Bundle and CSP | section 4c | Prefer the separate `.wasm` plus a CSP `wasm-unsafe-eval` token; measure with a real build |

## 8. Not verified

- The player controller, projectile system, boss movement and pickups were not integrated into the
  real sim; only enemy movement was. Their costs come from the stand-alone scenario.
- Dash at 40 m/s through a thin wall in one tick (the case D-90 cites) was not tested against the
  engine. Shape casts exist and the scenario uses them for projectiles, so it is expected to work, but
  this is an expectation.
- Native amd64 CPU, browser engines, and any run longer than 3000 ticks or with a second seed.
- GC pressure from the Rapier JS binding in a browser frame.
- `-compat` vs separate-wasm behaviour in the real app build (only measured in a standalone library
  build).
- The Rapier `bodies`-mode rows in 4a, after the last edit (section 4a caveat).
- Behaviour against a hostile scene: 250 enemies pressed against a single rock, a boss arena with
  elevation, thin walls.
- The review's fix commit `6b06172` was named, not evaluated, by this spike.

## 9. Reproduce

```bash
pnpm install --frozen-lockfile
node tools/perf-sim.mjs --physics shared --out /tmp/shared.json            # off | shared | bodies
node tools/perf-sim.mjs --physics bodies --meter --out /tmp/meter.json      # pass-through counters
node tools/perf-sim.mjs --physics bodies --warmup 600 --ticks 2400 --hash-out /tmp/h.txt --out /tmp/p.json
node tools/physics-spike-scenario.mjs --ticks 3600 --out /tmp/scn           # per-tick hashes, timing
node tools/physics-spike-depen.mjs                                          # starts inside a rock
pnpm exec vitest run tests/headless/collision-repro-engine.test.ts
```

Linux: copy the tree without `node_modules` into a `node:26.13.0-slim` (linux/amd64) container,
`npm i -g pnpm@10.33.0`, `pnpm install --frozen-lockfile`, run the same commands, then `diff` the hash files.

## 10. Migration phase 2 (World colliders): what landed and what it costs

Landed by `DECISIONS.md` D-528 on `feat/rapier-phase2`: the module `src/sim/physics` (the one importer of the engine package), the enemy-move seam in `sim/world`, the static world built from the region's solids and solid props, the repro suite on both backends, and the platform-safe-math ratchet. No entity uses the engine in a run; every existing hash is unchanged.

Cost, `tools/perf-sim.mjs --engine off|build|slide` on the `13` §10 stress scene (120 s window, 245 to 250 enemies, projectiles at cap), six interleaved rounds on a quiet host (load average about 3, an Apple arm64 laptop, Node 26.13.1; not the target machine, `13` §1.2). `PERF_SIM_BUDGET_MS` is 5.45.

| Mode | Median p50 (ms) | Median p95 (ms) | Worst p95 of 6 (ms) |
|---|---|---|---|
| `off` (stock slide) | 0.749 | 0.839 | 0.842 |
| `build` (init and world build timed outside the tick, stock slide) | 0.753 | 0.842 | 0.848 |
| `slide` (all enemies resolved in the engine's world, with push-out) | 1.138 | 1.266 | 1.298 |

- Engine slide adds about 0.39 ms at p50 and 0.43 ms at p95, far under the budget.
- World build, Verdant Outer, 35 colliders (platforms and obstacles including solid props, plus four walls): median 0.14 ms warm, about 26 ms for the first build in a process (cold). Region transitions build one world per region record, once.
- `initPhysics()`: 15 to 30 ms in Node.
- Not measured here: the browser load of the 4.4 MB module (spike §4d: about 50 ms in headless Chromium), a build in a run's loading phase, and any hot-path allocation cost (the binding allocates per call; D-528 owner-to-confirm item 4).

## 11. Migration phase 3 (Enemies and bosses): what landed and what it costs

Landed by `DECISIONS.md` D-529: enemy and boss movement resolve in the engine's static world in every run (the mover is installed by `initPhysics`, awaited at app boot, in each lab mount and in the headless test setup); boss feelers are capsule casts; the ring spawn reads a table instead of `sin`/`cos`; the goldens, the two M2 lab recordings and the bot-driven gate seeds were re-made on linux/amd64.

Cost on the `13` §10 stress scene, six interleaved rounds (load average 2.5 to 3.1, Apple arm64 laptop, Node 26.13.1; not the target machine, `13` §1.2; `PERF_SIM_BUDGET_MS` is 5.45):

| Mover | Median p50 (ms) | Median p95 (ms) | Worst p95 of 6 (ms) |
|---|---|---|---|
| Stock slide | 0.750 | 0.844 | 0.852 |
| Engine mover (broad phase, then the engine near a solid) | 0.802 | 0.909 | 0.917 |

The broad phase is why phase 2's 0.39 ms (every enemy step asked the engine) fell to 0.05 ms: a step no solid can touch never reaches the engine. Hot-path allocation of the engine paths is in D-529 item 4; the engine's JS binding allocates a wrapper per call, so only near-solid steps pay it.

## 12. Migration phase 4 (Player): the result and why

Outcome (`DECISIONS.md` D-530, superseded by D-550: the player's step now uses the engine's broad phase for its candidate boxes and the rulebook's exact double-precision clip for the contact, and the character controller is not used; the text below is the phase-4 finding that led there): the player stayed on the stock sweep. The engine path was built (per-axis character-controller slide for the horizontal step, analytic ground and ramps) and holds 58 of the 62 player-contract cases, but the engine rests a capsule 1 cm short of a wall and cannot rest exactly on the contact the contract asserts to a billionth, and putting it on the contact lets the capsule through on the next tick (the skin). The four failing assertions and their values are in D-530. What shipped: the platform-safe aim-yaw conversion (`sinCosOf`), the tested drop-in engine path, a re-recorded `golden.bin`. Whether to accept the skin as the contact (a rulebook-visible 1 cm) is the owner's decision; the vertical half (ramps as rotated cuboids, `y` from engine contacts) was not attempted.

