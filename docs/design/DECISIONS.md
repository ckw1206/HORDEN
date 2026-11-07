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
- **Update (D-90, 2026-11-07):** Rapier is **not adopted**; the milestone that needed player physics, P2, resolved it with a custom kinematic controller. The "deferred" wording above is kept as the record of the decision at the time.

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

## D-90 — Player physics is a custom kinematic controller; Rapier is not adopted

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
- **Open:** the value is a starting point. `D` is measured at each boss in the P2 gates and the number retuned from the measurement (`15` §12, T3 and T12); the retune is a rulebook edit, not a code change.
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

