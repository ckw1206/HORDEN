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

The test steps **181×60 + 400×60 ≈ 34,860 ticks**, and its observed duration under the full run is
**5.0–6.8 s** — against Vitest's **default 5,000 ms test timeout**, because `vitest.config.ts`
declares no `testTimeout`. It is **CPU-contended**, not wrong:

- its duration tracks the machine's load, not the code path;
- it passes in every configuration where it gets a core to itself;
- the assertion values are unchanged by this milestone's work.

**`task-14`'s live-run suites raise the contention**, because they step thousands of ticks each. That
is what moved a marginal test over a fixed default threshold — so this is a **latent defect that M6
made visible**, not one M6 introduced.

## 3. Why it is recorded instead of fixed here

Three reasons, in order:

1. **It is outside every active write scope.** `vitest.config.ts` is a shared root file; the
   serialization record assigns it to nobody, and changing it now would alter the timeout for every
   suite in the repo mid-milestone — the same "one change, one writer" hazard this record exists to
   prevent.
2. **The fix has two shapes and the choice is not obviously one of them.** Raising the global
   `testTimeout` hides slow tests generally; giving this one test an explicit budget (`it(..., { timeout })`)
   is narrower and states the real cost. Per `AGENTS.md` §8, that is a decision to make deliberately
   with the measurement in hand, not to take while racing a commit.
3. **A reported flake is worth more than a silenced one.** The whole risk here is a future session
   seeing "7 failed, same as baseline" on one run and "9 failed" on the next and concluding something
   regressed — or, worse, concluding the suite is unreliable and ignoring it.

## 4. What a fix should do — recommendation for the owner of the test config

**Narrow, not global:** give the specific long-stepping live-run tests an explicit timeout budget,
in proportion to the ticks they step, and leave the global default alone so a genuinely hung test
still fails fast. The tests needing it are the ones that step tens of thousands of ticks —
`stage-wiring.test.ts:525` is the measured instance; the two gate fixtures and `task-14`'s live-run
suites are the same shape.

**And the discriminator that keeps that honest:** after any timeout change, the suite must be run
**at least three times** and the failure *set* compared, not the failure *count* — a count can match
while the set differs, which is exactly how this defect stayed invisible through `task-14`'s five
"stable" runs.

## 5. Standing method note

`task-14`'s report called the suite "stable across 5 runs" at 7 failures. The M6 seat reproduced 8
failures on its first two runs and 10 on its third. **A stability claim needs the failing set and the
run count stated, not a single number** — and a number that moved between the worker's measurement
and the verifier's is itself the finding. No criticism of the worker is implied: it reported the one
flake it saw, flagged it as unreproduced, and explicitly said *"a number I call stable should be one
I actually observed to be stable."* That instinct was right; the M6 seat's job was to confirm it.