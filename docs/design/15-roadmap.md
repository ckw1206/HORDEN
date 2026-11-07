# 15 — Roadmap and milestones

**Status:** authoritative for sequencing. Milestone statuses as of 2026-11-07; the live
project state is `docs/STATUS.md`.
**Owner layer(s):** all (L0 `core` … L6 `app`). This document sequences work; it owns no module
internals.
**Depends on:** `DESIGN-CHARTER.md` (§2 decisions, §2.5 stack), `01-core-rules.md` (every number,
cited by `R-*`), `AGENTS.md` (§2 delegation, §5 vertical slice, §6 evidence, §9 done), init brief
§20 (MVP scope) and §21 (phases), `14-testing.md` (§15 browser evidence).
**Rule IDs owned:** none.

Contents: §1 purpose · §2 principles · §3 the ladder and its status · §4 the milestone contract
format · §5 milestones · §6 dependencies · §7 what a worker is handed · §8 concurrency · §9 version
pinning · §10 what this document does not own · §11 fun-permitting conditions · §12 proposed next
milestones.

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
   well-tested simulation and no playable game, which is why the proposed P1–P3 (§12) reorder it.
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
| **M7** | UI and the playable loop | **PARTIAL**: no playable surface | A human plays a Classic and a Survival run in the browser |
| **M7.5** | The gate-blocker and the class | **DONE** (headless) | A run reaches a terminal `RunResult` from a driving tape |
| **M8** | Persistence and meta | **Complete-sim**, owner-accepted 2026-11-05; meta effects not wired | Profile survives reload; a 1.0 fixture migrates forward |
| **M8.1** | Save lab and reload gate | **DONE** | `@M8` browser specs: settle, reload, read back the same durable state |
| **M8.2** | Run and results UI | Scoped 2026-11-06, no code landed; overlaps P1/P2 (§12) | Menu → run → level-up → results → keep progress, all in UI |
| **P1** | First playable | Owner-confirmed 2026-11-07, in progress (§12) | Playwright on the production build |
| **P1.5** | Look and the round loop | **Designed**, owner-requested; not started (§12) | Playwright on the production build: models, an event banner, the round-end choice |
| **P2–P3** | Whole run, meta loop | Owner-confirmed 2026-11-07 (§12) | Playwright on the production build |

M8 and M8.1 were built while M7 was PARTIAL, against this ladder's own ordering rule. The
proposed P1–P3 return to the unmet M7 goal first.

### 3.1 When it runs in a browser, and when it is playable

| Milestone | Opens in a browser? | Playable? | What a visitor sees today |
|---|---|---|---|
| M0–M1 | Yes: a blank canvas | No | A page with an empty canvas; the dev overlay (`?debug=1`) in the dev server only |
| M2–M5 | Dev server only: the §11.3 harness labs | No | Damage and status labs with placeholder shapes; the fight and stress labs currently crash |
| M6–M7.5 | No change in the production build | No | The renderer draws only under a synthetic snapshot in the `@M7` spec |
| M8–M8.1 | Dev server only: the save lab (`?save=1`) | No | A text-only lab that drives a scripted run and reloads the profile |
| **P1** (proposed) | **Yes: the game** | **Yes: first playable** | Walk, fight, level up, die, restart, in the production build |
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
- **Not delivered.** Meta effects: `metaStats` is always `{}`, there is no essence ledger, and
  region-clear, completion and Survival Essence (`R-15.3`, `R-15.4`) are not banked. A failed or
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

The cap is `AGENTS.md` §2.2. One file has one writer at any instant; the rulebook and the charter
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
(a developer feels combat from M2); the proposed P1 (§12) is the real one.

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

**Tasks.** Roles are `AGENTS.md` §2.1. At most three run at once (`AGENTS.md` §2.2). "Rules" are the rule IDs the task must satisfy. "Proves" is the check that fails if the implementation is deleted.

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
| T9 | **Integration and gate** (wiring, the lane-coverage test, the replay fixtures, the Playwright spec) | Implementer (strong) then Tester | `src/app/**`, `tests/browser/p15-*.spec.ts`, `tests/architecture/mesh-kind-coverage.test.ts`, `tests/fixtures/replays/**` | all above | The gate below |

**Order.** T0 first and alone. Then, within the cap of three: {T1, T2, T5}, then {T3, T6, T7}, then {T4, T8} (these two depend only on T0 and may move earlier when a lane is free), then T9. The sim tasks T1–T4 change simulation outcomes, so none rewrites a replay fixture: T9 re-records `tests/fixtures/replays/**` once, after they have all landed. Each task gets an independent review (`AGENTS.md` §2.3) before the next wave starts.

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

**Tasks.** Roles are `AGENTS.md` §2.1. At most three run at once (`AGENTS.md` §2.2). "Rules" are the rule IDs the task must satisfy. "Proves" is the check that fails if the implementation is deleted. Paths are the P1 tree's; a task that finds a file elsewhere stops and asks (`AGENTS.md` §8).

| # | Task | Role | Write scope | Rules | Proves |
|---|---|---|---|---|---|
| D0 | **Design amendments** (this change): D-90–D-94, the `01` appends, `02` §9.2, `07`, `08`, `11` §5.1, this table, `14` §15.5 | Implementer (standard) | `docs/design/**` | `AGENTS.md` §1, §5 | `pnpm run lint` exits 0; every amendment cites its rule ID or doc line |
| T0 | **Contract freeze**: the `UiProjection` P2 fields, the `RunResultSummary` fields of `08` §8.3 (every `RunResult` field, name for name), `RunSetup` and the hub port (`HubPort`, `ProfileReadModel`, `SettingsModel`) in `core/contracts`, the `RunUiBridge` commands `quitToMenu` and `keepProgress`, the `Player` row's dash, coyote and jump-buffer columns (`02` §4.4) and the run row's `playerVelY` and `playerGrounded`, all with inert defaults and their `R-16.5` fold as hashed fields, `CharacterDef` with a nullable `passiveTraitId` and an empty creature registry entry, empty stub barrels for the new modules; re-records the replay fixtures once | Implementer (strong: determinism) | `src/core/contracts/**`, `src/core/index.ts`, `src/sim/ecs/**`, `src/sim/combat/player-store.ts`, `src/sim/player/player-entity.ts`, `src/sim/progression/run-progression.ts`, `src/sim/hash/**`, `src/sim/snapshot/ui-projection.ts` (neutral defaults only), `src/content/creatures/**`, `src/content/registry/**`, `src/content/player/kinematics-constants.ts`, `src/app/run/**` (the type seams only), the empty barrels `src/ui/{start,hub,settings,shell}/index.ts`, `src/ui/overlays/{pause,settings}/index.ts`, `src/services/settings/index.ts`, `tests/unit/core/**`, `tests/unit/sim/hash/**`, `tests/determinism/hash-dash-fold.test.ts`, `tests/fixtures/replays/**` | R-3.8, R-3.9, R-3.16, R-16.5; `02` §2.2, §7.4, §9.2; `08` §8.3; `11` §5.1 | A hash test where mutating each dash, coyote or buffer column, `playerVelY` or `playerGrounded` changes the hash and the inert state leaves a tape's per-tick hash equal across two runs; a test that parses `02` §9.2's `UiState` block and compares its field names with the keys of `UiProjection`; a type test that `RunResult` is assignable to `RunResultSummary` and the two have the same keys; an architecture test that each contract type is declared once |
| T1 | **Kinematics** (the controller of `R-2.9`'s amendment, jump, dash, charges, i-frames, obstacle tops) | Implementer (strong: determinism) | `src/sim/physics/**`, `src/sim/player/**`, `src/sim/systems/movement-system.ts`, `src/sim/systems/damage-system.ts` (the i-frame read only), `src/sim/world/**`, `src/content/player/**`, `tests/unit/physics/**`, `tests/determinism/kinematics.test.ts` | R-2.4, R-2.5, R-2.9, R-2.13, R-3.1–R-3.10, R-3.14–R-3.17, R-7.5 | A dash across a collider thinner than its per-tick displacement stops at the face, and the same scenario against a sweep-less integrator (the vacuity control, in the test) passes through it; the jump apex and apex time match R-3.6's formulas computed from the constants; releasing early clamps to R-3.7's velocity; coyote and buffer windows; an airborne dash holds `vy` and gravity resumes after it (R-3.17); the dash direction with no input is `aimYaw` (R-3.15); a second charge returns on the chained timer (R-3.16); an instance is discarded during the dash window and not one tick after (R-7.5); the player lands on a short obstacle and an enemy's `sampleGroundHeight` ignores its top (R-2.13) |
| T2 | **Essence ledger, run result and unlocks** (region-clear, completion and Survival Essence banked instead of dropped, `RunResult` completed, `unlocksEarned`) | Implementer (strong: reward arithmetic) | `src/sim/systems/stage-system.ts`, `src/sim/systems/run-termination-system.ts`, `src/sim/progression/run-result.ts`, `src/sim/progression/run-progression.ts`, `tests/unit/essence/**` | R-1.10, R-13.7, R-15.2–R-15.7, R-15.10, R-15.12 (no region or completion Essence in Survival) | A Classic victory's `essenceEarned` equals the sum of its R-15.3 sources computed in the test from the constants; `essenceBySource` sums to `essenceEarned`; a Survival run banks no `ESSENCE_REGION_CLEAR` and no completion bonus; an abandoned run keeps banked kills and forfeits the completion bonus (R-15.10); `unlocksEarned` names `aquafin` on a Guardian kill and `thornback` on victory (R-15.7); removing the bank call changes the total |
| T3 | **Boss and region runtime** (boss movement, enrage speed, `BOSS_DAMAGE_SCALE_COEF`, the Classic gate-to-victory path, Survival's periodic boss, boss tier Essence in both modes) | Implementer (strong: boss FSM) | `src/sim/boss/**`, `src/sim/stage/**`, `src/sim/systems/boss-start-system.ts`, `src/content/bosses/**`, `src/content/maps/**`, `tests/unit/boss/**`, `tests/determinism/boss-run.test.ts` | R-1.4–R-1.12, R-12.1–R-12.13 (R-12.7's speed multiplier has a mover to act on; R-12.11's amendment), R-13.1–R-13.8, R-15.12 (boss tier in both modes) | A boss's damage factor is `1 + coef × (D − 1)`, equals 1 at `D = 1` and differs from the bare `D` (R-12.11); an enraged boss moves faster by R-12.7's multiplier than the same boss before enrage; a headless Classic run goes region 1 → portal → region 2 → portal → region 3 → final boss → `victory`; a Survival run spawns its first periodic boss at `SURVIVAL_BOSS_PERIOD_S`; a Survival boss kill banks its tier Essence (R-15.12); `D` at each boss start is recorded in the test output |
| T4 | **Creature records** (three records, the registry entry, the loadout read from them) | Implementer (standard) | `src/content/creatures/**` (not `types.ts`), `src/content/registry/**`, `src/sim/progression/start-loadout-caller.ts`, `src/sim/progression/loadout.ts`, `tests/unit/creatures/**` | R-5.2, R-15.7, R-15.8 (amended), R-10.15 (clarified) | The three records are equal in every field except `id`, `displayName`, `description`, `modelId`, `startingAbilityId`, `ultimateId` and `unlockRequirementId`; every starter and ultimate resolves; a null `passiveTraitId` validates and an empty string does not; a run built from each creature holds that creature's starter in active slot 0; removing a registry entry fails resolution |
| T5 | **Snapshot and projection** (`dash`, `waveIndex`, `portal`, `regionNameKey` published) | Implementer (standard) | `src/sim/snapshot/**`, `tests/unit/snapshot/**` | `02` §9.1, §9.2 (P2 fields) | `dash` mirrors the player's charges and recharge timer; `waveIndex` is present in a wave region's wave states and absent in region 3, a gate and Survival; `portal` is absent before `PortalSpawned`, present with `chargeTicks` at zero when the player stands outside the radius, and absent after activation; `regionNameKey` equals the `RegionDef.id` of the stage's region |
| T6 | **Settings service and input edges** (`services/settings`, jump and dash edges, the `R-18.2` input edges) | Implementer (standard) | `src/services/settings/**`, `src/services/input/**`, `tests/unit/settings/**`, `tests/unit/input/**` | R-14.6, R-14.7, R-3.6 (buffer), R-18.2, R-18.8; `08` §10, §11.1–§11.3; `12` §5.2 | `Space` produces one jump edge per press and none from key repeat; `Shift` produces one dash edge; only `camSensitivity`, `difficulty` and `reduceMotion` reach the durable record through the real save service and a session-only setting writes nothing (a spy on the save service); `reduceMotion: true` on load turns both motion toggles on (`08` §11.1's lossy rule) |
| T7b | **Settings panel** (the `SettingsHub` body, reused by the overlay) | Implementer (standard) | `src/ui/settings/**`, `src/ui/store/settings-store.ts`, `tests/unit/ui/settings-*.test.tsx` (`D-200`) | `08` §2.4, §11.1–§11.4 | Each of the five controls of `08` §2.4's P2 rows renders disabled with its exact label as visible text and **no** handler prop; the working controls change the settings store; the difficulty read-out is disabled with "set at run start" inside a run; a test that renders every row fails if a disabled control has an `onClick` or `onChange` |
| T8 | **HUD additions** (region name, objective, wave strip, portal prompt, boss bar and phase pips, ability and ultimate icons, run currency, dash pip) | Implementer (standard) | `src/ui/hud/**`, `tests/unit/ui/hud/**` | `08` §6.1–§6.7 (H4, H5, H6, H7, H8, H9, H10, H11, H12, H14 as amended) | Rendered from a static fixture projection, no HUD component re-renders as simulated time grows (§6.3); H11 reads `waveIndex`, H12 reads `portal`, H14 reads `dash`; the boss bar is hidden when `boss` is undefined; H4 resolves `regionNameKey` through content |
| T10 | **Render world** (platforms, walls, obstacles, the portal and its charge ring, boss and hazard telegraphs, camera collision push-in and boss framing) | Implementer (standard) | `src/render/scene/**`, `src/render/camera/**`, `tests/unit/render/**` | R-2.4, R-2.5, R-4.3, R-4.6, R-12.8, R-13.4; `09` §5.4, §5.5, §8 | Every `RegionDef` collider yields one drawn box and a platform and the arena wall are present; a telegraph is drawn from the sim's state and its duration is read from ticks, not frame time (`09` §8.1); the camera never ends inside a collider (a sweep over the three regions); the boss framing runs during `BOSS_INTRO` only; no `render` import of `sim` beyond the snapshot type |
| T7 | **Hub screens** (`Start` to `Boot` to `MainMenu`, `CharacterSelect`, `ModeRegionSelect`) | Implementer (standard) | `src/ui/hub/**` (not `src/ui/hub/settings/**`), `src/ui/store/**`, `tests/unit/ui/hub/**` | `08` §2.1–§2.5, §3.1a, §4.1, §5.1–§5.4 | Select is disabled for a locked creature and shows its requirement; Begin run is disabled until a creature and a mode are chosen; Survival shows no region row and Classic shows three names with no control; a null passive shows the §2.4 label; every edge of `08` §2.2 between hub nodes is tested in both directions (`Esc` and Back reach the stated node); no hub screen imports `sim` |
| T9 | **Pause, settings overlay and results** | Implementer (standard) | `src/ui/overlays/**`, `tests/unit/ui/overlays/**` | `08` §7, §8.1–§8.5, §2.4; R-1.11, R-14.9, R-15.4, R-18.8 | Resume, Settings and Exit run work and Exit asks for a confirm; the build inspector and the statistics panel are the disabled labelled rows; the results screen shows every `08` §8.3 field from a `RunResultSummary` fixture, offers "Keep progress?" for the current run only, and shows no "Saving…" chip on the guest path unless a conversion the player accepted is in flight (§8.4, §2.5.5); Retry and Main Menu are never made to wait on an acknowledgement that will not arrive; `Esc` is inert during `LEVEL_UP` and `RUN_RESULTS` |
| T11b | **Run lifecycle and save flow** (`RunSetup` into `createSim`, the guest rank settle on `RunEnded`, the keep-progress conversion, abandon, restart with a new seed) | Implementer (strong: persistence) | `src/app/run/**`, `tests/unit/app/run/**` | R-1.2, R-1.11, R-14.9, R-15.4, R-15.10, R-18.8; `08` §2.5.2, §3.4, §8.4, §8.5; `12` §7, §8.1, §8.1.2 | Each of the three creatures starts a run with its own starter; an ended guest run calls `settleCharacterRank` and leaves the profile's Essence unchanged; accepting "Keep progress?" calls `settleRun` on that run's frozen result once and raises the profile Essence by exactly `essenceEarned`, and a second acceptance, or an offer for an older run, is refused (`12` §8.1.2's `lastSettledRunId` guard); an abandoned run ends with `outcome: abandoned` and keeps its banked kills (R-15.10); Retry builds a new sim with a new `runSeed` and the same setup; a conversion failure leaves the actions enabled with the failure shown |
| T12 | **Headless whole-run gates** (a scripted bot and the named runs) | Implementer (strong), then Tester | `tests/headless/p2-*.test.ts`, `tests/harness/bot/**` | R-10.15 (never-empty offers), R-11.5, R-12.11, R-15.3, R-15.4, R-15.12; `14` §15.5 | The bot, on Easy, takes a Classic run to `victory` and a Survival run to the death of its first periodic boss; no offer is empty over either run and the fallback-slot count is printed (R-10.15); after the conversion of `12` §8.1.2 the profile Essence equals the run's `essenceEarned`, through the real save service; the bot run with the bot's input stream emptied does not reach victory (vacuity control); each boss's measured `D` is written to `artifacts/playtest/P2-boss-d.json` |
| T11a | **App shell** (route shell, `Start`, `Boot` content load and its failure panel, hub and run routes) | Implementer (standard) | `src/app/main.tsx`, `src/app/routes/**`, `src/app/index.ts`, `tests/unit/app/routes/**` | `08` §2.1–§2.3, §3.1, §3.1a; `09` §2.1; charter §6.2 | The route graph equals `08` §2.2's edges (a test walks every edge and asserts no node is a dead end, §2.3); a content-load failure shows the retry panel and Back; the production bundle carries no dev surface (`DECISIONS.md` D-11) |
| T13 | **Integration and gate** (wiring, the replay fixtures, the Playwright config and spec) | Implementer (strong) then Tester | `src/app/**` (glue only), `playwright.config.ts`, `tests/browser/p2-*.spec.ts`, `tests/fixtures/replays/**` | all above | The gate below |

**Order.** D0 first (this change), then T0 alone. Then, within the cap of three, and each task independent of the others in its group: {T1, T2, T3}, {T4, T5, T6}, {T7b, T8, T10}, then {T7, T9, T11b} (T7 needs T4 and T7b; T9 needs T7b and T2; T11b needs T2, T4, T5 and T6), then T12 (needs T1–T6), then T11a (needs T7, T7b, T8, T9, T11b), then T13. A task whose inputs are ready may move into a free lane earlier. Each task gets an independent review (`AGENTS.md` §2.3) before the next group starts. T3 and T2 both touch the stage machine's outputs: T2 owns `src/sim/systems/stage-system.ts` and T3 owns `src/sim/stage/**`, and a change that needs the other's file is a §8 stop-and-ask.

**Replay fixtures.** T0 changes the hash fold, so it re-records `tests/fixtures/replays/**` once. T1 changes player outcomes and T3 changes boss outcomes, so from T1 until T13 the replay-fixture tests (`tests/determinism/golden-tape.test.ts`, `replay.test.ts`, `rich-replay.test.ts`) are the only tests allowed to be red; each task's report names them and shows every other test green, and T13 re-records the fixtures once more after every sim task has landed (`DECISIONS.md` D-94, G13).

**Doc-parsing tests that go red when this design lands, and who turns them green.** D0 adds five rule IDs (`R-2.13`, `R-3.15`, `R-3.16`, `R-3.17`, `R-15.12`) and no `World` member or stream, so it turns exactly one existing test red: `tests/unit/combat/coverage-report.test.ts` ("no rule is uncovered unless it is on the known-uncovered list", which requires every `**R-n.m — ` header in `01` to be named by some test). T0 puts the five IDs on that test's known-uncovered list with the owning task, and the task that implements each removes its entry: T1 for `R-2.13`, `R-3.15`, `R-3.16` and `R-3.17` (it names them in its test names), T2 and T3 for `R-15.12` (T2 for no region or completion Essence in Survival, T3 for boss tier Essence in both modes). The amendments to `R-2.9`, `R-10.15`, `R-12.11` and `R-15.8` mint no ID, so they redden nothing; T3 adds `BOSS_DAMAGE_SCALE_COEF` to `tests/unit/rule-values.test.ts`, which pins each constant to the rulebook's literal. The hash-transcription tests `tests/unit/sim/hash/{hashed-coverage,design-transcription,projection-coverage}.test.ts` read `02` §2.2 and §7.4 and are green on the P1.5 tree; T0 changes the `Player` row's columns in `02` §4.4 and the code together, so they stay green. T13 confirms `pnpm run test` is green.

**Gate.** All of these exit 0, with their named artifacts read back from disk:

1. `pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, `pnpm run test:determinism`.
2. The headless whole-run gate, `pnpm exec vitest run tests/headless/p2-`: the bot, on **Easy**, takes a Classic run to `victory` and a Survival run through its first periodic boss; no offer is empty (R-10.15); after the keep-progress conversion the profile Essence equals `essenceEarned`; the vacuity control (an emptied input stream) does not reach victory. The measured `D` at each boss is in `artifacts/playtest/P2-boss-d.json`, and the owner retunes `BOSS_DAMAGE_SCALE_COEF` from it (D-93).
3. `pnpm run build`, then `pnpm exec playwright test --grep "@P2"` against the served production build, in the `production` project, which `playwright.config.ts` matches to `p2-*.spec.ts`. The spec runs in **real time**, or with `page.clock` advancing the page's own timers, and never changes the sim rate or a constant (§11.7 rule 4; `DECISIONS.md` D-94, G11). It pins the seed through the page's entropy source as the P1 gate does, and reads state from the DOM and the renderer's GPU uploads, since the shipped bundle publishes no test API. In one run it:
   - walks `Start` → Play → `MainMenu` → `CharacterSelect`, asserts that exactly one creature is selectable on a fresh profile and the two locked ones show their requirement text, that **Passive — not in this phase** is visible, selects it, and asserts that `ModeRegionSelect` shows three region names with no control in Classic and none in Survival, then begins a run;
   - holds `Space` and asserts that the player's matrix `y` rises above ground and returns, then presses `Shift` with a direction held and asserts that the dash pip row loses a lit pip, that the player moved farther in the following frames than a walk of the same duration allows, and that the pip returns (the dash assertions are also run with no `Shift` press and must fail);
   - asserts the HUD shows the region name, the objective and the dash pip, picks a level-up option and asserts the phase returns to `RUN_ACTIVE`;
   - opens the pause menu, asserts Resume works and that the build inspector, the statistics panel, the graphics tier, the three volume sliders and the damage-numbers toggle are disabled, labelled "not in this phase" and have no handler, then asks to exit and confirms;
   - plays until the run has earned Essence (the HUD figure is above zero, asserted, so a zero balance can never satisfy the reload check), then reaches `RunResults` with outcome `abandoned`, asserts the results screen shows the `08` §8.3 fields, an Essence figure and the "Keep progress?" action, keeps the run, waits for the committed balance, reloads the page, and asserts the durable Essence balance (read from the page's IndexedDB) equals the figure shown (the M8 reload check, once, no double credit); then chooses Retry, asserts a new run starts with a different seed, earns Essence again and abandons it **without** keeping it, reloads, and asserts the balance is unchanged (the guest path credits nothing it was not asked to keep);
   - asserts zero console errors across the whole run, and that the player and an enemy moved.
   **Vacuity control:** the jump and dash readers are also run against a frozen page (`visibilitychange → hidden`, `R-14.5`) and must report no movement.
4. Artifacts: `artifacts/browser/P2-main-menu.png`, `P2-character-select.png`, `P2-mode-select.png`, `P2-run-hud.png`, `P2-pause.png`, `P2-results.png`, `P2-saved-before.json`, `P2-saved-after.json`, `P2-counters.json` (draw calls, triangles, mesh-kinds drawn, dash and jump readings).
5. The §11.5 M7 and M8 / P2 rows, owner-accepted: a human plays a full Classic run and a Survival run on the production build on **Normal** (§11.7 rule 3), recording `artifacts/playtest/M7-run.webm` and `M7-verdict.md`, and captures `artifacts/playtest/M8-results.png`. Taste and feel cannot be machine-gated (§11.6).

**Status words.** P2 is DONE when items 1–4 pass and the artifacts exist; the human playtest of item 5 accepts it and closes M7. With item 3 not evidenced it is complete-sim / unverified-render.

### P3 — Meta loop, feel and performance

- Permanent-upgrade and unlock screens on M8's data, with `metaStats` wired from the profile
  (`R-15.9`) and the essence ledger banking every award (`R-15.3`, `R-15.4`); statistics screen.
- A tuning pass driven by play sessions (§11.4).
- `13`'s budgets measured in the production build on target hardware.
- **Gate:** a fresh profile goes run → Essence → purchase or unlock → a second run that is
  visibly different, in the production build, plus the performance capture and the §11.5 M8 row.

**Then stop and ask the owner** whether the MVP is reached before opening another milestone.
