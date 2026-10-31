# M1 review round 8 — adjudication — **THE ROUND CLOSES**

Round 8 was the final adversarial pass on M1's hash guard. It was told to try a seventh defeat.

## Verdict: NO HIGH FINDING. The round closes per `AGENTS.md` §9.

> **I could not defeat attempt 6 as a manifestation of the guard's stated property.** All six prior
> attacks fail as the coordinator reports. I found **one Medium finding** (a scope limitation of the new
> `READER_COVERAGE` mechanism, not a manifest-editor defeat) and **no High finding.**

**That is the first round in seven with no High finding**, and it is credible because the reviewer
**enumerated** what it checked rather than asserting a clean bill — the §2 form for a legal null.

## What it verified, with the traces behind it

**All six attacks fail** as I reported (1: 4 typecheck errors; 2: 3 failed; 3: 3 failed; 4: 6 of 13;
5: 2 failed; 6: 3 failed).

**No circularity — it traced all six lists to `docs/design/`:**
1. §4.4 store fields → reads the §4.4 table
2. §7.4.1 `=hashed` decisions → reads §7.4.1, resolving "all fields" against §4.4's text
3. `R-16.5` stream range → reads `R-16.5` and `R-16.1`'s index table from `01-core-rules.md`
4. §7.4 step 5 streams → reads the backticked names on the step-5 line
5. §2.2 `World` members → reads the §2.2 table
6. §7.4 step 3 run sub-fields → reads the step-3 line

> **No list has both sides tracing to the manifest.**

**All six readers have count assertions** (it checked each, not just the two I named), and there is **no
list without a coverage entry**. Both directions verified for the two new lists.

## J-1 (Medium) — `READER_COVERAGE` proves a parser *exists*, not that it *reads the design* — **UPHELD, REPRODUCED BY ME**

**The finding.** The coverage test asserts six literal strings are in `READER_COVERAGE` and that each
`entry.parses` names a function. **Neither ties a covered parser to a live comparison.** A parser can
return the right list *this* tree while doing **no design read at all**.

**My reproduction.** I replaced `parseWorldMembers`'s body with a hardcoded 11-entry list and no doc
access:

```
$ grep -n ATTACK7 tests/unit/sim/hash/design-hash-transcription.ts
  void simDoc; // ATTACK7: hardcoded, does not read the design at all
$ pnpm exec vitest run tests/unit/sim/hash/
 Test Files  3 passed (3) | Tests 114 passed (114)      <- NOTHING NOTICES
```

`READER_COVERAGE` still lists `parseWorldMembers`; the count assertion still passes (11 literal entries);
the equality assertion still passes (the literal equals the manifest). **The parser has stopped reading
`02` §2.2 entirely and the suite is green.**

**Disposition: UPHELD as a real Medium, and I accept the reviewer's severity reasoning.** It argued its
own finding down, which is worth recording:

> The feared outcome is a *future design edit to §2.2* that the manifest fails to follow… But reaching
> this state requires editing the guard's **own test file**, **which is the same trust boundary as
> deleting a test — and no in-repo test can catch a deleted test.** Unlike Attacks 1–6, this is **not**
> reachable by editing the manifest or the transcription.

**That is correct, and it is the distinction that matters.** Attacks 1–6 were all reachable by editing
**the artifact under guard** (the manifest, a transcription, the fold) — a developer doing normal work
could produce them without meaning to. J-1 requires editing the guard's own source, which no test
framework in any project can detect; a deleted test and a gutted test are the same class.

**So I am rejecting the implied fix, in writing.** Making `READER_COVERAGE` prove a live design read
would need a mechanism that inspects a function's *implementation* — in practice a source-scanning test
that greps the parser bodies, which is brittle, self-referential, and would itself be defeatable by the
same class of edit. **Its cost is not justified by a risk that is already covered by review and by the
fact that the parser's behaviour is observable in its output.** The honest disposition is to **record
the limitation** where a reader will find it, which is what T19's module comment already does — and I am
strengthening that record with the measurement above.

**Escalated as `Q-22` for the owner**, since it is a judgement call about how much self-protection a
test suite should carry, and the owner should see the tradeoff rather than have me settle it silently.

## Honest cumulative position after eight rounds

**Eight rounds, nine findings, zero rejected as false before this one.** J-1 is the first finding I have
declined to fix, and it is declined **in writing with the quoted line and the counter-argument**, which
§2 and §9 both require.

| Round | Highest finding | State |
|---|---|---|
| 2 | gate blind to the store fold (High) | fixed, verified |
| 2 | hash blind to four `=hashed` fields (High) | fixed, verified |
| 3 | type guard decorative; `R-16.5`/`02` conflict | fixed; **Q-20** |
| 4 | three defeats of the behavioural guard (3×High) | fixed, verified |
| 5 | `rng` paths untranscribed (High) | fixed, verified |
| 6 | the transcription is not independent (High) | fixed, verified |
| 7 | two of five lists self-authored (High) | fixed, verified |
| 8 | `READER_COVERAGE` is existence-only (Medium) | **upheld, recorded, Q-22** |

**Round 8 produced no blocker and no High finding → the review round is CLOSED.**

**The convergence is real and measurable:** the guard went from *"a type annotation the fold never
read"* to *"six lists parsed out of `docs/design/` at test time, with the only remaining weakness
requiring an edit to the test file itself."* Every High finding across rounds 2–7 was reachable by
ordinary edits to product code or the manifest; **none is now.**
