# M1 review round 4 — adjudication (the closing round that did not close)

Round 4 was dispatched to be the **closing round**: T15 had fixed D-H1, and §9 says a round closes when
it produces **no blocker and no high finding**. I asked the reviewer to attack the fix rather than
confirm it, and to **report the attacks that failed** — the informative ones.

**It found three High findings. The round does not close, and the reviewer was right to find them.**

## The structural insight — the reason this round was worth running

The reviewer named the root cause precisely, and it is the whole story:

> for **store** fields the fold consumes the manifest (`foldStore(..., hashedFieldsFor(storeName))`), so
> a store field cannot be classified-and-unfolded. For **`World` members the fold does NOT read
> `WORLD_FIELD_PLACEMENT` at all** — it is hand-written code … The coverage test only *reads* the
> manifest to decide what to mutate; **it never checks that the fold and the manifest agree.**

So T15's coverage test relates **two hand-written things to each other** (`WORLD_FIELD_PLACEMENT` and
`WORLD_MUTATIONS`) while the **fold itself** — the thing that actually decides the hash — is related to
neither. **Store fields are safe by construction; `World` members are safe only by the author's care.**
That asymmetry is the defect class, and it is now named.

---

## F-1 (High) — a dishonest mutator makes the coverage test vacuous — **UPHELD**

Add a `World` field, classify it `hashed`, and pair it with a mutator that moves an **already-folded**
field:

```ts
probeTop: (world) => { world.tick += 1; },   // read back: mutates tick, NOT probeTop
```

The per-field assertion `expect(h1).not.toBe(h0)` passes **because the digest moved for the wrong
reason**, and the "covers exactly, no extras" check passes because the key now appears on both sides.
**A `=hashed` field ships unfolded with a green suite.**

**My reproduction, and an honest correction to the finding's scope.** I re-ran it and got
`1 failed | 320 passed` — not the clean green the reviewer reported. The failing test was
*"classifies every World member, none unclassified"*, which fires because my probe key was not a real
member of the `world` object. **So the reviewer's bypass is real but requires a genuinely new `World`
member, not a manifest key alone** — a distinction its write-up does not draw, and one that matters for
who is actually at risk. **I am recording the narrower scope rather than repeating the broader claim.**

The reviewer's own framing survives: *"the test's guarantee reduces to 'the author wrote a mutator',
not 'the field is folded.'"* **That is correct**, and T15's four committed mutators are honest — F-1 is
a defect in the *guard*, not in the current hash.

## F-2 (High) — the manifest is unvalidated against `02` §7.4.1, so un-classification is silent — **UPHELD, REPRODUCED EXACTLY**

The expected field sets are derived **from the manifests the test is meant to police**. So the test can
check manifest/mutator *internal consistency* but never the manifest's agreement with **the design's
per-store table**. The store *names* are checked (21/21); the **fields per store never are**.

**I reproduced the reviewer's exact attack and its exact command** — remove `"health"` from
`HASHED_FIELDS.Health` **and** its mutator entry:

```
$ pnpm exec vitest run tests/unit/sim/hash/hashed-coverage.test.ts tests/unit/sim/hash/state-hash.test.ts
 Test Files  2 passed (2)
      Tests  86 passed (86)          <- GREEN
$ grep -c '"health"' src/sim/hash/hashed-fields.ts
0                                  <- 02 §7.4.1 marks it =hashed; it is now unfolded
```

**This is the same blind spot as D-H1, reached from the other side** — not *"classified but not
folded"*, but *"silently reclassified so the question cannot be asked."*

**A bound I measured that the finding does not mention.** I also ran the **full** suite on this
mutation: it fails `5 tests` and `pnpm run test:determinism` drops to `4 failed | 9 passed`. So
`Health.health` is *incidentally* protected by the determinism seed. **The reviewer's narrow claim is
exactly right** (the two hash test files cannot see it, and that is what it ran); the *class* is
nonetheless partially covered today by a test that was not written to guard it. **Both halves matter** —
the guard is absent, and relying on an incidental test is not the same as having one.

## F-3 (High) — group sub-fields are hand-listed and unvalidated — **UPHELD**

`handles` and similar group members list sub-fields by hand, with nothing tying the list to the
member's actual shape. Same class as F-2, one level down.

## Honest nulls — the parts the reviewer could not break, verified against the code

This is what makes the round trustworthy. It confirmed, **by reading the fold rather than the test**:

- **The four real fields are genuinely folded.** `state-hash.ts:153` folds `world.budget.budget`;
  `:161` `runTimeS`; `:162` `outcome`; `:163` `regionIndex`. The corresponding mutators each mutate
  **that exact field**. *"These four mutators are honest; the coverage test genuinely covers them."*
- **`01-core-rules.md` untouched** — `git diff e9c5920..HEAD --stat -- docs/` empty.
- **The corrected `handles` reason is true, not merely different** — verified against
  `state-hash.ts:111` (slot index folded) and `grep -n generations` (no match). **No finding.**
- **The "no extras" direction works** — which is *why* F-2's attack had to edit both halves.

---

## Round status per `AGENTS.md` §9

**Round 4 does NOT close.** Three High findings, all in the **guard** rather than in the hash's
behaviour. The honest position after four rounds:

| | |
|---|---|
| **The gate** (round 2's defect) | **Fixed and verified** — round 3's E tried six mutations, all caught |
| **The four missing fields** (round 2's defect) | **Fixed and verified** — each mutation moves the hash |
| **The manifest's *mechanism*** | **Still not load-bearing** — F-1, F-2, F-3 all UPHELD; the fold and the manifest are related by nothing but the author's care |
| **The design conflict** `R-16.5` vs `02` §7.4 | **Escalated as Q-20** — the owner's call, blocked from being fixed in code |

**The pattern across rounds 3 and 4 is worth recording.** Round 3 found that T13's type-level guard was
decorative; round 4 found that T15's *behavioural* replacement is decorative in three subtler ways. Each
fix was a real improvement — T15's test genuinely catches the naive attack that defeated T13 — but
**each time the guard was built out of hand-maintained parallel data, and each time the parallel data was
the hole.**

**The lesson, which should shape the fix:** the durable mechanism is the one **store** fields already
have — *the fold consumes the manifest* (`foldStore(..., hashedFieldsFor(storeName))`). A store field
**cannot** be classified-and-unfolded because there is no second source of truth to disagree with. The
correct fix for `World` members is the same shape: **make the fold read the manifest, or eliminate the
manifest as a separate source of truth.** Adding a third hand-maintained list (a mutator registry) is
what created F-1.


---

# ROUND-4 FIXES LANDED — verified @ `d62d6c9`

## The fix followed the lesson: construction, not a third parallel list

T16 made the fold **consume** `WORLD_FIELD_PLACEMENT`. Each entry is now a declarative descriptor
`{ hashed: true, step, paths }`; `stateHash` **names no  member at all** — it iterates
`WORLD_FOLD_STEP_ORDER` and folds every manifest member whose declared step matches. **Classification
and folding are the same object.** That is the property store fields already had and `World` members
did not.

## F-1 — closed **structurally** — verified by me

The decisive evidence is **where the manifest entry now appears**: in the *fold's own type*, not in a
test. Adding a hashed member with a path produces:

```
src/sim/hash/hashed-fields.ts(175,3): error TS2353: ... 'probeTop' does not exist in type
    'Record<keyof World, WorldMemberPlacement>'.
src/sim/hash/state-hash.ts(181,44): error TS2345: Argument of type '"probeTop" | readonly ["tick"] | ... 
    is not assignable to parameter of type 'WorldFieldPath'.
```

**`state-hash.ts:181` is the fold itself.** A member cannot be classified without the fold's machinery
seeing it — so there is no longer a "dishonest mutator" attack surface at all, because the mutator
registry is no longer the guarantee. **F-1 is closed by construction, not by a better hand-written list.**

## F-2 — closed — the reviewer's exact attack re-run by me

The attacker removes `"health"` from the manifest. **Before (T15): `86 passed`.** After (T16):

```
FAIL hashed-coverage.test.ts > ... > every store's =hashed field set equals the design's transcribed list
FAIL hashed-coverage.test.ts > ... > the mutation set covers exactly the hashed classifications, no extras
 Test Files  1 failed | 1 passed (2) | Tests  2 failed | 93 passed (95)
```

**The test that fires is named *"the manifest agrees with `02` §7.4.1"*.** T16 transcribed the design's
per-store field list **by hand into the test** — so the comparison is manifest-vs-**design**, not
manifest-vs-itself. That was the circularity F-2 identified, and it is gone.

## F-3 — closed — the run group's sub-fields are now checked against  §7.4

A dedicated describe block (`"the run group's sub-fields agree with 02 §7.4 (F-3)"`) compares the
manifest's run-group paths against the design's four run fields, which were previously hand-listed with
nothing to check them against.

## No regression

- **The gate still catches a deleted store fold** — my mutation → `6 failed | 7 passed (13)`.
- **Four real fields still move the hash.**
- **`01-core-rules.md` untouched** — confirmed with `git diff --name-only`.
- The behavioural mutation suite is **retained as additional evidence**, never the only guarantee.

## Final gate @ `d62d6c9`

| Command | Result |
|---|---|
| `pnpm run lint` / `pnpm run typecheck` | **0** / **0** |
| `pnpm run test` | **0** — **38 files / 329 tests** |
| `pnpm run test:determinism` | **0** — 3 files / 13 tests |
| production build + `grep dist/` | **absent -> PASS** |
| dev-flagged build + `grep dist/` | **present -> PASS** |
| `pnpm run test:browser` | **5 passed** |
