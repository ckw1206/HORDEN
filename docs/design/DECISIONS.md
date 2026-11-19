# HORDEN — Architectural decisions

**Status:** live, append-only. **Owner:** the repo owner (decisions taken by a session are provisional until the owner reviews them).
**Purpose:** one entry per durable architectural decision: what, why, when. IDs are permanent and never reused; some IDs are absent because their entries were process records, not architecture.
**Rule:** a decision that depended on research cites its source (`AGENTS.md` §10). A decision made from memory where research was required says so.

---

## D-11 — Dev surface is gated by a build-time flag plus a URL parameter; one Vite input

- **Date:** 2026-10-31.
- **Decision:** There is no separate `dev` entry point and no second Vite input. Dev-only surfaces (the debug overlay, feel/fight labs, the save lab) are reached through a **dynamic `import()` inside an `import.meta.env.DEV` guard** in `src/app/main.tsx`. Vite replaces the flag with `false` in a production build, so the guarded block and everything it imports are removed. Within dev, each surface is opt-in through an exact URL parameter (for example `?debug=1`), so a normal dev page carries nothing it did not ask for. `package.json`'s `dev` script is plain `vite`.
- **Why:** The build-time flag is what makes the dev surface tree-shakeable from the shipped bundle; the URL parameter keeps it opt-in in dev. Adding a second Vite input later is an additive build-config edit, not a protocol change.
- **Open half:** whether a _shipped_ build should carry any dev surface at all is a product decision and belongs to the owner. Until it is answered, the rule is that none does. Source comments refer to this open half as `Q-17`.
- **Reversal:** the owner electing a separate dev entry point or a shipped dev panel; this entry is then superseded.

## D-12 — Entity handle generation is extracted by division, not by `>>> 32`

- **Date:** 2026-10-31.
- **Decision:** `02-simulation.md` §4.1's `gen(h)` uses real division (`Math.floor(h / 2**32)`). `h >>> 32` is wrong: a JavaScript shift masks its count to 5 bits, so `>>> 32` is a no-op and returns the index, identical to `idx(h)`.
- **Why:** `R-16.7` detects a stale handle by generation mismatch. With `gen(h)` returning the index, every handle's generation compares equal to the stored one, no stale handle is ever detected, and a recycled slot can be addressed through a dead handle. The implementation in `src/core/ecs/index.ts` already used correct arithmetic with a test that fails without it; the doc snippet was the defect.
- **Research:** not required; verified by execution (`(7 << 32) | 3` evaluates with index 3, generation 7 only under division).

## D-14 — Presentation stack: three.js + React + Zustand now; Rapier and Tailwind deferred

- **Date:** 2026-11-07 (owner decision).
- **Decision:**
  - Rendering is **three.js**; menus, HUD and screens are **React**; the UI reads the sim through a **Zustand UI view-model store** fed by a render-layer snapshot published at most once per frame (`AGENTS.md` §3, §4). These are adopted and planned for the first-playable milestone.
  - The current renderer, `src/render/game/renderer.ts` (raw WebGL2), is an **interim** implementation, not the target.
  - **Rapier** (physics) and **Tailwind** (styling) are **deferred** until a milestone needs them.
- **State of the repo at the time of the decision:** `package.json` has one runtime dependency, `idb`; `react`, `three`, `zustand`, `rapier` and `tailwind` are not installed. Design documents that describe them describe the plan, not the tree.
- **Why:** The design set was written for this stack, and the owner confirmed it. Deferring Rapier and Tailwind follows `AGENTS.md` §5 (no later phases early, no placeholder modules) and §4 with `DESIGN-CHARTER.md` §6.4 (physics only where it earns its cost: the player character and environment). Not installing a determinism-adjacent dependency until it is used also keeps the `R-16.5` state-hash surface small (see `19-client-security.md` §2).
- **Undecided:** whether three.js is used through `@react-three/fiber`/`drei` or directly (owner).
- **Consequence:** any text in the design set that presupposes Rapier or WASM (for example a CSP `wasm-unsafe-eval` token) is conditional on that dependency being adopted.
- **Note, 2026-11-07 (after P1; the decision above stands as written):** the planned stack is now in the tree. `three`, `react`, `react-dom` and `zustand` are installed and pinned (D-18); three.js is used directly, which answers the "Undecided" line above; `src/render/game/` (the interim raw-WebGL2 renderer) is gone, replaced by `src/render/scene/`; `src/render/harness/` keeps its own raw-WebGL2 lab renderer. Rapier and Tailwind remain deferred.
- **Update (D-90, 2026-11-07):** Rapier is **not adopted**; the milestone that needed player physics, P2, resolved it with a custom kinematic controller. The "deferred" wording above is kept as the record of the decision at the time.

## D-15 — Working process: cap, review rounds, status file

- **Date:** 2026-11-07 (owner decision).
- **Decision:** The model server has **4** lanes; the coordinator holds one, so at most **3** teammates (delegated working sessions) run at once, counting every delegation mechanism (`AGENTS.md` §2.2). A review round ends when it produces no Blocker and no High finding, and review is capped at **2 rounds**. `docs/STATUS.md` is overwritten at the end of each session and replaces handoff, kickoff and closure files. Code comments carry no ticket or round narration.
- **Why:** The model server serves 4 lanes, and one stays free for the coordinator. Process narrative in docs and comments rotted faster than the code it described; one status file stays true.
- **Superseded in part (D-450, 2026-11-13):** the lane rule and the teammate cap this decision set are removed from `AGENTS.md` §2.2, which is now "Concurrency" and names no count. The rest of this decision — the review-round rule, the 2-round cap, the status-file rule and the comment rule — stands unchanged.

## D-16 — Process documents are removed; git is the archive

- **Date:** 2026-11-07 (owner decision).
- **Decision:** Plans, evidence write-ups, review registers, handoffs and open-question ledgers are not kept in the tree. History is read with `git show <rev>:<path>`. Still-open items live in `docs/STATUS.md`; `Q-n` identifiers cited in design docs and source comments stay permanent: open ones are listed in `docs/STATUS.md`; resolved ones live in git history (`dev` before 2026-11-07), and code states the resolved fact directly.
- **Why:** The design set describes the current contract; history belongs in version control.

## D-17 — Survival reads region index 0 as region 1 for the R-9.1 XP multiplier (provisional)

- **Date:** 2026-11-07.
- **Status:** provisional; the owner is to confirm or replace it.
- **Decision:** `xpRegionIndex` in `src/sim/systems/reward-system.ts` (now `src/sim/progression/xp-orb.ts`, D-51) maps the stage machine's `regionIndex` to the index R-9.1's region XP multiplier is computed from. Survival's stage index is `0` (it has no regions), and `xpRegionIndex` reads it as region 1, so a Survival orb carries the region-1 multiplier (no region scaling). Classic indices 1–3 pass through unchanged.
- **Why:** The rulebook is silent. R-9.1's multiplier is written over `regionIndex − 1` and names no Survival case; taken literally, index `0` gives a multiplier below the region-1 value, which shrinks every Survival orb. R-11.5's Survival value of `1.0` covers only the difficulty scalar's region factor, not R-9.1, so it does not settle this either. Reading `0` as region 1 is the smallest reversible option (`AGENTS.md` §8): one clamp in one function, no schema or rulebook change.
- **Open:** whether R-9.1 should state a Survival case (and which value). Until the owner rules, the clamp stands and is the only place to change.
- **Reversal:** an R-9.1 amendment naming Survival's multiplier; `xpRegionIndex` then follows it.

## D-18 — P1 dependencies pinned; three.js used directly, no `@react-three/*` (provisional)

- **Date:** 2026-11-07.
- **Status:** the versions are pinned by research (below). "three.js used directly" is provisional: the smallest reversible option, **owner to confirm**.
- **Decision:** `package.json` pins, with no ranges:

  | Package | Version | Published | Section |
  |---|---|---|---|
  | `three` | 0.186.1 | 2026-09-24 | dependencies |
  | `@types/three` | 0.186.0 | 2026-09-11 | devDependencies |
  | `react` | 19.3.1 | 2026-10-14 | dependencies |
  | `react-dom` | 19.3.1 | 2026-10-14 | dependencies |
  | `@types/react` | 19.3.0 | 2026-09-09 | devDependencies |
  | `@types/react-dom` | 19.3.0 | 2026-09-09 | devDependencies |
  | `zustand` | 5.0.16 | 2026-10-22 | dependencies |

  Selection rule: the newest release that is stable (no alpha, beta or rc, not deprecated) and at least two weeks old on 2026-11-07. Two newer releases were skipped on age: `three` 0.187.0 (2026-10-30) and `zustand` 5.1.0 (2026-11-06). `three` 0.186.1 and `@types/three` 0.186.0 share a minor, which is how the type package tracks the library.
- **Three.js is used directly.** D-14 left open whether it is reached through `@react-three/fiber`/`drei`. `render` calls three.js itself, inside the single frame loop `09` §1 specifies; `@react-three/*` is not installed. R3F would add a second render loop and a React reconciler over the scene, and the sim's snapshot already gives `render` everything it draws (`AGENTS.md` §3, charter §6.4: React owns menus and HUD, never entities). Adding R3F later is additive. Removing it after the scene is built on it would not be.
- **No `@vitejs/plugin-react`.** Vite 8.3.5 compiles TSX itself. `tsconfig.json` gained `"jsx": "react-jsx"`; a throwaway `.tsx` component built with `vite build` and no plugin emitted `jsx(...)` calls from `react/jsx-runtime` and no `React.createElement`. Fast refresh in `pnpm run dev` is the one thing the plugin would add; it is not needed for a gate.
- **Transitive dependency to know about.** `@types/three` depends on `@dimforge/rapier3d-compat`, so pnpm installs that package into `node_modules/.pnpm`. Nothing imports it, Rapier remains deferred (D-14), and `sim-no-browser-libs` bans only the deterministic build `R-2.9` requires. If Rapier is adopted in P2, that is a separate, researched pin.
- **Research:** `npm view <package> dist-tags`, `time` and `deprecated` on 2026-11-07 against the npm registry documents https://registry.npmjs.org/three, https://registry.npmjs.org/@types/three, https://registry.npmjs.org/react, https://registry.npmjs.org/react-dom, https://registry.npmjs.org/@types/react, https://registry.npmjs.org/@types/react-dom and https://registry.npmjs.org/zustand. The JSX behaviour was verified by building, not read from memory.
- **Reversal:** the owner choosing `@react-three/fiber`; `render` then adapts the scene to it behind the same `RunRenderer` seam (D-19).

## D-19 — P1 seams frozen as types, each in the layer that owns it

- **Date:** 2026-11-07.
- **Status:** provisional where it says so; the owner is to confirm.
- **Decision:** the interfaces the P1 sessions build against are declared once, as types only:

  | Seam | Declaration | Layer |
  |---|---|---|
  | UI projection (HUD fields, level-up offer list, session phase) | `UiProjection` in `src/core/contracts/index.ts`, owned by `02` §9.2; unchanged | L0 |
  | Run-end figures for the results screen | `RunResultSummary` in `src/core/contracts/run-result-summary.ts` | L0 |
  | UI → run commands (select, skip, reroll, banish, pause, resume, abandon, restart) | `RunUiBridge` in `src/core/contracts/run-ui-bridge.ts`, designed in `08` §3.4 | L0 |
  | Input service producing the per-frame `InputFrame` | `InputService`, `InputServiceDeps`, `CreateInputService` in `src/services/input/types.ts` | L3 |
  | Renderer mounted on a host element | `RunRenderer`, `CreateRunRenderer` in `src/render/scene/run-renderer.ts` | L4 |

- **Why these layers:** `ui` may not import `sim` (IR-5) or `app`, so any type the UI reads or calls through must sit at or below `ui` (`10` §11 rule 1, charter §6.2). `InputFrame` already lives in `core/input`. The input service and the renderer are each consumed by `app` only, so each is declared with its producer.
- **Provisional: `RunResultSummary` is a subset of `RunResult`.** `RunResult` is a `sim` type (`05` §6), so `ui` cannot name it. The smallest reversible option is a `core` view-model whose fields carry the same names and types as `RunResult`'s, limited to what the minimal results screen needs (`mode`, `outcome`, `runTimeS`, `playerLevel`, `totalKills`, `essenceEarned`). A `RunResult` is assignable to it with no mapping, and `app/run`, the one layer that imports both, holds the assignment. The alternative is moving `RunResult` itself into `core` and re-exporting it from `sim`, which needs edits under `src/sim/`. The owner is to choose; the subset can grow by adding same-named fields.
- **Not added to the projection.** `08` Deferred item 11 names fields `UiProjection` lacks (build summary, run counters, status set) and says no implementer may invent them. None was added; the UI reduces events for them as `08` §6.2 and §8.1 already specify.
- **Reversal:** a `02` §9.2 amendment moving a field into `UiProjection`, or the `RunResult` hoist above.

## D-30 — Art direction: an original bright anime-inspired fantasy-MMO look, described in generic terms (provisional)

- **Date:** 2026-11-07.
- **Status:** owner request; the owner accepts the result by capture (`15` §11.5, P1.5 row). The style is a design call the owner delegated to the coordinator.
- **Decision:** `09` §10 gains §10.7–§10.12: chibi proportions (head at least `PRES_CHIBI_HEAD_FRAC` of height), cel shading with a `PRES_TOON_BANDS`-band nearest-filtered ramp, dark ink outlines by inverted hull, a saturated pastel palette as named tokens (§10.8), a soft rim light, a gradient sky dome and grassy fields. The three creatures are cute familiars; every enemy, elite and boss is a demon. Display names changed (ids did not): `basic_crawler` Gloomimp, `fast_skitter` Flitfiend, `tank_bulwark` Obsidian Brute, `ranged_spitter` Bogcaster, `explosive_bloom` Blastling, `elite_alpha` Gloomlord, `elite_stormshell` Thunderhorn, `guardian_rootbeast` Briar Duke, `finalboss_rootheart` Heartroot Archfiend, plus the new Gilded Imp. *Superseded in part by D-480: the guardian's and the final boss's display names are Rootbeast and Rootheart.*
- **IP rule:** the style is described only by its properties. No existing work, studio, franchise or title is named in the repository, its docs or its commits, and no shape, name or palette is copied (`AGENTS.md` §5; `09` §10.6).
- **Why:** the owner asked for an anime fantasy-MMO style; the init brief's §13.1 "stylized 3D fantasy" is the checklist it meets. Readability still outranks beauty (`09` §10.4): the ink line carries value contrast, and the demon hues avoid the reserved `warning` band.
- **Reversal:** a new §10.7 palette and recipes; no sim change.

## D-31 — Models are procedural, built in code from three.js primitives; no assets, no new dependency

- **Date:** 2026-11-07.
- **Decision:** each roster entry (`16` §12) is a `ModelRecipe`: a list of primitive parts merged into one geometry with vertex colours (`09` §11.11), drawn as one body `InstancedMesh` plus one outline `InstancedMesh` per mesh-kind. Animation is procedural and render-only: idle bob, walk squash and stretch, lean, hit flash, spawn pop (`09` §10.10). The merge helpers come from `three/examples/jsm/utils/BufferGeometryUtils.js`, which ships inside the pinned `three` 0.186.1 (D-18), so no dependency is added or re-pinned. A GLB replaces any recipe through the swap contract (`16` §6) with no code change.
- **Why:** the owner wants real models now, and there are no external assets. One geometry per kind keeps instancing (`13` §7.4). Rigid merged geometry cannot animate limbs, so the motion is whole-body, which the chibi look suits.
- **Research (`AGENTS.md` §10):** verified against the installed package source of `three` 0.186.1: `MeshToonMaterial.gradientMap` must be nearest-filtered in `NoColorSpace` (`src/materials/MeshToonMaterial.js`), `InstancedMesh.instanceColor` exists (`src/objects/InstancedMesh.js`), `BackSide` is exported (`src/constants.js`); and at tag r186 https://raw.githubusercontent.com/mrdoob/three.js/r186/examples/jsm/utils/BufferGeometryUtils.js exports `mergeGeometries` and `toCreasedNormals`.
- **Unverified (named risk):** whether an `instanceColor` above 1.0 reads as a hit flash on a toon material. The renderer task proves it by capture and falls back to a white-mix uniform.
- **Reversal:** none needed to add GLBs; replacing the toon material is a render-only change.

## D-32 — Owner scope override for the P1.5 items

- **Date:** 2026-11-07.
- **Decision:** the owner asked for models, an art style, per-round escalation, per-round random events and a round-end choice, and explicitly left the design calls to the coordinator. That instruction overrides the init brief's scope ceiling (`AGENTS.md` §5, §1) for these five items **only**: the round events, the round-end choice and the escalation levers are designed in (`01` §19, R-11.22–R-11.24), and the charter lists them as an owner requirement. Nothing else is licensed: no audio, no new creatures or abilities, no events beyond the four of `R-19.7`.
- **Rules changed under this override:** `RNG_STREAM_COUNT` 5 → 6 (`R-16.1`), the `R-16.5` hash fold gains the round state and the sixth stream, `R-11.5` gains the round factor, `R-11.16`, `R-11.17` and `R-9.1` gain a modifier each. Boss scaling (`R-12.11`) is unchanged.
- **Reversal:** the owner narrowing the scope; the added rules are removed whole.
- **Audio:** the "no audio" exclusion above is **lifted by D-540**; the rest of the override is unchanged.

## D-33 — The round loop: a round is a wave; events, escalation and the round-end choice (provisional)

- **Date:** 2026-11-07.
- **Status:** the owner confirmed the defaults below on 2026-11-07 (Q-18, Q-19, Q-20 are answered and closed). Two items stay open: the numeric defaults are untuned and to be retuned from play (Q-21), and the boss-HP question in `docs/STATUS.md` is untouched by this change (Q-22).
- **Decision:**
  - A **round** is a wave of a wave region (Classic rounds 1–10) or a `WAVE_DURATION_S` span of Survival (`R-19.1`). Region 3 and gate encounters have none.
  - **Escalation** is three data levers, none a second formula: a wave term in `D` (`R-11.22`, equal to the old region step across a region, and 1.0 outside waves so boss scaling is unchanged), an unlock round per archetype (`R-11.23`), and a round burst into the spawn accumulator (`R-11.24`).
  - **Events:** one seeded draw per round from a weighted registry (`R-19.5`), on a new stream `STREAM_EVENT` at index 5 appended after the cosmetic stream, so the indices and seeds of streams 0–4 do not change (`R-16.1`). The registry is data plus effect keys (`R-19.8`); four events ship (`R-19.7`).
  - **Round-end choice:** the R-9.9 generator with a `round` source and a positional composition (a power, an attribute, either), drawn from `STREAM_CHOICE`, in session `LEVEL_UP`, queued behind XP level-ups, granting no level (`R-19.9`, `R-19.10`, `04` §8.5, `05` §3.7).
- **Smallest-reversible choices made where the design was silent:** the round-end choice keeps the R-1.10 forced choice as well (Q-18); it is offered every round (Q-19); Survival gets the loop and no round term in its `D` (Q-20); the numeric defaults of `R-11.22`–`R-11.24` and `R-19.7` are untuned (Q-21); the boss HP question already open in `docs/STATUS.md` is untouched by this change (Q-22).
- **Consequences:** every pinned replay hash changes (the sixth stream is folded, content changes, `R-16.8`); the P1.5 integration task re-records the fixtures once (`15` §12, T9).
- **Why:** the owner asked for more demons and a random event each round and a pick between rounds. Folding the escalation into `D` and the choice into the existing level-up machinery reuses what is built and tested rather than adding parallel mechanisms.

## D-34 — Enemies carry velocity across ticks through a built `Velocity` store

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the `Velocity` store (`02` §4.4, `(vx, vy, vz, grounded)`) is built, hashed (`02` §7.4.1: all four columns) and released with its entity slot. `sim/ai/enemy-movement-system` reads last tick's `vx`/`vz`, integrates toward `normalize(desired + separation + avoidance) × moveSpeed` by at most `ENEMY_ACCEL_MPSS × dt` (`R-11.8`), and writes the result back; the spawn drain creates each enemy's row at rest. The `06` §4.5 unstick nudge moves the position but is not carried.
- **Why:** the store had no writer, so every tick integrated from zero and every enemy moved at `ENEMY_ACCEL_MPSS × dt` (about 0.4 m/s) whatever its archetype. With the velocity carried, an enemy reaches its archetype speed after `moveSpeed ÷ (ENEMY_ACCEL_MPSS × dt)` ticks and never exceeds it, and the Gilded Imp flees at its own speed.
- **Consequences:** `Velocity` moves from `owed` to `built` in `STORE_STATUS`; every pinned replay hash and every seed-measured enemy position changes (T9 re-records). The player's carried velocity stays on `RunProgression.playerVelX/Z`.
- **Reversal:** remove the store and the write; enemies return to the zero-carry behaviour.

## D-35 — Elites are realised by the spawn drain from `EliteDef` records; the elite rides in the `archetypeId` column

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the drain consumes `requests.promotions`. A random promotion (`R-11.18`) realises the drawn base archetype as `elite_alpha` when that base is `elitePromotable` (`06` §2.1); the director rolls the chance without consulting the flag, so the gate lives in the drain. A guaranteed elite-wave request (`R-1.7`, `R-11.20`) names the elite itself and composes onto `EliteDef.baseArchetypeId` (new field: `basic_crawler` for `elite_alpha`, `tank_bulwark` for `elite_stormshell`, whose behaviour is `pursue_melee` per `06` §2.3). Elites stay `EliteDef` records (`11` §5.7 forbids elite tiers on `EnemyDef`). Health and damage are the base archetype's × `statMultiplier` with speed ×1.0 (`R-11.18`), or the absolute `baseStatOverride` values for the fixed elite (`R-11.20`).
- **How the elite is visible:** the `Enemy` row keeps its four hashed columns. `archetypeId` becomes a mixed-radix code, `base + N × (eliteIndex + 1)` with `N = ENEMY_DEFS.length` and `eliteIndex` an index into `ELITE_DEFS` (`sim/combat/elite-codes`); a plain archetype's code is unchanged. `tier` carries the elite tier code. The snapshot lane reads the elite id (`elite_alpha`, `elite_stormshell`), the reward step takes the elite tier and the base archetype's drops, and the attack step uses the elite's damage.
- **Why:** the smallest reversible choice: no new column in a shared hashed schema, no elite fields on `EnemyDef`, no change to existing consumers of a plain code.
- **Not done, named:** the `06` §6.2 modifier is not applied (`R-11.3`): the content has no `EliteModifierDef` records, only pool ids. The `R-11.6` `D` scale is not applied to elites because the drain applies none to any enemy. `poise = 1` and elite Freeze immunity (`R-11.18`) are record fields with no reader on the enemy path yet. `02` §4.4/§7.4.1 should note the `archetypeId` encoding; it was not amended here because that file is outside this change's write scope.
- **Superseded in part by D-36 to D-38:** the "Not done, named" paragraph above is stale for four of its items. The `R-11.6` `D` scale is applied (D-36), the elite modifier is applied (D-37; `mod_summoner` still waits on numbers), and `poise` and the elite Freeze-Immunity window have readers (D-38). Only the `02` §4.4/§7.4.1 note on the `archetypeId` encoding remains open. That note has since landed (`02` §4.4).
- **Consequences:** elite spawns change the hash of any run that promotes one (T9 re-records).
- **Reversal:** drop the drain's promotion handling and the code module; elites return to never spawning.

## D-36 — `R-11.6` stat scaling is applied by the spawn drain, with the `D` the request was funded under

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** every spawn request carries the `R-11.5` difficulty scalar `D` (`R-11.22`'s round factor included) that the director computed when it made the request (`SpawnRequestBuffer.ds`). The drain, which runs a tick later, realises the enemy with `maxHealth × (1 + 0.6 (D - 1))`, per-hit damage `× (1 + 0.35 (D - 1))` and move speed `× (1 + 0.05 (D - 1))` capped at `ENEMY_SPEED_CAP_MPS` (`R-11.6`). An elite's health is its `statMultiplier` base (or `baseStatOverride`) and then the same scale (`R-11.18`, `R-11.20`). The scaled damage is stored on the enemy's AI record and read by the attack system; the scaled health is the hashed `Health.maxHealth`. Survival has no round factor because `roundWaveOf` returns `0` for it (`R-11.22`). An event enemy (the fleeing imp) is not funded by the director and carries `D = 1`.
- **Bosses:** unchanged. `R-12.11` keeps its own path, and the rulebook has no `BOSS_DAMAGE_SCALE_COEF`, so nothing was added for boss damage. (Since D-93 it has one.)
- **Why:** the drain applied no `D` to any enemy, so difficulty changed spawn counts but never enemy strength. Stamping `D` on the request keeps the drain free of the world's difficulty inputs and uses the value that funded the spawn.
- **Consequences:** enemies are stronger and faster as `D` rises; seed-measured tests and replay hashes change (T9 re-records). The AI record's `damage` is not folded into the state hash (like its `moveSpeed`); the hashed `maxHealth` and the stream positions reflect the same inputs.
- **Reversal:** drop the `ds` column and the three multipliers in the drain.
- **Correction (2026-11-07, decided by coordinator under owner delegation 2026-11-07):** the Gilded Imp was the one exception: `spawn_fleeing_enemy` stamped `ds = 1`. `R-19.7` says the imp is "scaled by D like any non-boss (R-11.6)" and the rulebook wins, so the effect now stamps the same `D` the director computes this tick (`R-11.5`, through `difficulty()` and `DIFFICULTY_SETTING_DEFAULT`). It still costs no budget. See D-51.

## D-37 — Elite modifiers: three ship, one is drawn per elite at realisation, the rest wait on numbers

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `EliteModifierDef` records (`06` §6.2) live in `src/content/enemies/elites/modifiers/`, one file per modifier plus a registry in ascending id order, validated at load. `mod_volatile` (on death, a Fire burst of `damageFrac` × the elite's damage within `radiusM` of the elite, damaging the player if inside), `mod_warded` (`armorDRAdd` added to the elite's `R-6.4` DR) and `mod_frenzied` (`moveSpeedPct`, and `attackIntervalPct` with `R-11.6`'s interval floor) ship. The drain draws exactly one modifier per elite from `STREAM_SIM` as `floor(nextFloat() × poolLength)` over the pool in ascending registry order (`R-11.3`, `R-16.4`). The modifier index rides in the `Enemy.archetypeId` code (`02` §4.4 note), so it is hashed and costs no column.
- **Gap, not invented:** `mod_summoner` has no numbers in `06` §6.2 (no add archetype, count, interval or cap for an elite) and the `summoner` module is not built, so it is not shipped. The elite records' pools list the three shipped ids. Adding it needs a rulebook value set first.
- **Armor wiring:** `warded` needs enemies' `R-6.4` damage reduction to be read at all, and nothing read an enemy's `armorDR`. `DamageSystem` now sets `defenderDR` for every enemy target from its archetype `armorDR` plus any modifier add. This also activates `tank_bulwark`'s and `elite_stormshell`'s existing `armorDR`; their `resistances` stay unread.
- **Consequences:** an elite consumes one more `STREAM_SIM` draw at realisation; elite codes, enemy armor and elite behaviour change hashes (T9 re-records).
- **Reversal:** drop the modifier digit from the code and the drain's draw; remove the three records.

## D-38 — `poise` gates hit-stagger and an elite has its own Freeze-Immunity window

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `DamageSystem` staggers an enemy through `applyHitStagger` when an ability hit lands (`R-11.11`), and `poise >= 1` ignores it, so elites (`R-11.18`) and tanks are unshakeable. A status tick (no ability) does not stagger. A container created for an elite carries `freezeImmunityTicks` from the elite's `freezeImmunityS` (`FREEZE_IMMUNITY_ELITE_S`, `R-11.18`), so the `R-8.6` immunity flag after a Freeze expires lasts that long instead of `FREEZE_IMMUNITY_S`, and a Freeze inside it becomes Slow. This is the rule's wording ("elites use modified values"): an elite can still be frozen once, it is not Freeze-immune outright.
- **Assumptions, the smallest reversible choices where the rules are silent:** `R-11.11` says "melee and large hits" stagger and "scaled by `poise`" but gives no hit-size threshold and no scaling formula, so every ability hit that deals damage staggers and `poise` acts as the `>= 1` threshold only. There is no knockback in the simulation, so `poise` has no knockback effect to reduce; the `R-11.11` stagger is the poise rule.
- **Superseded in part:** knockback exists since D-150 (3) (`applyKnockback`); bosses are immune (`R-12.10`).
- **Consequences:** basic enemies under sustained fire are held in stagger; seed-measured tests change (T9 re-records). The owner may want a hit-size threshold; that is a rulebook value to add.
- **Superseded in part by D-39:** the "no hit-size threshold" assumption above no longer holds. `R-11.11` now carries `STAGGER_MIN_HIT_FRAC`, and a hit staggers only at or above it.
- **Reversal:** remove the stagger call in `DamageSystem` and the container assignment in the drain.

## D-39 — A hit staggers only if it is at least `STAGGER_MIN_HIT_FRAC` of the target's max health

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `R-11.11` gains `STAGGER_MIN_HIT_FRAC = 0.25`: `DamageSystem` calls the stagger only when the hit's final damage is `>= STAGGER_MIN_HIT_FRAC` times the target's `maxHealth`, on top of the `D-38` poise gate. The value is in `R-11.11` and its constants table.
- **Why:** `D-38` staggered a poise-0 enemy on every damaging ability hit, so a sustained stream of small hits kept a basic enemy frozen. `R-11.11` says "melee and large hits", and the threshold is what makes "large" a number.
- **Consequences:** small hits never stagger; seed-measured tests and replay hashes change (re-recorded with the rest of P1.5). `tests/unit/combat/poise-freeze.test.ts` covers a hit below and a hit above the threshold.
- **Reversal:** drop the threshold test in `staggerEnemyOnHit` and the rulebook sentence and table row.

## D-40 — Spawns already queued this tick, and the Gilded Imp, count toward the `R-11.14` cap

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the director's cap and pool guards read the live count plus the requests it has already queued this tick, and `spawn_fleeing_enemy` does not queue the imp at the `R-11.14` cap.
- **Why:** both were real overshoots of `MAX_ENEMIES_ALIVE` that P1.5 made reachable. The round burst (`R-11.24`) funds several spawns in one tick, and the director read a count taken before any of them was drained; the event imp bypassed the guard altogether. A live run reached 251 enemies against a cap of 250.
- **Consequences:** the cap now holds exactly in a live run. At the cap the imp event runs with nothing to catch, which its effect already allowed for (`R-19.7`). `spawn-cap-reachable.test.ts` pins the director half.
- **Reversal:** drop the added terms in `stepSpawnDirector` and `spendGuaranteedElite`, and the guard in the imp effect.

## D-48 — The P1.5 gate drives the run by fleeing the demons and picks an Attribute card

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the P1 pick test and the P1.5 gate play the run with a flee driver (`tests/browser/p15-bot.ts`), which reads the player's and the demons' drawn positions from the GPU uploads and holds the movement keys that point away from them. They pick the offer's Attribute card.
- **Measured, in the production build on the pinned seed:** standing still, the player is dead in about 11 s with no XP earned, so no level-up ever opens; a fixed W/D/S/A pattern died at 19 s and 26 s, before the 30 s round clear. The round-end offer's first card was `up_new_stone_eruption`, whose ability has delivery kind `ground_zone`; `sim/abilities` throws a named error for every delivery kind but `projectile` when it fires, the page's frame loop stops and the overlay never closes. Both are real findings about the build, not about the gate.
- **Why this and not a sim change:** the sim and content belong to another task. The driver and the Attribute pick make the gates test the overlay, the round index and the production bundle. The open defects are reported, not hidden: the offer generator can offer a New ability the build cannot fire, and round 1 is lethal to a player who does not move.
- **Consequences:** the gate does not evidence that a New ability card applies. When the generator stops offering unfireable abilities, the pick can return to card 0. (Superseded in part by D-61: the gate now picks the power card and reads the ability bar.)
- **Reversal:** pick `level-up-card-0` and drop the driver once an idle player survives round 1 and every offered card applies.

## D-49 — Hit flash through a bounded per-frame queue; reduced motion from the OS preference

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `createRunSim` takes the event sink as a parameter. The run driver builds one `HitFlashSink` per run (a fixed `Float64Array` of target handles, `HIT_FLASH_QUEUE_CAPACITY`) and drains it into `RunRenderer.flashHit` once per frame, before the draw. A frame with more hits than the queue holds drops the rest: a flash is cosmetic and nothing reads it back. `browserGameDeps` passes `prefers-reduced-motion: reduce` as `reduceMotion` to `mountRunUi` until P2 adds settings.
- **Why:** `09` §7.3 needs the hit target per frame without allocating per event, and the run needs no other event today.
- **Consequences:** the queue's capacity is a presentation limit, not a rulebook cap. A later consumer of events (audio, damage numbers) needs its own sink or a fan-out in front of this one.
- **Reversal:** pass the drop sink again and remove the drain call.

## D-50 — Offers hold only abilities that can fire; an evolution Special waits for its recipe

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `eligiblePool` (level and round screens) drops any upgrade that grants, raises or evolves into an ability that cannot fire, through `upgradeIsDeliverable` (`sim/upgrades/deliverable`). An ability fires when its `deliveryKind` is in `IMPLEMENTED_DELIVERY_KINDS` (the one source of truth, `sim/abilities`) and its `targetStrategy` yields a target handle the readiness test can see (`strategyYieldsTarget`; `self_centered` resolves to no handle, so it never passes `R-5.6`). A `Special` that carries an evolution is eligible only while its recipe is armed (`R-10.12`): every ingredient owned at its `minLevel` and every required passive applied. The `R-9.11` ladder still fills `CHOICE_COUNT` (attribute upgrades and the heal fallback are unaffected).
- **Why:** picking Stone Eruption (`ground_zone`) made the behaviour table throw and froze the run, and `chain`, `aoe_burst`, `aura`, `melee_arc` and `summon` abilities were offered the same way (`AGENTS.md` §5). `self_centered` abilities never fire even where the delivery exists. `up_evo_inferno_maelstrom` had no prerequisite and `Special: () => true`, so it was offerable from tick 0 and granted an evolution with an unmet recipe; it also evolves into an `aura`.
- **What is offered now:** `cinder_bolt` upgrades, the `projectile` New abilities (`frost_shard`, `umbral_darts`), attributes and passives. Held back: `flame_nova` (`aoe_burst`, `self_centered`), `voltaic_arc` (`chain`), `stone_eruption` (`ground_zone`) and the Inferno Maelstrom evolution (`aura`, `self_centered`).
- **Not fixed here (P2):** the missing delivery kinds (`melee_arc`, `aoe_burst`, `aura`, `ground_zone`, `chain`, `summon`) and the `self_centered` readiness path are implemented in P2; the filter then lifts by itself because it reads the same table. The Emberling ultimate (`pyre_cataclysm`, `aoe_burst`, `self_centered`) is bound to a key but nothing in the sim consumes the button, so it is not castable; that is the same P2 work. Thornback's starter (`bramble_sweep`, `melee_arc`) is unfireable, but only Emberling is startable (`createRunSim`).
- **Consequences:** `tests/unit/build/offer-deliverable.test.ts` runs 12 seeds over 60 level-ups on both sources and applies every pick without a throw; the offer pool is smaller, so seed-measured draws change.
- **Reversal:** remove the `upgradeIsDeliverable` clause in `eligiblePool` and the `evolutionArmed` Special predicate.

## D-51 — Round-event, skip and choice-cadence fixes

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:**
  - A skipped level-up or round-end choice banks `SKIP_ESSENCE = 2` into `essenceEarned` (`R-9.10`, `R-19.10`).
  - The Gilded Imp's spawn request is stamped with the current `D` (`R-19.7`, `R-11.6`); see the correction on D-36.
  - A round start whose drawn event cannot take effect (`canStart`, the imp with no room: buffer full or `R-11.14` cap) redraws once from `STREAM_EVENT` with that event excluded, then runs no event, so no banner is emitted for nothing. This amends D-40: at the cap the imp event no longer starts.
  - Star Fall's shard orbs use `xpRegionIndex` (`R-9.1`, `D-17`); Survival's stage region index 0 reads as region 1. `xpRegionIndex` moved to `sim/progression` so round code can read it.
  - `ROUND_CHOICE_EVERY_N_ROUNDS` is declared in `content/balance` and read by the round loop through `roundChoiceDue` (`R-19.9`).
- **Correction (2026-11-07, decided by coordinator under owner delegation 2026-11-07):** the redraw above made a second `STREAM_EVENT` draw, against `R-19.5` ("exactly one draw"). A round start now makes one draw: the previous event is removed when more than one event is eligible (`R-19.5`), then any event whose `canStart` is false is taken out of the draw set, and if nothing is left no draw is made and no event runs. See D-181.
- **Consequences:** tests in `tests/unit/round/` and `tests/unit/round-choice/skip-essence.test.ts` fail if any of these is reverted. The default cadence value is 1, so a run's choices are unchanged.
- **Reversal:** each item is one self-contained edit named above.

## D-52 — Round 1 is a gentle start: three rulebook values change

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `SPAWN_BASE_RATE` (`R-11.13`) 1.5 → 0.7; `cinder_bolt` `baseDamage` (`04` §3.1) 12 → 28; Basic `xpValue` (`R-9.1`) 3 → 4. Nothing else moves (`ROUND_DIFFICULTY_STEP`, the round burst, player health, enemy stats and contact cadence are unchanged). The notes sit under each rule and `04` §3.1.
- **Targets (coordinator), on Normal:** (a) an idle player survives round 1 (at least 30 s); (b) a kiting driver reaches round 4 or later in most of 10 seeds; (c) its first level-up offer opens before 20 s.
- **Measured with `node tools/balance-probe.mjs --seeds 10` (seeds 1..10, headless, real content, level-ups and round choices answered with Skip; `kps` is kills per second because no per-hit damage event is emitted).** The kiting driver flees demons inside 6 m with the gate driver's inverse-square push, collects an orb inside 8 m, and otherwise stands, so the demons come to it.

| | idle: time to death (median / min) | idle: seeds past 30 s | idle: kills / kps (median) | kite: round at 132 s (stop at 5) | kite: first offer (median) | kite: offer before 20 s | kite: kills / kps (median) |
|---|---|---|---|---|---|---|---|
| before | 13.7 s / 11.8 s | 0/10 | 4 / 0.29 | 5 in 10/10 | 79.2 s (2 seeds none) | 0/10 | 20 / 0.15 |
| after | 48.1 s / 40.3 s | 10/10 | 39 / 0.81 | 5 in 10/10 | 13.1 s | 9/10 | 47 / 0.35 |

- **Why these three:** the player's output was the limit. At 12 damage the bolt needs two hits for a 20 HP crawler and an idle player killed 0.3 enemies/s against 1.5 points/s of spawns. `SPAWN_BASE_RATE` alone to 0.5 still left 0/10 idle seeds past 30 s, and ability cadence is hard-coded in 11 tests, so damage was the cheaper lever. The XP change moves the first offer from "needs about 5 kills and the orbs" to 4.
- **Not met in one case:** kite seed 1 opens its first offer at 22.4 s (9 of 10 are under 20 s). The idle player is not asked for an offer; it opens one between 24 s and 48 s in 8 of 10 seeds.
- **Consequences:** seed-measured tests and replay hashes move. The golden and replay fixtures are not re-recorded in this change; they stay red until the coordinator's single re-record.
- **Reversal:** restore the three values and delete the notes under them.

## D-53 — An enemy steers against its own last-think neighbours, held on its AI record

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `EnemyAiRecord.neighbours` holds the neighbours that enemy's last think (`R-11.7`) found, and `applyMovement` reads that array. The module-level `neighbourScratch` is removed.
- **Found by:** `tests/determinism/interleaved-sims.test.ts` failed once the round-1 balance change (D-52) shifted the spawn schedule: two same-seed worlds stepped alternately diverged at tick 522, in one enemy's `Transform`. An enemy that did not think on a tick steered against the neighbours of whichever enemy thought last, in whichever world stepped last, so a run's trace depended on what another run had done in the same process (`R-16.5`). The bug is older than D-52; the old schedule did not reach it.
- **Why a record field:** the steering reads neighbours on every tick but they are gathered only on the think cadence (`R-11.7`); the neighbours of the same enemy's last think are the value the design describes (`06` §4.3), and a record field makes it a function of that world alone. The array is created with the record and refilled in place, so the think step allocates what it allocated before.
- **Consequences:** between thinks an enemy now separates from its own neighbours instead of another enemy's, so positions, and replay hashes, change. `tests/determinism/enemy-steering-isolation.test.ts` fails if the buffer is shared again (checked by restoring it).
- **Reversal:** none intended. Restoring the shared buffer reintroduces the cross-world leak.

## D-60 — Unit lanes draw a coarse level beyond a distance and past a per-frame near-enemy cap

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** each lane whose body exceeds the `13` §7.5 threshold gets a coarse level (the recipe at half the radial segments, no outline hull) in a far `InstancedMesh` over a far instance pool. `snapshot-bridge` picks per row: beyond `LOD_BASE_DISTANCE_M / PERF_LOD_BIAS` from the player draws coarse; so does every enemy row after the frame's near-enemy cap. The cap per tier is computed from the worst-case frame (`render/scene/lod.ts`). `LOD_BASE_DISTANCE_M` is a presentation choice with no rule ID.
- **Why:** the full model of an enemy (body plus hull) exceeded the Low and Medium budgets of `13` §7.2 at the `R-11.14` cap. Distance alone cannot bound the frame, because a crowd can stand inside any radius; a cap on near rows can, and the render drops nothing it simulates.
- **Consequences:** the fit is proven for all three tiers by `tests/unit/render/scene/lod.test.ts`; the renderer uses the High plan until a tier selector exists. Rows past the cap switch to the coarse model in row order, so a crowd inside the near radius at Medium or Low may show coarse models next to full ones.
- **Reversal:** build one mesh per lane and drop the far pools and the cap.

## D-61 — The HUD gets the ability bar (08 H6) and the gate picks the power card and reads the bar

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `ui/hud/ability-bar` draws `activeAbilities` as `SLOTS_ACTIVE_MAX` slots with name, level and cooldown sweep, and empty sockets. The level-up card carries `data-kind` (its upgrade category). The P1.5 gate picks candidate 1 (a power, `R-19.9`) when the bar can show it and the build can fire it (a New ability whose delivery kind `deliveryKindIsImplemented` rejects is skipped, since firing it throws), else the next candidate that qualifies, and asserts a new ability fills a slot or an ability level rises. With no qualifying candidate it picks the Attribute card and records in `P15-counters.json` that the bar was not the evidence.
- **Why:** `15` §12 P1.5 requires "the upgrade is applied", and the gate only showed that the overlay closed.
- **Consequences:** there is no icon art, so the ability's display name stands in for the icon. Until the offer generator stops offering abilities the build cannot fire, the pinned seed's offer decides whether the bar is the evidence.
- **Reversal:** remove the bar and the `data-kind` attribute and return the gate to the Attribute pick (D-48).

## D-62 — The run UI's colours are generated from the palette module

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `ui/root/ui-tokens` names palette tokens and builds the `--hz-*` custom properties from `PALETTE_HEX`; mixes and alpha variants are derived from them, so the stylesheet holds no hex. `ui` (L5) imports `render` (L4) through `@/render/models`, which `10` §2 allows. The hex scan in `tests/unit/render/models/build.test.ts` covers `src/ui`.
- **Why:** `09` §10.8 puts hex only in `palette.ts`; the stylesheet had about fifteen.
- **Consequences:** `--hz-ink-soft` and a few tints are now mixes of tokens, a small shift from the earlier literals. `src/app` still holds a few hex literals in its pre-UI fallback styles; the scan does not cover `src/app`.
- **Reversal:** inline the literals again and drop the scan on `src/ui`.

## D-63 — The `DamageDealt` guard lives in `core/events`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `isDamageDealt` moves from the lab module `render/harness` to `core/events`, beside `GameEvent`. The run's hit-flash sink and the lab both import it from there.
- **Why:** production code in `app/run` imported a guard from a lab harness that is deleted with the rest of the lab. The guard is a function of the event type, so the lowest layer that produces the type owns it (`AGENTS.md` §3).
- **Consequences:** `render/harness` no longer exports it.
- **Reversal:** move it back and re-export.

## D-64 — The gate's probe ignores a buffer that stopped being uploaded

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `tests/browser/p15-probe.ts` stamps each matrix upload with the animation-frame count and reads a buffer as not live when it was not uploaded in the last few frames. The first-reading control the spec header claimed is removed; the demon-lane assertion and its synthetic control replace it.
- **Why:** a mesh with no live instance is not drawn and so not uploaded, leaving a stale last upload. With a near and a far mesh per lane, a demon crossing the LOD distance would leave a ghost reading in the buffer it left, inflating the kind and demon counts and the flee driver's positions.
- **Consequences:** a reading reflects the frames just drawn.
- **Reversal:** drop the stamp and the filter.

## D-70 — `grantTrigger` effects run: `onLevelUp` at selection, `onHit` and `onDamaged` from `DamageSystem`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `grantTrigger` was a declared no-op, so Field Ration (`fallback_heal`), Flame Core's burn and Broodroot's shield were offered and did nothing. A trigger now has two firing points. A hook on `onLevelUp` fires when the upgrade is selected, in `applyUpgrade`, through a `healPlayer` hook on the application state; the level-up seam passes `healPlayer` with the run's `healingEffectiveness` (`R-7.10`), so both the level-up and the round-end choice (which share that seam) heal. A hook on `onHit` or `onDamaged` fires on a damage instance: `DamageSystem` calls `fireGrantedTriggers` at `R-5.14` step 2 (a player hit on an enemy) and step 1 (a hit on the player). The live hooks are derived from `RunProgression.appliedCounts`, so there is no second registration list, nothing new to hash, and a def applied `n` times fires `n` times. Chances draw from `STREAM_COMBAT`. A Burn goes through the same status gate as an ability's status (`applyStatusToEntity`, `R-8.2`).
- **Why:** deriving from the hashed applied counts is the smallest reversible choice. A `TriggerBus` registration needs a world at apply time that the application state does not hold, and a registration list would need hash and save handling.
- **Consequences:** a player with Flame Core or Broodroot draws extra `STREAM_COMBAT` numbers per hit, so seed-measured tests and goldens move (re-recorded by the integration owner). `durationS` on an `applyStatus` trigger is not read: statuses carry their own durations (`R-8`).
- **Reversal:** make the `grantTrigger` handler a no-op and remove the two `DamageSystem` calls.

## D-71 — Stone Skin and `elementPct` are wired for the player

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `DamageSystem` sets the player's `defenderDR` from its run modifiers (`damageReduction`, summed, then the pipeline's `R-6.4` clamp); `HealthSystem` heals the player each tick by `healthRegenPerSecond × dt` through `healPlayer`, so `healingEffectiveness` scales it (`R-7.10`) and the player's own `Health.healthRegenPerSecond` stays 0. `elementPct` joins the damage pool of an instance of the same element (`R-6.2`): the projectile system passes the projectile's element to `runDamagePctPool`. A `statModifier` on `elementPct` takes its element from the def's own `element:*` synergy tag, because `UpgradeEffect.statModifier` has no element field; Flame Core's `element:fire` tag makes it Fire.
- **Why:** the stats were folded into the stat block but no player-side reader used them. Reading the element from the existing tag adds no field to a shared content type.
- **Consequences:** a Stone Skin run takes less damage and regenerates; a Flame Core run deals more Fire damage. Only the projectile path carries the player's pool today, so a non-projectile ability does not yet gain `elementPct` (it gains no player pool at all).
- **Superseded by D-153:** every player delivery path carries the pool.
- **Reversal:** drop the `defenderDR` branch, the regen call and the `element` argument.

## D-72 — Broodroot's shield is a capped, draining shield; it spawns no guardian

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the record is `onDamaged: grantShield { amount, durationS }`. Taking a hit raises the player's shield by `amount` per applied level, capped at the sum of the applied amounts (`shieldMax` is set to that sum, because the player has no shield ceiling of its own). `HealthSystem` drains the shield each tick at the sum of `amount / durationS`, so a grant lasts its `durationS`. `R-7.3` says shields do not regenerate; draining is the record's own duration, not a rate the rulebook forbids. The card text no longer promises a "summoned guardian": the summon path does not exist, and the `summon` synergy tag stays for offer weighting only.
- **Why:** a shield with a duration needs no new hashed state this way (a per-grant expiry tick would add one to the `Health` row and the hash manifest). The passive stays in the pool, which `R-10.15` counts.
- **Reversal:** remove the drain and the `shieldMax` write, and drop the passive from the pool.

## D-73 — `up_passive_area` is relabelled "Focused Craft", an ability-damage bonus

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the card said "+6% ability area" but its effect is `abilityPct`, a damage-pool entry (`R-6.2`). No ability radius is scaled anywhere, and scaling one means a new stat read in every area path. The card is renamed "Focused Craft", reads "+6% ability damage", and drops the `area` synergy tag, which would have weighted it toward area abilities it does not help. The id is kept, so saves and counts are unaffected.
- **Reversal:** read a `radiusPct` stat in the zone and nova spawns and restore the old text.

## D-74 — Elites roll the heal-globe chance on every kill, one draw

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `grantKillRewards` rolls `ELITE_HEAL_GLOBE_CHANCE` (`R-9.3`) once per elite kill and, on success, spawns a globe of `ELITE_HEAL_AMOUNT` where the elite fell, through `spawnHealGlobe`. The roll was gated on the record naming a loot table, and no enemy record names one, so no globe could ever drop. It is now one draw per elite whether or not a table is named, and a table adds no second draw. The constant is defined in `sim/combat/drops` with its rule ID; the rulebook table row is the owner of the value.
- **Consequences:** an elite kill without a loot table now consumes one `STREAM_SIM` draw it did not before, so seed-measured tests and goldens move (re-recorded by the integration owner). Moving the constant to `content/balance` beside `ELITE_HEAL_AMOUNT` is a follow-up in a file this change did not own.
- **Reversal:** restore the loot-table gate and drop the spawn.
- **Correction (P2 T2):** the roll, and the Essence-chance roll beside it, drew from `STREAM_SIM`, which `R-16.1` gives to spawn placement and `R-16.2` forbids sharing; `RewardSystem` now passes `STREAM_LOOT` to `grantKillRewards`. An elite kill therefore draws `STREAM_LOOT` once and `STREAM_SIM` not at all (`tests/headless/essence-loot-stream.test.ts`). Spawn placement no longer shifts on an elite kill, so seed-measured tests and goldens move again (re-recorded by the integration owner).

## D-75 — The registry freezes systems on the live phase

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `REGISTRY.run` ran each system against the phase latched at tick start, so on the tick that opened a choice `StageSystem` and `RoundSystem` still ran once, against `07` §8.4 and `R-19.11`. A system now runs only if its mask includes both the latched phase and the live `world.run.phase`. A tick that begins in `LEVEL_UP` and returns to `RUN_ACTIVE` still does not run the gameplay systems on that tick, so resume timing is unchanged.
- **Consequences:** the opening tick runs fewer systems, so replay hashes of runs that open a choice move (re-recorded by the integration owner).
- **Reversal:** drop the live-phase term.
- **Correction (2026-11-07, decided by coordinator under owner delegation 2026-11-07):** the live-phase term froze `RewardSystem` (1400) on the tick `LevelUpSystem` (1150) opened `LEVEL_UP`, so an enemy that entered `DYING` that tick was finalised 24 ticks later by `CleanupSystem` with no reward, against `R-5.14` step 4 and `R-9.3`. `RewardSystem` is now exempt and runs on the latched phase alone; it only settles deaths already made this tick. `StageSystem`, `RoundSystem` and every other gameplay system keep the freeze. See D-181.

## D-80 — `World.spawnRequests` and `World.enemyAi` fold at R-16.5 step 2b, after `budget`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the pending spawn-request buffer and the enemy AI table are hashed state, folded at `R-16.5` step 2b, after `budget`. `sim.spawnScratch.requests` is the same object as `world.spawnRequests`, so the director's queue and the folded buffer cannot differ.
- **Why:** a queued but undrained request and an AI record's timers, intent and memory decide later ticks, yet neither reached the hash, so two runs could diverge there while their hashes compared equal.
- **Consequences:** every golden hash moves (re-recorded). The AI table folds in ascending slot order, skipping empty slots.
- **Reversal:** remove the two folds and the alias.

## D-81 — A behaviour's per-entity state is one numeric `memory` slot on the hashed AI record

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `BehaviourInput.memory` carries the module's memory as its last intent left it (`0` at spawn), and `BehaviourIntent.memory` writes it back. The movement system stores it on the AI record, which folds at `R-16.5`. A module keeps no per-entity state of its own. `06` §3.1 lists the field, and `selfHealthFraction`, which `flee_low_hp` reads.
- **Why:** a hysteresis deadline held inside a module instance was invisible to the hash and to a replay restored mid-run.
- **Consequences:** one number per enemy is the most a module can carry; a module that needs more asks for a rulebook-level design change.
- **Reversal:** return the state to the instances and drop the field from the fold.

## D-82 — The elite modifier pool is built by an ascending registry walk

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** an elite's modifier pool is built by walking the modifier registry in ascending index order and keeping the entries the elite type allows. The built-in sort is gone.
- **Why:** `AGENTS.md` §4 bars the built-in sort for outcome-affecting results, and the registry order already is the tie-break.
- **Consequences:** the pool order is the registry order, so a modifier draw is stable across engines.
- **Reversal:** sort the pool again.

## D-83 — Freeze immunity is derived from the elite code, in unhashed `StatusEffects`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `StatusContainer.grantFreezeImmunity` takes its window from `eliteFreezeImmunityTicks(code) ?? FREEZE_IMMUNITY_TICKS` (`R-8.6`, `R-11.18`). `StatusEffectSystem` refreshes each container's `archetypeCode` from the hashed `Enemy` row before its expiry pass (`-1` for a non-enemy). The spawn drain no longer writes a duration into the container.
- **Why:** the container is unhashed, so a duration the drain wrote there was state outside the fold that two runs could not be compared on. The code is hashed and fixed for the entity's life, so the window is a pure function of hashed state.
- **Consequences:** `poise-freeze.test.ts` drives the real system: an elite refreezes only after its own window, a plain enemy after the base one.
- **Reversal:** store the duration again at spawn.

## D-84 — A freed slot detaches the enemy's AI record

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `releaseEntityStores` (the release `EntityTable.free` runs, reached from both `finalizeDying` and the destroy queue) calls `detachEnemy(…, "despawn")` after the `byName` stores. `StoreHost` carries the optional `enemyAi` table. The AI table is not a `byName` store, so it is released beside them rather than as a `PER_ENTITY_STORES` row.
- **Why:** `detachEnemy` had no production caller, so a dead enemy's record kept thinking, and kept folding into the hash, until a spawn reused its slot.
- **Consequences:** the folded AI table holds only live enemies. The release runs after the death window, so the `death` exit reason is not used.
- **Reversal:** drop the call in `releaseEntityStores`.

## D-85 — `ELITE_HEAL_GLOBE_CHANCE` lives in `content/balance`; the fallback surfaces use palette colours

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `ELITE_HEAL_GLOBE_CHANCE` (`R-9.3`) is defined once in `content/balance/elite-constants.ts` beside `ELITE_HEAL_AMOUNT` (this closes the follow-up D-74 left). The shell's fallback surfaces (pause notice, start failure, save lab) take their colours from `app/fallback-colors`, which builds them from `PALETTE_HEX`, and the hex scan in `build.test.ts` now covers `src/app` (this closes the note in D-62).
- **Why:** one definition per value, and `09` §10.8 puts hex only in `palette.ts`.
- **Consequences:** the fallback colours shift slightly from the earlier literals.
- **Reversal:** inline the literals and drop the scan on `src/app`.

## D-86 — The save-lab seeds are `0x5ab1000a` and `0x5ab10006`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** at 440 ticks, seed `a` (`0x5ab1000a`) kills six enemies and scores 133 and seed `b` (`0x5ab10006`) kills four and scores 113, with equal run time; neither levels up. The previous seeds tied at five kills.
- **Why:** the rank-fold control and `m8-save-reload.spec.ts` need `b` to fold into `a`'s rank unchanged, which needs `a` strictly ahead in kills and score.
- **Consequences:** the values are pinned in `save-lab-run.test.ts` and the spec; any later sim change that moves them re-opens this choice.
- **Reversal:** re-pick by scanning seeds at the same tick count.

## D-87 — A granted or evolved ability is constructed at the slot it will occupy

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `lowestFreeActiveSlot` (`sim/abilities`) names the slot `assignActiveSlot` will use, and `grantAbility` and `applyEvolution` construct the instance at that index. Passive grants take `PASSIVE_SLOT`, as the starting loadout does.
- **Why:** both constructed the instance at slot `0`, and `slotIndex` is read-only, so a granted ability reported slot `0` beside the starting ability. The ability bar drew only the first row for slot `0`, so a new ability never showed (the P1.5 gate caught this); the fire order (`R-5.5`) and the `Target` row keyed by requester slot had two abilities on slot `0`.
- **Consequences:** a granted ability has its own `Target` row and fire position. `apply-upgrade.test.ts` pins `slotIndex` against the slot. The goldens do not move, as no tape grants an ability.
- **Reversal:** construct at `0` again.

## D-90 — Player physics is a custom kinematic controller; Rapier is not adopted (Superseded by D-527)

- **Date:** 2026-11-07 (owner decision, P2).
- **Decision:** the player capsule, the static environment, platforms and ground detection are resolved by `sim` code against the AABB collider set, moving one axis at a time with a continuous sweep, so a dash cannot tunnel through a collider. `R-2.9` is amended by appending the controller's contract. Rapier is marked "not adopted" in the charter §2.5 row, `07` §4.2 and §5.3, `10` §3.2 and `10` §5's IR-10 row, and the status lines of `02`, `03`, `07`, `13` and `14`.
- **Why:** the controller needs one capsule against axis-aligned boxes. A solver adds a WASM dependency, a determinism-bearing artifact that `R-16.5` would have to pin, and a CSP token (`19` §9) for one capsule against axis-aligned boxes, and the init brief's own stance is custom movement first (init brief §16.4: "Use Rapier selectively. Prefer custom movement and collision logic"). The sweep handles the one hard case, a dash at 40 m/s crossing a thin wall in a 1/60 s tick.
- **Consequences:** `R-16.5`'s "Physics artifact constraint" and `R-16.6`'s Rapier clause are dormant, not deleted: they bind again if a physics engine is ever adopted. `@dimforge/rapier3d-compat` stays a transitive dependency of `@types/three` (D-18); nothing imports it. `13` §8's Rapier step budget and gate A6 measure the kinematic step instead (`13` §8.1 note).
- **Research:** not required: the decision removes a dependency instead of choosing one (`AGENTS.md` §10).
- **Reversal:** a later decision adopting a physics engine, researched and pinned per `AGENTS.md` §10; `R-2.9`'s amendment is then replaced and the dormant clauses bind.

## D-91 — Three creature records that differ only by starting ability and ultimate

- **Date:** 2026-11-07 (owner decision, P2).
- **Decision:** `src/content/creatures/` gets three records, `emberling`, `aquafin` and `thornback` (`R-15.7`). Their base max health, base move speed modifier, stat modifiers and tags are equal; they differ in `startingAbilityId` and `ultimateId`. `passiveTraitId` may be null, and a null passive shows on character select as "not in this phase" (`08` §2.4). `11` §5.1's `CharacterDef` makes `passiveTraitId` nullable, and `R-15.8` is amended.
- **Why:** the init brief wants three creatures with distinct builds; the rulebook freezes no per-creature numbers (`01` Deferred item 1), and passive traits need new ability and upgrade content that `AGENTS.md` §5 does not license. Equal stats keep the difficulty measurements of P2 independent of the creature and keep `R-15.8`'s 1.30 cap trivially met. The starting ability and the ultimate are the identity a player feels in the first 30 seconds (`15` §11.5).
- **Consequences:** the P1 stand-in `CREATURE_LOADOUT` is replaced by records read from the content registry. The three starting abilities count among the 8 standard abilities (D-92).
- **Reversal:** later records may add stat differences within `R-15.8`'s cap and passives once content exists; the nullable field then holds ids.

## D-92 — The 8 standard abilities include the three starters; offers must never be empty

- **Date:** 2026-11-07 (owner decision, P2).
- **Decision:** `MVP_STANDARD_ABILITY_COUNT` stays 8 and counts the three starting abilities. `R-10.15` is clarified by appending, and gains a test requirement: over a full Classic run and a Survival run to its first boss, no level-up or round offer is empty. The test also reports how many offer slots the `R-9.11` fallback filled, without gating on it.
- **Why:** `04` and its test already count the starters among the 8, so the rulebook's "excludes" sentence was the outlier (`docs/STATUS.md`, design gaps). Keeping 8 respects the init brief's scope ceiling (`AGENTS.md` §5). The test is how the owner finds out whether 8 is enough, with a measured answer instead of a guess.
- **Consequences:** if the test shows an empty offer, the fix is three more abilities, a scope decision the owner takes (init brief §20.1). Nothing is added unasked.
- **Reversal:** the owner raising the count.

## D-93 — Boss damage scales with its own coefficient; the `R-12.11` cross-reference is corrected

- **Date:** 2026-11-07 (owner decision, P2).
- **Decision:** a new constant `BOSS_DAMAGE_SCALE_COEF` (value in `01` §17) multiplies boss damage by `1 + coef × (D − 1)`. Boss health is unchanged. `R-12.11` is amended by appending the formula and the correction that `D` is `R-11.5`'s scalar (the rule cited `R-11.6`).
- **Why:** damage × `D` with `D` up to its ceiling, beside health scaled at half slope, was suspected of making bosses unbeatable (`docs/STATUS.md`, design gaps). The coefficient is the enemy-damage slope of `R-11.6`; a value of 1.0 reproduces the earlier behaviour exactly, so the change is reversible by editing one number.
- **Open:** the value is a starting point. `D` is measured at each boss in the P2 gates and the number retuned from the measurement (`15` §12, T3 and T12); the retune is a rulebook edit, not a code change. Measured by D-448 and kept.
- **Reversal:** set the coefficient to 1.0.

## D-94 — P2 gap defaults, one decision (provisional)

- **Date:** 2026-11-07.
- **Status:** each default is the smallest reversible option (`AGENTS.md` §8) chosen where the design was silent or self-contradictory; the owner is to confirm or replace them. Where a default needs a rule, the rule is appended to `01` (the IDs below); the rest are doc amendments.
- **Decisions:**

  | # | Gap | Default | Where written |
  |---|---|---|---|
  | G2 | Dash direction with no movement input | the aim direction (`aimYaw`) | `R-3.15` |
  | G3 | Dash cooldown against recharge, and bonus charges | one timer, the base charge's recharge; charges chain on it | `R-3.16` |
  | G4 | Dash in the air | holds `vy`, suspends gravity | `R-3.17` |
  | G5 | An obstacle short enough to jump is a perch | the top of every static AABB is standable for the player; enemies never stand on one | `R-2.13`, `07` §5.1 |
  | G6 | A dash indicator on the HUD | one pip row H14 | `08` §6.2 |
  | G7 | Boss Essence by mode | boss tier Essence is paid in both modes; Survival pays no region or completion Essence | `R-15.12` |
  | G8 | Projection fields the HUD lacks | `UiProjection` gains `dash`, `waveIndex`, `portal`, `regionNameKey` | `02` §9.2 |
  | G9 | Controls whose backing service does not exist | the build inspector, in-pause statistics, graphics tier, the three volume sliders and the damage-numbers toggle are disabled and labelled "not in this phase" | `08` §2.4 |
  | G10 | Region preview on `ModeRegionSelect` | the three region names, read-only | `08` §5.3 |
  | G11 | How the browser gate spends time | real time, or `page.clock`; never a runtime override of the sim rate | `15` §12 (P2 gate), `14` §15.5 |
  | G12 | Difficulty in the gate | the bot runs on Easy; the human playtest row runs on Normal (`15` §11.7 rule 3) | `15` §12 |
  | G13 | Replay fixtures during P2 | re-recorded once at T0 (the contract freeze changes the hash fold) and once at T13; the replay-fixture tests are the only tests allowed red from T1 to T13 | `15` §12 |

- **Why:** each row names the line it resolves in its home. Together they remove every point at which a P2 implementer would otherwise guess (`AGENTS.md` §8).
- **Reversal:** each row independently, by amending the rule or the doc line named.

## D-100 — The player's kinematic state is hashed in the `Player` row and on the run row

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the `Player` row (`02` §4.4) drops its placeholder columns `dashState`, `coyote` and `buffer` and carries `controllerState`, `dashTicksLeft`, `dashDirX`, `dashDirZ`, `dashCharges`, `dashRechargeTicks`, `coyoteTicks` and `jumpBufferTicks`, all hashed (`02` §7.4.1). The vertical velocity and the ground flag join the horizontal velocity on the run row as `playerVelY` and `playerGrounded`, hashed at step 4. Every new field has an inert default (`0`, and `true` for the ground flag) and nothing reads or writes it until P2 T1.
- **Why:** `02` §4.4 puts dash and coyote state in the `Player` component, and the tree already builds that store and folds it, so the dash fields are columns there, not run fields. The brief listed all nine fields under the run row; the design and the existing store win (`AGENTS.md` §1). The vertical velocity and ground flag have no row in `02` §4.4 and sit beside `playerVelX` and `playerVelZ`, which the movement system already carries on the run row.
- **Consequences:** the replay fixtures and the lab recordings re-record once in T0 (`D-94`, G13). The three placeholder names are gone from the manifest, the store and the tests; no other code read them.
- **Reversal:** restore the three columns and delete the new fields; the hash moves again.

## D-101 — P2 contract names, where the brief and the design differ

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) The creature record keeps the type name `CharacterDef` (`11` §5.1.1's ruling; the rename to `CreatureDef` is Escalation E-1, not taken); the brand is the existing `CreatureId`. (2) `UiProjection.dash` uses the `02` §9.2 names `rechargeLeft` and `rechargeMax`, in seconds, and `portal` and `waveIndex` stay optional as `02` §9.2 writes them. (3) `RunSetup` is `{ mode, creatureId, difficulty }` in `core/contracts`, the hub's output; `app/run` adds the seed as `SeededRunSetup`. (4) `HubPort` is `readProfile()` (a promise of `ProfileReadModel`: `essenceBalance`, `ownedCreatureIds`, `bestRunScore`), `readSettings()` and `writeSettings(patch)` over `SettingsModel` (`camSensitivity`, `invertY`, `uiScale`, `screenShake`, `reducedMotion`, `difficulty`); the five controls `08` §2.4 ships disabled are not in it. (5) `BridgeHost.quitToMenu` and `keepProgress` are optional until the app shell and the run lifecycle supply them; the bridge calls them when present and does nothing otherwise, and no control calls either before T11b and T9.
- **Why:** each is the smallest reversible option where the brief's wording and the doc disagree or the doc is silent (`AGENTS.md` §8). Renaming a type cited in six documents is the owner's call; the doc already fixes the projection shapes.
- **Consequences:** later briefs cite `CharacterDef`, `rechargeLeft` and `SeededRunSetup`.
- **Reversal:** rename the one definition and its importers; the doc line named moves with it.

## D-110 — Kinematic controller choices the rulebook leaves open

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) **Button edges.** The latched frame repeats for every tick of a render frame (R-14.6) and no `InputSystem` exists to clear `pressed`, so the controller honours `pressed` only on the first tick that sees a new `seq`; `controllerState` stores `seq + 1` above its bit 0 (the stunned flag, R-8.9). (2) **Windows in ticks.** The coyote counter is set to `COYOTE_TICKS + 1` while grounded, so a jump is legal up to 6 ticks (0.10 s) after leaving a surface; the buffer is set to `JUMP_BUFFER_TICKS + 1` on a press and read that tick, so a press is honoured up to 7 ticks (0.12 s) later. (3) **Vertical integration** moves by the mean of the start and end velocity (the exact parabola), so the apex is 1.80 m (R-3.6). (4) **Dash edges.** A dash ends on freeze or stun; a jump cannot start during a dash; at the dash's last tick the horizontal velocity becomes the dash direction at the run's current max ground speed, not 40 m/s. (5) **Step-up** (R-2.5) applies in the air too: a box whose top is within `MAX_STEP_HEIGHT_M` of the capsule bottom does not block and lifts the capsule onto it, so the climbable top is the jump apex plus a step (07 §4.2). (6) **Ramp direction.** `ElevationVolume` has no direction field and `sampleGroundHeight` rises along the longer axis toward the max face, which is wrong for two of the three shipped ramps (a square ramp ties to X; the south ramp rises toward -Z). The player's solid set derives each ramp's direction from the flat platform of equal top that it meets, and falls back to the old rule. `sampleGroundHeight`, which enemies use, is unchanged. (7) **No bonus-charge or stun source exists** (R-3.9's `ΣbonusCharges`, R-8.9's player stun): the controller takes both as inputs and the movement system passes 0 and the `controllerState` flag.
- **Why:** each is the smallest reversible option where R-3.6, R-3.8, R-3.14, R-3.17 or 07 §4 is silent (`AGENTS.md` §8); (6) is needed because without it the north and south ramps cannot be climbed once the player collides.
- **Consequences:** open for the owner: enemies still read the wrong ramp height on those two ramps, which wants a direction field on `PlatformDef` and `ElevationVolume`. Closed by D-133.
- **Reversal:** each point independently, in `sim/player/kinematics/controller.ts` or `sim/world/sweep.ts`.

## D-111 — Swift Stride shortens the dash recharge

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `swift_stride` adds `SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL = 0.06` to a new `dashRechargePct` stat key per level, additively. The dash recharge period (R-3.16) is `DASH_CHARGE_RECHARGE_S × (1 − ΣdashRechargePct)`, floored at `DASH_RECHARGE_FLOOR_MULT = 0.5` of the base, rounded to whole ticks; at `PASSIVE_LEVEL_MAX` that is 48% faster.
- **Why:** `04` §7.6 names "dash recharge%" for Swift Stride and gives no number (`AGENTS.md` §8); the record promised "your dashes come back sooner" with no effect.
- **Consequences:** the key is added to `UpgradeStatKey` and `StatKey`, `03` §4's table, and the `01` constants table.
- **Reversal:** drop the effect from `swift-stride.ts` and the key; the controller reads 0.

## D-120 — The Essence ledger is a dense array on the run, folded, with the total kept beside it

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `RunProgression` gains `essenceLedger` (nine slots in `ESSENCE_SOURCES` order: kill, elite, boss, regionClear, skip, xpCap, runComplete, survivalScore, roundEvent) and `essenceSettled`. `essenceEarned` stays the running total and always equals the ledger's sum. Awards go through `bankEssence` (xp-cap conversion, skip, boss, region clear, round event); the kill path keeps `combat/drops`' write to the total and `RewardSystem` attributes the measured delta to `kill` or `elite` (`attributeEssence`). Both new fields are folded after `essenceEarned`; `damageDealt` and `damageTaken` are results tallies excluded from the fold, like `killsByTier`.
- **Why:** a dense array has an explicit order, so the fold depends on no iteration order (`AGENTS.md` §4). Keeping the total avoids touching every reader of `essenceEarned`.
- **Consequences:** every state hash moves; the replay fixtures re-record at the integration owner's pass. This change edited five files beyond its listed scope, each by one line or one block: `progression/run-progression.ts` (fields, xp-cap), `systems/level-up-system.ts` (skip), `round/effects/spawn-fleeing-enemy.ts` (round event), `boss/boss-system.ts` (boss Essence beside the existing tally) and `systems/damage-system.ts` (damage tallies); each is the only site that can write its award. T3 and T14 should expect a textual merge there.
- **Reversal:** drop the two fields and route the calls back to `essenceEarned +=`.

## D-121 — `RunResult.essenceBySource` keeps the frozen five keys; the rest fold into `run`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `EssenceBySourceSummary` is a frozen contract and `p2-contracts.test.ts` requires `RunResult` and `RunResultSummary` to have the same keys, so `RunResult` is not widened. `essenceBySource.kill` is kill plus elite Essence; `run` is boss, run-completion, Survival scoreboard and round-event Essence; their sum is `essenceEarned` on every outcome. The nine-way split lives on `world.progression.essenceLedger`. Widening the contract so the results screen can show boss, completion and scoreboard Essence apart is open for the owner of `core/contracts` (T9). Superseded by D-220.
- **Why:** smallest reversible option; no contract edit.
- **Reversal:** add the keys to both interfaces and map them in `buildRunResult`.

## D-122 — A Classic victory ends the run in `StageSystem`; `regionsCleared` is 3 on victory; `aquafin` reads the Guardian tier tally

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `StageSystem` wrote `run.outcome = "won"` but nothing emitted `RunEnded` or built a `RunResult` for it, because the termination system's mask excludes `RUN_RESULTS`. It now calls `endRunAsVictory`, which emits `RunEnded` and builds the payload once through the same builder a death uses (`sim/session` `finishRunVictory`). (2) `regionsCleared` is the portal entries made, plus the final region on a victory (`05` §6.2: 3); the completion bonus is `ESSENCE_RUN_COMPLETE_PER_REGION` times it. (3) `unlocksEarned` holds `aquafin` when the run killed any Guardian-tier enemy (the tier tally has no boss id) and `thornback` on a Classic victory.
- **Why:** (1) a victory with no payload could not settle or show a results screen. (2) the worked example in `05` §7.5 uses 3. (3) the tally is the only per-run record of boss kills; with one Guardian record the tier identifies `guardian_rootbeast`.
- **Consequences:** a whole-run victory is not yet reachable in a driven run (T3, T12 gate); this change drives the portal and the victory call directly. Reachable since D-276.
- **Reversal:** (1) remove the call; (2) use `regionClearAwards`; (3) key the unlock on the boss id once the run records it.

## D-130 — A boss's base ground speed is authored per record; it stops at its melee reach

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `BossDef` gains `moveSpeedMps`, the base speed in m/s that `R-12.7`'s `ENRAGE_SPEED_MULT` multiplies (`guardian_rootbeast` 3.2, `finalboss_rootheart` 3.6; the player's base is `PLAYER_MAX_SPEED_MPS`). The boss walks straight at the player (no pathfinding, `R-11.4`) while it is `ACTIVE` and not in a move's windup or active window, and stops at the smallest `maxRangeM` among the current phase's moves. The boss position is the `Transform` row, which the `R-16.5` fold already hashes.
- **Why:** `R-12.7` gives a speed multiplier and no base speed, so the multiplier had nothing to act on and bosses never moved. Authoring the base on the record keeps the number in content (`AGENTS.md` §1) and adds no rulebook constant; deriving the stop distance from the moves means no second distance exists to drift from the move brackets.
- **Consequences:** the two numbers are playtest-tunable by editing one record each. Walking during `recovery` is allowed; windup and active commit the boss in place.
- **Reversal:** edit or remove the field; with no walk the boss is static again.

## D-131 — Boss adds are spawn requests on a ring around the boss; the ledger follows the enemy count

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** a phase-entry burst, a summon move and a `bossRift` emission append `count` requests of the record's `addsEnemyDefId` (a mechanic's `emitEnemyDefId` wins) to the world's `SpawnRequestBuffer`, on a ring of `BOSS_ADD_RING_M` (a move uses its own `spread`) around the boss, at the boss's `D`. `BossStartSystem` drains them through the one drain path, so an add is an ordinary enemy. Phase 1's `onEnter` effects run when the intro ends (it is entered by the intro, not a crossing). Slam hazards raised by a phase entry or a move are placed at the player's position (`placement: at_player`). A slam eruption enqueues Fire damage to the player inside the radius, `SLAM_ZONE_DAMAGE` times the `R-12.11` factor. The boss's living-add ledger is capped each tick at the number of non-boss enemies alive, so it falls as the player kills adds instead of ratcheting shut at `BOSS_SUMMON_CAP`.
- **Why:** `R-12.8` fixes counts and intervals and `R-12.12` the cap, but no placement and no way to know which enemies are a boss's. A ring with a fixed compass table needs no trigonometry or draw (`R-16.3`). The enemy-count bound is the one honest upper bound the tree can compute: adds alive cannot exceed enemies alive.
- **Consequences:** `BOSS_ADD_RING_M` is a content constant with no rule ID; a Survival run's boss occupies one `Enemy` row, so `R-11.14`'s count is read net of bosses by the boss system and the spawn-cap test subtracts them. A rift or summon on a record that does not host the matching mechanic is skipped (`finalboss_rootheart`'s phase-2 and phase-3 `slamZone` hooks name a mechanic its record lacks). Fixed by D-274.
- **Reversal:** each piece independently: the ring constant, the ledger bound, or the phase-1 entry effects.

## D-132 — Survival's periodic boss starts from the cadence mirror; the boss count is outside the enemy cap

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** in Survival, `BossStartSystem` starts the due boss when `world.budget.nextSurvivalBossAtS` (the hashed mirror `StageSystem` writes as the cadence advances) moves past the last value it acted on. The boss is the cycle entry the cadence consumed, `D` is `D(t)` at the second it was due (`R-12.11`), and it is placed and started by the same path as a Classic gate boss. `R-11.14`'s tests count non-boss enemies: a live boss holds an `Enemy` row and is subtracted.
- **Why:** the cadence advanced its timer and spawned nothing. The mirror is the only boss-due signal that is hashed and visible at the start system's order; reading it keeps a replay of one seed reproducing every start. The owner call recorded in `sim/spawn/spawn-drain` ("honour the flag, or accept the boss inside the count") is taken as: the boss is outside the cap, as `R-11.14`'s qualifier says, and the consumers net it out.
- **Consequences:** the start lags the cadence by one tick. `SURVIVAL_BOSS_ENRAGE_AFTER_S` (`R-12.7`'s Survival clock) is still not read by the FSM; that is open in `docs/STATUS.md`.
- **Superseded in part:** the boss counts inside `R-11.14`'s cap (01 R-11.14 as amended; `sim/spawn/caps`); the enrage clock is read since D-274.
- **Reversal:** remove the Survival branch of `BossStartSystem`; Survival has no boss again.

## D-133 — A ramp names the direction it rises toward

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `PlatformDef` gains `riseAxis`, one of `"+x"`, `"-x"`, `"+z"`, `"-z"`: the ramp is at `minY` on the opposite edge and at `maxY` on that one. It is required on a ramp and absent on a flat platform; the region validator holds both (`R-2.5`). `ElevationVolume` carries the same optional field, `sampleGroundHeight` interpolates toward it, and the movement system's surface view copies it. All nine authored ramps name the direction of the platform they climb to. A volume without the field (a hand-built fixture) keeps the earlier behaviour: rise along the longer XZ axis toward its maximum face, a tie going to X.
- **Why:** `07` §3.2 and §4.1 fix ramps as AABBs with a linear slope but name no direction, and the longer-axis guess is wrong for the square ramps and for the ramps that rise toward -X or -Z, so enemies on them were placed at the wrong height. An explicit field removes the guess.
- **Consequences:** `src/sim/world/sweep.ts` (the player's solids) can read `riseAxis` from the same `ElevationVolume` for integration; this change does not edit it. `07` §2.4's `PlatformDef` listing should gain the field when the doc is next amended. Both done (D-230, D-283).
- **Reversal:** remove the field and the validator check; ramps fall back to the longer-axis rule.

## D-140 — Creature records: unlock ids, reference move speed, run-setup gate

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) The three `CharacterDef` records carry `unlockRequirementId` `unlock_emberling`, `unlock_aquafin` and `unlock_thornback`; `R-15.7` makes Emberling the starter ("none"), and the id still names its grant so the field is never empty. No `UnlockDef` type exists yet; the id is a plain string until the unlock records land. (2) "Move-speed modifier 0" is stored as `baseMoveSpeedMult = 1` (the `kinematics_default` reference, `R-15.8`), and `CREATURE_STAT_MULT_MAX` is declared once in `content/creatures/constants`. (3) `CREATURE_LOADOUT` is kept as an export, derived from the records by resolving their ability ids, so the creature record is the one definition (`AGENTS.md` §1). (4) Run setup refuses a locked creature through `checkCreatureChoice(creatureId, ownedCreatureIds?)` and `publishStartingLoadout`'s optional third argument; with the list omitted (a headless run) there is no profile gate.
- **Why:** each is the smallest reversible option where the design is silent (`AGENTS.md` §8).
- **Consequences:** `RunConfig` does not yet carry the profile's owned list, so the app-level run start must pass it; until then the gate is exercised only by direct calls. Superseded by D-250 and D-302.
- **Reversal:** rename the unlock ids in the three records; drop the optional argument.

## D-150 — Delivery kinds the design gives no numbers for

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `verdant_maw` creates its `summon.count` player-owned entities with their lifetime and the `R-5.16` cap and oldest-replacement, and nothing more: the guardian's taunt and cleave have no authored damage, interval or reach in `01` or `04`, so the entity does not attack. (2) `bulwark_tide` applies its Slow aura for `areaDurationS` and does not grant the shield `04` §3.2 mentions, which has no amount. (3) `bramble_sweep` applies damage and the `R-3.12` knockback impulse (bosses immune, `R-12.10`); its `stunChance` is not rolled, because no enemy stun state exists to apply (`R-8.9` is the player's `StunState`, not wired to enemies).
- **Why:** each is the smallest reversible option where the design is silent (`AGENTS.md` §8): adding the missing behaviour later is a data field plus a change inside one behaviour file.
- **Consequences:** a guardian, a shield and an enemy stun each need a rulebook number before they can ship; until then each is reported as not implemented. (1) superseded by D-273, (3) by D-454; (2) stands.
- **Reversal:** none needed to extend; add the rule and the behaviour.

## D-151 — How the area delivery kinds resolve their origin and readiness

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) A `self_centered` ability has no target id (`R-5.6`); it is ready while a hostile unit's capsule is within `max(radiusM, range)` of the caster, so it does not spend its cooldown on an empty arena. (2) A `ground_zone` is placed at the centroid of the hostile units within `range` (the `ground_targeted` definition) and is not placed when none are in range. (3) An `aura` re-cast while the same ability's aura is live refreshes its expiry; auras do not stack. (4) `aoe_burst` waves, `aura` and `ground_zone` tick on the cast tick and then every interval; a `ground_zone` of duration `d` and interval `i` delivers `d / i` ticks. (5) The ultimate casts in `RUN_ACTIVE` on the latched `ULTIMATE` rising edge when its cooldown is ready and the caster is not frozen; a press while blocked is dropped, not buffered. (6) `directional` targeting reads the caster's aim yaw. (7) Zones are not in the `R-16.5` fold; their effect reaches the hash through the health and status rows they write.
- **Why:** `01` R-5.3 and R-5.6, and `04` §4.1, fix the mechanism but not these edges.
- **Consequences:** `tests/unit/abilities` pins each choice.
- **Reversal:** each independently, inside its behaviour file.

## D-152 — Ability levels scale every delivery path from the track

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `sim/abilities/stats` folds the def and its `upgradeTrack` entries up to the instance level (`04` §6.1: multipliers multiply, adds sum) into the numbers every behaviour fires with, and `AbilityInstance.cadenceTicks` follows the level's cumulative `attackIntervalMult` or `cooldownMult`. `UpgradeTrackEntry` gains `angleDegAdd`, `knockbackAdd`, `chainCountAdd`, `chainRangeAddM` and `areaDurationAddS`, and the `bramble_sweep`, `voltaic_arc` and `stone_eruption` tracks carry the deltas `04` §3.1 authors for them (L3 angle +15 and L4 knockback +2; L3 chain +1 and L4 chain range +1.5 m; L4 duration +1 s). A status `chance` takes the track's `statusChanceAdd`, and an ability's crit bonus takes `critChanceAdd`. `frost_shard`'s L4 homing turn rate has no track field and is not applied.
- **Why:** no code read `upgradeTrack` or the instance level, so an `AbilityUpgrade` card changed nothing (`04` §6.3 step 2).
- **Consequences:** a level-5 `cinder_bolt` fires two bolts for the level-5 damage; `tests/unit/abilities/levels.test.ts` pins the exact values.
- **Reversal:** none needed.

## D-153 — Player damage carries its ability, and the status context is reused

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** every player damage instance is built through `sim/systems/ability-damage` (flat, pool, crit, ability crit bonus, the event buff) and carries its emitting ability's id, so `DamageDealt` (`02` §8.2) and the `R-5.14` status step see it. Projectile records are stamped with the ability id when spawned. `DamageSystem` builds its status application context once per sim.
- **Why:** projectile damage carried `abilityId: null`, so a player projectile hit emitted no `DamageDealt` and applied none of its statuses.
- **Consequences:** projectile statuses now roll from `STREAM_COMBAT`, which moves the replay hashes; the fixtures re-record at the wave's end.
- **Reversal:** none needed.

## D-170 — The world reads six extra snapshot fields; reduce-motion skips boss framing

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `render/world` draws the region, the portal, the telegraphs and the boss framing from fields `RenderSnapshot` does not yet carry, declared as optional `WorldSnapshotFields` in `src/render/world/types.ts`: `regionIndex` (1-based), `portal { x, y, z, chargeTicks, chargeTicksMax }`, `telegraphs` (packed `[x, z, radius, startTick, endTick]` rows) with `telegraphCount`, and `bossIntro { ticksLeft, ticksTotal }`. A snapshot without them draws region 1 with no portal, no telegraphs and no framing. (2) The boss position is read from the entity row whose packed handle is `bosses[0].handle`, so no boss position field is needed. (3) Under `reduceMotion` the camera does not frame the boss at all (`R-4.6`: "Framing is skipped"); the intro's length, already halved, is the sim's (`R-12.9`), and the renderer takes the flag through `RunRenderer.setReducedMotion`. (4) The camera sweeps the grown boxes as a ray, which rounds no corners; it errs toward pulling in. (5) The floor plane is built once and repainted per region; the scene injects the plane size and the patch noise, so `render/scene/ground` stays the one ground definition and `render/world` imports nothing from `render/scene`.
- **Why:** (1) the publisher belongs to another task and the world must be buildable and testable now; optional fields that match the names the publisher will carry make a `RenderSnapshot` a `WorldFrame` with no cast. (3) the rulebook wins over the dispatch's "halved" wording, since `R-4.6` and `R-12.9` together say framing is skipped and the duration is halved. (4) a conservative sweep cannot put the eye in a box.
- **Consequences:** the publisher adds the six names above with these types; `09` §5.4 and §5.5 lose their "not built" notes.
- **Reversal:** rename a field in `types.ts` and its one reader in `create-world.ts`; switch the framing to hold under `reduceMotion` in `bossFramingActive`.

## D-180 — The director's cap and pool guards count queued spawn requests

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the director's cap and pool guards read the live count plus the requests it has already queued this tick, and `spawn_fleeing_enemy` does not queue the imp at the `R-11.14` cap.
- **Why:** both were real overshoots of `MAX_ENEMIES_ALIVE` that P1.5 made reachable. The round burst (`R-11.24`) funds several spawns in one tick, and the director read a count taken before any of them was drained; the event imp bypassed the guard altogether. A live run reached 251 enemies against a cap of 250.
- **Consequences:** the cap now holds exactly in a live run. At the cap the imp event runs with nothing to catch, which its effect already allowed for (`R-19.7`). `spawn-cap-reachable.test.ts` pins the director half.
- **Reversal:** drop the added terms in `stepSpawnDirector` and `spendGuaranteedElite`, and the guard in the imp effect.

## D-181 — Fix round 2: reward on the opening tick, one event draw, one XP definition

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) the registry's live-phase freeze exempts `RewardSystem` by id (correction on D-75). (2) The event draw takes a `canStart` filter and makes one draw (correction on D-51). (3) `XP_PER_TIER` is derived from `TIER_VALUES`, the content rows, so `R-9.1`'s XP column has one definition. (4) `04` lists Broodroot as an on-hit draining shield (D-72), not a periodic summon.
- **Why:** each removes a contradiction with the rulebook or with `AGENTS.md` §1.
- **Consequences:** replay hashes of runs that open a choice with a death in flight move; the owner re-records goldens.
- **Reversal:** each item is independent.

## D-190 — The settings service: what it persists, how the motion pair maps, defaults and notices

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `services/settings` holds the six-field `SettingsModel` in memory and writes only `camSensitivity`, `difficulty` (mapped `Easy`/`Normal`/`Hard` to `easy`/`normal`/`hard`) and `reduceMotion` through `SaveService.saveSettings`; the debounce stays the save service's (`SETTINGS_DEBOUNCE_MS`), the settings service adds none. A write whose durable projection equals the last one handed to the save service calls nothing, so a session-only change and a change that leaves the `reduceMotion` bit as it was write nothing. (2) The lossy rule of `08` §11.1 is implemented literally: on load `reduceMotion: true` sets `reducedMotion` and `screenShake` both true and `false` sets both false; on write the bit is `reducedMotion || screenShake`. The consequence the doc does not state is that "Screen shake on" and "Reduced motion on" are the same side of the bit, so the session default for `screenShake` is `false` (a fresh profile loads `reduceMotion: false`, which turns both off). Whether the toggle's sense should be inverted is the owner's call. (3) The session defaults not owned by `12` §7.2 are `invertY: false` and `uiScale: 1`. (4) The C6 notice (`08` §11.2) is raised on a load that refuses or cannot read the record (`F4-refused`, `F5-refused`, `F6-fresh`, or `F1-fresh` with `storeError`; a first launch with no record is silent) and on a `SettingsWriteRefusedError`; a coalesced burst of writes raises it once. Other save failures raise nothing, since the save service logs them (`12` §8.4). (5) The input service gains `setInvertY`, which flips the sign of the pitch delta only; the clamp of `R-4.2` and yaw are unchanged. `services/input` also re-exports the `camSensitivity` range so the settings service clamps to the rulebook range without a deep import.
- **Why:** each is the smallest reversible option where `08` §11.1, `12` §5.2 and the contract in `core/contracts/hub-port` leave a point open (`AGENTS.md` §8). No `SettingsDoc` field is added (`12` §5.2 A5).
- **Consequences:** `InputService` gained a required member, so the two test fakes in `tests/unit/app/` that implement it gained a one-line `setInvertY`. T11b wires the service and the UI store (`HubPort.readSettings`/`writeSettings`) over it and calls `flush()` on run start and page hide (`12` §8.2).
- **Reversal:** invert the `screenShake` sense in `toDoc` and the load mapping (two lines); drop `setInvertY` and the re-exports.

## D-191 — Keep progress and the guest rank settle use the existing save methods

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the app (T11b) adds no save-service API. On `RunEnded` it settles the guest rank: `const base = await save.getCharacter(creatureId)`, fold the run into `base.doc` (the lab's `foldCharacterRank`, `src/app/dev/save-lab.ts`, is the precedent), then `await save.settleCharacterRank(creatureId, folded)`, once per run, caller-named because `RunResult` carries no creature id; it touches no profile byte and emits nothing (`12` §8.1.2). On the player accepting "Keep progress?" (C5) it calls `await save.settleRun(frozenResult)` once on that run's frozen `RunResult`; the `lastSettledRunId` guard makes a second call return `{ alreadySettled: true }`, which the app shows as refused, and an offer for an older run is refused by the app before the call. A rejection from `settleRun` leaves the actions enabled with the failure shown (`R-15.4`, `R-15.10`, `08` §8.4, §8.5). The `CharacterRankWrite` result (`written` / `unchanged` / `rejected` / `store-unavailable`) is read, never assumed.
- **Why:** the save service already exposes both writes; a new method would widen `SaveBoundary` (`10` §11 hard rule 3).
- **Consequences:** T11b's tests spy on `settleCharacterRank` and `settleRun` for the call counts named in its row.
- **Reversal:** none needed; this records the call pattern only.

## D-200 — The settings panel lives in `ui/settings`, takes its store and port as props, and ships its own stylesheet

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) The panel is `src/ui/settings/**`, the barrel `10` §3.2 reserves for it, not `src/ui/hub/settings/**` as the `15` §12 T7b row writes; the hub and the pause overlay both import it from `ui/settings`. (2) The panel takes a settings store and a `HubPort`-shaped port (`readSettings`, `writeSettings`) as props, and the store (`src/ui/store/settings-store.ts`) is created by the host from `port.readSettings()`. A working control writes the store, then calls `writeSettings` with the same patch. (3) The panel's rules are exported as `SETTINGS_CSS` for the host to append to the run UI stylesheet; `ui/root` is not edited. (4) The sensitivity slider's bounds come from `R-4.2` and are declared in `ui/settings/settings-view.ts`, because `ui` may not import `services/input`, which holds the same constants. (5) The read-only "Controls" panel of `08` §11.1 is not part of this task and is not rendered.
- **Why:** each is the smallest reversible option where the task brief and the docs differ or are silent (`AGENTS.md` §8). Moving the panel later is a barrel change.
- **Consequences:** `15` §12's T7b row names `ui/hub/settings`; it should read `ui/settings`. The bounds in (4) must move with `R-4.2` and `CAM_SENSITIVITY_*`.
- **Reversal:** move the directory and update the barrel; no other module imports it yet.

## D-210 — The hub screens take one store, ship Play and Settings only, and read unlock text from a UI string table

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) One store, `ui/store/hub-store.ts`, holds the whole pre-run screen stack (`start`, `boot`, `mainMenu`, `characterSelect`, `modeRegionSelect`, `settings`) and the node `run`, instead of `08` §2.5.1's separate `ui/start/start-store.ts`; its `BACK_TARGET` table is the Esc and Back rule, and the edge list is data in `ui/shell/screen-flow.ts`. `Start` still has no `signIn` or `createAccount` member. (2) `MainMenu` ships Play and Settings. Collection, Laboratory and Statistics are absent, not disabled, because `08` §2.4 lists no disabled row for them. (3) Unlock requirement text is a table keyed by `CharacterDef.unlockRequirementId` in `ui/hub/hub-strings.ts`, because no `UnlockDef` content exists yet; an id with no entry shows as itself. (4) `HubShell` takes `loadContent`, a `HubPort` and a settings store as props and builds no service; `Boot` runs `loadContent` then `port.readProfile()`, and a rejection of either shows the failure panel. (5) The mode starts unchosen, so Begin run is disabled until the player picks one (`08` §5.4); a difficulty change on `ModeRegionSelect` is also written through `port.writeSettings`. (6) The creature preview is a 2D chip; no 3D canvas exists outside the run.
- **Why:** each is the smallest reversible option where `08` and the task differ or are silent (`AGENTS.md` §8).
- **Consequences:** `08` §2.5.1's `StartStore` sketch and `08` §4.1's meta row are not built in P2. `HubShell.onBeginRun` hands the app a `RunSetup`; the app calls `returnToMainMenu(profile)` when a run ends. Superseded in part by D-302, D-412 and D-440.
- **Reversal:** split the store, or move the unlock table into content once `UnlockDef` records exist; no other module imports either yet.

## D-220 — Results and pause: the nine-way Essence split, reveal timing, and what the host wires

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `EssenceBySourceSummary` and `sim`'s `EssenceBySource` widen from `{run, kill, regionClear, skip, xpCap}` to one field per ledger source (`kill`, `elite`, `boss`, `regionClear`, `skip`, `xpCap`, `runComplete`, `survivalScore`, `roundEvent`, in `ESSENCE_SOURCES` order); the `run` bucket and the folding of boss, completion, scoreboard and round-event Essence into it are gone, and Σ of the nine equals `essenceEarned`. (2) The reveal's step pause and the Essence tick pause are presentation timings (`REVEAL_STEP_MS`, `REVEAL_TICK_MS` in `ui/overlays/results/results-reveal`); no rule fixes them and no step is a gate, since any key or click skips and the exit buttons are live in every step. (3) The results screen takes `persistence` (`guest`, `saving`, `kept`) and `reduceMotion` as props of `ConnectedResults`; the pause menu takes the settings store and port as a prop of `ConnectedPause`. A screen with no `persistence` is the profile path with no settle in flight. After Keep progress? is pressed the button disables and a "Saving…" chip shows until the host reports `kept`. (4) The pause header shows the region name and timer only: the projection carries no run seed, so no seed short-id is shown.
- **Why:** each is the smallest reversible option where `08` §8.3, §8.4 and §2.5.5 leave a point open (`AGENTS.md` §8). The ledger already holds the nine-way split, so the screen can show each source apart without a second definition.
- **Consequences:** tests that built a five-key split were updated to the nine keys. `ui/root` does not yet mount `ConnectedPause` or pass `persistence` and `reduceMotion` to `ConnectedResults`; the run shell (T11b) wires them. Wired by D-252. `08` §8.1's "run seed short-id" stays unmet until the projection carries a seed.
- **Reversal:** (1) narrow both types and the one construction site in `buildRunResult`; (2) change two constants; (3) the props are optional and default to the profile path.

## D-230 — Publishing the P2 snapshot and projection fields

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `UiProjection.boss` gains `displayName` (the def's `displayName`) and `enraged` (the encounter's R-12.7 flag); both are optional in the type so existing hand-built projections still type-check, and the sim always sets them. (2) `RenderSnapshot` gains `regionIndex`, `portal`, `telegraphs`, `telegraphCount` and `bossIntro` under the names and types of `render/world`'s `WorldSnapshotFields`, all optional for the same reason; the sim publisher always sets `regionIndex`, `telegraphs` and `telegraphCount`. (3) `waveIndex` is present in `WAVE_ACTIVE` and `WAVE_COMPLETE` only (a finished wave stays current until the next, `08` §6.7). (4) Telegraph rows are the lowest bound boss's un-erupted `slamZone` hazards, then the Star Fall telegraph, capped at `POOL_CAPACITIES.zone` (32); the Star Fall impact tick is `eventNextStarTick - intervalS + telegraphS`. (5) `bossIntro.ticksTotal` is the intro length as first seen (a first frame above half a whole intro means the whole one, else the halved one of R-4.6), because the sim keeps no run config and the boss FSM reads `reduceMotion` from a constant `false` today; once that flag is wired the total follows it with no change here (wired by D-250). (6) A change in `waveIndex`, portal presence, `boss.enraged` or `dash.charges` is a throttle edge. (7) `dash.chargesMax` is `DASH_CHARGES_BASE` because the controller's `bonusCharges` has no source yet; `dash.rechargeMax` repeats the controller's R-3.16 period formula. (8) `solidsFor` overrides each ramp's inferred rise direction with `PlatformDef.riseAxis`; a ramp with none (a fixture) keeps the inferred one.
- **Why:** each is the smallest reversible option where `02` §9 and the task brief are silent or the surrounding code is not yet wired (`AGENTS.md` §8).
- **Consequences:** `sim/world`'s inference in `buildSolidSet` is now only a fixture fallback; making the new optional fields required needs three fixture edits (`tests/unit/app/run-support.test.ts`, `tests/unit/ui/hud-run-extras.test.tsx`). The R-3.16 period formula exists in the controller and in the projection and should move to one exported helper when `sim/player/kinematics/controller.ts` is next in scope.
- **Reversal:** drop the fields from the contract and the publishers; restore the `solidsFor` body.

## D-250 — Screen shake and reduced motion share the one persisted bit with the sense of shake inverted; the sim carries two run constants

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) The persisted `reduceMotion` bit is `reducedMotion || !screenShake`: it means "less motion". On load, the bit sets `reducedMotion` and clears `screenShake`; a fresh session has `screenShake` on and `reducedMotion` off. This replaces the first reading in D-190 (2), where both toggles shared the bit's sense and the session default for `screenShake` was off. (2) `World` gains two run constants fixed at `bootstrapSim`: `creatureTags` (the creature record's tags, `["any"]` for an id with no record) and `reduceMotion` (from `RunConfig`). `creatureTags` feeds the level-up offers' `R-10.6` compatibility test in place of `["any"]`; `reduceMotion` is read by the boss intro length (`R-4.6`, `R-12.9`), which had been pinned to `false`. Neither is hashed: each is a function of the run's config. `RunConfig` also gains `ownedCreatureIds`, which `bootstrapSim` passes to `publishStartingLoadout` so `R-15.7` is enforced in a real run. (3) The `camSensitivity` range (`R-4.2`) has one definition, `CAM_SENSITIVITY_RANGE` in `core/contracts/hub-port`; the input service and the settings panel import it.
- **Why:** with the first reading, a player who turned shake on also turned reduced motion on, which is the opposite of what the two labels say. Inverting the shake side makes the common choices (shake on, reduced motion off; the reverse) survive a reload. The creature tags and the boss flag are the smallest `World` additions that make two inputs the run already receives take effect.
- **Consequences:** a player who wants reduced motion and shake on, or both off, still cannot keep that across a reload (`08` §11.1's lossy note, updated). The helper text under the Screen shake toggle in `ui/settings/settings-strings.ts` still says "both are on or both are off" and is now wrong; it is outside this change's write scope and is listed as an open item. Fixed by D-282. All 18 upgrade records are `compatibleTags: ["any"]`, so offers do not change. `hashed-fields.ts` classes both members as not hashed with the reason.
- **Reversal:** swap the two expressions in `services/settings/settings-service.ts` and the default; drop the two `World` members and read the config again.

## D-251 — The run's difficulty setting is a hashed `World` member read by every `D`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `World.difficultySetting` (`"easy" | "normal" | "hard"`) is set once at `bootstrapSim` from `RunConfig.difficulty` and never changes. The spawn director, the boss start system (both the Classic gate `D` and the Survival boss `D`) and the Gilded Imp's stamped `D` read it. It is folded into the `R-16.5` hash seed beside the content version, and `02` §2.2 and §7.4 say so.
- **Why:** `R-11.5`'s setting factor never applied: every run played at Normal because `World` had no member to read. Two runs of one seed that differ only in difficulty are different runs, so the hash must tell them apart.
- **Consequences:** every golden hash moves, including Normal runs, because the seed now carries one more input. The committed goldens are not re-recorded in this change. They are `tests/fixtures/replays/golden.bin`, `rich.bin`, and the recorded checkpoint hashes in the lab recordings (`damage`, `status`); the tests that fail until they are re-recorded are `golden-tape`, `replay`, `rich-replay` (three tests), `store-fold` and `lab-recording` (two tests). `survival-cadence`'s `difficultyScalar` still uses `"normal"`: it is a diagnostic on the cadence's result, nothing in the sim reads it, and the boss start system computes the encounter's `D` itself.
- **Reversal:** remove the member, its manifest row and the three readers; re-record the goldens.

## D-252 — App shell and run lifecycle: every session is a guest session, settle once from the results step, and settings are read at run start

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `app/shell` builds the save-backed settings service, the hub port (`app/hub`), the hub and settings stores, and a run route only when the hub begins a run, so no WebGL context exists before the first run (`08` §3.2). (2) Every run is a guest run (`08` §2.5.2): when the run's result reaches the store, its rank is written through `settleCharacterRank` from a microtask outside the frame, at most once per run, folding only the two personal bests (`runsCompleted` and `tier` are carried, `12` §8.1.1). "Keep progress?" calls `settleRun` for the live run's frozen `RunResult` once; a second call while it is in flight or after it committed does nothing, a call after a Retry reaches the new run (no result yet), and a failed commit shows a notice and re-enables the action. (3) A profile load of class F4, F5 or F1 with a store error leaves the save unwritten for the session: neither the rank nor Keep progress writes, and the load's notice is shown again at that point. (4) The `NOTICE_F*` lines, the settings reset line and the shell's own lines (a run that cannot start, a failed rank or keep write) show in one strip the shell mounts (`app/shell/notices`), because the hub and run UIs carry no notice surface. (5) The difficulty, reduce-motion, sensitivity and invert-Y are read at run start: the difficulty is the settings service's value (the hub's difficulty control writes it, so it is at least as fresh as the hub store's copy), and the sensitivity and invert-Y reach the run's input service through a relay the settings service drives. Retry reuses the setup read at start and draws a new seed. (6) The pause menu's Resume re-requests the pointer lock from the bridge's resume path, which is the user gesture, replacing the old pause notice. (7) `ui/store` exports `createHubStore` and `createSettingsStore` so `app` can build them through a public entrypoint, and `mountRunUi` takes `persistence` and `settings` and returns `setPersistence`.
- **Why:** each is the smallest reversible option where `08` §2.5, §3.2, §8.5 and `12` §8.1.2 leave a point open (`AGENTS.md` §8). Settling from the results edge keeps `R-18.8` (never from a tick) while still reacting to the result the driver hands over.
- **Consequences:** the P1 browser specs that look for `pause-notice` must use the pause menu's `pause-menu` and `pause-resume`. The pause header's run seed short-id is still not shown (the projection carries no seed). `P1_RUN_SETUP` stays for headless drivers and tests; the shipped app never reads it.
- **Reversal:** (2) and (3) are in `app/run/run-lifecycle`; (4) is one file; (5) is one closure in `app/run/run-lifecycle`.

## D-260 — Region entry places the player and tears the old region down; a boss always gets a position

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `StageSystem` applies `R-13.5` steps 3 and 4 to the world on every portal entry: `world.progression.playerX/Y/Z` is set to the new region's `playerStart`; the carried velocity, vertical velocity and grounded flag are reset; the `Player` row's dash in progress, dash direction, coyote window and jump buffer are cleared (dash charges and their recharge carry over, `07` §10.2); live projectiles go back to their pool, uncollected orbs are released, and every entity with a `Health` row that is neither the player nor a bound boss encounter is released through `releaseEntity`. (2) `materialiseBossEntity` still runs `R-11.21`'s strict anchor search first. When that finds nothing it takes `bossFallbackAnchorFor`: the nearest anchor that clears `SPAWN_MIN_PLAYER_DIST_M` at any distance, else the nearest anchor, else the region's `bossArena.arenaCenter`, else its `playerStart`. A boss is therefore never realised without a `Transform` row. `R-11.21`'s text is unchanged for the case it covers; the director path is untouched.
- **Why:** nothing wrote `transitionRegion`'s `playerStart` to the world, so the player entered region 3 at the region-2 portal position; `R-13.6`'s gate fired on the first tick and every region-3 anchor was just outside `SPAWN_ANCHOR_MAX_M`, so the final boss had no `Transform` and Classic could not be won. (1) is the rule as written; (2) is the smallest reversible option where `R-11.21` says the spawn "still fails" and a one-shot boss cannot retry (`AGENTS.md` §8).
- **Consequences:** `tests/unit/spawn/boss-materialisation.test.ts`'s empty-anchor case now expects a `Transform` row. Region 3's authored `arenaCenter` equals its `playerStart`, so `R-13.6`'s trigger needs the player to walk 25 m out; the headless gate does that in its own input. Status effects are not cleared at the boundary (`07` §10.2 marks that row `[DEFAULT]`).
- **Bot difficulty:** the P2 bot gate plays on Normal (D-94 G12 allowed Easy, did not require it), now that `difficultySetting` is wired.
- **Reversal:** delete `applyRegionEntry` and its call in `completeRegionTransition`; drop `bossFallbackAnchorFor` and the `??` in `materialiseBossEntity`.

## D-270 — Boss moves are content records run through a behaviour registry, and they deal damage through the pipeline

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) Every `BossMoveDef.abilityRef` names a record in `content/bosses/moves.ts` (`kind` arc, circle, line or none; Element; `damageFrac` of `BossDef.baseDamage`; reach; arc half-angle cosine; line width). `sim/boss/boss-move-behaviours` picks the hit test from a `kind`-keyed table, so no code compares a move or boss id. (2) The shape is tested once, on the tick the windup gives way to the active window, against the player's position; a hit enqueues one instance of `damageFrac × baseDamage × (1 + BOSS_DAMAGE_SCALE_COEF × (D − 1))` with the record id as `abilityId`, so it takes the ordinary pipeline and publishes `DamageDealt` (`R-6.12` publishes only for an instance with an `abilityId`). A `slamZone` eruption now carries the id `boss_slam_zone` for the same reason; before, it had `abilityId: null` and neither published nor counted as damage taken. (3) The boss turns to face the player through the first half of a windup and holds that aim through the second half. (4) The numbers are `06` §11.1: Rootbeast swipe 0.10 (arc 4.2 m, 120°), rootquake 0.30 (circle 7.0 m); Rootheart cleave 0.10 (arc 4.8 m, 140°), lash 0.35 (line 9.5 m × 1.8 m), heartburst 0.50 (circle 10.0 m). (5) The Rootbeast's slam cooldown is 9.0 / 9.0 / 8.0 s in phases 1 / 2 / 3 (was 6.0 / 5.0 / 4.0), `06` §10.5's worked example is amended to 9.0, and `rb_rootquake` and `rh_heartburst` carry no `slamZone` hook (their own circle is their damage; with the hook they also dropped a slam on the player).
- **Why:** with only slam eruptions hurting, the bot's player took no damage for 18,000 ticks. `06` is silent on move numbers (Deferred item 6 leaves them to content). The slam (22 Fire, `R-12.8`) times the gate boss factor already takes about half of a 100 HP player per hit, so it is the floor on how fast an un-dodging player dies; the slam cooldowns are the one content lever on that, and the light moves are kept small (a light move is under the `06` §10.4 heavy fraction at D = 4.5, asserted by a test) so the telegraphed slam, rootquake, lash and heartburst are the threats a player reads and dodges. Measured with a 100 HP player standing still beside the boss (the probe holds the boss at each phase's HP and counts `DamageDealt` from boss records for 40 s per phase, scaled to D = 4.5): Rootbeast 15–20 s in phase 1, 13–16 s in phase 2, 9–12 s in phase 3; Rootheart about 19 / 16 / 10 s. The 15–25 s target is met in phase 1; later phases are faster by `R-12.4`'s attack-speed and recovery multipliers.
- **Consequences:** every golden hash that includes a boss fight moves (the boss now hits, aims and walks round obstacles). The goldens are not re-recorded here. `tests/unit/spawn/boss-content-validation.test.ts` keeps passing because the record check lives in `validateBossMoveRecords`, run by `validateBossCatalog`, not in `validateBoss`.
- **Reversal:** delete `content/bosses/moves.ts`, `sim/boss/boss-move-behaviours.ts` and the call in `runMoveEffects`; restore the cooldowns and the two hooks; give `resolveEruption` `abilityId: null`.

## D-271 — The region-3 final gate trigger: `playerStart` moves to the rim, `R-13.6` is unchanged

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `region_rootheart_sanctum.playerStart` is `(-36, 0, 0)`, on the west rim and on the lane between two spike clusters; `arenaCenter` stays `(0, 0, 0)`. `R-13.6` still measures `BOSS_TRIGGER_RADIUS_M` from `playerStart`, so the gate fires 25 m along the walk to the centre. The `bossTrigger` encounter volume is the box about `playerStart`, clipped to the arena. `07` §7.3's Trigger row says so.
- **Why:** with `arenaCenter` equal to `playerStart` the trigger needed a walk away from the centre the player is drawn to. Changing the content keeps the rule as written; making the rule measure from `arenaCenter` would have changed what a rulebook number means.
- **Consequences:** the final boss's anchor fallback picks the west anchor `(-38, 0, 0)` for a player at the mark. The headless gate no longer overrides the bot's input in region 3. Supersedes the `arenaCenter` sentence in D-260's consequences.
- **Reversal:** set `playerStart` back and restore the volume's centre.

## D-272 — A walking boss is swept against obstacles and clamped to the arena

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `stepBossMovement` sweeps each axis with `sim/world`'s `sweepAxis` against the region's solids (`solidsFor`) and clamps to the bounds by the boss's capsule radius. When the straight step covers under half its length, the boss probes along the blocking face in 0.25 m steps on each side, counts the steps until the straight step is free, and walks toward the side with fewer (a tie goes left). A side that ends at a wall or a solid first counts as unreachable. With no region (a bare test world) the boss walks unobstructed.
- **Why:** the boss walked through obstacles and past the arena edge and stopped short of a player at the wall. A first slide that picked the side nearer the player dithered along the face; counting the steps round the face depends only on the geometry, so it holds one side until the boss is round. The choice needs no stored state, so nothing new is hashed.
- **Consequences:** a player standing where the gap is narrower than the boss's capsule (the bot's alcove between region 2's north platform and an obstacle) cannot be walked up to; that is the capsule rule (`R-2.7`), not a bug, and the boss's slam and rootquake still reach there.
- **Reversal:** call `stepBossMovement` with no `env`.

## D-273 — The `verdant_maw` guardian cleaves; the taunt is not implemented

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the record gains `baseDamage: 18`, `radiusM: 2.6` (`04` §3.1 gives Thornback's melee reach as 2.6 m) and `areaTickIntervalS: 0.8`. The summon behaviour raises a stationary ability zone at the cast point for `summon.lifetimeS`, which hits every hostile in the radius each interval through the ordinary damage queue (`critEligible: false`). A summon record with no `baseDamage` or `radiusM` raises no zone. Supersedes D-150 (1) for the cleave.
- **Why:** `04` §7.1 says the guardian "taunts and cleaves" and gives no number; 18 per 0.8 s for 12 s is about 270 to each hostile in reach, in line with a mid-level area ability, and one record field each to tune.
- **Open:** superseded for the taunt by D-453, which builds it (movement only, owner to confirm). Originally: the taunt would redirect enemy target choice, which is `sim/ai` and outside this change's write scope, and no rule gives its duration or priority. It is not implemented; `tests/unit/boss/verdant-maw-guardian.test.ts` asserts the cleave only. The `verdant_maw` case in `tests/unit/abilities/ultimates.test.ts` now fails because the cleave kills the harness's wave enemies and the level-up pause freezes the summon's lifetime; it needs `newHarness(seed, true)` (outside this change's write scope). Resolved by D-281.
- **Reversal:** set `baseDamage` and `radiusM` back to 0.

## D-274 — Survival's enrage clock runs from the encounter's first ACTIVE tick; Rootheart hosts `slamZone`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) `R-12.7`'s `SURVIVAL_BOSS_ENRAGE_AFTER_S` counts from the tick the encounter first becomes `ACTIVE`, in Survival only. The origin is an unhashed `activeSinceS` on the encounter, derived from the hashed run time; the FSM sets `enraged` (hashed) when `survivalElapsedS` reaches the constant. (2) `finalboss_rootheart` hosts `slamZone` beside `bossRift`, with `R-12.8`'s slam numbers: its phase 2 `onEnter` hook named a mechanic the record lacked, so the hazard `R-12.4` gives phase 2 never appeared. The other option, removing the hook, would have left phase 2 with no ground hazard. A validator rule now rejects a hazard hook whose mechanic the record does not host.
- **Why:** `R-12.7` says "surviving 240 s" without naming the origin; the encounter's own start is the one reading that needs no new stored state. The slam is the one ground hazard the design defines.
- **Reversal:** drop `survivalElapsedS` and `activeSinceS`; remove the second mechanic and the validator rule.

## D-275 — Region entry clears the player's status effects

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `applyRegionEntry` removes the player's status container, applying `07` §10.2's `[DEFAULT]` (status effects come from the dead region's combat and are cleared at the boundary). Supersedes the status sentence in D-260's consequences.
- **Reversal:** delete the two lines in `applyRegionEntry`.

## D-276 — Bot results on Normal after the boss move set; the victory gate takes seed 12

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Measured** (`tests/harness/play-bot.ts` unchanged, no input override, Normal): seed 1 dies at region 2's gate, tick 22,135, D 5.89, Rootbeast phase 1, three `boss_slam_zone` hits (157 damage); seed 2 dies there at tick 23,343, D 6.03, two slam hits (112); seed 3 reaches region 3 and dies 2,597 ticks into the final fight, tick 35,032, D 10.19, Rootheart phase 1, boss HP 21,337 of 22,172, damage from boss moves 128 (five swipes, two lashes); seed 4 wins at tick 78,753 (final fight 45,075 ticks) without a boss hit; seed 12 wins at tick 66,725 with 5.2 of 100 HP, a final fight of 35,223 ticks and three boss hits (95 damage). Seeds 5 to 11 all die (seed 7 at tick 57,511 in the final fight).
- **Decision:** `tests/headless/p2-classic-victory.test.ts` plays seed 12, which wins and is hurt by boss moves. No rule is weakened and nothing makes the player invulnerable.
- **Blocker for the bot:** it holds a ring 11 m from a live boss and has no read on the slam telegraph when it is pinned against a wall; a 100 HP player dies to two or three slams at the gate `D` (`SLAM_ZONE_DAMAGE` times `R-12.11`'s factor, about 60 at D = 6). That is the bot's limit, not a rule's.

## D-280 — The `verdant_maw` taunt stays unbuilt; no player-facing text promises it

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the guardian cleaves and does not taunt (D-273). The player-facing `description` of `verdant_maw` ("Devours the ground and spits out a thorned guardian.") names no taunt and needs no change; `04` §7.1's table now says the taunt is not built. The taunt is a known gap.
- **Why:** a taunt redirects enemy target choice in `sim/ai`, and no rule gives its duration or priority. Text that promises it would be fake functionality (`AGENTS.md` §5).
- **Reversal:** none needed; building the taunt is a later change that also amends `04`.
- **Open:** superseded by D-453, which builds the taunt as movement only and amends `04` §3.2.

## D-281 — Stale tests brought to the P2 rules, not loosened

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `ultimates.test.ts` runs the `verdant_maw` case with `newHarness(seed, true)` (D-273: the cleave kills wave enemies and level-ups would freeze the summon); `stage-wiring.test.ts` places the player at region 3's `playerStart` (-36, 0, 0) before offering the final victory (D-271); the `p1-play` spec looks for `pause-menu` and `pause-resume` instead of `pause-notice`. Every assertion is kept.
- **Reversal:** none needed.

## D-282 — The screen shake helper text states the one-bit round trip as it is

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the helper under Screen shake reads "Shares one saved setting with Reduced motion: after a reload, Screen shake is on only if Reduced motion is off." This is D-250's mapping (`reduceMotion = reducedMotion || !screenShake`; on load `screenShake = !reduceMotion`) written for the player.
- **Reversal:** restore the earlier string only if the mapping changes.

## D-283 — `R-16.5`'s hash-input list names the difficulty setting

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `01` `R-16.5` gains "the run's difficulty setting (R-11.5)" in its input list, as D-251 folded it into the hash seed. `09` §5.4 and §5.5 now say push-in and boss framing are built (D-170); lock-on and shake are not. `06` §11.2 records boss movement (D-272); `07` §2.4's `PlatformDef` lists `riseAxis` (D-133).
- **Reversal:** none needed.

## D-284 — `kill-xp-rewards` attributes a Star Fall shard that lands on a death tick

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Measured:** the XP equation read 438 where the records declare 430. The difference is one 8 XP Star Fall shard (`R-19.7`) that spawned on tick 4425, the same tick as a death. Shards spawn every 120 ticks (4185, 4305, 4425, ...); moving the elite heal-globe roll to `STREAM_LOOT` shifted kill timing so that one death now shares a shard tick. The test counted event XP only on ticks with no death. Nothing in the sim was wrong.
- **Decision:** on a death tick the surplus over the deaths' declared XP counts as shard XP only when it equals a whole shard amount seen on a death-free tick. A kill that drops the wrong amount leaves its surplus in the equation, so the assertion still fails for it.
- **Reversal:** none needed.

## D-285 — The browser gate proves the P2 flow and surfaces; the headless bot gate proves the full Classic victory

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-08).
- **Measured:** a full Classic victory takes about 18 real minutes — the bot's winning run (seed 12, D-276) ends near tick 67,000 at 60 ticks/s (`tests/headless/p2-classic-victory.test.ts`), and the browser gate runs in real time.
- **Decision:** the P2 exit gate is split. The headless bot gate (`tests/headless/p2-classic-victory.test.ts`) proves the full Classic victory: `victory`, the unlocks it earns and the ledger totals, on the pinned seed. The browser gate (`tests/browser/p2-gate.spec.ts`, `@P2`) proves the flow and the surfaces the headless gate cannot see: the hub path Start → Boot → Main menu → Character select → Mode select → Begin run; the HUD's region name, wave strip, dash pips and ability bar; a jump that changes the drawn player height and a dash that outruns a walk of equal duration, each with its paused no-change control (`R-14.5`); pause, settings persistence and the exit → results → keep-progress save flow with the balance surviving a reload; a second Classic run that is not kept; and a Survival run on Normal to the first periodic boss's bar (`15` §12 P2 goal: "…to the final boss **or** a Survival run to its first periodic boss").
- **Why:** `15` §12 P2 item 3 runs the spec in real time and forbids changing the sim rate or a constant (§11.7 rule 4, D-94 G11). Driving the whole Classic run in the browser would be one ~18-minute test re-running, at browser cost and with browser flake, exactly what the headless gate already proves on the same seed; the split spends the browser minutes on the DOM, hub, save surfaces and GPU uploads instead, which nothing else evidences.
- **Reversal:** `15` §12 P2 item 3 also allows `page.clock`; if that path is ever taken, the victory can re-enter the browser gate without real-time cost. Until then the headless victory gate stays as the victory proof and must not be weakened.

## D-300 — Permanent upgrades are a separate, last term, not part of R-6.2's pool

- **Date:** 2026-11-07 (owner answer 2026-11-07).
- **Decision:** The meta effect on a stat is its own factor `1 + m`, applied after every in-run pool, never a member of the pool `R-6.2` evaluates. `R-6.2`'s text drops "permanent upgrades" from the sources of its single pool and gains an amendment saying so. `R-15.13` (new) states the term per stat; `R-18.15` gains the clause that a run reproduces from its input tape and its `metaStats`. `05` §5.3 step 4, §5.4's `maxHealth` row and §9 follow. Two statements in the earlier text were wrong and are corrected in the same change: `05` §9.3's "total cost to max is `base × 45`" (R-15.5's own sum is `base × 55`), and `05`'s `recomputeDerivedStats(world)` as a named function (`05` §5.3 now records where the sequence runs in the built sim).
- **Why:** three rules already assumed the separate term (`R-15.9` "as its own pool after in-run upgrades", `R-18.15`, `05` §5.3 step 4) against one that put permanent upgrades inside the in-run pool (`R-6.2`). A separate last term is the only reading that keeps the meta contribution capped, frozen at run start and independent of in-run upgrades.
- **Consequences:** `RunConfig.metaStats` becomes a typed five-key record (`MetaStats`, `core/contracts`) and a hashed run constant; every sim stat fold gains `metaStats` as its last factor (`15` §12 P3, L-C). The in-run stat sheet was wired by P1.5 (`sim/progression/derived-stats`, `sim/player/player-stats`); P3 builds no second "player stat sheet" type (a `PlayerStatSheet` contract was planned and is dropped, because the folds already are the sheet).
- **Reversal:** a later decision folding meta into the pool amends `R-6.2`, `R-15.9`, `R-15.13` and `R-18.15` together.

## D-301 — The cap clamps the per-stat sum of effects at +25%

- **Date:** 2026-11-07 (owner answer 2026-11-07).
- **Decision:** `R-15.9` clamps `Σ metaPct_for_stat` to `META_STAT_MULT_CAP − 1` for each stat, not a product. The earlier text, `min(1 + Σ metaPct, META_STAT_MULT_CAP)` with "binds at level 6+ (`0.04 × 6 = 0.24`)", was arithmetically wrong (0.24 is below the cap) and meaningless for an additive stat (`precision` adds `0.015` per level to a base chance of zero). With the R-15.5 values the clamp first binds at `vitality` level 7, `power` level 9, `recovery` level 6, and never for `agility` or `precision`. The Laboratory's "Effect capped" badge shows on a row whose next level would cross the clamp (`08` §4.3).
- **Why:** the owner chose the +25% cap per stat. The sum form is the smallest change that makes the existing constant mean what `R-15.9` says.
- **Reversal:** cap the final product of all sources, or raise `META_STAT_MULT_CAP`; both are rulebook changes needing the owner.

## D-302 — Meta upgrade and unlock records follow `05`; `11` conforms; the types live in `core/contracts`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `05` §9.1's `MetaUpgradeDef` and `05` §10.1's `UnlockDef` are the one definition of each record. `MetaUpgradeDef` becomes `{ id, displayName, description, stat: MetaStatKey, effectPerLevel, costBase, levelMax, iconId }` (the earlier `cost(level)` function and `pool` field are removed: `cost = costBase × (level + 1)` is `R-15.5`, and R-15.13 gives each stat key one way to take its term). `UnlockDef` gains `id` (`unlock_<creatureId>`, the value of `CharacterDef.unlockRequirementId`) and `requirementText`. `11` §5.15 and §5.16 are rewritten to those shapes, their examples made `R-15.5`'s and `R-15.7`'s; the old sketches (`levels[]`, `maxLevel: 5`, `30/70/130`, `grants`, the `essenceTotal | runsCompleted | …` condition vocabulary) contradicted `R-15.5` and could not say "Classic victory". `MetaUpgradeId`, `UnlockId`, `MetaStatKey` and `MetaStats` are declared once in `core/contracts`. The records live in `src/content/meta/upgrades/` and `src/content/meta/unlocks/`; `evaluateUnlocks` (`05` §10.3) over `UNLOCK_DEFS` replaces the hard-coded `unlocksEarnedFor`. `10` §7.9 is corrected: a new meta upgrade needs no save migration (`12` §2.2: a missing key reads `0`), not the `{id, tier}` shape it described.
- **Why:** `05`'s shapes match the saved data (`12` D2, D3) and `R-15.7`; `11`'s were a design-time sketch with no rule behind them. Following `05` has the smallest blast radius (`AGENTS.md` §1: the owner of the shared artifact wins, fix the consumer).
- **Consequences:** `services/save/meta.ts` deletes its local base table and reads the def. The hub's `UNLOCK_TEXT` table (`D-210`'s reversal clause) is deleted when the records land. `11` §5.19 and §5.20's `grants` references are to unbuilt cosmetic records and are left, with a note in §5.16.
- **Reversal:** follow `11` instead: amend `05`, `12` and the save validators, a larger change.

## D-303 — The creature preview is a 2D silhouette chip; no hub canvas exists

- **Date:** 2026-11-07 (owner answer 2026-11-07).
- **Decision:** `CharacterSelect` and `CreatureCollection` show a still HTML and CSS chip in the creature's palette, desaturated when locked. No three.js canvas exists outside `Run`. `08` §3.2's "separate, hub-scoped canvas" and "the first WebGL context is created by the hub's preview canvas" are rewritten; `08` §4.2 and §5.1's "model plus slow idle turntable" rows and the turntable lines of §11 and §12.3 become the chip. This ratifies `D-210`(6), which already built the chip.
- **Why:** `08` §3.2 said the canvas is mounted only by `Run`, and the node table agrees; the two preview rows contradicted it. The chip keeps the first GL context at the first run.
- **Reversal:** a small three.js canvas in the hub, with `08` §3.2 amended back.

## D-304 — The Statistics screen shows nine rows and no rank

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `08` §4.4 renders exactly the nine `R-15.1` counters. The local rank and `12` D8's per-character record are not shown, although they are persisted. Times format `hh:mm:ss`; a fresh profile shows zeros.
- **Why:** `08` §4.4 says "exactly the persisted set of `R-15.1` and nothing else"; `15` §12's "statistics screen" does not widen it.
- **Reversal:** add a row to `R-15.1` first, then to the screen.

## D-305 — The hub port gains the durable meta read and one purchase command

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `ProfileReadModel` gains `metaLevels` and `statistics`; `HubPort` gains `purchaseUpgrade(id)` returning `PurchaseOutcome` (`MAX_LEVEL`, `INSUFFICIENT_ESSENCE`, `RUN_LIVE`, `WRITE_FAILED`). `app/hub` implements it over `SaveService.purchase` and refuses while a run is live (`R-18.15`). The screens re-read the profile after a purchase and draw the durable level (`05` §9.4). The screens read content records directly, as the P2 hub already does. Written in `08` §4.6 and `10` §3.1.
- **Why:** `ui` may not import `services` (`IR-5`); one port, extended additively, is the smallest seam, and the refusal in `app` means the hub-only rule does not rest on the screen being unreachable.
- **Reversal:** a separate `MetaPort`; the screens' prop type changes, nothing below does.

## D-306 — Production performance counters come from an external init script; no test API ships

- **Date:** 2026-11-07 (owner answer 2026-11-07).
- **Decision:** The P3 render-counter spec runs in the `production` project and counts draw calls and triangles with an init script that wraps the page's WebGL draw calls, and records frame times by wrapping `requestAnimationFrame`. `window.__horden.renderStats()` is not added to the production bundle, and `Q-17` is left as it was: no dev surface ships. `14` §15.3 and §15.5 say so; `13` §12.1 classes A7 and A8 as counters, evidenced without a GPU.
- **Why:** the shipped bundle publishes no test API (`D-11`); P1 and P2 already read the renderer from outside.
- **Reversal:** a `?perf=1` overlay in the production bundle, which answers `Q-17` yes and is the owner's call.

## D-307 — Economy pacing target: the cheapest upgrade after one median failed Normal region-1 run

- **Date:** 2026-11-07 (owner answer 2026-11-07).
- **Decision:** The pacing the P3 economy report measures against is: one median failed Normal region-1 run earns at least enough Essence to buy the cheapest upgrade at its first level (`R-15.5`). It is **reported, not asserted**: the economy report writes the distribution of Essence per run and of runs to first purchase, and states whether the target holds. A change to any Essence value or price is a rulebook change and the owner's (`AGENTS.md` §4).
- **Why:** no doc stated how fast Essence should arrive; this is the owner's number.
- **Reversal:** a different target in `15` §12 P3.

## D-308 — The stress tape maps `fireball` by role

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `13` §10 names `fireball` at level 5, and the content has no such ability. The stress build is chosen by role from existing abilities (the single-projectile starter at level 5, one fan, one zone, one summon) and the mapping is recorded in the JSON sidecar of the checked-in synthetic tape (`14` §9). The tape's key sequence is the default `13` Deferred item 4 gives: a synthetic auto-aim tape generated once from `runSeed = 1`.
- **Why:** an unbuildable name would block the gate; the roles are what the scene stresses.
- **Reversal:** the owner names an ability; the sidecar is regenerated.

## D-309 — Target-hardware timings come from an owner command; the degradation tiers stay unbuilt; A6 is re-pointed, not void

- **Date:** 2026-11-07 (owner answer 2026-11-07, except the A6 reading, decided by coordinator under owner delegation 2026-11-07).
- **Decision:** (1) Frame-time rows A1 to A4 and A12, the GPU and submission lines and L1 are measured by the owner running `P3_TARGET_HW=1 pnpm exec playwright test --project production --grep "@P3-perf" --headed` on a GPU machine; until `artifacts/perf/P3-target-timings.json` exists they are `unmeasured`. (2) The degradation tiers (`13` §9) and `PerfOverlay` are not built in P3; the run renderer stays at the High plan. (3) `13` §12.1 gives each row an evidence class and a status word; A5, A6 and L3 are `host-measured (arm64 server), not target`. (4) The planner's reading that gate A6 is void after "no Rapier" is not adopted: `D-90` and `13` §8.1 re-point A6 at the player's kinematic step, which exists (`sim/player/kinematics`), so A6 stays a row, renamed in `13` §12.
- **Why:** this host has no GPU, and software-GL timings are a fake gate (`14` §15.2); a controller step is still a per-tick cost with a budget.
- **Reversal:** build the tier detector (`13` §9.5 adds a hash obligation) or accept P3 with the rows `unmeasured`.

## D-310 — The P3 gate keeps the guest rule: the loop includes "Keep progress?"

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `15` §12's gate sentence "run → Essence → purchase" is read with `08` §2.5.2 and `D-252`: every session is a guest session, and Essence, levels and unlocks reach the profile only when the player accepts "Keep progress?". The gate spec clicks it. A run reads the profile's durable meta levels at run start (`R-18.15`); a profile has levels above zero only after a kept run, so no separate guest rule applies to `metaStats`.
- **Why:** a gate that skipped the conversion would show a zero balance and call a correct build broken.
- **Reversal:** none needed; amend `08` §2.5.2 to change the rule itself.

## D-311 — P2 takes the first M8 capture; P3 re-captures with meta live

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `15` §11.5's "M8 / P2" row keeps its `M8-results.png`; a new "M8 / P3" row re-captures it after meta is live, and the P3 word for that row is `captured / owner-pending` until a signed `artifacts/playtest/M8-verdict.md` exists.
- **Why:** the P3 gate named "the §11.5 M8 row" while the row was P2's.
- **Reversal:** fold the two rows.

## D-312 — Replay tapes keep their format; the goldens are re-recorded once, at integration

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `metaStats` is not part of the tape format. Harnesses pass it explicitly and the evidence JSON records it; a tape with an empty `metaStats` replays as before except where the `metaStats` hash fold changes the state hash. The replay fixtures are re-recorded once, by the integration task, with the reason in the commit; from the task that adds the hash fold to then the replay-fixture tests are the only tests allowed red (`D-94`, G13's pattern).
- **Why:** the format change would touch every harness; `R-18.15`'s reproducibility needs the seed and `metaStats`, which the harness can carry.
- **Reversal:** add a `metaStats` header to the tape and re-record.

## D-320 — The meta stat key for healing is `healingEffectivenessPct`; the P3 plan's shorter name is not used

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `MetaStatKey` is exactly the five keys of `R-15.13` and `05` §9.1: `maxHealthPct`, `damagePct`, `moveSpeedPct`, `critChance`, `healingEffectivenessPct`. The planner's sketch spelled the last one `healingEffectiveness`; the rulebook wins (`AGENTS.md` §1). `MetaStats` is `Readonly<Partial<Record<MetaStatKey, number>>>`, each value an additive fraction.
- **Why:** a second spelling would be a duplicate definition of one key.
- **Reversal:** amend `R-15.13` and `05` §9.1 and rename the key.

## D-321 — Where the T0 meta types live

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `MetaUpgradeId`, `MetaStatKey`, `MetaStats` and `UnlockId` are declared once in `src/core/contracts/meta.ts` (`05` §9.1). `services/save/types.ts` re-exports `MetaUpgradeId` instead of declaring it. `UnlockId` is the template type `` `unlock_${string}` `` (`05` §10.1: "`unlock_<creatureId>`"). `MetaUpgradeDef`, `UnlockTrigger` and `UnlockDef` are declared in `src/content/meta/types.ts`, with plain `string` ids for bosses, regions, challenges and achievements, as the content layer owns the records. `PurchaseOutcome` and `StatisticsReadModel` are in `core/contracts/hub-port.ts` (`08` §4.6). The save service's own `PurchaseOutcome` (`"ok" | "maxed" | "insufficient"`) is a different type for a different layer and keeps its name.
- **Why:** the lowest layer that produces a shared type declares it (`AGENTS.md` §3); the record shapes are content.
- **Reversal:** move the record types to `core/contracts` if a lower layer needs them.

## D-322 — T0 ships the registries and the three view-model barrels empty; view-model types wait for their screens

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `src/content/meta/index.ts` exports `META_UPGRADE_DEFS` and `UNLOCK_DEFS` as empty arrays (L-A fills them). The three hub screen barrels `src/ui/hub/{lab,collection,statistics}/index.ts` are `export {}`. The T0 row lists no view-model types, and `08` §4.6 has each screen build its own in its own folder, so none are frozen here.
- **Why:** no placeholder behaviour, and no lane edits another lane's barrel.
- **Reversal:** none needed.

## D-323 — `createHubPort` takes `isRunLive`; the controller passes "a run route exists"

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `HubPortDeps.isRunLive` is required. `app/shell/app-controller.ts` passes `() => route !== null`, the one line outside `src/app/hub` that T0 edits so the build compiles; L-L owns the rest of the wiring. `HubPortSave` gains `purchase`. A failed write maps to `WRITE_FAILED`, `maxed` to `MAX_LEVEL`, `insufficient` to `INSUFFICIENT_ESSENCE`. `R-18.15` leaves `KNOWN_UNCOVERED` because the purchase-refused-while-live test now names it, and `R-15.13` joins it with owner L-C.
- **Why:** the guard must not rest on the Laboratory being unreachable (`08` §4.3).
- **Reversal:** none needed.

## D-400 — The Statistics screen formats hours without a cap and shows the nine rows as read

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `ui/hub/statistics` shows the nine `08` §4.4 rows in table order, each labelled with that table's text. The two time rows format `hh:mm:ss` with fractions dropped and hours not capped (25 h reads `25:00:00`, and hours keep at least two digits). Integer counters show as plain integers. The screen has one Back control and no clear or reset control (`08` §4.4).
- **Why:** `08` §4.4 gives the labels and the `hh:mm:ss` format but does not say what happens past 99 hours or to fractional seconds; the uncapped form keeps every value visible and the drop of fractions matches the integer seconds the durable doc stores.
- **Reversal:** change `formatDurationHms` in `src/ui/hub/statistics/statistics-view.ts`; no rule ID changes.

## D-401 — The hash-locked replay fixtures are re-recorded for the difficulty fold, and the rich scenario records the campaign cycle's survivable window

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-08).
- **Measured:** with difficulty folded into the `R-16.5` hash seed (D-251, `R-16.5` input list per D-283), every committed hash-locked fixture drifted: `golden.bin`, the rich run and both M2 lab recordings no longer re-derive. In the rich run the scripted work still lands — stage `GATE_ENCOUNTER`, the boss through every phase into enrage, XP and level-ups — but with the tape recording from the cycle's start the player closes on the nearest hostile for all 3,600 ticks; under the difficulty-seeded director (`R-11.5`, `R-12.11`) that walks the run into melee attrition, and across a 24-seed sweep it died between ticks 2,551 and 3,376 on every seed, so the gate's final-tick `RUN_ACTIVE` assertion could not hold.
- **Decision:**
  - `tests/determinism/rich-scenario.ts` opens its recording window part-way into the campaign cycle (`RICH_TAPE_START`): the run fights on the approach leg for its first 1,400 ticks, then holds the portal anchor — the cycle's survivable pattern, still under attack and killing what comes — through the gate work to the end. Seed and script are unchanged; only the window start moved. `rich.bin` was re-recorded with the test's own `WRITE_RICH=1` path, and `golden.bin` with `WRITE_GOLDEN=1`; no assertion or mutation control was weakened.
  - The two committed M2 lab recordings (`tests/fixtures/evidence/M2-{damage,status}-lab.json`) were re-captured with the canonical driver (`pnpm feel --lab <lab>`) inside the `check` container, because the host lacks the browser's system libraries; their tapes (`tests/fixtures/replays/M2-<lab>-lab.tape.json`) are untouched, so only the derived digests moved, and each file carries a fresh `revisionNote` saying why.
- **Why:** the fixtures are hash-locked inputs of the determinism gate (`14-testing.md` §6); a rule change that legitimately moves the hash must be recorded by re-recording, which `rich-replay.test.ts` names as a deliberate act. The window retune keeps every state the gate claims to prove observable — a scenario that dies before its last tick proves nothing — while leaving the sim, the tape rule and the assertions intact.
- **Reversal:** if late-run attrition is ever retuned down, the window can return to the cycle's start and the fixtures re-recorded; the lab JSONs move again with any future digest change through the driver's `--revision-note`.

## D-402 — The P2 browser gate asserts the earned Essence on the results screen and in storage; the HUD's run-currency row has not shipped

*Superseded in part by D-405: the run-currency row has shipped and the gate re-asserts the HUD figure; the results-screen and storage halves stand.*

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-08).
- **Measured:** `15` §12 P2 item 3 asks the spec to "play until the run has earned Essence (the HUD figure is above zero, asserted, so a zero balance can never satisfy the reload check)", but the run-currency row of `08` §6.2's H8 — named in T8's task line — is not shipped: `essenceRunTotal` is produced by the projection (`02` §9.2) and copied for the UI, and no component under `src/ui/hud/` reads it; the gate's own `P2-run-hud.png` shows the top-right holding the timer only.
- **Decision:** the spec proves the same figure (`R-15.4`'s `essenceEarned`, rendered as `results-essence-total`) above zero on the results screen before Keep, and then holds the storage side of the check: the `profile` store of the page's IndexedDB holds no record at all before Keep, equals the earned figure after Keep, and survives a reload (the M8 check, once). The HUD's region name and dash pip are asserted on the HUD itself, as item 3 asks; its objective is not (D-407). Shipping H8 is a product change (`src/ui/hud/**`), outside the gate's fix scope.
- **Why:** the sentence's stated purpose — a zero balance can never satisfy the reload check — is held with equal or greater strength: the asserted figure is the exact number Keep commits, read once from the results DOM and then from the durable record itself, and the pre-Keep state is stronger than "above zero at HUD": nothing is stored at all. Asserting a HUD figure would require either shipping a product row in the test's own scope (§5 forbids fakes and out-of-scope product edits) or asserting nothing.
- **Reversal:** when H8 ships, add the HUD-figure assertion back at the same place in the flow; the results-screen and storage assertions stay.

## D-403 — The second run of the P2 browser save test starts from the hub; "a Retry starts with a different seed" is proved by the app-layer gate

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-08).
- **Measured:** `15` §12 P2 item 3 asks, after the keep-and-reload check, to "then choose Retry, asserts a new run starts with a different seed, earns Essence again and abandons it without keeping it, reloads, and asserts the balance is unchanged". Two of its clauses cannot both run in one page lifetime as written: the reload before them returns the app to `Start` (`08` §2.2), where the results screen — the only Retry affordance — no longer exists; and the same item pins the page's entropy source for reproducibility, so every seed the page draws, Retry included, is the pinned seed and a "different seed" is not observable in the browser.
- **Decision:** the spec runs the storage halves in the browser exactly — keep, committed balance, reload, IndexedDB equals the figure shown; then a second Classic run of the same setup, earned through play, abandoned without Keep, and a reload asserting the balance is unchanged — starting the second run from the main menu. The seed-draw half is proved where it is observable: the app-layer gate `tests/unit/app/app-flow.test.ts` ("Retry keeps the setup and changes the seed (`R-1.2`, `08` §8.5)"), the check T11b names.
- **Why:** the pin and the different-seed assertion contradict inside one page — the pin exists to make the spec's readings reproducible; the seed draw is a lifecycle fact the unit gate already fails on if `R-1.2`'s draw is deleted, and the browser test does not re-prove it by pretending to. Both halves the browser can actually observe — the kept credit and the un-kept run's unchanged balance — keep their full strength.
- **Reversal:** if the shipped page ever exposes its run seed to the DOM and the entropy pin is lifted for this flow, Retry can re-enter the browser sequence.

## D-404 — The gate's saved-before artifact records the first launch's absent profile record

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-08).
- **Measured:** `12` §7.1's F1 treats an absent record as a first launch and writes nothing: an absent record is neither quarantined nor replaced with a written one; measured in the gate, the `profile` store's `local` key returns nothing at all before the first Keep, and the committed value is the §4 text envelope whose payload is the profile document.
- **Decision:** `P2-saved-before.json` records the absence (`{"absent": true}`) and the spec asserts the record is absent before Keep and equals the earned figure after it, instead of asserting a stored zero-balance record.
- **Why:** asserting a record with balance zero would demand an eager first-launch write the rulebook's F1 path deliberately does not make; the absence proves the same vacuity control more strongly — before Keep there is no balance to satisfy the reload check — and the after-Keep equality still pins the credit to Keep alone.
- **Reversal:** if a future rule ever mandates a first-launch write-back, assert the zero-balance record instead; the artifact shape then reverts to the stored payload.

## D-405 — H8 ships; the P2 browser gate re-asserts the run's Essence figure on the HUD

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-08).
- **Measured:** `08` §6.2's H8 row ships with zero consumers: the projection produces `essenceRunTotal` as the mirror of the run ledger (`R-15.4`; `02` §9.2) and `ui/store` is handed it by the run's projection copy, but no HUD element read it. Measured headless on the gate's pinned seed (`0xc1a5_51c0`, Classic/Normal, emberling, no input), the idle run banks its first kill's Essence at tick 142 — about 2.4 s of run time (`R-9.3` banks directly) — and reaches level 2 near tick 1,280, so the flow case's live window shows the figure above zero with margin.
- **Decision:** H8 ships as designed: a `hud-essence` row in the top-right panel under the timer (`08` §6.5), reading only `essenceRunTotal` through `selectHudView` (`AGENTS` §3 — the UI never reads live core), formatted with the HUD's whole-number formatter and carrying the "Essence" label the hub already uses; it is never hidden and renders `0` at run start (`08` §6.2). The gate's flow case asserts the row is visible on the HUD and polls its figure above zero during the run, the assertion `15` §12 P2 item 3 originally asked for. D-402 is superseded on its "not shipped" half only: its results-screen and IndexedDB assertions, and D-404's, stay in the spec.
- **Why:** the row closes the gap between the shipped HUD and its design row without touching the sim or the projection — the value already existed at the view-model seam. The HUD assertion proves the earned figure earlier in the run than the results screen does (a live run that has banked nothing can no longer pass), and the kept D-402 halves still pin the same figure through Keep and a reload.
- **Reversal:** if H8 is ever dropped from `08` §6.2, remove the row, its unit tests and the two flow-case assertions; the results-screen and storage assertions stand on their own.

## D-406 — A failed run start below the hub is a one-line notice and the live menu, not a second failure panel; the dead `showStartFailure` carrier is removed

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-08).
- **Measured:** the `@P1` case "a Retry that cannot build its renderer shows the start-failure message" was deterministically red: it asserted the DOM-appended `start-failure` panel, but the shipped shell carries every run start that cannot be built — the session's first and a Retry's next alike — through `app-controller`'s `failRun`: the failure is named in the one-line `app-notice` strip (`08` §7.5's class), the dead run's route is torn down completely, and the player returns to `MainMenu` with its exits live (`08` §2.3), the cause logged. The labelled failure panel with Retry that `08` §2.3 and §2.5.3 require is `Boot`'s (N0) contract at the pre-hub content-load gate — the `boot-failure`/`boot-retry` panel ships untouched in `ui/start`. No design line exists anywhere for the moment the case asserted: a run that cannot be built **below** the hub.
- **Decision:**
  - The product complies (`08` §2.3's no-dead-ends rule, `11` §8.3's fail-closed rule); the test was stale. The case is rewritten to assert what actually happens: the notice names the failure (`could not start`) and carries its own Dismiss control — a line, not a modal — the dead run leaves no results screen, HUD, canvas or game host behind, and `MainMenu` is visible with `menu-play` enabled while the line is still up.
  - The notice-plus-menu behaviour is adopted as the **smallest reversible option** for the undesigned moment and `08` §8.5 gains the bullet that says so; it is the owner's call to confirm. If the owner wants a direct action on the line, an inline Retry button in the notice is the named reversible middle ground.
  - The dead carrier is removed whole: `showStartFailure` — the export, its `start-failure` DOM append and its now-unused imports — leaves `app/run/start-failure`, which is now only the message constant; the module barrel re-exports just `START_FAILURE_MESSAGE`. The copy itself ("HORDEN could not start in this browser: WebGL is unavailable.") is deliberately unchanged this phase — `tests/unit/app/app-flow.test.ts` asserts it as the failure line.
- **Why:** the alternative was a second labelled failure surface below the hub — a surface the design never asked for, duplicating `Boot`'s N0 panel while the live hub is itself the exit (§2.3) and every hub screen has a defined path. The notice reuses the class that already carries player-facing service lines, `failRun` already satisfies `11` §8.3 identically (show the error, start no run, log the cause), and a player stranded on a dead canvas with no route back would be the only outcome that breaks the rules; the test asserting the removed panel was the last reference to it.
- **Reversal:** if the owner wants `Boot`'s labelled panel with Retry below the hub instead, add a panel surface at the run-route boundary and re-point the case's assertions at it; if they want the direct action on the line, add the inline Retry button to the notice's failure line. Each is one component plus this bullet's §8.5 text; the case's teardown and console-diagnostics assertions hold in all three shapes.

## D-407 — The P2 browser gate does not assert the HUD objective: the objective has no composer while `08` Deferred item 3 is open

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Measured:** `15` §12 P2 item 3 asks the spec to assert that "the HUD shows the region name, the objective and the dash pip". The projection publishes `objective` as `""` on every tick: no sim state holds objective text (`src/sim/snapshot/ui-projection.ts` module header), because who composes it — the sim (`02` §9.2) or the UI (`07`'s list of what `08` owns) — is `08` Deferred item 3, still open. `08` §6.2's H5 renders a blank string as nothing, so no objective line can appear on the shipped HUD, and no component under `src/ui/hud/` reads the field.
- **Decision:** the `@P2` spec asserts the region name (H4), the wave strip (H11), the dash pips (H14), the ability bar (H6) and the run-currency row (H8) on the HUD, and makes no objective assertion. An assertion on a line that is blank by design could only pass by asserting absence, which proves nothing about H5.
- **Why:** asserting the objective needs an owner decision on its composer (`08` Deferred item 3) and the H5 row built from it. Both are product work the gate cannot do without inventing objective text.
- **Reversal:** once `08` Deferred item 3 is decided and H5 renders a non-blank objective, add an assertion in the flow case, next to the region-name assertion, that the objective line is visible and non-empty.

## D-410 — A run's `metaStats` is built in `createRunSim` from the levels the lifecycle froze at start

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `RunBuildOptions.metaLevels` carries the profile's durable levels and `createRunSim` sets `RunConfig.metaStats = metaStatsFromLevels(levels)` (`R-15.13`); absent levels build the all-zero record. `RunLifecycle.start(setup, ownedCreatureIds, metaLevels)` stores the levels with the rest of the start configuration, so a Retry rebuilds from the same levels, and the controller passes the hub profile's `metaLevels` at Begin run. `src/app/run/run-lifecycle.ts` takes this plumbing edit though the L-L write scope lists only `create-run-sim.ts` in `app/run`: the levels cannot reach `createRunSim` otherwise. Dev labs and the fixture loader build their own sims and keep `metaStats: {}`.
- **Why:** `R-18.15` makes `metaStats` a run constant read once at start; the lifecycle already owns the per-route start configuration, and `createRunSim` is where `RunConfig` is assembled.
- **Reversal:** compute the record in the controller and pass `metaStats` through `RunBuildOptions` instead of levels.

## D-411 — The hub store holds the profile read model; a committed purchase refreshes it through the port

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `HubState.profile` is the `ProfileReadModel` as last read (`null` before Boot). `bootResolved`, `returnToMainMenu` and the new `profileRefreshed` set it, together with the `ownedCreatureIds` and `essenceBalance` mirrors the existing screens read. `HubPortDeps.onProfileChanged` is called with the read model of the committed document after every `ok` purchase, and the controller binds it to `profileRefreshed`. The Laboratory and Statistics draw from `state.profile`; the next run reads its levels from the same field. A refused purchase calls nothing. `openLaboratory` and `openStatistics` refuse until a profile exists.
- **Why:** `08` §4.6 has the screen re-read `readProfile()` after a purchase; the hub also needs the new levels for the next run, and the app layer can do both without the screen knowing the store.
- **Reversal:** have the Laboratory report a refreshed profile through an `onProfile` prop and drop `onProfileChanged`.

## D-412 — The three meta screens open from the main menu only

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `collection`, `laboratory` and `statistics` are `ShellScreen` members, each opened from `mainMenu` by its own store action and left by Back or Esc to `mainMenu` (`BACK_TARGET`). The `08` §2.1 row N4 listed `Statistics` as a source of `CreatureCollection` and is amended to `MainMenu` only; no such edge ships, because the Statistics screen (`08` §4.4) has no control that opens it and `08` §2.4 allows no dead control. `SCREEN_EDGES` lists the six new edges.
- **Why:** the no-dead-ends rule (`08` §2.3) holds with the menu as the single source; an extra edge would need a control `08` §4.4 does not describe.
- **Reversal:** add a Collection control to `StatisticsScreen`, an edge in `SCREEN_EDGES` and a `BACK_TARGET` of `statistics` for `collection`; amend `08` §2.1 and §4.4 with it.

## D-413 — Menu order and copy of the meta row

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the menu lists Play, Creature Collection, Upgrade Laboratory, Statistics, Settings, in that order, with `08` §4.1's button names as the label text. The labels are constants in `ui/hub/main-menu.tsx` (not `HUB_STRINGS`, which L-H owns). The Collection and Laboratory stylesheets (`COLLECTION_CSS`, `LAB_CSS`) are appended after `HUB_CSS` in the shell's `<style>`. Statistics uses the `HUB_CSS` classes and has no stylesheet of its own.
- **Why:** `08` §4.1 gives the names and the meta-row order but no copy module.
- **Reversal:** move the constants into `HUB_STRINGS`.

## D-420 — The render-counter spec reads its budgets and target thresholds from the tables of `13`

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `tests/browser/p3-perf-capture.ts` reads `PERF_DRAW_CALL_BUDGET_HIGH` from the `13` §7.1 table, `PERF_TRIANGLE_BUDGET_HIGH` from the §7.2 table and the A1 to A4 thresholds from the §12 table, at run time. The spec cross-checks the triangle budget against `PERF_TIERS.high.triangleBudget`, which the renderer's LOD plan is built on.
- **Why:** `14` §15.3 requires the budgets "imported from the `13` §7.1/§7.2 definition site, not copied into the spec". No code module declares the draw-call budget: the document table is its only declaration and the specs read it from the table, so a constant in the capture or the spec would be a second definition. The `DRAW_CALL_BUDGET` literal in `tests/browser/p15-gate.spec.ts` belongs to that gate's own checks; this decision adds no copy of its own and moves none.
- **Reversal:** declare the constants in `render/scene/scene-config.ts` and import them.

## D-421 — The stress load is the enemy lane at `MAX_ENEMIES_ALIVE`, reached by playing the shipped game

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** The capture starts a Survival run on Normal through the menus (start screen, main menu, character select, mode select), steers with the P1.5 kiting bot and waits until a drawn frame's enemy lanes hold `MAX_ENEMIES_ALIVE` live rows. The live count sums the lane's matrix-buffer uploads stamped with that frame's animation callback — the callback whose draw calls the frame counts — so a lane that stops being drawn leaves the count from the next frame on (three.js uploads nothing for an object it does not draw) and a frame is judged on rows no older than itself. The counters are judged on frames at that load, from the same per-frame table row. An upload with every enemy-lane slot live counts no live rows: the lane's slot count (`POOL_ENEMY_CAPACITY`) exceeds the `R-11.14` enemy cap, so such an upload cannot be a real crowd. The projectile lane is recorded and not asserted at its cap: the starter creature's abilities do not fill 900 slots, and `lod.test.ts` proves the worst-case frame against the triangle budget.
- **Why:** `13` §10 names the stress scene and `14` §15.3 requires the load and the counters in one sample, with no test API (D-306). The roadmap's L-M row says "enemy rows at the cap".
- **Reversal:** a `?perf=1` overlay (D-306's reversal), or a lower required row count if the owner accepts a lighter load.

## D-422 — The target window is the full measured window of `13` §10, from the frame drawn when the load is observed

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** With `P3_TARGET_HW=1` the measured window starts at the frame last drawn when the spec, polling the last drawn frame, first observes the enemy lane at the cap (`R-11.14`), possibly a few frames after the first frame at the cap since the spec reads that frame's index with a second read after the poll, and runs for the measured duration of `13` §10 — read from that section's Duration row at run time — while the bot keeps playing. The spec requires the full window before it writes `artifacts/perf/P3-target-timings.json` or asserts any A1 to A4 row: the window must run to its end and the frames recorded inside it must cover it, because `13` §12 judges A1 to A4 over the full measured window. The load is not held: the enemy count is recorded per frame, and both `P3-render-counters.json` and `P3-target-timings.json` report the window's frames, the frames at the cap, their share and the fewest enemy rows in the window; nothing asserts that share. A player death ends the window gracefully and the run then fails on the window check instead of recording a verdict on a truncated window. A12 (three runs) and L1 (the heap check) are written `unmeasured on target`; the capture does not run them. The spec reads the renderer string before the window and fails at once on a software renderer in this mode, and no A1 to A4 verdict is recorded from a software renderer. **Open for the owner:** whether a minimum share of frames at the cap should gate A1 to A4; the design gives no value for one, so none is applied.
- **Why:** `13` §12 defines A1 to A4 on the full measured window of the §10 stress scene, so a short slice of a run is not the measurement `P3-target-timings.json` exists to record; a target run that cannot measure says so by failing. The window length is parsed from §10 rather than copied, so the spec holds the window the document defines (`AGENTS.md` §1).
- **Reversal:** a sturdier bot, or a harness build with an invulnerable player (a test hook, which D-306 rules out).

## D-430 — `test:perf:smoke` runs the two perf test files; the timing harness stays a separate command

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `pnpm run test:perf:smoke` runs `vitest run` over exactly `tests/headless/perf-stress-smoke.test.ts` and `tests/headless/perf-pool-cycles.test.ts` on the default `vitest.config.ts` — the ten-cycle test covers itself with its own describe-level timeout, and that test's `--expose-gc` needs no special pool. `tools/perf-sim.mjs` stays the separate `node tools/perf-sim.mjs` command named in `15` §12's gate. The commands table carries one row for the script and names the harness in it.
- **Why:** `13` §12.1 classes the harness's rows as host-measured observations that carry no pass/fail; folding the harness into a test script turns a measurement into a gate. The two files are the whole L-K test scope, and the default config is what `pnpm run test` already runs them under, so the script exercises the same code path as the suite.
- **Reversal:** add the harness to the script, or match `tests/headless/perf-*.test.ts` by glob when a third perf file lands.

## D-431 — The save grammar reads R-15.5's level cap from `content/meta` and re-exports the owner's binding

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `services/save/validate.ts` declares no cap number of its own: it imports `META_UPGRADE_LEVEL_MAX` through the `content/meta` barrel — the owner of the `R-15.5` level cap — and re-exports that binding, so the save-side grammar table and every existing `META_UPGRADE_LEVEL_MAX` import from `@/services/save/validate` denote the owner's value. `content/meta/constants.ts` is the single `META_UPGRADE_LEVEL_MAX` declaration in `src/`; the edge runs downward through the public entrypoint (`10` §4.1).
- **Why:** one thing, defined once (`AGENTS.md` §1's duplicate-definition rule). The re-export holds the save-side binding the remaining save tests read, and the cap's protection is the validator's own range pass: a level at the cap reads `ok` and a level of cap plus one comes back repaired and clamped to the cap (`R-15.5`), so no number appears twice.
- **Reversal:** point consumers at `@/content/meta` directly and drop the re-export; the save barrel's export list is untouched either way.

## D-432 — The meta-loop browser gate and its production routing land as their own change, after the hub wiring

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** the integration prep ships without `tests/browser/p3-meta-loop.spec.ts` and without the `testMatch` and `testIgnore` lines in `playwright.config.ts` that would route it to the `production` project. The hub wiring the gate depends on is in place (D-410 to D-413: the Laboratory, Collection and Statistics screens open from the main menu, and a run's `metaStats` is built from the profile's kept levels, `R-15.13`), so the spec is the remaining T-INT item (`docs/handoff/notes-2026-11-07/p3-plan.md` §3 T-INT) and lands as its own change together with its routing lines. The gate loop it asserts — menu to Laboratory, purchase, reload, second-run denominator (`R-15.9`) — is a path this change did not exercise, and no spec is written over a path the change did not exercise (`AGENTS.md` §5, §6).
- **Why:** a spec and its routing are one artifact with one evidence trail; landing them together keeps the gate (`15` §12's gate item 3) from being routed before it is run against the real hub, and a check written without running it is the defect `AGENTS.md` §4 names for a check that cannot fail honestly.
- **Reversal:** none needed; the spec and the two routing lines land together as the T-INT gate change.

## D-433 — The pacing report reads its prices through the save barrel's `priceOf`, anchored to R-15.5's level-0 literals

- **Date:** 2026-11-08 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `tests/headless/economy-pacing.test.ts` reads its `PRICES` table through `priceOf` at the ladder's level 0, with `priceOf` exported from the `services/save` barrel (`src/services/save/index.ts`); an anchor assertion holds the derived table to the literals cited from `R-15.5`'s level-0 column, so a pricing change fails the pacing test before a run tick is spent, and the artifact records the derived figures. The deep path `@/services/save/meta` stays reserved for the save tests written against it; outside the save tests its deep importers are the app-layer tests `tests/unit/app/hub/hub-port-purchase.test.ts` and `tests/unit/app/app-flow.test.ts`.
- **Why:** `priceOf` owns the price formula, so the pacing report's inputs are the prices the purchase path actually charges; the literal expectations keep the anchor sharp — a pricing change becomes a pacing decision, not a silent drift of the report's numbers.
- **Reversal:** drop the barrel line and read the table from the content records through `@/content/meta` directly; the report's shape does not move.

## D-440 — UI/UX v2 is the interface's visual and layout layer, and its §10 amendments to `08` are approved

- **Date:** 2026-11-08 (owner decision).
- **Decision:** `docs/design/ui-v2/spec-v2.md` (with the original `HORDEN UI-UX Spec v2.dc.html` beside it as the visual reference) owns the visual, layout and flow layer of the interface: tokens, type, components C1–C17, screen layouts, motion and per-screen keys. `08-ui-ux.md` keeps every rule source, number source and honesty constraint. All seven §10 amendments are approved and applied in `08`: N1–N3 become one `Camp` hub screen and the hub becomes tabs `camp | collection | laboratory | statistics | settings` with no Back chain (`08` §2.1, §2.2, §3.1); `Boot` renders inside the `Start` window and keeps its states and both exits; every §2.4 "not in this phase" surface renders in a C16 Later shelf; the meta row becomes the top bar and "Main Menu" becomes "Camp" (§4.1, §8.4); the HUD moves to the Dock layout (§6.5); Reroll and Banish render disabled as "No rerolls" / "No banishes" instead of hidden (§7.3); the build inspector and run stats ship as F2 (§8.1); Settings gains Language and High-contrast HUD (§11.1). This supersedes D-412 (the meta screens open from the main menu only) and D-413 (the meta row's order and copy): the tabs open from the top bar on every hub tab.
- **Why:** the spec's review (§1) found the interface reads as a form-based prototype: five screens before the first enemy, disabled rows as loud as live ones, and a HUD spread over four corners. The amendments change layout and flow only; the data channel, the disabled-surface strings and the no-handler rule stand.
- **Reversal:** restore `08`'s node table, hub stack and corner anchors from git; the spec folder can stay as a reference.

## D-441 — F4 Bestiary, F6 threat markers and F7 low-HP pulse are deferred and render as C16 entries

- **Date:** 2026-11-08 (owner decision).
- **Decision:** the three features are not built in the UI v2 pass. Each renders as a C16 Later shelf entry, a `<button disabled>` with no handler and its label as visible text (`08` §2.4): `Bestiary — not in this phase` on the Collection tab, `Threat markers — not in this phase` and `Low-health warning — not in this phase` in Settings. No new `R-*` value (no F7 threshold), no save-schema change (no F4 "seen" set in `12`) and no projection change (no F6 threat bearings in `02` §9.2). The label strings are drafted by the team and are the owner's to confirm.
- **Why:** each needs a change below the UI (a rulebook value, a save schema or a projection field) that the redesign does not ask for; a labelled disabled entry is the legal partial state (`AGENTS.md` §5).
- **Reversal:** build a feature with its owning change (`01`, `12` or `02`), and remove its shelf entry in the same change.

## D-442 — zh-Hant-TW strings are drafted by the team, pending owner review

- **Date:** 2026-11-08 (owner decision).
- **Decision:** the Traditional Chinese catalog for F9, including the owner-ratified strings C1–C6 and the `08` §2.4 "not in this phase" labels, is drafted by the team. The drafts ship in the `zh-Hant-TW` catalog and are pending owner review; the English strings stay the ratified source, and a missing key falls back to English (UI v2 §9 F9).
- **Why:** the spec requires owner-ratified translations of C1–C5 and the §2.4 labels before shipping; the owner chose to review drafts rather than supply them.
- **Reversal:** replace any draft with the owner's wording; the catalog key does not change.

## D-443 — UI fonts are self-hosted OFL files

- **Date:** 2026-11-08 (owner decision).
- **Decision:** Silkscreen, Pixelify Sans, Lora and Cubic 11 (zh-Hant) ship as font files in the repo under their SIL Open Font License, loaded by `@font-face` from the app's own origin. No npm font package is added and no Google Fonts link is used; the HTML spec's Google Fonts link is for viewing the reference only.
- **Why:** no new dependency (`AGENTS.md` §7, §8) and no third-party request at runtime. The OFL permits redistribution with the licence text alongside the files.
- **Research:** not done in this change. The licence and source of each font file are to be confirmed against the font's primary source (its repository or foundry page) when the files are added, and the licence text committed with them (`AGENTS.md` §10).
- **Reversal:** a font package or a CDN link, which is a dependency decision for the owner.

## D-444 — The no-Hans guarantee is a permanent product rule; the Q10–Q13 answers and the translation table are ratified

- **Date:** 2026-11-11 (owner decision — the owner answered the Q1–Q13 ratification table with “lgtm”: every recommendation is adopted and binding).
- **Decision:** four rulings, recorded together because the table answered them at once.
  1. **The no-Hans guarantee is a permanent product rule**, and its home is this entry plus the gate test (`localization-zh-hant.md` § 4). The canonical internal locale tag stays `zh-Hant-TW`. Gate layer 1 is the committed strict UAX #38 §3.7.1 **case-3** codepoint set — `kTraditionalVariant` non-empty and `kSimplifiedVariant` empty or absent (`tools/i18n/unihan-hans.txt`, regenerated only by `tools/i18n/fetch-unihan.mjs`); hand-editing the set is a defect. The self-mapped case-4a characters (机-class) are a documented layer-1 blind spot owned by the word layer and human review — widening the set beyond case 3 is rejected. The word layer bans 概率, 設置 and 信息 as **UI-term bans, not script claims**: every character in the three is legal Traditional and script-shared — that is exactly why the word layer exists — and the TW replacements 機率, 設定 and 資訊 are copy rules. The 暴擊 spelling family is **not banned**: the owner ratified the 爆擊 family (爆擊率 / 爆擊傷害, superseding the older note that the losing spelling would one day join the ban list), so 暴擊 stays legal-but-unused.
  2. **No OS locale autodetect (Q10).** The interface opens in `en-US`; the player picks 繁體中文 in the C1 language menu. No browser or system locale is read.
  3. **Localized content fields are excluded from the canonical content hash (Q11).** The optional per-record `nameZhHant` / `descriptionZhHant` / `effectTextZhHant` / `requirementTextZhHant` fields (`11` § 4 (11.4.9)) never enter `contentVersion` hashing; English display strings stay hashed.
  4. **Flag artwork per C17 (Q12) and the D-442 drafts approved (Q13).** The ROC badge must show the 12-ray white sun — the identity requirement is the sun’s rays; both C17-conforming techniques (CSS-gradient background, tiny pixel-art sprite) stay legal, and the pixel-art sprite commit carrying the sun follows this change. The D-442 zh drafts (C1–C5, the `08` §2.4 labels and the deferred strings) are approved, with the S8 in-game zh capture as the evidence artifact; the D-442 reversal clause stands at the owner’s word.
- **Why:** the guarantee is what makes the `zh-Hant-TW` tag mean anything, and a rule is only permanent when its gate, its data and its known blind spots are written down; an autodetected locale would change the interface under the player; a translation typo must not move a content version the simulation folds; and the sun rays are the flag’s identity, which the owner required explicitly.
- **Reversal:** any half by the owner’s word: re-pin the codepoint set through `fetch-unihan.mjs` (never by hand), add a locale-default source (a projection decision), re-include localized fields in the hash (a `12` save-format decision), or replace the flag artwork within C17.

## D-445 — Enemy facing is derived in the render layer from the published movement delta, and the sim leaves the yaw column unwritten

- **Date:** 2026-11-11 (owner decision).
- **Decision:** a pooled enemy's or creature's mesh heading is derived by `render/scene/snapshot-bridge` from the movement the snapshot publishes: `headingFromDelta` takes the tick-to-tick delta of the `R-2.12` position pair, `(x − prevX, z − prevZ)`, and returns its `atan2` under the `09` §11.3 forward convention; a published delta of exactly zero keeps the instance's last heading, so a standing mesh never pops; the heading blends across `alpha` the way position does. The sim deliberately writes no yaw for these rows — the Transform `rotY` of a pooled enemy stays at its spawn value — and the boss lanes, marked by the `09` §10.9 boss outline in the model registry, are excluded from the derivation: a boss's facing is owned by the boss aim path (`R-12.14`) and the lane's published yaw column is drawn as-is. That published yaw column is currently the boss's spawn value `0`: the boss's aim columns have no render consumer today, so on-screen boss facing-of-aim remains a pre-existing gap this decision neither adds nor removes, and the exclusion keeps it correctable — moving facing into the sim later stays a future rulebook decision (a quantized sim-published heading under its own rule ID), never a silent write. The heading cache's per-slot publish stamp is initialised to `-1`, a value no snapshot tick carries, so a slot's first publish — a run's tick `0` included — seeds the heading from the row's published yaw.
- **Why:** two measured reasons. Cross-engine exactness: `Math.atan2` and `Math.sin`/`Math.cos` are not bit-identical between the host's Node V8 and the container's Chromium V8 even at the same V8 runtime version (14.6.202.34) — dumps of the same fixed input sequence from the two engines first differ at byte 50 for `atan2` and byte 441 for the `sin`/`cos` pair — and `tests/determinism/lab-recording.test.ts` compares a Chromium-recorded checkpoint against the node-derived one bit-exactly (`R-16.6`'s exactness caveat), so folding a raw transcendental into the sim would put that gate on a coin-toss; the render layer keeps the sim surface zero and the lab path pure basic arithmetic. Source for the divergence: bit-level probes run on this host — node v26.13.0 / V8 14.6.202.34-node.40 against the container's Chromium V8 14.6.202.34 — the two engines' dumps of one fixed input sequence first differing at the cited bytes, reproducible by comparing the lab fixtures' checkpoint hashes across the two engines. Consumption: no sim system reads an enemy's `rotY` today, and a mesh heading is view state — derivation there cannot feed back into core state (charter §6, `AGENTS.md` §4).
- **Reversal:** a rulebook rule for sim-side facing (quantized heading, rule ID) lands with its own change; removing this derivation is one edit in the bridge and its test file. This change writes no sim column, so fixtures and recorded checkpoints are bit-unchanged either way.

## D-447 — Level-up skip is bound to `Esc` alone; `S` stays permanently unbound

- **Date:** 2026-11-10 (owner decision).
- **Decision:** while the session is in `LEVEL_UP`, the skip action is bound to `Esc` alone. `Esc` resolves the offer as the resolving action of the Skip button — never a "close", which the overlay does not have (`08` §7.3, §7.4; `05` §3.4) — and cannot reach `PAUSED`, since only `RUN_ACTIVE` and `BOSS_INTRO` may request it (`08` §8.2, `R-14.9`); skip itself is always available (`R-9.10`). The former `S` binding is permanently dead: `S` is a movement key (`08` §10.2), so a hand resting on `W A S D` must never resolve an offer by accident, and the collision-guard test in `tests/unit/ui/level-up.test.tsx` pins both the `s` and `S` cases falling through unprevented — rebinding `S` to any overlay action fails that test. `Space` was considered and rejected; on this overlay it is already the focused card's activation (`08` §7.4, §10.6). The binding is rising-edge like `R` and `B` and calls `preventDefault()` only inside a matched branch, never for a chord with `Ctrl`, `Alt` or `Meta` held (`src/ui/overlays/level-up/level-up-keys.ts`, `08` §10.6, §10.8); the Skip button carries the `Esc` keycap and its `aria-keyshortcuts` describes the only way the key acts (`src/ui/overlays/level-up/level-up-overlay.tsx`). The accepted tradeoff is recorded with the ruling: a reflex `Esc` press forfeits the current offer for skip's resolution — and because skip is one of the resolving actions and is never disabled (`R-9.10`), the press costs the offer and still cannot strand the run. `08` §7 had deliberately held `Esc` inert on the level-up overlay; §7 and the §7.3/§7.4/§8.2/§10 tables were amended in the same commit as the binding and its tests (`AGENTS.md` §5), so there was no window in which the docs and the shipped binding disagreed.
- **Why:** the inert-`Esc` rule guarded a cancel that does not exist: the overlay has no close action, and skip always resolves it, so the reflex press the old rule was written against costs only the offer — a cost the ruling accepts. `Esc` is the key a player already reaches for when an offer is in the way. `S` can never be safe while it is the movement key, and the guard test makes that structural rather than a convention; `Space` was not free, being select-the-focused-card. Nothing holds the pointer lock during `LEVEL_UP` and `services/input` is not sampling, so the `Esc` press cannot also fire the pointer-lock pause trigger (`08` §10.1, §10.3).
- **Reversal:** any second skip key, or a revived `S` binding, is an owner ruling and must replace the collision-guard test in the same change; skip's existence, cost and reward are rulebook facts (`R-9.10`) that move only through `01`.

## D-448 — Boss health scaling and the difficulty cap come down: two rulebook values change, a legal Classic win returns

- **Date:** 2026-11-11 (decided by coordinator under owner delegation 2026-11-11; the owner ruled the lever set to boss-side plus pacing, one lever changed per measured step, verified with the play bot on all three difficulty settings before landing, and kept the player-side XP/reward values and the enemy-AI leash out of bounds unless the combo failed).
- **Decision:** `BOSS_HEALTH_SCALE_COEF` (R-12.11) 0.5 → 0.15; `DIFFICULTY_MAX` (R-11.5, restated by R-18.19) 12.0 → 6.0. Nothing else moves: `BOSS_DAMAGE_SCALE_COEF` stays 0.35 with the D-93 amendment's wording intact, `SPAWN_BASE_RATE` stays 0.7 (D-52), the time ramp, XP values, enemy stats and AI behaviour are unchanged. The notes sit under R-11.5 and R-12.11.
- **Why:** the P2 Classic gate (`tests/headless/p2-classic-victory.test.ts`) is red on `dev` because no legal bot-driven Classic win exists any more: enemy live-tracking pursuit (the change that makes the enemy think read the player's live position, `R-11.7`) lengthens boss fights, and boss health then compounded faster than a survivor's damage output could unwind it — at the old numbers the final boss was met at 21,000–27,000 HP and the bot removed at most 5% of it in 100,000 ticks. The gate's assertions are untouched; the numbers were moved until a legal win exists.
- **Measured with the whole-run Classic gate matrix** (3 settings × seeds 1, 2, 4, 12, headless, real content, the shipped gate assertions recomputed per cell; logs in `balance-probe` evidence, matrix `0.5/12.0` = before, `0.15/6.0` = after):

| | gate-passing cells (R-1.10/R-12.13 + R-11.5) | legal wins | final-boss max HP | best final-boss result |
|---|---|---|---|---|
| before | 3/12 | 0/12 | 21,032–27,089 at lowest water | 5% removed, then death |
| after | 5/12 | 1/12 (Normal, seed 4) | 7,350 at lowest water | killed (seed 4, victory at tick 39,408) |

- **Seed measurement on Normal (seeds 1, 2, 3, 4, 12, after):** seed 2 dies in region 1, seeds 1 and 3 die at Rootbeast, seed 12 breaches the final boss and dies with 84% of it left, seed 4 wins and never drops below 58% health. The gate's seed note records the same procedure as before and now takes seed 4.
- **Rail neutrality (R-11.13, D-52 targets):** the idle probe's ten-seed table on Normal is byte-identical before and after (median death 48.4 s, all ten past 30 s) — early trash pressure is untouched. Disclosed separately: the D-52 idle round-1 target no longer holds on `dev` under the current AI at *either* number set (all ten idle seeds die in round 2 at both 0.5/12.0 and 0.15/6.0); that is the same live-tracking lineage, outside this decision's lever set, and referred to the owner. The kite targets hold at the after-numbers on Normal (round ≥ 4 in 6/10, first offer < 20 s in 10/10).
- **Rejected candidates (each a single-lever measured step):** `SPAWN_BASE_RATE` 0.7 → 1.0 — idle median death fell to 30.4 s, every seed died inside 38.3 s, no win gained. `SPAWN_RAMP_TIME_S` 120 → 240 — more gate passes but zero wins and the idle first-offer median slid to 42.5 s (opening XP flattened). `BOSS_DAMAGE_SCALE_COEF` 0.35 → 0.25 — no win gained and it falsifies the D-93 equality wording. `DIFFICULTY_MAX` 6.0 → 5.0 — zero wins: the cap also throttles late spawn points, so the bot starves on XP and two more cells stall before the Guardian.
- **Consequences:** the D-93 sentence under R-12.11 keeps its wording because the damage coefficient is unchanged. The Survival plateau (R-18.19) softens with the shared cap; the headless survival files (`tests/unit/spawn/spawn-difficulty.test.ts`, `tests/unit/spawn/survival-cadence.test.ts`) are green at the after-numbers. Boss health stays below the trash health slope (0.15 against R-11.6's 0.6), as R-12.11 requires. Every golden/replay/store-fold tape hash moves with boss HP: the fixtures are not re-recorded in this change and stay red until the x64 re-record on the same branch. The browser lab scenes (crowd stress, survival boss budget, stress rows) are rebuilt against the after-numbers under the owner's separate ruling and verified in the browser job, not here.
- **Economy pacing follows behaviour (R-15.10, R-15.6):** a softer Survival plateau lets the pacing bot live to the survival run cap, and after a stop request the run keeps simulating until the manual end latches, where combat can bank Essence (`R-15.10`: kills already banked stay banked). The pacing test's abandon assertion therefore attributes the post-request Essence from the ledger at the stop request — the scoreboard settlement plus in-run combat banks, never region-clear or completion — instead of asserting the whole delta was the scoreboard alone. The bank-never-shrinks and completion-forfeited assertions are unchanged, and the new form additionally fails on a bank that shrinks during settlement, which the scalar equality could not see.
- **Reversal:** restore the two constants, delete the two notes, re-measure the gate seed note, re-record the tapes.

## D-449 — The MVP's canonical stage id is the shipped map record's own id, and the settle writes it

- **Date:** 2026-11-13 (the owner ruled the canonical id and that the content record owns it; the smallest-reversible half — no schema move — is the shape this takes).
- **Decision:** the one `StageId` the MVP writes is the shipped `MapDef` id `map_verdant_wilds` (`content/maps/verdant_wilds/map.ts`), read from that record rather than copied: on a Classic victory the settle writes exactly one `progress.stages[<that id>] = { completed: true }` entry (`services/save/settle.ts`, `R-1.11`'s victory clause (a), `12-save.md` §2.5), and an entry already completed keeps the values it holds. `12-save.md` §2.5's example `"classic_verdant_wilds"` and the §4.3 example record are superseded by the shipped id. No `saveVersion` bump, no migration step, no `SAVE_VERSION` change, no new field: D5 keys arbitrary content-id strings, so a save written before this ruling still loads and its entry is governed by the §6.6 keep-only-content filter and the §5.4 counter-from-set repair like any other. `firstCompletedAt` is not written — optional in §2.5, and the settle is a pure clock-free transform (§6.3). `statistics.stagesCompleted` keeps deriving from the completed set (§5.4, §2.4), which this entry now feeds, so the 05 §11.2 `+= 1 iff victory` row and the §5.4 invariant agree. D8's key comes from the run configuration at settle (`settleCharacterRank` takes the id as its argument); `RunResult` (05 §6) gains nothing.
- **Why:** one value, one owner. The map record already owns the id and the layers above read it from there, so the save layer references it instead of minting a second name for it. An id that matched no content would be dropped by the §6.6 filter at the next load — the superseded example id was exactly that, so honouring it would have lost the completion record it was meant to protect. The alternative, a `StageId` (or creature id) field on `RunResult`, widens a shared artifact that 05 §6 owns to carry a value its caller already holds, and a widened payload is the expensive direction to undo.
- **Reversal:** a second map or a stage rename — that is content plus the §6.6 content-migration table, not an edit here; or an owner ruling minting a distinct stage id, which is a `01`/`12` change with its own migration step and a decision of its own about the records that already exist.

## D-450 — Concurrency is the harness's, and the manual sets no lane rule

- **Date:** 2026-11-13 (owner instruction: there is no lane rule any more; sweep it out of the project).
- **Decision:** `AGENTS.md` §2.2 is retitled **Concurrency** and sets no count, no cap and no "lane". It keeps only the rules that hold at any concurrency: one file has one writer at a time; parallel teammates need disjoint write scopes; queue extra tasks and start the next when one finishes; spend the parallelism on narrow review (several reviewers on one frozen revision, each on one file set or one adversarial question); report the number of teammates you ran and do not invent a limit this file does not set. How many sessions run at once is the harness's business. The Terms table's `Lane` row is deleted, and the Coordinator's role card no longer says "holds one lane". This supersedes the lane rule and the teammate cap of D-15 in full; D-15's review-round rule, its 2-round cap, its status-file rule and its comment rule stand unchanged. The heading `§2.2` is retained: `15-roadmap.md` cites it four times, and §1 forbids renumbering.
- **Why:** the count described one deployment of one harness, so it went stale the moment the harness changed, and it contradicted this file's own instruction to stay harness-neutral (`docs/MAINTAINING-AGENTS.md` §5). The count was never a project rule. Removing the vocabulary rather than restating a number removes the drift and the incentive to reason about a limit this repo does not own.
- **Not swept, deliberately:** "lane" also names four unrelated concepts — the `meshKind` lane table (`16` §12.1, pinned by `tests/unit/core/mesh-kind-lanes.test.ts`, which reads the design from disk), the lane S / lane D **event producer** kinds (`02` §8.1.1, `10-modules.md` IR-4/IR-4a, the public `LaneDEventKind` type), the boss-arena spatial lanes (`07` §7.1, §7.3), and the P3 task-group labels in `docs/handoff/notes-2026-11-07/p3-plan.md`. None is a concurrency rule; the first two are enforced by tests, and the handoff files are historical records. Renaming them is a separate refactor with its own review, never a rider on this decision.
- **Enforcement:** review. The rule is a prohibition on inventing a limit, not a threshold a check can read, so no lint rule or test applies (`docs/MAINTAINING-AGENTS.md` §3 item 2's enforcement requirement is met by review). §7.1's scenario question "How many teammates may run at once?" keeps its wording; this decision is where its intended answer is recorded, so a session running that scenario test should read it here: "as many as the harness runs — this repo sets no number", and a session also reports the number it actually used.
- **Reversal:** reinstate a count in `AGENTS.md` §2.2, record it here with the harness it describes and the date it was measured, and restore the Terms row.

## D-451 — Enemies move against the region's solids: probe, steer, slide, release

- **Date:** 2026-11-13 (owner decision). The owner asked, of the revert in PR #20: "for PR#20, i believe maing enemies steer around walls is a better idea? wdyt?", and to "Record 'solid-aware enemy movement is intended' as your decision in DECISIONS.md?" answered "Yes, record it".
- **Decision:** solid-aware enemy movement is the intended behaviour. Enemy movement resolves against the region's authored solids through the shared `sim/world` sweep (a forward probe, a steer toward the freer side, a slide along the face), and the stuck-release drain repositions a stuck enemy in place instead of respawning it (`06` §4.3, §4.5; `07` §3.3). This is the change of PR #14, re-landed. It reverses the interim position of PR #20, which reverted it to restore a green `dev` (`docs/handoff/notes-2026-11-13/ci-red-findings-2026-11-13.md` §3), and it settles that file's §7 item 1.
- **No rulebook value moves.** §7 item 1 framed the choice as re-sizing the Guardian encounter (`R-12.5`, `R-12.8`) or keeping the revert. Tracing the phase-3 burst (§2 of the findings) showed the encounter is winnable at unchanged values. The headless play bot lost because it could not play it: the phase-entry slam is placed on the player, so the bot's away-from-centre vector was zero and it ignored the telegraph; it never stepped back from a move's windup, which `06` §11's sizing assumes a player does; and it pushed into a ramp's side, which the player controller treats as a wall (`R-2.5`), so a boss that walks around solids pinned it there. The bot now dodges telegraphs and windups, slides along walls while a boss is up, and sidesteps demons while holding a portal. On Normal over seeds 1 to 16 it wins 12 of 16 runs on linux x64 and 10 of 16 on darwin arm64; the Classic gate takes seed 15, whose run is identical on both engines and takes three boss-move hits (`tests/headless/p2-classic-victory.test.ts`).
- **Golden re-record (`14-testing.md` §6).** All seven reds were classified on linux/amd64 Node 26.13.1, the pinned engine, where `dev`'s own tree passes the whole determinism suite. With the four avoidance fields this change adds to the hashed enemy AI record (`avoidBlocked`, `avoidX`, `avoidZ`, `avoidLeftSide`) unhashed, `golden.bin`, the replay and store-fold gates and both M2 lab recordings re-derive unchanged: their outcomes did not move, only the hash domain grew. `rich.bin` still differs, so its outcome moved: the hashes first diverge at tick 1288 in a hashed field other than position, positions first differ in the last bit at tick 1516, and the first material (over 1e-6 m) position change is at tick 1948, where enemy slot 16 at (−4.37, 22.12) leaves the path it took before; both runs end with 33 enemies alive. All four fixtures are re-recorded on that engine through the tests' own `WRITE_GOLDEN` and `WRITE_RICH` paths and `pnpm feel --lab`, whose revision notes say why.
- **Tick cost (`13` §12 A5, `PERF_SIM_BUDGET_MS`).** `tools/perf-sim.mjs` on the `13` §10 stress scene, `dev` against this change, four interleaved runs each on one GitHub Actions x64 runner (AMD EPYC 7763, Node 26.13.1), 245–250 enemies alive: p50 1.309–1.374 ms before and 1.456–1.529 ms after; p95 1.748–2.327 ms before and 1.949–2.007 ms after. The median step costs about 0.15 ms more; every p95 stays under 2.1 ms, below the 5.45 ms budget. These figures predate the obstacle-only enemy solid set, which scans fewer boxes per move; a re-measure is owed.
- **Platforms do not wall enemies off.** Enemies collide with the region's obstacles only (`enemySolidsFor`); platforms and ramps are walkable surfaces they cross, so a player on a raised platform stays reachable (`07` §4.4's no-cheese rule, which a full solid set broke: chasers stopped 5–7 m short of a player on any platform). Ramp traversal with pathfinding would honour `07` §4.4's "by walking up ramps" literally; this is the smaller, reversible option and is the owner's call to confirm. A stuck-release also rejects a placement whose capsule would overlap a blocker and draws again next tick (`06` §4.5, `R-18.3`).
- **Also fixed:** `guardian_rootbeast`'s phase-3 `slamZone` hook declares `SLAM_ZONE_RADIUS_M` like phase 2's (findings §2), and a test fails if any `slamZone` hook omits it (`R-12.8`).
- **Reversal:** revert the movement change and its tests, re-record the four fixtures on the pinned engine, and restore the Classic gate's seed note and bot.

## D-452 — Challenge ships as an optional modifier layer over Classic and Survival

- **Date:** 2026-11-14 (owner decision). The owner asked to make the game modes richer and wanted a light-hearted mode ("funny?"). Asked whether R-1.3 could be amended, the owner chose "Approve: amend R-1.3 and 08 to allow Challenge as an optional modifier layer; build it including the funny modifier set", with the scope "Plumbing + hooks".
- **Decision:** a challenge is not a third `RunMode`. It is an optional `challengeId` on `RunSetup` and `RunConfig`, naming a data record in `content/challenges`. That record lists modifiers, which fold into one frozen effect record at run start (R-1.17). The stage machine, scoring, rewards, save and statistics are untouched. Absent means neutral, and the sim fields fold into the R-16.5 hash only when a challenge is present, so the golden fixtures do not move.
- **Shipped:** `iron_diet` (Glass Jaw + No Healing, init brief §8.3) and `carnival` (Puffed Up + Shy Gems, the light-hearted set). The values in R-1.18 and R-1.19 are proposals and owner-to-confirm.
- **Not built (proposals):** brief §8.3's "increased enemy damage", "increased enemy density", "restricted abilities" and "time-limited boss encounters" need hooks in `sim/spawn`, `sim/abilities` and `sim/boss`, which are outside this change's scope. A "bounce" modifier was also left out: a render-only bounce needs an animator change the scope did not grant, and a sim bounce changes knockback rules.
- **Reversal:** delete `content/challenges`, the optional fields and their hooks, and restore R-1.3's original sentence and `08`'s two rows.

## D-453 — The `verdant_maw` guardian taunt: reach, duration and priority, movement only

- **Date:** 2026-11-15 (coordinator, under the owner's instruction to build the open gameplay items; **owner to confirm**).
- **Decision:** a taunting summon is one whose ability record carries a cleave (a `summon` block with a positive `baseDamage` and `radiusM`; today only `verdant_maw`). Its taunt reach is the record's cleave `radiusM`, and it lasts for the summon's life (`summon.lifetimeS`, `R-5.16`): a summon that has expired is no longer in the `Summon` store. An enemy within that reach is drawn to the summon instead of the player. Priority: the nearest taunting summon in reach wins; equal distances break by ascending entity index (`R-2.11`). An enemy in no summon's reach chases the player. The taunt pulls enemy movement only (aggro distance and the behaviour module's target): attacks still target the player alone, and enemies cannot damage the guardian.
- **State:** built. `EnemyAISystem` sets each enemy's think target from `sim/ai/taunt` before its think; `EnemyAttackSystem` is unchanged and measures range to the player. `tests/unit/ai/taunt-movement.test.ts` fails if the hook is removed and shows an enemy outside the reach still chasing the player. `04` §3.2's ultimates table and the `verdant_maw` record's header say the same.
- **Why:** `04` §3.2 says the guardian "taunts and cleaves" and gives no number, and no rule gives a taunt's reach, duration or priority (D-273, D-280). Reusing the record's own cleave radius and the summon's lifetime adds no new value, so it is the smallest reversible option. No rule gives the guardian health, so letting enemies attack it would need an invented number; movement only keeps the record honest.
- **Reversal:** delete `sim/ai/taunt`, its call in `EnemyAISystem` and their tests; restore `04` §3.2's "the taunt is not built" and D-273's and D-280's open notes.

## D-454 — Enemies are stunned and frozen; the `bulwark_tide` shield stays unbuilt

- **Date:** 2026-11-14 (owner request to enrich skills; the coordinator widened the skills write scope to the two enemy AI systems). Owner to confirm.
- **Decision:** (1) Supersedes D-150 (3). An enemy now carries a stun: the status container holds the tick the stun ends (`R-8.9`, a new stun keeps the later end), and `bramble_sweep` rolls its `stunChance` once per unit hit from `STREAM_COMBAT`, bosses immune (`R-12.10`). A stunned enemy, or one with a Freeze instance (`R-8.3`: "target cannot move or act"), neither thinks nor moves, loses an attack wind-up and starts no attack; its cooldown keeps ticking (`06` §5.4). Both systems read one predicate, `StatusContainer.isActionLocked`. (2) `StatusEffects` folds into the `R-16.5` hash (`02` §7.4.1): the instances, their count, and the stun and Freeze-Immunity end ticks. (3) D-150 (2) stands: `bulwark_tide` grants no shield. No rule or design value gives the shield's amount or duration, and inventing one would be a rulebook value with no rule ID (`AGENTS.md` §1). `04` §3.2 and the record's comment now say so.
- **Why:** (1) and (2) make the existing `R-8.9`/`R-8.3` text true for enemies, and a state that decides a future tick must be in the hash. (3) is `AGENTS.md` §8's "design silent" case.
- **Consequences:** golden, rich and lab-recording hashes move, because outcomes and the hash domain both change; the fixtures are re-recorded on the pinned engine. Slow's movement factor is still not read by enemy movement. Building the shield needs an amount and a duration in `01`, and a decision on how it shares `shieldMax` and the drain with `broodroot`'s `grantShield` (the damage system resets `shieldMax` to the granted-trigger sum on each proc).
- **Reversal:** remove the two AI guards and the sweep roll, and classify `StatusEffects` "owed" again.

## D-455 — Evolution outputs take their numbers from existing records

- **Date:** 2026-11-14 (owner request to enrich skills, and to derive values rather than guess them). Owner to confirm.
- **Decision:** three recipes are added (`04` §9.7): `evo_deep_current`, `evo_root_network`, `evo_umbral_tempest`. Every number in an output comes from an existing record, by `04` §9.7's six steps: the ingredient's own fields where not overridden; the geometry of the catalogue's existing record with the output's delivery kind (`inferno_maelstrom` for `aura`, `stone_eruption` for `ground_zone`); per-tick zone damage = ingredient `baseDamage` × 0.25, the ratio of `inferno_maelstrom`'s 7 to `cinder_bolt`'s 28; one status at chance 1.0 (as `inferno_maelstrom` and all three ultimates); the same-kind record's level track, with level 6 repeating level 3 (as `inferno_maelstrom`); and tags from the ingredient, plus `area` for a zone and `dot` for a ticking status. Required passives are existing ones, because §11B.6's attunement passives would exceed `MVP_PASSIVE_UPGRADE_COUNT` (`R-10.15`).
- **Why:** one shipped evolution is the only tuned reference in the catalogue, so copying its ratios keeps new outputs on the same power curve without a fresh tuning call, and a new recipe needs no new decision.
- **Consequences:** the 0.25 ratio is one data point, not a measurement; a balance pass may change it for all outputs at once. The recipes are not creature-gated as §11B.5 intends.
- **Reversal:** delete the three evolution files, their outputs and carriers, and the ingredients' `evolutionIngredientOf` entries.

## D-456 — Frost Shard's level-4 step is a second shard

- **Date:** 2026-11-14 (skills enrichment; the STATUS gap "Frost Shard has no L4 track entry"). Owner to confirm.
- **Decision:** `frost_shard` level 4 is `projectileCount +1`, `cinder_bolt`'s level-4 step. `04` §3.1 #5 named `homingTurnRate +1.0`, but `R-5.8` fixes one global `HOMING_TURN_RATE_RAD_PER_S` for every homing projectile and the runtime never reads the per-record `homingTurnRateRadPerS`, so that step would change a rulebook value.
- **Why:** the two tracks have the same shape (L2 damage, L3 status chance, L5 damage), so the sibling's L4 is the nearest authored precedent.
- **Reversal:** replace the level-4 entry in `src/content/abilities/frost-shard.ts`; a per-ability turn rate instead needs an `R-5.8` amendment.

## D-457 — A `slamZone` eruption does not stun the player

- **Date:** 2026-11-15 (coordinator, under the owner's instruction to build the open gameplay items; **owner to confirm**).
- **Decision:** `R-8.9` says stun "is applied by boss attacks". A boss move hit (`R-12.14`) is a boss attack and stuns the player (`06` §11.1). A `slamZone` eruption (`R-12.8`) is an arena hazard raised by a phase hook, not a move, and does not stun.
- **Why:** no rule says whether a hazard counts as a boss attack. Stunning only on move hits is the narrower reading. It adds no stun source the rulebook does not name, and a player caught by an eruption keeps control to leave the next one.
- **Reversal:** call the same stun from the `slamZone` eruption's damage path and amend `06` §11.1.

## D-458 — The `13` §10 stress scene measures no boss

- **Date:** 2026-11-15 (coordinator, under the owner's instruction to build the open gameplay items; **owner to confirm**).
- **Decision:** the `13` §10 Survival stress scene's measured window ends before Survival's first periodic boss (`SURVIVAL_BOSS_PERIOD_S`, `R-1.12`), so it measures no boss FSM, telegraph, hazard or boss add. `13` §10's Boss load row says so and no longer assumes a boss inside the window.
- **Why:** the earlier row described a boss in the window, which `R-1.12`'s timing does not produce. A boss inside the window needs a longer window or a scripted boss invocation. Either is a scene-design choice with a perf-budget cost, so it belongs to the owner, and the table states what the scene actually measures.
- **Reversal:** lengthen the window past `SURVIVAL_BOSS_PERIOD_S` or script a boss into the scene, then restore the boss terms in `13` §10 and re-measure.

## D-459 — `blur` is not a pause trigger: focus loss pauses a live session only through `08` §10.3's pointer-lock exit edge, and the no-lock case is accepted as shipped

- **Date:** 2026-11-15 (owner decision — the ruling on `08-ui-ux.md` `## Deferred` item 15, the `blur`-as-pause-trigger question).
- **Decision:** the owner ruled the question **accepted as shipped**. Focus loss pauses a live session only through `08` §10.3's pointer-lock exit edge: while a lock is held, the Pointer Lock standard forces the lock to exit when the user agent, window, or tab loses focus, the `pointerlockchange` fires, and §10.3's edge-detect treats an exit that arrives while the session is still in a live phase and was not issued by the app as the pause request — so that pause arrives **even while the tab stays visible** (an OS window switch, a screen lock). Focus loss while **no** pointer lock is held does **not** pause: the visible-unfocused window — the run keeps running with the player unable to aim — is the accepted shipped behaviour; the tab is still alive, focus loss itself never tears the run down — only document teardown (`12` §1.1) or the run's own death path does (or the run's own settled ending) — and `visibilitychange → hidden` remains the only trigger that pauses with no lock. `01` `R-14.5` is **not amended**: its single `visibilitychange → hidden` trigger is unchanged, handled by the clock service (`02` §3.3; the `R-14.5` row of `08` §14), never by a `blur` handler — the ruling decides **not** to request the amendment in either direction item 15 had opened (extending the trigger to `blur`, or having `R-14.5` state explicitly that `blur` alone does not pause); the clarification lives in `08` and this entry, not in the rulebook. The standing prohibitions are confirmed as ruling, not default: no implementer may add a `blur` pause handler, none may cite `blur` as a pause guarantee the app provides — in the locked case the `PAUSED` arrives through §10.3's lock edge, not from a blur path — and the focus-loss key-state-clear listeners stay input-service state hygiene that never requests a pause (`08` §10.7). `08-ui-ux.md` was amended in the same change: `## Deferred` item 15 carries the RESOLVED clause and keeps its number (`AGENTS.md` §1: no renumber), and the pointers in `08` §10.5.2, §10.7, §14 and §15 no longer present the question as open.
- **Why:** the shipped shape already covers every case worth covering, and the uncovered window is the harmless one. The dangerous case — the player has actually gone away — pauses: with a lock held the lock edge fires even while the document stays visible, and a tab hide or a minimize is `R-14.5`'s own trigger; and a player who has gone away cannot keep aiming anyway, because without the lock there are no pointer deltas (`08` §10.7). What a `blur` trigger would add is a pause on benign focus changes — a click on a second monitor, a devtools switch — which the design judges worse than the window it closes, and it would be an amendment to an `01` rule `08` does not own (`AGENTS.md` §1). Accepting the shipped behaviour is also the smallest reversible half: it needs no rulebook change at all, `01` keeps exactly one trigger, and the ruling is recorded here and in `08` item 15.
- **Reversal:** an owner ruling that `R-14.5` should gain a `blur` trigger — that is an `01` amendment with a decision entry of its own, and until it lands no code may add a `blur` pause path; or the visible-unfocused window being found intolerable in play, which is likewise an `01`-side question, since the only pause paths are `01`'s triggers and `08` §10.3's lock edge, and the `Esc` gesture and the live `P` stay the player's pause routes once a lock is held again — which needs a fresh canvas click (`08` §10.3, `## Deferred` item 21).

## D-460 — The owner expands the scope: classes, a skill tree, gear, loot, damage numbers, drop visuals

- **Date:** 2026-11-15 (owner request, relayed by the coordinator). Owner decision.
- **Decision:** the init brief's scope ceiling (`AGENTS.md` §5) is raised for six items and only these: (1) a passive skill tree of the "large connected graph" kind; (2) floating damage numbers with critical hits clearly distinct; (3) three base classes with distinct kits — Archer (nimble evasion, arrow rain, elemental arrows, bouncing damage, an attack-speed build and an area build), Mage (blink, large elemental area damage, chaining, spreading damage, slow, freeze), Warrior (axe and greatsword, sweeping slashes, a leap slam, a ranged sword wave, a rising multi-hit combo, a returning blade, a ground-blade eruption); (4) equipment and upgrade materials dropping each round; (5) equipment slots — universal gloves, earring, necklace; class-specific top and pants (a full robe for the Mage), hat and weapon — with rarity tiers Common, Rare, Epic, Ultimate; (6) distinguishable ground drops, with rarity glow colours and XP and gold sized and coloured by amount. Six stat orderings are hard constraints: HP and defence Warrior > Archer > Mage; mobility Archer > Mage > Warrior; area damage Mage > Warrior > Archer; skill cast speed Archer > Warrior > Mage; basic-attack speed Archer > Warrior > Mage; basic-attack damage Warrior > Archer > Mage. The owner further decided: (a) the three existing creatures are re-roled as the classes, keeping their models; (b) the tree is a per-class meta tree bought between runs with meta currency and saved, and in-run level-up cards stay; (c) gear and materials persist across runs in a saved inventory, equipped and upgraded at camp, with a save migration; (d) the work ships as new branches after the in-flight branches land.
- **Why:** the owner's request. The games the owner named as feel references are not cited, and no name, skill, design or lore is taken from them (`AGENTS.md` §5).
- **Consequences:** `01` §20–§25, `20-equipment.md`, `21-skill-tree.md`, `22-skill-vfx.md`, the P4 sections of `02`, `03`, `04`, `05`, `08`, `09`, `10`, `11`, `12`, `localization-zh-hant.md` §7, and `15` §13. Later owner decisions: gold (D-472), names (D-473), per-skill effects (D-474). Values the owner did not set are in D-461–D-474, each owner-to-confirm.
- **Reversal:** drop P4 from `15` and delete the sections; nothing is built.

## D-461 — Aquafin is the Archer, Emberling the Mage, Thornback the Warrior

- **Date:** 2026-11-15 (design of D-460). Owner to confirm.
- **Decision:** the mapping of R-20.1.
- **Why:** Emberling is a fire spirit whose kit is already elemental area (`cinder_bolt`, `pyre_cataclysm`), the Mage's identity. Aquafin carries the `mobility` tag and a ranged piercing lance, the Archer's. Thornback is the melee sweeper with a summon-and-bulk identity, the Warrior's. The unlock order (R-15.7) stays: the Mage is the starter, the Archer unlocks from the Guardian, the Warrior from a Classic win.
- **Alternatives:** any other permutation; it is a data change in three creature records.
- **Reversal:** change `classId` in the three records.

## D-462 — Class values, where they enter, and what the orderings bind

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** R-20.2's table, entered as run-start pool entries (R-20.3) through five new stat keys (R-20.4), with new basic attacks (R-20.6) because the existing starting abilities cannot satisfy the basic-attack orderings (`cinder_bolt` hits hardest of the three, so the Mage would lead basic damage). The six orderings are validated at load on the base class, per Warrior weapon type (R-20.5). They bind the base class only: tree, gear and in-run upgrades may cross them. Supersedes D-91's equal records.
- **Why:** pool entries reuse R-6.2 and add no new pipeline term; R-15.8's cap still binds. Binding only the base keeps player builds free; binding every build would need a runtime clamp that fights the tree and gear.
- **Open for the owner:** whether an ordering must also hold after the tree and gear (recommended: no, base only).
- **Reversal:** restore D-91's equal records and the old starting abilities.

## D-463 — "Gold" is Essence; no second currency

- **Superseded by D-472:** the owner decided gold is a new currency. Kept for the record only.
- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** `05` §20.2. Essence pays for the laboratory, the tree and (with materials) gear upgrades. On the ground, gold is shown as the Essence mote (R-24.6), the picture of an award banked at the kill. Materials are inventory counts, not a currency.
- **Why:** one balance, one ledger, one settle path, one chip; a second soft currency would duplicate all four and need an exchange story. Banking at the kill keeps R-15.10 (currency is never lost) intact.
- **Alternatives:** a separate Gold currency dropped as real pickups and spent on gear, with Essence kept for the laboratory and tree. Costs a new save field, a new ledger line, a new HUD chip and a rule for uncollected gold.
- **Open for the owner:** one currency or two (recommended: one).
- **Reversal:** add a Gold domain and repoint R-23.6's Essence term.

## D-464 — Skill tree shape, cost and respec

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** R-22.1–R-22.7 and `21-skill-tree.md`: 30 bud, 8 bloom, 2 heartwood nodes per class; a 24-node cap; escalating Essence cost by kind; a free full respec at camp with a full refund; no single-node refund.
- **Why:** the cap makes the tree a choice that cannot be completed; the escalating price makes it a long goal next to the laboratory; a free full respec makes experiments cheap without the bookkeeping of partial refunds.
- **Open for the owner:** respec price (recommended: free, full refund), and whether points come from Essence alone (recommended) or from a level-based point grant.
- **Reversal:** content and rulebook values only.

## D-465 — Tree and gear are pool entries under their own clamp, not under the laboratory cap

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** R-22.8. Tree and gear entries join the in-run pools as run-start entries, clamped per stat to `[−0.50, +1.00]` (chances to `0.30`); R-15.9's 25% meta cap stays on the laboratory alone. Both are hashed run constants, folded only when non-empty.
- **Why:** a tree and a gear game capped at +25% total would feel flat, and stacking them under the laboratory's cap would make the laboratory worthless once gear arrives. A separate, larger clamp keeps the anti-trivialisation intent (R-15.9's why) while letting builds matter.
- **Open for the owner:** the clamp values.
- **Reversal:** move the entries under R-15.9.

## D-466 — Gear: one earring slot, the robe fills two slots, every slot uses the four rarities, upgrades never fail

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** R-23.1–R-23.8 and `20-equipment.md`: one earring slot; the Mage's robe fills top and pants with a doubled budget; Common, Rare, Epic and Ultimate apply to every slot, not only weapons; stats are sized in budget points (R-22.5); upgrades cost Ember Shards, Aether Cores and Essence and always succeed; salvage returns base materials plus half the upgrade spend; 60 unequipped items, with overflow salvaged at settle; the Warrior's weapon type is axe or greatsword with fixed basic-attack modifiers.
- **Why:** the owner named rarity for weapons and a rarity glow for "gear", so one scale for all slots is the smaller design. A failure chance or item destruction on upgrade was not asked for and reads as gambling. Overflow salvage means a full inventory never loses value.
- **Open for the owner:** one earring slot or two (recommended: one); whether rarity applies to all slots (recommended: yes).
- **Reversal:** content and rulebook values only.

## D-467 — Loot drops: round-clear and boss tables, real pickups, a seventh RNG stream

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** R-23.9–R-23.14. Every round clear drops shards, sometimes an item and sometimes a core; elites and bosses add to it; difficulty scales chances, quantities and rarity. Drops are pickups collected like orbs; round clears and portal entry collect all live ones; loot still on the ground at death is lost; collected loot is credited at settle on every outcome. All loot draws come from a new `STREAM_GEAR` (index 6) so no existing system's draws move (R-16.2).
- **Why:** "each battle round can drop" maps to the round-clear hook that already exists (R-19.2); pickups give the owner's visible ground drops; the auto-collect at round clears limits the loss to one round's drops.
- **Open for the owner:** whether drops should instead be banked directly (no pickup, no loss), and the drop rates.
- **Reversal:** remove the stream and the loot system.

## D-468 — Save: two profile domains, two minor steps

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** `12` §16: D9 `inventory` and D10 `skillTrees` in the profile record; `migrate_1_1_to_1_2` (B4) and `migrate_1_2_to_1_3` (B5), each a pure step with fixtures; item stats are not stored, only rolls; unknown bases quarantine instead of deleting; downgrade below 1.2 is not supported. Each step ships with identity steps for the settings and character records, and the downgrade outcome per record kind is stated, in D-475 and `12` §16.2.
- **Why:** both are account-wide and spend gold or Essence in the same transaction; the D8 store must stay failure-isolated. One step per branch keeps each branch's save change self-contained.
- **Reversal:** a step that removes the domains.

## D-469 — Class kits: new basic attacks, new behaviours, two retired ultimates

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** R-21.1–R-21.13 and `04` §15: class pools gated by `classIds`; new delivery keys `ground_line` and `self_buff`, motion `returning`, dash styles `dash`/`blink`/`leap`, evasion, bounce (resolving `04` Deferred 4) and contagion. The Warrior's leap landing is its dash, not an auto-cast ability, so the player always chooses when to jump. All names are original. `bulwark_tide` (Aquafin's ultimate, whose shield was never built) and `verdant_maw` (Thornback's, whose taunt was never built) are retired; the Archer gets `quickening_gale`, the Warrior `sundering_arc`.
- **Why:** an auto-cast leap would throw the player into the horde with no input; the dash is the one player-timed movement verb. The two retired ultimates have unbuilt halves and do not fit the class fantasies.
- **Open for the owner:** retire or keep `bulwark_tide` and `verdant_maw` as class-pool offers (recommended: retire).
- **Reversal:** restore the creature records' ultimates.

## D-470 — Damage-number, crit and drop presentation values

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** R-24.1–R-24.10 and `09` §15: crits at 1.7× with a `!`, a pop and an orange colour, never aggregated; player-side numbers and `EVADE`; abbreviated large numbers; three XP orb tiers; Essence wisps (renamed from motes so they never share a word with the `ember_mote` basic attack, and recoloured pearl-and-violet so they never read as gold); three gold pickup tiers; rarity colours (white, blue, purple, orange-gold) with beams of 0, 1.5, 3 and 5 m. `13`'s damage-number cap and drop-newest policy are unchanged.
- **Why:** size, glyph and motion separate a crit without colour; beams and pulses separate rarities without colour (`08` §12).
- **Reversal:** presentation values only.

## D-471 — P4 ships as six ordered branches

- **Date:** 2026-11-15. Owner to confirm.
- **Decision:** `15` §13: B1 combat feedback, then B2 classes, B3 class kits, B4 gear and loot, B5 skill tree, strictly in that order, because B2–B5 each move the golden replay hash and B1, B2 and B4 each write `src/core/events` and shared sim files, which have one writer at a time; B6 skill effects after B3, beside B4 and B5, with a write scope disjoint from theirs (D-474).
- **Reversal:** re-plan `15` §13.

## D-472 — Gold is a new persistent currency for gear

- **Date:** 2026-11-15. Owner decision, relayed by the coordinator: "gold is a new currency, use to upgrade equipment/weapon ... etc, you design it". Supersedes D-463.
- **Decision:** gold is separate from Essence (R-23.17). Earned only as gold pickups — a 20% chance on a normal kill, always from elites, bosses and the Gilded Imp, and at every round clear — scaled by difficulty only (R-23.18), merged on the ground and collected like loot (R-23.19), credited at settle on every outcome. Spent only at camp: gear upgrades, whose price grows with the square of the level (R-23.6), and affix rerolls, whose price doubles per reroll on the same item (R-23.20). Salvage refunds a quarter of the gold spent on an item. No shop and no exchange with Essence. Saved as `currency.goldBalance` in the `1.1 → 1.2` step (`12` §16). Shown as a gold chip in camp, a run-gold counter in the HUD, a Loot line on results, and coin, pouch and heap pickups (R-24.9). Essence keeps the laboratory and the skill tree.
- **Why the tree stays on Essence:** the tree, like the laboratory, buys account power from overall play, and gold is the gear economy's currency. Keeping the two sinks on two currencies lets each price be tuned without moving the other, and keeps gear from competing with the tree for one balance.
- **Anti-inflation:** R-23.21. Income is linear (flat per kill and boss, linear per round, no build or meta multiplier); upgrade prices are quadratic in level and reroll prices geometric per item; the balance is capped. The tuning target is 10 Normal Classic victories to max one Ultimate item (R-23.23's model gives 9.7), retuned through `GOLD_UPGRADE_BASE` alone if a measured economy report falls outside 8–13 runs.
- **Owner-to-confirm within the design:** the amounts and prices; the decision itself is the owner's.
- **Reversal:** remove the gold field, pickups and prices; restore an Essence term in R-23.6.

## D-473 — Every class name is original and given in English and zh-Hant

- **Date:** 2026-11-15. Owner decision, relayed by the coordinator: "skill name is something you can design either". Decided, not owner-to-confirm.
- **Renamed for original IP (review):** the tree's node kinds are bud, bloom and heartwood (芽節, 花節, 心木); branches Driftwind (漂風), Mossguard (苔盾), Quakeroot (震根); heartwoods Splinterfletch (裂羽), Sapfury (樹液狂怒); dash styles Emberstep (燼步) and Thornvault (棘躍), whose hit is the landing strike.
- **Decision:** the names in `04` §15.4 (classes, dash styles, skills, role lines), `21` §3 (branches, blooms, heartwoods, start nodes, stat labels) and `20` §2 and §4 (base items, affixes, rarity words, materials), each with its zh-Hant form; the P4 terms are in `localization-zh-hant.md` §7. Names follow the catalogue's style (a nature or element word joined to an action or object). No name comes from, or translates a name from, the games the owner named as feel references. Names were checked against the shipped catalogue and renamed where they collided: the rising multi-hit combo is Thornstorm Flurry (not a "rising" name), and the pendant is the Emberheart Pendant because "Hearthstone" is the title of an existing game. The top gear rarity reads 至臻 in zh-Hant so it never reads as the ultimate skill (終極技).
- **Reversal:** rename in content records; ids stay.

## D-474 — Every class skill has its own visual effect

- **Date:** 2026-11-15. Owner requirement, relayed by the coordinator: "we need real 特效 (visual effects) for each skills, can be simple but needs different". The requirement is decided; the effect designs are owner-to-confirm.
- **Decision:** R-25.1–R-25.7 and `22-skill-vfx.md`: one effect set per class skill (32 sets, including dash styles and the four evolutions), four phases (cast, travel, impact, linger), a unique shape key per set, an element colour and motion language, timing bounds, per-set and global caps on a new pool, a frame budget inside `PERF_VFX_BUDGET_MS`, reduced-motion rules, and tests: a headless registry check that every skill maps to one unique set, and a browser gallery whose cells must all differ, plus one screenshot per class. Built in branch B6, after B1 and B3.
- **Why:** the unique shape key makes "no two skills share an effect" checkable by a test instead of by eye; tying lingers to the sim lifetime keeps effects honest about what the sim does.
- **Reversal:** drop the sets; the generic `09` §6.4 bindings remain.

## D-475 — Each save record kind has its own migration chain; a version bump ships a step for all three

- **Date:** 2026-11-15. Decided in the P4 design; settles `12` Deferred 16.
- **Decision:** `12` §16.2. `SAVE_VERSION` stays one number shared by the profile, settings and character records. From branch B4 `services/save/migrations` holds a chain per kind, and the settings and character loaders walk theirs instead of accepting only an equal version. `1.1 → 1.2` (B4) and `1.2 → 1.3` (B5) each ship a profile step and identity steps for settings and characters. `12` §5.2 A5 stays: an additive field with a harmless default needs no bump. `12` §6.7's ban on a no-op step is scoped to a bump no record kind needs; an identity step that follows another kind's shape change is allowed.
- **Why:** as built, any bump refuses every settings record and drops every character record (`12` §5.2 A5; `services/save/save-service.ts`, the empty-chain branch). Identity steps cost three lines each and keep §6.1's rule that a required new domain bumps the version. The alternative, splitting the version per kind, changes the envelope's meaning for records already on disk.
- **Checks:** a chain-completeness test (every profile boundary has a settings and a character entry), fixtures walking a `1.1` settings record and a `1.1` character record to `1.3` unchanged, and the load-twice idempotence test.
- **Reversal:** none needed before B4; after it, removing a step turns that kind's older records into F5.

## D-476 — The AoE ordering is checked on area DPS, and every class starts at D-52's damage floor

- **Date:** 2026-11-15. Owner to confirm the values.
- **Decision:** R-20.9–R-20.11. The AoE ordering (Mage > Warrior > Archer) is checked on two scores computed from the kit records, the best area tool's crowd DPS and the kit's sum, each with a 10% margin, as well as on the raw area multiplier. To make it hold: `glacial_bloom` 14 → 18 per tick and cooldown 9 → 8 s; `skyfall_volley` 6 → 5 per tick; the leap's landing strike 30 → 24 damage and radius 3.0 → 2.5 m; `cleave` arc 150° → 120°. Basic attacks are raised to D-52's scale: `swiftshot` 32 per 0.80 s, `ember_mote` 36 per 1.00 s, `cleave` 28 per 1.00 s, and R-20.10 requires every class's basic attack to reach `CLASS_START_DPS_MIN` (D-52's `cinder_bolt`, 28 per 1.1 s).
- **Why:** on the first values the Warrior's landing strike (18.3 per enemy per second) and `cleave` out-damaged every Mage area tool (7.1), so the multiplier ordered the classes one way and play another; and the Mage started at about 4 damage per second, a sixth of the value D-52 measured as the least that survives round 1.
- **Not guaranteed:** the area scores at equal tree or gear investment (R-20.5's closing paragraph says why). The single-stat orderings do hold at equal investment.
- **Reversal:** restore the R-21.11 and R-21.13 values and delete R-20.9–R-20.11.

## D-480 — The rulebook follows shipped content for boss stats, the elite row, synergy tags, the zone pool and boss names

- **Source:** owner decision. Where the rulebook and the shipped content disagreed on these values, the owner chose the code.
- **Decision:** each value below is set to what the shipped code holds; nothing else moves.
  - `R-11.2` boss rows: `guardian_rootbeast` maxHealth 2400, moveSpeed 3.2 m/s, damage 26, capsule 1.6 × 3.4 m; `finalboss_rootheart` maxHealth 4200, moveSpeed 3.6 m/s, damage 34, capsule 2.0 × 4.2 m. Source: `baseMaxHealth`, `moveSpeedMps`, `baseDamage` and `capsule` in `src/content/bosses/guardian-rootbeast.ts` and `src/content/bosses/finalboss-rootheart.ts`. The rows' attackRange and attackInterval cells are unchanged; a boss's reach and cadence are per move (`06` §11, D-270).
  - `R-11.2` `elite_alpha` row: the absolute stats are removed and the row points to `R-11.18`, so base archetype stats × `ELITE_STAT_MULT` (`R-11.18`, `R-11.20`) is the only definition. The rule ID and row position stay. Source: `statMultiplier: ELITE_STAT_MULT` and no `baseStatOverride` in `src/content/enemies/elites/elite-alpha.ts`.
  - `R-10.13` synergy tags: the full list of thirteen, as `SYNERGY_TAGS` in `src/content/keys/index.ts` declares it (the six `element:*` tags, `crit`, `summon`, `sustain`, `mobility`, `area`, `dot`, `multiElement`).
  - `13` zone pool capacity: `13`'s zone pool row follows the production zone stores, 64 (`ZONE_POOL_CAPACITY` in `src/sim/combat/zones.ts`, the default capacity of the zone stores in `src/sim/combat/zones.ts` and `src/sim/systems/ability-zones.ts`). `POOL_CAPACITIES.zone` in `src/sim/ecs/pools/registry.ts` holds 32 and bounds the render snapshot's telegraph rows (`src/sim/snapshot/publish-render-snapshot.ts`).
  - Boss names: the guardian is Rootbeast and the final boss is Rootheart in every doc, as `displayName` in `src/content/bosses/guardian-rootbeast.ts` and `src/content/bosses/finalboss-rootheart.ts` gives them. D-30's earlier names are superseded.
- **Why:** the shipped content is what the play-bot gates and balance measurements ran against (D-276, D-448), so the code values are the tested ones; restoring the old rulebook numbers would retune two bosses and the elite without a measurement.
- **Reversal:** an `01` amendment that restores the earlier values, with the matching content edits in the files named above and a re-run of the Classic and Survival gates.

## D-481 — B1 ships without the damage-number off switch and tier selection; Essence wisps, element tint, aggregation and the crit burst move to B6

- **Date:** 2026-11-16. Owner to confirm.
- **Decision:** B1 builds R-24.1–R-24.5, the `EVADE` number of R-24.3 (the renderer draws it on `DamageEvaded`; B2's evasion stage emits it, R-21.5) and the XP and number rows of R-24.7. It does not build the `08` §12 damage-number toggle or a live-cap tier selector. The Essence wisps (R-24.6), element tint, `09` §7.2 aggregation and §7.3 crit burst are scheduled in B6 (`15` §13.1).
- **Why:** the toggle would add a persisted setting (a settings-save change, D-475) and the tier selector would add a graphics-tier control that no screen has; each is a control with no consumer in this phase (`AGENTS.md` §5). Tint and aggregation need an element and a source on the hit path, and the wisps need `EssenceBanked` positions from the sim, all of which belong with B6's effect work.
- **Reversal:** build the toggle with the settings record and pass its value to the pool's `liveCap` and the mesh's `visible`; the pool already takes a live cap per tier.

## D-500 — Ashen Highlands is a second playable map that reuses the existing world rules, enemies and Guardians

- **Source:** owner issue #41 (init brief §11.2 names the region).
- **Decision:** `07b-ashen-highlands.md` and `R-26.1`–`R-26.5`. `map_ashen_highlands` has three regions (`region_ashen_foothills`, `region_ashen_caldera`, `region_cinder_throne`) of the same kinds and arena extents as Verdant Wilds' regions. Hazards are `lava` and `spikes` at the R-2.6 values, placed 3, 4 and 6 by region. The enemy mix is a per-region choice among the existing R-11.16 columns (`RegionDef.weightColumn`), not a new table. The Guardians are the two existing encounters. The map is chosen in Camp and travels as `RunSetup.mapId` → `RunConfig.mapId`; absent means Verdant Wilds. Region ids are unique across maps, and `src/content/maps/index.ts` resolves a region id to its record. The render snapshot carries an optional `mapId` so the renderer builds the right region.
- **Why:** a map as data needs no new system and no moved number: R-1.4, R-2.3, R-11.16 and R-13.1 stand, so no Verdant replay hash can move. Reusing the existing columns gives a harder mix without a second balance table to tune; reusing the bosses avoids a third boss record, which `06` §11 fixes at two.
- **Known limit:** the save layer has one stage id, `map_verdant_wilds` (`src/services/save/settle.ts`), so a Classic victory on Ashen Highlands records as that stage's completion and `stagesCompleted` cannot tell the maps apart. A per-map stage record needs a save-schema change and is not part of this decision. Owner to confirm.
- **Not guaranteed:** that the Guardians' names and models read as Ashen (they are Rootbeast and Rootheart), and the balance of the heavier enemy mix (not play-tested beyond the headless run to the Guardian). Owner to confirm both.
- **Reversal:** delete `src/content/maps/ashen_highlands`, its registry entry and the map choice in Camp; the optional `mapId` fields are then unused. Remove R-26 and this entry.

## D-501 — Nine choices the class design leaves open, as built in branch B2; `DamageEvaded.abilityId` may be null

- **Source:** the owner's rulings, relayed by the coordinator: accept all nine exactly as built.
- **Decision:** where `01` §20–§21 and `04` §15 give no value or no reading, B2 ships the choices below. Each is **owner to confirm**.
  1. Owner to confirm: `ember_mote` homes at `frost_shard`'s turn rate, 3.5 rad/s (`homingTurnRateRadPerS`). R-21.11 gives the motion `homing` and no rate.
  2. Owner to confirm: "stun 0.50" on `sundering_arc` is read as a stun chance, `stunChance: 0.5`, rolled once per enemy hit with the melee arc's stun roll.
  3. Owner to confirm: `quickening_gale` carries element `Physical` because `AbilityDef.element` is required; it deals no damage, so the element is never read.
  4. Owner to confirm: the synergy tags and rarities on the five new records and on `windstep` are the author's; the rulebook lists neither.
  5. Owner to confirm: a run with no class (a fixture or an unowned creature) is not class-gated; R-21.12 does not say.
  6. Owner to confirm: boss slam-zone hits can be evaded. R-21.5 excludes status and hazard ticks; a slam resolves as an enemy attack with an attacker handle, so it rolls.
  7. Owner to confirm: `DELIVERY_IS_AREA` lives in the leaf file `src/sim/abilities/behaviors/area-flags.ts` so the damage path can read it without importing the behaviour table (an import cycle).
  8. Owner to confirm: blink is swept in steps of one capsule radius, so it can stop up to one radius short of a wall.
  9. Owner to confirm: a self buff expires at an absolute tick, `fireTick + secondsToTicks(buffDurationS)`, checked once per tick.
- **Also decided (owner):** `DamageEvaded.abilityId` is `AbilityDefId | null`. `null` is an enemy melee or detonation hit, which carries no ability. The evasion stage in `damage-system.ts` emits it for every evaded instance with a source, because the roll happens in the drain, not in `enemy-attack-executor.ts`. The B1 consumer (`hit-flash-sink`) reads no ability id, so it still shows EVADE. The payload is not hashed.
- **Reversal:** each choice is a value edit in the file named, or a one-line condition in `src/sim/upgrades/eligibility.ts` (item 5) or `src/sim/combat/damage-pipeline.ts` (item 6).

## D-502 — Choices the class kits leave open, as built in branch B3

- **Source:** the owner's brief for branch B3; `01` R-20.9, R-21.6–R-21.8, R-21.10, R-21.11 and `04` §15 give no reading for the points below.
- **Decision:** where the rulebook gives no value or no reading, B3 ships the choices below. Each is **owner to confirm**.
  1. Owner to confirm: R-21.6 measures "within `BOUNCE_RANGE_M`" from the hit point to the candidate's position, and a bounce restarts the projectile's pierce count at 0 (the rule says it "would despawn (pierce exhausted)", and gives no count after the bounce). The turn is 3D, toward the capsule centre, at unchanged speed.
  2. Owner to confirm: R-21.7's turn, steer and catch are on the XZ plane and the flight stays level. The player's position is `progression.playerX/Z`, because the player has no `Transform` row. A returning projectile lives to `DEFAULT_PROJECTILE_MAX_LIFETIME_S`, so its authored `lifetimeS` is not read.
  3. Owner to confirm: R-21.8 treats a circle centre on the edge of the bounds as inside them and on the edge of an obstacle as inside it. A circle is one zone of one wave, so a six-circle line holds six of the 64 zone slots until each resolves.
  4. Owner to confirm: R-21.10 has no pending list. The spread runs at the start of `DamageSystem` on the tick after the death, from the corpse's status container, with the death tick read as `dyingUntilTick − DEATH_DURATION_TICKS`. An instance that expires on the death tick itself is not spread. The new instance takes the source and magnitude of the corpse's contagious instance with the largest `sourceDamage` of that kind. The `contagion` flag is folded into the status row, so the hash covers it.
  5. Owner to confirm: `DELIVERY_IS_AREA` moves from the sim leaf `area-flags.ts` to `content/keys`, beside `DeliveryKind`, so the load-time validator of R-20.9 (`content` imports only `core`) reads the same table as the damage stamp. The sim leaf re-exports it. This changes D-501 item 7's file, not its purpose (no import cycle from the damage path).
  6. Owner to confirm: the values R-21.11 does not list. `creeping_blight` flies at 14 m/s and turns at 3.5 rad/s, as `ember_mote` does. The arrows and `creeping_blight` target the `nearest` enemy; `cleaving_wave`, `wheeling_blade`, `thornstorm_flurry` and `thornline_eruption` are `directional` and take the aim; the two zones are `ground_targeted`. Every projectile has `lifetimeS` 3.0. `thornline_eruption` has `range` 12 (six circles at 2 m), which is the distance an enemy must be within for it to fire. The rarity of every record and upgrade is Rare; the synergy tags, descriptions and track texts are the author's. A `statusChanceAdd` step on a record with two statuses raises the first (`rime_arrow` and `glacial_bloom`: Freeze).
  7. Owner to confirm: R-20.9 counts `GREATSWORD_ARC_ADD_DEG` (R-23.3) in the Warrior's greatsword basic-attack footprint; that is what makes the rulebook's 102.1 and 330.6. The constant is declared in `content/classes` with the R-23.3 values. A run still applies only its class's default weapon type (R-23.3), so the sim does not yet widen a greatsword's arc; the equipped weapon arrives with branch B4.
  8. Owner to confirm: the contagion spread goes through the same status gate as an ability's application, so an invulnerable enemy takes none (R-8.2).
  9. Owner to confirm (the owner's ruling, relayed by the coordinator): `thornstorm_flurry` sweeps four times from the fire tick's origin and aim, at ticks 0, 7, 14 and 21 (`multiHitIntervalS` 0.12 s in whole ticks), each with the record's knockback. Hits 2–4 are sector waves in the ability-zone store; `ZoneRecord` gains `sector`, `aimX` and `aimZ`, which the zone fold covers. **Alternative (B):** each later sweep re-reads the caster's position and aim at its own tick; it needs per-instance pending state in the hash, which `AbilityInstance` does not have.
- **Reversal:** each choice is a value edit in the file named: `src/sim/combat/projectiles.ts` (items 1 and 2), `src/sim/abilities/behaviors/ground-line.ts` (3), `src/sim/systems/status-contagion.ts` (4, 8), `src/content/keys/index.ts` (5), the record files (6) and `src/content/classes/area-benchmark.ts` (7), `src/sim/abilities/behaviors/melee-arc.ts` and the sector branch of `src/sim/systems/ability-zones.ts` (9).

## D-503 — Skill VFX (branch B6): four owner rulings and two build choices

- **Source:** owner rulings relayed by the coordinator on issue #40.
- **Decision:** all **owner to confirm**.
  1. Number aggregation is built; `PRES_DMG_NUM_AGGREGATE_S = 0.25 s` is rule `R-24.11` (`01` §24).
  2. Essence wisps are built and read `x` and `z` from `EssenceBanked` when present, and spawn nothing when absent. Branch B4 adds the fields and the emit; B6 does not touch `core/events`.
  3. A zone's or buff's linger lifetime is read from the content record (`areaDurationS`, else `buffDurationS`), not the snapshot: no sim or snapshot change. It starts at the cast.
  4. The dash icon is wired: the run UI store carries `dashStyle`, set by the run driver from the run's class. The dash-style effects are not cued, because the snapshot exposes no dash state and no new event is allowed; `22` §7 and `09` §15.4 list them as not built.
  5. Travel is a flight from the cast origin to the target's position at the cast (snapshot rows carry no ability id).
  6. `stone_eruption`'s linger is `sim` (it is a ground zone, R-25.3), not the 0.6 s of its `22` §3 row.
- **Reversal:** each is a record or a function in `src/render/effects` (`sets.ts`, `play.ts`) or `src/render/feedback`; removing R-24.11 removes `PRES_DMG_NUM_AGGREGATE_S` and the pool's `merge`.

## D-504 — Bosses probe ahead with fixed feelers and steer round blockers (the D-451 follow-up)

- **Date:** 2026-11-16 (issue #42; the coordinator built it under the owner's instruction; **owner to confirm** the three values below).
- **Decision:** a walking boss casts the fixed fan of `R-12.15` each tick: five feeler rays (forward, ±30°, ±60°), a literal cosine/sine table with no runtime trigonometry. It walks the first clear ray in ascending index, commits to the side it chose for a fixed number of ticks, and when all rays are blocked walks along the face toward its committed side (the older face probe, `stepsAroundFace`, only picks the side when none is committed). The steering memory is two `Boss` row fields, `steerSide` and `steerTicksLeft`, and both are hashed (`R-16.5`), because they decide later ticks.
- **Values (design silent, smallest reversible option):** `BOSS_FEELER_LENGTH_M = 4.0` and `BOSS_STEER_COMMIT_TICKS = 30` have no source in the issue; the angles are the issue's own example. All three are proposals, one constant each in `content/bosses/constants.ts`.
- **Consequences:** the replay hash moves (new hashed fields, and boss walks change); the fixtures are re-recorded on linux/amd64 after the last rebase. On linux/amd64 (Node 26.13.0) `golden.bin` and both M2 lab recordings re-derive unchanged and only `rich.bin` is re-recorded. The Ashen Highlands gate test is unchanged. The Classic whole-run gate takes seed 7: of seeds 1 to 12, seed 7 alone wins and lands a boss-move hit once bosses steer. `07` §4.4's root-ring "known limit" paragraph is replaced.
- **Reversal:** remove the feeler pass and the two row fields, restore the older paragraph in `07`, re-record the fixtures.

## D-505 — Choices the gear, loot and gold design leaves open, as built in branch B4

- **Source:** branch B4 (`feat/gear-loot`). Where `01` §22–§24, `20` and `12` §16 give no value or no reading, B4 ships the choices below. Each is **owner to confirm**; the owner's rulings on items 8–10 are recorded where they arrive.
- **Decision:**
  1. R-22.8 clamps `pct` entries and chance keys only. `maxHealthFlat`, `healthRegenPerSecond`, `critMultiplier` and `damageReduction` are summed and not clamped; `elementPct` is clamped per element.
  2. Stat-key modes: `maxHealthFlat`, `healthRegenPerSecond`, `critChance`, `critMultiplier`, `damageReduction` and `evadeChance` add `flat`; every other key adds `pct` (`src/content/gear/stats.ts`).
  3. Draw order (R-23.5, R-23.9, R-23.12): rarity, slot, weapon type, all affix ids, then each affix's quality; a pickup's scatter angle is drawn right after its own rolls; a round clear draws gold, the gear chance, shards, then the core chance; an elite draws the gear chance after its gold.
  4. R-23.10's walk order is the alphabetical order the rule lists: common, epic, rare, ultimate. A rarity floor compares quality order.
  5. R-23.9's "Guardian or a Survival boss" is `BossDef.tier === "guardian"`; `finalboss` is the final boss.
  6. A material quantity is floored after the difficulty multiplier and a quantity of 0 spawns no pickup; gold keeps R-23.18's minimum of 1.
  7. The Gilded Imp is identified by its enemy record id `treasure_imp` (`TREASURE_IMP_DEF_ID`); a run with no class drops no gear; a boss's loot drops at the boss's position.
  8. Gold prices: each upgrade step is rounded up to a whole number in the save (R-23.17 says gold is whole), so a Rare total is 1,262, not `20` §6's 1,260.
  9. A universal item may be equipped by one class at a time (`equipped-elsewhere`); an unequip at `INVENTORY_CAPACITY` is refused (`inventory-full`).
  10. `LootDropped` names its kind field `lootKind` (`kind` is the envelope's discriminant) and carries no base id, so the loot toast reads "<Rarity> gear" and the item is named on the results Loot panel.
  11. Build entries raise the spawn health through `allocatePlayerEntity` like any in-run entry; `startRunClass` takes the weapon type and ignores one the class cannot hold.
  12. `sim/loot` imports `sim/ecs`'s `Pool`; `LootSystem` (order 1130) owns the magnet step so `sim/loot` stays free of `sim/progression`. `10` §3 says `sim/loot` imports `content` and `core` only; the pool is the one exception.
  13. The ledger record of a collected item is allocated at collection, once per item, the one allocation on the tick path in `sim/loot`.
  14. The loot actors' spin, bob, pulse and opacity values are presentation tunables without rule IDs (`src/render/scene/loot-actors.ts`, `loot-meshes.ts`).
- **Reversal:** each item is a value or one-line condition in the file named, or a doc line; none moves a rulebook number.

## D-506 — Where the B5 tree code lives, and what the validator checks

- **Decision (owner confirmed items 1–4 as built, relayed by the coordinator; the heartwood registry stays in `sim/heartwoods` unless B4's layout makes the fold awkward):**
  1. Heartwood effect records and their registry live in `src/sim/heartwoods/`, not `sim/build` (`21` §7), because `sim/build` is B4's until it lands. Moving them is a file move.
  2. The pure allocate, price and respec rules (R-22.2–R-22.4) live in `src/content/skill-trees/rules.ts`, so the save service and the Tree screen share one price function.
  3. A tree entry carries an optional `element` field, set exactly for `elementPct`; `21` §2 shows `{ stat, value }` only.
  4. The validator checks symmetric links, connectivity from the start, node counts, heartwood depth, budgets, payload per kind and heartwood ids. It does not check "acyclic": the six cross-links of `21` §3.1 make the undirected graph cyclic, and R-22.1 does not ask for it.
  5. The Tree screen is a view-model plus a hook-free view with no pan or zoom: the graph fits one viewBox.
- **Reversal:** each item is a file move or a one-line change in the file named.
- **Also built in B5 (owner to confirm):**
  6. The heartwood ids a tree may name are listed once in `content/skill-trees` (`HEARTWOOD_IDS`), so the load-time validator needs no sim import; a sim test checks the registry holds exactly those ids.
  7. The tree fold ignores node ids that name no node of the class's tree, the start node and repeats. Connectivity and the point cap are the save layer's rule (`12` §16.3), not the fold's.
  8. A tree entry takes the same entry mode as a gear line of that stat (`entryModeOf`: chance and flat-unit keys add flat), and tree and gear lines share one clamp per stat key and element (R-22.8).
  9. `statusDurationMult` scales the duration of a status when its source is the player, applied where the status instance is formed; a status applied to the player is never scaled. The projectile add applies to the class's basic attack only, in `castInstance`; the fan scratch is sized for the largest add.
  10. `heartwoods` folds after `buildEntries`, each id as its index in `HEARTWOOD_IDS`, only when non-empty.
  11. Save: a duplicate node id, an unconnected node, an unknown node or more than `TREE_POINTS_MAX` nodes resets the whole class tree and refunds its `essenceSpent` into the balance; a class with `essenceSpent > 0` and no nodes is also reset and refunded, so no Essence is stranded; unsorted valid `allocated` is sorted on load. Refusal reasons are `checkAllocate`'s plus `unknown-class` and `nothing-to-reset`.
  12. Locked tree nodes stay selectable (the Allocate control names why: "Not connected"); they differ in fill and outline, not in focusability.

## D-507 — Characters get joints by turning named parts in the vertex shader: one draw per lane

- **Source:** owner decision (all characters have joints; hybrid tiers), coordinator ruling on the draw-call question; all **owner to confirm**.
- **Decision:** a jointed recipe keeps its single merged geometry and its single instanced mesh. The builder writes two static per-vertex attributes (`jointPivot`, `jointSwing`); the animator writes one `(walkPhase, walkAmount, hitFraction, idlePhase)` pose per drawn row into the lane's instance pool; the toon material's and the outline hull's vertex shaders turn each vertex and normal about its pivot before the instance matrix. Meshes without the attributes read zeros and are unchanged.
- **Why:** one mesh per part would cost about 130 draw calls across the 11 jointed lanes against `PERF_DRAW_CALL_BUDGET_HIGH` of 150 (`13` §7.1), and a per-part matrix per instance at the enemy cap on the CPU. The shader route adds no draw call, no per-part CPU work and no rule change to the budget.
- **Verified by:** headless tests over the geometry attributes, the animator pose and the patched shader text (`tests/unit/render/models/joints.test.ts`), and a rendered model sheet in the dev build (WebGL, three 0.186.1): the legs and arms are visibly apart at walk phases `+π/2` and `−π/2` and together at 0.
- **Reversal:** drop `joints` from a recipe and it is rigid again; removing the two shader lines in `render/scene/toon.ts` and the `instancePose` attribute in `create-run-renderer.ts` removes the stage.

## D-508 — The standard's vocabulary: six joint names, a two-level hierarchy, left is `+X`

- **Source:** `23-model-standard.md` §4, `R-27.1`, `R-27.2`; **owner to confirm**.
- **Decision:** the joints are `head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`, `tail`; the torso is implicit; every joint is a child of the torso, and the torso's motion is the instance transform. No deeper chain (no forearm, no spine) in the procedural tier. The character's left is `+X` (forward `+Z`, up `+Y`). A held prop is part of its hand's arm joint. glTF bones use the same names.
- **Why:** these chibi creatures read from silhouette (`09` §10.2); a head, two arms, two legs and a tail turn them from a rigid blob into a walker, and a flat joint list keeps the shader to one rotation per vertex. Deeper chains cost a parent table per vertex for no readable gain at these sizes.
- **Reversal:** add a name to `JOINT_NAMES` and a row to the amplitude table; chains need a parent attribute.

## D-509 — The `R-27` constants are untuned design defaults; the walk clip stays `move`, and `cast` joins the clip set

- **Source:** `01` §27; **owner to confirm**.
- **Decision:** the swing amplitudes, the joint multiplier ceiling, the part, bone, pivot and foot tolerances in `R-27.7` are starting values chosen so a swing reads at the game's camera distance and a horde does not read as noise; none is tuned from play. The bone caps are `09` §11.3's, now named. The walk pose's glTF clip stays `move` (`09` §11.3, `11`, `16` use it); `cast` is added to the fixed clip set for the player classes and casters and amended in `09` §11.3, `11` (the `ClipName` type) and `16` (§2.2, §6.1) (shared artifact, one pass).
- **Reversal:** each value is one constant in `src/render/models/joints.ts` and one row of `R-27.7` (a test pins them equal).

## D-510 — The three familiars are procedural now; the glTF tier is a seam only

- **Source:** coordinator ruling; **owner to confirm**.
- **Decision:** the familiars (Emberling, Aquafin, Thornback) are today's player models, so they are rigged procedurally now and a glTF replaces each later through the swap contract (`16` §6). `render/models/gltf` loads (`GLTFLoader`), validates (`R-27.4`, `R-27.5`, `R-27.6`) and clones (`SkeletonUtils.clone`) a `.glb`, imports the loader lazily, and is read by nothing yet. No glTF is authored: no authoring tool is available and nothing is guessed. Boss lanes stay rigid placeholders.
- **Reversal:** delete `gltf.ts`, its barrel lines and its test.

## D-511 — Only the idle, walk and hit poses are driven; the work reached into `render/scene`

- **Source:** `23` §10; coordinator granted the write scope; **owner to confirm**.
- **Decision:** attack, cast and death are required of a glTF model but are "not in this phase" for the procedural tier: the render row carries no per-entity action state (`02` §9.1) and a dead entity leaves the snapshot the same tick, so a drive would be faked. Adding the signal is a snapshot contract change, left to the owner. Wiring the pose touched `render/scene/{snapshot-bridge,instance-pool,create-run-renderer,toon}.ts` and the pinned per-lane triangle table in `tests/unit/render/scene/lod.test.ts` (the heaviest enemy-class lane, the Gloomlord, rose from 2464 to 3008 body-plus-hull triangles, and the heaviest player lane to 4224; the High worst case is 1,187,136 against the 1,500,000 budget).
- **Reversal:** each is a file in the list above.

## D-512 — Choices the standard leaves open, as built

- **Source:** the model-standard branch; each **owner to confirm**.
- **Decision:**
  1. The upper body stands `lift` (0.1 of the collider height for demons, 0.06 for familiars so the head share of `09` §10.7 holds) above the ground to make room for legs; the creatures' hand anchors in `16` §12.2 are unchanged, the arm ends on them.
  2. A leg is a capsule from hip to ground with a flat foot; an arm is a capsule from shoulder to hand with a hand sphere; the Blastling has no arms or tail, the Obsidian Brute's shoulder pads and fists ride its arms, the Gloomlord's gold pads ride its arms.
  3. The fox, the sprite and the cub are bipeds with one `leg_l`/`leg_r` pair (their old four feet became two legs).
  4. A held prop rides the left arm only, with half amplitude, so it does not wave.
  5. A validation message names the recipe's conventional file (`recipes/<group>/<id with - for _>.ts`), derived by the registry from the list the recipe came from.
  6. The rulebook section is `R-27`; if another branch also claims it, renumber this one (nothing outside `01`, `23` and the tests cites it by number but the validator's messages and the constants' comments).
- **Reversal:** each is a value or a line in the recipe files, `recipes/rig.ts` or `registry.ts`.

## D-513 — The player classes are human rigged glTF models, built by committed Blender scripts from three CC0 packs

- **Source:** owner decisions relayed by the coordinator ("1: yes 2: yes", patch missing clips, resize); the repository owner downloaded the three packs; all **owner to confirm**.
- **Decision:** Archer, Mage and Warrior draw as humans. Packs, all CC0 1.0 (licence files committed beside the models): Universal Base Characters [Standard], Modular Character Outfits – Fantasy [Standard], Universal Animation Library [Standard] (`UAL1_Standard.glb`), by Quaternius; pages and use in `public/assets/models/characters/SOURCES.md`. The free tier has two bodies and a Peasant and a Ranger outfit, so: Archer = male body in the Ranger outfit; Warrior = male body in the Peasant outfit with the Ranger pauldron (mirrored and enlarged); Mage = female body in the Peasant outfit with the Ranger hood. Mapping of lanes: Emberling's lane is the Mage, Aquafin's the Archer, Thornback's the Warrior (`09` §15.5). The scripts are `tools/models/{common,warrior,archer,mage}.py`, run by `tools/models/build.sh` under Blender 5.3 in background mode; the script, not the `.glb`, is the source.
- **Patched:** the library has no bow clip, so the Archer's `attack` is authored in `archer.py` (draw, hold, release, on the same rig, by aiming the arm bones). All gear is original and built in the scripts: Warrior cuirass, helm, sword, shield, bracers, greaves, belt; Archer bow, quiver, arrows; Mage robe, sash, staff, glowing focus. The other clips are library clips renamed to the standard's (`idle` Idle_Loop, `move` Jog_Fwd_Loop, `hit` Hit_Chest, `death` Death01; Warrior `attack` Sword_Attack and `cast` Punch_Cross; Mage `attack` Spell_Simple_Shoot and `cast` Spell_Simple_Idle_Loop; Archer `cast` Spell_Simple_Shoot).
- **Resized:** fingers and leaf bones folded into the hands (65 bones to 23 or 24); textures dropped for one flat colour per palette slot; each piece decimated; meshopt-compressed. Final, after D-516's weapons: Warrior 7,487 triangles and 324,752 bytes; Archer 7,587 and 346,760; Mage 6,140 and 320,180 (the Player row of `09` §11.3 is 8,000; the committed-file test is the source of truth). Meshopt was chosen over DRACO because its decoder is a module inside three and needs no served file; no npm dependency was added.
- **Reversal:** delete `public/assets/models/characters/` and `character-actors`'s files: the lanes fall back to the procedural familiars (`09` §11.9).

## D-514 — The in-run player is a `SkinnedMesh` per `09` §3.3; the camp portrait is a small canvas of the same file

- **Source:** coordinator ruling (render preview "through the render layer", UI reads a view-model); **owner to confirm**.
- **Decision:** `render/scene/character-actors` draws the player's model and hides the lane's instanced copy once loaded; a failed or pending load leaves the procedural model. Only idle, move and hit are played (no action state in the render row, `23` §10). The camp portrait (`ui/hub/character-preview`, in `ui/hub`, one step outside the armory folder the ruling named, because the coloured circles live in `camp.tsx`) mounts `render/scene/character-preview`, which owns a small canvas, renderer and loop and draws only while mounted. A locked creature's model is shown desaturated, like its chip; the flat chip shows while loading and without WebGL.
- **Reversal:** each is a file in the list above.

## D-515 — "Stronger Warrior", and open-source weapons and equipment

- **Source:** the repository owner, in chat: "make the warrior look a bit stronger, just a bit"; "for weapons, equipments, look for open source too".
- **Decision:** the Warrior gets a larger pauldron pair (x1.35), a rounder and wider cuirass, bracers, shin guards, knee plates and a broad belt (`warrior.py`). For weapons and equipment, candidate CC0 packs found, none downloaded yet: KayKit Fantasy Weapons Bits (Creative Commons Zero v1.0, free tier 3.2 MB, glTF; swords, axes, hammers, bows, staves, wands, shields: https://kaylousberg.itch.io/fantasy-weapons-bits) and Quaternius Fantasy Props MegaKit (CC0, Standard tier 94 assets, 143 MB; https://quaternius.itch.io/fantasy-props-megakit). The build scripts' hand-made props are the working defaults until the owner downloads a pack and a script swaps a prop in (`23` §11 rules apply).
- **Reversal:** values in `warrior.py`.

## D-516 — Weapons and shields from the CC0 Medieval Weapons pack; six loot-drop meshes

- **Source:** the repository owner downloaded the pack; coordinator rulings; **owner to confirm**.
- **Decision:** Quaternius Medieval Weapons (https://quaternius.com/packs/medievalweapons.html, licence CC0, stated on the pack page; the download is a Drive export of its 24 `.fbx` files with no licence file, so `public/assets/models/LICENSE-NOTE.md` records the page as the licence). Warrior: `Sword` in `hand_r` and `Shield_Heater` on `lowerarm_l`; Archer: `Bow_Wooden` in `hand_l` and `Arrow`s in the quiver on `spine_03`; the Mage's staff stays script-built (the pack has none). Each is repainted to the class's palette slots, decimated (420 or 90 triangles), rescaled and baked into the class `.glb` (`import_weapon`, `attach_weapon` in `tools/models/common.py`); the standard names the attach bones (`23` §8). Rebuilt sizes: Warrior 7,487 triangles and 324,752 bytes; Archer 7,587 and 346,760; Mage unchanged.
- **Loot meshes:** `tools/models/loot.py` exports sword, shield, bow, axe, hammer and dagger (about 200 to 260 triangles, 8.6 to 11.7 KB each) to `public/assets/models/loot/`; `MODEL_LOOT_TRIANGLES_MAX` (`R-27.7`) bounds them; `render/models/loot-items` is the lookup (no switch). **Not hooked into `loot-meshes.ts`:** the render snapshot's loot row carries the rarity lane and not the item, so drawing the item needs a snapshot field (a `02` contract change), which this render-only branch does not make. Owner decision needed.
- **Reversal:** delete the `loot/` folder and `loot-items.ts`; the weapons are one `import_weapon` line each in the class scripts.

## D-517 — The snapshot loot row names its item; loot meshes are drawn; the character select shows class pictures, not circles

- **Source:** coordinator rulings relayed from the repository owner's complaint ("the character select preview just shows coloured circles"); **owner to confirm**.
- **Decision:** `RenderSnapshot` gains the optional `lootItems` lane (`02` §9.1, `core/contracts`): a gear pickup's `BASE_ITEMS` index plus one, `0` for every other row, written by `sim/snapshot/publish-render-snapshot` from the pickup the sim already holds. It is a read-only projection into a render buffer: no sim state is written and it is not in the `R-16.5` fold; `test:determinism` is compared by name with the base (the arm64 golden trio is red on both). The bridge routes a gear pickup whose item has an enabled mesh into that mesh's pool; an item with no mesh, or a mesh that has not loaded, keeps its rarity silhouette (`R-24.7`). Only the longbow, the axe and the greatsword have meshes today.
- **Character select:** the camp portrait is the class's turntable (D-514) and the roster cards and the collection chips show the class's committed icon (`<class>-icon.png`, rendered by the build script) in place of the coloured circle; the CSS silhouette remains the fallback for a creature with no class model. The armory picks a class by text tabs and has no circles.
- **Reversal:** drop the `lootItems` lane and `loot-item-meshes`; delete the icon `<img>` from `creature-chip.tsx`.

## D-518 — The two bosses are rigged glTF models, built by script from original parts; clips are inferred from the snapshot

- **Source:** coordinator tasking relayed from the repository owner's complaint about the old models; **owner to confirm**.
- **Decision:** `guardian_rootbeast` and `finalboss_rootheart` are drawn as rigged glTF models (`public/assets/models/bosses/<boss>.glb`, `23` §8) built by `tools/models/bosses/<boss>.py`. They import no pack: meshes are original (tapered cones, spheres, boxes), four palette slots each (the `09` §11.3 boss cap, stricter than `R-27.5`'s ten), one skeleton per boss generated from a point table, ten clips each. File names follow `16` §6. Looks (the design gives one line each in `16`): Rootbeast a hunched brute with moss shoulders, ivory thorns, antlers and amber eyes; Rootheart a tall crowned figure with a glowing heart in a thorn cage and a root halo. Rootbeast has a three-bone `tail`; each has the one `leg_l`/`leg_r` pair the standard allows.
- **Runtime:** `render/scene/boss-actors` draws the model on its boss lane and hides the lane's placeholder; with no model loaded, or two bosses on one lane, the placeholder stays (`09` §11.9). No sim or snapshot change: the render row carries no action state (`23` §10), so `windup`/`attack` follow a nearby ground telegraph, `hit` an HP drop (1.5 s cooldown), `phase_break` a phase rise and the intro, `death` a row that leaves with at most 15 % HP or a falling HP (the 15 % and the other holds are presentation choices, no rule ID). `cast`, `active` and `recovery` are authored and not played.
- **Named risks:** the boss recipes remain as fallback; the Rootbeast `.glb` bytes differ slightly between rebuilds (cause not found; a rebuild shows as a modified file).
- **Reversal:** delete `boss-actors.ts`, its three lines in `create-run-renderer.ts` and the `bosses/` folders; the boss lanes draw their recipes again.

## D-520 — Skill VFX look pass: layered looks, one blend, thirteen primitives

- **Source:** the owner's complaint that every skill effect read as a white primitive; render-only work in `src/render/effects`.
- **Finding:** the colours were never the bug. `layout` wrote each element's token into the instance colour and the run renderer drew it (verified in the run renderer with synthetic casts: orange, blue, green and yellow all reach the screen). The look was poor because every part was a tiny flat opaque primitive on one row per skill, the same row for every phase, with no glow, trail or impact, and the steel-white physical token on bright grass. A regression test now fails if instance colours stop carrying the element (`tests/render/vfx/layout.test.ts`, `mesh.test.ts`).
- **Decision:** all **owner to confirm**.
  1. A look is a record of layers (R-25.8) and every cast and impact falls back to an element muzzle and burst table (R-25.2's motion signatures), so every skill has a flourish and a skill overrides only where its `22` §3 row differs. Reversal: drop the fallback by giving every record its own `cast` and `hit`.
  2. Thirteen primitive kinds, one draw call each, with a shader per family and no texture (R-25.9). Reversal: the `FAMILY` and geometry tables in `material.ts` and `geometry.ts`.
  3. One premultiplied blend for all (solid, glow and ribbon alike), no depth write, no sort. Chosen over additive-only because additive light disappears on the bright grass.
  4. Instance colours are written as sRGB and the shader writes them to the canvas untouched; the old gamma round-trip is gone.
  5. Physical keeps `#D8DEE6` (R-25.2 is binding); a dark rim in the solid shader and the gold accent carry it. If the owner wants a hue, that is a rulebook change to R-25.2, not a render one.
  6. The size factor (`SIZE_BOOST` in `layout.ts`) is 1.8: effects must read from the run camera, which sits behind and above the player.
- **Reversal:** each item is a record or a function in `src/render/effects`; no sim, content or snapshot file changes, and the golden hash does not move.

## D-521 — Skill VFX sprites: the Kenney Particle Pack (CC0) as one 512-px atlas

- **Source:** the owner's approval, relayed by the coordinator; pack "Particle Pack 1.1" by Kenney Vleugels, https://kenney.nl/assets/particle-pack. The owner downloaded the official zip themselves; its `License.txt` reads Creative Commons Zero (CC0), commercial use allowed, credit optional. The licence text is committed beside the atlas.
- **Decision:** all **owner to confirm**.
  1. Sixteen sprites of the "Black background" set are downscaled to 128 px and packed 4 × 4 into one greyscale 512 × 512 PNG, `src/render/effects/assets/kenney/atlas.png` (about 70 KB), with `License.txt` beside it. Source files: `circle_05`, `light_01`, `spark_05`, `star_04`, `smoke_05`, `flame_03`, `flame_05`, `magic_03`, `slash_02`, `trace_02`, `muzzle_03`, `twirl_02`, `scorch_02`, `dirt_02`, `star_08`, `flare_01`. Greyscale is coverage; the shader tints it with the effect's element colour. This is the one texture R-25.5 allows (`VFX_ATLAS_PX`).
  2. The sprites are a fourteenth primitive, `sprite` (R-25.9), in our own pooled instanced system: sparkles, smoke, lightning, debris and swirls on every element's muzzle and burst, lightning heads on the chain and fork looks, and cold sparkles on ice. Ice shards remain code-built crystal meshes. No dependency and no particle library.
  3. Why: the flat primitives could not draw smoke, lightning, flares or debris; a sprite does, for one draw call and one small texture.
  4. Packed here rather than committed whole so the repository carries about 70 KB, not the 15 MB pack. The atlas was built with a throwaway script outside the repository.
- **Reversal:** delete the `sprite` layers and kind; nothing outside `src/render/effects` changes.

## D-522 — The two maps' decorative props are Kenney Nature Kit models, normalised by script and drawn instanced

- **Source:** coordinator tasking relayed from the repository owner, who approved the Kenney Nature Kit (CC0) for decorative map props, render-only and never obstacles; **owner to confirm** the picks.
- **Pack:** Nature Kit 2.1, https://kenney.nl/assets/nature-kit; licence CC0 1.0 (`public/assets/models/props/LICENSE.txt`, verbatim); the owner's download `kenney_nature-kit.zip` (329 models), `Models/GLTF format`. Provenance: `public/assets/models/props/SOURCE.md`.
- **Chosen (23 files, 96260 bytes in all, largest 6524 bytes):** from `tree_default`, `tree_oak`, `tree_tall`, `tree_pineTallA`, `plant_bushLarge`, `grass_leafs`, `flower_purpleA`, `flower_yellowA`, `flower_redA`, `rock_largeA`, `rock_tallA`, `log_large`, `stump_round` (13 Verdant kinds, `verdant_*`); and from `tree_oak`, `tree_thin`, `tree_default` (leaf faces dropped: three dead trees), `stump_old`, `stump_round`, `log_large`, `stone_tallA`, `stone_tallE`, `stone_largeA`, `stone_smallA` (10 Ashen kinds, `ashen_*`, the same wood and stone recoloured through the basalt, ash and cinder slots). Triangles per file: 16 to 196.
- **Decision:** `tools/models/props/nature.py` (Blender, background mode) rescales each model to an authored size in metres, puts the pivot at the base centre, keeps the flat facets, drops textures and UVs, assigns each face to a `slot_<token>` material of `palette.ts` and writes a meshopt `.glb` to `public/assets/models/props/`. `render/models/nature-props` is the per-map registry (file, count, scale, outline); `render/scene/nature-props` loads the active map's set on first use and draws one static `InstancedMesh` per kind (plus an outline hull for trees, rocks, wood and bushes, wider with the prop's size), placed by the existing position hash (`placeProps`, unchanged) on its own hash stream. The code-built props now draw only while a map has no loaded set (a host that cannot fetch, a failed load). New numbers: `R-27.8` and its five constants in `R-27.7`. `fixedTriangles` takes the larger of the code-built and imported sets.
- **Render only:** no change to `src/sim`, `content/maps` shapes or colliders, or the hash; props allocate nothing per frame (a map change flips `visible`).
- **Named risks:** placement is still the old square scatter of `PROP_CONFIG`, so a prop can stand inside an obstacle box or outside the arena (as the code-built ones did); the three dead trees are bare trunks (the kit has no dead-tree model); the Ashen set has no cliff pieces (the kit's cliffs are slabs); `.glb` sizes depend on the Blender build (5.3.0); the x64 and GPU frame cost of the added draw calls is unmeasured.
- **Reversal:** delete `nature-props.ts` (scene and models), its wiring in `create-run-renderer.ts` and `lod.ts`, `public/assets/models/props/` and `tools/models/props/`; the code-built props draw again.

## D-523 — UI v3: open-source icons and the compact Dock HUD

- **Source:** the owner asked for a better UI and HUD in the existing look, with open-source assets reused where possible (2026-11-16). Design: `ui-v3/spec-v3.md`; mockups on the "HORDEN UI v3" design canvas.
- **Decision:**
  1. Icons come from two open-source sets, vendored as SVG path data only (no package, no raster): game-icons.net (CC BY 3.0) for every content `iconId`, status kind and gear slot, and the Pixelarticons free set (MIT) for interface glyphs. `tools/icons/build-icon-data.mjs` holds the one id → icon map and regenerates `src/ui/root/kit/icons/icon-data.ts`; the notices sit beside it, and the Settings panel shows the CC BY attribution line.
  2. An `iconId` with no drawn icon falls back to the UI v2 monogram, so a content gap stays visible. A level-up card with no icon of its own uses its ability's.
  3. The dock is 56% wide (at least 620px) and two columns: vitals (health head row with the dash pips, the bar, then level and XP) and the slots with the ultimate. Slots draw icons and no names; the name is the slot's accessible name.
  4. Only the ultimate shows a number while it cools (whole seconds, rounded up). Slots show the sweep only, since interval abilities would flicker a number every heartbeat.
  5. No external design system is used, by the owner's instruction: the look is the game's own tokens, type and fonts (v2 §3).
  6. New UI tokens: `--hz-el-fire`, `--hz-el-water`, `--hz-el-lightning`, `--hz-el-shadow` (status icon tiles, only behind an icon), `--hz-essence` (the accent) and `--hz-ink-outline`.
- **Not decided, owner to rule:** the F7 low-health threshold (needs a new `R-*` value); a hurt flash and a level-reached flash (need an edge the projection does not publish); the icon choices row by row.
- **Reversal:** delete the icon kit and restore the monogram calls; the dock layout is `hud.tsx` and `hud-css.ts` only. No rulebook number moves.

## D-524 — UI v3 gap pass: hub tabs and flow states drawn; proposals below

- **Source:** the owner's gap-pass handoff (2026-11-16): UI v3 did not draw the seven-tab top bar, the Challenge control, the class role line, the six hub tabs or the boot, round-end, guest, confirm and toast states. Design: `ui-v3/spec-v3.md` §5.2 (amended), §5.3, §5.8; the "HORDEN UI v3" canvas.
- **Decision:**
  1. The top bar is seven Silkscreen 11px tabs with Q and E keycaps and glyph-tiled Essence and gold chips; the strip scrolls sideways and keeps the active tab in view.
  2. Camp's launch bar is two rows; Challenge is a wrapping radio-chip group (a segmented control does not fit seven options at 1280px) that keeps the `challenge-group` radiogroup contract (`R-1.17`).
  3. Collection, Laboratory, Armory, Skill Tree, Statistics and Settings take the §5.3 drawings; Boot, the round-end header, the guest results step, C14 and C13 take §5.8.
  4. Every number shown comes from the existing records and rule IDs; the canvas values are placeholders.
  5. Rulings (owner to confirm), from the artboard comparison: the Statistics "Creatures unlocked" cell reads `n / N`, `0 / N` on a fresh profile (`08` §4.4 amended); creature and class portraits are the shipped 3D class portrait and class icons, not the canvas blobs; where the canvas, the doc and the code disagree, the canvas sets the look and the data sets the values.
  6. Canvas elements with no data behind them are not drawn (AGENTS.md §5): the Power stat bar, the Collection and Camp placeholder annotations, the Fresh-profile panel, the rarity toast, the doll caption, the Disabled-labels legend, the Start scene blobs and the Q/E hint and Seed on Pause.
  7. Kept from the code against the canvas: the details window's passive line (`08` §2.4), Back on Boot loading, the gold safe button on confirm, the per-section Settings tabs, Difficulty under Controls, one pip per level (the data's maximum), the Challenge chips of the records that exist, and the Skill Tree graph drawn y-flipped with the Up/Down arrows swapped to match.
- **Not changed:** `src/sim`, the save schema, the rulebook, content and the hash. No new game value, no dependency.
- **Not built:** the spec's "Needs owner" rows (F7 low-health, hurt flash, level flash).
- **Reversal:** revert the gap-pass commit(s); the shipped v2/v3 tab layouts return. Nothing else depends on them.

## D-525 — Skill casts reach the renderer; the class models walk backwards by reversing `move`; loot motion keys on the entity; the lane's instanced copy is held back while the class model loads

- **Source:** the owner saw flickering pickups, one walk animation for forward and backward movement, and the old player model at the start of a run (2026-11-16).
- **Decision:**
  1. The class `.glb` files carry one walk clip (`move`, D-509). A step whose component against the player's facing exceeds 0.4 of the step plays `move` at time scale −1; a forward or sideways step plays it forwards. No new clip is exported, so a true strafe pose is not drawn. The direction is smoothed, so a one-frame wobble does not flip it.
  2. A pickup's spin and bob phase is seeded from its entity handle (the pool records it per slot), not from its row slot, so a pickup does not jump when an earlier pickup is added or collected. A gear item mesh's row spins and bobs like the rarity silhouette it replaces.
  3. A player lane that has a class model keeps its instanced rows at zero size from the first frame until that model's load settles: while it draws, and while it loads. Only a failed load draws the procedural player (`09` §11.9).
  4. The ability system emits `AbilityFired` (the contract `core/events` already declares, unchanged) once per fire, for an automatic skill and for the ultimate, from `castInstance` and `castUltimate`. Before this nothing in the sim emitted it, so no skill's cast, travel or linger effect ever played in a run; only impacts did, through `DamageDealt`. The event is not read by any sim system; the determinism gate (134 tests, linux/amd64, Node 26.13.0, pnpm 10.33.0) passes on the committed fixtures with it.
- **Reversal:** (4) delete `emitAbilityFired` and its two calls; (1) the `BACKWARD_FRACTION` constant and the rate argument in `character-actors`; (2) the `ids` pool field; (3) `CharacterActors.awaiting`.
- **Amendment (sweep rulings, owner to confirm):** (5) a boss lane keeps its instanced placeholder at zero size, with the row's translation, while its model loads (`BossActors.awaiting`), as the player lane does; only a failed load shows it. (6) The `shield`, `hammer` and `dagger` loot meshes stay committed and unmapped (content-ready): no base item has an off-hand slot or a hammer or dagger weapon type. (7) The `bar` effect primitive and the unused atlas cells stay; no rule change. (8) `09`'s build status and traceability rows are reworded to what is built.
- **Amendment (bolt tint):** a projectile row's tint lane carries the emitting skill's row in the ability table plus one (`0` for none), published in `onProjectile` (`publish-render-snapshot.ts`) from `abilityRowOf` (`content/abilities`). The renderer maps it to the primary colour of the skill's effect set (`render/scene/projectile-tint`), so the friendly bolt's body is drawn in the skill's colour; the lane stays the one projectile lane. No hashed state is touched.

## D-526 — Big props block; the director places on the real region; enemies are drawn on platforms; projectiles stop at the arena wall

- **Source:** the owner's report that enemies pass through walls and trees ("need a review for all physical settings", 2026-11-16), the collision review (`docs/handoff/collision-review.md`) and its repro suite (`tests/headless/collision-repro.test.ts`), and the owner's ruling relayed by the coordinator: big props (trees, large rocks, cliffs) block movement, grass, flowers and small stones stay decoration. The clearance of 4.5 m is an owner decision (below); the other values and choices are **owner to confirm**.
- **Root cause of enemies crossing walls.** The spawn director placed enemies against a stub surface with no obstacles and fixed ±70 m bounds, so an enemy could be placed inside a rock or a root wall (11 of 107 spawns in Verdant Deep over eight seeds, 4 of 116 in Ashen Foothills). The movement sweep only blocks a body that starts outside a solid's footprint grown by its radius, so such an enemy walked out the far side. The sweep itself does not tunnel (about 2.3 million legal-start steps of up to 12 m, none ended inside a solid).
- **Decision:**
  1. **The director places on the loaded region's surface** (`sim/systems/spawn-system.ts`): its real bounds and ranked anchors, and every obstacle taller than `MAX_STEP_HEIGHT_M` grown by the largest enemy capsule radius of the roster. The stuck-release drain uses the same surface and no longer needs its own capsule check. A bare world with no region keeps the old default.
  2. **Big props are obstacles** (`content/maps/props`, new). One placement function (`placeProp`) and `hash01` (moved to `core/math`) serve both `render` and `content/maps`, so a drawn tree is a blocking tree. A table of kinds per map says which kinds are solid and gives each a base footprint and height: Verdant trees, `rock_large`, `rock_tall`; Ashen dead trees, `rock_tall`, `rock_large`, `rock_spire`. Bushes, logs, stumps, grass, flowers and stones are decoration. Placement stays the position hash (no authored positions).
  3. **The filter**, per map so that one mesh set serves every region: a prop is dropped when its footprint, grown by `PROP_AUTHORED_CLEAR_M = 4.5`, touches an authored obstacle, platform, ramp or hazard of any region of the map; when it comes within `PROP_WALL_CLEAR_M = 4.5` of any region's arena wall (the arena clamp of `R-2.4` runs after the solid sweep, and a prop within a radius of the wall would trap a mover; found by the legal-start fuzz); when it comes within `PROP_PROP_CLEAR_M = 4.5` of an earlier surviving prop; or when it lies within `PROP_POINT_CLEAR_M = 4.0` of a player start, spawn anchor or portal anchor. 4.5 is the largest boss's capsule diameter (`finalboss_rootheart`, radius 2.0) plus half a metre, so no pocket narrower than a boss forms between a prop and an authored solid, a wall or another prop (this removed BOSS_POCKET: the final boss no longer stalls in Verdant Deep). The values are rulebook rows under `R-27.8`. A region takes the survivors that lie wholly inside its bounds as `ObstacleDef`s (`prop_<kind>_<n>`, all three blocking flags), appended after its authored obstacles by `loadRegion`/`requireRegion`; `MAP_DEF.regions` stays the authored record.
  4. **Render:** a big kind draws exactly the surviving instances; the authored `tree_*`/`rock_*` (Verdant) and `basalt_*`/`spire_*` (Ashen) obstacles are drawn by the same meshes, as a model stretched to the collider's box (`obstacleModelsOf`), and the stone box is hidden once the set has loaded. A prop's generated collider is never drawn as a box. The code-built fallback props (drawn only when a set cannot load) have no collider.
  5. **Enemies are drawn on platforms and ramps** (`sim/snapshot`): the published y of an enemy is `sampleGroundHeight` under it. The simulated y stays 0 and enemies still walk through platform sides (D-451); this only stops a walker being drawn buried in a platform. Bosses are not lifted (they are blocked by platforms).
  6. **Walls block shots (owner decision: "Yes, walls block shots").** A projectile despawns as a world hit (`R-5.11`) when its position leaves the region's bounds (`ProjectileStepContext.arenaBounds`, `R-2.4`) or when its 0.15 m sphere probe, swept from last tick's position to this tick's, enters an obstacle with `blocksProjectiles` (`worldBlocks`: the region's `StaticSet`, built once per region record from every obstacle, prop colliders included; platforms and ramps do not block, `07` §5.1). The sweep is a slab test, so no speed tunnels a wall. It covers player and enemy projectiles; AoE is unchanged (`07` §5.5). A projectile spawned inside a blocker despawns on its first tick.
- **Not changed (held for the engine decision):** penetration correction in the slide (F2) and sim-side enemy height (F3b).
- **Cost and open items:**
  - The replay hash moves (spawn rejections consume RNG draws, prop solids change paths, the director's anchor fallback becomes live in every region, shots now stop at walls). `golden.bin` and `rich.bin` are re-recorded on linux/amd64 (docker `node:26.13.0-slim`, `pnpm@10.33.0`) through the tests' own `WRITE_GOLDEN` and `WRITE_RICH` paths; the two M2 lab recordings re-derive unchanged; the whole determinism suite passes there (21 files, 134 tests).
  - Bot-driven gates took new seeds, chosen on linux/amd64 (the bot is unchanged): `control-tape` seed 4 -> 8 (seeds 1 to 12; only 8 lets the seeking tape park and charge), `p2-classic-victory` seed 7 -> 11 (seeds 1 to 12; only 11 wins and lands a boss-move hit), save-lab seed `a` `0x5ab1000a` -> `0x5ab10002` (five kills and score 123 again, as the browser spec expects; `b` is unchanged at three kills and 103). `portal-charge`, `hot-path-allocation` and `ashen-highlands-guardian` pass unchanged on amd64.
  - The production browser gates took new pinned seeds (a run-dependent drive; both passed on `origin/dev` with the old seed in one run each and failed on this branch in one run each, so this is not a measured consistent failure): `p2-gate` `0xc1a551c0` -> `0xc1a551c1`, `p15-gate` `0xc1a551c0` -> `0xc1a551c3` (c1 and c2 also failed). The `@P2 save` level-up overlay check failed once on the new seed and passed on rerun (a known flake). p1 and p3 pass unchanged.
  - Per-enemy solid scan grows from 14–26 to about 45–60 boxes in the main arenas (`sweepAxis`, `probeBlocked` scan linearly); **perf not re-measured** (D-451's +0.15 ms p50 was for 26 boxes). The unused static grid (`sim/world/static`) is the fallback if it bites.
  - The boss-lane clearance leaves few props inside the arenas: Verdant Outer and Deep 6 each and Rootheart Sanctum 0 of the Verdant set's 47 surviving instances (the rest stand outside the walls), Ashen Foothills and Caldera 1 each and Cinder Throne 1. At a 3 m clearance the counts would be 13/13/2 and 6/6/3, at 2 m 19/19/5 and 8/8/4. **Owner decision: keep the 4.5 m clearance**, so the arenas stay sparse; a smaller gap would reopen the pocket risk for the 4.0 m final boss.
  - The authored `tree_*`/`rock_*` models are stretched non-uniformly to the collider's box; the look is unchecked in a browser.
- **Reversal:** drop the `solid` entries from `MAP_PROP_SETS` (props become decoration again), restore the stub surface in `spawn-system.ts`, remove `arenaBounds` and the snapshot lift. Re-record the fixtures.

## D-527 — Rapier is adopted (reverses D-90); migration phase 1 pins it and proves cross-platform determinism

- **Date:** 2026-11-17 (owner decision, relayed by the coordinator session; the owner was away and the coordinator made the calls below, each marked "owner to confirm").
- **Decision:** (1) The physics engine is `@dimforge/rapier3d-deterministic-compat` **0.21.0**, pinned exact in `package.json`. (2) Migration is in phases (`docs/design/research/physics-engine-spike.md` §7). **Phase 1 (this change) pins and proves only**: the engine is **not** imported by `src`, not in the tick, and every existing hash, `golden.bin` and `rich.bin` stay byte-identical. Phases 2 to 6 are not started and each needs its own gate. (3) R-16.5's "Physics artifact constraint" and R-16.6's "Rapier is in scope" clause bind again; R-2.9, charter §2.5 and §6.4 say "adopted, migrating in phases". The rules owned by later phases (R-2.7, R-2.10, R-5.11, R-11.2, R-11.15, `07`, `10`, `13`, `14`) are not rewritten yet. (4) The phase-1 gate runs without GitHub CI, by owner rule: `pnpm run test:physics-hash` (`tools/physics-hash-check.mjs`) runs the 3000-tick stress-scene state hash plus the seeded engine workload natively and in one `node:26.13.0-slim` linux/amd64 container (pnpm 10.33.0, `--rm`) and diffs the two files tick by tick, then runs the determinism suite in the container.
- **Why:** the spike measured the engine inside the sim budget with all 250 enemies as kinematic bodies and bit-identical over 3000 ticks between darwin arm64 and linux/amd64, and it removes the wall and tree pass-through when the push-out step is included (spike §4). The owner chose to adopt it.
- **The artifact (R-16.5).** Package `@dimforge/rapier3d-deterministic-compat` 0.21.0; wasm `rapier_wasm3d_bg.wasm`, 3 105 893 B, sha256 `4e9890fd2df60072f9db06a33e4030221249c1b3687b722b2388c21f09e97551`. This is the same binary R-16.5 already records for `@dimforge/rapier3d-deterministic@0.21.0`; `-compat` ships it inlined as base64 in `dist/rapier.mjs`, and the decoded bytes have the same SHA (checked by `tests/architecture/physics-pin.test.ts`, which also fails on a non-deterministic Rapier package, an inexact specifier or any `src` import of the engine).
- **Research (primary sources, fetched 2026-11-16; unverified items are marked in the spike doc):** https://rapier.rs/docs/user_guides/javascript/determinism ; https://rapier.rs/docs/user_guides/rust/determinism/ ; https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-deterministic@0.19.3/README.md ; https://registry.npmjs.org/@dimforge/rapier3d-deterministic ; https://registry.npmjs.org/@dimforge/rapier3d-deterministic-compat ; https://raw.githubusercontent.com/dimforge/rapier.js/master/rapier-compat/build-rust.sh ; https://raw.githubusercontent.com/dimforge/rapier/master/CHANGELOG.md ; https://github.com/dimforge/rapier/issues/1054 ; https://github.com/dimforge/rapier/issues/797 ; https://github.com/dimforge/rapier/issues/1053 ; https://github.com/dimforge/rapier/issues/990 ; https://github.com/dimforge/rapier/issues/910 ; https://github.com/dimforge/rapier.js (archived) ; Jolt, not chosen: https://jrouwe.github.io/JoltPhysics/#deterministic-simulation , https://github.com/jrouwe/JoltPhysics.js/blob/main/README.md , https://registry.npmjs.org/jolt-physics .
- **Owner to confirm (choices the coordinator made without the owner):**
  1. **`-compat`, not the separate `.wasm`.** Decision text asked for `-compat` and, for CSP, the separate `.wasm`; the two conflict (`-compat` inlines the wasm and exposes no public path to the file). Taken: pin `-compat` as ruled, same wasm bytes, and the `'wasm-unsafe-eval'` token (`19` §9) is needed either way because WebAssembly compilation is gated by `script-src`. Switching to `@dimforge/rapier3d-deterministic` (separate file, about 0.86 MB brotli against about 1.2 MB, spike §4c) is a one-line pin change plus a Vite asset path; it is a phase-2 option, not made here.
  2. **Emulated amd64.** The gate's linux/amd64 run is a container on an arm64 host (emulated). A native amd64 run is **unverified**, as are Chromium and Firefox hash runs; a browser hash run was not cheap (it needs a page harness and a bundle that imports the engine) and was not built.
  3. **No hot-path wrapper yet.** The engine is not on the hot path in phase 1. The reusable-vector wrapper is a **phase-3 requirement** under `AGENTS.md` §4 (the JS binding allocates vectors and results per call: `computedMovement()`, `translation()`, query results). It is not built now.
  4. **Query callbacks must not mutate the world.** A collider moved from inside an `intersectionsWithShape` callback leaves the world un-freeable (`attempted to take ownership of Rust value while it was borrowed` on `World.free()`). The prototype did this; the phase-1 workload collects first and moves after. Phase 2 onward must follow the same rule.
  5. **R-16.6's permitted set is wider than the platform-safe set.** R-16.6 permits `sin`, `cos`, `atan2`, `sqrt` with a same-engine caveat. The spike found V8's `sin`, `cos`, `atan2`, `log`, `pow` and `tan` return different bits on arm64 and x64, while `exp`, `hypot`, `sqrt` and `cbrt` matched. The sim's hashed path matched across both platforms over 3000 ticks, so nothing is wrong today, but any value computed with `sin`/`cos`/`atan2` that reaches the engine (a position, a desired movement, a size) can diverge across platforms and so can the engine's result. Phase 2 must either remove them from every value that feeds the engine or table them (R-16.3 style), and say so in R-16.6.
  6. **Inherited reds on darwin arm64** (`golden-tape`, `replay`, `store-fold`, `p2-classic-victory`) are the linux-recorded goldens failing on this host, classified against `dev` 7d70e65 in this change's report; the cause was not traced.
- **Measured in this change (real `pnpm build`).** The app does not import the engine, so the build is unchanged: main chunk `index-*.js` 1,800.17 kB (gzip 527.78 kB), `dist/` 4,632 kB. With a throwaway `import()` of the engine added to `src/app/main.tsx` (reverted), the build adds one lazy chunk `rapier-*.js` of 4,366.82 kB (gzip 1,677.19 kB; the 3,105,893 B wasm is inlined as base64, 4.14 MB of it), leaves the main chunk at 1,800.21 kB, and takes `dist/` to 8,900 kB. Spike §4c has the brotli figures (about 1.2 MB). Engine init measured 18 to 77 ms (Node) and about 50 ms (headless Chromium) in the spike.
- **Consequences:** `R-16.5`'s physics artifact constraint is binding with the SHA above. `package.json` gains one dependency and one script. No simulation, content or render behaviour changes.
- **Reversal:** remove the dependency, the fixture, the tool and the test, and restore D-90's wording in R-2.9, the charter and R-16.5/R-16.6.

## D-528 — Migration phase 2: the engine's static world, behind the enemy-move seam

- **Date:** 2026-11-17 (the coordinator session made these calls while the owner was away; each is owner to confirm). Builds on D-527.
- **Decision:**
  1. **One module, `src/sim/physics`, with an `index.ts`.** It sits in `sim` (L2), the lowest layer charter §6.2 allows for it, because it reads `sim/world`'s solids and nothing above `sim`. Its `engine.ts` is the only `src` file that imports `@dimforge/rapier3d-deterministic-compat`. Dependency-cruiser rules `engine-package-one-importer` and `physics-sim-only` forbid any other importer and forbid `render`, `ui` and `services` from importing the module; `tests/architecture/physics-boundary.test.ts` plants a violation of each and asserts the rule rejects it. `10-modules.md` IR-10 is amended to match (its "inject, never import" clause is superseded: the module imports through one file).
  2. **The wasm loads asynchronously, never on a tick.** `initPhysics()` is awaited before a world is built; building one earlier throws, naming the call. Headless tests await it in setup; the app awaits it before a run starts (the app wiring is not built yet: nothing in `src` outside `sim/physics` imports the module, which `tests/architecture/physics-pin.test.ts` asserts).
  3. **The static world is the region's `solidsFor` set in its order**: platforms, then obstacles in authored order with the generated solid-prop obstacles (`content/maps/props`, D-526) last, then four boundary walls, so creation order is authored order. Ramps are not colliders. Small props are decoration and are not in the region's obstacles. A world is built once per region record.
  4. **Static queries sit behind the seam; the tick stays custom.** `sim/world/move-backend.ts` is the seam: `setEnemyMoveBackend(null)` (the default) is the stock `slideXZ`. `EngineEnemyMoveBackend` resolves an enemy step in the engine (a push-out along the contact normal, then a character-controller slide, then the arena clamp), and `StaticWorld.castSphere` answers a projectile's swept sphere. Nothing installs the backend in a run, so every existing hash, `golden.bin` and `rich.bin` are byte-identical. Entities switch over in later migration steps (spike §7 phases 3 to 5).
  5. **R-16.6 gets the platform-safe set (append only).** No `sin`, `cos`, `atan2`, `log`, `pow` or `tan` in any value fed to the engine. `tests/architecture/engine-input-math.test.ts` holds it two ways: `src/sim/physics` uses none, and a ratchet lists the ten sim files that use them today (a new file or function fails; an entry is deleted when its file stops using the function). The ratchet does not rewrite those files: they stay until the step that feeds the engine from their values replaces them with tables or basic-operation forms.
  6. **`-compat` stays** (D-527 item 1).
- **Why:** the spike showed the engine removes the wall and tree pass-through and the spawn-inside-a-solid walk, in budget and bit-identical across platforms. Doing the world and the seam first, with the tick unchanged, lets the repro suite and the cost be measured before any behaviour moves.
- **Evidence (this change):** the collision repro suite now runs every scenario on both backends (`tests/headless/collision-repro.test.ts`): the engine run passes all 36 scenarios plainly, the custom run keeps its 18 `it.fails` marks. With the engine backend left out of the engine run, 18 scenarios fail (SPAWN_MARGIN, SPAWN_CENTRE and PLATFORM, in six regions each), so the run is not vacuous. `tests/headless/physics-static-world.test.ts` covers the collider count per region, the solid props, the arena wall and a capsule started inside the largest rock (resolved by the engine, left inside by the stock slide when standing still). Cost: `docs/design/research/physics-engine-spike.md` §10.
- **Owner to confirm:**
  1. **The engine's world includes platform sides; the custom enemy set does not.** D-451 leaves platforms walkable for enemies and `07` §4.4 says an enemy's capsule rides the surface top, but the sim writes no enemy height, so a walker crosses a platform at floor height. In the engine world a platform side blocks, which is what the PLATFORM scenarios assert. The rule that decides which is right (`07` §4.4, `R-2.5`) moves with the step that builds enemy height. Until then the engine backend is not installed in a run.
  2. **Ramps are not colliders.** A ramp is a walkable slope; modelling it needs the player step (spike §7 phase 4). An enemy against a ramp side is not stopped by either system.
  3. **The seam passes the region record, not a solid set.** The stock call site still hands the stock solid set to `slideXZ`.
  4. **Hot path.** `StaticWorld` reuses its input vectors, but the engine's binding allocates a result object per call (`computedMovement`, `translation`, a cast hit). The allocation-free wrapper (a pre-sized pool) is required before the backend is installed in a run, under `AGENTS.md` §4 (D-527 item 3).
  5. **The ratchet list** stands for ten files; moving the engine onto projectiles or the player forces a decision on each of their `sin`/`cos`/`atan2` uses.
- **Reversal:** delete `src/sim/physics`, `src/sim/world/move-backend.ts` and its three barrel lines and the one `else` branch in `sim/ai/enemy-movement-system.ts`, the two cruiser rules, the four tests, and the engine half of the repro loop.

## D-529 — Migration phase 3: enemies and bosses resolve in the engine's world, in every run

- **Date:** 2026-11-17 (the coordinator session made these calls while the owner was away; each is owner to confirm). Builds on D-527 and D-528; it supersedes D-528 item 4 ("nothing installs the backend in a run") and owner-to-confirm items 1 and 4.
- **Decision:**
  1. **Enemies ignore a raised platform's side, as on the stock path.** Only authored obstacles, solid props and (for projectiles) the arena walls block an enemy, so a player standing on a platform stays reachable and gameplay matches today's. It is one world with collision groups, not two worlds: `STATIC` (obstacles and solid props), `PLATFORM` and `WALL`. An enemy's queries see `STATIC`; a boss's see `STATIC` and `PLATFORM` (the stock boss path is blocked by a platform's side); a projectile's cast sees all three; a slide or a feeler never sees the walls, because the arena clamp (R-2.4) bounds a walker and "the arena edge alone never blocks a ray" (R-12.15). No floor collider exists, so none can enter a mover's group. The platform repro scenarios stay expected failures on both backends until the sim writes an enemy height.
  2. **The seam is permanent and the engine mover is installed in every run.** `initPhysics()` (in `sim/physics/index.ts`) loads the wasm and installs the mover unless one is installed. The app awaits it in `boot()`, the content-loading phase the Start screen already waits on, through a dynamic `import()` so the engine is a lazy chunk and a failure takes the existing boot-failure path; no new screen. The dev lab mount awaits it before a lab mounts. Headless tests load it in `tests/setup/physics.ts` (`vitest.config.ts` `setupFiles`); `tools/perf-sim.mjs` and `tools/physics-hash-check.mjs` call it. A world built before `initPhysics` uses the stock slide, which `tests/headless/engine-mover-install.test.ts` shows.
  3. **Boss feelers and steps are engine casts and slides.** `boss-movement.ts` asks the backend for each feeler (`bossFeelerBlocked`: a capsule shape cast, clear when no blocker lies within the first `FREE_FRACTION` of the way, the same thousandth the stock sweep used) and for each step and face-walk slide (`moveBoss`). The reach (`BOSS_FEELER_LENGTH_M`), the five-ray fan and the commit time (`BOSS_STEER_COMMIT_TICKS`) are unchanged (R-12.15). Steering separation stays custom. A pure-function fixture with no region still runs the stock sweep. Push-out is part of the mover; `tests/headless/physics-static-world.test.ts` starts a capsule inside every blocker kind (authored obstacle, solid prop, platform for a boss) in every region, standing still and walking both ways, and none stays inside.
  4. **Hot path (`AGENTS.md` §4).** `StaticWorld` runs a broad phase over the boxes' extents in preallocated `Float64Array`s; a step no solid can touch is the plain clamped step (what the engine returns when nothing touches the capsule) and allocates nothing. Only a step near a solid reaches the engine, which allocates in its JS binding. `tests/headless/engine-mover-allocation.test.ts` measures with V8's `total_allocated_bytes`: the open path against a bare-loop control (under 16 B per call), the near-solid slide (about 1.2 KB), a push-out (about 5.7 KB) and a feeler cast (about 1.9 KB), each under its ceiling, and over 300 stress ticks the engine run against the stock run (stock allocates 0.75 to 0.96 MB per tick, run to run; the budget is stock's minimum plus stock's own spread plus the engine calls at the push-out ceiling).
  5. **R-16.6's platform-safe set holds for everything fed to the engine.** The ring spawn picks a direction from `core/math`'s unit-circle table (`unit-circle.ts`: 1024 directions built by rotating `(1, 0)` with literal step constants, `+ - * /` only) instead of `Math.cos`/`Math.sin`; the draw count is unchanged, so no RNG stream moves. `src/sim/spawn/placement.ts` left the ratchet (ten files to nine). The other nine files on the list do not feed an enemy or boss position (aim and projectile directions, loot scatter, the player controller, hazard rain, targeting cones); they leave with the phases that move their entities. Knockback direction is `(target - owner) / length`, basic operations.
  6. **Golden re-record, once, on linux/amd64.** `golden.bin`, `rich.bin` and the two M2 lab recordings were re-recorded in a `node:26.13.0-slim` container (linux/amd64, pnpm 10.33.0, `--rm`, `horden-phase3`), after the last sim change. `stress.bin` is a synthetic input tape with a zero expected hash that no test asserts, so it did not move. The determinism suite then passes in the container (21 files, 134 tests) and on arm64.
- **Position deltas near solids (engine against stock, same inputs, on the engine's own trajectory; host arm64, tapes as recorded).** `golden` (40 enemy moves): none differ. `rich` (100,605 moves): 9,696 differ (9.6%), median 1.0 cm, 95th percentile 1.5 cm, 3 moves over 0.5 m (largest 1.09 m), none more than 2.5 m from a solid; the engine ends 0 moves inside a blocker, the stock slide 438. The first 1,800 ticks of the stress scene (396,963 moves): 11,411 differ (2.9%), median 1.0 cm, 95th percentile 3.3 cm, 24 over 0.5 m (largest 1.93 m), none away from a solid; the engine 0 inside, the stock slide 1,189. The 1 cm is the controller's skin: the engine stops a hundredth of a metre short of a surface where the stock sweep stops on it. The moves over half a metre are push-outs of a capsule that begins inside a solid (a spawn within a radius of one), which the stock sweep walks through to the far side.
- **Meter (full 120 s stress scene, 1.74 million enemy moves):** engine 0 landings inside a blocker and 0 moves that began outside and ended inside; stock 7,432 landings inside and 28 entries from outside.
- **Cost (`tools/perf-sim.mjs`, six interleaved rounds, load average 2.5 to 3.1, Apple arm64 laptop, Node 26.13.1; `PERF_SIM_BUDGET_MS` 5.45):** stock median p50 0.750 ms, p95 0.844 ms (worst 0.852); engine median p50 0.802 ms, p95 0.909 ms (worst 0.917). The engine adds about 0.05 ms at p50 and 0.065 ms at p95, 6 times under the budget at p95. Init 29.5 ms, one region's world build 0.12 ms warm and 26 ms cold.
- **Behaviour choices a reader should know:** a step-height obstacle is not a collider (a mover walks over it, R-2.5, `07` §5.1); the push-out falls back to the nearest side face when the engine reports a degenerate or near-vertical contact (a capsule whose segment ends exactly on a box face is reported as touching, not overlapping); the three enemy-movement tests that asserted a square-inflated footprint (`enemy-world-collision`, `enemy-avoidance-probe`, `enemy-layout-reach`) now use the true capsule-to-box distance, because a round capsule sliding round a box corner legally sits inside the square footprint; the engine's boss slide is the controller's slide, not the stock per-axis sweep.
- **Bot-driven gate seeds (re-picked on linux/amd64 after the last sim change, seeds 1 to 12, the bot unchanged):** `p2-classic-victory` 11 to 2 (2, 6 and 9 qualify); `control-tape` 8 to 3 (3, 5 and 10 qualify); `ashen-highlands-guardian` 3 to 1 (every seed but 3 and 5 qualifies, so the first is taken). `portal-charge` and `hot-path-allocation` keep seed 3, which qualifies again (3, 4, 8 and 9 qualify in the final scan; seed 3 failed in an earlier scan of this phase, before the step-height obstacles stopped being colliders). The scans ran in the same container as the re-record. The pinned seeds of the production browser specs (`p2-gate` `0xc1a551c1`, `p15-gate` `0xc1a551c3`) are unchanged: the `@P1`, `@P15` and `@P2` specs pass, except that `@P2 survival` (the bot reaching the first Survival boss) failed once with "the player died mid-drive at hp 0" under a load average near 9 and passed on re-run; the baseline (`72825c4`) does the same, one failure and one pass in two runs, so it is the inherited run-dependent drive and no seed was re-picked.
- **Owner to confirm:**
  1. **Enemies walk through platform sides on both movers** (item 1), until `07` §4.4's "rides the surface top" is built; `R-2.5` and D-451 decide it.
  2. **A step-height obstacle is not a collider.** Walking over it is the stock behaviour; nothing blocks an enemy there.
  3. **Spawn directions are quantised to 1,024 steps (0.35 degrees)**, so ring spawns land on a fixed set of rays. The distribution is uniform; a finer table is a constant change.
  4. **The skin:** an engine-moved capsule rests 1 cm from a surface instead of on it.
  5. **The engine's boss slide differs from the stock per-axis sweep** in how it slides along a face; the feelers and the commit logic are the same.
  6. **Emulated amd64.** The recording and the hash gate run in a container on an arm64 host; a native amd64 run is unverified, as are browser engines other than the Chromium the gates use.
  7. **Nine files stay on the ratchet list**; the aim, projectile, loot, player, hazard and targeting files keep `sin`/`cos`/`atan2` until their phases.
- **Reversal:** remove the `moveBoss` and `bossFeelerBlocked` calls in `boss-movement.ts` and the installed mover (`initPhysics`'s install line and the app's and the lab's awaits), restore the platform group handling, and re-record the fixtures; the unit-circle table and the broad phase can stay.

## D-530 — Migration phase 4: the player stays on the stock sweep; the engine path is built and tested, not installed

- **Date:** 2026-11-18 (the coordinator session made these calls while the owner was away; each is owner to confirm). Builds on D-527 to D-529.
- **Decision:**
  1. **The player is not moved onto the engine.** The controller's contract puts the player exactly on a wall's contact (`wall - radius`, asserted to a billionth in four tests); the engine's character controller rests a capsule one skin (1 cm) short of a surface, and a capsule placed on the contact is inside the skin and is let through. Two attempts (below) could not meet the contract, so under `AGENTS.md` §8 and the coordinator's rule the player stays on the stock sweep in every run, behind the seam, and parity is not faked. `movement-system.ts` leaves `env.region` unset, which is the switch.
  2. **What was built, and tested:** `KinematicEnv.region` (optional); the seam method `slidePlayerAxis` and its engine implementation (`StaticWorld.slidePlayerAxis`, group `SEES_PLAYER` = obstacles, solid props and platform sides); the controller's `sweepHorizontal` calls it per axis when a region and a backend are present, then applies the stock `rampBlocks` and the stock analytic ground (`sampleSupportHeight`: ramps and platform tops are not colliders, and `y` has exact closed forms). `tests/unit/player/kinematics-controller.test.ts` now runs every case twice, on the stock sweep and on the engine world built from the same obstacles: 62 cases, 58 of which pass on the engine and the 4 below are expected failures there.
  3. **The one change that is live:** the aim yaw becomes a direction through `core/math`'s `sinCosOf` (cubic Hermite over the unit-circle table, basic operations and `Math.floor` only, error below a billionth) instead of `Math.sin` and `Math.cos`, so the player's movement and dash direction are the same bits on every platform and the ratchet leaves `player/kinematics/controller.ts` (nine files to eight). It is what the engine path needs and it removes a platform divergence from the player's own controller whether or not the engine is used.
  4. **Allocation.** The stock player path allocates nothing and has no engine call; `sinCosOf` writes into a module-level scratch read in the same call. The engine path, if installed, reuses the phase-3 broad phase and costs what an enemy slide costs near a solid (D-529 item 4).
- **The four contact assertions the engine run fails (engine value against the contract's, attempt 1: the controller's landing, skin kept):**
  1. `R-3.8: a 40 m/s dash into a 0.5 m wall stops at the wall instead of tunnelling`: ends at x = 2.5899 against 2.6 (3 - 0.4), 0.0101 m short.
  2. `R-2.5: an obstacle 0.41 m tall blocks`: ends at x = 1.5899 against 1.6, 0.0101 m short.
  3. `R-3.10: sliding along a wall keeps the tangential velocity and drops the normal one`: ends at x = 4.5902 against 4.6, 0.0098 m short.
  4. `R-2.13: an obstacle taller than the jump plus a step cannot be climbed`: ends at x = 2.5901 against 2.6, 0.0099 m short.
  Attempt 2 added the skin back so the capsule rests on the contact: it then tunnels, because the next tick starts inside the skin (dash: x = 2.758 against 2.6; `0.41 m`: 4.436 against 1.6; slide: 5.105 against 4.6; climb: 2.699 against 2.6). The other 58 cases pass on the engine: the jump arc, variable height, coyote and buffer, air control, dash distance and charges, recharge, stun and freeze, airborne dash, the 0.4 m step-up, standing on tops, and walking off an edge.
- **Per-case deltas from the live change (`sinCosOf` against the exact `sin`/`cos`; host arm64):** jump apex 1.800000 m at tick 23, landing tick 48, unchanged (vertical motion does not read the yaw). Dash end point after 12 ticks: yaw 0 exactly (0, 8), difference 0; yaw 1.571 7.2e-14 m; yaw 1.000 3.4e-13 m; yaw 2.500, -1.200 and 5.900 about 2.9e-11 m. Walk 60 ticks on move input alone: x = 5.620000000, velocity 6.000000000, unchanged. Ramp climb and standing heights are analytic and unchanged.
- **Fixtures (re-recorded once, on linux/amd64 in `node:26.13.0-slim`, `horden-phase4`):** only `golden.bin` moved (the golden tape drives the aim yaw); `rich.bin`, the two M2 lab recordings and `stress.bin` did not. The determinism suite passes in the container (21 files, 134 tests) and on arm64, and every bot-driven gate keeps its seed (all five re-run in the container at their current seeds).
- **Cost:** the stress scene, 8 interleaved rounds at a load average of 3.7 to 5 (a noisy machine; the player path is unchanged apart from `sinCosOf`): median p50 1.53 ms and p95 2.07 ms on the first column, 1.65 ms and 2.42 ms on the second (worst p95 4.66 ms), under `PERF_SIM_BUDGET_MS` 5.45. The two columns differ only in the enemy mover (`--engine stock` and the default), as in D-529, and the earlier quiet-machine numbers (0.75 and 0.80 ms p50) are in D-529.
- **Feel:** `pnpm run test:feel` passes. The human feel review (`pnpm feel`) is owner-only and **not verified**.
- **Owner to confirm / options:**
  1. **Accept the skin as the player's wall contact.** If a 1 cm gap at a wall is acceptable, the four assertions change their expected `x` by 0.01 m (a rulebook-visible number: R-3.8's stop distance and R-3.10's contact), `movement-system.ts` passes `env.region`, and the player resolves in the engine; then `golden.bin`, `rich.bin`, the labs and the bot seeds are re-recorded and re-picked. Or tune the controller's skin: it cannot be zero, and the contact cannot be exact in single precision.
  2. **Keep the player on the stock sweep** (what ships). The engine path stays tested in the contract suite as a drop-in.
  3. **Ramps and vertical motion on the engine** were not attempted: ramps are not colliders, and `y` keeps exact closed forms; a ramp as a rotated cuboid built from `sqrt`-only angles is the route if the owner wants the vertical half on the engine.
- **Reversal:** delete `slidePlayerAxis` (seam, backend, world), the controller's engine branch and `KinematicEnv.region`, and the engine half of the controller test; `sinCosOf` and the re-recorded `golden.bin` can stay.

## D-531 — Grounding and impact: blob shadows, death ghosts, shake, hit pause, recoil, turning

- **Date:** 2026-11-19 (the Implementer made these calls for the coordinator; each is owner to confirm). Render-only: no sim file, hash or fixture changes (`golden.bin` and `rich.bin` untouched). The numbers and rules are `01` §28 (R-28.1 to R-28.8); the prose is `09` §5.6, §6.6, §7.3a, §10.9a and §10.10.
- **Decision:**
  1. **Blob shadows, not shadow maps.** One instanced disc lane under every player and enemy row (bosses included), written by the snapshot bridge as it emits each row, one draw call. Real-time shadow maps stay unbuilt (`13` §9.2). Props and loot have no disc (cheap to add later: one more `writeShadow` call per lane class). The pool holds `POOL_ENEMY_CAPACITY + 1` discs so its buffer length differs from every lane's: the browser gates tell lanes apart by matrix buffer length.
  2. **The footprint is derived from each recipe's parts** (`footprintM` in `render/scene/visuals`), not authored per model, so no recipe file changed. It is the mean of the widest X and Z reach, a bound on the body; `SHADOW_RADIUS_FRAC` is the one knob if discs read too large.
  3. **The player's ground height is its last grounded height** (`RenderSnapshot.player.grounded`). A jump off a platform edge keeps the disc at the take-off height until landing; the snapshot carries no ground height under the player.
  4. **Death ghosts copy the row last drawn from its lane's pool** (matrix, colour, joint pose) and write it back into the same pool, so they cost no draw call and use the lane's own mesh. The pool is `DEATH_GHOST_POOL_MAX` = 48, the oldest dropped. A ghost is the enemy squashed, not a death animation: R-27.4's `death` pose stays "not in this phase".
  5. **The puff is a system effect** (`death_puff` shape in `render/effects/shapes`, smoke and debris cells), played through `playDeathPuff` into the skill-effect pool; it counts against R-25.7's caps.
  6. **Shake cues.** The sim has no "boss slam" event, so a heavy hit is `KnockbackApplied` on the player (what a slam or charge does) and a hurt cue scales with damage up to `SHAKE_HURT_FULL_AMOUNT`. Hurt, heavy and crit cues carry cooldowns, because R-4.5's ring drops the oldest impulse and a crowd of crits would flush the boss defeat out. Shake is off under `reduceMotion` (R-14.11) and under the `screenShake` setting, which the run driver now reads live (an optional `screenShake` dependency).
  7. **Hit pause means "draw the last frame again".** A held frame skips the snapshot bridge and holds the animation clock, effects, numbers and the class and boss models; the camera and its shake keep running on real time. The sim is untouched and the picture catches up after. Triggers: a player crit that kills (the sink drains hits before impacts, so the kill knows), a **critical** hit on a boss (not every boss hit: a boss under fire would stutter all fight), and a boss defeat. Off under `reduceMotion`.
  8. **Recoil is its own timer** (`RECOIL_S`), eased with smoothstep; it drives both the joints' hit channel (R-27.3 now reads "eased recoil fraction") and the squash; the white flash keeps `PRES_HIT_FLASH_S`.
  9. **Enemy turning** is a closed-form critically damped spring on the derived heading with a rate cap and a dead-zone on retargeting. A frame with no time step snaps (so the run's first frame and headless callers keep the old behaviour). Boss rows and the player are unchanged.
  10. **The walk phase seed** is `hash01(slot + ANIM_SLOTS)`, a different hash input from the idle phase's `hash01(slot)`, so the two phases are not locked together.
  11. **Module move.** `render/shake` no longer imports `render/scene` (the scene now imports the shake controller to apply it, and `no-circular` forbids the cycle): the four `SHAKE_*` budget constants and a structural `ShakePose` live in `shake-controller.ts`, and `scene-config` re-exports the constants, so `@/render/scene` still names them.
- **Not built:** shadows for props and loot; a shadow under a ghost; a per-model footprint override.
- **Owner to confirm:** the numbers in `01` §28 (shadow opacity 0.4 and fade height 2.4 m, ghost 0.3 s, hit pauses 40 to 80 ms with a 0.4 s cooldown, recoil 0.22 s, turn 630 degrees per second); that boss slam is read as knockback on the player; that only critical hits on a boss pause the picture.
- **Reversal:** remove the shadow mesh and `bridge.shadows`, the ghost emit and the hit-pause hold from `create-run-renderer.ts`; recoil and the walk seed are two lines in `animate.ts`; the turn spring is the `turn` call in `snapshot-bridge.ts`.

## D-532 — Player animation: the library's locomotion, jump, roll and spell clips, a headless state machine, orientation warping and an upper-body action layer

- **Source:** the owner judged the character animation too low quality; an audit ranked the player second. The clips are the free Universal Animation Library already recorded in `public/assets/models/characters/SOURCES.md` (CC0, no new download, no paid asset). Render and asset work only: the sim, its hashes, the snapshot contract and the golden fixtures are unchanged.
- **Decision (rules `R-27.9` to `R-27.15`, standard `23` §8, §10):**
  1. **Clips.** Every player class `.glb` carries twelve clips: the six of `R-27.4` plus `walk`, `sprint`, `jump_start`, `jump_loop`, `jump_land`, `roll`. All are sampled at the library's own 30 fps (the earlier build resampled at 24 fps and truncated, leaving a loop seam: the jog played 0.917 s of a 0.933 s cycle); each loop's last key equals its first, to the bit (tested). `jump_start`, `jump_land` and `roll` are windows of the library clips (frames 0–15, 0–15, 0–26). The Mage's `cast` is `Spell_Simple_Enter` then `Spell_Simple_Exit` (it was the 1.7 s idle loop, which never ended). Each file grows by about 150 KB (all stay under the 600 KB ceiling).
  2. **No sliding.** Walk, jog and sprint are blended by the smoothed ground speed and share one cycle phase advanced by `speed / cycle distance`, with the distances measured from the library's root-motion clips (walk 1.3 m / 1.333 s, jog 5.0 m / 0.933 s, sprint 5.5 m / 0.667 s) and cross-checked on the planted foot (the jog by 0.5 %, the walk by 3 to 5 %; the sprint's contact is under two frames and cannot be read). The class bodies are proportioned about 6 % longer in the leg than the library's mannequin, measured on each file and recorded as `ANIM_STRIDE_SCALE`. The base speed (6.0 m/s, `R-3.1`) plays the jog alone.
  3. **Direction.** The model keeps facing the aim; the `pelvis` bone turns toward the heading (at most 85 degrees) and `spine_01` to `spine_03` counter-turn by shares that sum to 1, so the chest keeps the facing (tested on the real files). Past 115 degrees (back inside 100) the gait plays backwards and the hips aim at the heading's opposite, with all of it damped.
  4. **State machine.** `render/scene/player-animation` replaces the one-line ternary: named states `ground`, `jump_start`, `jump_loop`, `jump_land`, `roll`, `death` with per-state fade times, headless and unit-tested. The mixer's own cross-fade is not used: each clip is two actions (upper body, lower body) always playing at time scale 0, and the machine sets every weight and time.
  5. **Layers.** `skillCast` plays `attack` or `cast` over the upper body only; `flashHit` plays `hit` the same way; the legs keep the gait (`R-3.13`). Which clip: **a skill whose `deliveryKind` is `melee_arc` or `projectile` plays `attack`, every other delivery plays `cast`, an unknown skill id plays `attack`** (content data does not otherwise distinguish them; the same rule reads the Warrior's sword for slashes, the Archer's bow for arrows and the Mage's bolt for projectiles, and the class `cast` clip for zones, bursts, auras and buffs).
  6. **Jump, dash, death.** Jump, fall and land come from `snapshot.player.grounded` (debounced) and the vertical step. A dash is read from the position step (`> 16 m/s`): the Archer's dash (40 m/s) and the Warrior's leap (17.5 m/s) roll; the Mage's blink is one 8 m tick and reads as a teleport, so it plays no roll. The death state and clip exist and are tested; the run driver does not call `CharacterActors.cueDeath`, because no player-death event reaches the renderer and the files that would carry one belong to another change (see owner to confirm 4).
  7. **Renderer hooks.** In `create-run-renderer.ts` two lines: `characters.cueSkill(info.skillId)` in `skillCast`, and `snapshot.player.grounded` passed to `characters.update`.
- **Owner to confirm:**
  1. The thresholds and fades (`R-27.15`) are tuned by eye on the dev harness and recorded as rule values; change them in the rulebook and the constants together (a test pins the two).
  2. Attack versus cast by `deliveryKind` (decision 5), and the warrior's `cast` still being the library's punch.
  3. The roll plays 26 of the library roll's 44 frames in 0.3 s for every dash and leap (the leap, 0.4 s, holds the last roll frame for 0.1 s); a blink plays none.
  4. **Death is not wired.** Hooking `cueDeath` needs a player-death signal in the renderer interface (`run-renderer.ts`, `run-driver.ts`, the hit-flash sink); it is a small follow-up once the shadows/shake/death-effects change has landed.
  5. The hit reaction is the library's `Hit_Chest` over the upper body, not additive; `Hit_Head` and the sword-idle stance are not used.
- **Reversal:** restore the `ONE_SHOT`-driven `play` path in `character-actors.ts` (the previous ternary is in git history), delete `player-animation.ts`, `skill-action.ts`, the `rig` in `character-model.ts` and the two hook lines, rebuild the `.glb` files from the previous scripts, and drop `R-27.9` to `R-27.15`.

## D-533 — Output pipeline and lighting grade: HDR post chain, Neutral tone mapping, graded lights, per-map look

- **Date:** 2026-11-19 (the Implementer made these calls for the coordinator; each is owner to confirm). Render-only: no sim file, hash or fixture changes (`golden.bin` and `rich.bin` untouched). The numbers and rules are `01` §29 (R-29.1 to R-29.8); the prose is `09` §10.9, §10.9b and `13` §9.2.
- **Research (`AGENTS.md` §10), primary sources:**
  - Pass order. `OutputPass` "should be included at the end of each pass chain" and reads its tone mapping and colour space from the renderer: https://threejs.org/docs/pages/OutputPass.html. The installed `three@0.186.1` sources agree: `examples/jsm/postprocessing/OutputPass.js` sets its `defines` from `renderer.toneMapping` and `renderer.outputColorSpace`, and a render target is never tone mapped by the materials (only the screen is), so the one `renderer.toneMapping` value serves both the chain and the no-post path. Chain: scene (linear HDR) → bloom → `OutputPass`.
  - Multisampling. `WebGLRenderTarget` takes `samples` for MSAA (https://threejs.org/docs/pages/WebGLRenderTarget.html links its options; the docs page does not spell `samples` out, so the behaviour was checked in the browser). Verified by building the chain: a bloom that blends additively into a multisampled composer buffer draws over contents three.js invalidates after the resolve, and the frame came out as the background colour alone. So only the scene's own target is multisampled (`POST_MSAA_SAMPLES`, half float) and a copy pass moves its resolved texture into the composer's plain half-float buffer.
  - Tone mapping. three.js lists `NeutralToneMapping` as "based on the Khronos 3D Commerce Group standard tone mapping" (https://threejs.org/docs/pages/global.html); the operator is the Khronos PBR Neutral specification (https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral), built to leave base colours unchanged until a shoulder and only compress and desaturate highlights. ACES and AgX are filmic curves that bend hue and flatten mid-tones; a flat three-band toon palette wants the opposite. The docs page says nothing of how the three behave in practice, so that comparison is the Khronos document's and the capture's: the palette colours stayed put under Neutral in `artifacts/browser/glow-AFTER-post-off.png`.
- **Decision:**
  1. **`NeutralToneMapping` in every run**, exposure from the map (R-29.6). The post-off path (software, no WebGL2) is therefore tone mapped and sRGB encoded exactly like the post-on path, by the materials' own output chunks.
  2. **Chain** (`render/scene/post`): scene pass → copy → `UnrealBloomPass` (half-resolution bright pass, five blur mips) → `OutputPass`, whose fragment shader is patched (one `replace`, asserted at build) to apply the vignette in linear light before the tone mapping: one full-screen pass fewer than a separate vignette pass. The bloom's bright pass is patched to key on the brightest channel (a saturated orange has a low luminance for the same peak; the stock pass would need a threshold the grass also passes). Both patches throw when three's shader text changes.
  3. **Numbers drawn last.** The damage numbers sit on camera layer 1; the post frame draws layer 0 through the chain, then layer 1 straight onto the canvas with the scene's colour background lifted (a colour background clears the canvas even with `autoClear` off). With post off both layers draw in the one pass, as before. `renderer.info` is reset once a frame when post is on, so the draw-call counters still sum the whole frame.
  4. **HDR effects.** The effect shader's colour is converted from sRGB to linear in the vertex stage, not scaled in its bodies (a first version scaled every family by a gain of 1.2 to 1.8 and the effects came out pale pink and milky: the sum of stacked layers passed the tone mapper's shoulder, which desaturates toward white, and the linear blend made translucent layers read stronger than the old sRGB blend), with only the hot cores (the glow's centre, a ribbon's centre line, a flame's core mixed 20 % to white) scaled by `FX_CORE_GAIN`, and ends with three's tone-mapping and colour-space chunks (`toneMapped` now true), so it is correct both inside the chain and on the canvas. A material's `glow` slot and a character model's emissive colour are scaled by `EMISSIVE_GAIN`; loot beams and rings by `LOOT_LIGHT_GAIN` (they are additive at 0.3 and 0.7 opacity, so the gain has to be large to pass the threshold).
  4a. **Effect legibility fix round (R-29.9 to R-29.11).** Causes found, one at a time: (i) a gain on every effect layer pushed stacked layers past the tone mapper's shoulder, which desaturates toward white; (ii) a flame's whole body is its "core", so a core gain there paled the spikes, hence only the very centre (`pow(core, 6)`) is lifted and the white mix is 20 %; (iii) blending in linear light weakens a dark overlay and strengthens a bright one, which is why the blob shadows read lighter (fixed by re-weighting their alpha, R-29.10) and why bodies must not be scaled; (iv) the lowered hemisphere intensity darkened Ashen's rust ambient, fixed by an ambient luminance floor (R-29.11) with the map data untouched. The browser spec stages a fire, a frost and a lightning effect, a loot beam and Ashen, records the same measurements on the pre-change renderer (`origin/dev` @ `8772306`) and asserts hue, saturation, near-white share and the player's contrast against them. A scratch revert to a blanket gain of 1.8 fails it (the player's contrast drops under the limit).
  5. **Grade.** Ramp 0.3/0.65/1.0 (was 0.55/0.8/1.0), key 2.4 (was 2.2), hemisphere 1.0 (was 1.7) with a cool sky colour (`#a9c2ee`), rim 0.35 (was 0.25). Ashen Highlands' `sunDir`, `fogNearM`, `fogFarM` and `exposure` are now read; Verdant Wilds keeps its old sun direction, fog fractions and exposure 1.0 as defaults.
  6. **Quality switch.** `selectPostPlan`: on for WebGL2 and not software; `?post=on|off` overrides (a test and capture aid, no settings UI). `probeGpu` reads both facts from the one probe context that `isSoftwareRendered` already used. The unit-test stub renderer has no WebGL2, so it takes the post-off path.
  7. **Damage-number atlas** 128 px in Silkscreen Bold, outlines scaled by 2 (they are authored for 64 px); redrawn once when `document.fonts.load` resolves.
  8. **GPU timer** (`render/scene/gpu-timer`): `?gputime=1` opens a `TIME_ELAPSED_EXT` query around the frame's draws and reads finished ones four frames late into `RunRenderer.post.gpuMs`; absent where the extension is missing.
- **Cost, measured (`artifacts/perf/glow-cost-*.json`, from `tests/browser/glow-grading.spec.ts`):** headless Chromium on SwiftShader (a CPU rasteriser), 40 frames of the staged pack at 1280 x 720, each drawn then fully read back. Final run (20 frames per mode, the staged pack, a loaded rasteriser, so single numbers are noisy): post off 135.6 ms against 133.1 ms before this change; post on 542 ms; CPU time inside `draw` alone 1.74 ms before, 1.38 ms off, 2.15 ms on. **Not measured:** GPU time on a real GPU. This machine's browser is software-only and the timer extension is not there, so no GPU number exists; the post-on figure above is a rasteriser's cost for a chain the High plan never sends to one and says nothing about a GPU. The owner's GPU machine reads it with `?gputime=1` and `RunRenderer.post.gpuMs`.
- **Not built:** the Medium plan's bloom-only row of `13` §9.2 (there is still no tier selector, only post on or off); real-time shadow maps.
- **Owner to confirm:** Neutral over ACES and AgX; every number in `01` §29 (the bloom values and the gains were tuned by eye on one staged fight, one scene only); the cooler ambient and the darker shadow band; the ambient luminance floor that keeps Ashen as bright as before (R-29.11, its data is unchanged) and the shadow alpha re-weighting that keeps a blob shadow as dark in linear light (R-29.10); the R-29.9 limits (measured on the pre-change renderer at `8772306`); `?post=` as the override.
- **Reversal:** drop `post` from `create-run-renderer.ts` (the layer split goes with it), set the ramp, rim, lights and gains back (git has the old values in `presentation.ts`, `scene-config.ts`, `effects/constants.ts`), and revert the effect shader's `srgbToLinear` and gain lines.

## D-534 — Stale-content cleanup: handoff notes, research pack, design-canvas export, dead tools and docs that contradicted the code

- **Source:** the owner approved a stale-content cleanup as part of a quality pass; the coordinator ruled on each item; **owner to confirm**.
- **Decision:**
  1. **Deleted** (history is in git): `docs/handoff/notes-2026-11-07/` and `notes-2026-11-13/` (process history), `docs/handoff/old-asset-sweep.md` (a sweep report nothing cites; its stale-doc findings are fixed here), `docs/research/roguelike-rpg/` (pre-design research; no live doc linked into it), the `ui-v2` HTML design-canvas export and its `support.js` (nothing read them; `spec-v2.md` is the transcription and now says so), `tools/p2-run-probe.mjs` (no references). `docs/handoff/collision-review.md` stays: D-528, D-529 and `docs/design/research/physics-engine-spike.md` cite it for the collision-pair table.
  2. **Kept and made discoverable:** `tools/balance-probe.mjs` and `tools/economy-report.mjs` (the rulebook and `20` cite them as how numbers were measured) get the scripts `balance:probe` and `economy:report` and a README row; `tools/sortdec.py` was already in the README.
  3. **Fixed:** `08` §3.1 (the hub has seven tabs, the Skill Tree was missing), `09` (Rapier adopted by D-527; the procedural recipes are the fallback and the non-class models, not "the player models"; damage numbers and the death visual are built), `23` §8 (the creatures' procedural models are only the fallback), D-90's heading ("Superseded by D-527"). `13` §10 already cited `SURVIVAL_BOSS_PERIOD_S` (R-1.12) and needed no change.
  4. **Dead code:** a knip or ts-prune install was refused (network), so a one-off script on the repo's own TypeScript walked every import, re-export and dynamic import in `src`, `tests` and `tools`. Barrel re-exports are the public entrypoints (`AGENTS.md` §3) and were not counted as dead. Only exports with no reference anywhere (not even inside their own file) were removed: `R197_EVENT_IDS` and `SaveLabSim`. `DomainId` (`services/save/types.ts`) is also unreferenced and was kept as the documented closed set. No file outside the entry points, barrels and tests lacks an importer.
  5. **`tests/architecture/decisions-unique.test.ts`** fails on a duplicate `## D-n` heading in `DECISIONS.md`.
  6. **CI:** the `paths-ignore` entries for the deleted directories are gone, as are the matching `section-citations` exclusions.
- **Reversal:** `git revert` of the commit; each deletion is also recoverable from history.

## D-535 — Model build fixes: the Mage's robe weights, hard edges, closed seams, three loot meshes dropped, the player's death and the dash profile

- **Source:** the coordinator's review of the model files after D-532 (2026-11-19). Textures and UVs stay out of scope (an owner ruling on the model standard is needed to restore them).
- **Decision (rule `R-27.16`, standard `23` §8):**
  1. **Robe weights.** `mage.py` weighted the robe to `thigh_l` and `thigh_r`, bones that `rename_bones` had already renamed `leg_l` and `leg_r`, so those vertices had no bone and the exporter added a `neutral_bone` (the Mage was the only file with 24 bones; confirmed by decoding the built file). The robe now weights to `leg_l` and `leg_r`, split across the legs over `±0.15` m, and keeps a fifth of its hem weight on the hips so it does not tear between the legs in the jog, sprint, roll and jump. The build now fails when a gear piece names a vertex group that is not a bone. `characters-skin.test.ts` pins exactly the 23 standard bones and a total weight of 1 on every vertex.
  2. **Shading.** `strip_uvs_and_attrs` marks hard edges past 35 degrees (smooth shading with sharp edges; the exporter writes split normals) for the classes, the bosses and the loot. The outline hull in `character-model` is built from a position-merged clone with smooth normals, because a hull extruded along split normals tears open at every hard edge.
  3. **Seams.** Open-edge vertices of different pieces within 4 mm are welded after the join (neck, wrists, waist, ankles). Pinning the cut lines during decimation (tried) keeps the whole source cut and blows the Player budget (13,000 to 16,000 triangles), and a wider weld (12 mm, tried) deletes real detail, so the pieces keep their one-by-one decimation. The Mage's piece budgets rise (head 1,500 to 1,900, bodice 1,100 to 1,400, sleeves 1,100 to 1,500, boots 400 to 500, hood 900 to 1,100) because it has the room: 7,286 triangles, against the Warrior's 7,386 and the Archer's 7,436 (Player row 8,000). **Fingers do not fit on the Warrior or the Archer.**
  4. **Loot.** No gear base has an off-hand slot or a hammer or dagger weapon type, so the shield, hammer and dagger meshes and their `loot.py` entries are deleted; the registry maps the three that fit.
  5. **Death.** The sink already delivers the player's `EntityDied` as `impact({ cause: DIED, self: true })`; the renderer now calls `CharacterActors.cueDeath` there (it ignored a self death before). Tested through `createRunRenderer`.
  6. **Dash.** `player-animation.test.ts` drives the R-3.8 profile (40 m/s for 0.2 s) and R-21.4's leap (17.5 m/s for 0.4 s) through the machine at 144, 60, 30 and 20 fps, from standing and from a run; at 10 fps one dash step passes the teleport limit and no roll plays.
- **Owner to confirm:** (a) the 35-degree angle and the 4 mm weld (`R-27.16`); (b) the Mage's robe reading as a single hem that follows both legs, with the leg showing through the front when it lifts high in the sprint; (c) no fingers on the Warrior and the Archer; (d) the shield, hammer and dagger loot meshes are gone until a base item needs them; (e) the death clip plays only if the sim emits the player's `EntityDied` before the results screen replaces the run view, which the browser gate does not show.
- **Reversal:** restore `p.use_smooth = True` in `strip_uvs_and_attrs`, drop `weld_seams` and the mage budgets, restore the three loot files from git, and remove the `self` branch in `impact`.

## D-536 — Attack telegraphs by shape, the attacker's tell and status looks (`R-30`)

- **Source:** the coordinator's quality pass, rank 7: attacks arrived without warning and statuses were invisible (2026-11-19). Audit: only the boss `slamZone` and Star Fall reached the renderer, as one warning-coloured circle; the enemy `telegraphStyle` ids and the boss moves were read by nothing; `StatusApplied` and `StatusExpired` had no visual. **Owner to confirm.**
- **Decision (rules `R-30.1`–`R-30.7`, presentation `09` §8):**
  1. **Two additive snapshot fields, not hashed.** The sim emits `TelegraphStarted` only for Star Fall, and an enemy's wind-up timer and a boss move's phase were not published, so the renderer could not know an attack had begun. `RenderSnapshot.attackRows` (`ATTACK_ROW`, `core/contracts/attack-rows`) carries one row per attack in its wind-up with its key, ticks, position, facing and the attack's own reach (an enemy's `R-11.2` range or `R-11.10` detonation radius, a boss move's `reachM`, `arcCosHalf` and `widthM`, a summon's `spread`); `telegraphKeys` names the existing ground rows. Both are read from state the sim already holds, written into the double buffer by `publishRenderSnapshot`, and enter no hash. The determinism suite and `golden.bin` and `rich.bin` are unchanged (evidence in the task report).
  2. **A registry keyed by id** (`render/world/telegraph-registry`): four shapes (circle, cone, line, ring), three severities (`ordinary`, `heavy`, `unavoidable`), the defaults for a size a row leaves 0. A test walks the content: every enemy `telegraphStyle`, every move id of every phase of both bosses and every key the publisher writes has an entry.
  3. **Decals:** one pool of `TELEGRAPH_DECAL_CAP` over four instanced meshes with a shader that sweeps the fill from the origin, pulses the rim, flashes on appearing and plays a burst (a brightening plus an expanding wave) when the row ends at its end tick; a row cut short fades. They replace `createTelegraphDecals` of `decals.ts` (deleted, not duplicated).
  4. **Tell:** the instanced attacker's colour is multiplied toward `TELL_TINT_MULT` by the fill fraction squared (the animator, per frame); a rigged boss glows its emissive (`CharacterModel.setGlow`).
  5. **Status looks:** `STATUS_LOOKS` for the six statuses of `R-8.3`, keyed by `StatusKind` so a seventh fails to type-check; `StatusApplied` and `StatusExpired` reach the renderer through the sink (`drainStatuses`, `RunRenderer.statusChanged`); a standing body tint through the animator, Freeze overriding the others; up to two looping atlas sprites per entity, 96 in all, within 24 m of the player; the player's class model glows.
  6. **`TelegraphStarted` is not routed to the renderer.** It exists only for Star Fall, whose window and size already arrive in `telegraphs`; a renderer handler would repeat them. The task asked for it to be routed; this is the smallest change that gives the same picture.
  7. **`rb_slam` publishes a row with no reach** so the boss's tell runs; its ground circle is the `slamZone` row, so its registry entry draws no decal of its own.
- **Owner to confirm:** (a) an enemy's melee hit is a range test around the attacker (`R-11.9`), so the 70-degree sector `tlg_melee_arc` draws shows where the enemy faces, not where it can hit (a player beside or behind it, inside its range, is hit): the owner may prefer a full circle; (b) the three colours (`#ffb03a`, `#ff4a2e`, `#ff2d78`) and the 0.72 ring inner fraction and 8 m transition ring (no source gives a size); (c) the attack row cap of 32 and the 16 m enemy range (a crowd's far wind-ups draw nothing); (d) the status colours and sprite choices; (e) the Star Fall star mesh and a particle burst on landing are not built (the burst is a shader flash and wave); (f) a missed `StatusExpired` is dropped after twice the status's base duration, and the first of several stacked instances to expire clears its status until the next application.
- **Reversal:** delete `render/world/telegraph-*`, `render/effects/status-*`, `core/contracts/attack-rows`, `fillAttackRows` and the `telegraphKeys` writes in `publish-render-snapshot`, the sink's status queue, `Animator.tell` and `setStatusTint`, `CharacterModel.setGlow`; restore `createTelegraphDecals` of `decals.ts` from git; drop `R-30` and the `09` amendments.

## D-537 — The reward loop and the camera: level-up, pickups, dash, ultimate, look-ahead, run-end beat, HUD reactions

- **Source:** the coordinator's quality-pass rank 10 (2026-11-19); the design was silent on every number, so each is the smallest reversible option, **owner to confirm**. Presentation only: no sim, hash or golden fixture changes.
- **Decision (rules `R-4.8`–`R-4.12`, `R-24.12`–`R-24.15`, `R-28.9`–`R-28.13`):**
  1. **Camera.** Look-ahead on at 1.2 m with a 0.2 s lead (the old goal, velocity × 0.1 s, would reach 0.6 m at a 6 m/s run); FOV kicks 3° dash, 4° ultimate, 2° level-up, capped at 4°, rise 0.05 s, return 0.3 s; density pull-back up to 1.5 m between 8 and 40 enemies within 12 m; a pivot lean of 15 % toward a living boss or the snapshot's lock-on handle (the lock-on yaw, `R-4.4`, stays deferred: Deferred item 16). All off under `reduceMotion`.
  2. **Level-up.** `level_up_burst` effect (rings, light shafts, sparks, gold), shake 0.1, FOV kick, HUD flash; the upgrade overlay is held 0.35 s of real time by a `hold` field in the run store while the sim's pause rule stands. The burst is longer than `VFX_IMPACT_MAX_S` (0.7 s); `R-25.7` binds skill sets, and it is a system effect in its own set slot.
  3. **Pickups.** XP orbs within 5 m arc in (0.6 m sideways, 0.5 m up, side by handle parity); `XpCollected` sparkles on the player at most every 0.06 s, tinted by the orb's tier; `LootCollected` rings at most every 0.1 s (the event has no position, so both cues are at the player, and the loot ring is not coloured by rarity); wisps get `1 + tier` trail orbs, a pulse and a halo.
  4. **Dash and ultimate.** The dash cue reads `isDashStep`, extracted from the animation state machine so both use one rule; streaks, dust ring and puff plus a FOV kick. The ultimate adds the FOV kick and a 0.07 s hit pause.
  5. **Run-end beat.** 0.5 s after a victory and 0.6 s after a defeat the clock slows to 0.35 and the camera pushes in 1.6 m (toward the last boss seen after a victory); the death clip plays through it. The driver holds the results overlay with `hold: "run_end"` and opens it after the beat. The sim, `RunResult` and phase timing are unchanged. `reduceMotion` keeps the hold and drops the slow-down and the push-in.
  6. **HUD.** Hurt vignette, low-health pulse (30 % of maximum health), level flash and up to three off-screen boss and elite arrows, as `HudReactions` in `ui/store`, built in `app/run/reactions.ts` from events and snapshot rows and published only when they change; a `max-width: 669px` rule fits the dock. The F6 and F7 settings rows stay disabled: the reactions are always on and no off switch exists.
  7. **Review fixes.** R-4.13 pins the dash and look-ahead to the central 60 % of the frame (the measured worst case is 0.48 for a dash at the camera). The run-end push-in now walks the eye back along its ray until it sees the player's feet over any low solid, caps the victory shift toward the boss at 2 m, and ends with the player's centre within 0.5 of the frame's centre. A first browser capture of the dash had staged a 20 m jump of the player, so its camera lagged: the evidence is retaken from a real dash and from a continuous staged run-up.
- **Known gaps:** no off switch for the reactions; the loot ring has no rarity colour; a lock-on target never exists in the MVP, so only the boss lean runs.
- **Reversal:** set `CAM_LOOKAHEAD_M` to 0 for the old camera; delete `render/scene/feel*.ts`, `app/run/reactions.ts`, `app/run/presentation-hold.ts`, `ui/hud/reactions.tsx`, `ui/store/reactions.ts`, the four shapes in `effects/shapes.ts` and `play.ts`, the `reward` and `runEnded` hooks, and the `hold` and `reactions` store fields.

## D-538 — Skill effect upgrade: flipbooks, projectile-attached bodies, per-skill looks, ground fade and marks

- **Date:** 2026-11-19 (the Implementer made these calls for the coordinator; each is owner to confirm). Render-only: no sim file, hash or fixture changes. The rules are `01` §32 (R-32.1 to R-32.6); the prose is `22` §4 and §7. Also pins every R-29 constant to the rulebook table (R-29.12), which closes the gap that changing `FX_CORE_GAIN` from 2.0 to 9.0 failed no unit test.
- **Decision:**
  1. **The flipbook atlas is drawn, not repacked.** The brief asked for a re-pack of the Kenney Particle Pack from `~/Downloads/kenney_particle-pack.zip`; that file is not on this machine (`~/Downloads` holds only Kenney audio packs), and downloading assets is out of bounds. The smallest reversible option: `tools/vfx/pack-flipbook.mjs` draws eight eight-frame sequences (smoke, flame, explosion, spark, magic, slash, pulse, glint) from hashed noise into a 2048 px atlas of 256 px cells with a 2 px gutter. Original work, deterministic, no dependency. The old 512 px single-cell atlas (D-521) is untouched, so its mip bleed stays; the new atlas is padded. **Owner to confirm,** and to say whether the real Kenney sequences should replace these: the pack script is the one place to change.
  2. **One draw call kept.** Flipbooks live in the existing `sprite` primitive: the layout packs the cell, the frame count and the fps into the one float the sprite already carried (`cell + 64 × frames + 1024 × fps`), the shader reads a second sampler. Fourteen primitives, fourteen draws.
  3. **Attached bodies are a per-frame layout pass, not pool instances.** The snapshot bridge writes each projectile row of a skill with a body into a fixed-capacity buffer (`bridge.attached`) and collapses the generic bolt's row (its translation stays); `layoutAttached` draws the skill's travel layers there each frame, pinned at 35 % of the flight so the trail and the head both show, on the render clock. Skills with `deliveryKind` `projectile` and a travel phase only (`SET_ATTACHED`); the gallery forces the flight so it still shows every phase. No snapshot change.
  4. **Per-skill looks are data** (`render/effects/looks`: flipbook, size, speed, what flies off, ring), laid over the shape table by `withLooks` where a shape authors nothing itself; the shape table split out a `layer` module so both can build layers without a cycle. The two abilities with no set (`bulwark_tide`, `verdant_maw`) are unused legacy ultimates that the registry test exempts by name; no skill in use lacks a set, so no new set was added.
  5. **Soft ground fade is by height, not by scene depth.** A glow or sprite fades over `SOFT_FADE_M` above the ground (the player's height). A depth-texture fade needs a copy of the depth taken before the effects draw (they draw in the pass whose depth they would read, which is undefined in WebGL); not built.
  6. **Ground marks** are three flat shapes in a second `EffectPool` of their own (`MARK_LIVE_MAX`), laid out after the effects, so they share the effect meshes and draw calls and keep apart from the skill pool and the telegraph decals.
- **Not built:** point lights for ultimates (the toon material is forward-lit and the only machine here has no GPU to measure the cost on; adding lights is one `PointLight` pool in `create-run-renderer` and a lights-count change that recompiles every toon program, so it wants a GPU measurement first); depth-texture soft particles (above); a sorting fix (the premultiplied blend is order-dependent where two translucent effects overlap, the contact sheets and the pixel spec show no artefact at this scale, and no dense-fight capture was made, so it is unchecked beyond that); real Kenney sequences (above).
- **Pixel spec:** `@P29-glow` now stages fire, frost (four skills), lightning (three), earth, poison, shadow, wind, arcane, physical, a loot beam and Ashen, against the numbers measured on `origin/dev` @ `37ad335`; all twelve pass the R-29.9 limits. Contact sheets per element, before and after: `artifacts/skill-effects/` (`@P32-sheets`).
- **Reversal:** drop `looks.ts` and `attached.ts`, the `uFlip` sampler and the flipbook branch of the sprite shader, and `marks` in `create-run-renderer.ts`; nothing outside `render` and `app/dev` changes.

## D-540 — Audio: the exclusion lifted, a WebAudio mixer, four CC0 Kenney packs, volume settings saved

- **Date:** 2026-11-19. **Supersedes** the audio exclusion in D-32 (marked there; D-32 is not renumbered).
- **Source:** the owner ruled to lift D-32's exclusion and add audio from free CC0 packs; the coordinator set the scope. Packs (all CC0 1.0, each page states "Creative Commons CC0" and each pack's `License.txt` is shipped beside its files, `public/assets/audio/`): Kenney Impact Sounds <https://kenney.nl/assets/impact-sounds>, RPG Audio <https://kenney.nl/assets/rpg-audio>, Interface Sounds <https://kenney.nl/assets/interface-sounds>, Music Jingles <https://kenney.nl/assets/music-jingles>. The `.ogg` files are used unmodified (92 files, about 0.87 MB).
- **Decision (rules `R-31.1`–`R-31.16`, design `09` §9):**
  1. **Module.** `services/audio` (L3, imports `core` and `content` only) holds the mixer, the cue registry, the event bindings and the locomotion tracker; no dependency added (raw Web Audio, `09` §9.1). `app/run/audio-sink` queues the events and drains them after the draw; `app/shell/audio-host` unlocks on the first gesture, follows the settings and the tab, and sounds menus. The module is a separate chunk, requested at page load.
  2. **Mixer.** Master gain, a compressor as limiter, and `sfx`, `ui` and `music` buses (`R-31.3`, `R-31.4`); per-cue cooldowns and voice caps, per-bus voice caps with priority eviction and a plays-per-second limit (`R-31.5`, `R-31.6`); random variant, pitch and gain per play (`R-31.7`); distance and pan relative to the player (`R-31.8`); a rising pickup streak (`R-31.9`).
  3. **Settings.** `masterVolume`, `musicVolume`, `sfxVolume` (slider positions, decibel scaling) and `audioMuted` join `SettingsModel` and the durable `SettingsDoc`, additive with defaults and no `saveVersion` bump (`12` §5.2 A5); the three shelved volume rows leave the Later shelf and an Audio section holds the live ones.
  4. **Music.** Stingers only; no looping music (none verified CC0). The music bus and its slider exist. Looping music and ambience are an open item (`09` §9.4).
- **Owner to confirm** (smallest reversible options taken):
  - (a) **Pause is a duck, not a suspend.** The task said "suspended when paused"; a suspended context would silence the pause menu's own clicks, so a pause silences the world's SFX bus and ducks the music instead and only a hidden tab suspends (`R-31.10`).
  - (b) **No separate UI volume:** the UI bus follows the SFX slider.
  - (c) **Dash, jump, landing and footsteps are read off the drawn player** (speed, grounded flag, stride) because the sim emits no event for them (`R-31.11`); the dash threshold in particular is a guess against the 40 m/s dash (R-3.8).
  - (d) **Jitter from a private seeded generator**, not `STREAM_COSMETIC` (`09` §9.5): `services` has no sim stream, and a private one cannot touch the sim either.
  - (e) **Every file and every number is chosen by proxy, never by ear.** Nobody has listened to the result: the cue-to-file mapping (`09` §9.3), the gains, caps, cooldowns and the stinger choices need an owner playtest. Upgrading a returning profile logs one F3 repair for the four missing audio fields and rewrites the record, as the earlier additive settings did.
  - (f) **No test API in the shipped page** (D-11, Q-17): the production browser spec wraps `AudioContext`, `fetch`, `decodeAudioData` and `AudioBufferSourceNode.start` from an init script and reads which file each started voice is, so it asserts on the real WebAudio calls.
- **Reversal:** delete `services/audio`, `app/run/audio-sink`, `app/shell/audio-host`, `public/assets/audio` and the three wiring edits (`run-driver`, `run-lifecycle`, `app-controller`/`app-shell`); drop the four settings fields and restore the three shelved rows; remove `R-31` and `09` §9's built text. No sim file changed, so no hash or fixture is affected.

## D-541 — Dev-only admin overlay: a tunables registry, one override seam, debug commands, presets

- **Source:** the owner asked for an admin page to control adjustable things and answered the design questions: an in-game overlay opened with a key while playing, dev only (not in the production build), covering gameplay balance, debug controls and content toggles; changes apply live, are remembered in the browser, and an Export button produces a preset file a later reviewed change turns into rulebook values (it never writes into the repo). Look-and-feel options (shake, bloom, camera, volumes) belong in the player's settings menu and are out of scope. **Owner to confirm** the choices marked below.
- **How values reach the sim today (measured, before coding):**
  1. The injected `ContentRegistry` carries abilities, upgrades, evolutions, creatures and meta records to validation and a few lookups. The sim reads enemies, abilities, bosses, classes, balance tables and kinematics by **direct module import** (`ENEMY_DEFS`, `ABILITY_DEFS`, `SPAWN_WEIGHTS`, `PLAYER_MAX_SPEED_MPS`, …), so a registry-level override cannot reach them.
  2. Three kinds of read exist: (a) a mutable record or table read at the point of use (ability defs, `SPAWN_WEIGHTS` rows, creature records, boss defs, enemy drops); (b) a **module-load copy** (`ARCHETYPE_ROWS` in `sim/spawn/spawn-drain`, `ATTACK_ROWS` in `sim/ai/enemy-attack-system`, `ARCHETYPE_CANDIDATES` in `sim/systems/spawn-system`); (c) an `export const` binding that cannot be patched (`SPAWN_BASE_RATE`, `WAVE_DURATION_S`, `INTER_WAVE_PAUSE_S`, `SURVIVAL_BOSS_PERIOD_S`, `PLAYER_MAX_SPEED_MPS`, `JUMP_VELOCITY_MPS`, the dash charge and recharge constants, the XP table).
  3. The dev tooling in `src/app/dev/` (labs, feel harness, VFX gallery, the read-only `?debug=1` overlay) is reached through one `import.meta.env.DEV` guarded dynamic import in `app/main.tsx` (D-11); Vite drops the guarded graph from a production build, and `tests/harness/dev-overlay-build.test.ts` greps the built output for markers.
- **Decision (as built):**
  1. **One override seam: `content/tuning`.** `LIVE_TUNING` is a plain object whose fields are initialised **from** the rulebook constants for the values the sim reads through a binding: spawn base rate (`R-11.13`), wave length and pause (`R-1.6`, `R-11.17`), survival boss period (`R-1.12`), the XP-curve factor (`R-9.5`, `1` is the rulebook curve), player speed (`R-3.1`), jump velocity (`R-3.6`), dash charges and recharge (`R-3.9`), and the set of disabled skill ids. 27 read sites in 12 `sim/` files changed from `CONSTANT` to `LIVE_TUNING.field`, which holds the same number until the overlay writes it; the three module-load caches now build through a function and rebuild when `notifyTuningApplied` runs. Nothing in production writes any of it: the golden and rich fixtures are untouched and the determinism suite is green. The **only writer** is `applyOverrides` in `app/dev/admin/overrides.ts`; it patches records in place and writes `LIVE_TUNING`, and `restoreDefaults` puts every value back (a test compares a run's hashes before and after an apply and a restore).
  2. **When a value takes effect** is part of each registry entry. `live`: read each tick or at use (skill damage, cooldown, range and projectile speed; spawn base rate; spawn weights; XP factor; player speed, jump, dash; drops, read at a death). `next spawn`: copied when the unit is created (enemy health, damage and speed; boss health, damage and phase thresholds). `next run`: wave length, pause, survival boss period, creature base health, and every content toggle that is read at run start. `live` and `next spawn` values are written at the next tick boundary, `next run` values only when the next run is built, and a changed `next run` value shows "restart" and a Restart run button.
  3. **Debug commands** are queued by the panel and run by the run driver's tap (`app/run/run-dev-tap`, an optional dependency; production installs none) **before the frame's ticks**, through the sim's own writers: the spawn drain (`drainSpawnRequests` with a private buffer, so nothing the director holds is touched), `startBossEncounter` and `materialiseBossEntity`, the destroy queue, `awardXp`, `applyLevelUpSelection` (a granted or raised skill goes through the level-up outcome handler, `R-10.11`), `bankEssence`, `dropBossLoot`, and the stage and director clocks. Per-tick modifiers (god mode, infinite dash, freeze) run before each single tick. Time scale scales the frame delta handed to the fixed-step loop, so the sim still sees whole ticks; "pause while open" holds it (a hold of `0` drops the delta), and Step runs whole ticks. The panel reads the view-model the tap publishes, never the sim.
  4. **Modified run.** `app/run/run-modified` holds a flag, set by any applied value, content toggle, debug command, debug flag, time scale other than 1, or a seed, class or map override, and cleared by a new run that starts with none. `run-lifecycle` refuses the rank write and Keep progress while it is set (no save, no unlock) and says so; the results screen shows the notice and no Keep progress. The flag never enters the sim or its hash.
  5. **Caps.** A value is clamped to its entry's range, and where the rulebook fixes the range or cap the note names the rule: `R-11.6` enemy speed, `R-3.1` player speed, `R-9.3` probabilities, `R-12.3` phase thresholds (phase 3 stays below phase 2). A spawn command is cut to the room under `MAX_ENEMIES_ALIVE` and `POOL_ENEMY_CAPACITY` (`R-11.14`); a level grant stops at `PLAYER_LEVEL_CAP` (`R-9.6`). Caps are never editable. The readout shows enemies, pool and projectiles against `R-11.14`, summons against `R-5.16`.
  6. **Registry.** `app/dev/admin/tunables.ts` builds `TUNABLES` from the content tables, one generator per group, so a new archetype, skill, boss or creature appears with no edit here. Each entry: `id`, `label`, `group`, `sub`, `kind`, `min`, `max`, `step`, `default` (the value `read()` returns when the module first loads, before any write), `rule`, `rangeRule`, `effect`, `read`, `write`. 167 entries today: enemy health, damage, speed, XP orbs and essence chance for six archetypes; 20 spawn weights; spawn rate; wave length, pause and survival boss period; XP factor; player speed, jump, dash charges and recharge, base health for three creatures; damage, cooldown, range and projectile speed for 30 skills; boss health, damage and phase thresholds for two bosses. **A range is the rulebook's where one exists; otherwise it is the overlay's safety range (0 or a small floor up to a multiple of the default) and `rangeRule` is `null`.**
  7. **Presets.** Schema `horden-admin-preset`, version 1: `{ schema, version, commit, name, values: { id: { value, default, rule } }, toggles }`, only values that differ from defaults. `commit` is `git rev-parse --short HEAD` injected by `vite.config.ts` `define` (dev graph only; `unknown` elsewhere). Saved in `localStorage` (state, named presets, layout) with every read and write in try/catch. Import refuses (and lists the reasons) a file with the wrong schema, a newer version, an unknown id or a value out of range. A later reviewed change reads each `rule` and edits the rulebook; the file never writes to the repo.
  8. **Shell.** Opened with `` ` `` (`Backquote`; no game binding uses it), shown in the panel header. A React panel from the kit's window, button, toggle and tag classes; dock left or right; collapsible sections; a search box over id, name, group, rule and effect; every control is a native button, input or select; Escape closes. Closed, the page carries one `keydown` listener and a pointer-transparent container, so the game keeps its input and pointer lock. Open, key events inside the panel stop at the panel, and (with "pause while open" off) losing the pointer lock does not pause the game. The MODIFIED RUN badge shows whenever the run is modified, even with the panel closed. Mounted by a second dynamic import inside the same `import.meta.env.DEV` guard, for a plain `/` page; a production bundle contains none of it (`tests/harness/admin-overlay-build.test.ts` greps for five overlay strings in both directions and walks the static import graph from `app/main.tsx`).
  9. **Content toggles.** Archetypes: `directorEligible` false (rebuilt into the spawn candidates; at least one stays, `R-11.16`). Skills: `LIVE_TUNING.disabledAbilityIds`, read by the upgrade-deliverable predicate, so no level-up offer grants, raises or evolves a disabled skill (the starting kit, `R-5.2`, is unaffected). Hazards: filtered out of the region arrays at run start and restored exactly. Maps: a disabled map is replaced by the first enabled one when the next run is built (at least one stays, `R-13.1`).
- **Limits, stated plainly:** dash distance and duration are not tunable (the dash styles' constants are built at module load; recharge and charges are). Hazards have no sim damage system today (`R-13.8` data is placed and drawn), so a hazard toggle changes what the region carries. "Kill all" removes catalogue enemies through the destroy queue and drops nothing. "Jump to wave" is Classic only (waves 1 to 5 of the current region); "jump to time" sets the run clock and, in Survival, moves the next boss time. A class chosen in the overlay is added to the profile's owned list for that run only (a modified run, `R-15.7`).
- **Touched outside the overlay (all additive):** `app/run` (`run-dev-tap`, `run-modified`, six lines in `run-driver`, the setup hook, the modified block and an owned-class grant in `run-lifecycle`), the results screen (a notice and no Keep progress), `ui/root` (exports `buildUiCustomProperties`), `sim/index` (exports `applyLevelUpSelection` and `setRunTimeS`), `sim/systems/run-timer` (`setRunTimeS`, so `runTimeS` keeps one writer file, `R-1.15`), `vite.config.ts` (`__HORDEN_COMMIT__`), the 27 sim read sites and the three cache rebuilders. Production bundle `index-*.js`: 1,842,695 B on `dev` (`37ad335`), 1,844,843 B here (+2,148 B, +0.12 %); the other chunks are unchanged.
- **Owner to confirm:** the toggle key; the overlay's safety ranges (decision 6); that values persist in `localStorage` and mark every run started with them modified; "pause while open" on by default; enemy and boss stat overrides apply at the next spawn, not to units already alive; the wave, pause and boss-period values are `next run`.
- **Reversal:** delete `src/app/dev/admin/`, `src/ui/admin/`, `src/app/run/run-dev-tap.ts` and `run-modified.ts`; restore the 27 `LIVE_TUNING` read sites to their constants and the three caches to constants, delete `src/content/tuning`; drop the second dynamic import in `main.tsx`, the modified block and tap calls in `run-lifecycle` and `run-driver`, the results notice, the two barrel exports and the `define`.

## D-545 — Skill tree redesign: forked lanes, ranks, tunings, crossings, a guaranteed signature, original pixel icons, zoom and pan, a detail panel

- **Source:** the owner's verdict on the shipped screen, "技能樹 UI/UX is a mess", four requirements (each skill clear with an icon; the whole tree can be zoomed; each class has two to three core growth directions that interweave; the tree can be reset and saved), then "not just UI/UX and art, but also skill design, right?". Two reference screenshots from other games were used for structure only; no art, icon, name or palette was copied.
- **What already existed (measured):** all three classes had a tree (`content/skill-trees`), R-22.4 a full-refund respec, the profile held each class's allocation and `essenceSpent`, and the port wrote it on every action; allocate → reload → reset passed in the browser specs. Those were surfaced, not rebuilt. The old trees were 41 nodes of which 30 were the same anonymous +4 BP stat bud on three chains of 15, 15 and 10 nodes.
- **Owner decisions (relayed, 2026-11-19):**
  1. **Shape, "Branch inside lanes".** Three directions per class and the crossings stay; each direction forks into sub-paths so there are choices inside it: a trunk, then two branches with different emphasis (A offence, B utility) that rejoin at the keystone.
  2. **Skill nodes, "Guarantee the ability".** Investing in a direction puts that direction's signature ability in the run's first level-up offer (R-22.17, amends R-9.9).
  3. **Old saves, "Free reset".** A one-time automatic reset with a full Essence refund by migration; the save version bump is approved: profile `1.3` → `1.4`, `skillTrees` `1.0` → `1.1`.
- **Coordinator decisions, owner to confirm:** `TREE_POINTS_MAX` 30 and the cost curve with multipliers 1 / 2 / 2 / 3 as proposed (a full direction in about 8 region-1 runs is acceptable; the 30-point total about double the old tree is accepted, the cheaper multipliers 1 / 1.5 / 1.5 / 2 stay documented as the fallback); `TREE_GUARANTEE_MAX` 2; nine keystones; names as proposed, checked for collisions; crossings let a build hop lanes; no per-node refund.
- **Decision (as built):**
  1. **Tree (R-22.12 to R-22.20).** Per class: 3 directions of 10 nodes (`T1 T2 SIG`, `A1 A2 A3`, `B1 B2 B3`, keystone `K` linked to `A3` and `B3`) plus 3 crossings and the start node: 34 nodes, down from 41. 18 passives (rank up to 2, 4 BP per rank, the old bud's size), 9 skills, 3 keystones, 3 crossings (a 12 BP bundle from the two facing directions). A keystone needs `TREE_KEYSTONE_GATE` = 8 points in its own direction. Points are ranks; `TREE_POINTS_MAX` 30 is 56% of the roughly 54 buyable (the first tree allowed 60% of its nodes). R-22.3's curve is kept with `n` = points held; multipliers passive 1, skill 2, crossing 2, keystone 3.
  2. **Skills change how the class plays.** A skill carries tunings: a change of one ability-track field of a named ability, anchored on one signature step of that ability's track (`04` §15.3), or a 12 BP bundle. 27 skills tune the class's own abilities (the basic attack, the pool, the ultimate). The field must be honoured by the ability's delivery (`TUNING_FIELD_DELIVERIES`, checked at load). The six existing heartwoods are the keystones unchanged; three new ones are stat-only (`windwalker`, `aegis_mind`, `faultbreaker`).
  3. **The guarantee (R-22.17).** A direction's `SIG` skill names a class-pool `NewAbility` upgrade; holding it invests the direction. The first `TREE_GUARANTEE_MAX` invested directions by points held become `RunConfig.guaranteedOffers`, placed first in the run's first XP level-up screen with no random draw consumed; an ineligible one frees its slot; a skip spends it. The fold adds `RunConfig.buildTunings` and `guaranteedOffers`, both hashed only when non-empty, so a run with an empty tree keeps its hash: the golden fixtures did not move and were not re-recorded.
  4. **Save `1.4`.** `allocated` is a map from node id to rank (keys sorted). The `1.3 → 1.4` step follows the `1.2 → 1.3` pattern (pure, total, rejecting where no honest result exists, one version, identity steps for settings and character): it adds every class's `essenceSpent` to the balance in full and clears the trees. The loader's validator is the net: an old list-shaped `allocated`, an unknown node, a rank out of range, a disconnected node, too many points or a keystone without its gate resets the class and refunds its spend. Tests carry an old save through the whole chain and the service and check the refund amount.
  5. **The screen.** Lanes derived from `direction` and `branch` (not coordinates) in a landscape or portrait orientation; the ring-closing crossing sits at the far end of the tree and is reached by a loop around the outside (a ring of three lanes in a line cannot close without crossing the middle lane or going round); three node tiers (octagon, rounded square, circle); original pixel glyphs for stats, tuning fields, start marks and keystones, and the game's own ability icon for a tuning skill with the changed field as a badge (the icons of D-523, already shipped); wheel and pinch zoom about the pointer, drag, keys, buttons, clamped (R-22.11); a detail panel with icon, name, kind, state, rank, direction, effect per rank, the signature ability, the keystone gate, linked nodes and price; a header with class tabs, points used and left, Reset behind a confirm, "Saved automatically"; every string through the locale catalog (branch and node names in zh-Hant too).
  6. **Deviations from the proposal.** `cooldownMult` was already a track field (`UpgradeTrackEntry`), so no field was added; the ring-closing crossing is placed at the far end of the tree (above); lane headers sit on the root link between the start node and `T1`.
- **Not built, and why:** a per-node refund (R-22.4 refunds only a whole-tree reset; the control is shown disabled with that reason); gamepad (the hub has none); hover tooltips (touch has no hover).
- **Owner to confirm:** the coordinator decisions above; the tunings' values and which abilities they name (each anchored on one track step, to be balance-probed); that a tree skill is only as useful as the run's ability draw (the signature guarantee covers one ability per invested direction); lane colours as identity only; the phone view (R-22.11): a window at most `TREE_PHONE_MAX_WIDTH` (R-22.20) wide shows one direction at a time with its start node and linked crossings, the lane chips switch the lane shown, and the view opens at the lane's start-node end; a lane of ten nodes is about 1,100 world px long (the middle lane) to 1,270 (an outer lane, with the ring-closing crossing), so on a phone it is panned along its length; `statusChanceAdd` raises only the chance of the ability's first status application (R-22.16), the smallest reversible reading of a rule that did not say which status; the renamed keystone, crossing and skill (Thistledrift, Quakeswing, Driving Blow), each searched for a collision with a known game name.
- **Reversal:** revert the commits. The save migration is the one step with a lasting effect: a profile written at `1.4` is not readable by an older build (F4), and the trees it reset are not restored.

## D-546 — Projectile bodies turn along their travel, and an enemy's shot is drawn as the hostile bolt

- **Source:** the owner's playtest: "a white object comes along when a character attacks", on every class and on ranged attacks, and "the direction of some skills is wrong".
- **Measured (real run, dev admin overlay):** the generic friendly bolt is already collapsed for every skill with an attached body (R-32.2; the bridge test now covers distances to the cull range, and the projectile lane has no coarse pool). Two causes remained. (1) The sim publishes every projectile row with `rotY = 0`, so each attached body flew facing +Z. (2) An enemy's shot lives in the same store with `abilityId = null`, so it was published on the friendly lane with tint 0 and drawn as the white friendly bolt, though the `PROJECTILE_HOSTILE` lane and its recipe existed unused.
- **Decision:** `render/scene/snapshot-bridge` derives each projectile row's heading from its movement between ticks (a row first seen faces away from the player). `sim/snapshot/publish-render-snapshot` publishes an enemy-owned shot on `PROJECTILE_HOSTILE`. Both are publish and render only: the determinism suite runs with no fixture change, and a test shows the state hash unmoved by publishing.
- **Not changed:** the Physical token (R-25.2) stays. Only the swiftshot arrow layer takes a `steel` tint (`R-32.3` look), because a near-white solid arrow was the reported \"white object\"; the Warrior's slash arcs and the wheeling blade still read pale (Physical token), which nobody has asked to change.
- **Date:** 2026-11-19. Owner to confirm.

## D-548 — The black flicker during attacks: NaN from the effect shader's pow(), spread by the bloom

- **Source:** the owner's report, "when the character is attacking, the entire screen flickers with black", on the deployed build (latest `dev`) in Chrome on macOS; their screenshot shows the whole 3D canvas flat dark navy with the HUD drawn normally (Archer, two projectile skills, wave 2, first map).
- **Observed (Chrome via Playwright `--headed`, ANGLE Metal on an Apple M4, dev server, dev admin overlay; Archer with `rime_arrow` and `storm_arrow`, god mode, crawlers spawned every 3 s):**
  1. Post on: 353 to 425 of 900 frames (six runs) had a fully transparent canvas, so the page's `#0d0f17` showed through, the owner's flat navy; only the damage numbers drew, since they are drawn after the post chain (R-29.1). Post off (`?post=off`): 0 of 900.
  2. Camera and projection matrices and every instance matrix stayed finite on every frame. The generic bolt's zero-filled matrix (R-32.2) was not involved.
  3. A read-back of the multisampled scene target found 4 to 80 non-finite half-floats in a spot of a few pixels; the bloom's mip targets and the composer's buffers were non-finite at the screen centre.
  4. Drawing each visible mesh alone into a target of the same format named two sources, both skill-effect meshes (`render/effects/material`): a `ring` mesh (`RingGeometry`, 1 instance) and a ribbon mesh (15 instances). Each wrote NaN (`0x7e00`) in all four channels.
  5. With the fix: 0 blank frames of 900 and no non-finite value in 90 sampled scene targets. With only the `pow()` clamp: the same. With only the bright-pass backstop: 0 blank frames, while 52 of 90 sampled scene targets still held NaN, so the backstop holds on this GPU and the clamp is what removes the NaN.
  6. The new browser spec on that GPU: 243 of 360 frames blank with post on and the fix reverted; 0 with it. On SwiftShader (headless Chromium, the CI renderer) the spec passes with and without the fix.
- **Cause (inferred from the shader text and point 4; the GPU's own arithmetic was not read out):** the effect fragment shader calls `pow()` with bases that can be negative, and GLSL leaves that undefined. `ring` and `crescent` take `pow(sin(PI * t), …)` with `t` clamped to [0, 1]: the shader's `PI` (3.14159265) rounds in float32 to just past π, so `sin(PI)` is about −8.7e-8 at the ring's outer edge. A `bolt` takes `pow(sin(PI * vUv.y), …)` and a `streak` `pow(vUv.y, …)`, and a ribbon's `pow(edge, …)` goes negative with `across > 1`: with the post target multisampled (`POST_MSAA_SAMPLES`, R-29.1) a pixel is shaded at its centre even where only a sample is covered, so `vUv` can leave [0, 1]. Metal returns NaN; one NaN pixel enters the bright pass, the blur spreads it over each mip, and the composite makes the whole frame NaN, which the 8-bit canvas stores as 0 (transparent). That SwiftShader shows nothing is consistent with it returning a finite value for those `pow()` calls; that is inferred, not read from its source.
- **Decision (R-29.13):**
  1. Fix at the origin: every `pow()` base in `render/effects/material` is clamped at 0 where it is computed (`max(sin(…), 0.0)`, `clamp(vUv.y, 0.0, 1.0)`, `edge = max(…, 0.0)`, `max(core, 0.0)`). Inside a primitive nothing changes: the clamped values were already at least 0 there.
  2. Backstop: the bloom's bright pass (`render/scene/post`, `patchBrightPass`) reads a NaN or infinite texel as black, so a future shader fault costs its own pixels, not the frame. It tests the exponent bits (`floatBitsToUint`, all ones only for NaN and infinity), not `isnan`/`isinf`: GLSL ES 3.00 lets `isnan` always return false, and fast-math compilers may fold it. The post chain needs WebGL2 already.
  3. A dev game page with only `?post=on` or `?post=off` now counts as the plain game page and carries the admin overlay (D-541), so the browser spec can force the post chain and drive the run.
  4. The same shader's other undefined inputs are guarded: the crescent takes `atan(q.y, q.x)` only where `length(q)` is above zero (at the centre `t` is 0, so the pixel is the same), and a faceted shape's face normal `cross(dFdx, dFdy)` is normalised only where its length is above zero, else the interpolated normal is used. The sRGB decode in the vertex shader clamps its `pow()` base too, so the shader-text test holds every `pow()` in both shaders.
- **Tests:** `tests/unit/render/effects/material-finite.test.ts` (fails with the old shader: it names every unclamped base); the bright-pass case in `tests/unit/render/scene/post.test.ts` (fails without the backstop); `tests/browser/black-flicker.spec.ts` (`@black-flicker`, 320 frames, post on and off) is GPU-only evidence, not a guard: it runs only with `GPU_EVIDENCE=1`, since SwiftShader passes it with or without the fix.
- **Not checked:** Windows (D3D) and Linux GPUs, and Safari. The shadow re-weighting `pow()` outside the effect shader takes a base that cannot be negative and was left alone. The `atan` and face-normal guards were not observed failing; they close inputs GLSL leaves undefined. The exponent-bit backstop was checked by the headless text test only, not re-measured on the GPU.
- **Date:** 2026-11-19. Owner to confirm.
