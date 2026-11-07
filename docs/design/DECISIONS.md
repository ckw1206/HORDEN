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

## D-15 — Working process: cap, review rounds, status file

- **Date:** 2026-11-07 (owner decision).
- **Decision:** The model server has **4** lanes; the coordinator holds one, so at most **3** teammates (delegated working sessions) run at once, counting every delegation mechanism (`AGENTS.md` §2.2). A review round ends when it produces no Blocker and no High finding, and review is capped at **2 rounds**. `docs/STATUS.md` is overwritten at the end of each session and replaces handoff, kickoff and closure files. Code comments carry no ticket or round narration.
- **Why:** The model server serves 4 lanes, and one stays free for the coordinator. Process narrative in docs and comments rotted faster than the code it described; one status file stays true.

## D-16 — Process documents are removed; git is the archive

- **Date:** 2026-11-07 (owner decision).
- **Decision:** Plans, evidence write-ups, review registers, handoffs and open-question ledgers are not kept in the tree. History is read with `git show <rev>:<path>`. Still-open items live in `docs/STATUS.md`; `Q-n` identifiers cited in design docs and source comments stay permanent: open ones are listed in `docs/STATUS.md`; resolved ones live in git history (`dev` before 2026-11-07), and code states the resolved fact directly.
- **Why:** The design set describes the current contract; history belongs in version control.

## D-17 — Survival reads region index 0 as region 1 for the R-9.1 XP multiplier (provisional)

- **Date:** 2026-11-07.
- **Status:** provisional; the owner is to confirm or replace it.
- **Decision:** `xpRegionIndex` in `src/sim/systems/reward-system.ts` maps the stage machine's `regionIndex` to the index R-9.1's region XP multiplier is computed from. Survival's stage index is `0` (it has no regions), and `xpRegionIndex` reads it as region 1, so a Survival orb carries the region-1 multiplier (no region scaling). Classic indices 1–3 pass through unchanged.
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
- **Decision:** `09` §10 gains §10.7–§10.12: chibi proportions (head at least `PRES_CHIBI_HEAD_FRAC` of height), cel shading with a `PRES_TOON_BANDS`-band nearest-filtered ramp, dark ink outlines by inverted hull, a saturated pastel palette as named tokens (§10.8), a soft rim light, a gradient sky dome and grassy fields. The three creatures are cute familiars; every enemy, elite and boss is a demon. Display names changed (ids did not): `basic_crawler` Gloomimp, `fast_skitter` Flitfiend, `tank_bulwark` Obsidian Brute, `ranged_spitter` Bogcaster, `explosive_bloom` Blastling, `elite_alpha` Gloomlord, `elite_stormshell` Thunderhorn, `guardian_rootbeast` Briar Duke, `finalboss_rootheart` Heartroot Archfiend, plus the new Gilded Imp.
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
- **Superseded in part by D-36 to D-38:** the "Not done, named" paragraph above is stale for four of its items. The `R-11.6` `D` scale is applied (D-36), the elite modifier is applied (D-37; `mod_summoner` still waits on numbers), and `poise` and the elite Freeze-Immunity window have readers (D-38). Only the `02` §4.4/§7.4.1 note on the `archetypeId` encoding remains open.
- **Consequences:** elite spawns change the hash of any run that promotes one (T9 re-records).
- **Reversal:** drop the drain's promotion handling and the code module; elites return to never spawning.

## D-36 — `R-11.6` stat scaling is applied by the spawn drain, with the `D` the request was funded under

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** every spawn request carries the `R-11.5` difficulty scalar `D` (`R-11.22`'s round factor included) that the director computed when it made the request (`SpawnRequestBuffer.ds`). The drain, which runs a tick later, realises the enemy with `maxHealth × (1 + 0.6 (D - 1))`, per-hit damage `× (1 + 0.35 (D - 1))` and move speed `× (1 + 0.05 (D - 1))` capped at `ENEMY_SPEED_CAP_MPS` (`R-11.6`). An elite's health is its `statMultiplier` base (or `baseStatOverride`) and then the same scale (`R-11.18`, `R-11.20`). The scaled damage is stored on the enemy's AI record and read by the attack system; the scaled health is the hashed `Health.maxHealth`. Survival has no round factor because `roundWaveOf` returns `0` for it (`R-11.22`). An event enemy (the fleeing imp) is not funded by the director and carries `D = 1`.
- **Bosses:** unchanged. `R-12.11` keeps its own path, and the rulebook has no `BOSS_DAMAGE_SCALE_COEF`, so nothing was added for boss damage.
- **Why:** the drain applied no `D` to any enemy, so difficulty changed spawn counts but never enemy strength. Stamping `D` on the request keeps the drain free of the world's difficulty inputs and uses the value that funded the spawn.
- **Consequences:** enemies are stronger and faster as `D` rises; seed-measured tests and replay hashes change (T9 re-records). The AI record's `damage` is not folded into the state hash (like its `moveSpeed`); the hashed `maxHealth` and the stream positions reflect the same inputs.
- **Reversal:** drop the `ds` column and the three multipliers in the drain.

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
- **Consequences:** the gate does not evidence that a New ability card applies. When the generator stops offering unfireable abilities, the pick can return to card 0.
- **Reversal:** pick `level-up-card-0` and drop the driver once an idle player survives round 1 and every offered card applies.

## D-49 — Hit flash through a bounded per-frame queue; reduced motion from the OS preference

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `createRunSim` takes the event sink as a parameter. The run driver builds one `HitFlashSink` per run (a fixed `Float64Array` of target handles, `HIT_FLASH_QUEUE_CAPACITY`) and drains it into `RunRenderer.flashHit` once per frame, before the draw. A frame with more hits than the queue holds drops the rest: a flash is cosmetic and nothing reads it back. `browserGameDeps` passes `prefers-reduced-motion: reduce` as `reduceMotion` to `mountRunUi` until P2 adds settings.
- **Why:** `09` §7.3 needs the hit target per frame without allocating per event, and the run needs no other event today.
- **Consequences:** the queue's capacity is a presentation limit, not a rulebook cap. A later consumer of events (audio, damage numbers) needs its own sink or a fan-out in front of this one.
- **Reversal:** pass the drop sink again and remove the drain call.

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

## D-75 — The registry freezes systems on the live phase

- **Date:** 2026-11-07 (decided by coordinator under owner delegation 2026-11-07).
- **Decision:** `REGISTRY.run` ran each system against the phase latched at tick start, so on the tick that opened a choice `StageSystem` and `RoundSystem` still ran once, against `07` §8.4 and `R-19.11`. A system now runs only if its mask includes both the latched phase and the live `world.run.phase`. A tick that begins in `LEVEL_UP` and returns to `RUN_ACTIVE` still does not run the gameplay systems on that tick, so resume timing is unchanged.
- **Consequences:** the opening tick runs fewer systems, so replay hashes of runs that open a choice move (re-recorded by the integration owner).
- **Reversal:** drop the live-phase term.
