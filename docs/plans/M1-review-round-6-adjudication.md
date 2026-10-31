# M1 review round 6 — adjudication

Round 6 re-verified all four previously-fixed attacks (**all hold**) and then **found a fifth that
works**. I reproduced it myself on merged `dev`.

## Re-verification of the four fixes — all confirmed by the reviewer

| Attack | Requirement | Result |
|---|---|---|
| 1 — classify a `World` member hashed, never fold it | `pnpm run typecheck` errors | **HOLDS** |
| 2 — remove `"health"` from `HASHED_FIELDS.Health` | hash tests fail | **HOLDS** |
| 3 — drop `["STREAM_CHOICE"]` from `rng.paths` | hash tests fail | **HOLDS** |
| 4 — delete the store fold | `test:determinism` fails (6 ≥ 5) | **HOLDS** |

## H-1 (High) — the transcription can be edited together with the thing it transcribes — **UPHELD, REPRODUCED BY ME**

**The attack.** `02-simulation.md:418` mandates `Health` → *"Yes — all fields"*, and `:238` lists
`regen` as a Health field. So `Health.regen` is a design-mandated hash input. Three edits:

1. drop `"regen"` from `HASHED_FIELDS.Health` (the manifest);
2. drop `"regen"` from `DESIGN_HASHED_FIELDS.Health` (the **transcription** — so it agrees with the
   broken manifest);
3. delete the `"Health.regen"` mutator entry.

then regenerate the tape with the documented `WRITE_GOLDEN=1` workflow.

**My reproduction, on merged `dev`:**

```
$ grep -c regen src/sim/hash/hashed-fields.ts        -> 0    (no longer hashed)
$ pnpm exec vitest run <hash tests>                  -> Tests 98 passed (98)
$ pnpm run test                                      -> Test Files 38 passed (38) | Tests 331 passed (331)
$ pnpm run test:determinism                          -> Tests 13 passed (13)
```

**Every gate green, with a design-mandated hash input unfolded.** A run whose `regen` diverges would
replay to a different state and hash identically — **exactly the defect class (C1, D-H1, G-H1) this
entire guard lineage exists to prevent.**

**Why the tape check could not see it — a detail worth keeping.** `golden.bin` is **370 bytes before and
after**. The recorded hash changed; the file **length** did not. So a size-based check on the fixture is
blind here, and I verified that observation rather than assuming it.

**A near-miss the reviewer recorded, which is the informative part.** It first tried the same attack with
`health` instead of `regen`, and **that one did not work**. So the attack is not "any field" — it
requires that the field's removal not be independently observable elsewhere. **Reporting the near-miss
is what makes the successful attack credible.**

## The structural diagnosis — the reviewer got this exactly right

> A transcription's *entire stated purpose* … is to be "the independent reference" that "ties [the
> manifest] to the design". **A reference that can be edited together with the thing it references, with
> no check that either matches `02-simulation.md`/`R-16.5`, is not independent — it is a second copy that
> agrees by construction.** The three prior defeats were each closed by adding a transcription; **this
> defeat shows a transcription alone does not close the class.**

**The chain is `design doc → transcription → manifest → fold`, and it is broken at its first link.**
Everything downstream is verified against something a human typed; **nothing verifies the human's typing
against the design.** Four rounds of adding guards all added links *after* the broken one.

**The missing mechanism: something must read the design documents and validate the `DESIGN_*` literals
against them.** That is the only shape that closes this class, because it is the only one where the
reference is not authored by the party being checked.

## Round status per `AGENTS.md` §9

**Round 6 does NOT close** — one High finding. **Dispatched as T18.**

## Honest cumulative position

| Item | State |
|---|---|
| Round 2 — gate blind to the store fold | **fixed, verified** (13/13; a deleted fold fails 6) |
| Round 3 — four unfoldeable fields; decorative type guard | **fixed, verified** |
| Round 4 — three defeats of the behavioural guard (F-1/F-2/F-3) | **fixed, verified** — all three attacks now fail |
| Round 5 — `rng` paths untranscribed (G-H1) | **fixed, verified** — attack now fails |
| Round 6 — the transcription is not independent (H-1) | **dispatched as T18** |
| `R-16.5` vs `02` §7.4 "step 2b" | **owner question Q-20** — blocks §7.1 condition 5 |
| `EntityTable.generations` folded? | **owner question Q-21** — blocks M2's first destroyer |

**Six rounds, six findings, each narrower than the last but this one is the most *fundamental*** — it is
not a missing check but a broken foundation under all the checks. **T18 is the highest-leverage fix in
the milestone**, because until the design link is machine-checked, every future guard added downstream
inherits the same weakness.

---

# H-1 FIX LANDED — verified @ `f438418`

## T18 built a real design reader — and the decisive test passes

`tests/unit/sim/hash/design-hash-transcription.ts` reads `docs/design/02-simulation.md` and
`docs/design/01-core-rules.md` **from disk** (`readFileSync`) and parses three lists:
`02` §7.4.1's per-store `=hashed` table (resolved against §4.4's inline field declarations, so "all
fields" resolves to real field names), `R-16.5`'s stream range via `R-16.1`'s index table, and
`02` §7.4 step 5's four stream names.

**The reference is now the design text — not a literal the checked party can edit.**

**Non-vacuity is asserted by count**, which is what stops a parser that finds nothing from passing:

```
expect(declarations.size, "02 §4.4 must declare 21 stores").toBe(21);
expect(stores.size,       "02 §7.4.1 must decide 21 stores").toBe(21);
expect(streams!.length,   "R-16.5 must name four gameplay streams").toBe(4);
expect(streams!.length,   "step 5 must name four streams").toBe(4);
```

**The decisive reproduction — I re-ran the round-6 attack, which previously left every gate green:**

```
$ (drop "regen" from the manifest AND the transcription AND its mutator)
$ grep -c regen src/sim/hash/hashed-fields.ts            -> 0
$ pnpm exec vitest run tests/unit/sim/hash/
FAIL design-transcription.test.ts > ... > every store's =hashed field set equals the
                                          design's §7.4.1 decision
 Test Files  1 failed | 2 passed (3) | Tests  1 failed | 104 passed (105)
```

**The attack is dead**, and it died to a test whose expected value was read out of the design document
rather than typed by the author. That is the difference four previous fixes did not make.

## All five attacks, re-run on merged `dev` @ `f438418`

| # | Attack | Result |
|---|---|---|
| 1 | classify a `World` member hashed, never fold it | **4 typecheck errors** |
| 2 | remove `Health.health` from the manifest | **3 failed** |
| 3 | drop `["STREAM_CHOICE"]` from `rng.paths` | **3 failed** |
| 4 | delete the store fold | **6 failed** (of 13) |
| 5 | drop `regen` from manifest **and** transcription | **1 failed** — the design reader |

**Every attack that ever succeeded across six rounds now fails.** Design docs untouched
(`git diff --name-only -- docs/design/` empty).

## T18's honest scoping — recorded, not glossed

It machine-checked **three** lists and said which it did **not**: `02` §2.2's `World`-member list and
§7.4's run sub-fields keep their existing hand-typed checks (F-1/F-3) because they are not where the
reproduced attack landed, and parsing them would mean a general markdown parser the brief scoped out.
**A partial but real check beats a complete claim that is not** — and the limitation is stated in the
report rather than left for a reviewer to discover.

**Two residual fragilities it flagged, both correctly reported rather than worked around:**
- `02` §4.4's `StatusEffects` row is prose (*"fixed-size 12-instance inline array + count"*) with no
  comma list, and `Boss` reads `phaseFsm state` with a space. Neither is reached by an "all fields" row
  **today**, so neither breaks parsing — **but if a future §7.4.1 row says "all fields" for either, the
  extracted set would be the prose string.** That is a design-text change to make parseable, and it was
  reported rather than silently worked around.
- `R-16.5`'s sentence names a **range**, not the names; the reader takes the range from `R-16.5` and the
  names from `R-16.1`'s table. `02` §7.4 step 5 states the four names explicitly, so the second check is
  direct.

## Round-6 status

**H-1 is fixed and verified.** A round-7 verification pass is dispatched to confirm no new High finding,
which is what §9 requires before the round closes.
