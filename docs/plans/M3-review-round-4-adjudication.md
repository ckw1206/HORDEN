# M3 review round 4 — adjudication

**Frozen revision `2559792`.** One reviewer, attacking round 3's fixes and the gate question.

---

## Confirmed sound — with instruments that vary what they claim to

**Reviewer 99's evidence is the best any round has produced, because each probe has a control arm that
would have failed under the opposite hypothesis.**

| Fix | Verdict | The instrument |
|---|---|---|
| **1 — the per-tick sort is gone** | **CONFIRMED** | `Array.prototype.sort` instrumented → **0 sorts / 1000 calls**; **the same instrumentation reports 1000 on the old fold** — so the probe varies |
| **1 — behaviour unchanged** | **CONFIRMED** | **500 random ascending modifier sets bit-identical, old vs new** |
| **3 — `Object.keys` fold order** | **CONFIRMED sound** | no live `Object.keys` on the fold path; the completeness guard **fires when a field is dropped** |
| **4 — the `perf-read-guard` flake** | **CONFIRMED not flaky** | **10 sequential + 40 concurrent runs, zero failures** |

**The sort instrumentation is the model §6 asks for:** it reports *1000* against the old implementation and
*0* against the new one, so a reading of 0 cannot be an artifact of the instrument.

**Fix 1's risk was the one I flagged** — removing a sort changes float accumulation order. **Reviewer 99
attacked exactly that** (500 random sets, bit-identical) rather than accepting the refactor's own claim.

---

## FALSIFIED — the exhaustiveness guarantee does not cover every field-wise projection

**Reviewer 99's finding, and I reproduced it.**

> *"the exhaustiveness guarantee does not cover every field-wise projection — **`AbilityInstance` and
> `RunState` can each gain a hash-relevant field with no compile error and no hash change**."*

**Confirmed by reading the manifest**, which holds a **bare string array with no link to the type**
(`hashed-fields.ts:68`):

```ts
AbilityInstance: ["cooldownLeft", "triggerKind"],
```

**And I verified the silence:** adding a **public** field to `AbilityInstance` produces **zero typecheck
errors**.

**So T55 closed the three records T55 was told about, and the class has at least two more members.**
`recordFoldFor<T>` is the right mechanism — **it was applied to three records and not to all of them.**

### What this means, stated precisely

**T55's fix is good and incomplete.** It is the tenth instance of the milestone's pattern, and this time the
instance is **in a fix I had already recorded as closing the class.** My own commit message said:

> *"make nested record folds exhaustiveness-checked, so a field added to `StatModifier`/`AppliedUpgradeCount`/
> `OrbState` is a compile error"*

**That is accurate about those three and reads like a class closure.** It was not one. **The reviewer checked
the ones I did not name.**

**The fix is mechanical: apply `recordFoldFor<T>` to every field-wise projection, and add a check that
enumerates them** — so the *next* projection cannot be added outside the mechanism. **T56.**

---

## The gate question: **REFUTED** — the recorded NOT MET is correct

**Reviewer 99 answered the question that decides M3's gate, and answered it in the direction that keeps the
gate unsigned:**

> *"no production path builds a loadout; **a 3000-tick natural run stays `slots=null`, level 1, XP 0**."*

**That is a 3000-tick probe against a natural run** — 50 simulated seconds in which the player earns nothing,
levels nothing, and is offered nothing. **It is the cleanest statement of M3's actual production status, and
it confirms the downgrade I made after round 3.**

**So M3's condition 2 is definitively `complete-sim / unverified-in-production`.** Not a suspicion, not a
disclosed gap — **measured: level 1, XP 0 after 3000 ticks.**

---

## Disposition

| Finding | Severity | Disposition |
|---|---|---|
| Fix 1 allocation removed, behaviour unchanged | — | **CONFIRMED** (instrumented + 500-case differential) |
| Fix 3 fold order | — | **CONFIRMED sound** |
| Fix 4 flake | — | **CONFIRMED not flaky** (50 runs) |
| **`AbilityInstance`/`RunState` unguarded** | **medium** | **dispatched — T56** |
| Condition 2 NOT MET | — | **CONFIRMED by measurement** |

**Round 4 produced no blocker and no high finding** — §9's closure condition. **But T56 changes source, so a
round 5 must review it.** **§9 does not exempt a fix from review; that is precisely how M2's round-2 closure
went wrong.**
