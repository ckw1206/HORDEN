# M1 review round 7 — adjudication

Round 7 was told to re-run attempt 4's attack and then try to defeat attempt 5 a **fifth** time.
**It could not.** It also found one legitimate residual.

## The headline: attempt 5 holds, and the reviewer said so plainly

> **I could not defeat attempt 5 on the lists it machine-reads.** The specific reproduction of attempt
> 4's attack is now RED, and I found no code-only or content-only variant that unfolds a
> design-mandated *store* or *stream* field while the hash suite stays green.

That is the result I was looking for, and it is credible because the reviewer **enumerated what it
tried** rather than asserting a clean bill of health — §2 requires exactly that form for a null result.

**Re-verified by the reviewer:** attempt 4's attack (drop `regen` from manifest + transcription +
mutator, regenerate the tape) is now **RED**. The four earlier attacks still fire. The count assertions
(21 stores, 4 streams) are on real extractions, not constants. Design docs untouched.

## F-I1 (High) — two of the five hash-field lists are still self-authored — **UPHELD**

**The finding is precise and correct**, and it is *not* a re-run of H-1: it is the honest statement of
where attempt 5's coverage **stops**.

Of the five hash-field lists:
- **machine-read from disk (3):** `02` §7.4.1's per-store table, `R-16.5`'s stream range, `02` §7.4
  step 5's stream names.
- **still hand-typed literals (2):** `DESIGN_WORLD_MEMBERS` (`02` §2.2) and `DESIGN_RUN_SUBFIELDS`
  (`02` §7.4 step 3).

Those two literals live **in the same file, edited by the same party as the manifest**, and are the
*only* design-side expectation for those lists. Under H-1's own diagnosis, they remain in exactly the
pre-attempt-5 state. **The fix moved three of five lists to disk and left two in the file.**

**Why it is closable, not inherent — and I verified the reviewer's parseability claim myself.**
`02` §2.2 is a clean markdown table:

```
| Field | Type | Holds |
| `tick` | `u32` | monotonic tick counter (R-1.1) |
| `run` | `RunState` | session phase, `runTimeS` basis (R-1.15), … |
```

That is **the same row shape the module already parses for §4.4**, so the existing row regex applies
verbatim. The reviewer identified the correction and its exact mechanism. **Upheld.**

**A point the finding makes that I want on the record:** `WORLD_FIELD_PLACEMENT`'s `satisfies
Record<keyof World>` guard ties the manifest to the **code's** `World` type, never to the **design's**
§2.2 list. So a §2.2 member added without a code decision — or a code member added without a design
entry — is not caught by anything. **That is the same class as H-1, one table over.**

**Disposition: fixed, not deferred.** The gap is narrow, mechanical, and the reviewer supplied the
method. Deferring it would leave a known instance of the exact defect class the last four rounds were
spent closing. **Dispatched as T19.** The design-reader's *scoping* — which lists are machine-read and
which are not — is also to be asserted in a test rather than only stated in a comment, which is what the
finding asks for as the minimum.

## Round status per `AGENTS.md` §9

**Round 7 does NOT close** — one High finding (F-I1). **T19 fixes it**, after which a round-8
verification pass is the last thing standing between M1's review and closure.

## Cumulative status — six rounds, seven findings, all UPHELD

| Round | Finding | State |
|---|---|---|
| 2 | gate blind to the store fold (High) | **fixed, verified** |
| 2 | hash blind to four `=hashed` fields (High) | **fixed, verified** |
| 3 | type-level guard decorative (High) | **fixed** → replaced |
| 3 | `R-16.5`/`02` §7.4 numbering conflict (High) | **owner question Q-20** |
| 3 | false `handles` reason (Medium) | **fixed, verified** |
| 4 | three defeats of the behavioural guard (3×High) | **fixed, verified** |
| 5 | `rng` paths untranscribed (High) | **fixed, verified** |
| 6 | the transcription is not independent (High) | **fixed, verified** |
| 7 | two of five lists still self-authored (High) | **dispatched as T19** |

**Not one finding was rejected as false.** Every one survived adjudication against the code, and I
reproduced the High ones myself. **The severity has converged monotonically:** round 2's defect would
have shipped a broken determinism gate to the owner; round 7's is two lists in a test file, with the
design text already parseable by the existing code.
