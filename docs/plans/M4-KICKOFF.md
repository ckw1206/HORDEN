# M4 — kickoff under the M4 seat

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01.
**Authority:** the owner **corrected** an earlier revision of this document, which recorded that the
coordinator had taken ownership of M4–M8. That was wrong. The owner's mandate stands unchanged:
**the coordinator probes milestone completion and kicks off the next milestone; it does not own a
milestone.** M4 belongs to the **M4 placeholder seat** (`session-f67fc108-64b4-4bfc-b56d-9ccfa1897833`),
which the owner started on 2026-11-01. Everything below is M4's, not the coordinator's.

**Baseline:** `dev` @ `2f9ac20`. Gate green: lint, typecheck, depcruise pass; **976 tests**;
**40 determinism tests**. Run 4× consecutively, clean each time.

**One scope path was wrong in an earlier revision** — `src/content/elites/**`. It does not exist in
`10`. The path is `src/content/enemies/elites/<modifier-id>.ts` per `10` §7.3. See
`M4-HANDOFF-from-coordinator.md` §2.

---

## 1. What landed first

`oc/task-58` (M0.5-7) **merged**: 3 commits, `tests/architecture/**` only, +177/-37. It serialises the
two architecture planters on a cross-process lock, fixing the flaky negative control.

**Verified by measurement, not by the report:** the suite previously failed 1-in-5 runs; after the
merge it passed **4 consecutive runs** at 976 tests. T58's status was `DONE` on an unmerged branch —
merging it was the only way to make that claim real.

---

## 2. M4's contract (`15-roadmap.md` §M4)

**Goal.** *"The spawn director respects every cap under load, and enemy behaviour is data-driven."*

**Deliverables.** The five basic archetypes; behaviour-module registry; steering; the spawn director
with budget arithmetic; elites; the Guardian and final-boss FSMs.

**Write scope.** `src/sim/spawn/**`, `src/sim/ai/**`, `src/sim/boss/**`,
`src/sim/combat/drops.ts`, `src/content/enemies/**` (incl. `content/enemies/elites/**` per `10` §7.3),
`src/content/keys/**`, `tests/unit/spawn/**`.

**Exit gate.** The stress scene (`13` §10) holds `MAX_ENEMIES_ALIVE` and `POOL_ENEMY_CAPACITY` without
allocation in the hot path; boss phase transitions step deterministically; **measured numbers pasted,
never estimated**.

**Known defect to close here.** `REVIEW-FINDINGS` 2.2 — `R-11.1` requires two elites and the rulebook
spawns one. Add the second selection path as a rule **appended to `01` §11**.

**Non-goals.** No bosses beyond the MVP two. No pathfinding (`06` forbids it).

**Audited:** every M4 write-scope directory is currently **ABSENT** — `src/sim/spawn`, `src/sim/ai`,
`src/content/enemies`, `src/content/enemies/elites`, `src/sim/boss`. M4 starts from nothing.

---

## 3. Two inherited items M4 must also handle

1. **`pnpm feel --fight` / `--stress` do not exist** and fail **silently** — `tools/feel-lab.mjs` only
   parses `--lab damage|status`, so any other flag falls through to the `damage` default and **exits 0**
   while writing an **M2** artifact. `15` §11.5 names these commands as M4's R4 evidence.
   Full evidence: `M4-GATE-INPUT-playtest-harness-gap.md`.
2. **M3's gate condition 2** (`complete-sim / unverified-in-production`) — `startRunLoadout` has no
   production caller and nothing spawns XP orbs; **the enemy-death reward step is M4's**, per
   `15-roadmap.md:845`. Landing it closes M3's condition 2, and M4's status doc should say so.

---

## 4. How M4 runs

Per `18-milestone-review.md` §3.2 and `AGENTS.md` §2, with the owner's cap lifted:

| Stage | Mechanism |
|---|---|
| Plan + brief | `team_task_create` with write scope recorded **before** work starts |
| Implement | `spawn_teammate` workers, **one write scope each**, disjoint |
| Review | **Fresh** `spawn_teammate` reviewers that did not author — never a fork |
| Wait | `wait_agent` — **not** `oc-dispatch` shell polling |
| Decide | Coordinator probes the gate independently, then closes or reopens |

**Rules that bind this milestone:**
- One artifact, one writer. **V5:** a fix that changes source must be reviewed.
- Evidence over claims — a worker's report is a self-report (§6).
- Test both directions; vary axes against each other.
- A review round ends when a round produces **no blocker and no high finding** (§9).
