# M1 review round 5 — adjudication

Round 5 attacked **attempt 3** of the manifest guard. I told it to assume a third defeat existed,
because attempts 1 (type-level) and 2 (behavioural) had both fallen. **It found one High finding — and
the finding is narrower than either previous defeat.**

## G-H1 (High) — the `rng` member's stream paths have no design transcription — **UPHELD**

**The mechanism of attempt 3 works, and the reviewer said so precisely.** The fold
(`state-hash.ts:174-187`) walks `WORLD_FIELD_PLACEMENT` and folds each declared path, so a member
**is** tied to its own declared paths. That closes the "classified but unfolded" class.

**The remaining gap is narrower: *which* paths a member must declare is only enforced where a
hand-transcribed design list exists.**

| Member | Path set pinned to the design? | Evidence |
|---|---|---|
| stores (per-store fields) | **Yes** — `DESIGN_HASHED_FIELDS` literal | `hashed-coverage.test.ts:389` |
| `run` sub-fields | **Yes** — `DESIGN_RUN_SUBFIELDS` literal | `:445` |
| `budget`, `tick`, `contentVersion` | **Yes** — explicit per-field tests | `state-hash.test.ts` |
| **`rng` streams** | **NO — nothing transcribes them** | confirmed by me |

`REQUIRED_WORLD_KEYS` derives the required mutator set **from the manifest's own `paths`** — so
deleting a path removes the requirement in the same step, and deleting the orphaned mutator satisfies
the "no extras" check too. **The "no two hashed members fold the same world location" check skips every
entry with a `reader`, and `rng` has one — so it never constrains `rng` at all.**

**This is the same "remove from both" shape that defeated attempt 2**, surviving in exactly one member.

**I verified the structural claim myself**, which is what matters more than re-running the editor
steps: there are design transcriptions for stores (`:389`), for run sub-fields (`:445`), and per-field
tests for `tick`/`budget`/`contentVersion` — **and none for `rng`**. I also confirmed the design names
all four streams explicitly, so the fix is available:

- `01-core-rules.md:817` and `:830` (`R-16.5`: *"the four gameplay RNG stream states (indices 0–3)"*)
- `02-simulation.md:404`: *"the four gameplay RNG stream states (`STREAM_SIM`, `STREAM_COMBAT`,
  `STREAM_LOOT`, `STREAM_CHOICE`)"*

**My attempts to reproduce the exact two-edit attack were inconclusive.** My first attempt used a regex
that broke the test file's syntax (`Transform failed with 1 error`), and my second removed the wrong
line range (18 typecheck errors). **I am recording that honestly: the reviewer's `95 passed (95)`
result is its measurement, not mine.** I did not reproduce it, and the finding does not depend on my
reproduction because **the structural gap it names is visible by inspection** — the transcription
table above is checkable without running anything.

## The severity trend across five rounds — worth recording

| Round | Defect | Class |
|---|---|---|
| 2 | the gate passed with every component store deleted | **gate was blind** |
| 3 | four `=hashed` fields unfoldeable + the type guard was decorative | **real state invisible** |
| 4 | three ways to defeat the behavioural guard | **guard defeatable** |
| 5 | one member's paths lack a design transcription | **guard incomplete in one place** |

**Each round's defect is smaller and more specific than the last.** Round 2's would have shipped a
broken determinism gate to the owner; round 5's is a single transcription missing for one member, with
a fix that is mechanical because the design already states the correct list. **That is what convergence
looks like**, and it is why five rounds was the right investment rather than three.

## Checks that PASSED (the reviewer's own evidence)

The reviewer reported, each with its command: the manifest-vs-`02` §2.2 member comparison, the
per-store field transcription, the F-3 run sub-field transcription, the golden tape being a real
golden, and the deleted-store-fold mutation still failing the gate. **No other High findings.**

## Round status per `AGENTS.md` §9

**Round 5 does NOT close** — one High finding. **The fix is dispatched as T17.**

## Status of the open items

| Item | State |
|---|---|
| Gate (round 2) | **fixed, verified** — 13/13; a deleted store fold fails 6 of 13 |
| Four unfoldeable fields (round 3) | **fixed, verified** — each mutation moves the hash |
| Type guard decorative (round 3) | **fixed** — replaced by attempt 3 |
| Attempt-2 defeats F-1/F-2/F-3 (round 4) | **fixed, verified** — all three attacks now fail |
| `rng` paths untranscribed (round 5) | **dispatched as T17** |
| `R-16.5` vs `02` §7.4 "step 2b" | **owner question Q-20** — blocks push-eligibility (§7.1 cond. 5) |
| `EntityTable.generations` folded? | **owner question Q-21** — blocks M2's first entity-destroying system |
