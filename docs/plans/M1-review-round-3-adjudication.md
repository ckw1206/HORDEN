# M1 review round 3 — adjudication

Round 3 was a **fix-verification round**: its job was to attack the two High findings round 2 produced,
because a fix round is where regressions and half-fixes hide. **Each reviewer was told to try to
falsify, and to report the mutations that FAILED to fail** — the informative ones.

## Verdicts

| Slice | Subject | Result |
|---|---|---|
| E | the C1 gate fix | **Could not falsify.** Six mutations tried, **all six caught**. Three findings, all Low/Medium. |
| D | the A-H1 hash fix | **Four-field fix correct; the mechanism is decorative.** 2 High + 1 Medium, all upheld. |

**Neither reviewer's result contradicts the other**, and the difference matters: E says the *gate* is
now real, D says the *manifest's exhaustiveness guard* is not load-bearing. Both are true at once.

---

## E — the round-2 High (blind gate) is genuinely closed — **UPHELD**

E reproduced the headline mutation (delete the row fold → **5 failed | 8 passed**) and then went
further, which is what I asked for. **The full table, including the mutations it expected to fail:**

| # | Mutation | Result | Caught? |
|---|---|---|---|
| 1 | delete row fold (`foldStore`) only | 5 failed / 8 passed | **Yes** |
| 1b | delete entire store block | 6 failed / 7 passed | **Yes** |
| 2 | skip **one** store (`Health`) | 5 failed / 8 passed | **Yes** |
| 3 | fold store name, skip its rows | 3 failed / 10 passed | **Yes** |
| 4 | ignore **one field** (`regen`) within a row | 3 failed / 10 passed | **Yes** |
| 5 | reverse entity iteration order | 3 failed / 10 passed | **Yes** |
| 6 | fold stores in **reverse** order | 3 failed / 10 passed | **Yes** |
| 7 | disable seeding (re-create the vacuity) | 6 failed / 7 passed | **Yes** |
| 8 | disable seeding **+** delete row fold | 6 failed / 7 passed | **Yes** |

**A gate that catches "all stores deleted" but not "one store deleted" would be much weaker than it
reads.** E tested exactly that class and the gate held. Mutations 4, 5 and 6 are the ones I most wanted
tested — a per-field omission, and an iteration-order dependence, are precisely the `AGENTS.md` §4
failure modes that a coarse gate would sail past. **All caught.**

**Its number discrepancy is explained, not an error.** I reported `6 failed` for "delete the store
fold"; E measured `5 failed`. Different mutations: E deleted the **row fold** (`foldStore`) and kept the
store-name string fold; I deleted the **whole store block** including the name. Both fail; neither
number was wrong. **Recorded because two apparently-conflicting measurements of the same claim is
exactly the shape of a real inconsistency, and it was worth resolving rather than averaging.**

## D — the A-H1 four-field fix is right, but its *mechanism* is a decoration — **BOTH UPHELD**

### D-H1 (High) — `WORLD_FIELD_PLACEMENT` has no code path to the fold — **REPRODUCED BY ME**

D's grep evidence, which I confirmed:

```
$ grep -rn "WORLD_FIELD_PLACEMENT" src/ --include=*.ts
src/sim/hash/index.ts:10:  WORLD_FIELD_PLACEMENT,          <- a re-export
src/sim/hash/state-hash.ts:13:  * ... (comment)
src/sim/hash/state-hash.ts:152: // `WORLD_FIELD_PLACEMENT.budget === "after-stores"` (comment)
```

**The fold is a hand-written sequence of `fnv1a64*` calls. The manifest is never read by it.** The
`satisfies Record<keyof World, …>` guard makes a *missing entry* a type error; it cannot make a *wrong
or unused entry* one.

**My own reproduction of D's Evidence B** — added `probeTop?: number` to `World`, classified it
`probeTop: "step3-run"` in the manifest, left it unfolded:

```
$ pnpm run typecheck                    -> exit 0, NO ERROR      (the guard is satisfied)
$ grep -c probeTop src/sim/hash/state-hash.ts -> 0               (never folded)
$ vitest run tests/unit/sim/hash/state-hash.test.ts -> 1 failed | 24 passed (25)
```

**So a developer can satisfy the exhaustiveness guard and still ship a `World` field the hash is blind
to — the exact A-H1 class the fix claims to have closed.** It is closed for *no entry*, not for a
*wrong entry*.

**Nuance I measured that D's write-up understates:** one test *did* fail in my run (`1 failed | 24
passed`). So the suite is not entirely blind here — some check reacted to a new uninitialised field.
**The finding stands** because the guard D attacked is the *type-level* one, and it demonstrably passes;
but I am recording the partial catch rather than repeating "the tests pass" when mine did not.

### D-H2 (High) — the amendment documented a divergence instead of reconciling it — **UPHELD**

`R-16.5` names **five** ordered inputs. `02` §7.4 as amended now has a **"step 2b"** — a sixth ordered
input — while the added note asserts the non-store state "is not a sixth step". **Step 2b is, by
construction, a sixth ordered hash input.** The amendment therefore records the disagreement rather
than resolving it, which is the opposite of what `AGENTS.md` §8 requires.

**This is a rulebook-class conflict** (`AGENTS.md` §1: the owner wins and consumers conform). `R-16.5`
is in `01-core-rules.md`, whose edits are a reviewed class. **I am not having a worker quietly rewrite
the rulebook to match its own implementation.**

### D-M1 (Medium) — the `handles` exclusion's stated reason is false — **UPHELD**

The manifest says handle identity "is folded via the stores' rows". **It is not.** The store fold folds
the occupied **slot index** and the `=hashed` field values; `EntityTable.generations[i]` — bumped on
`free`, checked by `isAlive`, and the currency of packed handles like `Target.targetHandle` — is never
folded. **A run whose handle generations diverged while store contents matched would hash identically.**
The exclusion may still be *correct* (round 2's A-M1 raised it for adjudication rather than asserting);
but the **stated reason is wrong**, and a wrong reason under a type-enforced guard is worse than no
reason because it looks settled.

## Round status per `AGENTS.md` §9

> *"A review round ends when a round produces no blocker and no high finding."*

**Round 3 does NOT close.** It produced **two High findings (D-H1, D-H2)** plus a Medium. E's slice
cleared cleanly, so the **round-2 gate defect is confirmed fixed**; the failure is now in the A-H1
**fix's mechanism and its doc amendment**, not in the gate.

**M1's position after three rounds:** the gate passes and is now genuinely load-bearing (E), but the
hash-blind-spot *class* is not yet structurally closed (D-H1), and the design set has an unresolved
`R-16.5` / `02` §7.4 ordering conflict (D-H2) that needs the rulebook's owner.


---

# ROUND-3 FIXES LANDED — verified @ `594681f`

## D-H1 (High) — the manifest is now load-bearing — **FIXED (T15), and I re-ran the defeating experiment**

T15 added `tests/unit/sim/hash/hashed-coverage.test.ts`: the hashed field set is **derived at runtime**
from `HASHED_FIELDS` and `WORLD_FIELD_PLACEMENT`, and for **every** field classified `hashed` the suite
mutates it and asserts the digest changes. Per-field mutations come from a registry; **a newly
classified field with no registry entry fails the suite loudly.**

**The decisive test — I re-injected the exact `probeTop` hole that defeated the type-level guard:**

| Check | Old guard (T13) | New mechanism (T15) |
|---|---|---|
| `probeTop` classified `hashed`, never folded | **typecheck exit 0 — guard satisfied** | **3 tests FAIL** |
| `grep probeTop state-hash.ts` | 0 — never folded | 0 — still never folded |
| Result | **shipped a blind spot** | **caught** |

The failing test names are exactly the property: *"mutating probeTop changes the R-16.5 hash"*, *"every
hash-reaching World member has a mutation"*, *"the mutation set covers exactly the hashed
classifications, no extras"*. **A  claim that is not true is now a red suite.** That is the
difference between a comment and a check (`AGENTS.md` §3).

T15 **chose the behavioural mechanism over the structural one**, and said why: it checks the output a
replay actually compares and needs no change to the fold's shape. **Verified: the four real fields
(`budget.budget`, `run.runTimeS`, `run.regionIndex`, `run.outcome`) still each change the hash.**

## D-M1 (Medium) — the false reason is corrected — **FIXED, with the residual escalated honestly**

The manifest no longer claims handle identity "is folded via the stores' rows". It now states what is
true: **the slot index is covered; `EntityTable.generations` is NOT folded** — and a test pins that.

**T15 could not fold generations and did not pretend otherwise.** Its stated reason is sound: `generations`
and `freeList` are private with no public accessor, `liveHandles()` exposes generations for live slots
only, and folding a new value into `R-16.5`'s hash domain **is a rulebook change**. So it corrected the
reason rather than silently altering the hash. **That is the right call** — `AGENTS.md` §8 says a wrong
design stops rather than diverges, and §6 says a worker's uncertainty is reported, not papered over.

**Filed as a follow-up: does `EntityTable.generations` belong in the hash?** A generation can plausibly
diverge without moving any store row (free + immediate realloc of a slot with no component rows). If it
should be folded, that needs (a) a public accessor on `EntityTable`, (b) a golden-tape regeneration, and
(c) possibly an `R-16.5` amendment. **Owner's call, queued with Q-20.**

## D-H2 (High) — NOT a worker's to fix — **ESCALATED as Q-20**

`R-16.5` names **five** ordered hash inputs; `02` §7.4 as amended has **six** (a "step 2b"). The
amendment recorded the divergence instead of reconciling it. **Both T13 and T15 were explicitly
instructed not to edit `01-core-rules.md`, and both complied** — T15 confirmed it with
`git diff --name-only` and flagged the conflict rather than resolving it.

**The underlying tension is real and is the design's, not the code's:** `02` §7.4's own
*"Fields that must be `=hashed`"\* prose lists the spawn budget accumulator, `runTimeS` and the region
index — **while `R-16.5`'s ordered list gives them no position.** The design set disagrees with itself.

**Queued as `Q-20` in `docs/plans/M0.5-followups.md` with three concrete resolution options and a
recommendation (option 1: amend `R-16.5` to name the world-level state, which is the only option that
leaves both documents true as written).** This needs the owner, and it **blocks M1's push-eligibility**
under §7.1 condition 5 even though the gate itself passes.

## Gate state @ `594681f`

| Command | Result |
|---|---|
| `pnpm run lint` / `pnpm run typecheck` | **0** / **0** |
| `pnpm run test` | **0** — **38 files / 320 tests** |
| `pnpm run test:determinism` | **0** — 3 files / 13 tests |
| `01-core-rules.md` | **untouched** (confirmed) |
