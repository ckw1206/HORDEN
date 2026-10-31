# M1 review round 2 — adjudication

**Three reviewers, one frozen revision (`b755657`), three narrow slices.** Each got a `node_modules`
symlink seeded at dispatch (round 1's D2 fix) and an adversarial question to spend its budget on rather
than a reading list.

**This round found the most consequential defect of the milestone.** Adjudicated against the code, with
my own reproductions, not relayed.

## Verdicts

| Slice | Subject | Criteria | Findings | Coordinator verdict |
|---|---|---|---|---|
| A | `stateHash` + RNG streams | 5/5 PASS | 3 | **H1 UPHELD (High)** — reproduced; **M1 UPHELD (Medium)**; L1 UPHELD (Low) |
| B | `PoolRegistry` + round-1 fixes | 7/7 PASS | 2 | B-1 UPHELD (Medium); B-2 UPHELD (Low) |
| C | replay harness + overlay + **the gate** | 5/5 PASS | 4 | **C1 UPHELD (High — the gate)**; C2 UPHELD (Medium); C3/C4 Low/Info |

---

## A-H1 (High) — the hash cannot see four pieces of state `02` §7.4 declares must be hashed

**UPHELD, and reproduced by the coordinator.**

`02-simulation.md:405` states, verbatim:

> **Fields that must be `=hashed`** … `Portal.chargeTicks`, **spawn budget accumulator**, **`runTimeS`**,
> wave/boss/stage FSM state, **region index**.

`src/sim/hash/state-hash.ts` folds only `world.run.phase` for `R-16.5` step 3. `world.run.runTimeS`,
`world.run.regionIndex`, `world.run.outcome` and `world.budget.budget` are **not folded**, and
`hashed-fields.ts`'s manifest is **store-only**, so non-store world state has no home in the fold.

**Reproduced with a scratch test on merged `dev`:**

```
h0 = 55ac09971c2970fa
runTimeS=999       -> HASH UNCHANGED *** BLIND SPOT ***
regionIndex=7      -> HASH UNCHANGED *** BLIND SPOT ***
budget.budget=4242 -> HASH UNCHANGED *** BLIND SPOT ***
```

**Why this is the worst class of defect here.** `R-16.5`'s whole purpose is *"a replay test asserts the
hash at a fixed tick"* — a divergence detector. A hash that misses state does not produce a *wrong*
value; it produces a **confident green on a run that actually diverged**. `02` §7.4.1's own rationale
for hashing `Portal.chargeTicks` — *"omitting it hides portal-timing divergence"* — applies verbatim to
the spawn budget accumulator, which §7.4 names in the same sentence.

**Note it is a live inconsistency inside one document:** `02` §7.4 line 405 lists them as required;
`R-16.5`'s five-item order does not place them. That tension is real and is T6's own flagged concern —
**T6 reported it rather than silently resolving it**, which was correct. The reviewer is the second
independent party to reach it.

## C1 (High — the gate itself) — the determinism gate passes with the entire component-store fold deleted

**UPHELD, and reproduced by the coordinator.**

I deleted the whole store-fold loop in `state-hash.ts` (`if (storeName) continue;` at line 139):

```
$ pnpm run test:determinism
  Test Files  2 passed (2) | Tests  8 passed (8)      <- STILL GREEN
```

**A hash that ignores every component store passes M1's exit gate.** The reason is structural: M1
registers **no gameplay systems** (`REGISTRY` is empty — T4's deliberate, correct scope) and spawns no
entities, so the golden world is empty and the only state the gate actually exercises is
`contentVersion`, `tick`, `run.phase`, `progression`, and the four RNG stream states.

**So M1's gate clause 1 is real but narrower than it reads.** It genuinely proves: the same tape
replays to the same hash twice, the tape's stepping is load-bearing, inputs are consumed, the tape is a
committed golden, and the version guard fires. It does **not** prove the component-store fold works —
which is most of what `R-16.5` describes.

**This is not a code defect; it is a gate-coverage defect.** The property *is* covered —
`tests/unit/sim/hash/state-hash.test.ts` catches the same mutation (3 failures) — but the gate that
`15` §3.1 names does not, and `14` §6 says the hash-mutation test *"is now that assertion, run in
stage 3"*, i.e. **in the determinism stage**. The fix is to make the gate's tape carry entities, or to
add a store-populated case to the determinism stage, so the store fold is exercised there.

## C2 (Medium) — clause 2's "absent from the production build" half has no automated test

The **marker is live** (`overlay.ts:28` defines it, `:100` applies it as a class name), and "works" is
proven both directions by `dev-entry.test.ts:82-102`. But **no test and no CI greps `dist/`** —
`.github/workflows` does not exist. I verified both directions **manually** (production → exit 1,
`--mode development` → exit 0), which is why the gate is honestly reported as passing. **But a manual
verification does not survive the session**, and `AGENTS.md` §3 is explicit that a rule with no check
is dropped silently. **Upheld.**

## B and the remaining items — all upheld, none blocking

- **B-1 (Medium)** — `PoolRegistry.kinds` leaks its live internal array while the sibling registry
  freezes its equivalent. Real, small, fixable.
- **B-2 (Low)** — `Pool.release()` is O(capacity) via a linear identity scan on the hot path.
- **A-M1 (Medium)** — `world.handles` (the index/generation map and free-list, `R-16.7`) is not
  hashed. The reviewer **raised it for adjudication rather than asserting**, noting `R-16.5` does not
  name it and the free-list may be derivable. **Queued with A-H1**: whichever way `02` §7.4 is amended
  should settle both in one pass.
- **A-L1 (Low)** — `pools` and `queues` have no explicit hash decision, while §7.4.1 gives a Yes/No row
  for all 21 stores. The "no silent omissions" argument should hold for the whole world, not stores only.
- **C3 (Low)** — the marker string is duplicated as a literal in the dev entry rather than imported.
- **C4 (Info)** — clause 1 reads stronger than it is; same subject as C1.

## Round status per `AGENTS.md` §9

> *"A review round ends when a round produces no blocker and no high finding."*

**Round 2 does NOT close.** It produced **two High findings**: A-H1 (missing hashed state) and C1 (the
gate does not exercise the store fold). Both are **gate-validity** issues — precisely the class that
must be fixed before a milestone's gate is called green, because the gate is what the owner will rely
on. Round 1's U1/U2/U3 remain fixed and verified.
