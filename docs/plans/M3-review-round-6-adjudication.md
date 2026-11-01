# M3 review round 6 — adjudication: the class closure is REAL

**Frozen revision `30c1711`.** One reviewer, asked to be **the fifth falsifier** of a claim that had been
falsified four times.

**Verdict: the closure is real for the enumerated class.** This is the first time in five attempts that the
experiment which killed the previous four came back **failing correctly**.

---

## The four experiments that killed T54/T55/T56 — re-run by an independent reviewer

| # | Experiment | T54/T55/T56 | **T57 at `30c1711`** |
|---|---|---|---|
| 1 | Delete the `orb` row from `NON_STORE_PROJECTION_SITES` | **0 typecheck errors, 170 tests green** | **TS1360 compile error** |
| 2 | Delete the `appliedSelections` `"exception"` row | — | **compile error** |
| 3 | Add `\| "reviewProbeSite"` to `ProjectionSiteName` with no row | — | **compile error** |
| 4 | Add a `*_FOLD` identifier to `state-hash.ts` with no manifests entry | — | **fails the count guard: `9 != 8`** |
| 5 | Add a field to `OrbState`, `StatModifier`, `AppliedUpgradeCount`, `RunState` | **0 errors (the T55 falsification)** | **compile error, all 4 records** |

**Every one of the four falsifying shapes is now caught.** The reviewer also checked the two things I flagged
as unverifiable and confirmed both:

- **The `"exception"` verdicts are honest** — *"Verified item 5 (no `KnockbackStateRow`/`RewardTagRow`
  interface exists)"*. So those rows are genuine exceptions, not holes with a reason attached.
- **The union is complete for the enumerated class** — *"item 1 (union completeness: the one sub-projection
  without a union row, the RNG stream list, is guarded by the design-transcription set-equality both ways)"*.

---

## Why this took five attempts, and what actually changed

| Task | Mechanism | The property it lacked |
|---|---|---|
| T54 | `satisfies Record<keyof RunProgression, …>` | **depth** — accepted any field list nested inside |
| T55 | `recordFoldFor<T>` on 3 records | **breadth** — covered the records it was told about |
| T56 | an enumeration of sites | **closedness** — `Record<string, …>` accepts any key |
| **T57** | **a named union** + `PROJECTION_MANIFESTS` + a manifest-enumeration test | **all three** |

**The single line that mattered:** changing `satisfies Record<string, …>` to
`satisfies Record<ProjectionSiteName, …>`. **The mechanism was right in T56; its key type was open.**
**Two of three previous failures were an `open` type accepting anything — including the one I had personally
verified and recorded as closing the class.**

---

## Two findings, both upheld, neither a blocker

**F1 (low-medium) — the debug-trace test exempts `slots*` from the "no invented paths" direction**, so an
invented `slots.*` path passes all four trace tests. **UPHELD.** T57 **disclosed this exemption itself** in
its concerns, which is why the reviewer could target it. **Low impact** — the *subset* direction still covers
every manifest-required path, so an omission cannot hide; only a **fabricated** path escapes.

**F2 (low) — a `detail` string is inaccurate.** `STORE_ROW_SITES.Transform.detail` claims *"no `TransformRow`
interface exists at M3"*, but a **different, render-side** `TransformRow` interface exists at
`snapshot/publish-render-snapshot.ts:73`. **UPHELD — and it is the fourth false-comment defect in this
milestone.** The claim is true of the **sim-side row** and false as written.

**Both are recorded as known limitations, not fixed.** Neither affects the hash, the gate, or any rule's
behaviour. **F2 is exactly the kind of thing this milestone keeps producing: a sentence that is *nearly*
right.** **I am recording it explicitly rather than letting a later reader trust it.**

---

## The gate measurement: **CONFIRMED A THIRD TIME**, with a control

```
3000-tick natural run: slots=null, level 1, xp 0, 0 orbs
seeded 12-XP orb:      xp 0 -> 12        (control varies the thing it claims)
```

**Three independent reviewers have now measured this.** M3's condition 2 is definitively
`complete-sim / unverified-in-production`.

---

## Disposition

| Item | Verdict |
|---|---|
| The four falsifying experiments | **all four now fail correctly — closure is REAL** |
| Union completeness | **CONFIRMED** (the one sub-projection is guarded by set-equality both ways) |
| `"exception"` verdicts | **CONFIRMED honest** (the row interfaces genuinely do not exist) |
| `typed` verdicts | **CONFIRMED by mutation on 4 records** |
| F1 `slots*` exemption | **upheld, low-medium, disclosed by T57, recorded** |
| F2 inaccurate `detail` | **upheld, low, recorded** |
| Gate condition 2 | **CONFIRMED NOT MET, third independent measurement** |

### Round 6 closure under §9

**§9: "A review round ends when a round produces no blocker and no high finding."**

**Round 6 produced neither.** Both findings are **low / low-medium**, both are **recorded as known
limitations with the reviewer's evidence**, and **neither is a rejected finding** — I upheld both.

**Round 6 is therefore CLOSED, and with it M3's review rounds.** The only reason the gate stays unsigned is
**condition 2**, which is an **owner decision (O-2)**, not an outstanding finding.
