# M5 — build plan and dispatch ledger

**Author:** the M5 seat (`session-3560ef1c-9828-4284-a865-ed4a459d8b0d`), 2026-11-01.
**Baseline:** `8132e95` (dev); M4 implementation frozen at `a5f7f1f`.
**Baseline evidence:** `docs/plans/m5-evidence/00-BASELINE.md` — 145 files / 1373 tests green.

---

## 1. What M5 actually is, measured

All five scope directories are **missing** — this is greenfield, not extension:

```
MISSING: src/sim/world   MISSING: src/sim/session   MISSING: src/sim/stage
MISSING: src/content/maps/verdant_wilds   MISSING: src/content/hazards
```

`10-modules.md` §3.2 gives **exact module paths, public exports and allowed imports** for every M5
deliverable. That table is the interface contract; the plan below follows it rather than inventing
structure.

| `10` §3.2 row | Public export | Spec |
|---|---|---|
| `sim/world/ground` | `sampleGroundHeight` | `01` R-2.5 |
| `sim/world/bounds` | `clampToBounds` | `01` R-2.4 |
| `sim/world/static` | `StaticSet`, `queryStatic` | `01` R-2.7 |
| `sim/world/hazards` | `tickHazards` | `01` R-2.6 |
| `sim/stage/stage-fsm` | `StageFsm`, `StageState` | `07` §8 |
| `sim/stage/portal` | `tickPortal` | `01` R-13.4, R-1.9 |
| `sim/stage/transition` | `transitionRegion` | `01` R-13.5 |
| `sim/stage/final-boss-gate` | `tickFinalGate` | `01` R-13.6 |
| `sim/session/session-fsm` | `SessionFsm`, `SessionPhase` | `01` R-1.14 |
| `sim/systems/stage-system` | `StageSystem` | `07` §8 |
| `sim/systems/run-timer` | `RunTimer` | `01` R-1.15 |
| `content/hazards` | `HazardDef`, `HAZARD_KINDS` | `07` §6 |
| `content/maps/verdant_wilds` | `MAP_DEF`, region loaders | `07` §2–3 |

## 2. The three rules that shape the decomposition

1. **`src/sim/spawn/**` is serialized (M2→M3→M4→M5).** M5 **appends** the Survival cadence; it does
   not rewrite M4's director. Any change to M4's director behaviour is a **review round on M4's
   code**, reported not absorbed.
2. **`src/sim/systems/registry.ts` and `src/content/keys/**` are append-only** across every
   milestone. Multiple M5 tasks need to add a system to `REGISTRY` — that is one file, so it is
   **serialized behind a single owner** rather than raced by parallel workers.
3. **F1 is in the critical path.** The gate requires a whole-run hash, and an M5 Classic run ends at
   the final boss — whose FSM state is currently invisible to `R-16.5`.

## 3. Task decomposition

Write scopes are **disjoint** except where deliberately serialized. `registry.ts` and
`content/keys/**` are the two serialization points (rule 2).

### Wave A — the world substrate (parallel, disjoint)

| Task | Scope | Deliverable |
|---|---|---|
| **M5-T1** | `src/sim/world/**` | `sampleGroundHeight`, `clampToBounds`, `StaticSet`/`queryStatic` — R-2.4/2.5/2.7 |
| **M5-T2** | `src/content/maps/verdant_wilds/**`, `src/content/hazards/**` | `MAP_DEF`, the three regions, `HazardDef`/`HAZARD_KINDS` — `07` §2–3, §6.6 |

### Wave B — the stage and session machines (depends on A)

| Task | Scope | Deliverable |
|---|---|---|
| **M5-T3** | `src/sim/stage/**` | `StageFsm`, `tickPortal`, `transitionRegion`, `tickFinalGate` — `07` §8, R-13.4/13.5/13.6 |
| **M5-T4** | `src/sim/session/**` | `SessionFsm`, `SessionPhase` — R-1.14 |

### Wave C — integration (depends on B; single owner for the serialization points)

| Task | Scope | Deliverable |
|---|---|---|
| **M5-T5** | `src/sim/systems/stage-system.ts`, `src/sim/systems/run-timer.ts` | `StageSystem`, `RunTimer` per R-14.3 |
| **M5-T6** | `src/sim/systems/registry.ts`, `src/sim/bootstrap.ts`, `src/sim/step.ts` | **append** the two systems; wire session/stage into the world |
| **M5-T7** | `src/sim/spawn/**` (**append only**) | Survival cadence wiring; `R-11.14` counter below order 300 |

### Wave D — F1, the inherited defect (independent of A–C)

| Task | Scope | Deliverable |
|---|---|---|
| **M5-T8** | `src/sim/hash/**`, `src/sim/combat/component-stores.ts` | build the `Boss` store **and** make a declared-but-unbuilt store impossible to skip silently |

### Wave E — the gate (depends on C and D)

| Task | Scope | Deliverable |
|---|---|---|
| **M5-T9** | `tests/headless/**` | the two mode fixtures, by name, with terminal-`RunResult` assertions and tick budgets |

### Wave F — the doc decision

| Task | Scope | Deliverable |
|---|---|---|
| **M5-T10** | `docs/design/11-content-schemas.md` | F4: make the consumer conform to `06` §2.1 — **one-directional** |

## 4. Team composition (`18` §3.2)

| Session | Role | Concurrency |
|---|---|---|
| **S1 — the runner** | R3, implementation | runs first |
| **S2 — correctness reviewer** | R1, scope + acceptance criteria | after S1's evidence exists |
| **S3 — architecture reviewer** | R2, `07-ARCHITECTURE-REVIEW.md`'s three lenses | concurrent with S2 |
| **R4** | playtest observer — a human | `15` §11.5 rows |

Reviewers are **batched against one frozen revision**, each on a **narrow slice**, per the lifted cap.

## 5. Freeze discipline (`M5-KICKOFF.md` §4.2)

1. A freeze verified once is not a freeze held.
2. Use **per-file SHA-256 at dispatch, re-checked at report time** — not whole-tree hashes.
3. A poll cannot see a write that starts after it: **declare the revision, then stop writing to it.**
4. Scope each reviewer's verdict to **its own slice's revision**.

## 6. Dispatch ledger

Counted measures required by `M5-COMPLETION-CONTRACT.md` §3.1 are tracked in
`docs/plans/m5-evidence/01-TEAM-COUNTS.md`. M4's bar: 7 `spawn_teammate`, 19 `team_task_create`,
12 `wait_agent`, 8 reviewers.