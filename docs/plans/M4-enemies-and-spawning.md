# M4 — Enemies and spawning — implementation plan

**Derives from:** `15-roadmap.md` §5 M4 (Goal / Read / Deliverables / Exit gate / Non-goals /
Blocks), §3.1.
**Status:** not started. **Owner doc(s):** `06-enemies-bosses.md` (archetypes, behaviour modules,
elites, the two boss FSMs), `01-core-rules.md` R-11 (spawn budget, caps, scaling — cited by ID
only), `13-performance.md` §3/§10 (the caps and the stress scene M4's gate is measured on).

> `15` §5 M4 says *what* and *when*. This document says **how**. **Where it would repeat `15`, it
> cites `15` by section**; every rule number is an `R-*` ID, never restated (`AGENTS.md` §1).

## 1. What this milestone is (citing `15`)

M4 makes the world **threatening**. The five basic archetypes become data-driven records with a
behaviour-module registry; a spawn director spends a budget under load and holds every cap; elites
promote through a data-driven modifier; and the Guardian and final-boss FSMs step deterministically
(`15` §5 M4). It is the milestone where **scalability first has teeth** — the design's own stress
scene is defined at the concurrency cap (`13` §10), and `13` §15a.2 measures that the frame budget
has **1.42 ms of total headroom**.

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes — the feel-check harness** (`15` §3.1's M2–M5 row). The harness grows the **real archetypes and the real spawn director**, so it becomes *"the fight"* rather than a lab (`15` §11.3.4). It stays **dev-gated** — `15` §3.1: *"A visitor is not shown it: it is dev-gated."* M0's shell still shows the empty canvas to an ordinary visitor. | **No — a lab, not a game** (`15` §3.1, M2–M5 row). No menu, no HUD, no results screen, no win condition. | M4 **extends** M1's dev overlay with **the spawn-director cap view** (`15` §3.2: *"each later milestone extends it with the view its own verification requires — … M4 the spawn-director cap view"*) — entity and pool counts against their caps. The harness gains the real archetypes and director. **And M4 is the milestone that forces Deferred item 9:** the overlay wants per-enemy AI state, spawn-director weights and pool occupancy, while `02` §9.2 publishes a deliberately narrow projection. |

> **⚠️ Dev-mode gap M4 must close, or explicitly decline.** `15` Deferred item 9 is **open**:
> *"What the dev overlay is allowed to show of enemy and spawn internals."* Two options are stated —
> **either** `02` publishes a **second, dev-only projection**, **or** the overlay reads a separate
> debug channel that is not part of the shipping view-model. The `[DEFAULT — OPEN-QUESTIONS]` is a
> dev-only projection owned by `02`, *"so the shipping projection stays narrow and `AGENTS.md` §3's
> 'UI reads a view-model, never the sim' keeps holding for the debug surface too"*. The item says it
> **"Needs a decision at M4, when the spawn director first needs it."**
>
> **That is this milestone. T12 cannot be dispatched until it is answered**, because the answer
> changes which file T12 writes and which layer owns the debug channel. **This plan does not choose**
> — per `AGENTS.md` §8 a worker who finds the design incomplete returns the question. Note the
> hard constraint that binds *whichever* option wins: the overlay must **not** import sim internals
> and must **not** feed state back into the sim (`15` §3.2).

## 3. Exit gate — exactly how it is checked

```
<pm> run test -- spawn            # or the stress-scene runner M6's scope also touches; see below
```

`15` §5 M4's gate is stated as three conditions, and its final sentence is binding: **"measured
numbers pasted, never estimated"** (`AGENTS.md` §6).

| Condition | Source |
|---|---|
| The stress scene (`13` §10) holds `MAX_ENEMIES_ALIVE` and `POOL_ENEMY_CAPACITY` **without allocation in the hot path** | `15` §5 M4 |
| **Boss phase transitions step deterministically** | `15` §5 M4 |
| **Measured numbers pasted, never estimated** | `15` §5 M4 |

**Note on the command — a genuine gap.** `15` §5 M4 names **no command**, unlike M2/M3/M5, which
name `<pm> run test -- <x>`. The nearest declared homes are `tests/unit/spawn/**` (M4's own write
scope) and `tests/perf/**` (**M6's** scope, per `15` §5 M6). **This plan does not invent a command**
(`AGENTS.md` §10 forbids guessing one for its table), and it flags the omission: **M4's gate is
missing its command** in the same way M2's and M5's gates were before their *[revised]* paragraphs
supplied one. The dispatch must supply it, and it should be derived from the stress scene `13` §10
already defines precisely enough to build.

**Playwright does NOT apply to M4.** `14` §15.5's **M2–M5** row is **capture-only and
owner-accepted**, carries **no Playwright command**, and states that *"a spec asserting only that it
booted would be a fake gate"*. **M4 must not ship a Playwright assertion** (`15` §11.3.5;
`AGENTS.md` §5). M1 is the only milestone with no browser surface at all (`14` §15.6).

**The §11.5 playtest rows are separate and non-machine.** `pnpm feel --fight` and `pnpm feel
--stress` produce a 30-second unedited capture and a cap-load proof; **owner-accepted, not
machine-verified** (`15` §11.5). See §8.

## 4. Work breakdown — ordered tasks

Scopes are `15` §5 M4's, re-derived against `10-modules.md` §3.1 — including `15` §4.1's
correction that the boss framework is **`sim/boss/**`** and that `content/elites/**` is **not a `10`
path** (see §10's E1 escalation).

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | **Freeze the archetype record shape** and the behaviour-key union M4 needs. | `src/content/enemies/**` (records + `index.ts`); `src/content/keys/**` (**appended**, never restructured) | **M3's registry landed** (`15` §6: M3 ∥ M4 NOT SAFE) | Records load; **no `switch` on a content kind outside its registry** (`AGENTS.md` §3) | S |
| **T2** | **The five basic archetypes as data.** Roster per `06`; each record a data record, not a code branch. | `src/content/enemies/**` | T1 | Adding a 6th archetype is **a new file plus a registry entry** — the extensibility contract (`charter` §2.4; `10` §7.2) | M |
| **T3** | **Behaviour-module registry.** Data-driven behaviour selection keyed by a content key. | `src/sim/ai/behaviours/**` (`registry.ts` + modules); `src/sim/ai/**` | T1 | Behaviour chosen by **registry lookup**; `10` §7.2's recipe is executable as written | M |
| **T4** | **Steering primitives.** Seek/arrive/flee/separation/avoidance. | `src/sim/ai/steering.ts`; `enemy-movement-system.ts` | T3 | **No pathfinding** — `06` forbids it (`15` §5 M4 non-goals); steering obeys `R-11.8` with a test naming that ID | M |
| **T5** | **Enemy attack execution + damage reaction.** | `src/sim/ai/enemy-attack-executor.ts`, `enemy-damage-reaction.ts` | T3, **M2's combat core** | Attacks resolve through M2's offense model; reactions obey `R-11.11` | M |
| **T6** | **Difficulty + scaling.** The `D` scalar and per-stat enemy scaling. | `src/sim/spawn/difficulty.ts`, `scaling.ts` | T2 | `R-11.5`/`R-11.6` each have a test naming the ID | M |
| **T7** | **The spawn director.** Budget accumulator + spend loop. | `src/sim/spawn/spawn-director.ts` | T6 | `R-11.12`'s accumulator is a **pure function of tick + state** within a stream; no per-tick allocation (`13` §6.1) | L |
| **T8** | **Wave controller + budget throttle.** | `src/sim/spawn/wave-controller.ts` | T7 | `R-1.6`'s wave duration and `R-11.17`'s throttle each have a named test | M |
| **T9** | **Placement + archetype selection.** Ring/anchor placement; weighted archetype table. | `src/sim/spawn/placement.ts`, `archetype-table.ts` | T7 | Weighted draws walk in **ascending id order** (`R-16.4`'s iteration-order guarantee) | M |
| **T10** | **Caps + pool guards.** The guard layer between the director and the pools. | `src/sim/spawn/caps.ts` | T7 | Caps are **read from their owner**, never re-declared: `MAX_ENEMIES_ALIVE` and `POOL_ENEMY_CAPACITY` are cited by ID (`R-11.14`/`R-18.4`), never restated | M |
| **T11** | **Elite promotion + modifier roll.** | `src/sim/spawn/elite-promotion.ts`; elite records at **`src/content/enemies/elites/**`** per `10` §7.3's worked example | T9, **G2 resolved** | See §10's E1 — the path is a **`10` contradiction**, escalated, not resolved here | M |
| **T12** | **Dev overlay: the spawn-director cap view.** Entity and pool counts vs caps. | `src/ui/debug/**` (**M1's scope**, extended) | **Deferred item 9 resolved**, T10 | Reads the view-model, never sim internals; **does not feed state back into the sim** (`15` §3.2) | S |
| **T13** | **Boss FSM framework.** The state machine, move scheduler, arena mechanics, damage rules, scaling, summons, rewards. | `src/sim/boss/**` (`boss-fsm.ts`, `boss-move-scheduler.ts`, `arena-mechanics.ts`, `boss-damage-rules.ts`, `boss-scaling.ts`, `boss-summons.ts`, `boss-rewards.ts`) | T5 | `R-12.2`'s transition sequence steps deterministically; `R-12.4`/`R-12.6` scheduling is reproducible | L |
| **T14** | **The two MVP bosses.** Guardian and final boss, as records + move/phase scripts. | `src/content/bosses/**`; `src/sim/boss/**` | T13 | **No bosses beyond the MVP two** (`15` §5 M4 non-goals) | M |
| **T15** | **The kill → reward step.** The director's kills feed the drop step. | `src/sim/combat/drops.ts` (**M4's scope** per `15` §5) | T5 | `R-5.14`/`R-9.3` have named tests; this path is shared with M2's `sim/combat/**` subtree — **the write scope is the single file** | M |
| **T16** | **The stress scene + its cap assertion.** | `tests/unit/spawn/**`; the perf runner's home is **M6's `tests/perf/**`** — see §3's command gap | T7, T10, T13 | The scene is built from `13` §10's table, **which is precise enough to build**; counts pasted, never estimated | L |
| **T17** | **The two §11.5 captures.** `pnpm feel --fight` and `pnpm feel --stress`. | `artifacts/playtest/**` (build output) | T16 | `M4-fight-30s.webm` is a **30-second unedited continuous** capture + `M4-caps.json`; `M4-stress.png` + the load proof | S |

**Est.** is relative size only — `15` §3 makes a milestone a repo state, not a time box.

## 5. Order and dependencies (why this order)

```
M3 registry landed (hard precondition)
   └─► T1 keys/records ─► T2 archetypes ─► T6 difficulty ─► T7 director ─┬─► T8 waves
                          │                                             ├─► T9 placement ─► T11 elites
                          │                                             └─► T10 caps ──► T12 overlay
                          └─► T3 behaviours ─► T4 steering
                                     └─► T5 attack/damage ◄── M2's combat core
                                                └─► T13 boss FSM ─► T14 bosses
                                                └─► T15 drops
   T16 stress scene ◄── (T7, T10, T13)      T17 captures ◄── T16
```

Three ordering claims, each with its reason:

1. **M3's registry must have landed first — this is not preference, it is `15` §6's table.** M3 ∥ M4
   is **NOT SAFE — serialized**: *"Both write `src/content/registry/**` and `src/content/keys/**` …
   and both claim the `EliteDef` schema. **M4 waits for M3's registry.**"* A worker who starts T1
   before M3's gate passes is the unenforced overlap §2.1 exists to prevent.
2. **T12 waits on Deferred item 9, which is a decision, not a task.** The overlay's content changes
   the file it writes and the layer that owns the debug channel. Scheduling T12 early risks building
   against the narrow shipping projection and then having to restructure it.
3. **T16 comes after T10 and T13, and T17 after T16.** The §11.5 M4 row's `M4-caps.json` is
   *"the entity/pool counts `13` §11.1 names, **proving the capture was taken at a stated load**"* —
   without the cap view (T12/T10) and the stress scene, the capture proves nothing about load.

**What M4 blocks.** `15` §5 M4: **M5.** M5's Survival cadence extends this director, and `15` §6's
map draws `M4 ──► M5`.

**Concurrency.** `AGENTS.md` §2 caps workers at **4 in flight**. M3 ∥ M4 is serialized; M2 ∥ M4 share
`src/sim/combat/**` region and `content/keys` and are serialized (`15` §6). Within M4, T2 ∥ T3 ∥ T13
are disjoint prefixes and are the widest safe fan-out. **T11 and G2 conflict with M3's T-list** — see
§10.

## 6. Interfaces this milestone freezes or consumes

**Freezes (new).**

- The **enemy behaviour-module registry** and its content key union (T3) — `10` §8 owns the registry
  table shape; M4 owns its entries.
- The **spawn director's public surface** (`spawn-director.ts`, `caps.ts`) — M5 extends it for
  Survival **without re-owning it**.

**Consumes (does not own).**

- `R-11.*` in full (spawn budget, caps, scaling, elite promotion) and `R-1.6`/`R-1.12` (wave
  duration; Survival cadence, which is **M5's** to add). Cited by ID, never restated.
- `R-2.7`'s collision capsules — the placeholder sizes and the `EliteDef.presentation.scale` both key
  off the archetype's own row (`16` §4.2/§5.1).
- `R-16.1`'s streams: **the spawn director is one consumer class** — do not let it share a stream
  with combat (`R-16.2`; `10` §16.2 S4's one-consumer-class rule).
- `R-16.4`'s iteration-order guarantee — weighted tables walk in ascending id order.
- **M2's combat core** for damage, health, statuses and targeting; M4 reads it and does not re-derive
  it.
- `13` §3's caps and §10's stress scene — **`13` owns both**; M4 builds against them.

**Multiplayer seam (`10` §16).** M4 is where S1 and S5 are most at risk, because enemies and
summons are where ownership is inferred:

- **S1 — `World` has exactly one player entity, and no field is player-indexed.** Enemies stay a
  plain component store; **do not add a player lane**.
- **S5 (`cheap-now`) — owner references stay `EntityHandle`.** A summon's ownership must be an
  `EntityHandle` in the existing component, **not** a new `ownerPlayer` lane. `10` §16.2: *"no
  `ownerPlayer` lane exists and none is added."*
- **S4 — one consumer class per stream.** The director's draws must not share a stream with ability
  or crit draws.
- Per `10` §16.4, a change that would make S1–S8 false must **say so in the same change**. M4
  intends none.

## 7. Tests this milestone adds (mapped to `14` §2's taxonomy)

| Kind (`14` §2) | What M4 adds | Home |
|---|---|---|
| **1 — Unit** | Spawn budget arithmetic; cap guards; archetype weighting; steering primitives; elite promotion; boss phase transitions. **Each test names the `R-*` it asserts.** | `tests/unit/spawn/**` |
| **2 — Property-based** | Invariants across an input space: the alive count **never exceeds** the cap for any sequence of kills/spawns; a budget spend never goes negative. | `tests/unit/spawn/property/**` |
| **3 — Integration** | The real registry driving **spawn → death → reward** (`14` §2's row 3 names this flow) and **gate → portal → transition** at M5. | `tests/integration/**` |
| **4 — Determinism / replay** | Same seed, same tape, identical hash — **including across the boss FSM**, which is M4's specific determinism risk. | `tests/determinism/**` |
| **6 — Performance regression** | The stress scene at the concurrency cap, with **hot-path allocations = 0** and pool growth = 0 over the measured window. **Home is `tests/perf/**`, M6's scope** — see §3's command gap. | `tests/perf/**` |
| **7 — Architecture** | No `switch` on a content kind outside its registry; no upward import from `sim/ai`, `sim/spawn`, `sim/boss`. | `tests/architecture/**` (M0's) |

**Kind 5 (Browser e2e) is deliberately absent** — see §3.

## 8. The feel criterion (what the player should feel, how it is checked)

**The owner's criterion for M4 is whether the fight reads.** `15` §11.3.4 fixes what M4 *can*
answer and what it cannot; this plan adopts that division.

**What a human should feel at M4.** *"I can tell what is about to hit me, I can name what is
hitting me, and these creatures move like different creatures."* The failure is not a wrong number —
it is *"there is a crowd and I cannot tell what any of it is."*

**How it is checked — the two `15` §11.5 M4 rows, quoted by their own criteria:**

| Command | Must be observed — and the specific failure | Artifacts |
|---|---|---|
| `pnpm feel --fight` | **Creature distinctness and threat readability** (brief §1.3 pillars 2 and 4): each archetype feels different **in the first 30 seconds**, and the observer can name what is attacking them. **FAIL if** the observer cannot name the archetype dealing the damage, or two archetypes are indistinguishable in motion. | `artifacts/playtest/M4-fight-30s.webm` (**a 30-second capture, unedited and continuous**) + `artifacts/playtest/M4-caps.json` |
| `pnpm feel --stress` | **Readability at the cap** — the condition `09` §12's binding rule already requires (*"any VFX that a playtest shows to be unreadable at the cap is a defect"*). **FAIL if** the observer cannot identify, at the moment they are hit, what hit them. | `artifacts/playtest/M4-stress.png` + the counter sample proving the scene was at load |

**The 30-second continuous capture is the constraint that makes "in the first 30 seconds" checkable
rather than a claim** (`15` §11.5). An edited capture does not satisfy the row.

**What this cannot tell us** (`15` §11.3.4): M4 **cannot** answer run pacing, or whether a region is
too long — that is M5's. And **the design has no `R-*` quantity for density or liveness**: `15`
§11.8 **P1** records that *"there is no defined measure of enemy density"* as a readability quantity
and no minimum-liveness rule for attack cadence. **Both are observed qualitatively and no number is
invented here**; `P1` is `01`'s owner's call (`AGENTS.md` §1).

**Residual risk, named and not mitigated** (`15` §11.6): a lab that is easy to look at can
substitute for the real thing. M4's rows are judged on the harness at whatever the budget produces;
the shipped feel is re-judged only at **M7**, on the real build with real caps. That is the defence
`15` §11.6 states, and M4 is its weakest point because M4 is where load first appears.

## 9. Scalability property that must not break

**This is the milestone where scalability bites hardest, and the design's own numbers say why.**

- **The module pair is `sim/spawn` + `sim/ai` + `sim/boss`; the property is that per-tick cost is
  bounded by *cap*, not by *spawned-so-far*, and that the hot path allocates nothing.**

- **The caps are the design's, and the headroom is measured and thin.** `13` §15a.2 measures **1.42 ms
  of total headroom** against a `16.67 ms` budget, and states plainly: *"Any co-op work that costs
  per-tick CPU spends from that 1.42 ms"* and *"the sim line is the binding constraint, and it is
  shared."* **M4 is the first milestone that can spend it**, so every per-tick addition is a budget
  decision, not a free one.
- **Pooling is not optional here.** `AGENTS.md` §4: pool anything high-churn — enemies, projectiles,
  orbs, damage numbers, particles — with **explicit capacities and a safe full reset on release**.
  The check is a **pool-invariant test**: allocate, release everything, assert pool length and zero
  live objects.
- **Use the physics engine only where it earns its cost** — `AGENTS.md` §4: the player and
  environment, **not per enemy, per projectile or per pickup**. Enemy collision goes through the
  spatial hash (`13` §4). A worker who reaches for Rapier per-enemy has converted an O(1) grid query
  into N solver bodies.
- **Caps are read from their owners, never re-declared.** `R-11.14`, `POOL_ENEMY_CAPACITY`,
  `BOSS_SUMMON_CAP` (`R-12.12`). `AGENTS.md` §4: **do not raise a cap in code to make a feature
  work** — that is a rulebook change with the ID cited and a measured reason.
- **Determinism is a scalability constraint too.** `R-16.4`'s iteration-order guarantee is what keeps
  an `n`-entity world reproducible; a steering or targeting implementation that iterates a `Map` in
  insertion order breaks the replay guarantee **as load grows**, which is the failure that appears
  last and costs most (`AGENTS.md` §4: `Map`/`Set` and object-key order are both banned).
- **The multiplayer axis.** `13` §15a.1's **A3** states the sim's per-tick cost is *"independent of
  player count"* and is only **partially** broken by co-op — a second player is a second row in the
  `Player` store. Enemies must therefore **not** become per-player-indexed, or A3 breaks early and
  the cheap-now seam S5 is spent for nothing.

## 10. Traps and known risks

**The blocker `15` §5 M4 names — close it, do not rediscover it:**

**`REVIEW-FINDINGS` 2.2 — `R-11.1` requires two elites and the rulebook spawns one.** `15` §5 M4:
*"Add the second selection path as a rule **appended to `01` §11**."* **Appended, never inserted** —
`AGENTS.md` §1: insertion renumbers every citation after it.

**Trap: `content/keys` is shared and serialized.** M2, M3 and M4 all append to it; `15` §6 orders
them **M2 → M3 → M4**. Restructuring instead of appending breaks landed work silently.

**Trap: `G2` (`EliteDef` has no schema) is claimed by both M3 and M4.** `15` §5 M3 lists it as M3's
to close, *"or at M4, whichever lands first"*. **Close it once** — since `15` §6 serializes M3 ∥ M4,
M3 lands first and G2 should already be closed before M4 starts. If it is not, M4's T11 owns it.

**Trap — the `10` contradiction `15` escalates as E1, not resolved here.** `10` §3.1's L1 tree
comment lists `content/elites/`, but `10` §7.3's **worked example** writes
`src/content/enemies/elites/<modifier-id>.ts`, and `10` §3.2's module table has **no**
`content/elites` row. `15` §10.1's E1 records both locations (`10`:70 vs `10`:986-987) and states
its **interim position**: M4's scope is written to §7.3's path *"because it is the one with a worked
example, an `index.ts` and a traceability row (`R11`)"*, and ***"If §3.1 is authoritative, M4's
scope is a one-line correction."*** **The owner is `10`'s owner.** Per `AGENTS.md` §1 the owner wins
and the consumer conforms; per §8, a worker who finds the design wrong **stops and returns it**.

**Trap: the boss FSM must not read a wall clock.** `R-16.3` forbids `performance.now()`/`Date.now()`
inside `sim` entirely, and the `windup`/`active`/`recovery` phases are the most natural place in the
codebase to reach for one. Phase timing is **tick-counted**.

**Trap: `09`'s telegraph timing is locked to sim ticks, never frame time** (`09` §8.1). M4 emits the
events; it does not render a telegraph, and it must not compensate for a frame.

**Trap: the harness is not a second renderer and not a gameplay input path** (`15` §11.3.2). The
`M4-fight-30s` capture must not become a reason to add particles, audio, camera shake or LOD — those
are `09`'s and are measured at M6.

**Trap: `16` §5.1's `elite_stormshell` row is `TBD`** — `15` §11.8 **P4** records the unresolved
base archetype (`16` §4.3). A playtest row asking whether *"each type feels different"* **cannot be
judged on an object with no defined size**. `15`'s position: M4's row names the **archetypes** the
roster defines; the elite rows are judged when `16` resolves them. **Not a blocker for M4.**

**Trap: `15` §5 M4's gate names no command** — flagged in §3, not invented here.

## 11. Out of scope for this milestone

- **No bosses beyond the MVP two** (`15` §5 M4 non-goals).
- **No pathfinding** — `06` forbids it (`15` §5 M4 non-goals); steering only.
- **Survival's cadence is M5's** — `SURVIVAL_ELITE_PERIOD_S`, `SURVIVAL_BOSS_PERIOD_S` and the
  Survival budget multipliers are `15` §5 M5's deliverables even though they touch `sim/spawn`.
  `15` §5 M5's scope narrows `src/sim/spawn/**` to *"the Survival cadence only"*.
- **No region, stage, portal or run-end transition** — M5's.
- **No renderer, no camera, no VFX, no audio** — M6's. The harness draws two things and no more
  (`15` §11.3.1).
- **No Playwright spec for M4** — it would be a fake gate (`14` §15.5's M2–M5 row).
- **No metrics overlay (`F3` / `?perf=1`)** — that is `13` §11.3 and lands with M6's frame-time
  breakdown (`15` §3.2). M4's dev affordance is the **cap view**, not the perf overlay.
- **No new command invented for `AGENTS.md` §10** — that table is a declared TODO and *"Do not guess
  a command to fill a row."*