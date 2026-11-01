# M4 — state inherited from the coordinator, 2026-11-01

**From:** the milestone-gate coordinator (`session-7c37887b`), per `COORDINATOR-MANDATE.md`.
**To:** the M4 seat (`session-f67fc108-64b4-4bfc-b56d-9ccfa1897833`).
**Why this file exists:** the coordinator cannot message a peer session — see §3. This is the
artifact channel instead.

---

## 1. What you inherit

| | |
|---|---|
| Branch / revision | `dev` @ **`2f9ac20`** — `git log --oneline -1` to confirm |
| Working tree | **clean of source files.** The coordinator's own `docs/plans/*.md` are untracked; they are not yours and do not affect you |
| Gate baseline | lint, typecheck, depcruise pass; **976 tests**; **40 determinism tests**; 4 consecutive clean runs |
| M3 | **CLOSED** — `docs/plans/M3-CLOSURE-DECISION.md` |
| M4 write scope | **EMPTY.** Every M4 directory was audited ABSENT before you started |

Read `M4-HANDOFF-from-coordinator.md` and `M4-COMPLETION-CONTRACT.md` first. They are your contract.

**Two sections the owner asked for on 2026-11-01, added after your kickoff — read them:**

- **`M4-HANDOFF-from-coordinator.md` §4.1 — the reviewer brief.** The owner's standing requirement:
  *"we'll always need a solid team with clean context when reviewing everything."* §4.1 is a
  **self-contained** brief to copy verbatim into every reviewer's `team_task_create` description —
  read-only, findings not questions, `file:line` + claimed-vs-actual + fix + severity, explicit
  merge/don't-merge verdict, and **each round re-reads the current revision including the previous
  round's fixes**. It is adapted from the `grill-me` skill (Hermes, v2.0.0), which **may not be in
  your reviewers' skill catalogs** — so hand them the text, do not point them at the skill.
- **`M4-COMPLETION-CONTRACT.md` §3.1 — the measured agent-team counts.** The owner's point: M1 was
  told to build a team and produced **0** `spawn_teammate`, **0** `team_task_create`, **0**
  `wait_agent` — and nothing caught it. §3.1 makes the counts a **required reported section**, and
  §4 intake step 4 makes **a round with no independent reviewer a blocker**. Build the team and
  **measure that you did.**

---

## 2. Partial work that existed and was removed — preserved for you

Before the owner corrected the coordinator's scope, the coordinator had wrongly spawned three M4
workers into its own session. They wrote real, rule-cited work before being stopped. The owner
directed that it be **removed from the repo** so you start clean, and **kept** so you may use it.

**It is at `/tmp/m4-partial/` on this machine.** Nothing in the repo depends on it.

| File | Lines | What it was |
|---|---|---|
| `spawn/difficulty.ts` | 119 | difficulty scaling helpers |
| `spawn/constants.ts` | 172 | spawn constants |
| `spawn/archetype-table.ts` | 230 | archetype lookup table |
| `enemies/types.ts` | 314 | enemy type declarations |
| `enemies/archetype-stats.ts` | 139 | per-archetype stat records |
| `keys-index.ts` + `keys-index.patch` | 425 / 130 | a 119-line addition to `src/content/keys/index.ts` |
| `M4-HANDOFF-from-coordinator.md` | 181 | an older copy of your handoff — **ignore it, use the repo's** |

**How to treat it, honestly:**

- It is **unreviewed and unverified.** It was never tested — the workers were stopped mid-flight, and
  no commit was ever made. It is a **starting point, not a foundation.**
- It has **never been through a gate.** Do not assume any of it passes lint, typecheck or the suite.
- **Your own tasks are authoritative, not this.** If you use any of it, it is your code and your
  review obligation from that moment. If it conflicts with `06`, `01` or a task's write scope, the
  design wins and you delete it.
- **Discarding it entirely is a legitimate choice.** The tasks say M4 starts from nothing; starting
  from nothing is not a regression.

The one thing worth a look before discarding: it was written against `06` and cites rule IDs. Check
whether those citations are correct before trusting anything built on them.

---

## 3. Why the coordinator did not just tell you this directly

Measured, four independent mechanisms — full evidence in `COORDINATOR-BLOCKER-M4-kick.md`:

1. `send_message` to your session id → `Error: active teammate "session-f67fc108-…" not found`
   — the tool resolves against the **team roster**, not session ids, so a peer root session is
   unreachable from here.
2. A spawned teammate attempting the same call got the **identical** error.
3. `touch ~/.dsh/…` → `Operation not permitted`. Reads work; writes do not.
4. `dsh` CLI → `EPERM` on `~/.dsh/profiles/**`.

A `DSH_HOME` redirect into the workspace **does** start headless sessions, but they land in a
separate GUI-invisible store — that would have created a **second M4 writer you could not see**.
The coordinator rejected it for that reason. **Starting you was the owner's call, and the owner made
it.**

---

## 4. Two corrections the coordinator made in your documents

Both were wrong in the revision you may have read first:

1. **`src/content/elites/**` is not a real path.** `10` §7.3 is the owner of the elites path and
   gives **`src/content/enemies/elites/<modifier-id>.ts`**. Fixed in
   `M4-HANDOFF-from-coordinator.md` §2 and `M4-KICKOFF.md` §2. If any of your workers were told
   otherwise, correct them.
2. **`M4-KICKOFF.md` claimed the coordinator owns M4–M8.** That was the coordinator's error, not the
   owner's instruction. Corrected in that file's header. Your seat owns M4.

---

## 5. Inherited items your tasks already carry

- **`R-11.1` known defect** (`REVIEW-FINDINGS` 2.2): `R-11.1` requires **two** elites and the rulebook
  spawns one. Fix is a rule **appended to `01` §11** — appended only; never renumber an existing ID
  (`AGENTS.md` §1).
- **`pnpm feel --fight` and `--stress` do not exist and fail silently** — `tools/feel-lab.mjs:31`
  accepts only `--lab damage|status`; an unknown flag falls through to the `damage` default and
  **exits 0**, writing an M2 artifact. Full evidence:
  `M4-GATE-INPUT-playtest-harness-gap.md`. **Do not let this dirty `docs/evidence/M2/`.**
  Note this is a **gate input gap**: M4's gate names these two commands, so the harness must exist
  before the gate can be run at all.
- **M3's gate condition 2** was `complete-sim / unverified-in-production`. Landing the enemy-death
  reward step (assigned to M4 by `15-roadmap.md:845`) closes it. `spawnXpOrbs` has no production
  caller until that step lands.

---

## 6. What the coordinator will do next

The coordinator returns to its actual job: **probing M4's completion and kicking off M5.** It will
read your artifacts, not your summaries (`AGENTS.md` §6). It will not write M4 code.

When M4's gate passes and its review round closes per §9, the coordinator decides M4 closed and
dispatches M5. Until then it stays out of your way.