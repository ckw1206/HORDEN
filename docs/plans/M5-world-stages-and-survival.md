# M5 — World, stages and Survival — implementation plan

**Derives from:** `15-roadmap.md` §5 M5 (Goal / Read / Deliverables / Exit gate / Non-goals /
Blocks), §3.1.
**Status:** not started. **Owner doc(s):** `07-world-stages.md` (the map, regions, arena
composition, hazards, the portal machine), `01-core-rules.md` R-1/R-13 (modes, outcomes, region
arithmetic — cited by ID only), `02-simulation.md` §6 (the session FSM).

> `15` §5 M5 says *what* and *when*. This document says **how**. **Where it would repeat `15`, it
> cites `15` by section**; every rule number is an `R-*` ID, never restated (`AGENTS.md` §1).

## 1. What this milestone is (citing `15`)

M5 closes the simulation. Both MVP modes run to completion **headlessly**: a Classic run advances
region 1 → 2 → 3 to the final boss and ends with a correct `RunResult`; a Survival run survives to
its first periodic boss and ends (`15` §5 M5, §3.1). It adds the map and its three regions, arena
composition, static hazards and obstacles, the portal charge state machine, and the run-end
transition to `RUN_RESULTS` (`15` §5 M5 Deliverables). **`15` §5 M5: *"This is the last sim
milestone, and it is the one that closes the payload set."*** After M5 the simulation is complete
and every remaining milestone is a consumer.

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes — the feel-check harness** (`15` §3.1's M2–M5 row). The harness grows **the run** — three regions, the portal, the Survival cadence — so it becomes the pacing observation (`15` §11.3.4). It stays **dev-gated**: `15` §3.1, *"A visitor is not shown it: it is dev-gated."* | **No — a lab, not a game** (`15` §3.1, M2–M5 row). **There is no menu, no HUD, no results screen and no win condition** — those are `08`'s and land at M7. | M5 **extends** M1's dev overlay and the harness; it **creates no new dev system**. The addition its own verification needs is the **run/stage view** — current region, portal charge, the Survival cadence timers — read through the same dev channel M4 established (Deferred item 9). No metric, no overlay and no gate is invented here. |

> **M5 is the last milestone where `15` §3.1's "a lab, not a game" holds.** `15` §3.1: *"M5 gives
> you something to run"* in the sense of pacing, not play. The honest summary `15` §3.1 gives —
> *"a stakeholder opening the site sees an empty canvas from M0 to M6"* — is unchanged by M5.

## 3. Exit gate — exactly how it is checked

```
<pm> run test -- headless        # `15` §5 M5 names this command explicitly
```

`15` §5 M5's *[revised]* paragraph makes the condition measurable, and requires the evidence pasted:

| Condition | Source |
|---|---|
| Two **mode fixtures exist by name** — one Classic, one Survival | `15` §5 M5 (*[revised]*) |
| Each asserts a **terminal `RunResult`** against the `R-1.11` outcome it should carry | `15` §5 M5 (*[revised]*) |
| Each **fails if the run does not reach its terminal state within its tick budget** | `15` §5 M5 (*[revised]*) |
| The region-clear arithmetic matches `R-1.10` | `15` §5 M5 |
| The replay hash is **stable across each whole run** | `15` §5 M5 |
| **Paste both run logs and both final hashes** | `15` §5 M5 (*[revised]*) |

**Playwright does NOT apply to M5.** `14` §15.5's **M2–M5** row is **capture-only and
owner-accepted** and carries **no Playwright command**; it states that a spec asserting only that
the harness booted *"would be a fake gate"*. **M5 must not ship a Playwright assertion**
(`15` §11.3.5; `AGENTS.md` §5). M1 is the only milestone with no browser surface at all (`14` §15.6).

**The §11.5 playtest rows are separate and non-machine.** `pnpm feel --run classic` and `pnpm feel
--run survival`; **owner-accepted, not machine-verified** (`15` §11.5). See §8.

> **✅ This milestone is NOT blocked by `Q-1` — verified, not assumed.** The `inferno_maelstrom`
> defect (`OPEN-QUESTIONS.md` `Q-1`) blocks **M3's** gate, not M5's: the reference is `04`'s
> evolution recipe (`04-abilities-upgrades.md:680`), the resolution rule is `11` §5.5's `Must
> resolve`, and `06`/`07` contain no occurrence. `Q-1`'s own `Trigger` field names *"the M3
> milestone dispatch"*. M5's gate is a **terminal `RunResult`**, which is `R-1.11`'s shape and does
> not require the evolution to load — provided M3 resolved `Q-1` for its own gate, which `15` §3
> already requires before M4/M5 may start.

## 4. Work breakdown — ordered tasks

Scopes are `15` §5 M5's, re-derived against `10-modules.md` §3.1 — including `15` §4.1's
correction that `content/regions` was an **invented path** (region data lives at
`content/maps/verdant_wilds/`) and that `src/sim/stage/**` had **no owner** despite M5 delivering
the portal state machine.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | **The map record and its three regions.** Gameplay-authoritative region JSON. | `src/content/maps/verdant_wilds/**` (region JSON) | **M4's gate landed** (`15` §6: M4 → M5) | Regions load from `content/`, not from a `.glb`; the **collision source is the JSON**, not the mesh (`07` §3.2) | M |
| **T2** | **Arena composition.** Extent, spawn anchors, region geometry as data. | `src/content/maps/verdant_wilds/**`; `src/sim/world/**` | T1 | `R-2.3`'s arena extent is cited, not restated; the arena is reproducible from the record | M |
| **T3** | **Generated colliders.** The build-time `.colliders.json` derived from the region JSON. | `src/content/maps/verdant_wilds/**` (generated `*.colliders.json`) | T2 | Generation is **deterministic** — same JSON in, byte-identical colliders out; the generated file is regenerated in CI, not hand-edited | M |
| **T4** | **Static hazards and obstacles.** | `src/sim/world/**`; `src/content/hazards/**` | T2 | Hazard keys go into `src/content/keys/**` **appended**, never restructured | M |
| **T5** | **The world/stage systems.** Region state, arena bounds, the static grid's data source. | `src/sim/world/**` | T1 | The static spatial grid (`13` §4.1) is fed from the region data, and the grid is **rebuilt vs incremental per `13` §4.3's decision** — not re-decided here | M |
| **T6** | **The portal charge state machine.** | `src/sim/stage/portal.ts` | T5 | Steps deterministically; portal charge is a `=hashed` field — see §10's `S8` trap | M |
| **T7** | **The region transition.** 1 → 2 → 3, as a stage FSM. | `src/sim/stage/transition.ts`, `stage-fsm.ts` | T6 | `R-13`'s transition rules have named tests; the transition **cannot skip a region** | M |
| **T8** | **The final-boss gate.** | `src/sim/stage/final-boss-gate.ts` | T7, **M4's boss FSM** | The gate opens exactly once; the outcome is `R-1.11`'s `victory` only via the final boss | S |
| **T9** | **The session FSM + run end.** `RUN_ACTIVE → … → RUN_RESULTS`; the immutable `RunResult` payload. | `src/sim/session/**`; `src/sim/progression/run-result.ts` — **this file is M5's even though the directory is M3's** (`15` §5 M3 narrowed `sim/progression/**` to the level-up path only) | T8 | `R-1.11`'s outcome enum is exhaustive; `RunResult` is immutable once published (`12` §1.1) | M |
| **T10** | **Survival mode's cadence.** The elite/boss periods and the Survival spawn-budget multipliers, with its own termination condition. | `src/sim/spawn/**` — **the Survival cadence only** (`15` §5 M5's serialization note; the director itself is M4's) | T9, **M4's director** | The constants are `R-1.12`'s, **cited by ID, never restated**; the run terminates per `R-1.11` | M |
| **T11** | **The Classic mode fixture.** A named headless fixture asserting a terminal `RunResult` with the `R-1.11` outcome it should carry. | `tests/headless/**` | T9 | **Fails if the run does not reach its terminal state within its tick budget**; the region-clear arithmetic matches `R-1.10` | M |
| **T12** | **The Survival mode fixture.** As T11, for Survival. | `tests/headless/**` | T10 | Reaches its **first periodic boss** and ends; terminal `RunResult` correct | M |
| **T13** | **The dev overlay: the run/stage view.** Current region, portal charge, Survival cadence timers. | `src/ui/debug/**` (**M1's scope**, extended); the dev channel is **M4's Deferred-item-9 decision** | T10, **M4's T12** | Reads the view-model, never sim internals; **does not feed state back into the sim** (`15` §3.2) | S |
| **T14** | **The two §11.5 captures.** `pnpm feel --run classic` and `pnpm feel --run survival`. | `artifacts/playtest/**` (build output) | T11, T12, T13 | `M5-classic.png` **at each region transition** + the three state hashes; `M5-survival.webm` | S |

**Est.** is relative size only — `15` §3 makes a milestone a repo state, not a time box.

## 5. Order and dependencies (why this order)

```
M4 gate landed (hard precondition — the run needs enemies and a director)
   └─► T1 map ─► T2 arenas ─┬─► T3 colliders ──► T5 world ─► T6 portal ─► T7 transition ─► T8 final gate ─► T9 run end
                            └─► T4 hazards                                                 │
                                                                                          ├─► T10 Survival
                              T11 Classic fixture ◄────────────────────────────────────────┘
                              T12 Survival fixture ◄── T10          T13 overlay ◄── T10
                                                                    T14 captures ◄── T11, T12, T13
```

Three ordering claims, each with its reason:

1. **M4's gate first.** `15` §6 draws `M4 ──► M5` and lists **M5 as a serialization point**:
   *"the M5 barrier is intentional. M6, M7 and M8 all consume the completed run shape, and
   `RunResult` is not final until the stage machine is."* M5 additionally **shares `src/sim/spawn/**`
   with M4**, narrowed to the Survival cadence — a worker who edits the director itself here
   collides with M4's landed work.
2. **T9 (`RunResult`) precedes T10–T12, and T10 precedes T12.** Survival's termination condition is
   a different path to the *same* terminal payload; building it before `RunResult` exists means
   designing against a moving shape — the exact mistake `15` §6 says M8 must avoid, and M5 owns the
   shape M8 waits for.
3. **T3 precedes T5, and the collider generation is not optional.** The gameplay-authoritative source
   is the region JSON; the `.colliders.json` is **generated** (`10` §3.2's
   `content/maps/verdant_wilds` row; `07` §3.2). A worker who hand-authors the colliders has created
   a second definition site for the arena.

**What M5 blocks.** `15` §5 M5: **M6, M7, M8** — all three. This is the design's single widest
barrier.

**Concurrency.** `AGENTS.md` §2 caps workers at **4 in flight**. M5 is a serialization point and
runs after M4; M6/M7/M8 queue behind it. Within M5, T1–T4 ∥ T9–T12 is the widest safe fan-out
(different prefixes).

## 6. Interfaces this milestone freezes or consumes

**Freezes (new).**

- **`RunResult`** — the immutable run payload. `15` §6: *"`RunResult` is its only input, and
  `RunResult` is not final until M5"* (about M8). This is M5's most consequential freeze, because
  **M8's persistence schema is designed against it** and `12` §1.1's boundary (*"a run is never
  saved — only the run RESULT is"*) is what makes that legal.
- **The stage/portal FSM's public surface** (`sim/stage/**`) — consumed by M6's replay driver and
  M7's routing, never re-owned.

**Consumes (does not own).**

- `R-1.*` (modes, run lifecycle, outcomes), `R-13.*` (regions, transitions, hazards) — cited by ID,
  never restated.
- `R-2.3`'s arena extent and `R-2.7`'s capsules — the arena and collider source.
- `R-16.5`'s state hash — M5's gate pastes a hash per whole run, and **the hash's coverage matters
  here**: `15` §5 M1's *"Known defect to close here"* records `REVIEW-FINDINGS` S8 — `02` §7.4's
  `=hashed` list **omits five live component stores**, so the hash is **blind to portal charge,
  hazard cadence, i-frames and knockback immunity**. `15` §5 M1: *"Fix before M5, or the M5 gate is
  weaker than it reads."* **This plan treats that as a precondition on T6/T7** — see §10.
- **M4's spawn director** — M5 extends it for Survival and does **not** re-own it.
- `02` §6's session FSM — **`02` owns** the phase enumeration; M5 implements the transitions.
- `01` R-1.3 — both modes are a **rulebook obligation**, not a scope choice.

**Multiplayer seam (`10` §16).** The stage machine is where S6 and S8 are most exposed:

- **S6 — player-scoped state is an unqualified singular.** `UiState.phase`, `level`, `xp` and
  `RenderSnapshot.player` have **no player dimension**, and `RenderSnapshot` declares
  `camera?: never` because render owns the camera. **Do not add a player dimension to the snapshot
  or the projection**, even though a co-op stage machine would want one.
- **S8 — the injected clock is the seam, and it is the one no MVP decision can make cheap.**
  `10` §16.2: *"The injected clock is the seam; **do not** add a network tick source, prediction, or
  a speculative input buffer."* M5 drives `stepSimulation` through the injected clock exactly as M1
  defined it.
- Per `10` §16.4, a change that would make S1–S8 false must **say so in the same change**. M5
  intends none.

## 7. Tests this milestone adds (mapped to `14` §2's taxonomy)

| Kind (`14` §2) | What M5 adds | Home |
|---|---|---|
| **1 — Unit** | Region advance arithmetic; portal charge thresholds; hazard cadence; Survival period timers. **Each test names the `R-*` it asserts.** | `tests/unit/**` |
| **2 — Property-based** | Invariants: the region index is **monotonic**; a run never re-enters a cleared region; the portal never charges past its cap. | `tests/unit/property/**` |
| **3 — Integration** | **Gate → portal → transition** and **run-end → settle** (`14` §2's row 3 names both flows verbatim), against the real `ContentRegistry`. | `tests/integration/**` |
| **4 — Determinism / replay** | A **whole-run** replay: same seed, same tape, identical hash across the full run, for **both modes**. `14` §7's cross-scenario rule already requires every integration scenario to run the same tape twice and assert an equal final hash. | `tests/determinism/**` |
| **Headless (M5's own)** | The two **named mode fixtures** with terminal-`RunResult` assertions and tick budgets. | `tests/headless/**` |
| **7 — Architecture** | No `switch` on a content kind outside its registry; no upward import from `sim/world`, `sim/stage`, `sim/session`. | `tests/architecture/**` (M0's) |

**Kind 5 (Browser e2e) is deliberately absent** — see §3. Kind 6 (perf) is M6's: `13` §10's stress
scene is a **Survival** scene and M5 makes Survival runnable, but the *budget* measurement lands at
M6 where the renderer exists.

## 8. The feel criterion (what the player should feel, how it is checked)

**The owner's criterion for M5 is whether the run holds.** `15` §11.3.4 fixes what M5 *can* answer
and what it cannot.

**What a human should feel at M5.** *"This holds my attention; the region change is a beat, not a
chore; and Survival is visibly getting harder."* The failure is not a wrong terminal state — it is
*"there was a stretch where I had nothing to decide"*, or *"I cannot tell whether difficulty is
still rising."*

**How it is checked — the two `15` §11.5 M5 rows, quoted by their own criteria:**

| Command | Must be observed — and the specific failure | Artifacts |
|---|---|---|
| `pnpm feel --run classic` | **Pacing**: a Classic run's three regions hold attention, the portal transition reads as a **beat** rather than a chore, and the run's length does not outlast its content. **FAIL if** the observer reports a stretch with nothing to decide, or cannot say at what point the run stopped being interesting. | `artifacts/playtest/M5-classic.png` **at each region transition** + the three state hashes |
| `pnpm feel --run survival` | **Escalation**: Survival's cadence escalates visibly and the run's end is legible as an end (`R-1.12`'s periods; `R-1.11`'s outcome). **FAIL if** the observer cannot tell whether difficulty is still rising. | `artifacts/playtest/M5-survival.webm` |

**The three state hashes are not decoration.** They tie the *subjective* pacing verdict to the
*mechanical* run the headless gate already asserts, so a pacing failure can be traced to a tick
(`15` §11.4's attribution: *"the diff attributes the change to the tick at which the value first
bit"*).

**What this cannot tell us** (`15` §11.3.4): M5 **cannot** answer whether the **art** carries it —
that is M6's. And as with M4, **there is no `R-*` measure of liveness or cadence**: `15` §11.8
**P1** records that *"there is no defined measure of whether attack cadence keeps a full encounter
active"*. **Observed qualitatively; no number invented** (`AGENTS.md` §1).

**The residual risk is at its maximum here.** `15` §11.6: a harness at low load can substitute for
the real thing, and *"the shipped feel is never re-judged once the world scales up"*. M5 is the last
row judged in the harness; **M7's row is the only one judged on the real build**, and M5's pacing
verdict is explicitly provisional until then.

## 9. Scalability property that must not break

**The modules are `sim/world` + `sim/stage` + `sim/session`; the property is that the run's per-tick
cost is bounded by *arena + cap*, not by *region history*, and that the stage machine allocates
nothing per tick.**

- **Region transitions must not leak.** Three regions in one run, with pools, grids and stores
  reset between them. The failure mode is a slow leak that three regions expose and one does not —
  which is exactly why `13` §10's measured window is *"long enough to expose a slow leak"*.
- **Statics are static.** Hazards, obstacles and the arena's collision live in `13` §4.1's **static
  grid**, which is not rebuilt per tick; the **dynamic** grid holds entities. A worker who routes
  hazard collision through the dynamic grid converts an O(1) lookup into a per-tick rebuild.
- **No per-frame React state.** `AGENTS.md` §4 is absolute: React owns menus, HUD and screens; it
  does **not** own entities or positions. M5's stage state reaches any UI only through the
  view-model.
- **Physics stays in its lane.** `AGENTS.md` §4: the physics engine is used **only where it earns
  its cost** — the player character and environment. Hazards that need collision go through custom
  collision and the spatial hash, not the solver.
- **Caps and constants are read from their owners.** Arena extent (`R-2.3`), caps (`R-11.14`),
  Survival periods (`R-1.12`) — cited, never re-declared. `AGENTS.md` §4: **do not raise a cap in
  code to make a feature work.**
- **Determinism as a scaling property.** `R-16.4`'s ordering guarantee is what keeps a
  three-region, capped run reproducible. The **hash's coverage is a scaling property too** — a
  `=hashed` list that omits portal charge and hazard cadence is *less* able to catch a divergence
  as the run grows (see §10).
- **The multiplayer axis.** `13` §15a.1's A3 (sim cost independent of player count) and `10` §16.2's
  S6 (no player dimension in snapshot/projection) both bind here. A stage machine that assumed one
  player would need per-player FSM instances later.

## 10. Traps and known risks

**Trap: `REVIEW-FINDINGS` S8 — the hash is blind to four M5 quantities, and this is a precondition,
not a discovery.** `15` §5 M1's *"Known defect to close here"*: `02` §7.4's `=hashed` list omits five
live component stores, so the hash this project ships is **blind to portal charge, hazard cadence,
i-frames and knockback immunity**. `15` §5 M1's instruction is explicit: ***"Fix before M5, or the M5
gate is weaker than it reads."*** **Three of those four quantities are M5's own T6/T7 deliverables.**
If S8 is not closed before M5, M5's *"replay hash is stable across each whole run"* claim is
**weaker than it reads** — the hash can be stable while the portal machine diverges. **Verify S8 is
closed at M5's dispatch; if it is not, that is the first task, not an M5 finding.**

**Trap: Survival was missing from the first version of the roadmap** (`15` §5 M5's note). Brief
§20.1 lists modes Classic and Survival, and `R-1.3` makes both a **rulebook obligation**. Without
M5's T10, **M7 would ship a mode selector with nothing behind the second mode** — which `15` calls
*"close to the fake-functionality case `AGENTS.md` §5 names"*. Survival is **not optional and not
deferrable**.

**Trap: `content/regions` is an invented path.** `15` §4.1 records it explicitly:
`grep -c 'content/regions' docs/design/10-modules.md` → **0**. Region data lives at
**`content/maps/verdant_wilds/`**. A dispatch that copies the pre-correction scope writes to a
directory no other document knows about — and per `15` §6, *"an invented path is worse than a
missing one: it makes a real overlap invisible."*

**Trap: the portal machine had no home until `15` fixed it.** `15` §4.1: *"The scope previously named
no path that could hold the portal state machine it was delivering."* `src/sim/stage/**` is the
correction, and it is **M5's**.

**Trap: `N-1 Start` and the mode selector are not M5's.** `08` §1.3 records a scope override that
admits the start screen, and `08` owns 15 screen nodes. M5 produces **runnable modes**, never a
screen (`15` §3.1: M2–M5 have *"no menu, no HUD, no results screen and no win condition"*).

**Trap: `AGENTS.md` §4's cap discipline.** M5's Survival cadence tunes *rates*; if a cap makes
Survival unplayable, that is a **rulebook change** with the ID cited and a measured reason — never a
silent raise.

**Trap: the generated colliders are generated.** Hand-editing `*.colliders.json` creates a second
definition site for the arena and will be silently overwritten by the build step. `10` §3.2 marks it
*"GENERATED from the region JSON; sim-owned"*.

**Trap: `AGENTS.md` §10's command table is a declared TODO.** `<pm> run test -- headless` is quoted
from `15` §5 M5; **the package manager is pinned at M0** (`15` §9), and **until M0 lands no command
in this plan is runnable**. That is a known, dated gap, not an omission.

## 11. Out of scope for this milestone

- **Region 4+, Challenge Mode, co-op** — all out of MVP (`15` §5 M5 non-goals; `01` R-1.3).
- **No renderer, no camera, no VFX, no audio, no damage numbers** — M6's. M5's harness extension
  stays inside `15` §11.3.1's two-channel limit.
- **No menus, HUD, character select, level-up overlay, pause or results screen** — `08`'s, M7's.
- **No persistence, no Essence ledger, no permanent upgrades, no unlocks** — M8's. `essence-ledger.ts`
  sits in `sim/progression/**` but belongs to M8 (`15` §5 M3's narrowing).
- **No boss content beyond the MVP two** — M4's.
- **No Playwright spec for M5** — it would be a fake gate (`14` §15.5's M2–M5 row).
- **No metrics overlay (`F3` / `?perf=1`)** — `13` §11.3, landing with M6's frame-time breakdown
  (`15` §3.2).
- **No new command invented for `AGENTS.md` §10**; and **no scope added beyond the MVP ceiling**
  (`AGENTS.md` §5).