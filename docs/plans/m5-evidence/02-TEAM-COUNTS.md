# M5 — measured agent-team counts

**Required by:** `docs/plans/M5-COMPLETION-CONTRACT.md` §3.1.
**Rule:** *"Paste the counts, measured, not estimated. Report by running the count, and **state the command**."*
**And:** *"An honest 'cannot measure' is acceptable and is itself a finding; **an invented number is a §6 violation.**"*

## The bar (`M5-KICKOFF.md` §4)

| Measure | M1 | **M4 (the bar to match)** | **M5 (mine)** |
|---|---|---|---|
| `spawn_teammate` calls | 0 | **7** | *pending* |
| `team_task_create` tasks, each with a write scope | 0 | **19** | *pending* |
| `wait_agent` waits | 0 | **12** | *pending* |
| reviewers against a **frozen revision** | 0 | **8** (R1: 5 · R2: 3) | *pending* |

## How M5's counts are measured

The M4 counts were derived from the harness's own session record. M5's are counted the same way —
by reading the session event record and counting the tool invocations, **not** by tallying from
memory. The exact command and its output are recorded in `02-TEAM-COUNTS-MEASURED.md` when the
milestone's implementation and review rounds have closed (a count taken mid-flight would be an
under-count and would misstate the milestone).

**Why this file exists at all:** `M5-KICKOFF.md` §4 — *"a rule with no check is dropped silently.
M1 delivered M1–M3 with **0** on all three team tools and nothing caught it."* The count is the
check.

## Mechanism actually used (M5, stated up front)

Per `M5-KICKOFF.md` §4: **`spawn_teammate` to create, `team_task_create` to brief (recording the
write scope on the task), `send_message` to steer, `wait_agent` to wait** — **not** `oc-dispatch`
shell polling.

| Moment | Tool | Target / id |
|---|---|---|
| Wave A dispatch | `team_task_create` | `task-1` (sim/world), `task-2` (content) |
| Wave B/C/D/E/F briefing | `team_task_create` | `task-3` … `task-9` |
| Wave A + independent spawn | `spawn_teammate` | `m5-world`, `m5-content`, `m5-hash`, `m5-docf4` |

**Nine tasks were created before any worker was spawned** — the board was briefed first, then
staffed, which is what makes each worker's write scope recorded *before* it starts writing
(`AGENTS.md` §2: *"a named session with an explicit write scope recorded before it starts"*).

### Write scopes are disjoint except at two declared serialization points

| Task | Write scope |
|---|---|
| `task-1` M5-T1 | `src/sim/world/`, `tests/unit/world/` |
| `task-2` M5-T2 | `src/content/maps/verdant_wilds/`, `src/content/hazards/`, `tests/unit/content/maps/`, `tests/unit/content/hazards/` |
| `task-3` M5-T3 | `src/sim/stage/`, `tests/unit/stage/` |
| `task-4` M5-T4 | `src/sim/session/`, `tests/unit/session/` |
| `task-5` M5-T8 (F1) | `src/sim/hash/`, `src/sim/combat/component-stores.ts`, `src/sim/boss/boss-store.ts`, `tests/unit/sim/hash/` |
| `task-6` M5-T10 (F4) | `docs/design/11-content-schemas.md` |
| `task-7` M5-T6 | `src/sim/systems/stage-system.ts`, `src/sim/systems/run-timer.ts`, **`src/sim/systems/registry.ts`**, **`src/sim/bootstrap.ts`**, **`src/sim/step.ts`** |
| `task-8` M5-T9 (GATE) | `tests/headless/`, `docs/plans/m5-evidence/` |
| `task-9` M5-T7 | `src/sim/spawn/` (**append only**), `tests/unit/spawn/` |

**Serialization points, deliberate and non-overlapping:** `task-7` is the **sole** owner of
`registry.ts` / `bootstrap.ts` / `step.ts` — one file, one writer. `task-9` is the **sole** owner of
`src/sim/spawn/**` and is constrained to append-only. `task-8` shares
`docs/plans/m5-evidence/` with the coordinator's own evidence files; the coordinator writes only
`00-*` / `01-*` / `02-*` and the worker writes the run-log artifacts, so the overlap is on a
directory, not a file.

### Dependency edges (the board enforced the order, not the prompt)

```
task-1 ─┬─> task-3 ─┐
        ├─> task-4 ─┼─> task-7 ─┐
        └─> task-9  │           ├─> task-8 (GATE)
task-2 ─┬─> task-3  │           │
        └─> task-9  │           │
task-5 ─────────────────────────┘
task-6  (independent, doc-only)
```

`task-3`, `task-4`, `task-7`, `task-8`, `task-9` were created **blocked** and became ready only when
their blockers completed. Per the tool semantics, **readiness never starts an owner** — the
coordinator dispatches the next wave explicitly as slots free.