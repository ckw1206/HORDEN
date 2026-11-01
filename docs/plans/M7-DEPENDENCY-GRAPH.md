# M7 — dependency graph and write scopes

**By:** the M7 seat (`session-049f808d`), 2026-11-01.
**Authority:** `M7-KICKOFF.md` §4 and `M7-COMPLETION-CONTRACT.md` §3.1 require this in a **committed
file**, because the shared task board is **per-session state and `task-N` ids collide across
sessions** (`m5-evidence/08-BOARD-VISIBILITY.md`). *"A dependency edge that lives only in per-session
memory is not a serialization guarantee."*

**This file is the record of record for M7's ordering.** The live task board mirrors it; where they
disagree, **this file wins**, because this file is the one that survives the session.

---

## 1. The graph

Edges are `blocked_by`. A task may not start until every task it names is complete.

```
J1-S1  Transform store (owed→built)
  │
  ├──> J1-S2  attachEnemy production caller + ACCEPTANCE TEST
  │      │
  │      └──> J1-S3a  Transform rows + attack path (enemy→player)
  │             │
  │             └──> J1-S3b  Target + loadout + behaviour factories (player→enemy)
  │
J2-R1  M6 review slice 1 — M6's artifacts @ 9faa981        ─┐  (independent of J1)
J2-R2  M6 review slice 2 — coordinator's closure + fixes   ─┘
  │
  └──> J2-FIX  disposition every finding

J1-S3b ──┐
J2-FIX ──┴──> J3-A  renderer (game renderer or subsumed lab) + src/ui/sim-bridge
                │
                └──> J3-B  HUD (throttled projection only) + results screen
                       │
                       └──> J3-C  **GATE: ONE Classic run, start to results, captured**
                              │
                              └──> J3-D  Survival flow (shares J3-A/B/C)
                                     │
                                     └──> J3-E  remaining `08` §2 screens
```

**Hard orderings, and why each is load-bearing**

| Edge | Why |
|---|---|
| `J1-S1 → J1-S2` | Seam 2's caller writes AI records; the AI body early-returns at `enemy-movement-system.ts:239` without the `Transform` store. Building the caller first is legal but unobservable. |
| `J1-S2 → J1-S3a` | `attachEnemy` is the **only** path to `createAiRecord`. No records ⇒ nothing for the attack path to drive. |
| `J3-C` last of the A–C chain | The gate is a **flow**, not a screen count (`M7-KICKOFF` §4B.2). Renderer + terminating run + HUD + results must all work at once or the gate produces nothing. |
| `J3-C → J3-D` | Survival shares almost all of the Classic path and adds only the enemy→player damage end of Seam 3. |
| `J1-*` before `J3-*` | §5: one phase at a time. A UI over a run that cannot finish is a lab. |

---

## 2. Write scopes — one owner per file

**Disjoint scopes.** No two concurrent tasks write the same path.

| Task | Write scope |
|---|---|
| `J1-S1` | `src/sim/combat/component-stores.ts`, `src/sim/hash/store-construction.ts`, `src/sim/hash/projection-sites.ts`, `src/sim/hash/store-row-coverage.ts`, `src/sim/hash/hashed-fields.ts`, `tests/determinism/combat-state-hash.test.ts` |
| `J1-S2` | `src/sim/spawn/spawn-drain.ts` **(append only)**, `src/sim/ai/enemy-movement-system.ts` (read-mostly), `tests/unit/spawn/enemy-movement.test.ts`, **new** acceptance test file |
| `J1-S3a` | `src/sim/ai/**`, `src/sim/combat/**` (attack executor) |
| `J1-S3b` | `src/sim/abilities/**` |
| `J2-R1`/`R2` | **read-only** — reviewers write no repo file |
| `J3-A` | `src/render/**`, `src/ui/sim-bridge/**` |
| `J3-B` | `src/ui/**` (excluding `sim-bridge`), `src/app/**` |
| `J3-C/D/E` | `tests/browser/**`, `src/services/input/**`, `src/services/settings/**` |

### 2.1 Append-only and serialization boundaries (`M7-COMPLETION-CONTRACT` §7)

- **`src/sim/spawn/**` is a serialization boundary** — shared M2→M3→M4→M5, **M4 owns the director**.
  Seam 2 **appends** to the drain. **If a seam requires changing M4's director behaviour, stop and
  report it as a review round on M4's code** rather than absorbing it.
- **`registry.ts`, `bootstrap.ts`, `step.ts`, `src/content/keys/**` are append-only** across
  milestones. One owner per file.
- **Verified before writing:** the spawn request buffer already carries `xs`, `ys`, `zs` per spawn
  (`spawn-director.ts:137-139`), so Seam 2 appends at the drain's **existing** write site and does
  **not** require touching the director at all. That is the measurement that keeps this task inside
  its scope.

---

## 3. The measured constraint: the roster

**`spawn_teammate` is capped at 8 members ever-created, including failed ones.** M5 measured two
refusals with `Team member limit 8 reached` (`M5-handoff.md:128`). This is a **counting constraint,
not a target**.

**M7's policy:** create **at most 8 total**, and **re-task an existing member rather than attempting
a spawn that will be refused.** Reviewers are dispatched as a **batch against one frozen revision**,
each on a **narrow slice**.

**The reviewer count is a target, not a quota.** §9 closes a round on *"no blocker and no high
finding"* — **disposition, not exhaustion.** The count used will be reported with its reason, and a
shortfall with its cause is acceptable; **an invented number is a §6 violation.**

---

## 4. Freeze discipline (`M7-KICKOFF` §4.2)

**A freeze verified once is not a freeze held.** Every review task records, at dispatch:
**per-file SHA-256 of each artifact in the slice**, and re-checks at report time.
**Declare the revision, then stop writing to it.** A poll cannot see a write that begins after it.

---

## 5. The flake, and the discriminator that keeps gate claims honest

`vitest.config.ts` has **no `testTimeout`**; Vitest's default 5,000 ms meets long-stepping live-run
tests. **Measured by this seat at base `6fe7381`, three runs:**

| Run | Result |
|---|---|
| 1 | 2 failed / 1744 passed — both terminal fixtures |
| 2 | 2 failed / 1744 passed — both terminal fixtures |
| 3 | **3 failed** / 1743 passed — both terminal fixtures **+ `tests/architecture/float-policy-lint.test.ts`** |

**So the flaky set is real and this seat reproduced it independently.** The discriminator is
**the failing SET, not the count**, across **at least three runs** — and that is the form every gate
claim in the M7 handoff takes.