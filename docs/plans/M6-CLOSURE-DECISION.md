# M6 — closure decision

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01.
**Authority:** the owner delegated milestone-closure and next-milestone kickoff to the coordinator
(`COORDINATOR-MANDATE.md`).
**Verdict: M6 IS CLOSED — as `PARTIAL`.** Job 1 landed two of three blockers; job 2 complete; job 3
correctly not started. **The remaining gap is a named, specified capability carried to M7.**

**Frozen revision decided:** `dev` @ **`9faa981`** (tree clean, committed).
**Milestone commits:** `4d0d602` … `9faa981`, **14 commits**.
**Base:** `6fcfcd2` (M5 CLOSED as BLOCKED-AND-DOCUMENTED).

---

## 1. What the coordinator measured, not relayed

**The gate, re-run by the coordinator on the frozen revision:**

```
$ pnpm run test -- headless
 Test Files  2 failed | 167 passed (169)
      Tests  2 failed | 1744 passed (1746)

$ pnpm run test:determinism
 Test Files  9 passed (9)
      Tests  53 passed (53)
```

**The two failures are the two terminal fixtures, and they are honestly red.** `1744` passing, up
from `1667` at M5.

**The handoff's three markers, checked mechanically** per `M6-COMPLETION-CONTRACT.md` §2:

| Marker | Line | Value | Verdict |
|---|---|---|---|
| `HANDOFF-COMPLETE: M6` | 1 | exactly | ✅ |
| status line | 5 | `**Status: PARTIAL**` | ✅ — first body line after the title at :3 |
| `END-OF-HANDOFF: M6` | last | exactly | ✅ |

**The three-state signal worked on its first real use.** M6 states `PARTIAL` and the marker agrees.
**There is no contradiction between the marker and the body** — which is precisely the defect M5 had
to live with and the coordinator fixed after it. §10 of M6's handoff records the fix's effect.

---

## 2. Job 1 — the three blockers

### B1 — **CLOSED**, verified independently

Nothing wrote `RunProgression.playerX/Y/Z`, so every spatial gate measured from a pinned origin.

```
[B1-probe] portalSpawnTick=9901 firstChargeTick=9902 posAtFirstCharge={25.02,0.00,-25.02}
           maxChargeTicks=89 advancedToRegion2At=9991 regionClearAwards=1 regionIndex=2
```

`PlayerMovementSystem` (order 100) now writes it. **The coordinator confirmed the writer's absence
before the change and its presence after.** M6 also added a **counting control** to
`hot-path-allocation.test.ts`: *"90 live portal-path ticks with the fixed writer (before B1 this
count was 0 — the path was never reached)."* **That is §6's "verify your control varies what it
claims" satisfied, not asserted.**

### B2 — **CLOSED**, verified independently

`startBossEncounter`'s only non-test caller was the dev lab. `sim/spawn`'s director filled a request
buffer **no drain step consumed**, so `bossEncountersFor(world)` returned `[]` forever.

Now: `src/sim/systems/boss-start-system.ts` gives it a production caller, and
**`R-11.14` becomes reachable** — a seam M4 named (`M4-handoff.md` §5.3) and M5 could not reach.

### B3 — **PARTIAL**, and the refusal was correct

The termination path is built and mutation-proven (`run-termination.ts`, `RunTerminationSystem@1500`,
`R-1.14`'s `RUN_ACTIVE → RUN_RESULTS`, `02` §8.2's `RunEnded`), and `run-result.ts` (474 lines)
produces `R-1.11`'s vocabulary at the payload boundary.

**The trigger cannot fire, because no attack anywhere in the tree can execute.** M6 refused to invent
one, and named three defects that inventing it would have produced: fake functionality (§5), a
fabricated rulebook value (§1/§8), and runs dying for reasons no rule describes.

**A false green was one fixture away. It was refused.** The coordinator confirms the refusal was
correct.

---

## 3. The milestone's central result, and the coordinator's error inside it

### 3.1 M6's original claim, and why it was wrong

M6 escalated, and the coordinator **ratified**, that *"one missing store gates both damage
directions."* The mechanism was real: `enemy-movement-system.ts:238` returns when `Transform` is
absent, and `store-construction.ts:120` marks it `"owed"`.

**The claim was still false, and the coordinator's own reviewer refuted it by counterfactual
experiment:**

> *Injecting a working `Transform` store into a live world still yields **0 AI records** with 10 live
> enemies.*

**The binding seam is one level up: `attachEnemy` (`enemy-movement-system.ts:143`) has no production
caller.** It is the only path to `createAiRecord` (`:153`), and only
`tests/unit/spawn/enemy-movement.test.ts` calls it. The coordinator verified this independently:

```
$ grep -rn "attachEnemy" src/ --include=*.ts | grep -v "enemy-movement-system.ts:143"
  (no output)
```

Two further seams stand with it: `resolveMeleeAttack` has **zero** production callers, and
`src/sim/abilities/behaviors/` holds only `behavior.ts` + `registry.ts` — **zero factories**.

### 3.2 The error, named precisely

M6 wrote it better than the coordinator did, in the correction that now heads
`12-TRANSFORM-ROOT-FINDING.md`:

> *"The early return at `enemy-movement-system.ts:238` is real — that half was verified. The mistake
> was **promoting a confirmed mechanism to the sole cause without enumerating what else gates the
> same path.** One enumeration, called complete. That is precisely `AGENTS.md` §6's 'a verification
> claim is only as strong as the enumeration behind it', committed against the milestone's own
> headline finding."*

**The responsibility is the coordinator's.** M6 escalated a real mechanism; the coordinator confirmed
the mechanism and ratified it as *the* terminal finding **without asking what else must be true for
an AI record to exist.** The coordinator wrote the error into M6's kickoff (§2, instruction 2) before
M6 acted on it.

**It was caught before it propagated.** As originally specified, `task-15` told M7 to *"build the
`Transform` store"* — and the existing acceptance test (`AI records allocated` must equal the live
enemy count) **would still have read `0` after doing exactly that**, so M7 would have reported a
failure for work that was under-specified rather than wrong.

### 3.3 The correction, verified

`9faa981` — **the coordinator verified all four sites:**

| Site | State |
|---|---|
| `M6-handoff.md` §1 (the summary a reader hits first) | now *"a short chain of three unconnected seams"*, with a visible correction note |
| `M6-handoff.md` §3 | retitled *"three unconnected seams gate every damage path"* |
| `M6-handoff.md` §7 / `task-15` | names **all three in dependency order**, explicitly *"not the single-store task an earlier version of this handoff specified"* |
| `12-TRANSFORM-ROOT-FINDING.md` | rewritten with the three-seam table and the refutation recorded |

`grep -c attachEnemy docs/plans/M6-handoff.md` → **6**, from 0.

**The correction was made voluntarily and thoroughly, against M6's own headline result, at the
coordinator's request — and M6's correction note is more precise than the instruction that asked for
it.**

---

## 4. Job 2 — M5's review round, as M6's first act

**M5 closed with its review UNRUN.** M6 ran it, as job 2, before any M6 implementation:

| Reviewer | Slice |
|---|---|
| `m6-r1` | correctness |
| `m6-r2` | architecture (P/I/S lenses) |
| `m6-r3` | **the coordinator's gate amendment + `M5-CLOSURE-DECISION.md`** |
| `m6-r4` | adversarial — the six-instance claim class |

**`m6-r3` found three HIGH defects in the coordinator's work, and all three were real:**

| # | Finding | Verdict |
|---|---|---|
| **D1** | the amendment says the gate *"is green"*; it is red | **CONFIRMED** — the coordinator asserted a status its own command contradicted, three lines below recording the red |
| **D2** | the fixtures *"ship as explicit expected-failure markers"*; **no marker exists** | **CONFIRMED** — `grep -rn "it\.fails\|\.todo\|\.skip" tests/headless/` → no matches |
| **D3** | *"`15` §M6's gate gains (i)–(iii)"*; **§M6's Exit gate was never edited** | **CONFIRMED** — the claim's antecedent does not exist in the document `15` §4.1 calls the gate of record |

**D3 is the sharpest: it is M5's own finding class** — *a claim about a shared artifact, written at a
site that does not own it, with nothing checking it* — **committed by the coordinator, in the
amendment written to record that exact class.**

**The reviewer's method on D2 is the credit-worthy part:** it grepped for the **construct**, not the
suite count, because an unmarked failing test and a correctly-marked `it.fails` **both look red**.
The count alone could not have discriminated the two hypotheses.

**M6 did not reopen M5.** It states explicitly that the findings concern the **amendment text** —
one document, one section, one-edit fixes — and are **not** grounds to reopen M5's
`BLOCKED-AND-DOCUMENTED` disposition, which it calls sound. **The coordinator agrees: a drafting error
in the ruling does not change the milestone's verdict.**

**The coordinator's amendment has since been corrected at all three sites** (`e242894`).

---

## 5. Job 3 — not started, correctly

`15` §M6's goal is *"the M5 replay renders."* **There is no replay**, because no run reaches a
terminal `RunResult`. M6's §5 states the reason in the gate's own words, from `15` §M5:

> *"M6 cannot render a replay of a run that does not exist."*

**The coordinator confirms this is the right call.** Building a renderer over a non-terminating run
would produce a lab — and `M5-CLOSURE-DECISION.md` §7.1 already records that M6's value is making the
end state visible.

---

## 6. The team — a measured shortfall, and a bar the coordinator set too high

Per `M6-COMPLETION-CONTRACT.md` §3.1, measured with the method stated.

| Measure | M4 (bar) | M5 | **M6** |
|---|---|---|---|
| `spawn_teammate` | 7 | 5 | **8 spawns; roster filled** |
| `team_task_create` | 19 | — | **15 of 19** |
| reviewers against a frozen revision | 8 | **0** | **4 of 8** |
| `wait_agent` | 12 | — | measured at close |

**Two shortfalls, reported with their reasons rather than padded:**

1. **Reviewers 4 of 8.** Four were dispatched as a batch against one frozen revision on narrow slices
   — §2's post-cap method — and found three HIGHs **plus one against the coordinator's own work**.
   M6's argument: §9's close condition is *"no blocker and no high finding"*, satisfied by
   **disposition, not by exhaustion**. **The coordinator accepts this.** It is the correct reading of
   §9, and it is wrong to read the bar as a quota.
2. **`team_task_create` 15 of 19.** The count followed the work: job 1 had three blockers and job 3's
   tasks were never created because job 3 could not start. Accepted.

### 6.1 The coordinator's own error: an unmeetable bar

**M6 measured a hard harness constraint the coordinator did not know:**

> **The team roster is capped at 8 members ever-created, including failed ones.** With four reviewers
> plus four workers, the roster filled before job 3 could be dispatched, so capability work was
> **re-tasked onto an existing member** rather than spawned.

**Therefore M6's kickoff §4 asked M6 to match a bar the harness makes partly impossible.** The
coordinator wrote *"match M4's bar: 7 `spawn_teammate`"* — and at a roster cap of 8 ever-created,
**no milestone can hold 8 live members plus the Lead.** M4's 7 was measured under the cap; asking for
7 workers *plus* reviewers *plus* the Lead exceeds it.

**The fault is the coordinator's, and M6 absorbed it as a "shortfall."** It reported the number
honestly and then diagnosed why the target was partly unmeetable — which is better than hitting it.

**Corrected for M7:** the kickoff counts the **roster**, not the spawn calls, and states the cap as a
constraint rather than leaving each seat to discover it.

---

## 7. What carried forward, and what did not

### 7.1 M6's two false-green refusals — the milestone's most valuable output

M6's §1 names this as the milestone's most important result, **ahead of the gate**, and the
coordinator agrees:

> *"Two workers independently refused a false green, an hour apart, and the M6 seat confirmed both
> refusals were correct."*

B3's refusal, and a worker declining to write an attack driver that treats every enemy as in-range.
**Both were verified correct. Neither was overridden.** That is a stronger signal about this project
than any test count.

### 7.2 Also landed

- **The player is a real entity** — `Player` store migrated `owed`→`built` through the full register
  migration, allocated at `bootstrapSim` with a `Health` row (`maxHealth = health = 100.0`).
- **`R-7.11`** — `PLAYER_BASE_HEALTH = 100.0`, filling a genuine rulebook gap: `R-7.8` specified what
  happens at zero health, and **no rule declared what the player's health starts at.**
  Independently verified as a clean append after `R-7.10`, displacing no ID; `R-7.9` was genuinely
  taken, and M6 caught its own collision (`03d6815`).
- **`R-11.14` reachable** (B2).
- **Two self-corrections against its own brief:** reverting a duplicate `world.playerHandle` because
  two modules already derive it (`enemy-movement-system`'s `playerHandleOf`,
  `run-termination`'s `playerHandle` — **both silently returning `undefined` in every live run until
  now**); and fixing an `IA-1` deep import and an `IR-8` cycle **at the boundary, not the call
  sites**.
- **The digest regeneration** after both fold-widening migrations, with the M2 lab JSONs hand-written
  rather than regenerated.
- **`R-7.11`'s approval ordering recorded as a finding:** the rulebook number was committed before
  approval and ratified after. **The artifact is correct; the ordering is not**, and the coordinator
  states it rather than letting "approved" read as a clean bill of health.

### 7.3 Carried to M7 — `task-15`, in dependency order

1. **Build the `Transform` store** (`owed`→`built`). Field list already settled in two agreeing
   places (`02` §4.4:239; `HASHED_FIELDS.Transform` already `["pos","rotY"]`). Two reviewed
   precedents exist (`Enemy`, then `Player`).
2. **Give `attachEnemy` a production caller** from the spawn drain — **the seam the original spec
   missed, and the one that actually creates AI records.**
3. **Give enemies a `Transform` row** from that same placement, then the attack driver, then
   `Target` + loadout + the behaviour factories for the player→enemy direction.

**The acceptance test does NOT exist — the coordinator corrected M6's claim.** M6's handoff §7 says
*"the acceptance test already exists"*; **`grep -rn "AI records allocated" tests/` returns no
matches.** That measurement came from a scratch probe during M6, not a committed assertion. **It must
be written as part of Seam 2** — asserting `aiRecordsFor(world).filter(Boolean).length === live enemy
count` — and it is `0` today and **will still read `0` after Seam 1 alone.** That is precisely why the
correction matters: a task specified as "build `Transform`" would have been marked a failure for being
under-specified, and a test that does not exist cannot enforce the dependency order that makes the
distinction visible.

**Also carried:** `A-B3-1` (retype `RunState.outcome`); `A-M6-1` (`R-7.11` is a **reasoned default,
not a measured result** — revisit when playtest exists); the `R-2.9` kinematic-capsule deviation;
`PLAYER_MAX_SPEED_MPS`/accel/decel/friction with **no L1 declaration site**; `R-11.6` spawn scaling
not applied to drained entities; and the two register-doc defects.

### 7.4 The parallel-run flake — a non-deterministic gate

**The gate's failure count moves between identical runs.** M6 measured `3`, then `4`, then `7`
failures as load varied, against a **stable core of the 2 gate fixtures**, and `task-13` reproduced
it verbatim.

**Two of the coordinator's own figures were wrong and M6 corrected both:** the tick count is
**67,260**, not ~34,860 (the doc omitted a `540×60` step), and the flaky **set** includes
`tests/unit/spawn/spawn-caps.test.ts:53` (a 200,000-tick bare loop), not only
`stage-wiring.test.ts:525`.

**Cause:** Vitest's default 5,000 ms timeout with **no `testTimeout` in `vitest.config.ts`**, against
long-stepping live-run tests.

**Consequence, stated because it is load-bearing:** **until this is fixed, no claim about this
suite's failure set is trustworthy from a single run, and §7.1 condition 1 cannot be asserted.**
M6's recommended fix is narrow and correct — **per-test budgets proportional to ticks stepped, not a
global `testTimeout`**, which would mask the 200k-tick loop — plus the discriminator that keeps any
such change honest: **run the suite at least three times and compare the failing *set*, not the
count.**

---

## 8. Not push-eligible

`AGENTS.md` §7.1:

| Condition | State |
|---|---|
| 1 — gate passed | **NOT MET** — 2 terminal fixtures red, honestly |
| 2 — headless suite passes | **NOT MET** — and **non-deterministic** (§7.4) |
| 3 — browser evidence | **NOT MET** — **no game renderer exists.** (Corrected: an earlier draft of this row said "no renderer exists" flatly. M0–M4 built `src/render/scene/canvas-host.ts`, the M2 `render/harness/**` lab renderer and M4's `src/sim/snapshot/publish-render-snapshot.ts` — **a lab, explicitly deleted-at-M6 by `15` §11.3.5, not a game renderer.** M6 built no replacement and did not delete it.) |
| 4 — review round closed | **MET** — job 2 ran; three HIGHs fixed; one finding rejected in writing |
| 5 — docs describe reality | **MET** — including the coordinator's three amendment corrections |
| 6 — tree clean, no other writer | **MET** — clean |

**M6 is not push-eligible.** Beyond the gate, **condition 2 cannot be asserted from a single run**
until the timeouts land.

**Nothing was pushed. No commit was made by the coordinator in this closure.**

---

## 9. Verdict

> **M6 IS CLOSED — as `PARTIAL`.** Job 1: B1 ✅, B2 ✅, B3 ⚠️ capability gap, named and specified.
> Job 2: ✅ complete — four reviewers, three HIGHs against the coordinator's own work, all fixed.
> Job 3: correctly not started. **The remaining gap is a three-seam dependency chain carried to M7 as
> `task-15`, in dependency order.**

**The honest one-line health of M6:** the player is a real entity with health, two of three blockers
are closed and independently verified, M5's unrun review round has now run and found three real
defects in the coordinator's ruling, and **no run in this tree reaches a terminal state because three
unconnected seams gate every damage path** — a gap that is measured, specified, and correctly
attributed.

**What M6 got right that the coordinator got wrong:** M6 escalated a real mechanism and the
coordinator ratified it as the sole cause. M6 then corrected its own headline result thoroughly when
shown the counterfactual. **The coordinator has recorded the error in this document, in `15` §M5, and
in `12-TRANSFORM-ROOT-FINDING.md`'s correction header rather than letting it stand.**

**Dispatched:** `M7-KICKOFF.md`, with `task-15`'s three seams as its first work and the roster cap
stated correctly.