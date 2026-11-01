# M6 — team, dependency graph and write scopes (committed before any writer starts)

**Required by:** `M6-KICKOFF.md` §4, `M6-COMPLETION-CONTRACT.md` §3.1.
**Why this file exists, in the kickoff's own words:**

> **the shared task board is NOT a repository file.** It is per-session harness state, so
> `team_task_list` returns **your session's** tasks only, and `task-N` ids **collide across
> sessions** … **Therefore: record your dependency graph and write scopes in a committed file**,
> because *"a dependency edge that lives only in per-session memory is not a serialization
> guarantee."*

**Shape copied from:** `docs/plans/m5-evidence/02-TEAM-COUNTS.md` (the shape the kickoff names).
**Status of the counts in §5:** *pending* — measured at close, with the command stated. A count
taken mid-flight is an under-count and would misstate the milestone.

---

## 1. The frozen revision, and the freeze discipline

**Frozen revision for the M5 review round (job 2): `6fcfcd2`** — the revision
`M5-CLOSURE-DECISION.md` §1 names, tree clean, committed.

**Per-file SHA-256, at dispatch, re-checked at report time.** `M6-KICKOFF.md` §4.2 makes this
mandatory: *"A freeze verified once is not a freeze held; a whole-tree hash is not checkable by a
party who did not choose the command; a poll cannot see a write that begins after it."*

The reviewer reads `6fcfcd2` from a **detached worktree outside the repository**:

```
$ git worktree add /tmp/m6rvw/m5-6fcfcd2 6fcfcd2
```

**It is outside the repo deliberately.** M5 hit test-suite inflation twice by putting a review
worktree *inside* the tree (147 files → 443). `vitest.config.ts` excludes `.agents/**` and
`.pnpm-store/**`; a worktree under `/tmp` needs no new exclusion and cannot inflate this suite.
The reviewer is **read-only** and writes its findings to a path outside the worktree.

**The freeze is verifiable by a party who did not choose it:**

```
$ cd /tmp/m6rvw/m5-6fcfcd2 && git ls-files src/sim/stage src/sim/session src/sim/world \
    src/sim/spawn src/content/maps src/content/hazards tests/headless | sort > /tmp/m6-freeze/files.txt
$ while read -r f; do printf '%s  %s\n' "$(shasum -a 256 "$f" | cut -d' ' -f1)" "$f"; done \
    < /tmp/m6-freeze/files.txt > /tmp/m6-freeze/M5-ARTIFACTS.sha256
```

**41 files.** Measured, and re-checked by the M6 seat at dispatch: the digest list computed from
the frozen worktree and the digest list computed from the live tree at `972d9af` are
**byte-identical** (`diff` exits 0, no output) — which is the expected result, because `972d9af`
is the kickoff/contract commit and touched no `src/` file. The list is committed alongside this
file as `02-M5-ARTIFACTS.sha256`.

---

## 2. The write scopes, recorded before any writer starts (`AGENTS.md` §2)

**Job 1 and job 3 are serialized at declared points, not by hope.** The table below is the
authority; the harness board mirrors it.

| Job | Task | Owner | Write scope | Notes |
|---|---|---|---|---|
| **2** | M5-R1 correctness review | `m6-r1` | **none** (read-only; findings to `/tmp/m6rvw/findings/`) | frozen `6fcfcd2`, slice A |
| **2** | M5-R2 architecture review | `m6-r2` | **none** (read-only) | frozen `6fcfcd2`, slice A |
| **2** | M5-R3 gate-amendment review | `m6-r3` | **none** (read-only) | slice B — the coordinator's own ruling |
| **2** | M5-R4 adversarial: the six-instance claim class | `m6-r4` | **none** (read-only) | slice A+B |
| **1** | B1 moving player position | `m6-b1` | `src/sim/progression/**`, `src/sim/ecs/**`, `src/sim/hash/store-construction.ts`, `src/sim/systems/registry.ts`, `src/sim/systems/movement-system.ts`, `tests/unit/movement/**` | **sole writer** of the player-position seam |
| **1** | B2 boss-encounter start path | `m6-b2` | `src/sim/spawn/**`, `src/sim/boss/**`, `src/sim/systems/spawn-system.ts`, `src/sim/hash/store-construction.ts` (Enemy row), `tests/unit/spawn/**` | depends on B1's store seam |
| **1** | B3 Survival termination | `m6-b3` | `src/sim/session/**`, `src/sim/systems/stage-system.ts`, `src/sim/progression/run-result.ts` (new), `src/sim/progression/index.ts` | depends on B1, B2 |
| **3** | Renderer, budget, bridge | `m6-render` | `src/render/**`, `src/ui/sim-bridge/**`, `src/services/assets/**`, `src/services/audio/**`, `tests/perf/**` | after job 1 lands |
| **—** | Adjudication, evidence, handoff | the M6 seat | `docs/plans/m6-evidence/**`, `docs/plans/M6-handoff.md`, `docs/design/**` (amendments) | the coordinator's own |

### 2.1 Serialization points — declared, each with its reason

1. **`src/sim/hash/store-construction.ts` is the collision point of B1 and B2.**
   B1 flips `Player`/`Transform` from `"owed"` to `"built"`; B2 flips `Enemy`. Both edit one
   register, and it is `satisfies Record<StoreName, StoreStatus>` — so a careless merge is a
   **compile error**, not a silent drift. **B2's task is created blocked on B1's** and B2 is told
   to rebase its one-line register edit onto B1's landed state rather than write it concurrently.

2. **`src/sim/systems/registry.ts` has one writer at a time.** B1, B2 and B3 each register a
   system. It is a small file and a three-writer file. **B1 owns it during job 1's first wave;
   B2 and B3 append to it strictly after B1 reports**, each recording the exact line it added.

3. **`src/sim/bootstrap.ts` and `src/sim/step.ts` are the M5-T6 precedent** (`m5-evidence/02`:
   *"`task-7` is the sole owner of `registry.ts` / `bootstrap.ts` / `step.ts` — one file, one
   writer"*). The same rule holds here.

4. **`docs/plans/m6-evidence/**` is shared, and the overlap is on a directory, not a file.** The
   M6 seat writes `0N-*` files; workers write nothing there.

5. **Job 3 does not start until job 1 lands.** `M6-KICKOFF.md` §0: *"a renderer built on a
   non-terminating run would be a lab, not a replay."* The renderer's first acceptance check —
   `renderStats().triangles > 0` on a run that reaches a terminal state — cannot be met before
   job 1.

---

## 3. The dependency graph (the board enforces the order; the prompt does not)

```
                    ┌─ m6-r1 (correctness, slice A) ─┐
  frozen 6fcfcd2 ───┼─ m6-r2 (architecture, slice A) ┼─► adjudication ─► fix round (fresh worker)
  (read-only,       ├─ m6-r3 (gate amendment, B)     │
   4 reviewers)     └─ m6-r4 (adversarial, A+B)      ┘
                                                       │
  JOB 2 runs FIRST and closes (every finding fixed or rejected in writing) ──┐
                                                       │                     │
  B1 (m6-b1) ─► B2 (m6-b2) ─► B3 (m6-b3) ─► terminal RunResult ──────────────┤
       │                                                                     │
       └──────────────► JOB 3: m6-render ─► M6 review round ─► M6 handoff ◄───┘
```

**Readiness never starts an owner.** Each wave is dispatched explicitly by the M6 seat as a slot
frees; a task created `blocked_by` an unfinished task stays pending until its blocker completes.

---

## 4. Mechanism actually used (stated up front)

Per `M6-KICKOFF.md` §4: **`spawn_teammate` to create, `team_task_create` to brief (with the write
scope on the task), `send_message` to steer, `wait_agent` to wait** — **not** `oc-dispatch` shell
polling.

**Job 2 is review, and review is read-only,** so its tasks carry **no write scope** and its
reviewers are **fresh sessions that did not author** M5 (`AGENTS.md` §2). The M5 seat is a
different session; none of the M6 reviewers is a fork of it, and none receives M5's rationale,
report or self-assessment. Each receives exactly three inputs: the artifact paths, the rule IDs,
and the acceptance criteria — plus the brief text `M6-KICKOFF.md` §4.1 inlines.

---

## 5. The counts — pending, and how they will be measured

The bar is M4's (`M6-KICKOFF.md` §4): **7 `spawn_teammate`, 19 `team_task_create`, 12
`wait_agent`, 8 reviewers against a frozen revision.**

| Measure | M4 (the bar) | M5 (measured) | **M6 (pending — measured at close)** |
|---|---|---|---|
| `spawn_teammate` | 7 | 5 — short by 2, cause reported | *pending* |
| `team_task_create` | 19 | 13 | *pending* |
| `wait_agent` | 12 | 8 | *pending* |
| reviewers against a **frozen revision** | 8 | **0** | *pending* |

### 5.1 Roster retirements (recorded, because the harness caps the roster at 8)

The harness enforces **at most 8 members**. The M4 bar measures **spawns**, not concurrent members,
so retiring a finished member preserves the count while freeing a slot. Retirements are recorded
here so the roster is auditable rather than silently trimmed:

| Retired | When | Why it was safe |
|---|---|---|
| `m6-r1`, `m6-r2`, `m6-r3`, `m6-r4` | after job 2 closed | All four reported against the frozen `6fcfcd2`; every finding is adjudicated in `04-M5-REVIEW-ADJUDICATION.md` and their reports are committed. Nothing is pending from them, and a reviewer cannot be re-used for a later revision without ceasing to be fresh (`AGENTS.md` §2). |

**This is a real constraint on the M4 bar and it is reported rather than worked around:** with a
8-member cap, a milestone that keeps every reviewer alive cannot also run its implementation waves.
The bar's *spawn* count is still fully attainable; the *concurrent* roster is not, and no milestone
at this cap could have held 8 live members plus the Lead.

**The measurement method, fixed before the numbers exist so it cannot be chosen to suit them:**
count real tool invocations from the harness session record
(`session_event_search { query: "spawn_teammate", event_types: ["tool/call"] }` and the same for
the other two tools), cross-checked against `list_agents` for the roster. **M5's finding stands:
`team_task_list` is not reproducible by the reader**, because the board is per-session state. The
number that matters here is nonetheless the one the reader **can** check — the reviewers, whose
findings are committed to disk with their frozen revision.

**M6's reviewer count is the number job 2 exists to move off zero.** If it falls short, the
shortfall and its cause are reported here; a padded count is a §6 violation.

---

## 6. What this file does not claim

It does not claim any task is complete, any reviewer has reported, or the gate is green. It is the
**serialization record** — who may write what, and in what order — committed **before** the first
writer starts, which is the only time such a record is worth anything (`AGENTS.md` §2).