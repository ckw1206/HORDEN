# M7.5 — dependency graph and write scopes (committed)

**Why this file exists.** `M7.5-KICKOFF.md` §4: *"the shared task board is NOT a repository file. It
is per-session state and `task-N` ids collide across sessions."* The kickoff's requirement is
explicit — **record your dependency graph and write scopes in a committed file**, because *"a
dependency edge that lives only in per-session memory is not a serialization guarantee."*

**Base revision:** `a6dc76b05a3ac0b685c565456768693ea913920b` (branch `dev`, tree clean at dispatch).
**Frozen:** the docs below are read-only for the milestone's duration. No writer is authorised
outside its named scope.

## The jobs, and why they are independent

| Job | Owner | Gate | Blocked by |
|---|---|---|---|
| Job 1 — a run reaches a terminal `RunResult` | W1 | G1 | — |
| Job 2 — the class guard, both directions, boundary stated | W2 | G2 | — |
| Job 3 — `sim.hotPathAllocs` real or deleted | W3 | G3 | — (see interface note) |
| G4 — enumeration coverage stated and defended | W2 (the count) + lead (adjudication) | G4 | — |

**The three jobs touch disjoint file sets, by design** — this is what makes them parallel rather
than sequenced. The one real coupling is named below rather than discovered later.

## Write scopes (advisory — overlap is a warning, not a lock)

| Worker | Scope | Notes |
|---|---|---|
| **W1** | `src/sim/spawn/**`, `src/sim/systems/**`, `src/sim/stage/**`, `src/sim/progression/**`, `tests/headless/**` | Job 1. Owns the terminal fixtures. |
| **W2** | `tests/unit/**` (new guard), `src/sim/ecs/**`, `src/sim/combat/**`, `src/sim/abilities/**` | Job 2. Owns the instrument. |
| **W3** | `src/core/perf/**`, `tests/architecture/**`, `tests/unit/spawn/stress-scene*.ts`, `tests/unit/core/perf-counters.test.ts` | Job 3. |
| **lead** | `docs/evidence/M7.5/**`, `docs/plans/M7.5-handoff.md`, `docs/design/**` (amendments only) | Adjudication and the final handoff. |

**No two workers share a file.** `src/sim/systems/targeting-system.ts` was deliberately left out of
W2's scope despite carrying the M2 carry, because W1 owns `src/sim/systems/**` — the carry is
recorded, not fixed, by either.

## The one coupling, named

**`src/core/perf/perf-counters.ts` is imported by sim code.** W3 owns that file; W1 and W2 both
import it transitively. If W3 changes its shape, W1's and W2's narrow test runs can break for a
reason unrelated to their change — which is precisely hazard 5 (*"machine-load timeouts read as
regressions"*) with a second cause. **The rule: W3 announces any interface change to the coordinator
before writing it, and the coordinator serializes.** W3 is instructed to prefer an additive or
clearly contained change.

## Serialization rules

1. **One writer per file at a time.** A worker that needs a file outside its scope stops and
   reports the interface it needs; the coordinator either widens the scope explicitly or does the
   work itself.
2. **No full-suite runs while any worker is in flight.** Narrow runs only:
   `pnpm exec vitest run <path>`. `AGENTS.md` §10's warning about `pnpm run test -- <path>`
   bypassing the script filter applies.
3. **A count carries its command and its revision.** A number without both is a memory, not
   evidence (G4).
4. **A worker's report is a self-report.** Every artifact is read back from disk by the coordinator
   before it is believed.
5. **Reviewers are fresh** — never a fork of the author, never a session that has seen the author's
   rationale. Exactly three inputs: the artifact, the rule IDs, the acceptance criteria.

## The roster (cap: 8 members ever-created, including failed)

| # | Member | Role |
|---|---|---|
| 1 | `lead` | coordinator |
| 2 | `w1-job1-terminal-run` | author, Job 1 |
| 3 | `w2-job2-class-guard` | author, Job 2 |
| 4 | `w3-job3-hotpathallocs` | author, Job 3 |
| 5–? | reviewers, spawned fresh per round | reviewers |

**Measured counts are reported in the handoff (§3.1 of the completion contract): `spawn_teammate`
calls, roster size at peak, `team_task_create` calls, reviewers dispatched, `wait_agent` calls.**
Count the roster, not the spawn calls — M6 recorded a "shortfall" against a bar the cap made
unreachable, and that is not to be repeated.

## Inherited, not this milestone's to close

| Item | Owner | Note |
|---|---|---|
| `fix_creature` loadout / fixture mismatch | **owner** | `classic-run.test.ts:190,275,316`; `M7-handoff.md` §5.2. Raised, not resolved. |
| Enemy spawning — M7.5 or the cold M4 seat? | **owner** | `M4 = session-f67fc108`. |
| **O-1: the `essence` effect member** | **owner** | `docs/design/11-content-schemas.md` §5.4 (`11:566`). **Escalated, not decided** — kickoff §6. |
| The M7 closure decision (`PARTIAL`) | **owner** | M7.5 does not close M7. |
| `ed930c7` unreviewed | **owner** | Recorded, not re-litigated. |