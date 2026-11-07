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
| **P1–P3** | First playable, whole run, meta loop | **Proposed, owner to confirm** (§12) | Playwright on the production build |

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
milestone that loads a real model. Today every object is a placeholder colour from
`src/render/scene/palette.ts`.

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
                                                   └──────────► P1 ─► P2 ─► P3   (proposed)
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

## 12. Next milestones P1–P3 (owner-confirmed 2026-11-07)

P1, P2 and P3 were proposed by the 2026-11-07 review and **confirmed by the owner on
2026-11-07**, with the instruction to finish the project as a full-screen game. Whether M8.2 is
folded in remains the owner's call. Each is a vertical slice gated by Playwright on the
**production build** (`pnpm run build`, then served), plus a human playing it. Every existing
headless gate stays as a regression suite. Nothing new is designed: `08`, `09` and the M7 entry
above already specify the surfaces.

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

### P2 — A whole run

- Main menu, character select and mode select (Classic and Survival).
- Classic regions 1 → 3 with the Guardian and the final boss; Survival to its first periodic boss.
- **Jump, dash, dash i-frames and player physics** (`R-2.9`, `R-3.5`–`R-3.9`, `R-7.5`): MVP items
  in init brief §20.1 that no earlier milestone owned. **Whether to adopt Rapier is decided here**
  (charter §2.5).
- Results screen converting Essence through the **existing** save service; pause and settings,
  with anything unwired visibly disabled and labelled "not in this phase".
- Inputs the owner decides before P2's playtest: creature records and passive traits (`R-15.8`),
  the standard-ability count (`R-10.15`), and boss scaling (`R-11.5`, `R-12.11`).
- **Gate:** M7's gate as written (a human plays a full Classic run and a Survival run in the
  browser) on the production build, with Playwright captures; the §11.5 M7 row. This closes M7.

### P3 — Meta loop, feel and performance

- Permanent-upgrade and unlock screens on M8's data, with `metaStats` wired from the profile
  (`R-15.9`) and the essence ledger banking every award (`R-15.3`, `R-15.4`); statistics screen.
- A tuning pass driven by play sessions (§11.4).
- `13`'s budgets measured in the production build on target hardware.
- **Gate:** a fresh profile goes run → Essence → purchase or unlock → a second run that is
  visibly different, in the production build, plus the performance capture and the §11.5 M8 row.

**Then stop and ask the owner** whether the MVP is reached before opening another milestone.
