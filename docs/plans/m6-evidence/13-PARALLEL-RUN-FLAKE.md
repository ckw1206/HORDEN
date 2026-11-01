# M6 — the parallel-run flake, measured

**Found by the M6 seat while verifying `task-14`'s self-report** (which reported the suite "stable
across 5 runs" at 7 failures). It is not stable, and the instability is worth recording rather than
smoothing over.

---

## 1. The measurement

The full suite's failure count moves across consecutive runs, while the same tests pass in isolation:

```
run 1:  Test Files  7 failed | 162 passed (169)     8 failed | 1738 passed (1746)
run 2:  Test Files  7 failed | 162 passed (169)     8 failed | 1738 passed (1746)
run 3:  Test Files  9 failed | 160 passed (169)    10 failed | 1736 passed (1746)

$ pnpm exec vitest run tests/unit/sim/stage-wiring.test.ts
 Test Files  1 passed (1)      Tests  37 passed (37)

$ pnpm exec vitest run tests/unit/sim tests/unit/session
 Test Files  25 passed (25)     Tests  402 passed (402)
```

**The extra failure is `tests/unit/sim/stage-wiring.test.ts:525`** — *"the survival cadence is NOT
advanced once the phase freezes the system (R-14.3, both directions)"*. It passes alone, passes in
company, and fails only in the full parallel run.

## 2. The cause, and why it is a timeout rather than a logic error

> **CORRECTED 2026-11-01.** This document originally named **one** flaky test and said it stepped
> **~34,860 ticks**. Both were wrong, and the coordinator caught it: the tick total omitted the test's
> **third** step, and there is a **second** flaky site. Corrected below.

**Two** long-running tests exceed Vitest's **default 5,000 ms test timeout** (no `vitest.config.ts`
declares a `testTimeout`, and neither test declares its own):

| Test | Ticks stepped | Why |
|---|---|---|
| `tests/unit/sim/stage-wiring.test.ts:525` | **67,260** — `181*60 + 400*60 + 540*60` | three steps, not two; the original count omitted the `540 * 60` step |
| `tests/unit/spawn/spawn-caps.test.ts:53` | **200,000** — a bare `for (tick < 200000)` loop | steps the spawn director directly; the largest single loop in the suite |

Both are **CPU-contended, not wrong**: their durations track the machine's load, they pass in every
configuration where they get a core to themselves, and this milestone's work did not change their
assertions.

**`task-14`'s live-run suites raise the contention**, because they step thousands of ticks each. That
is what moved marginal tests over a fixed default threshold — so this is a **latent defect that M6
made visible**, not one M6 introduced.

## 3. Why it is recorded instead of fixed here

Three reasons, in order:

1. **It is outside every active write scope.** `vitest.config.ts` and these two test files are shared
   root artifacts; the serialization record assigns them to nobody, and changing them now would alter
   the timeout surface for every suite in the repo mid-milestone — the same "one change, one writer"
   hazard this record exists to prevent.
2. **The fix has two shapes and the choice is not obviously one of them.** Raising the global
   `testTimeout` hides slow tests generally; giving each long-stepping test an explicit budget is
   narrower and states the real cost. Per `AGENTS.md` §8, that is a decision to make deliberately with
   the measurement in hand, not to take while racing a commit.
3. **A reported flake is worth more than a silenced one.** The whole risk here is a future session
   seeing "7 failed, same as baseline" on one run and "9 failed" on the next and concluding something
   regressed — or, worse, concluding the suite is unreliable and ignoring it.

## 4. What a fix should do — recommendation for the owner of the test config

**Narrow, not global:** give the specific long-stepping live-run tests an explicit timeout budget, in
proportion to the ticks they step, and **leave the global default alone.**

**The reason the global raise is the wrong tool here is concrete:** `spawn-caps.test.ts`'s loop is
**200,000 ticks** — the single largest in the suite. A global `testTimeout` generous enough to make it
reliably pass would have to be large enough to **mask a genuinely hung test anywhere else in the
repo**. Per-test budgets keep the signal: a test that hangs still fails fast unless it is one of the
two known long-steppers, and each of those carries a number that states its own cost.

**And the discriminator that keeps any such change honest:** after any timeout change, run the suite
**at least three times** and compare the failure **set**, not the failure *count* — a count can match
while the set differs, which is exactly how this defect stayed invisible through a "stable across 5
runs" claim. Independently reproduced by `task-13`: three consecutive full runs gave **3, then 4, then
7** failures against a **stable core of the 2 gate fixtures**, with every variable failure passing in
isolation (`stage-wiring` 37 passed across 4/4 runs, `budget-wiring` 19 across 4/4).

## 5. Standing method note

`task-14`'s report called the suite "stable across 5 runs" at 7 failures. The M6 seat reproduced 8
failures on its first two runs and 10 on its third. **A stability claim needs the failing set and the
run count stated, not a single number** — and a number that moved between the worker's measurement
and the verifier's is itself the finding. No criticism of the worker is implied: it reported the one
flake it saw, flagged it as unreproduced, and explicitly said *"a number I call stable should be one
I actually observed to be stable."* That instinct was right; the M6 seat's job was to confirm it.

**The M6 seat's own error here is the same class as this milestone's other corrections:** it counted
the ticks of the test it was looking at, from the two `step()` calls it happened to read, and
published that as the total. It did not read the whole test body, and it did not ask whether a
**second** test had the same shape. One enumeration, called complete — which is `AGENTS.md` §6's
lesson, and by this point in M6 the sixth instance of it.