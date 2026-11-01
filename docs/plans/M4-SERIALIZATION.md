# M4 — shared-file serialization (write-scope collisions)

**Owner:** the M4 seat. **Date:** 2026-11-01.
**Why:** `AGENTS.md` §2 — *"One change is authored once and reviewed once"* — and write-scope overlap is
**advisory, not a lock** in this harness. Three M4 tasks collide on two shared files. This file records the
**serialization order** so the collision is resolved by design, not by luck.

---

## The collisions

| Shared file | Tasks that must write it |
|---|---|
| `src/sim/systems/registry.ts` | **task-4** (registers `EnemyAISystem`), **task-5** (registers `BossSystem`), **task-6** (registers the reward step) |
| `tests/unit/spawn/**` | task-2, task-3, task-4, task-6, task-7 — the M4 unit-test home per `15` §5 M4 |
| `src/sim/spawn/**` | **task-3** alone (task-2 must NOT hard-code weights there — see `M4-ARCHIVE-AUDIT.md` C-2) |
| `tests/determinism/**` | task-5, task-6, task-7 |

---

## The rule

**1. `src/sim/systems/registry.ts` is serialized — one writer at a time.**

It is a **single small table** (`REGISTRY_DEFS`, ~10 entries) that every M4 system must append to. Two
concurrent writers would silently clobber each other's line, and the clobber is invisible: both changes
typecheck and the losing system simply never runs.

**Serialization order, by dependency:**
1. **task-4** (`EnemyAISystem`) — first, because it also owns `src/sim/ai/**` and is a prerequisite of the
   director behaving.
2. **task-5** (`BossSystem`).
3. **task-6** (reward step).

Each writer's change is **one added import + one array entry**, and each must **read the file back and
re-verify the other systems' entries are still present** before reporting done. A writer that removes or
reorders another worker's entry has broken the milestone silently — the absence is not a type error.

**Collision protocol:** a worker that needs this file **messages `lead` first** and waits for the go-ahead.
`lead` tracks who holds it. This is stated in each task's description.

**2. `tests/unit/spawn/**` is partitioned by filename, not serialized.**

Parallel test authors are fine because each writes **its own new files** and no two edit the same test file.
If two tasks need the same *fixture*, the second imports the first's — it does not re-declare it. A duplicated
fixture is a second declaration site for the same thing, which is the `AGENTS.md` §1 failure this project
keeps catching.

**3. `tests/determinism/**` is effectively serialized too, for the same reason as `registry.ts`** — but only
if two tasks edit the *same* determinism file. New files are fine; the golden tape and any shared harness are
not. task-5 (boss FSM determinism) is the primary owner; task-6/task-7 add **new** files or extend their own.

---

## `src/content/balance/**` — single writer (task-3)

**`M4-SERIALIZATION.md` update, 2026-11-01.** `src/content/balance/` is created by **task-3** and is
**task-3's alone**. It holds two things, both balance content per `10:1277`'s R12 row:

| File | Declares | Cite |
|---|---|---|
| `spawn-weights.ts` | the R-11.16 weight table | `10:1277` names this file the **owner**; `sim/spawn/archetype-table.ts` is the consumer |
| `caps.ts` | `MAX_ENEMIES_ALIVE`, `POOL_ENEMY_CAPACITY` | `R-11.14`, `R-18.4` |

**Why `caps.ts` is a legitimate single declaration site and not a restatement.** `AGENTS.md` §1 forbids
**two** sites for one value; it does not require the first site to pre-exist. `R-11.14`'s caps have no
declaration site in `src/` today (verified: the identifiers appear only in the rulebook). They must live
somewhere the moment a consumer needs them, and **`content` is the correct layer** — a cap is a balance
number, not sim logic, which keeps `sim` free of content data (`AGENTS.md` §3) — the same rule the archived
draft violated with the weights *while having numerically correct values*.

**Constants are named exactly as the rulebook names them, with the `R-*` ID in the doc comment**, so a reader
can diff the value against `01` in one step.

---

## Tool semantics: `edit` does not set dependencies

**Measured the hard way, 2026-11-01 — recorded because it cost a worker two rounds of idling.**

`team_task_update(action:"edit")` replaces **`subject` / `description` / `write_scopes`** only. Its schema has
**no `blocked_by` field.** Dependencies are settable **only** via `action:"set_dependencies"`, which takes the
**complete** blocker list plus `expected_revision`.

**Consequence:** an `edit` that removes a dependency *from the description text* changes nothing about the
actual gate. The task stays unclaimable while its prose says otherwise — a silent divergence between the
document and the gate, which is the same failure class as a doc that does not describe reality.

**The correct call:**
```
team_task_get({ task_id })                                  // read the LIVE revision
team_task_update({ task_id, expected_revision, action: "set_dependencies", blocked_by: [] })
```
**A successful dependency edit advances the revision.** If the revision did not move, nothing was written —
that inference is what let the blocked worker diagnose this without coordinator access.

---

## Branded ids: cast at the declaration site (house convention)

**Measured and resolved 2026-11-01.** `EnemyDefId` (`src/core/ids/index.ts:18`) and `EliteModifierId`
(`src/content/keys/index.ts`) are **branded** strings:

```ts
export type EnemyDefId = string & { readonly __brand: "EnemyDefId" };
```

A bare `"basic_crawler"` literal or a plain `string` variable **does not satisfy a brand** — this produced
real `TS2322` errors in `content/balance/spawn-weights.ts` and both elite records.

**The committed house pattern is an explicit cast at the declaration site:**

```
src/content/abilities/verdant-maw.ts:63            summonEnemyDefId: "thorn_guardian" as EnemyDefId,
src/content/upgrades/new-abilities.ts:25           abilityId: "flame_nova" as AbilityDefId,
src/content/evolutions/evo-inferno-maelstrom.ts:24 outputAbilityDefId: "inferno_maelstrom" as AbilityDefId,
```

**Rules for M4 workers:**
1. **Cast at the use site.** Do not invent a helper; the brand exists to force one explicit acknowledgement
   where a raw string becomes an id.
2. **Never un-brand a type, and never widen a union, to make an assignment compile.** `EliteModifierId` is
   branded **deliberately**: `06` §6.2's pool has no authored members at M4, and a memberless plain union
   would silently accept any string and hide a typo. Widening it is `06` §6.2's call, not a worker's.
3. A branded id is why `as` is correct here and not a smell — it is the same discipline as citing a rule ID
   instead of restating a number.

---

## Coordinator errors caught by workers (recorded, not hidden)

Five this session. Each was caught because a worker **refused to guess**: four by declining to execute an
instruction that had become wrong, one by declining to make a tree match a stale description.

| # | Error | Caught by | Consequence avoided |
|---|---|---|---|
| 1 | `task-1` authored from a **stale measurement** — it described partial M4 files already removed from the repo and archived to `/tmp/m4-partial/`; also asserted "178 modules" when the truth was 173. | `fix-partial-green` | ~1400 lines of unreviewed code written into a clean tree to "fix" a defect that existed only in an archive. |
| 2 | `task-2`'s spec **instructed declaring `EnemyTier` in `content/keys`** — a duplicate of the committed L0 union at `src/core/content-enums/index.ts:23`. | archive audit (citation review) | A second `EnemyTier` declaration site — the exact `AGENTS.md` §1 defect. Spec corrected **before** any worker claimed it. |
| 3 | An **`edit` action used to remove a dependency** — `edit` has no `blocked_by` field, so the gate never changed while the prose said it had. Cost the worker two rounds of idling. | `m4-spawn` | Working around a gate instead of reporting it; also surfaced the tool semantics now recorded above. |
| 4 | Approved creating `src/sim/ai/behaviour-contract.ts` — which would have **created the second declaration site it was meant to prevent**, since `behaviours/behaviour.ts` already was the single site. | `m4-ai` | A duplicate `BehaviourInput`/`BehaviourIntent`/`BehaviourFactory`, and forcing another worker to delete working code. |
| 5 | Dispatch said "the queue is unblocked" when only task-2's *critical-path* files had landed, not task-2 itself — conflating "the ground exists" with "the dependency is done". | `m4-spawn` | Proceeding on a half-built dependency. |

**The pattern is the point.** In every case the worker's refusal to proceed was cheaper than compliance
would have been, and in three of the five the coordinator's instruction was actively wrong rather than merely
imprecise. This is `AGENTS.md` §6's *"a worker's report is a self-report, not evidence"* applied **in the
other direction**: a coordinator's dispatch is a **claim**, and it is the worker who has the measurement that
can falsify it.

---

## The layer rule that resolves the weights collision

`10:1277` (the §8 R12 registry row) makes **`src/content/balance/spawn-weights.ts`** the **owner** of the
R-11.16 weight data, with **`sim/spawn/archetype-table.ts` as the consumer**. `10:395` agrees.

**So:** the weight *data* is `content` (L1); the weighted *draw* is `sim` (L2) and reads it. `src/content/balance/`
does not exist yet. **task-3 creates it and consumes it**; **task-2 must not hard-code weights in `sim`**
(it is corrected on this point — see `M4-ARCHIVE-AUDIT.md` C-2). This is `AGENTS.md` §3's downward-import
rule, and the archived draft violated it *while having numerically correct values* — which is exactly why
the layer rule needs a check and not just a review.

---

## Verification the coordinator will run

After all writers stop, before the review round:

1. `grep -c 'SystemDef' src/sim/systems/registry.ts` and read `REGISTRY_DEFS` — **every** system task-4/5/6
   registered must be present, and no pre-existing entry may be missing.
2. `pnpm run test` — the count must be **greater than 976**, and each new system must have a test that fails
   if its registration line is removed (a test that still passes with the body deleted is a defect,
   `AGENTS.md` §4).
3. `grep -rn 'SPAWN_WEIGHTS\|spawnWeight' src/sim/` — the table must not be *declared* in `sim`.
4. `git status` — no writer touched a file outside its declared scope.