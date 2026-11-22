# 15 — Roadmap and milestones

**Status:** authoritative for sequencing. The live project state is `docs/STATUS.md`.
**Owner layer(s):** all (L0 `core` … L6 `app`). This document sequences work; it owns no module
internals.
**Depends on:** `DESIGN-CHARTER.md` (§2 decisions, §2.5 stack), `01-core-rules.md` (every number,
cited by `R-*`), `AGENTS.md` (§2 delegation, §5 vertical slice, §6 evidence, §9 done), init brief
§20 (MVP scope) and §21 (phases), `14-testing.md` (§15 browser evidence).
**Rule IDs owned:** none.

Contents: §1 purpose · §2 principles · §3 the ladder and its status · §4 the milestone contract
format · §5 milestones · §6 dependencies · §7 what a worker is handed · §8 concurrency · §9 version
pinning · §10 what this document does not own · §11 fun-permitting conditions · §12 proposed next
milestones · §13 P4, classes, gear and the skill tree.

---

## 1. Purpose

This document fixes the order in which HORDEN is built, what each milestone must deliver, and
the command that proves it. It records each milestone's status and what it did **not** deliver,
so a milestone's name is never read as a claim about the game.

The build has a **core** and a **payload**. The core is small and load-bearing: `core` contracts,
the content registry's shapes, the deterministic sim engine, and the layer and determinism
gates. The payload is content records (abilities, enemies, maps, upgrades) loaded through
registries; adding payload never edits the core and is never itself a milestone gate.

## 2. Principles

1. **Vertical slice first** (`DESIGN-CHARTER.md` §6.5). From P1 on, every milestone extends the path a
   player can walk, and a milestone that adds gameplay is gated by Playwright on the production
   build. The original ladder (M0–M8) ordered work sim first and browser last; it produced a
   well-tested simulation and no playable game, which is why P1–P3 (§12) reorder it.
2. **Layers, determinism and content-as-data** make parallel work safe (charter §2.3), let the sim
   be verified headlessly by replay hash (`R-16.5`), and make new content a record plus a registry
   entry (charter §2.4).
3. **A gate measures the game, not only its parts.** Headless gates stay as regression suites; a
   liveness check (the world changes under input) is required, because a frozen deterministic
   world hashes identically twice.

---

## 3. The milestone ladder

Statuses use `DESIGN-CHARTER.md` §6.5's words. "Complete-sim" means the headless gate passed and the
browser half was not evidenced; only the owner accepts it.

| M | Name | Status | Exit gate (one line) |
|---|---|---|---|
| **M⁻¹** | Defect fix round | Closed (design phase) | Design-set blockers fixed before code |
| **M0** | Boundary and contract freeze | **DONE** | Layer rules enforced both directions; the canvas shell boots |
| **M1** | Headless deterministic engine | **DONE** | Seeded replay gives an identical hash twice; a mutated tick changes it |
| **M2** | Combat core | **DONE** (headless); feel captures not taken | Combat rules covered by named tests; pools round-trip |
| **M3** | Build system | **Complete-sim**, owner-accepted | Offer generation reproducible; invalid content fails load with file, field, rule ID |
| **M4** | Enemies and spawning | **DONE** (headless) | Director holds the caps under the stress scene; boss FSM deterministic |
| **M5** | World, stages and Survival | **BLOCKED-AND-DOCUMENTED**; terminal-run half moved to M6/M7.5 | Classic and Survival runs reach a terminal `RunResult` headlessly |
| **M6** | Render and presentation | **PARTIAL** | The replay renders; budgets measured at three tiers |
| **M7** | UI and the playable loop | **PARTIAL**: playable since P1; the Survival-run half and the human playtest close with P2 (§12) | A human plays a Classic and a Survival run in the browser |
| **M7.5** | The gate-blocker and the class | **DONE** (headless) | A run reaches a terminal `RunResult` from a driving tape |
| **M8** | Persistence and meta | **Complete-sim**, owner-accepted 2026-11-05; the Essence ledger landed in P2, meta effects are P3 (§12) | Profile survives reload; a 1.0 fixture migrates forward |
| **M8.1** | Save lab and reload gate | **DONE** | `@M8` browser specs: settle, reload, read back the same durable state |
| **M8.2** | Run and results UI | Scoped 2026-11-06, no code landed; overlaps P1/P2 (§12) | Menu → run → level-up → results → keep progress, all in UI |
| **P1** | First playable | **PARTIAL**: headless and `@P1` browser gates pass; owner playtest pending (§12) | Playwright on the production build |
| **P1.5** | Look and the round loop | **PARTIAL**: the `@P15` gate flakes; owner playtest pending (§12) | Playwright on the production build: models, an event banner, the round-end choice |
| **P2** | A whole run | **PARTIAL**: `@P2` browser gate passes; the per-boss `D` artifact (§12 P2 gate item 2) has no producer; owner playtest pending | Playwright on the production build |
| **P3** | Meta loop, feel and performance | **PARTIAL**: meta screens and `@P3-perf` built; the meta-loop gate is not evidenced (§12 P3 gate) | Playwright on the production build |

UI v2 (§12) is an interface restyle, not a milestone, so it has no row.

M8 and M8.1 were built while M7 was PARTIAL, against this ladder's own ordering rule. P1–P3
return to the unmet M7 goal first.

### 3.1 When it runs in a browser, and when it is playable

| Milestone | Opens in a browser? | Playable? | What a visitor sees today |
|---|---|---|---|
| M0–M1 | Yes: the canvas shell | No | The production build now opens on the Start screen (P1 onward); the dev overlay (`?debug=1`) in the dev server only |
| M2–M5 | Dev server only: the §11.3 harness labs | No | Damage and status labs with placeholder shapes; the fight and stress labs currently crash |
| M6–M7.5 | No change in the production build | No | The renderer draws only under a synthetic snapshot in the `@M7` spec |
| M8–M8.1 | Dev server only: the save lab (`?save=1`) | No | A text-only lab that drives a scripted run and reloads the profile |
| **P1** | **Yes: the game** | **Yes: first playable** | Walk, fight, level up, die, restart, in the production build |
| **P1.5** | Yes | Yes | The same game with bright cel-shaded familiar and demon models, a per-round event banner, rising difficulty, and a pick-one reward after every round |

### 3.2 Development mode

Dev-only surfaces (absent from the production bundle) for localising a determinism failure,
observing the sim before anything renders, and reaching rare states by fixture: `?debug=1`
(`src/ui/debug/`: tick, state hash, the `R-16.1` streams, pool counts, step and pause, hash-diff),
`?feel=1&lab=…` (§11.3) and `?save=1`, mounted from `src/app/dev/` behind `import.meta.env.DEV`
plus a URL parameter (`DECISIONS.md` D-11; a shipped dev surface is open, Q-17). The dev
mode is not a back door: it reads the same view-model as any UI, drives `stepSimulation` with
manufactured input, never mutates sim state or skips a rule, and grows only with the view a
milestone's own verification needs.

### 3.3 Objects and the model pipeline

The owner asked for workable placeholder objects with a solid spec, and for common 3D formats to
be importable later. The GLB authoring contract and per-class budgets are `09` §11.3/§11.6; the
per-object spec (dimensions, budget, clips, collision volume, placeholder, `glbPath`) is
`16-object-specs.md`; the intake path for glTF/GLB, FBX and OBJ is `09` §11.4–§11.6. The loader
and converter belong at `src/services/assets/**` and are not built; they land with the first
milestone that loads a real model. Today every object is a procedural model built from primitives (`src/render/models`, `D-31`),
coloured from the palette in `src/render/models/palette.ts`.

---

## 4. The milestone contract format

A milestone dispatch carries eight fields, or it is not ready: **Goal** (one observable
sentence), **Read** (a closed list of sections), **Write scope** (path prefixes from `10-modules.md`
§3, disjoint from every concurrent worker), **Deliverables**, **Exit gate** (commands and the
evidence to keep), **Non-goals**, **Blocks**, and **Owner**. The rulebook is edited by one worker
at a time, and new rules append to the end of their section (`AGENTS.md` §1).

---

## 5. Milestones

Each entry gives the goal, the status, the gate criterion and its command, and what was not
delivered. Commands are the path form of each gate (`README.md` commands table); write scopes and full
deliverable lists for closed milestones are in git history.

### M⁻¹ — Defect fix round

- **Goal.** The design set stops contradicting itself before code is written against it.
- **Status.** Closed with the design phase; M0 proceeded. Its defect register was deleted on
  2026-11-07 (git history keeps it).

### M0 — Boundary and contract freeze

- **Goal.** The repo holds code, and the build mechanically forbids illegal imports.
- **Status.** DONE.
- **Gate.** Lint and the architecture tests enforce the layer model in both directions (an added
  `sim → render` import fails; sanctioned imports pass); `core` and `content` compile; the canvas
  shell boots in a browser.
- **Command.** `pnpm run lint && pnpm run typecheck && pnpm run test`, then
  `pnpm exec playwright test --grep "@M0"` (canvas plus vacuity controls).

### M1 — Headless deterministic engine

- **Goal.** A seeded world steps with no browser, no WebGL and no wall clock, and replays exactly.
- **Status.** DONE.
- **Gate.** Two runs of the same seed and tape give an identical `R-16.5` hash; a third run with a
  mutated tick gives a different hash; pool invariants hold (allocate, release all, zero live). The
  dev overlay renders in dev and is absent from the production bundle.
- **Command.** `pnpm run test:determinism`.

### M2 — Combat core

- **Goal.** Damage, statuses, targeting, projectiles and death obey the rulebook headlessly, and
  are visible in the §11.3 harness.
- **Status.** DONE headless. Rule coverage was completed in M3 (the gate's ability rules were M3's
  scope). The §11.5 playtest captures were never taken.
- **Gate.** Every `R-5.*`–`R-8.*` ID in scope is named by at least one test, and the suite fails if
  one has none; deleting a pool's `release` body turns its round-trip test red; determinism re-run.
- **Command.** `pnpm exec vitest run tests/unit/combat`, `pnpm run rule-coverage`,
  `pnpm exec playwright test --grep "@M2"` (damage and status labs render).

### M3 — Build system

- **Goal.** A level-up offer is generated from a seeded stream, applied to the run, and replays to
  the same hash.
- **Status.** Complete-sim, owner-accepted: the offer → apply chain holds in the sim, but no player
  can reach it because no UI calls `deliverLevelUpSelection`.
- **Gate.** The same `(runSeed, drawsSoFar)` drawn twice gives a deep-equal offer set and an
  identical `streamAfter`; a schema-invalid record fails load naming file, field and rule ID.
- **Command.** `pnpm exec vitest run tests/unit/build`.
- **Not delivered.** Creature records (`R-15.8`) and passive traits; only one evolution exists. The
  standard-ability count disagrees with `R-10.15` (STATUS, design gaps).

### M4 — Enemies and spawning

- **Goal.** The spawn director respects every cap under load, and enemy behaviour is data-driven.
- **Status.** DONE headless.
- **Gate.** The stress scene (`13` §10) holds the enemy and pool caps (`R-11.14`) without hot-path
  allocation; boss phase transitions step deterministically.
- **Command.** `pnpm exec vitest run tests/unit/spawn tests/unit/boss`.
- **Not delivered.** The fight and stress labs that show this in a browser crash on the first spawn
  (STATUS).

### M5 — World, stages and Survival mode

- **Goal.** Both MVP modes run to completion headlessly: Classic through three regions to the final
  boss, Survival to its first periodic boss and its end.
- **Status.** BLOCKED-AND-DOCUMENTED. Its world, stage machine, session FSM, Survival cadence and
  map landed; the terminal-run half needed a moving player, a live boss-start path and a Survival
  termination path, which were outside its scope and moved to M6 and then M7.5.
- **Gate.** A headless Classic run and a headless Survival run each end with the correct
  `RunResult` (`R-1.11`); the replay hash is stable across each run; region-clear arithmetic matches
  `R-1.10`.
- **Command.** `pnpm exec vitest run tests/headless` (green since M7.5).

### M6 — Render and presentation

- **Goal.** The M5 replay renders, and the frame budget holds at all three tiers.
- **Status.** PARTIAL.
- **Gate.** The stress scene measured against `13` §7 at each tier, with an identical replay hash
  at every tier; every MVP object in `16` resolves to an asset or a labelled placeholder; the
  intake rejects a non-conforming model by name; `src/render/harness/**` deleted (§11.3.5).
- **Not delivered.** No tier measurements, no asset intake, no audio; the harness still exists. The
  run renderer is three.js in `src/render/scene/` (it replaced the interim raw-WebGL2 renderer in
  P1, D-18); the harness keeps its own raw-WebGL2 lab renderer.

### M7 — UI and the playable loop

- **Goal.** A human plays a complete Classic run and a complete Survival run in a browser.
- **Status.** PARTIAL. No input service, no HUD, menus, level-up overlay or results screen; the
  production build mounts only the canvas shell.
- **Gate.** A capture of each named flow (one Classic and one Survival run, start to results) with
  the command that produced it, plus the §11.5 M7 playtest row.
- **Command.** `pnpm exec playwright test --grep "@M7"` today checks only that the renderer draws a
  synthetic snapshot; it does not play a game.

### M7.5 — The gate-blocker and the class

- **Goal.** Make M7's gate reachable (a run reaches a terminal `RunResult`) and close the "silently
  missing store" defect class by mechanism.
- **Status.** DONE headless: Classic and Survival driving tapes terminate; a class guard fails
  against a reverted instance.
- **Gate.** A Classic run reaches a terminal `RunResult` with the command's output; the class guard
  is red against a reverted instance and green on the tree; the enumeration names its exclusions.
- **Command.** `pnpm exec vitest run tests/headless`.

### M8 — Persistence and meta

- **Goal.** Essence survives a reload, and an old save migrates forward.
- **Status.** Complete-sim, owner-accepted 2026-11-05. The save service, envelope, digest,
  migration chain (1.0 → 1.1), quarantine and write policy landed.
- **Gate.** Write → reload gives field-level equality on every declared field of the profile and
  settings documents and an identical payload hash; a real historical fixture migrates forward
  (`12` §13.3); a future-version save is refused, quarantined and left byte-identical on disk
  (`12` §7.3, F4).
- **Command.** `pnpm exec vitest run tests/save`.
- **Not delivered.** Meta effects: there were none in this phase (P3's Lab is retired, R-15.15, D-576). The Essence ledger and
  the region-clear, completion and Survival Essence of `R-15.3` and `R-15.4` were delivered by P2 T2.
  A failed or
  F4/F5 profile load can be overwritten by the next settle or purchase (STATUS).

### M8.1 — Save lab and reload gate

- **Goal.** Exercise the save service in a real browser across a reload.
- **Status.** DONE (2026-11-06). A dev-gated save lab (`?save=1`) drives a scripted run, settles it
  and reloads.
- **Gate.** Settle a short run, reload, and read back the same durable state: no double credit,
  one durable write per event, zero console errors, with vacuity controls.
- **Command.** `pnpm exec playwright test --grep "@M8"` (3 specs).

### M8.2 — Run and results UI

- **Goal.** Menu → run → level-up choice → death → results → keep-progress prompt → meta screen,
  all through UI, with the ratified strings of `08` §11.2 and the honesty rules of `05` §17.7.
- **Status.** Scoped and owner-ratified 2026-11-06; no code landed. Its scope overlaps P1 and P2
  (§12); whether it is folded into them is the owner's call.

---

## 6. Dependency map and parallelism

```
M⁻¹ ─► M0 ─► M1 ─► M2 ─► M3 ─► M4 ─► M5 ─► M6 ─► M7 ─► M7.5 ─► M8 ─► M8.1
                                                   └──────────► P1 ─► P1.5 ─► P2 ─► P3
```

All of M0–M8.1 has landed in some state (§3). From here the path is serial: P1, then P2, then
P3. Inside a milestone, two workers may run in parallel only when their write scopes are disjoint
**by file path**, not merely by layer name (two layers can share a directory such as
`src/content/keys/**`).

## 7. What a worker must be handed

The milestone contract (§4), plus the dispatch items of `AGENTS.md` §11, with *Read* as a closed list; the write scope as path prefixes; the
rule IDs; the gate command and the evidence to keep (measured output, never a self-reported
count); the prohibitions (no moves or deletes outside scope, no commit or push, no raised caps,
nothing built ahead of the milestone); and the milestone's known gaps (§5, `docs/STATUS.md`).
Review and adjudication follow `AGENTS.md` §2.

## 8. Concurrency and write scope

The concurrency rule is `AGENTS.md` §2.2. One file has one writer at any instant; the rulebook and the charter
are edited by one worker at a time; a write scope is declared before work starts; and
disjointness is a property of file paths, not layer names.

## 9. Version pinning

The stack and each item's state (installed, planned, deferred) are charter §2.5. Exact versions
live in `package.json` and `pnpm-lock.yaml`; every dependency is pinned exactly, with no ranges
and no alpha or experimental releases (init brief §14.1). A dependency is added in the milestone
that first uses it (three.js, React and Zustand in P1), after the research `AGENTS.md` §10
requires.

## 10. What this document does not own

Numbers (`01-core-rules.md`), the module map and paths (`10-modules.md` §3), browser-evidence
mechanics (`14-testing.md` §15), and process: review, severity, rounds and status words
(`AGENTS.md` §2, §6; status words `DESIGN-CHARTER.md` §6.5).

---

## 11. Fun-permitting conditions

The owner's instruction: the game must be fun, not just playable. Its playtest rows are
**added to** the correctness gates, never substituted for them.

### 11.1 The problem

Correctness gates cannot detect an unfun number, because an unfun number is a correct number.
Under the original ladder no human could play before M7. The §11.3 harness was the first remedy
(a developer feels combat from M2); P1 (§12) is the real one.

### 11.2 (retired)

No content; the number is kept so §11.3 onward keep their anchors.

### 11.3 The feel-check harness

A minimal-render combat harness under `src/render/harness/**`, reachable only in the dev server
through `?feel=1&lab=<name>` and launched headlessly by `pnpm feel` (`tools/feel-lab.mjs`).

#### 11.3.1 What the harness is

Owned by M2 and extended by M3–M5 as their evidence. It draws through the placeholder path
(`16` §5.3), shows geometry plus `DamageDealt`-driven damage numbers and hit flashes (`09`
§7.2/§7.3) and nothing else, is labelled prototype art (`09` §11.10), and is not reachable from
the shipping entry point.

#### 11.3.2 What the harness may not be

Not a second renderer (no particles, post-processing, audio, shake or LOD); not a gameplay
input path (manufactured `InputFrame`s only, never a sim mutation); not a place to put a number
(values come through the registry); not a gate (captures are owner-accepted, and no headless gate
depends on it).

#### 11.3.3 Scope

`src/render/harness/**` plus its dev mount in `src/app/dev/`.

#### 11.3.4 What a human can judge at each stage

| Stage | The harness or build shows | Questions a human can answer |
|---|---|---|
| M2 | damage and status labs | Is a hit readable? Is a crit distinct? Are burn, shock and slow distinguishable? |
| M3 | the lab plus a real level-up offer | Is the choice understandable without the docs? Are the options different? |
| M4 | real archetypes and the spawn director | Do the archetypes feel different in 30 seconds? Is the crowd readable at the cap? |
| M5 | the run | Does a Classic run hold attention? Does Survival visibly escalate? |
| P1+ | the game, in the production build | Everything, for the first time |

#### 11.3.5 The harness's end condition

The harness is evidence for M2–M5, not a phase built early. M6's gate deletes
`src/render/harness/**`, checked by a file-existence assertion in `tests/architecture/**`.
**Today the harness still exists** (M6 is PARTIAL). If it is still load-bearing when the three.js
renderer lands in P1, that is a finding: name the responsibility and give it an owner.

### 11.4 The tuning loop

A tuning change touches `content/` and nothing else (`11-content-schemas.md`: if retuning needs an
edit under `src/sim/`, the value is in the wrong place). One iteration: pick a committed replay
tape (`tests/fixtures/replays/`); change the value at its `content/` definition site; replay the
unchanged and changed builds on the same tape; diff the hashes (they must differ, or the edit did
not reach the run) and find the first divergence with the dev overlay's hash-diff view; record
the capture per §11.5. The tuned value is committed to its definition site; a runtime override
is not a tuning mechanism.

### 11.5 Per-milestone playtest gates

Each row is a human observation written so it can fail, with a named artifact. The subjective
half is owner-accepted; any mechanical half is `14` §15.5's row for that milestone, unchanged.
Artifacts go under `artifacts/playtest/` (gitignored).

| M | Command | Observation, and the failure | Artifact |
|---|---|---|---|
| M2 | `pnpm feel --lab damage` | A hit reads as a hit; a crit is distinct; a death reads as death. **Fail** if the observer cannot tell whether the last number was a crit. | `M2-damage-lab.png` + `.json` (tape, seed, hashes) |
| M2 | `pnpm feel --lab status` | Burn, shock and slow are distinguishable at a glance. **Fail** if two read as "the target looks wrong". | `M2-status-lab.png` |
| M3 | `pnpm feel --lab choice` | An offer's effect is clear without the docs; the options differ. **Fail** if the observer must open a doc. | `M3-choice.png` + `.json` |
| M4 | `pnpm feel --fight`, `--stress` | Archetypes differ within 30 s; the observer can name what hit them at the cap. **Fail** otherwise. | `M4-fight-30s.webm`, `M4-stress.png` + counters |
| M5 | `pnpm feel --run classic`, `--run survival` | The regions hold attention; Survival visibly escalates. **Fail** on a stretch with nothing to decide. | `M5-classic.png`, `M5-survival.webm` |
| M6 | per `14` §15.5 | The camera and VFX serve the fight; telegraphs stay visible. **Fail** if the observer loses the player. | `M6-camera.webm` |
| M7 / P1–P2 | per `14` §15.5 | A full Classic run completes; the player can name the ability that killed them; the level-up choice is clear; each creature feels distinct in its first 30 s; the observer wants a second run. **Fail** on the killer question or the second-run question. | `M7-run.webm` + `M7-verdict.md` |
| P1.5 | per `14` §15.5 | In a screenshot with at least 30 demons the observer finds the player at once; reads the event banner and names the event; says what each round-end card does without a doc; sees outlined, bright, readable models. **Fail** if the player is lost in the crowd, a banner is unreadable, or the observer needs a doc for a card. | `P15-crowd.png` + `P15-verdict.md` |
| M8 / P2 | per `14` §15.5 | The post-run Essence screen makes a failed run feel like it contributed. | `M8-results.png` |
| M8 / P3 | per `14` §15.5 | The same screen, re-captured with meta live (`DECISIONS.md` D-311): a failed run's Essence visibly buys a skill-tree point (R-22.14; the Lab is retired, D-576). **Fail** if the observer cannot say what the Essence bought. | `M8-results.png` + `M8-verdict.md` |

None of the M2–M5 captures has been taken. `pnpm feel` accepts `--lab damage|status`, `--fight`
and `--stress` today; `--lab choice` and `--run` are not built, and the fight and stress labs
crash on the first spawn (`docs/STATUS.md`).

### 11.6 What cannot be gated

"The game is fun", taste, difficulty feel, pacing, and whether a number is *right* cannot be
asserted by a machine. A gate phrased that way converts a real question into a checked box.
§11.5's rows are observations accepted by a person, not assertions.

### 11.7 Gate protection

1. Every headless gate stands; playtest rows are added to gates, never substituted for them.
2. The harness cannot become a gate (§11.3.2).
3. A harder difficulty setting is not a substitute for a tuned default; rows are judged on the
   default.
4. No runtime override counts as tuning (§11.4).

---

## 12. Next milestones P1–P3 and P1.5 (owner-confirmed 2026-11-07; P1.5 owner-requested)

P1, P2 and P3 were proposed by the 2026-11-07 review and **confirmed by the owner on
2026-11-07**, with the instruction to finish the project as a full-screen game. Whether M8.2 is
folded in remains the owner's call. Each is a vertical slice gated by Playwright on the
**production build** (`pnpm run build`, then served), plus a human playing it. Every existing
headless gate stays as a regression suite. Nothing new is designed: `08`, `09` and the M7 entry
above already specify the surfaces, except P1.5, which the owner added after P1 and whose design is in `01` §19, `09` §10.7–§11.11, `16` §12 and `DECISIONS.md` D-30–D-33, and P2, whose rule decisions and gap defaults are `DECISIONS.md` D-90–D-94 and the amendments they name.

### P1 — Walk, fight, level, die (one region, Classic)

- **Input service** (`src/services/`): keyboard and pointer produce a per-tick `InputFrame` fed to
  `stepSimulation` in the same tape format the determinism tests use, so replays still work.
- **Composition root** in `src/app/main.tsx` for the production build (`src/app/run/`): build the
  sim, drive the fixed-step loop, publish the render snapshot each frame, rendered by **three.js**
  (`src/render/scene/`, which replaced the interim raw-WebGL2 renderer; React and Zustand drive the
  UI; charter §2.5).
- **HUD** (health, XP bar, level, timer) from the view-model only (`AGENTS.md` §3); a **level-up
  overlay** calling `deliverLevelUpSelection`; **death → minimal results screen → restart.**
- **Gate:** a Playwright spec against the production build holds movement input, asserts that
  the player and at least one enemy moved and that HP or XP changed, picks a level-up option, and
  captures the HUD and the overlay; a headless liveness test asserts that after N ticks with
  input the player's and an enemy's positions differ from tick 0. A human plays for five minutes
  and records three sentences.

### P1.5 — Look and the round loop

The owner asked for real models instead of squares, an anime fantasy-MMO art style, more and stronger demons each round, a random event each round with a reward or buff, and a pick-one reward between rounds. The owner left the design calls to the coordinator, which overrides the init brief's scope ceiling (`AGENTS.md` §5) for these items only (`DECISIONS.md` D-32).

- **Goal.** After P1's game runs, a player sees bright cel-shaded familiar and demon models, meets a named event at the start of every round, faces more and stronger demons each round, and picks one of three rewards after every round, all in the production build.
- **Read** (closed list). `AGENTS.md`; this document §4, §11.5, §12; `01` R-11.5, R-11.16, R-11.17, R-11.22–R-11.24, R-16.1, R-16.5, §19; `02` §2.2, §5.3, §7.1, §7.4, §8.2 (Rounds), §9.1, §9.2; `04` §8.2, §8.5; `05` §3, §3.7; `06` §2.1, §2.3, §7; `07` §8.4; `09` §10.7–§10.12, §11.11; `10` §3.1, §8; `11` §5.7, §5.21; `13` §7; `16` §12; `DECISIONS.md` D-18, D-30–D-33.
- **Write scope.** Per task below; the scopes are disjoint by path.
- **Deliverables.** The tasks below.
- **Exit gate.** See the gate below.
- **Non-goals.** No audio; no new creatures, enemies, abilities or upgrades; no more than the four events of `R-19.7`; no GLB import or asset intake (the swap contract stays, `16` §6); no meta effects; no jump or dash (P2); no change to any rulebook value except the three the design names (`R-11.5`'s round factor, `R-16.1`'s stream count, `R-16.5`'s fold).
- **Blocks.** P2. **Owner.** The coordinator for design calls; the owner accepts the look (§11.5 row).

**Tasks.** Roles are `AGENTS.md` §2.1. The harness sets how many run at once (`AGENTS.md` §2.2). "Rules" are the rule IDs the task must satisfy. "Proves" is the check that fails if the implementation is deleted.

| # | Task | Role | Write scope | Rules | Proves |
|---|---|---|---|---|---|
| T0 | **Contract freeze** (types, the sixth stream, the hash fold, stubs). Adds the mesh-kind lanes 7–16, the `Round*` events, the `UiProjection` round and choice fields, `STREAM_EVENT` (index 5) and `RNG_STREAM_COUNT = 6`, `RoundState` on `World` with inert defaults and its `R-16.5` fold, `ModelRecipe` types, and empty stubs for the three recipe directories | Implementer (strong: determinism) | `src/core/contracts/**`, `src/core/events/**`, `src/core/rng/**`, `src/content/keys/**`, `src/sim/round/types.ts`, `src/sim/ecs/**`, `src/sim/hash/**`, `src/render/models/types.ts`, `src/render/models/recipes/*/index.ts`, `tests/unit/core/**`, `tests/unit/sim/hash/**`, `tests/determinism/hash-round-fold.test.ts` | R-16.1, R-16.5, R-19.3, R-19.4; `02` §7.1, §7.4, §8.2, §9.2; `16` §12.1 | A test that seeds streams 0–4 from fixed seeds and compares them to the pre-change values (deleting the "append, don't renumber" rule changes them); a hash test where mutating `world.round` or `STREAM_EVENT` changes the hash (and the inert state leaves a tape's per-tick hash equal across two runs); the architecture test that `EventKind` has one definition; `tests/unit/sim/hash/hashed-coverage.test.ts`, which parses `02` §2.2's `World` table and today expects fourteen members, expects fifteen (it is red from the day this design lands until T0 does) |
| T1 | **Round loop** (`RoundSystem`, round index, event draw, the four effects, the round-clear request) | Implementer (strong: determinism) | `src/sim/round/**` (not `types.ts`), `src/sim/systems/round-system.ts`, `src/sim/systems/registry.ts`, `src/content/events/**`, `tests/unit/round/**`, `tests/determinism/round-events.test.ts` | R-19.1, R-19.2, R-19.4–R-19.8, R-19.13, R-16.2, R-16.4 | The same `(runSeed, tape)` gives the same event sequence twice; a mutated `STREAM_EVENT` draw changes the hash (vacuity control); with the event registry emptied, streams 0–3 after N ticks equal the baseline run (stream isolation); round 1's only eligible event is `blessing_aura`; each effect has a test for its start, tick and end; the treasure imp pays Essence only if killed before the event ends; a star telegraph unresolved at round clear deals no damage |
| T2 | **Escalation** (the round factor in `D`, unlock rounds, the round burst, the event spawn and XP multiplier read sites, the Gilded Imp record, demon display names) | Implementer (standard) | `src/sim/spawn/**`, `src/sim/systems/reward-system.ts`, `src/content/balance/**`, `src/content/enemies/**`, `tests/unit/spawn/round-*.test.ts` | R-11.5, R-11.16, R-11.17, R-11.22–R-11.24, R-9.1, R-12.11 (unchanged) | `D` at wave 5 exceeds `D` at wave 1 at equal time and level, and `roundMult` is 1.0 in a gate encounter and in Survival; the archetype set at round 1 is `basic_crawler` only and grows by the R-11.23 table; the burst never lifts the accumulator past the backlog clamp; `eventSpawnMult` and `eventXpMult` of 1.0 reproduce the pre-change spawn and orb values |
| T3 | **Round-end choice** (the generator's `round` source, the FSM entry and queueing) | Implementer (strong: offer machinery) | `src/sim/upgrades/**`, `src/sim/progression/**`, `tests/unit/round-choice/**` | R-9.9, R-9.10, R-19.9–R-19.11, R-18.7; `04` §8.5; `05` §3.7 | A round offer never contains a `Passive`; position 1 is a power and position 2 an attribute when both are eligible; the same state gives the same offer; a `level` offer is unchanged; a round choice with `pendingLevelCount > 0` opens after the last level-up; a death discards it; it grants no level or XP |
| T4 | **Snapshot and projection** (the per-model `meshKind` lane, the round and `choice.source` fields) | Implementer (standard) | `src/sim/snapshot/**`, `tests/unit/snapshot/**` | `02` §9.1, §9.2; `16` §12.1 | The lane for each roster `EnemyDef`, creature and boss equals `16` §12.1's value, and an unknown model gives lane 0; `choice.source` is `round` for a round choice and `level` otherwise |
| T5 | **Render infrastructure** (palette, model builder, registry, toon material, outline, sky, ground, lights, animation driver, mesh-kind registry now fed by the model registry) | Implementer (standard) | `src/render/scene/**`, `src/render/models/build/**`, `src/render/models/palette.ts`, `src/render/models/registry.ts`, `src/render/models/index.ts`, `tests/unit/render/**` (not `models/recipes-*`) | `09` §10.8–§10.10, §11.11, §4.4 | The builder merges N parts into one geometry with a vertex-colour attribute and counts its triangles; the toon gradient map is nearest-filtered with no colour space; the animation driver allocates nothing per frame (allocation-guard test); an unknown lane draws as kind 0; no `render` import of `sim` beyond the snapshot type |
| T6 | **Recipes: familiars and objects** (3 creatures, 2 projectiles, 2 pickups, the portal, props) | Implementer (light or standard) | `src/render/models/recipes/familiars/**`, `src/render/models/recipes/objects/**`, `tests/unit/render/models/recipes-familiars.test.ts`, `tests/unit/render/models/recipes-objects.test.ts` | `09` §11.3, §3.4; `16` §12.2, §12.4 | Each recipe's triangle count is within its class row, its lateral extent covers the collider, its pivot is the feet centre and its forward `+Z`, and it has one geometry |
| T7 | **Recipes: demons** (5 archetypes, the Gilded Imp, 2 elites, 2 bosses) | Implementer (light or standard) | `src/render/models/recipes/demons/**`, `tests/unit/render/models/recipes-demons.test.ts` | `09` §11.3, §3.4; `16` §12.3 | As T6; and the nine demon silhouettes differ pairwise (a test compares their projected outlines on the XZ and XY planes and fails if two coincide) |
| T8 | **UI** (event banner, round counter, the overlay's `round` source) | Implementer (standard) | `src/ui/**` (not `src/ui/debug/**`), `tests/unit/ui/**` | `08` level-up UI; `02` §9.2; `R-19.9`, `R-19.10` | The banner renders from `RoundEventStarted` and `round.event` and hides after `PRES_EVENT_BANNER_S`; the overlay shows the `round` title for `source: "round"` and the same card interactions as a level-up; it reads only the view-model |
| T9 | **Integration and gate** (wiring, the lane-coverage test, the replay fixtures, the Playwright spec) | Implementer (strong) then Tester | `src/app/**`, `tests/browser/p15-*.spec.ts`, `tests/unit/snapshot/mesh-kind-lanes.test.ts`, `tests/unit/core/mesh-kind-lanes.test.ts`, `tests/fixtures/replays/**` | all above | The gate below |

**Order.** T0 first and alone. Then, in waves of the size the harness allows: {T1, T2, T5}, then {T3, T6, T7}, then {T4, T8} (these two depend only on T0 and may move earlier when a slot is free), then T9. The sim tasks T1–T4 change simulation outcomes, so none rewrites a replay fixture: T9 re-records `tests/fixtures/replays/**` once, after they have all landed. Each task gets an independent review (`AGENTS.md` §2.3) before the next wave starts.

**Doc-parsing tests that go red when this design lands, and who turns them green.** Four existing tests read the design and compare it to the code: `tests/unit/sim/hash/{hashed-coverage,design-transcription,projection-coverage}.test.ts` (the `World` member list of `02` §2.2 and the stream list of `02` §7.4 step 5, which now name `round` and `STREAM_EVENT`) and `tests/unit/combat/coverage-report.test.ts` (every in-scope rule ID, including R-11.22–R-11.24 and R-19.1–R-19.13, must be named by a test). T0 updates the first three in the same change as the code; T1–T3 turn the fourth green by naming the IDs they implement in their test names; T9 confirms `pnpm run test` is green.

**Gate.** All of these exit 0, with their named artifacts read back from disk:

1. `pnpm run typecheck`, `pnpm run lint`, `pnpm run test` (includes the headless tests named under "Proves" for escalation, event determinism and the choice), `pnpm run test:determinism`.
2. `pnpm run build`, then `pnpm exec playwright test --grep "@P15"` against the served production build. The spec, in one run: starts a run; asserts that at least two distinct mesh-kinds are drawn (the player's and a demon's), that a demon lane has a live instance and a demon is framed in front of the camera when the models picture is taken, and that `renderer.info.render.calls` is non-zero and within the tier value of `13` §7.1; asserts that the event banner shows **Dawn Blessing** within the first seconds (round 1's only eligible event, `R-19.5`), and captures it; holds movement input until the round clears, asserts that the round-end overlay opens with `choice.source = "round"`, three cards (a power, an attribute, a third), and captures it; picks a power (candidate 1 when it qualifies) and asserts that the phase returns to `RUN_ACTIVE`, the round index is 2 and the upgrade is applied, shown on the HUD's ability bar (`08` §6.2 H6); asserts that the player and an enemy moved and that there were zero console errors. **Vacuity control:** the mesh-kind assertion is also run against a synthetic snapshot of one repeated lane and must fail.
3. Artifacts: `artifacts/browser/P15-models.png`, `P15-event-banner.png`, `P15-round-choice.png`, `P15-crowd.png`, `P15-counters.json` (calls, triangles, mesh-kinds drawn, round index, the pick and its effect on the bar).
4. The §11.5 P1.5 row, owner-accepted: `artifacts/browser/P15-crowd.png` (written by the gate) and `P15-verdict.md`. Taste cannot be machine-gated (§11.6).

**Status words.** P1.5 is DONE when items 1–3 pass and the artifacts exist; the look is owner-accepted separately. With item 2 not evidenced it is complete-sim / unverified-render.

### P2 — A whole run

The owner confirmed four rule decisions for P2 on 2026-11-07 (`DECISIONS.md` D-90–D-93) and the gap defaults of D-94. With them written into the design, P2 can be built without guessing.

- **Goal.** A player starts the production build, walks the menus to a creature, a mode and a difficulty, plays a Classic run through regions 1 to 3 to the final boss or a Survival run to its first periodic boss, with jump and dash, and reaches a results screen whose Essence is in the save after a reload once the player keeps the run.
- **Read** (closed list). `AGENTS.md`; this document §4, §11.5, §11.7, §12; `01` R-1.3–R-1.14, R-2.4, R-2.5, R-2.9, R-2.13, R-3.1–R-3.17, R-7.5, R-9.1, R-10.15, R-11.5, R-11.6, R-12.1–R-12.13, R-13.1–R-13.8, R-14.9, R-15.1–R-15.12, R-18.8; `02` §2.2, §7.4, §9.1, §9.2; `05` §6; `07` §4, §5; `08` §2, §3.4, §4, §5, §6, §8, §10, §11; `09` §5.4, §5.5, §8; `10` §3.2; `11` §5.1; `12` §7, §8; `14` §15.5; `DECISIONS.md` D-90–D-94.
- **Write scope.** Per task below; the scopes are disjoint by path.
- **Deliverables.** The tasks below:
  - the main menu, character select and mode select (Classic or Survival, with a difficulty);
  - Classic regions 1 → 3 with the Guardian and the final boss, and Survival to its first periodic boss, with bosses that move and enrage;
  - jump, dash and dash i-frames on a custom kinematic controller (`R-2.9`'s amendment);
  - results with Essence converted through the **existing** save service on the guest path (`08` §2.5.2: the rank is settled unprompted, the account half only when the player keeps the run), and the unlocks the run earned;
  - pause and settings, with every unwired control visibly disabled and labelled "not in this phase" (`08` §2.4).
- **Exit gate.** See the gate below.
- **Non-goals.** No audio; no new creatures, abilities, passives, enemies or upgrades; no meta effects (`metaStats` stays empty until P3); no permanent-upgrade, collection or statistics screens (P3); no Challenge mode; no persistence of any setting `12` does not declare; no physics engine; no change to any rulebook value except `BOSS_DAMAGE_SCALE_COEF`'s own retune from measurement (D-93).
- **Blocks.** P3. **Owner.** The owner for the `BOSS_DAMAGE_SCALE_COEF` retune and the `R-10.15` result (three more abilities is the owner's call); the owner accepts the §11.5 M7 row.

**Tasks.** Roles are `AGENTS.md` §2.1. The harness sets how many run at once (`AGENTS.md` §2.2). "Rules" are the rule IDs the task must satisfy. "Proves" is the check that fails if the implementation is deleted. Paths are the P1 tree's; a task that finds a file elsewhere stops and asks (`AGENTS.md` §8).

| # | Task | Role | Write scope | Rules | Proves |
|---|---|---|---|---|---|
| D0 | **Design amendments** (this change): D-90–D-94, the `01` appends, `02` §9.2, `07`, `08`, `11` §5.1, this table, `14` §15.5 | Implementer (standard) | `docs/design/**` | `AGENTS.md` §1, §5 | `pnpm run lint` exits 0; every amendment cites its rule ID or doc line |
| T0 | **Contract freeze**: the `UiProjection` P2 fields, the `RunResultSummary` fields of `08` §8.3 (every `RunResult` field, name for name), `RunSetup` and the hub port (`HubPort`, `ProfileReadModel`, `SettingsModel`) in `core/contracts`, the `RunUiBridge` commands `quitToMenu` and `keepProgress`, the `Player` row's dash, coyote and jump-buffer columns (`02` §4.4) and the run row's `playerVelY` and `playerGrounded`, all with inert defaults and their `R-16.5` fold as hashed fields, `CharacterDef` with a nullable `passiveTraitId` and an empty creature registry entry, empty stub barrels for the new modules; re-records the replay fixtures once | Implementer (strong: determinism) | `src/core/contracts/**`, `src/core/index.ts`, `src/sim/ecs/**`, `src/sim/combat/player-store.ts`, `src/sim/player/player-entity.ts`, `src/sim/progression/run-progression.ts`, `src/sim/hash/**`, `src/sim/snapshot/ui-projection.ts` (neutral defaults only), `src/content/creatures/**`, `src/content/registry/**`, `src/content/player/kinematics-constants.ts`, `src/app/run/**` (the type seams only), the empty barrels `src/ui/{start,hub,settings,shell}/index.ts`, `src/ui/overlays/{pause,settings}/index.ts`, `src/services/settings/index.ts`, `tests/unit/core/**`, `tests/unit/sim/hash/**`, `tests/determinism/hash-dash-fold.test.ts`, `tests/fixtures/replays/**` | R-3.8, R-3.9, R-3.16, R-16.5; `02` §2.2, §7.4, §9.2; `08` §8.3; `11` §5.1 | A hash test where mutating each dash, coyote or buffer column, `playerVelY` or `playerGrounded` changes the hash and the inert state leaves a tape's per-tick hash equal across two runs; a test that parses `02` §9.2's `UiState` block and compares its field names with the keys of `UiProjection`; a type test that `RunResult` is assignable to `RunResultSummary` and the two have the same keys; an architecture test that each contract type is declared once |
| T1 | **Kinematics** (the controller of `R-2.9`'s amendment, jump, dash, charges, i-frames, obstacle tops) | Implementer (strong: determinism) | `src/sim/player/**` (the controller is `src/sim/player/kinematics/`), `src/sim/systems/movement-system.ts`, `src/sim/systems/damage-system.ts` (the i-frame read only), `src/sim/world/**`, `src/content/player/**`, `tests/unit/player/kinematics-*.test.ts`, `tests/determinism/player-kinematics.test.ts` | R-2.4, R-2.5, R-2.9, R-2.13, R-3.1–R-3.10, R-3.14–R-3.17, R-7.5 | A dash across a collider thinner than its per-tick displacement stops at the face, and the same scenario against a sweep-less integrator (the vacuity control, in the test) passes through it; the jump apex and apex time match R-3.6's formulas computed from the constants; releasing early clamps to R-3.7's velocity; coyote and buffer windows; an airborne dash holds `vy` and gravity resumes after it (R-3.17); the dash direction with no input is `aimYaw` (R-3.15); a second charge returns on the chained timer (R-3.16); an instance is discarded during the dash window and not one tick after (R-7.5); the player lands on a short obstacle and an enemy's `sampleGroundHeight` ignores its top (R-2.13) |
| T2 | **Essence ledger, run result and unlocks** (region-clear, completion and Survival Essence banked instead of dropped, `RunResult` completed, `unlocksEarned`) | Implementer (strong: reward arithmetic) | `src/sim/systems/stage-system.ts`, `src/sim/systems/run-termination-system.ts`, `src/sim/progression/run-result.ts`, `src/sim/progression/run-progression.ts`, `tests/unit/essence/**` | R-1.10, R-13.7, R-15.2–R-15.7, R-15.10, R-15.12 (no region or completion Essence in Survival) | A Classic victory's `essenceEarned` equals the sum of its R-15.3 sources computed in the test from the constants; `essenceBySource` sums to `essenceEarned`; a Survival run banks no `ESSENCE_REGION_CLEAR` and no completion bonus; an abandoned run keeps banked kills and forfeits the completion bonus (R-15.10); `unlocksEarned` names `aquafin` on a Guardian kill and `thornback` on victory (R-15.7); removing the bank call changes the total |
| T3 | **Boss and region runtime** (boss movement, enrage speed, `BOSS_DAMAGE_SCALE_COEF`, the Classic gate-to-victory path, Survival's periodic boss, boss tier Essence in both modes) | Implementer (strong: boss FSM) | `src/sim/boss/**`, `src/sim/stage/**`, `src/sim/systems/boss-start-system.ts`, `src/content/bosses/**`, `src/content/maps/**`, `tests/unit/boss/**`, `tests/determinism/boss-run.test.ts` | R-1.4–R-1.12, R-12.1–R-12.13 (R-12.7's speed multiplier has a mover to act on; R-12.11's amendment), R-13.1–R-13.8, R-15.12 (boss tier in both modes) | A boss's damage factor is `1 + coef × (D − 1)`, equals 1 at `D = 1` and differs from the bare `D` (R-12.11); an enraged boss moves faster by R-12.7's multiplier than the same boss before enrage; a headless Classic run goes region 1 → portal → region 2 → portal → region 3 → final boss → `victory`; a Survival run spawns its first periodic boss at `SURVIVAL_BOSS_PERIOD_S`; a Survival boss kill banks its tier Essence (R-15.12); `D` at each boss start is recorded in the test output |
| T4 | **Creature records** (three records, the registry entry, the loadout read from them) | Implementer (standard) | `src/content/creatures/**` (not `types.ts`), `src/content/registry/**`, `src/sim/progression/start-loadout-caller.ts`, `src/sim/progression/loadout.ts`, `tests/unit/creatures/**` | R-5.2, R-15.7, R-15.8 (amended), R-10.15 (clarified) | The three records are equal in every field except `id`, `displayName`, `description`, `modelId`, `startingAbilityId`, `ultimateId` and `unlockRequirementId`; every starter and ultimate resolves; a null `passiveTraitId` validates and an empty string does not; a run built from each creature holds that creature's starter in active slot 0; removing a registry entry fails resolution |
| T5 | **Snapshot and projection** (`dash`, `waveIndex`, `portal`, `regionNameKey` published) | Implementer (standard) | `src/sim/snapshot/**`, `tests/unit/snapshot/**` | `02` §9.1, §9.2 (P2 fields) | `dash` mirrors the player's charges and recharge timer; `waveIndex` is present in a wave region's wave states and absent in region 3, a gate and Survival; `portal` is absent before `PortalSpawned`, present with `chargeTicks` at zero when the player stands outside the radius, and absent after activation; `regionNameKey` equals the `RegionDef.id` of the stage's region |
| T6 | **Settings service and input edges** (`services/settings`, jump and dash edges, the `R-18.2` input edges) | Implementer (standard) | `src/services/settings/**`, `src/services/input/**`, `tests/unit/settings/**`, `tests/unit/input/**` | R-14.6, R-14.7, R-3.6 (buffer), R-18.2, R-18.8; `08` §10, §11.1–§11.3; `12` §5.2 | `Space` produces one jump edge per press and none from key repeat; `Shift` produces one dash edge; only `camSensitivity`, `difficulty` and `reduceMotion` reach the durable record through the real save service and a session-only setting writes nothing (a spy on the save service); `reduceMotion: true` on load turns both motion toggles on (`08` §11.1's lossy rule) |
| T7b | **Settings panel** (the `SettingsHub` body, reused by the overlay) | Implementer (standard) | `src/ui/settings/**`, `src/ui/store/settings-store.ts`, `tests/unit/ui/settings-*.test.tsx` (`D-200`) | `08` §2.4, §11.1–§11.4 | Each of the five controls of `08` §2.4's P2 rows renders disabled with its exact label as visible text and **no** handler prop; the working controls change the settings store; the difficulty read-out is disabled with "set at run start" inside a run; a test that renders every row fails if a disabled control has an `onClick` or `onChange` |
| T8 | **HUD additions** (region name, objective, wave strip, portal prompt, boss bar and phase pips, ability and ultimate icons, run currency, dash pip) | Implementer (standard) | `src/ui/hud/**`, `tests/unit/ui/hud/**` | `08` §6.1–§6.7 (H4, H5, H6, H7, H8, H9, H10, H11, H12, H14 as amended) | Rendered from a static fixture projection, no HUD component re-renders as simulated time grows (§6.3); H11 reads `waveIndex`, H12 reads `portal`, H14 reads `dash`; the boss bar is hidden when `boss` is undefined; H4 resolves `regionNameKey` through content |
| T10 | **Render world** (platforms, walls, obstacles, the portal and its charge ring, boss and hazard telegraphs, camera collision push-in and boss framing) | Implementer (standard) | `src/render/scene/**`, `src/render/camera/**`, `tests/unit/render/**` | R-2.4, R-2.5, R-4.3, R-4.6, R-12.8, R-13.4; `09` §5.4, §5.5, §8 | Every `RegionDef` collider yields one drawn box and a platform and the arena wall are present; a telegraph is drawn from the sim's state and its duration is read from ticks, not frame time (`09` §8.1); the camera never ends inside a collider (a sweep over the three regions); the boss framing runs during `BOSS_INTRO` only; no `render` import of `sim` beyond the snapshot type |
| T7 | **Hub screens** (`Start` to `Boot` to `MainMenu`, `CharacterSelect`, `ModeRegionSelect`) | Implementer (standard) | `src/ui/hub/**` (not `src/ui/hub/settings/**`), `src/ui/store/**`, `tests/unit/ui/hub/**` | `08` §2.1–§2.5, §3.1a, §4.1, §5.1–§5.4 | Select is disabled for a locked creature and shows its requirement; Begin run is disabled until a creature and a mode are chosen; Survival shows no region row and Classic shows three names with no control; a null passive shows the §2.4 label; every edge of `08` §2.2 between hub nodes is tested in both directions (`Esc` and Back reach the stated node); no hub screen imports `sim` |
| T9 | **Pause, settings overlay and results** | Implementer (standard) | `src/ui/overlays/**`, `tests/unit/ui/overlays/**` | `08` §7, §8.1–§8.5, §2.4; R-1.11, R-14.9, R-15.4, R-18.8 | Resume, Settings and Exit run work and Exit asks for a confirm; the build inspector and the statistics panel are the disabled labelled rows; the results screen shows every `08` §8.3 field from a `RunResultSummary` fixture, offers "Keep progress?" for the current run only, and shows no "Saving…" chip on the guest path unless a conversion the player accepted is in flight (§8.4, §2.5.5); Retry and Main Menu are never made to wait on an acknowledgement that will not arrive; `Esc` resolves the level-up offer via Skip, never a close (`R-9.10`, §7.3, §7.4); during `RUN_RESULTS` it advances the reveal while unfinished (§8.4) and returns to `Camp` when finished (§8.2, §10.2) |
| T11b | **Run lifecycle and save flow** (`RunSetup` into `createSim`, the guest rank settle on `RunEnded`, the keep-progress conversion, abandon, restart with a new seed) | Implementer (strong: persistence) | `src/app/run/**`, `tests/unit/app/run/**` | R-1.2, R-1.11, R-14.9, R-15.4, R-15.10, R-18.8; `08` §2.5.2, §3.4, §8.4, §8.5; `12` §7, §8.1, §8.1.2 | Each of the three creatures starts a run with its own starter; an ended guest run calls `settleCharacterRank` and leaves the profile's Essence unchanged; accepting "Keep progress?" calls `settleRun` on that run's frozen result once and raises the profile Essence by exactly `essenceEarned`, and a second acceptance, or an offer for an older run, is refused (`12` §8.1.2's `lastSettledRunId` guard); an abandoned run ends with `outcome: abandoned` and keeps its banked kills (R-15.10); Retry builds a new sim with a new `runSeed` and the same setup; a conversion failure leaves the actions enabled with the failure shown |
| T12 | **Headless whole-run gates** (a scripted bot and the named runs) | Implementer (strong), then Tester | `tests/headless/p2-*.test.ts`, `tests/harness/bot/**` | R-10.15 (never-empty offers), R-11.5, R-12.11, R-15.3, R-15.4, R-15.12; `14` §15.5 | The bot, on Easy, takes a Classic run to `victory` and a Survival run to the death of its first periodic boss; no offer is empty over either run and the fallback-slot count is printed (R-10.15); after the conversion of `12` §8.1.2 the profile Essence equals the run's `essenceEarned`, through the real save service; the bot run with the bot's input stream emptied does not reach victory (vacuity control); each boss's measured `D` is written to `artifacts/playtest/P2-boss-d.json` (not built: nothing writes it) |
| T11a | **App shell** (route shell, `Start`, `Boot` content load and its failure panel, hub and run routes) | Implementer (standard) | `src/app/main.tsx`, `src/app/routes/**`, `src/app/index.ts`, `tests/unit/app/routes/**` | `08` §2.1–§2.3, §3.1, §3.1a; `09` §2.1; charter §6.2 | The route graph equals `08` §2.2's edges (a test walks every edge and asserts no node is a dead end, §2.3); a content-load failure shows the retry panel and Back; the production bundle carries no dev surface (`DECISIONS.md` D-11) |
| T13 | **Integration and gate** (wiring, the replay fixtures, the Playwright config and spec) | Implementer (strong) then Tester | `src/app/**` (glue only), `playwright.config.ts`, `tests/browser/p2-*.spec.ts`, `tests/fixtures/replays/**` | all above | The gate below |

**Order.** D0 first (this change), then T0 alone. Then, in waves the harness allows, each task independent of the others in its group: {T1, T2, T3}, {T4, T5, T6}, {T7b, T8, T10}, then {T7, T9, T11b} (T7 needs T4 and T7b; T9 needs T7b and T2; T11b needs T2, T4, T5 and T6), then T12 (needs T1–T6), then T11a (needs T7, T7b, T8, T9, T11b), then T13. A task whose inputs are ready may move into a free slot earlier. Each task gets an independent review (`AGENTS.md` §2.3) before the next group starts. T3 and T2 both touch the stage machine's outputs: T2 owns `src/sim/systems/stage-system.ts` and T3 owns `src/sim/stage/**`, and a change that needs the other's file is a §8 stop-and-ask.

**Replay fixtures.** T0 changes the hash fold, so it re-records `tests/fixtures/replays/**` once. T1 changes player outcomes and T3 changes boss outcomes, so from T1 until T13 the replay-fixture tests (`tests/determinism/golden-tape.test.ts`, `replay.test.ts`, `rich-replay.test.ts`) are the only tests allowed to be red; each task's report names them and shows every other test green, and T13 re-records the fixtures once more after every sim task has landed (`DECISIONS.md` D-94, G13).

**Doc-parsing tests that go red when this design lands, and who turns them green.** D0 adds five rule IDs (`R-2.13`, `R-3.15`, `R-3.16`, `R-3.17`, `R-15.12`) and no `World` member or stream, so it turns exactly one existing test red: `tests/unit/combat/coverage-report.test.ts` ("no rule is uncovered unless it is on the known-uncovered list", which requires every `**R-n.m — ` header in `01` to be named by some test). T0 puts the five IDs on that test's known-uncovered list with the owning task, and the task that implements each removes its entry: T1 for `R-2.13`, `R-3.15`, `R-3.16` and `R-3.17` (it names them in its test names), T2 and T3 for `R-15.12` (T2 for no region or completion Essence in Survival, T3 for boss tier Essence in both modes). The amendments to `R-2.9`, `R-10.15`, `R-12.11` and `R-15.8` mint no ID, so they redden nothing; T3 adds `BOSS_DAMAGE_SCALE_COEF` to `tests/unit/rule-values.test.ts`, which pins each constant to the rulebook's literal. The hash-transcription tests `tests/unit/sim/hash/{hashed-coverage,design-transcription,projection-coverage}.test.ts` read `02` §2.2 and §7.4 and are green on the P1.5 tree; T0 changes the `Player` row's columns in `02` §4.4 and the code together, so they stay green. T13 confirms `pnpm run test` is green.

**Gate.** All of these exit 0, with their named artifacts read back from disk:

1. `pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, `pnpm run test:determinism`.
2. The headless whole-run gate, `pnpm exec vitest run tests/headless/p2-`: the bot, on **Easy**, takes a Classic run to `victory` with the mid build (`tests/harness/mid-build.ts`, `DECISIONS.md` D-569) and a Survival run, without a build, through its first periodic boss; no offer is empty (R-10.15); after the keep-progress conversion the profile Essence equals `essenceEarned`; the vacuity control (an emptied input stream) does not reach victory. The measured `D` at each boss is in `artifacts/playtest/P2-boss-d.json` (not built: nothing writes it), and the owner retunes `BOSS_DAMAGE_SCALE_COEF` from it (D-93).
3. `pnpm run build`, then `pnpm exec playwright test --grep "@P2"` against the served production build, in the `production` project, which `playwright.config.ts` matches to `p2-*.spec.ts`. The spec runs in **real time**, or with `page.clock` advancing the page's own timers, and never changes the sim rate or a constant (§11.7 rule 4; `DECISIONS.md` D-94, G11). It pins the seed through the page's entropy source as the P1 gate does, and reads state from the DOM and the renderer's GPU uploads, since the shipped bundle publishes no test API. In one run it:
   - walks `Start` → Play → `MainMenu` → `CharacterSelect`, asserts that exactly one creature is selectable on a fresh profile and the two locked ones show their requirement text, that **Passive — not in this phase** is visible, selects it, and asserts that `ModeRegionSelect` shows three region names with no control in Classic and none in Survival, then begins a run;
   - holds `Space` and asserts that the player's matrix `y` rises above ground and returns, then presses `Shift` with a direction held and asserts that the dash pip row loses a lit pip, that the player moved farther in the following frames than a walk of the same duration allows, and that the pip returns (the dash assertions are also run with no `Shift` press and must fail);
   - asserts the HUD shows the region name, the objective and the dash pip, picks a level-up option and asserts the phase returns to `RUN_ACTIVE`;
   - opens the pause menu, asserts Resume works and that the build inspector, the statistics panel, the graphics tier, the three volume sliders and the damage-numbers toggle are disabled, labelled "not in this phase" and have no handler, then asks to exit and confirms;
   - plays until the run has earned Essence (the HUD figure is above zero, asserted, so a zero balance can never satisfy the reload check), then reaches `RunResults` with outcome `abandoned`, asserts the results screen shows the `08` §8.3 fields, an Essence figure and the "Keep progress?" action, keeps the run, waits for the committed balance, reloads the page, and asserts the durable Essence balance (read from the page's IndexedDB) equals the figure shown (the M8 reload check, once, no double credit); then chooses Retry, asserts a new run starts with a different seed, earns Essence again and abandons it **without** keeping it, reloads, and asserts the balance is unchanged (the guest path credits nothing it was not asked to keep);
   - asserts zero console errors across the whole run, and that the player and an enemy moved.
   **Vacuity control:** the jump and dash readers are also run against a frozen page (`visibilitychange → hidden`, `R-14.5`) and must report no movement.
4. Artifacts: `artifacts/browser/P2-camp.png`, `P2-character-select.png`, `P2-mode-select.png`, `P2-run-hud.png`, `P2-pause.png`, `P2-results.png`, `P2-survival-boss.png`, `P2-saved-before.json`, `P2-saved-after.json`, `P2-counters.json` (draw calls, triangles, mesh-kinds drawn, dash and jump readings).
5. The §11.5 M7 and M8 / P2 rows, owner-accepted: a human plays a full Classic run and a Survival run on the production build on **Normal** (§11.7 rule 3), recording `artifacts/playtest/M7-run.webm` and `M7-verdict.md`, and captures `artifacts/playtest/M8-results.png`. Taste and feel cannot be machine-gated (§11.6).

**Status words.** P2 is DONE when items 1–4 pass and the artifacts exist; the human playtest of item 5 accepts it and closes M7. With item 3 not evidenced it is complete-sim / unverified-render.

### P3 — Meta loop, feel and performance

The owner answered the P3 questions on 2026-11-07 (`DECISIONS.md` D-300, D-301, D-303, D-306, D-307, D-309 (1)–(3)) and delegated the rest to the coordinator (D-302, D-304, D-305, D-308, D-309 (4), D-310–D-312). With them written into the design, P3 can be built without guessing.

**Amended (`DECISIONS.md` D-576).** The owner removed the Lab (R-15.15). Its parts of this phase (the meta contracts of T0, the five upgrades of L-A, L-B, the meta math of L-C, L-G and the `metaStats` wiring of L-L) no longer exist; the task table stays as the phase's record. The goal, deliverables and gate below are the current ones: the Essence the loop spends buys a skill-tree point.

- **Goal.** A fresh profile plays a run, keeps it, buys a Max HP % rank in the Skill Tree, and starts a second run whose HUD shows a different max health, in the production build; the Collection and Statistics screens show the profile's unlocks and counters; the render and sim budgets of `13` are measured as far as this host allows, and the rest is one owner command.
- **Read** (closed list). `AGENTS.md`; this document §4, §11.4–§11.7, §12; `01` R-6.1–R-6.3, R-7.1, R-7.10, R-15.1–R-15.13, R-18.8, R-18.15; `05` §5.3, §5.4, §9, §10, §11; `08` §2, §3.2, §4, §8; `10` §3.1, §7.9, §8; `11` §5.15, §5.16; `12` §2.2–§2.4; `13` §7, §10, §12, §12.1; `14` §9, §15.2–§15.5; `DECISIONS.md` D-210, D-252, D-300–D-312.
- **Built before P3** (re-checked against the P2 tree on 2026-11-07, so no task below repeats it): the in-run stat sheet (`sim/progression/derived-stats` folds and `sim/player/player-stats`: max health, move speed, damage pool and flat adds, crit chance, healing effectiveness, damage reduction, regen, `elementPct`, all read from the run's modifiers, P1.5); the Essence ledger and every award path including region clear, completion, Survival score and skip (`sim/progression/essence-ledger`, `sim/systems/stage-system`, `sim/systems/level-up-system`, P2 T2); the three creature records (P2 T4); `settleRun`, the unlock merge, the statistics fold and `SaveService.purchase` with its refusals (`services/save`); the hub shell, the hub port's read half, the guest and Keep progress flow (P2 T7, T11b); the headless play bot (`tests/harness/play-bot.ts`, P2 T12). **Still inert:** `RunConfig.metaStats` is declared and read by nothing, and every caller passes `{}`; `unlocksEarnedFor` hard-codes R-15.7's two rules; there is no `src/content/meta/`, no Laboratory, Collection or Statistics screen, no stress tape and no performance capture.
- **Write scope.** Per task below; the scopes are disjoint by path.
- **Deliverables.** The tasks below:
  - the three `UnlockDef` records, validated at load (the five `MetaUpgradeDef` records are retired, R-15.15);
  - the permanent build (`RunConfig.buildEntries`, R-22.8) folded once per run from the class tree and gear (built in P4 B4 and B5);
  - the Collection and Statistics screens on the hub port, enabled on the main menu;
  - the stress tape, a headless performance harness, a browser render-counter capture and the economy pacing report;
  - a gate spec on the production build for the loop above.
- **Exit gate.** See the gate below.
- **Non-goals.** No `Fortune` or `Magnetism` upgrade (R-15.5); no purchasable unlock (R-15.11); no new creature, ability, enemy or upgrade; no change to any rulebook value other than the R-6.2, R-15.5, R-15.9, R-18.15 amendments and R-15.13 that D0 made; no degradation tiers and no `PerfOverlay` (D-309 (2)); no dev surface in the production bundle (D-306); no hub canvas (D-303); no Statistics row beyond the nine (D-304); no tuning pass until the owner has played (T-TUNE).
- **Blocks.** The MVP decision. **Owner.** The owner for the M8 / P3 row, the tuning sessions, any change to an Essence value or price, and the target-hardware timings.

**Tasks.** Roles are `AGENTS.md` §2.1. The harness sets how many run at once (`AGENTS.md` §2.2). "Rules" are the rule IDs the task must satisfy. "Proves" is the check that fails if the implementation is deleted. Paths are the P2 tree's; a task that finds a file elsewhere stops and asks (`AGENTS.md` §8).

| # | Task | Role | Write scope | Rules | Proves |
|---|---|---|---|---|---|
| D0 | **Design amendments** (this change): `01` R-6.2, R-15.5, R-15.9, R-15.13, R-18.15; `05` §5.3, §5.4, §7.2, §9, §10; `08` §3.2, §4, §5; `10` §3.1, §3.2, §7.9, §8; `11` §5.15, §5.16; `12` §2.2; `13` §10, §12.1; `14` §9, §15.3, §15.5; D-300–D-312; this table | Implementer (standard) | `docs/design/**` | `AGENTS.md` §1, §5 | `pnpm run lint` exits 0; every amendment cites its rule ID or doc line |
| T0 | **Contract freeze**: `MetaUpgradeId`, `UnlockId`, `MetaStatKey`, `MetaStats` (the five keys of R-15.13, each an additive fraction), `PurchaseOutcome` and `StatisticsReadModel` in `core/contracts`; `ProfileReadModel.metaLevels` and `.statistics` and `HubPort.purchaseUpgrade`; `createHubPort` implementing them over `SaveService.purchase`, with an injected `isRunLive` that refuses `RUN_LIVE`; `RunConfig.metaStats` typed `MetaStats`; `MetaUpgradeDef` and `UnlockDef` as types only; R-15.13 added to the known-uncovered list of `tests/unit/combat/coverage-report.test.ts` with owner L-C | Implementer (strong: contracts) | `src/core/contracts/meta.ts`, `src/core/contracts/hub-port.ts`, `src/core/contracts/index.ts`, `src/core/index.ts`, `src/app/hub/**`, `src/content/meta/types.ts`, the type declaration of `RunConfig.metaStats` in `src/sim/bootstrap.ts` (one line), `tests/unit/core/meta-contract.test.ts`, `tests/unit/app/hub/**`, `tests/unit/combat/coverage-report.test.ts` (the known-uncovered list only) | R-15.5, R-15.13, R-18.15; `05` §9.1, §10.1; `08` §4.6 | A type test that a `Partial<Record<MetaStatKey, number>>` is assignable to `MetaStats` and that an unknown key is not; each contract type is declared once (the architecture test); `purchaseUpgrade` on a profile that cannot pay returns `INSUFFICIENT_ESSENCE` and a maxed upgrade returns `MAX_LEVEL`, with the profile object unchanged and no write (a spy on the store); with `isRunLive` true it returns `RUN_LIVE` and writes nothing, and removing that check turns the test red; `core` still imports nothing above L0 (`tests/architecture/layers.test.ts`) |
| L-A | **Meta content** (five upgrades, three unlocks, the validators, the registry entries; the hub's `UNLOCK_TEXT` stays until L-H) | Implementer (standard) | `src/content/meta/**` (not `types.ts`), `src/content/index.ts`, `src/content/registry/**`, `tests/unit/content/meta/**` | R-15.5, R-15.7, R-15.8, R-15.11; `05` §9.1, §10.1; `11` §5.15, §5.16 | The five ids equal the D2 default keys of `12` §2.2; `costBase × (level + 1)` reproduces R-15.5's price for every level of every upgrade and is strictly increasing; `levelMax` equals `META_UPGRADE_LEVEL_MAX`; the three unlocks equal R-15.7's table and `aquafin` names `guardian_rootbeast`; each `CharacterDef.unlockRequirementId` resolves; the validator, fed one bad record per rule of `11` §5.15 and §5.16 (wrong id set, duplicate, `effectPerLevel ≤ 0`, an unresolved boss id, an `essencePurchase` trigger, a second `starter`), names the file, the field and the rule ID for each, and accepts the shipped records |
| L-B | **Purchase transform on the defs** (the local base table deleted) | Implementer (standard) | `src/services/save/meta.ts`, `src/services/save/types.ts` (import `MetaUpgradeId` from contracts), `tests/save/meta/**` | R-15.5, R-18.8, R-18.15 | `priceOf` reads `META_UPGRADE_DEFS` and no base table remains in `meta.ts` (a test greps the module for the five literals and fails if one is present); the existing purchase tests pass unchanged; a balance equal to the cost succeeds; a maxed upgrade refuses `maxed` even at zero balance (05 §9.4's order); a refusal returns the same object; one write per purchase |
| L-C | **Sim meta math and the unlock evaluator** (`metaStatsFromLevels`, the meta factor in the stat folds, `allocatePlayerEntity` and `syncPlayerMaxHealth` taking the meta-scaled health, `evaluateUnlocks` over `UNLOCK_DEFS`, the `metaStats` hash fold) | Implementer (strong: determinism and reward arithmetic) | `src/sim/progression/{meta-stats,unlock-eval,derived-stats,run-progression,run-result,index}.ts`, `src/sim/player/{player-entity,player-stats}.ts`, `src/sim/combat/health.ts`, `src/sim/systems/{movement-system,level-up-system}.ts` (the meta factor only), `src/sim/bootstrap.ts`, `src/sim/hash/**`, `docs/design/02-simulation.md` (the §2.2 and §7.4 rows for the new hashed field only, in the same change as the code), `tests/unit/sim/progression/meta-*.test.ts`, `tests/unit/sim/hash/**`, `tests/determinism/meta-stats-hash.test.ts`, `tests/unit/combat/coverage-report.test.ts` (removes R-15.13 from the known-uncovered list) | R-15.9, R-15.13, R-18.15, R-6.2, R-7.1, R-7.10, R-3.1, R-6.3, R-15.7, R-16.5 | `metaStatsFromLevels` for each upgrade at levels 1, 5, 6, 7, 8, 9 and 10 equals the clamp of R-15.9 computed in the test from the R-15.5 numbers, and the binding levels are 7 (`vitality`), 9 (`power`), 6 (`recovery`) and never (`agility`, `precision`); two upgrades on one stat add before the clamp; test names carry `R-15.13`; max health, damage pool, move speed (clamped by R-3.1's cap), healing effectiveness and crit chance each read `(in-run result) × (1 + m)` (crit: `+ m`), with a vitality-only `metaStats` raising spawn max health by exactly its value and an empty `metaStats` reproducing today's numbers; an in-run max-health apply after spawn leaves the meta term unchanged and does not heal (R-18.15, R-7.1); two runs of one tape differing only in `metaStats` differ in the R-16.5 hash (the hash-mutation control: removing the fold makes them equal); `evaluateUnlocks` returns `aquafin` for a result with a `guardian_rootbeast` kill, `thornback` for a Classic victory, nothing for a Survival victory and nothing for an owned creature, and removing the `bossDefeat` branch fails the first |
| L-G | **Laboratory** (N5) | Implementer (standard) | `src/ui/hub/lab/**`, `tests/unit/ui/hub/lab/**` | R-15.5, R-15.9, R-15.13, R-18.15; `08` §4.3, §4.6 | A view-model from `(ProfileReadModel, META_UPGRADE_DEFS)`: exactly five rows, no Fortune or Magnetism; Purchasable, `MAX_LEVEL` ("Max level") and `INSUFFICIENT_ESSENCE` ("Insufficient Essence — need N", N the price) each tested, in `05` §9.4's order (a maxed row at zero balance reads "Max level"); the level shown is the read model's, not the request's; the "Effect capped" badge appears on `vitality` from level 6, `power` from 8, `recovery` from 5 and never on `agility` or `precision`, and the delta shown for a capped level is the clamped one; a disabled Purchase has no `onClick`; a refusal outcome shows its message and leaves the row's level unchanged; Back reaches `MainMenu` |
| L-H | **Collection** (N4) and the unlock text move | Implementer (standard) | `src/ui/hub/collection/**`, `src/ui/hub/hub-strings.ts`, `src/ui/hub/hub-view.ts`, `src/ui/hub/camp.tsx`, `src/ui/hub/creature-details.tsx`, `tests/unit/ui/hub/collection/**`, `tests/unit/ui/hub/**` (the existing hub tests it must update) | R-15.7, R-15.8; `08` §4.2, §5.1, §5.2 | Three cards from `CREATURE_DEFS`; a locked card shows the `UnlockDef.requirementText` and has **no** Select control (the node is absent, not disabled); an owned card shows "Unlocked"; the chip is desaturated when locked and there is no canvas element on the screen; a null passive shows `Passive — not in this phase`; `UNLOCK_TEXT` is deleted and `CharacterSelect` reads the same text from the defs; an id with no def fails loudly instead of printing itself |
| L-I | **Statistics** (N6) | Implementer (standard) | `src/ui/hub/statistics/**`, `tests/unit/ui/hub/statistics/**` | R-15.1; `08` §4.4 | Exactly nine rows in `08` §4.4's order and no tenth (a test counts the rows and names them); the two times format `hh:mm:ss` (`3661` shows `01:01:01`); a fresh profile shows zeros, `00:00:00` for the times; no control that clears; the values equal the read model's |
| L-K | **Performance harness, headless** (the stress tape, the 10 s smoke, `perf-sim`) | Implementer (strong: determinism and hot paths) | `tests/headless/perf-stress-smoke.test.ts`, `tests/headless/perf-pool-cycles.test.ts`, `tests/fixtures/replays/stress.*`, `tools/perf-sim.mjs`, `package.json` (the `test:perf:smoke` script only) | `13` §10, §12 (A5, A6, A9–A11, L2, L3); R-11.14, R-16.5 | The smoke variant reaches the enemy cap and a projectile load in the same sample it reads the counters (a run with the spawn director off fails that assertion), `pool.grow` is zero, overflow counters are non-negative and no damage instance is dropped (A10, A11); pools return to baseline over ten wave cycles (L2); heap after three region transitions is not above heap after one (L3, Node heap, labelled a proxy); the tape's sidecar records the ability-by-role mapping (D-308); `tools/perf-sim.mjs` writes `artifacts/perf/P3-sim-timing.json` with A5 and A6 p95 and the host fingerprint labelled `host-measured, not target` |
| L-J | **Economy pacing report** (headless, observation) | Implementer (standard) | `tests/headless/economy-pacing.test.ts`, `tools/economy-report.mjs` | R-15.3–R-15.6, R-15.10, R-9.1 | Over N seeds × {Easy, Normal} × {Classic, Survival} the bot's runs satisfy hard invariants: a failed region-1 run banks above zero, `Σ essenceBySource = essenceEarned`, Survival banks no region or completion Essence (R-15.12), abandoned keeps banked kills (R-15.10); an emptied input stream banks less (vacuity); the report writes median, p10 and p90 Essence per run and runs to the first purchase to `artifacts/playtest/P3-economy.json` and states whether D-307's target holds. **No pass threshold on D-307's first-purchase pace.** The test does assert R-22.22's tree band and R-23.21's runs-to-max band, on the medians over the victorious full Classic runs, and that those victories number at least R-23.34's minimum (`DECISIONS.md` D-575, D-577, D-582). If a target does not hold, the report says so and the owner decides: every lever is a rulebook value |
| L-M | **Render-counter capture** (browser, production project) | Implementer (standard) | `tests/browser/p3-perf.spec.ts`, `tests/browser/p3-perf-capture.ts` | `13` §7.1, §7.2, §12.1; `14` §15.3, §15.4 | An init script wraps the page's WebGL draw calls and `requestAnimationFrame` (no test API, D-306); at the stress load (enemy rows at the cap, read from the enemy matrix buffer as P1's spec does) it asserts `calls > 0`, `triangles > 0`, and both within `13` §7.1 and §7.2 imported from their definition site; a zero-load control and a blank-page control fail the `> 0` assertions; frame times are recorded and not asserted; with `P3_TARGET_HW=1` set, A1–A4 are asserted on them and `P3-target-timings.json` is written; unset, those rows are written `unmeasured`; `P3-render-counters.json` carries the renderer string, CPU and "software GL, timings not target" |
| L-L | **App wiring** (`metaStats` at run start, the screens on the menu and the route graph) | Implementer (standard) | `src/app/run/create-run-sim.ts`, `src/app/run/run-lifecycle.ts` (D-410), `src/app/hub/hub-port.ts` (D-411), `src/app/dev/**` (the `{}` comments), `src/ui/shell/hub-shell.tsx`, `src/ui/shell/index.ts`, `src/app/shell/**`, `src/ui/hub/index.ts`, `src/ui/start/start-screen.tsx`, `src/ui/store/hub-store.ts`, `src/ui/shell/screen-flow.ts`, `tests/unit/app/**`, `tests/unit/ui/hub-screens.test.tsx`, `tests/unit/ui/hub-store.test.tsx`, `tests/unit/ui/store/**`, `tests/unit/ui/shell/**` | R-15.9, R-15.13, R-18.15, R-18.8; `08` §2.2, §2.3, §4.1 | `create-run-sim` builds `metaStats` with `metaStatsFromLevels` from the profile's durable levels, once per run (a purchase changes the next run's config and not a live one; a fresh profile builds all zeros); the shell's port passes `isRunLive`; the main menu's Collection, Laboratory and Statistics buttons are enabled and each Back reaches `MainMenu` (the edge test of `08` §2.2 walks all three in both directions and finds no dead end); dev labs still pass `{}` and say why in a comment |
| T-INT | **Integration and gate** (the spec, the Playwright config, the goldens, the capture) | Implementer (strong) then Tester | `playwright.config.ts`, `tests/browser/p3-meta-loop.spec.ts`, `tests/browser/p3-m8-capture.spec.ts`, `tests/headless/p3-unlocks.test.ts`, `tests/fixtures/replays/**` (the goldens, once), `README.md` (the commands table row), `artifacts/**` | all above | The gate below |
| T-TUNE | **Tuning from play sessions** (not schedulable until the owner has played the production build) | Implementer (standard) | `src/content/**` (definition sites only) | `15` §11.4 | One value changed per commit, the same tape replayed on both builds, the hash difference and first divergence recorded, the capture saved under `artifacts/playtest/`; no runtime override and no `src/sim/**` edit. Candidate first knobs are known suspects (`docs/STATUS.md`): boss HP against the compound difficulty, early Essence yield and the first price; the last two are rulebook values, so a change there is the owner's rule change first |

**Order.** D0 first (this change), then T0 alone as the contract freeze, with L-J and L-K, which need nothing from it, filling the other slots. Then L-A (every later content consumer reads its records); then {L-B, L-C, L-G} and {L-H, L-I, L-M} (L-B, L-C, L-G, L-H and L-I need T0 and L-A; L-M needs L-K's tape); then L-L (needs L-B, L-C, L-G, L-H, L-I), then T-INT. A task whose inputs are ready may move into a free slot earlier. Each task gets an independent review (`AGENTS.md` §2.3) before the next group starts. L-C owns `src/sim/bootstrap.ts` after T0's one-line type change, `src/sim/hash/**` and the hash rows of `02`; L-H owns `hub-strings.ts` and `hub-view.ts` and L-L owns `ui/hub/index.ts`, so no file has two writers in a group. The planner's L-D, L-E and L-F task groups (stat consumers and ledger closure) are not scheduled: the folds and the ledger are built (see "Built before P3"), and L-C only adds the meta factor to them.

**Replay fixtures.** L-C adds the `metaStats` hash fold, which changes every state hash, and the replay fixtures are re-recorded once, by T-INT, with the reason in the commit (`DECISIONS.md` D-312). From L-C until T-INT the replay-fixture tests (`tests/determinism/golden-tape.test.ts`, `replay.test.ts`, `rich-replay.test.ts`) and the lab-recording tests are the only tests allowed red; each task's report names them and shows every other test green.

**Doc-parsing tests that go red when this design lands, and who turns them green.** D0 adds one rule ID, `R-15.13`, and no `World` member or stream. That turns exactly one existing test red: `tests/unit/combat/coverage-report.test.ts` ("no rule is uncovered unless it is on the known-uncovered list", which requires every `**R-n.m — ` header in `01` to be named by some test). T0 puts `R-15.13` on the known-uncovered list with owner L-C, and L-C names it in its test names and removes the entry. The amendments to `R-6.2`, `R-15.5`, `R-15.9` and `R-18.15` mint no ID. `tests/unit/rule-values.test.ts` is unchanged (D0 adds no constant). The hash-transcription tests `tests/unit/sim/hash/{hashed-coverage,design-transcription,projection-coverage}.test.ts` read `02` §2.2 and §7.4, which D0 does not touch, so they stay green until L-C changes the hashed field and the `02` rows together. T-INT confirms `pnpm run test` is green.

**Gate.** All of these exit 0, with their named artifacts read back from disk:

1. `pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, `pnpm run test:determinism`.
2. The headless half, `pnpm exec vitest run tests/headless/p3-meta-loop.test.ts`: two runs of one tape that differ only in `buildEntries` (a `maxHealthPct` tree entry, R-22.8) differ in the R-16.5 hash and in max health, and a run with no entry equals the base run. The P2 bot unlocking `thornback` (a Classic victory on Easy) and `aquafin` (a Guardian kill) end to end through `settleRun` into a fake-indexeddb profile has no `p3-` headless test yet (open, D-576): no `p3-` headless test covers that unlock path, so the P3 gate stays open on it. `node tools/economy-report.mjs` writes `artifacts/playtest/P3-economy.json`; `node tools/perf-sim.mjs` writes `artifacts/perf/P3-sim-timing.json`.
3. `pnpm run build`, then `pnpm exec playwright test --project production --grep "@P3"` against the served production build; `playwright.config.ts` matches the `production` project to `p3-*.spec.ts` (and to any `p2-*` pattern still unmatched). The spec runs in a **fresh browser context** so IndexedDB is empty, pins the seed through the page's entropy source as P1 and P2 do, runs in real time or with `page.clock`, never changes the sim rate or a constant (§11.7 rule 4), and observes only the DOM and the renderer's uploads. In one run it:
   - asserts the main menu shows Essence `0`; the Skill Tree shows every point unaffordable; Statistics shows nine zero rows; Collection shows `aquafin` and `thornback` locked with their R-15.7 text and no Select control;
   - plays a run, reads the HUD's max-health denominator as the base, plays until the HUD Essence reaches the price of a first tree point (R-22.14; asserted, so a zero balance can never satisfy the later checks), then ends the run (abandoned through Pause, Exit and the confirm, or death), and asserts the results screen's Essence figure equals its by-source sum;
   - accepts **Keep progress?** (`08` §2.5.2, `DECISIONS.md` D-310) and waits for the "Saving…" chip to clear; the main menu shows a balance equal to the earned figure; Statistics shows `totalRuns 1` and kills equal to the results' kills;
   - buys one rank of a Max HP % (`maxHealthPct`) passive in the Skill Tree (R-22.13) and asserts the balance dropped by exactly the R-22.14 price and the node shows rank 1;
   - reloads the page and asserts balance, rank and statistics are identical (persistence through the real service);
   - starts a second run and asserts the HUD denominator equals the base with that node's `maxHealthPct` entry in its pool (R-22.8, R-7.1) and differs from run 1, and captures `P3-second-run.png`;
   - asserts zero console errors and one IndexedDB `put` per discrete event, counted by an init-script wrapper (`14` §15.5's M8 clause).
   **Vacuity controls:** a second fresh context that does not buy shows the base denominator in its second run; the reload assertion fails against a cleared IndexedDB; the purchase assertion fails when no purchase is made.
4. `pnpm exec playwright test --project production --grep "@P3-perf"`: the render counters of L-M, with its two controls.
5. `pnpm exec playwright test` (every project) and `pnpm run build` exit 0.
6. Artifacts: `artifacts/browser/P3-tree.png`, `P3-collection.png`, `P3-statistics.png`, `P3-second-run.png`, `P3-saved-before.json`, `P3-saved-after.json`, `P3-writes.json`; `artifacts/perf/P3-render-counters.json`, `P3-sim-timing.json`; `artifacts/playtest/P3-economy.json`, `M8-results.png`.
7. Owner-only, never claimed by a machine (`14` §15.5's P3 rows, `13` §12.1): `P3_TARGET_HW=1 pnpm exec playwright test --project production --grep "@P3-perf" --headed` on a GPU machine, which writes `artifacts/perf/P3-target-timings.json`; the §11.5 M8 / P3 row (a failed run feels like it contributed), accepted by a signed `artifacts/playtest/M8-verdict.md`; the tuning sessions (T-TUNE); and whether the second run *feels* different, where the gate proves only a visible numeric difference.

**Status words.** The words are `DESIGN-CHARTER.md` §6.5's, applied per half (`13` §12.1 defines the performance words):
- **Loop and screens:** `complete-sim, production-build-gated` when items 1–3, 5 and the loop artifacts pass; with item 3 not evidenced, `complete-sim / unverified-render`.
- **Performance:** `counters-verified / timings-unmeasured-on-target` when item 4, the sim harness and L-K pass (A7–A11, L2, L3 evidenced; A5, A6 and L3 reported as `host-measured (arm64 server), not target`; A1–A4, A12, the GPU and submission lines and L1 `unmeasured`); the degradation tiers are reported `not built`.
- **Pacing:** `paced-by-bot / unplayed`: an observed distribution, not a verdict (§11.6). It becomes `owner-accepted` only with a signed `artifacts/playtest/M8-verdict.md` and a tuning commit that names the tape and the hash difference.
- **M8 / P3 row:** `captured / owner-pending` while `M8-results.png` exists and no signed verdict does.
- **P3 overall**, when every machine gate passes: `complete-sim, production-build-gated / owner-pending (tuning, the M8 / P3 row, target-hardware timings)`. Never plain "done".

**Then stop and ask the owner** whether the MVP is reached before opening another milestone.

### UI v2 — Interface restyle (owner-requested)

The owner asked for the UI/UX v2 redesign to be applied (`DECISIONS.md` D-440–D-443). It changes the
interface layer only and adds no milestone rule.

- **Goal.** Every screen of `08` drawn and navigated as `ui-v2/spec-v2.md` §5 specifies: Start with
  Boot inline, the Camp hub with its tabs (five then; the Armory and the Tree followed in B4 and B5), the Dock HUD, Level-up, Pause with F2 and Results
  with F5, built from the components C1–C17, with F1, F3 and F9 (English and 繁體中文).
- **Read** (closed list). `AGENTS.md`; `ui-v2/README.md`; `ui-v2/spec-v2.md`; `08` (as amended);
  `DECISIONS.md` D-440–D-443.
- **Non-goals.** F4, F6 and F7 (C16 entries only, D-441); F8 and F10 (not decided); any rulebook
  value, save-schema field or projection field; any npm dependency (fonts are self-hosted, D-443).
- **Tasks, write scopes and gate.** Set by the coordinator's plan before the build starts, in the
  format of §4; the gate includes the browser test for every restyled screen (`AGENTS.md` §6).

### UI v3 — Icons and the compact HUD (owner-requested)

The owner asked for a better UI and HUD in the same look, reusing open-source assets
(`DECISIONS.md` D-523). Interface layer only; no milestone rule.

- **Goal.** `ui-v3/spec-v3.md` §4 (icons from game-icons.net and Pixelarticons, monogram fallback)
  and §5.4 (the compact Dock HUD). Built.
- **Next, owner's call.** The _Proposed_ rows of `ui-v3/spec-v3.md` §5 and its §7 questions.
- **Non-goals.** F7 until its threshold exists; any rulebook value, save field or projection field;
  any npm dependency (icons are vendored path data).


---

## 13. P4 — Classes, gear and the skill tree (owner-requested)

**Status:** designed, not started. The design is `01` §20–§24, `20-equipment.md`,
`21-skill-tree.md`, `22-skill-vfx.md`, and the P4 sections of `02` (§8.2), `03` §16, `04` §15, `05` §20, `08` §16,
`09` §15, `10` §13, `11` §13 and `12` §16. Every value is owner-to-confirm (`DECISIONS.md`
D-460–D-476). P4 starts after the branches in flight when it was designed have landed on `dev`
(owner decision (d)).

**Goal.** The three creatures play as Archer, Mage and Warrior with the owner's six stat orderings
and their own kits; runs drop gear and materials that persist and are equipped and upgraded at
camp; each class has a skill tree bought with Essence; damage numbers show crits plainly and
ground drops read at a glance; gold is a second currency spent on gear; every class skill has its
own visual effect.

### 13.1 Branches, order and write scopes

Six branches. B1 → B2 → B3 → B4 → B5 run strictly in order: B2–B5 each move the golden replay hash
(`14` §6), whose fixtures cannot have two writers, and B1, B2 and B4 each write `src/core/events`
and shared sim files, which have one writer at a time (`AGENTS.md` §2.2). B6 runs after B3 (it needs
every skill, and B1's `13` §5.5 rows) and beside B4 and B5: it moves no hash, never writes
`src/core/events`, and its write scope is disjoint from theirs. Every branch also amends the design
docs its change makes untrue (`AGENTS.md` §5) and moves its P4 sections from "designed" to the
built state.

| Branch | Runs | Write scope | Rule IDs |
|---|---|---|---|
| **B1** `feat/combat-feedback` | first; built, browser spec `tests/browser/p4-feedback.spec.ts` not run; the `EVADE` number draws on `DamageEvaded`, which B1 declares and B2's evasion stage emits | `src/render/feedback/**` (new), the orb actor under `src/render/scene/**`, `src/core/events` (`DamageEvaded`), `src/app/run/hit-flash-sink.ts`, the optional `orbValues` snapshot array (`02` §9.1), `tests/render/feedback/**`, `tests/browser/p4-feedback.spec.ts`, docs `09`, `10` | R-24.1–R-24.5, R-24.7's XP and number rows (not built: the `08` §12 damage-number off switch and tier selection, since neither the settings control nor a graphics tier selector exists; the live cap is High's) |
| **B2** `feat/class-roles` | after B1; built | `src/content/classes/**` (new), `src/content/creatures/**`, the five records `swiftshot`, `ember_mote`, `cleave`, `quickening_gale`, `sundering_arc` in `src/content/abilities/**` with `src/content/abilities/{index,types}.ts`, `src/content/upgrades/{types,index}.ts`, `src/content/registry/**`, `src/content/index.ts`, the `WeaponType` union and R-23.3's four rows in `src/content/classes/**` (the class default applied), `src/content/keys/index.ts` (appends), `classIds` on `src/content/upgrades/**` plus `windstep`, `src/sim/progression/derived-stats.ts` (the class block and the five stat keys), `src/sim/abilities/{instance,stats}.ts` and `src/sim/abilities/ability-system.ts` (basic-attack pools, interval and cooldown scaling), `src/sim/systems/{damage-system,ability-damage,movement-system,level-up-system}.ts`, `src/sim/upgrades/eligibility.ts` (class-gated offers), `src/sim/hash/hashed-fields.ts`, `src/sim/abilities/behaviors/table.ts` (`isArea` on the existing deliveries) and `self_buff` under `src/sim/abilities/behaviors/**`, `src/sim/player/**` (dash styles, the landing strike), the evasion stage and the new pool keys in `src/sim/combat/**`, `src/sim/bootstrap.ts` (the class in the run start), class props under `src/render/models/**`, the camp panel's class name and role line in `src/ui/hub` (through the hub view-model), `tests/fixtures/replays/**`, matching tests, `src/sim/progression/index.ts`, `src/sim/abilities/behaviors/{aoe-burst,melee-arc,area-flags}.ts`, `src/sim/player/run-class.ts`, `src/sim/snapshot/mesh-kind-lanes.ts` (the new ultimates' player lanes), `src/ui/hub/**` (the class line and its CSS), `tests/unit/core/p2-contracts.test.ts` and the existing tests the re-roled records change, docs `01`, `02`, `04`, `15`, `16` (hand anchors) and `DECISIONS.md` | R-20.1–R-20.8, R-20.10, R-20.11, R-21.1–R-21.5, R-21.9, R-21.12, R-21.13 |
| **B3** `feat/class-kits` | after B2; built | the remaining R-21.11 records in `src/content/abilities/**`, the R-20.9 validator in `src/content/classes/**`, `ground_line` and `returning` factories and registry lines under `src/sim/abilities/behaviors/**` (with `isArea` in `table.ts`), bounce in the projectile hit step, contagion in the status on-death step, `src/sim/hash/**` (pending line circles in the zone fold), `src/content/keys/index.ts` (appends), `tests/fixtures/replays/**`, matching tests | R-20.9, R-21.1, R-21.6–R-21.8, R-21.10, R-21.11 |
| **B4** `feat/gear-loot` | after B3; built | `src/content/gear/**`, `ClassDef.slots` in `src/content/classes/**`, `src/sim/loot/**` and its drop hooks in `src/sim/combat/drops.ts`, `src/sim/boss/boss-rewards.ts` and `src/sim/round/**`, `src/sim/build/**` (gear fold and clamp), `src/sim/progression/derived-stats.ts` (the build entries), `src/core/rng/streams.ts` (`STREAM_GEAR`), `src/sim/hash/**` (stream 6, `world.loot`, `weaponType`, `buildEntries`), `src/sim/bootstrap.ts` (`RunConfig.buildEntries`, `weaponType`), `src/core/events` (`LootDropped`, `LootCollected`, `GoldMerged`), `src/services/save/**` (the per-kind chains of `12` §16.2, D1 `goldBalance`, D9, `1.1 → 1.2`, settle credit), `src/app/run/**` (the fold call), `src/ui/hub/armory/**`, the gold chip and run-gold counter (its own HUD component, not the dash pips), the results Loot panel, loot pickup actors under `src/render/scene/**`, `tests/fixtures/replays/**`, matching tests | R-22.5, R-22.8, R-23.1–R-23.23, R-24.7's drop and gold rows, R-24.9, R-24.10 |
| **B6** `feat/skill-vfx` | after B3; beside B4, B5; built | `src/render/effects/**` (the skill effect sets, shape union, pool), the gallery lab under `src/app/dev/**`, the dash-style icon on the HUD dash pips (`08` §6.2 H14, that component only under `src/ui/hud`), `tests/render/vfx/**`, `tests/browser/p4-vfx.spec.ts`, the items deferred from B1 (R-24.6 Essence wisps with `EssenceBanked` gaining `x`, `z` and `src/sim/progression/essence-ledger.ts`, R-24.1's element tint, `09` §7.2 aggregation, `09` §7.3 crit burst with `CRIT_BURST_S`), docs `09` §6.4, `13` §5.5 (the skill-effect pool row), `22` | R-25.1–R-25.7, R-24.6 |
| **B5** `feat/skill-tree` | after B4; built | `src/content/skill-trees/**`, `ClassDef.treeId` in `src/content/classes/**`, `src/sim/build/**` (tree fold, heartwood registry and effects), `src/sim/bootstrap.ts` (`RunConfig.heartwoods`), `src/sim/hash/**` (the `heartwoods` fold), `src/services/save/**` (D10, `1.2 → 1.3` for all three kinds), `src/app/run/**` (tree inputs), `src/ui/hub/tree/**`, `tests/fixtures/replays/**`, matching tests | R-22.1–R-22.9 |

`src/core/events` is written by B1, then B2, then B4, never by two at once and never by B3, B5 or
B6. B1 is render and UI feedback only: the gold and gear drop visuals (R-24.7's drop and gold
rows, R-24.9, R-24.10) are B4's, because they need B4's loot data. `src/sim/hash/**`, `src/sim/bootstrap.ts` and `src/sim/progression/derived-stats.ts` are written
only by the ordered branches, one at a time.

**Doc edits while B6 runs beside B4 and B5.** B4 and B5 are ordered, so their doc edits are too.
B6 edits only `22`, `09` §6.4 and §15.4, `08` §16's dash-icon line, `13` §5.5's skill-effect pool row, `01` §25's status line
and its own row and proof bullet here; B4 and B5 edit none of those. If B6 still meets a conflict
in `09`, `01` or this document, it rebases onto `dev` after B4 and B5 have landed and keeps their
text.

### 13.2 What proves each branch

Every branch runs `pnpm run typecheck`, `pnpm run lint`, `pnpm run test` and
`pnpm run test:determinism`, each exiting 0, and classifies any red against `dev` by test name
(`AGENTS.md` §6). Beyond that:

- **B1.** Pool invariant tests for the damage-number pool (allocate, release all, zero
  live). A unit test that a crit and a normal hit of the same amount yield different scale, colour
  and glyph sets, and that deleting the crit branch fails it. A unit test of R-24.4's format at
  999, 1,000 and 1,000,000. A test that the R-16.5 hash of the golden tape is unchanged (the branch
  must not move it). `@P4-feedback` on the production build: forces a crit through the dev surface,
  captures `artifacts/browser/P4-crit.png`, and asserts a crit number and a normal number are both
  on screen with different sizes; captures `P4-orbs.png` with the three orb tiers.
- **B2.** The R-20.5 validator test: green on the shipped table, and red for a record mutated to
  break each of the six orderings in turn (both directions, `AGENTS.md` §6); the same for R-20.10's
  starting damage floor. Headless tests that
  each class's derived max health, move speed, dash period, basic-attack interval and damage equal
  R-20.8's figures. Blink and leap sweeps against a wall stop at contact. Evasion: with
  `evadeChance` 0 the `STREAM_COMBAT` draw count is unchanged; with 1.0 every enemy hit is evaded
  and no `DamageDealt` reaches the player. Golden fixtures re-recorded on the pinned engine
  with the reason recorded (`14` §6). `@P4-classes`: each class's camp panel and a run start with
  its basic attack firing; artifacts `P4-class-{archer,mage,warrior}.png`.
- **B3.** One headless test per behaviour that fails when its factory is deleted: a ground line
  stops at an obstacle; a returning blade hits a unit once per leg; a bounce never re-hits and
  despawns with no candidate; contagion spreads on death to at most `CONTAGION_MAX_TARGETS`, queued
  a tick. A content test that R-21.11's table equals the records. The R-20.9 validator test: both
  area scores green on the shipped records at R-20.9's worked figures, and red for a record mutated
  to break each score for each neighbouring pair of classes. The §11C pairwise difference test
  re-run on the class pools. `@P4-kits`: each class offered only its own pool in ten level-ups.
- **B4.** Migration step tests `1.1 → 1.2` with literal fixtures for the profile, a settings record
  and a character record (the last two unchanged but for `saveVersion`), the chain-completeness
  test and the load-twice idempotence test of `12` §16.2, and the downgrade behaviour per record kind
  (`12` §16.2): a newer profile record and a newer settings record are F4 with the stored bytes
  untouched and writes refused; a newer character record is quarantined and dropped; repair tests of `12` §16.3; drop
  table tests that a fixed seed yields a fixed item sequence and that Hard yields more than Easy
  over many seeds; a settle test that loot is credited on failure, not for an unconverted guest,
  and that overflow is salvaged by R-23.8's order. Every round clear draws from `STREAM_GEAR`, so
  every run's hash moves: the golden fixtures are re-recorded on the pinned engine with the reason
  recorded (`14` §6). `@P4-gear`: play to a round clear, collect a drop, reach
  results, equip it in the Armory, upgrade it once with gold, reroll one affix, reload, and assert the item, the reroll
  and the gold balance persisted and that the next run's derived stat moved; assert the HUD run-gold
  counter and the camp gold chip agree with the settle; artifacts `P4-armory.png`, `P4-drops.png`, `P4-saved-gear.json`.
- **B6.** `22-skill-vfx.md` §6: the registry tests (every skill has one set, shape keys unique, colour
  matches element, timing bounds, zone lingers read the sim) each tested both ways, the pool invariant
  test, and `@P4-vfx` with its gallery distinctness check and one screenshot per class; the P3 render
  counters re-run with the skill-effect draw calls and CPU time reported against R-25.5.
- **B5.** Migration step tests `1.2 → 1.3` for all three record kinds; tree validator tests (connected, heartwood depth,
  budgets) green and red; cost and respec arithmetic against R-22.3 and R-22.4; the R-22.8 clamp
  binds at its bounds; heartwood effects each fail when deleted. `@P4-tree`: allocate three nodes,
  reload, start a run and assert the derived stat; reset and assert the refund; artifacts
  `P4-tree.png`, `P4-saved-tree.json`.

**Status words.** Per `DESIGN-CHARTER.md` §6.5, per branch. P4 as a whole is complete only when all
six branches have landed with their browser evidence and the owner has confirmed the owner-to-confirm
entries among D-460–D-476.

**Non-goals.** A fourth class or creature; trading, a shop, crafting beyond upgrade and salvage;
item sets or uniques; gem sockets; gear on enemies; any server or account work. (Audio left this list under `DECISIONS.md` D-540.)

## 14. Gamepad support (owner-requested)

**Status:** P1 built, complete-sim / unverified-render (charter §6.5): the headless gate and the stubbed-pad browser spec pass, and the owner's hardware matrix (`research/gamepad-design.md` §8.5) is not yet recorded. P2 to P4 are not started. The design is `research/gamepad-design.md`; the decisions are `DECISIONS.md` D-555; the rules are `01` §33 (provisional).

| Phase | What it delivers | Gate |
|---|---|---|
| **P1** | Play with a pad; automatic detection of the input method; `InputPrompt` at every key site; stick look through `sampleFrame(frameDeltaS)` (`R-33.1`–`R-33.7`, `R-33.9`, `R-33.11`, `R-33.15`) | typecheck, lint, the headless suite, `pnpm run test:determinism` with the pad tape and the equivalence test, rule coverage; the aim measurement of `R-33.15` run and recorded; a browser spec in which a stub pad plays a run and the HUD switches between keys and glyphs, with screenshots at desktop and phone width; **the owner runs the hardware matrix on real pads before P1 is called done** |
| **P2** | Menu navigation by pad (intents, geometry focus, registered actions for level-up, tabs and the skill tree, swallow-until-release); `R-33.8`, `R-33.10` | the unit and component tests of the design's §5.8 and a pad-only browser walk from Start to results, with focus-ring screenshots |
| **P3** | Settings and remapping for pad and keyboard; aim assist only if `R-33.15`'s measurement calls for it; `R-33.12` (vibration choices), `R-33.13`, `R-33.14` | the design's §6.6 tests and a remap, reload and play browser spec; if assist is built, its tests and a re-run of the measurement |
| **P4** | Haptics (`dual-rumble` only) and a tuning pass on real hardware | the design's §7.5 tests, a recording-actuator browser spec and the hand-tuning record in `DECISIONS.md` |

Not in scope: manual casting of skill slots 1 to 4, a one-handed auto-turn camera, mobile or touch input.
