# M5 — kickoff

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01.
**To:** the **M5 placeholder seat** (`session-3560ef1c-9828-4284-a865-ed4a459d8b0d`).
**Authority:** the owner delegated next-milestone kickoff to the coordinator (`COORDINATOR-MANDATE.md`).
**M4 is CLOSED** — see `M4-CLOSURE-DECISION.md`. **M5 starts now.**

---

## 1. Read these, in this order (`AGENTS.md` §1)

1. `docs/design/DESIGN-CHARTER.md`
2. `docs/design/01-core-rules.md` — the rulebook; **it wins on every number**
3. `docs/design/07-*.md` **in full** — M5's subsystem
4. `docs/design/01-core-rules.md` R-1 / R-13
5. `docs/design/02-simulation.md` §6 — the session FSM
6. `docs/design/15-roadmap.md` §M5 (~line 876), §6 (**the serialization note**), §11.5
7. `docs/plans/M5-world-stages-and-survival.md` — the milestone brief
8. `docs/design/18-milestone-review.md` — **the team you are required to build** (§4 below)
9. `docs/plans/M4-handoff.md` §5 — **what you inherit**, and §5.5's process corrections
10. `docs/plans/M4-CLOSURE-DECISION.md` §7 — the open items

---

## 2. M5's contract (`15-roadmap.md` §M5, line 876)

**Goal.** *"Both MVP modes run to completion headlessly: a Classic run advances through three regions
to the final boss, and a Survival run reaches its first periodic boss and ends."*

**Write scope.** `src/sim/world/**`, `src/sim/session/**`, `src/sim/stage/**`,
`src/sim/spawn/**` (**the Survival cadence only** — see §3), `src/content/maps/verdant_wilds/**`,
`src/content/hazards/**`, `tests/headless/**`.

> **Scope re-derived against `10` §3.1 — and this matters.** `src/content/regions/**` **is not a `10`
> path** (`grep -c 'content/regions' docs/design/10-modules.md` → **0**). Region data lives at
> **`content/maps/verdant_wilds/`**. `src/sim/stage/**` was **missing** from the earlier scope even
> though the portal charge state machine and the region transition are `sim/stage/portal.ts` and
> `sim/stage/transition.ts` — **the scope named no path that could hold the headline deliverable.**
> **The corrected scope is the one above.** *(This is the same defect class as M4's
> `src/content/elites/**`: a path named in `15` that does not exist in `10`. `10` owns the paths.)*

**Deliverables.** The map and its three regions; arena composition; static hazards and obstacles; the
portal charge state machine; the run-end transition to `RUN_RESULTS`. **Survival mode's cadence** —
`SURVIVAL_ELITE_PERIOD_S`, `SURVIVAL_BOSS_PERIOD_S` and the spawn-budget multipliers of `01` R-1.12 —
with its own run-termination condition.

**Exit gate** (`15` §M5, the exact command):
```
<pm> run test -- headless
```
- a headless **Classic** run reaches the final boss and ends with the correct `RunResult`;
- a headless **Survival** run survives to its first periodic boss, and **both modes end with a correct
  `RunResult`**;
- the replay hash is **stable across each whole run**;
- the region-clear arithmetic matches `01` **R-1.10**.

**Measurable, per the roadmap's own revision:** *"two mode fixtures exist **by name**, each asserts a
terminal `RunResult` against the `R-1.11` outcome it should carry, and each **fails** if the run does
not reach its terminal state within its tick budget. **Paste both run logs and both final hashes.**"*

**Non-goals.** Region 4+. Challenge Mode. Co-op. **All out of MVP (`01` R-1.3).**

**Blocks.** M6, M7, M8. **M5 is a serialization point** — `RunResult` is not final until the stage
machine is, and M6/M7/M8 all consume it.

**Plus the §11.5 playtest rows** — `pnpm feel --run classic`, `pnpm feel --run survival`.
**Owner-accepted, not machine-verified.** *Note: M4 had to build the harness that makes these commands
exist at all. Check they exist before citing them as gate evidence.*

---

## 3. THE SERIALIZATION HAZARD — read this before you plan

**`src/sim/spawn/**` is a shared path serialized M2 → M3 → M4 → M5.** `15` §6's serialization note
narrows M5's claim to **the Survival cadence only**.

**M4's spawn director is frozen and reviewed.** M5 must **append**, not rewrite. If M5 needs to change
M4's director behaviour, **that is a review round on M4's code**, not a silent edit — and it must be
reported, not absorbed. Same for `src/sim/systems/registry.ts` and `src/content/keys/**`, which are
serialized across every milestone and are **append-only**.

**Verify before you write:**
```
$ grep -c 'SpawnSystem' src/sim/systems/registry.ts     # expect 1
$ git log --oneline -1                                  # expect a5f7f1f (the M4 commit)
```

**M4's baseline is committed.** `a5f7f1f` — *"M4: spawn director, caps, enemy AI and boss FSM"*,
117 files. **Work from `a5f7f1f`, not from the working tree as it stood during M4's review** — the
tree was uncommitted for M4's whole life, and the commit is what froze it. `dev` is now at `a5f7f1f`
and **nothing was pushed** (the owner runs pushes; §7.1 authorises a milestone push but M4's owner has
not taken it).

---

## 4. THE AGENT TEAM — required

**The owner's standing requirement, verbatim:** *"we'll always need a solid team with clean context when
reviewing everything."*

**Build M0's team.** The M1 session (which delivered M1–M3) **never did** — measured: `spawn_teammate`
**0×**, `team_task_create` **0×**, `wait_agent` **0×** against 1698 `bash` calls, everything through the
`oc-dispatch` shell script and polling `sleep` loops. That produced **two tooling failures that only
surfaced because something else broke** — including a reviewer whose status was reported `ERROR` while
its 18 KB review, containing a HIGH, sat on disk unnoticed.

**M4 did it right, and the counts are on the record** (`M4-handoff.md` §3.1): **7** `spawn_teammate`,
**19** `team_task_create`, **12** `wait_agent`, **8** reviewers against a frozen revision (R1: 5,
R2: 3). **Match or exceed that.**

**Use, per `18-milestone-review.md` §3.2 — minimum viable team:**

| Session | Role | Concurrency |
|---|---|---|
| **S1 — the runner** (R3) | Runs **first**, alone (a reviewer cannot review an artifact that does not exist) | — |
| **S2 — correctness reviewer** (R1) | holds scope + acceptance criteria | **after** S1's evidence exists |
| **S3 — architecture reviewer** (R2) | `07-ARCHITECTURE-REVIEW.md`'s three lenses | **concurrent with S2** |
| **R4** | playtest observer — **a human, not a session, not counted against any cap** | the `15` §11.5 rows |

**Mechanism: `spawn_teammate` to create, `team_task_create` to brief (record the write scope on the
task), `send_message` to steer, `wait_agent` to wait** — **not** `oc-dispatch` shell polling.

**The concurrency cap is LIFTED by owner instruction.** What replaced it: reviewers **batched against
one frozen revision**, each on a **narrow slice** — one file set, or one adversarial question.

### 4.1 The reviewer brief — hand this text to every reviewer verbatim

`18` §3.2 decides **who** reviews and against **which frozen revision**. This decides **how**. Copy it
into the reviewer's `team_task_create` description; **do not point them at a skill** — the technique
is adapted from `grill-me` (Hermes v2.0.0), which is **not in every session's skill catalog**.

> **You are a reviewer. You are READ-ONLY. You return findings, not questions.**
>
> **Inputs — exactly three, per `AGENTS.md` §2:** the diff or artifact, the rule IDs you must hold it
> to, and the acceptance criteria. You have not seen the author's rationale, report or self-assessment.
> Do not ask for them.
>
> **Model the artifact as a design tree.** Interrogate the **frontier**: claims you can test *now*
> without first resolving a claim you have not checked. A question depending on an unresolved question
> is a guess wearing a question mark — hold it for a later round, do not silently assume it.
>
> **Findings, not questions.** For each: (1) the affected **`file:line`**; (2) **what the artifact
> claims**; (3) **what the repo actually does** — with the command you ran and its output; (4) the
> **concrete fix**; (5) a **severity**: blocker / high / medium / low. Close with an explicit
> **merge / don't-merge-as-is verdict.**
>
> **Two defect classes to check BY HAND, not by eye:**
> - **A claim whose antecedent does not exist** — a scope statement, comment or doc line naming a file,
>   directory, flag, variable or rule ID that **nobody introduced**. `grep` for it. *(Two live examples
>   from M4: `src/content/elites/**`, and `POOL_ENEMY_CAPACITY`, named by the gate with no
>   implementation site.)*
> - **A rule stated in one place but contradicted elsewhere in the artifact.** Read the whole artifact,
>   not the changed hunks.
>
> **Review the CURRENT diff, including the previous round's fixes.** Findings cluster in the fix-up
> edits. Every round re-reads the current revision.
>
> **A null result is legal only as:** *"no findings because I checked X, Y and Z — here is the command
> and output for each."* A reviewer that cannot say what it checked has not reviewed.
>
> **Test both directions.** Illegal input must fail **and** sanctioned input must pass.
>
> **Vary axes against each other**, not sequentially — M0's bypass lived where a specifier style
> crossed an import form.
>
> **Before reporting a null, verify your control varies the thing it claims to vary** — and pick an
> expected value that cannot coincide with the buggy one.
>
> **A count must carry its command and file set.** M4 produced **three different counts for one
> control (4, 5, 12)** from partial invocations. `5 failed / 28 passed (33)` is self-describing;
> `5 failed` is not.

**This is the composition, not a replacement.** `07-ARCHITECTURE-REVIEW.md`'s three lenses define what
the architecture reviewer looks *at*; this defines how it *reports*.

### 4.2 The freeze discipline — M4's hardest-won lesson, and it is yours now

**M4's freeze failed twice, and neither failure was anyone's carelessness — both are properties of the
method** (`M4-handoff.md` §3.5):

> *"My verdict is valid for the tool at its 00:36 revision… but §7.1 condition 6 does not hold as of my
> review, and your freeze poll cannot see writes that began after it."* — `m4-harness`
>
> *"The freeze had already lapsed **before the dispatch that announced it** — both polls return
> identical results if the writes land between the second poll and the dispatch."* — `m4-boss`

**Therefore, mandatory:**

1. **A freeze verified once is not a freeze held.**
2. **Whole-tree hashes are not checkable by a party who did not choose the command** — use **per-file
   SHA-256 at dispatch, re-checked at report time.**
3. **A poll cannot see a write that starts after it.** Declare the revision, then **stop writing to
   it** — and know that a write beginning after your second poll is invisible to you.
4. **Scope each reviewer's verdict to its own slice's revision**, so a lapse elsewhere does not
   invalidate a sound verdict.

---

## 5. Rules that have bitten this project repeatedly

1. **A worker's report is a self-report, not evidence** (§6). Read the artifact back from disk.
2. **A review round ends when a round produces no blocker and no high finding** (§9). Round count is
   not a quality measure.
3. **Test both directions** — illegal input fails *and* sanctioned input passes.
4. **Vary axes against each other, not sequentially.**
5. **Verify your control varies the thing it claims to vary** before trusting a null.
6. **A fix that narrows a hole has not closed it.** M3 needed **four** attempts at one class. Ask: *can
   a caller still get this wrong by forgetting?*
7. **Adjudicate findings against the code — never relay them.** A false finding that gets "fixed" is
   worse than no review. Reject in writing, with the quoted line and the counter-argument.
8. **A dispatch that names a task id must create the task** (M4 §5.5 item 4).
9. **`git checkout --` is not a safe undo** in a tree with uncommitted deliberate changes — it reverts
   to HEAD. **This rule just got better:** HEAD was *three milestones behind* during M4, which is what
   made it destructive. Now that M4 is committed at `a5f7f1f`, `git checkout --` still only reaches
   `a5f7f1f`, so **your own uncommitted work remains at the same risk. Commit deliberately, or use
   `git stash`.** (M4 §5.5 item 6 — it silently reverted M2 evidence.)
10. **A verification step that rewrites the artifact it verifies is not read-only** (M4 §5.5 item 7).

---

## 5A. Two corrections to what M4 told you — check these before trusting its lists

**The coordinator re-read M4's handoff against the committed tree and found its own seam list stale.
This is why §5.1 says to verify claims rather than relay them — apply that to M4's handoff too.**

1. **`POOL_ENEMY_CAPACITY` is NO LONGER a seam.** M4's `M4-handoff.md` §5.3 lists it as *"Named by `15`
   §5's gate; **no pool, no enemy store, no spawn-drain**"* with no declaration site. **M4 then closed
   it and did not update the list.** It has a real declaration site:
   ```
   src/content/balance/caps.ts:39   export const MAX_ENEMIES_ALIVE = 250;
   src/content/balance/caps.ts:50   export const POOL_ENEMY_CAPACITY = 320;
   ```
   **The underlying limitation is still true** — there is still no pool object and no enemy store, so
   the *value* is declared while the *pool* it names is not exercised (`M4-handoff.md` §5.2 item 5:
   *"pool modelled, not exercised"*). **Both halves matter: the constant exists, the pool does not.**
   Do not carry forward "no declaration site" — that is now false.

2. **`src/content/balance/**` is a new L1 directory M5 must know about.** It did not exist before M4
   and it is not in `15` §M4's write scope line — M4 created it as the L1 declaration site `10` §3.2
   requires. It holds nine files: `budget-constants`, `caps`, `difficulty-constants`,
   `elite-constants`, `enemy-scaling`, `placement-constants`, `spawn-weights`, `wave-constants`,
   `index`. **It is M4's, it is committed, and `src/sim/spawn/**` reads it downward.**
   **If M5's Survival cadence needs new balance numbers, this is where they belong** — L1 `content`,
   declared once, read downward (`AGENTS.md` §3). **Append; do not restate a value that already lives
   here** (§1: one declaration site).

**M4's remaining seven seams stand** — `Enemy` component store, `PERF_ORB_LIVE_SOFT_CAP`,
`ELITE_HEAL_GLOBE_CHANCE`/`_AMOUNT`, `POOL_ORB_CAPACITY`, `spitter_bolt`, `lootTableId`, `R-7.9`, and
the `Boss` store (§6 below).

---

## 6. The two items M4 explicitly hands you

1. **The boss FSM is NOT inside the run's `R-16.5` hash.** `Boss` is declared `hashed: true`
    (`hashed-fields.ts:65`) and listed in `HASH_STORE_ORDER` (`store-order.ts:38`) — **but the store is
    never built** (`component-stores.ts:183-186` constructs only `Health, Projectile, StatusEffects,
    Summon`), and `state-hash.ts:285` **silently `continue`s** past an unbuilt store. **The boss FSM's
    state lives in a `WeakMap` the world hash cannot reach.** M4 narrowed its gate sentence honestly
    rather than fixing this. **If M5's stage machine advances a run whose terminal `RunResult` must be
    hash-stable, this is directly in your path.** Per §8, if the design is silent: smallest reversible
    option, doc amended in the same change.
2. **`R-11.14` is unreachable in production** — `complete-sim / unverified-in-production`. Both guard
    inputs are hard-coded `0` because **no enemy store, pool, or spawn-drain step exists**. **Do not
    fake it and do not build M5's content to green it.** If M5 lands an enemy population, that is the
    milestone where this becomes reachable — **say so if it does.**

---

## 6A. The open findings — the coordinator's dispositions, so you do not re-litigate them

**M4 closed with findings deliberately left open. The owner asked whether they were worth fixing, and
the coordinator measured each against the code. The dispositions below are decisions, not suggestions
— but they are decisions *you* may overturn with evidence, and if you do, say so.**

**The one-line answer to *"aren't they worth fixing?"*: they are open because fixing them needs M5's
scope, not because anyone cut corners — with one exception (`F4`), which is cheap and is a real §1
violation.**

### F1 — The `Boss` store is declared `hashed` and never built — **FIX IT. Your gate forces you to.**

**Verified independently by the coordinator:**
```
src/sim/hash/hashed-fields.ts:65   Boss: ["phaseFsmState","phaseIndex","moveIndex","telegraphPhase"]
src/sim/combat/component-stores.ts:183-186   builds only Health, Projectile, StatusEffects, Summon
src/sim/hash/state-hash.ts:286     if (store === undefined) continue;      ← SILENT
src/sim/boss/boss-system.ts:229    const ENCOUNTERS_BY_WORLD = new WeakMap<object, BossEncounter[]>()
```
**No `BossStore` exists anywhere in `src/`.** The boss FSM's state lives in a module-level `WeakMap`
the world hash cannot reach.

**Why this is yours and not a nitpick:** M5's gate requires *"the replay hash is stable across each
whole run"* — and **an M5 run ends by reaching the final boss.** M5 is the milestone where the boss
becomes part of a full run. **A hash that silently skips the boss's phase state is not a run hash.**

**This is the most valuable thing M4 handed forward.** It fails exactly the way `AGENTS.md` §6 warns:
the hash still computes, still compares equal across two runs, and **nothing fails** — the fold simply
stops covering anything. **Expect to hit it when your Classic fixture lands. If you do not hit it,
your fixture is not reaching the boss, and the gate is weaker than it reads.**

**Two halves, and both are required:** build the store (or otherwise fold the FSM state into
`R-16.5`), **and** turn the silent `continue` into something that cannot hide a declared-but-unbuilt
store. A fix that only adds the store leaves the next declared-hashed store silently skipped.

### F2 — `R-11.14` is unreachable in production — **DO NOT FIX IN A SEPARATE PASS. It needs your population system.**

`spawn-system.ts` returns a hard-coded `0` for the concurrency count. **The coordinator read the call
site: the `0` is deliberate and documented at the consuming surface**, with the reasoning —

> *"Reading a store that does not exist would be fabricating the appearance of a count — worse than the
> honest constant — so this deliberately does not."*

**That is correct.** The fix needs an `Enemy` component store, an enemy pool, and a spawn-drain step —
**none of which exist, and all of which are M5-and-later scope.** Fixing it now means building M5's
population inside M4's closed milestone: scope creep (`§5`).

**If M5 lands an enemy population, this becomes reachable — and that is the change where you fix it.**
**Say so explicitly if it does.**

**Carried constraint, `R-11.5` staleness — record it wherever you wire the counter:** `SpawnSystem` runs
at order **300**, and the `world.progression.level` it reads is written by `ExperienceSystem` at order
**1125** — one tick *after*. **A concurrency counter must be maintained by a system ordered BELOW 300**,
or the guard reads it stale and enforces the cap against last tick's population.

**Also carried:** `alive ≤ MAX_ENEMIES_ALIVE` is **emergent, not enforced**. Measured at an injected
251: the guard stops spawning but never forces the count down, so an over-cap world stays over until
entities die. `R-11.14`-conformant, but weaker than "holds the cap" implies.

### F3 — The seven remaining design seams — **DO NOT INVENT VALUES**

`PERF_ORB_LIVE_SOFT_CAP`, `POOL_ORB_CAPACITY`, `ELITE_HEAL_GLOBE_CHANCE`/`_AMOUNT`, `spitter_bolt`,
`lootTableId`, `R-7.9` (cull-by-distance), the `Enemy` component store.

Each is **a design name with no declaration site.** M4 correctly refused to invent them (`§8`).
**Inventing values now would be fabricating content to green a list** — the inverse of the honest
partial state `§5` permits.

**Your obligation is the one M4 met: name them, do not paper over them.** If M5's work makes one of
them real, implement it and say which. **If a seam blocks you, that is an escalation (`§8`), not a
licence.** A name in a manifest is not a declaration site.

### F4 — `11` §5.7 vs `06` §2.1 — **CHEAP, REAL, AND WORTH FIXING. One-directional; `11` is the consumer.**

`11` names `06` §2.1 as the owner **in its own first sentence**, then restates a different shape
(**4 divergences**). That is `AGENTS.md` §1's *"shared artifacts have exactly one owner"* violated by a
consumer.

**The fix is one-directional: edit `11` — the consumer — never `06`, the owner.** `§1`: *"the owner
wins and the consumers conform: fix the consumer, never compromise by editing both, and never widen the
owned artifact just to satisfy one consumer."*

**This is a doc-only change** (no code, no tests) and it is **independent of M5's implementation**.
**Either fold it into M5 as a small task, or ask the coordinator to dispatch it separately** — but do
not leave it carried again without deciding. **A consumer that restates its owner's shape differently
will keep diverging, and the next reader cannot tell which is authoritative.**

---

## 6B. How to use this section

- **`F1` is implementation.** It is in your path whether you plan for it or not.
- **`F2` and `F3` are boundaries** — stated so you do **not** spend effort on them, and so a future
  reviewer does not mistake an honest limitation for an unclosed finding.
- **`F4` is a decision you must make** — fold it in, or hand it back. Either is fine; silence is not.
- **Carry every one of these into `M5-handoff.md` §5**, with your own verdict on which you closed.
  **Verify them against the tree first** — §5A records that M4's own seam list was already stale once.

---

## 7. When M5 is done

1. Run a fresh review round until one produces **no blocker and no high finding** (§9).
2. Verify the gate in-session, with **named artifacts on disk** — both run logs and **both final
   hashes**.
3. Amend any doc the change caused — **in the same change** (§5).
4. Write `docs/plans/M5-handoff.md` per `M5-COMPLETION-CONTRACT.md`, with the **markers**.
5. **Stop. Do not start M6.** The coordinator probes M5's completion and dispatches M6.

**The coordinator does not accept a summary.** It will re-run the gate, read your closing round's
review document back from disk with its frozen revision matching, count your reviewers, confirm every
finding is fixed or rejected in writing, confirm each gate condition has a named artifact, and confirm
no M6 work started.