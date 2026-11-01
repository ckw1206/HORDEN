# A flaky gate test, found while verifying M3's final state — and it is not M3's

**Found at `56938b1` by running the suite repeatedly. It is a real defect in the gate, and it predates M3.**

---

## The failure

**Measured: 1 failure in ~5 full-suite runs.** Two different tests failed across observations:

```
× dependency-cruiser rejects the planted violation, and is clean without it
× eslint flags the planted IR-9 source under src/services/clock, and is clean without it
    AssertionError: sanctioned src/services/clock/ must lint clean:
    Error: ENOENT: no such file or directory,
      open '.../src/services/clock/__ir9-check__.ts'
      expected 2 to be +0
    Error: Test timed out in 5000ms.
```

## The mechanism

**`tests/architecture/negative.test.ts` and `tests/architecture/clock-determinism-lint.test.ts` both follow
the same pattern:**

1. **plant** a deliberately-violating file under `src/` (`src/services/clock/__ir9-check__.ts`),
2. run a **whole-project** tool — `eslint` or `dependency-cruiser` — and assert it **rejects** the plant,
3. **clean up** with `rmSync(PLANTED, { force: true })`,
4. assert the same tool is **clean** without it.

**Vitest runs these files in parallel across workers.** So one test's step-3 cleanup can delete the file the
other test's step-2 linter is mid-read, producing **`ENOENT`** — and a full-project `eslint`/`depcruise` run,
already the slowest thing in the suite, then blows the **5000 ms** timeout under that contention.

**The `ENOENT` is the tell:** the error is *"no such file"* for a file the failing test itself planted. That
is not a rule violation. **It is one test stepping on another.**

## Why this matters more than a flake usually does

**These are the repository's own negative controls** — the tests that prove the architecture rules *can*
fail. `AGENTS.md` §3: *"a rule with no check is a rule that will be dropped silently."* **A negative control
that fails for a non-rule reason is worse than a missing one**, because:

- **it trains everyone to re-run rather than investigate** — a passing re-run looks like confirmation, and
  `M3-review-round-6-adjudication.md` records reviewer 98 seeing this and calling it a flake;
- **when it fails for the real reason** — a genuine planted violation *not* being caught — **the failure looks
  identical** to this noise, and gets waved through by exactly the habit the flake created.

**A test that can fail for two different reasons, only one of which is a defect, is not a check.**
It is a coin flip that occasionally reports.

## Why it is not M3's, and why I am still recording it

**Both test files are architecture/determinism controls from M0.5 and M1** — they are not part of M3's
build-system work, and **M3 changed nothing in `tests/architecture/`.** The flake has almost certainly existed
since those milestones; **M3 simply runs 116 files instead of 60, so the parallel contention that triggers it
is now likelier.**

**That is the honest attribution, and it is also why it must not be silently inherited by M4:**
**the suite got slower and more parallel, so a latent race became a visible one.**

## The fix (dispatched as M0.5-7, a follow-up fix)

**Serialise the negative controls, or make each plant invisible to the other:**

1. **Preferred — serialise them.** Give the planting tests a shared file-level lock, or place them in one
   file, or mark them to run in a single worker (`describe.sequential` / a dedicated sequence). **The
   property under test is "the tool rejects a violation", which has nothing to do with parallelism.**
2. **Or isolate the plant** so a whole-project tool cannot see another test's file mid-write — e.g. plant
   outside `src/` and point the tool at an explicit file list, **which one of the tests already does for
   `dependency-cruiser`** (`negative.test.ts:55`'s comment says the planted file is added to the file list
   explicitly) — **while the other runs against the whole project. That asymmetry is the bug.**
3. **And raise the timeout deliberately**, with a comment stating the measured cost of a full-project run —
   **not** as a way to hide contention.

**Acceptance: run the full suite 10 consecutive times with zero failures**, and show the run where a
deliberate violation **still** fails the control (the control must keep working in the direction that
matters).

## The general lesson, which is M3's too

**M3's own review rounds produced the same shape four times: a check that could not fail.** This is its
inverse — **a check that fails when nothing is wrong.** Both come from the same root: **the check was not
tested in both directions.**

`AGENTS.md` §6, earned in M0: *"**Test both directions:** illegal input must fail **and** sanctioned input
must pass."* **These controls test both directions of the *rule*, and neither direction of the *harness*.**
