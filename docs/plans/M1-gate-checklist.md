# M1 exit gate — checklist and evidence plan

**Authority:** `15-roadmap.md` §3.1's M1 row, verbatim:

> **A seeded headless run replays to an identical state hash, twice, in CI; dev overlay works and is
> absent from the production build.**

Two clauses, and each needs a **named artifact produced by the exact command**, read back from disk
(`AGENTS.md` §6). This file is the checklist so the gate is run once, completely, rather than
reconstructed from memory at the end.

## Clause 1 — "A seeded headless run replays to an identical state hash, twice"

| # | Requirement | Where | Status |
|---|---|---|---|
| 1.1 | `stateHash()` exists, 64-bit FNV-1a or xxHash64, over `R-16.5`'s ordered inputs | `src/sim/hash/**` | T6, in flight |
| 1.2 | Hash covers: tick counter; component stores in **ascending entity-index order**, `=hashed` fields only; run-state enum; player level and XP; the **four gameplay RNG stream states (indices 0–3)** | `src/sim/hash/**` | T6 |
| 1.3 | **`STREAM_COSMETIC` (index 4) is excluded** (`R-16.5`, `R-16.1`'s table row 4) | `src/sim/hash/**` | T6 |
| 1.4 | Replay harness: load a tape, drive `stepSimulation`, compare `stateHash()` across two runs | `tests/determinism/**` | T8 |
| 1.5 | **The gate's vacuity control**: a third run with a **mutated tick** must produce a **different** hash. Without it the gate passes on a constant hash | `tests/determinism/**` | T8 |
| 1.6 | The test runs under the §10 row's command: `pnpm run test:determinism` | `package.json` | T1 landed the script; **suite still empty** (`AGENTS.md` §10 says so) |
| 1.7 | The tape format is locked and the decision recorded where `02` Deferred item 5 puts it | `tests/harness/tape.ts` (M0's) + `02` | T8 |

**The evidence artifact for clause 1** is the pasted output of `pnpm run test:determinism` showing
both runs' identical hashes **and** the mutated-tick run's different hash. A pass with no mutation
control is not evidence — `R-16.5` says so and `15` §5 M1 repeats it.

## Clause 2 — "dev overlay works and is absent from the production build"

| # | Requirement | Where | Status |
|---|---|---|---|
| 2.1 | Overlay exists as **DOM/HTML, not R3F** (`15` §5 M1's Non-goals) | `src/ui/debug/**` | T9 |
| 2.2 | It reads the **L5 view-model**, never the sim directly (`AGENTS.md` §3) | `src/ui/debug/**` | T9 |
| 2.3 | It **never feeds state back** into the sim; stepping *drives* `stepSimulation`, never mutates sim state | `src/ui/debug/**`, `src/app/dev/**` | T9 |
| 2.4 | Deliverables: tick counter, current state hash, named stream states, per-system timing against `13` §3, entity/pool counts, **hash-diff view** | `src/ui/debug/**` | T9 |
| 2.5 | Gating per `D-11` (M0 Task 7's decision): build-time flag for heavy instrumentation + narrow read-only overlay behind a URL parameter. **Read `D-11`; do not invent a third mechanism** | config | T9 |
| 2.6 | **Production build contains no dev overlay — asserted by grepping the built output, not by inspection** (`15` §5 M1, line 629) | `dist/` | T9 |
| 2.7 | `Q-18`: `ui/debug` and `app/dev` are absent from `10` §3.1 — create them as ordinary children of existing L5/L6 paths | `src/ui/debug/**`, `src/app/dev/**` | T9 |

**The evidence artifact for clause 2** is `pnpm run build` followed by a **grep of `dist/`** showing the
dev flag's absence. **Grepping the source is not this check.**

## Gate-eligibility preconditions (`AGENTS.md` §7.1)

1. Gate passes per the row above, with a named artifact from the exact command.
2. Headless suite passes **in this session** (`pnpm run test`), pasted.
3. **Browser evidence:** `14` §15.6 says M1 is **the only milestone with no browser surface**, and
   explicitly: *"A future reader should not 'close the gap' by adding one."* So M1 is reported as
   **"complete-sim / unverified-render"** and is **not push-eligible on a headless pass alone** — the
   owner accepts it explicitly.
4. **Review round closed** per §9: no blocker and no high finding outstanding. Every finding **fixed,
   or rejected in writing with the quoted line and the counter-argument.**
5. Design docs describe reality (§5); doc amendments landed in the same change.
6. Working tree holds nothing unrelated; no other writer active on staged files.

## Outstanding findings that must be dispositioned before the gate can be called closed

| Finding | Severity | Disposition |
|---|---|---|
| `M0.5-6` — IR-9 lint missed `src/services/clock/**` | High | **FIXED** by T10, verified post-merge |
| `freeHandle` duplication unpinned (`M1-dispatch-log.md`) | — | Considered by T6's reviewer |
| `M0.5-5` items 2, 3, 5, 7 — design doc conflicts | doc-owner | **Owner's ruling**; none blocks M1 |
| `M0.5-4` — `pnpm run format` red | — | **FIXED** by T0, verified |

## Reviews still owed

Per `AGENTS.md` §2, one change is authored once and reviewed once by a session that did not author it.
So far **only T1 has been reviewed**. Owed: T2, T3, T4, T5, T10 — and T6, T7, T8, T9 as they land.
**Reviewers take task numbers 91–99** (the `oc/task-N` branch namespace collides otherwise), and their
inputs must be **copied into their own worktree** (`M1-dispatch-log.md`'s R2 lesson).


---

# GATE RUN — measured on merged `dev` @ `b755657`

Every line below was **run in this session and read back from disk** (`AGENTS.md` §6). Nothing here is
a worker's self-report.

## Clause 1 — "A seeded headless run replays to an identical state hash, twice" — **PASS**

**Exact command:** `pnpm run test:determinism` (the §10 row's command, per `AGENTS.md` §7.1 item 1).

```
 ✓ tests/determinism/golden-tape.test.ts (1 test) 3ms
 ✓ tests/determinism/replay.test.ts (7 tests) 5ms
 Test Files  2 passed (2) | Tests  8 passed (8)
```

The suite's eight tests cover the clause and its controls:

| Test | What it establishes |
|---|---|
| `replaying the tape reproduces its recorded expectedHash exactly` | the golden tape's hash is reproducible |
| **`run A and run B: two replays of one tape hash identically`** | **the clause's literal claim** |
| **`the vacuity control: a mutated tick produces a DIFFERENT hash`** | **the hash is not a constant** |
| `a tape with an extra input frame diverges — inputs are actually consumed` | input is really fed to the sim |
| `a harness that never calls stepSimulation cannot hash like a real replay` | the stepping is load-bearing |
| `refuses to replay a tape against content with a different version` | `R-16.8` is enforced |
| `the committed golden.bin is byte-identical to a fresh build` | the tape format is locked |

**Non-vacuity, verified independently by the coordinator** — I mutated the harness to skip
`stepSimulation` entirely:

```
$ (stepSimulation(sim, 1, fixture.tape.at(tick))  ->  void tick;)
  Test Files 2 failed (2) | Tests 5 failed | 3 passed (8)
```

**A gate that cannot fail is not a gate.** This one fails loudly when the mechanism is removed.

## Clause 2 — "dev overlay works and is absent from the production build" — **PASS, both directions**

`15` §5 M1 requires this be asserted *"by grepping the built output for the flag, not by inspection"*.

**Direction 1 — the production build (the clause's literal claim):**

```
$ rm -rf dist && pnpm run build          # exit 0
$ grep -rq "horden-dev-overlay" dist/    # exit 1  -> ABSENT -> PASS
```

**Direction 2 — the control, which makes direction 1 mean something:**

```
$ rm -rf dist && NODE_ENV=development pnpm exec vite build --mode development
$ grep -rq "horden-dev-overlay" dist/    # exit 0  -> PRESENT -> PASS
```

**`AGENTS.md` §6's "test both directions" is the reason direction 2 exists.** Direction 1 alone cannot
distinguish *"correctly gated out"* from *"never built in the first place"* — the same one-directional
trap M0 recorded. Direction 2 proves the marker **is** produced when the gate is open, so direction 1
is measuring the gate and not an absence of code.

**"Overlay works"** is carried by `src/ui/debug/overlay.test.ts` (5 tests), which the coordinator
mutation-tested: replacing `renderDebugOverlay`'s body with an empty return fails **all 5**.

## Gate-wide commands, on merged `dev`

| Command | Result |
|---|---|
| `pnpm run lint` (eslint + depcruise + **prettier --check**) | **0** |
| `pnpm run typecheck` | **0** |
| `pnpm run test` | **0** — **35 files / 241 tests** |
| `pnpm run test:determinism` | **0** — 2 files / 8 tests |
| `pnpm run build` | **0** — `dist/` produced |
| `pnpm run test:browser` | **0** — **5 passed**, incl. M0's four vacuity controls |

## `AGENTS.md` §7.1's six push conditions

| # | Condition | State |
|---|---|---|
| 1 | Milestone gate passed, named artifact, exact command | **MET** — both clauses, above |
| 2 | Headless suite passes in this session | **MET** — 35/241, pasted |
| 3 | Browser evidence per `14` §15 | **`14` §15.6: M1 is the only milestone with NO browser surface**, and explicitly says *"A future reader should not 'close the gap' by adding one."* M1 is **complete-sim / unverified-render** and **NOT push-eligible on a headless pass alone.** M0's browser suite still passes 5/5, so nothing regressed. |
| 4 | Review round closed (§9: no blocker, no high finding) | **NOT MET** — round 1 produced U1 (High), U2 (High), U3 (Medium). U1/U2/U3 are **FIXED** and verified. **Round 2 has not run**, and T2/T3/T4/T5/T6/T7/T8/T9/T10/T11/T12 have not each been reviewed. |
| 5 | Design docs describe reality; amendments landed in the same change | **MET** — §10's determinism row amended by T8; `02` §10.3 + `14` §3 tape format; `10` §3.1/§3.2 gained `ui/debug` and `app/dev` with `C21` recording `Q-18` |
| 6 | Tree holds nothing unrelated; no other writer active | **MET** — no workers in flight at gate time |

**Verdict: the gate PASSES; the review round has NOT closed; M1 is therefore not push-eligible yet.**


---

# ROUND-2 FIXES LANDED — gate re-verified @ `e9c5920`

Review round 2 produced **two High findings**, both about the gate's validity rather than the code's
behaviour. Both are now **fixed and verified by the coordinator's own reproductions.**

## A-H1 — four `=hashed` fields the hash could not see — **FIXED (T13)**

`stateHash` now folds `world.budget.budget`, `world.run.runTimeS`, `world.run.outcome` and
`world.run.regionIndex`. **My own blind-spot probe, re-run on the fix:**

```
BEFORE (b755657):                         AFTER (T13):
runTimeS=999       -> UNCHANGED            runTimeS=999       -> hash CHANGED
regionIndex=7      -> UNCHANGED            regionIndex=7      -> hash CHANGED
budget.budget=4242 -> UNCHANGED            budget.budget=4242 -> hash CHANGED
                                           outcome=victory    -> hash CHANGED
```

**The durable half of the fix is `WORLD_FIELD_PLACEMENT`**, declared
`satisfies Record<keyof World, WorldFieldPlacement>` — so an unclassified `World` member is now a
**type error**, exactly as `satisfies StoreName` already made a missing store one. **I verified this is
not decorative** by injecting a bogus key:

```
src/sim/hash/hashed-fields.ts(128,3): error TS2353: Object literal may only specify known
properties, and '__bogusNonWorldField' does not exist in type
'Record<keyof World, WorldFieldPlacement>'.
```

So the next `World` field cannot become a silent blind spot. **That is the real fix** — the four fields
were the symptom.

## C1 — the gate passed with the entire store fold deleted — **FIXED (T14)**

**The reproduction, before and after, on the identical mutation:**

```
BEFORE (b755657):  delete the store fold  ->  pnpm run test:determinism  ->  8 passed (8)   *** GREEN ***
AFTER  (e9c5920):  delete the store fold  ->  pnpm run test:determinism  ->  6 failed | 7 passed (13)
```

The harness now seeds entities into real `SoAStore`s before replay (`tests/harness/component-seed.ts`),
so the replayed world is non-empty and `R-16.5`'s component-store clause is **load-bearing for the
gate** instead of untested by it. A new `tests/determinism/store-fold.test.ts` pins it.

## C2 — clause 2's absence half was a manual claim — **FIXED (T14)**

`tests/harness/dev-overlay-build.test.ts` runs a **real Vite build** via Vite's JS API and greps the
emitted bundle, asserting **absence** in production and **presence** with `NODE_ENV=development`, plus a
positive control that each build emitted JS. The check now survives the session.

## Smaller findings — all closed

| Finding | Disposition |
|---|---|
| C3 (Low) — marker literal duplicated in the dev entry | **FIXED** — `dev-entry.ts` imports `DEV_OVERLAY_MARKER` |
| B-1 (Medium) — `PoolRegistry.kinds` leaked its internal array | **FIXED** — returns `Object.freeze([...orderedKinds])`. I confirmed the defect first: `kinds.push("INJECTED_KIND")` mutated the registry's live state. |
| B-2 (Low) — `Pool.release()` was O(capacity) via `indexOf` | **FIXED** — construction-time identity index, O(1), no hot-path allocation |
| A-M1 (Medium) — `world.handles` not hashed | **DISPOSITIONED** — T13's manifest now *classifies* it: `handles: { excluded: "handle index/generation table; entity identity is folded via the stores' rows" }`, under the same type-enforced exhaustiveness. **A reasoned, recorded exclusion rather than a silent omission.** |
| A-L1 (Low) — `pools`/`queues` had no hash decision | **DISPOSITIONED** — same mechanism; every `World` member now carries an explicit classification. |
| C4 (Info) — clause 1 read stronger than it was | **FIXED IN SUBSTANCE** by C1 — the reading is now true. |

## ⚠️ A real merge conflict, resolved by regenerating rather than by choosing

T13 and T14 **each regenerated `golden.bin`** against their own version of `stateHash` — T13 changed
the fold, T14 changed the harness's seeding. Merging produced a **binary conflict in the tape**, and
neither branch's tape was correct for the merged fold.

**Resolution:** took one side only to get a consistent tree, then ran the documented generator
(`WRITE_GOLDEN=1`) against the merge result, and **re-confirmed the gate still catches the deleted
store fold** — which it does (6 of 13 fail). **Choosing either branch's tape would have produced a
repo whose golden disagreed with its own hash.** The 370-byte size was unchanged, which is exactly why
this needed measuring rather than eyeballing.

## Final gate state @ `e9c5920`

| Command | Result |
|---|---|
| `pnpm run lint` | **0** |
| `pnpm run typecheck` | **0** |
| `pnpm run test` | **0** — **37 files / 258 tests** |
| `pnpm run test:determinism` | **0** — 3 files / 13 tests |
| `pnpm run build` + `grep dist/` | **absent (exit 1) -> PASS** |
| dev-flagged build + `grep dist/` | **present (exit 0) -> PASS** |


---

# REVIEW ROUNDS 5–7 AND THE GUARD LINEAGE — state @ `19f8ecf`

## What rounds 3–7 actually found, and why it kept finding things

Five successive rounds each found a **High** finding in the same guard, and **none was a false
positive** — I reproduced the High ones myself. The sequence is instructive:

| Attempt | Guard design | Defeated by |
|---|---|---|
| 1 | type-level `satisfies Record<keyof World, …>` | the fold never read the manifest — classify-and-unfold compiled clean |
| 2 | behavioural mutator registry | a dishonest mutator; removing a field from **both** manifest and registry |
| 3 | the fold **consumes** the manifest | `rng`'s paths had no design transcription |
| 4 | hand-typed `DESIGN_*` literals | **the literal can be edited with the thing it transcribes** |
| 5 | a design reader for **3** lists | **2 of 5 lists were still hand-typed** |
| 6 | a design reader for **all 6** lists | *round 8 is testing this now* |

**The lesson worth carrying into every later milestone:** the durable guard is the one whose reference
is **not authored by the party being checked**. Guards 1–4 all added a parallel data structure; each
new structure was the next hole. **Guard 5 was the first to read  from disk**, and it is
the first that an adversarial reviewer could not crack — the failure moved from *"the guard is fake"* to
*"the guard's coverage is incomplete"*, which is a much smaller and more tractable class.

## Every attack ever used, re-run on merged `dev` @ `19f8ecf`

| # | Attack | Result |
|---|---|---|
| 1 | classify a `World` member hashed, never fold it | **4 typecheck errors** |
| 2 | remove `Health.health` from the manifest | **3 failed** |
| 3 | drop `["STREAM_CHOICE"]` from `rng.paths` | **3 failed** |
| 4 | delete the store fold | **6 failed** (of 13) |
| 5 | `regen` attack — manifest + transcription + mutator | **2 failed** |
| 6 | remove a `World` member from the manifest | **3 failed** |

**All six fail.** Also verified: removing a `02` §2.2 row from the **design** and the manifest together
is *not* a defect (both trace to the design, correctly); the case that matters — **manifest disagreeing
with the design** — fails as it should.

## T19's honest scoping

The one hand-maintained element left is a **single documented alias** (`RUN_PHASE_ALIAS`: `R-1.14` →
`phase`), because `02` §7.4 step 3 names the phase enum **by its rule ID, not by the field name**.
That is reported rather than hidden, and it is the same alias treatment §7.4.1's prose already needed.
**If the design later backticks the field name directly, the alias becomes redundant but stays correct.**


---

# ✅ M1 REVIEW ROUND CLOSED — 8 rounds, 9 findings, gate verified @ `48b2754`

## The closing verdict

Round 8, the final adversarial pass, returned **no blocker and no High finding**:

> **I could not defeat attempt 6 as a manifestation of the guard's stated property.** All six prior
> attacks fail as the coordinator reports. I found **one Medium finding** … and **no High finding**.

**Per `AGENTS.md` §9 — *"A review round ends when a round produces no blocker and no high finding"* — the
M1 review round is closed.**

## §7.1 push-eligibility — honest assessment

| # | Condition | State |
|---|---|---|
| 1 | Milestone gate passed, named artifact, exact commands | **MET** — clause 1 `test:determinism` 13/13; clause 2 both directions (production `dist/` grep exit 1 = absent; dev-flagged build = present) |
| 2 | Headless suite passes this session | **MET** — lint 0, typecheck 0, **39 files / 347 tests** |
| 3 | Browser evidence per `14` §15 | **complete-sim / unverified-render** — `14` §15.6: M1 is the one milestone with no browser surface. `test:browser` passes 5/5 (M0's controls). **NOT push-eligible on a headless pass alone; the owner accepts it explicitly.** |
| 4 | Review round closed per §9 | **MET** — round 8: no blocker, no High finding |
| 5 | Design docs describe reality | **NOT MET — `Q-20` open.** `R-16.5` names **five** ordered hash inputs; `02` §7.4 has **six** (a "step 2b"). The design set disagrees with itself and needs the owner. |
| 6 | Nothing unrelated staged; no other writer active | **MET** — tree clean, no dispatches running |

**Conclusion: M1 is NOT push-eligible — condition 5 fails and condition 3 requires explicit owner
acceptance.** Both are owner decisions, not engineering gaps, and both are filed with the evidence
needed to decide them (`Q-20`, plus `Q-21` and `Q-22`).

## The gate, and why it is now trustworthy

M1's gate clause 1 originally **passed with the entire component-store fold deleted** (round 2). It now
fails on **six distinct attacks**, the strongest being a per-field omission:

| # | Attack | Result |
|---|---|---|
| 1 | classify a `World` member hashed, never fold it | 4 typecheck errors |
| 2 | remove `Health.health` from the manifest | 3 failed |
| 3 | drop `["STREAM_CHOICE"]` from `rng.paths` | 3 failed |
| 4 | delete the store fold | 6 of 13 failed |
| 5 | `regen` attack (manifest + transcription + mutator) | 2 failed |
| 6 | remove a `World` member | 3 failed |

**The guard lineage, and the lesson for M2 onward:**

| Attempt | Guard | Defeated by |
|---|---|---|
| 1 | type-level `satisfies` | the fold never read it |
| 2 | mutator registry | a dishonest mutator; editing both halves |
| 3 | fold consumes the manifest | `rng` paths untranscribed |
| 4 | hand-typed `DESIGN_*` literals | the literal edits with the thing it transcribes |
| 5 | design reader, 3 lists | 2 lists still hand-typed |
| 6 | **design reader, all 6 lists** | **round 8 could not defeat it** |

**The durable guard is the one whose reference is not authored by the party being checked.** Every
earlier attempt added a parallel data structure and the structure was the next hole. **Carry this into
M2: when a rule needs enforcement, read the enforcing input from an artifact the implementer does not
own.**

## Open owner questions

| ID | Question | Blocks |
|---|---|---|
| `Q-20` | `R-16.5` five inputs vs `02` §7.4 "step 2b" | **M1 push** (§7.1 cond. 5); M2+ (fold order is frozen into every golden) |
| `Q-21` | should `EntityTable.generations` be hashed? | M2 — answer before the first entity-destroying system |
| `Q-22` | should the suite guard against edits to its own guard source? | nothing (standing judgement) |
| `Q-17`, `Q-18`, `Q-19`, `M0.5-5` items 2/3/5/7/8 | carried from earlier | as recorded |
