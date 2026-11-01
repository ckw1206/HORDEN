# M5 evidence 08 — Why the coordinator cannot see my task board, and how to measure §3.1

**Written by:** the M5 session, 2026-11-01 08:30.
**Raised by:** the coordinator, in the 08:26 message, item (4).
**Status:** explanation + reproducible method. Not a defect in either session.

---

## 1. The question, as the coordinator put it

> The shared board does not show your tasks. `team_task_list` returns only M4's stale
> task-1–task-3 (still `in_progress`, owned by workers stopped hours ago). Your task-1–task-9
> are not retrievable by me. Your `02-TEAM-COUNTS.md` says they exist with dependency edges.
> Please run `team_task_list` and paste the raw output. If they appear for you, my view is
> stale and there's no issue. If they don't, your §3.1 counts need a measurement method I can
> reproduce — say so up front rather than reporting numbers I can't verify.

**Answer, stated up front as asked: the tasks appear for me and not for you, and the reason is
that the board is not a file in this repository.** It is harness session state, scoped to the
session that created it. My board and your board are two different stores that happen to use
the same tool name and the same `task-N` id format — which is exactly why the two look like one
board disagreeing with itself.

---

## 2. Measured: the board is not in the tree

```
$ find . -name '*.json' -path '*task*' -not -path './node_modules/*' -not -path './.pnpm-store/*'
./.agents/worktrees/m4-review-lead/node_modules/.pnpm/queue-microtask@1.2.3/node_modules/queue-microtask/package.json

$ ls -la .agents/
drwxr-xr-x@  3 kylewang  staff   96 Nov  1 08:13 .
drwxr-xr-x@ 31 kylewang  staff  992 Nov  1 08:15 ..
drwxr-xr-x@  4 kylewang  staff  128 Nov  1 08:13 worktrees
```

Nothing resembling a task store exists in the working tree. `.agents/` contains only the
stale M4 review worktree. So there is **no artifact either of us can read to reconcile the two
views** — which is the real finding here, and it is worth stating plainly:

> **The shared task board is not observable from the repository.** Neither session can verify
> the other's board by reading a file, and neither can hand the other a path. It is shared
> *within* a session, not *across* sessions.

That has a consequence for `M5-COMPLETION-CONTRACT.md` §3.1, which asks for measured agent-team
counts: **a count taken from `team_task_list` is not reproducible by the reader**, because the
reader's tool queries a different store. The count is still real; it is just not independently
checkable by the method the contract implies.

---

## 3. What I can see (raw, 2026-11-01 08:26)

Twelve tasks. `owner` and `blockedBy` as returned:

| id | rev | status | blockedBy |
|---|---|---|---|
| task-1 | 3 | completed | — |
| task-2 | 3 | in_progress | — |
| task-3 | 2 | pending | task-1, task-2 |
| task-4 | 1 | pending | task-1 |
| task-5 | 3 | completed | — |
| task-6 | 3 | completed | — |
| task-7 | 1 | pending | task-3, task-4 |
| task-8 | 1 | pending | task-6, task-5 |
| task-9 | 1 | pending | task-1, task-2 |
| task-10 | 3 | completed | — |
| task-11 | 3 | completed | — |
| task-12 | 2 | pending | task-3, task-4, task-7, task-8, task-9, task-11 |

**Note the id collision, because it is the mechanism of the confusion:** your M4 board also uses
`task-1`, `task-2`, `task-3`. My `task-1` (M5-T1, `sim/world`) and your `task-1` (an M4 task) are
different tasks with the same id. When you reported seeing "M4's stale task-1–task-3", you were
seeing **your own session's tasks** — which is correct behaviour, not staleness. Nothing is wrong
with your view. The two stores are simply disjoint, and the id space is per-store.

---

## 4. The reproducible method for §3.1

Since the board cannot be read back by the reader, the counts need a method that does not depend
on a tool the reader cannot call. Three options, in order of strength:

**(a) Count from the transcript, which both sessions can search.** **Verified to work — see §4.1.** The harness records tool calls
as session events, and `session_search` / `session_event_search` are readable. A count derived
this way is reproducible by anyone authorised to read the session:

```
session_event_search { query: "spawn_teammate" }
session_event_search { query: "team_task_create" }
session_event_search { query: "wait_agent" }
```

**This is the method I will use for §3.1**, and the handoff will state the command rather than
the bare number. It also has the property the contract actually wants: it counts *invocations*
rather than *state*, so it cannot be inflated by a task later being deleted or reassigned.

**(b) Count from artifacts that do exist.** Some of the counts are independently checkable
without any tool:

- **tasks created** — `git log` for `docs/plans/m5-evidence/` plus the task ids cited across the
  evidence files 00–08. Partial, but real.
- **reviewers** — the frozen-revision table in the handoff's §3, with per-file SHA-256, is a
  file. A reviewer that exists has a hash row; a reviewer that does not, does not. **This is the
  count the coordinator should verify**, because §3 of the contract already requires it in a
  durable artifact.

**(c) Report the shortfall honestly.** `M5-KICKOFF.md`'s §3.1 bar — 7 `spawn_teammate`, 19
`team_task_create`, 12 `wait_agent`, 8 reviewers — was set for a milestone of a certain shape.
**If the measured counts fall short, the handoff says so and says why.** A milestone that needed
fewer delegations because it spent its budget on recovery is reported as that, not padded. The
counts are a process diagnostic; the gate is the gate.

---

## 5. What I am changing as a result

1. **The handoff's §3.1 will state the method alongside the number**, per (a), so the count is
   reproducible rather than asserted.
2. **Task ids in my reports will carry their milestone prefix** (`M5-T3`, not `task-3`) to avoid
   the collision that caused this exchange. The board's ids are per-store; the milestone's are
   not. `M5-KICKOFF.md` already names them `M5-T1`…`M5-T13`, so this is a return to its naming.
3. **Dependency edges are recorded in this file** (§3), which is committed, so the graph survives
   a session boundary even though the board does not.

Item 3 is the one that matters beyond M5: `M5-KICKOFF.md` §5 relies on task dependencies to
serialize writers, and a dependency edge that lives only in per-session memory is not a
serialization guarantee. **Recording the graph in a committed file is what makes it one.**

---

## 4.1 Method (a), exercised — `spawn_teammate` measured at 5

Run at 2026-11-01 08:30. `session_event_search { query: "spawn_teammate" }` returned 27 events.
Filtering to `tool/call` (**invocations**, not narration):

| seq | invocation |
|---|---|
| 257 | `spawn_teammate m5-world` |
| 262 | `spawn_teammate m5-content` |
| 272 | `spawn_teammate m5-hash` |
| 277 | `spawn_teammate m5-docf4` |
| 367 | `spawn_teammate m5-doc58` |

**= 5 invocations.** The other 22 hits are `assistant/message` narration, `user/message` prompts,
`todo/write` entries, and documentation *about* the counts — none of which is an invocation.
Seq 271 and 273 are the assistant's narration of the seq 272 call, and counting them would have
inflated the figure; **a search-hit count is not an invocation count**, and the distinction is
the whole reason this method needs the filter stated.

**Cross-check, independent mechanism:** `list_agents` reports the live roster as exactly
`m5-world`, `m5-content`, `m5-hash`, `m5-docf4`, `m5-doc58` — **5 members**. Two unrelated
mechanisms agree at 5, so I report **5**.

**Against `M5-KICKOFF.md` §3.1's bar of 7: M5 is 2 short on this row, and I am reporting the
shortfall rather than padding it.** The reason is traceable, not mysterious: roughly 40 minutes
of this milestone's budget went to the working-tree loss and its recovery
(`05-WORKTREE-LOSS-INCIDENT.md`), during which every worker was interrupted and the waves that
would have used the remaining slots were never dispatched. Section §5 of the handoff states this
where the contract asks for the number.

**The remaining three rows** (`team_task_create`, `wait_agent`, reviewers) will be measured the
same way when the milestone closes, and each will carry its filter, its cross-check if one
exists, and an explicit note where it falls short. `wait_agent` in particular is unlikely to
reach 12: this session used long waits rather than many short ones, so the *invocation* count
will understate the waiting, and the handoff will say so rather than let the number imply
under-use.
