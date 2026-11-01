# Decision — regenerate `golden.bin` (B1's rule change), 2026-11-01

**Decided by:** the M6 seat. **Raised by:** `m6-b1` (`03-B1-REPORT.md`), which correctly refused to
decide it and restored the committed bytes.

---

## 1. The measured situation

`m6-b1`'s change makes the player position move, which legitimately changes the `R-16.5` state digest.
Three determinism tests compare a **recorded value** against a freshly computed one:

```
$ pnpm exec vitest run tests/determinism
 Test Files  3 failed | 6 passed (9)
      Tests  3 failed | 50 passed (53)

× the committed golden.bin is byte-identical to a fresh build (format lock is stable)
× replaying the tape reproduces its recorded expectedHash exactly (02 §10.3, R-16.5)
× the committed golden tape's expectedHash encodes the store fold

AssertionError: expected 9764350337574597099n to be 13984553585233835141n
```

**Every other test in the suite passes**, including each one that tests the *property* rather than the
*value*: two replays hashing identically, the vacuity control (a mutated tick must differ), the
extra-frame divergence control, the never-stepped control, and the content-version refusal.

---

## 2. Why this is a regeneration and not a green-washing

The fixture's own header states the rule, and it is exact:

> *"To regenerate after a **rule** change (`14` §6.5 — **never to make a red replay test green**): run
> `WRITE_GOLDEN=1 pnpm exec vitest run tests/determinism/golden-tape.test.ts`, then commit the new
> bytes with the rule change in the same commit."*

**Both halves of that condition are met, and the second is the one that matters:**

1. **It is a rule change.** B1 removes a defect: `R-1.9`'s portal charge and `R-1.10`'s region award
   were unreachable because the player never moved. The digest *should* change — a digest that stayed
   the same across a change that moves the player would mean the position is not folded, which is a
   worse defect than the one being fixed.
2. **It is not to make a red test green.** The distinction is checkable, and the M6 seat checked it:
   the three failures are **value comparisons**, and the property assertions **already pass**. The
   store-fold test's own discriminating half — `expect(empty.hash).not.toBe(fixture.header.expectedHash)`
   — still holds, so the fold is still load-bearing.

**The failure mode the doc forbids is regenerating a fixture to hide a broken property.** Here the
property is intact and the value legitimately moved. Regenerating is the prescribed act.

## 3. The control that keeps this honest

Regeneration must not be able to launder a broken property. The evidence required:

- the **golden tape's committed bytes change**, and the change is **the expected hash only** — the tape
  struct, its layout and its inputs are unchanged (the fixture is the format lock, and `02` Deferred
  item 5 / `14` Deferred item 2 make that explicit);
- the vacuity control and both divergence controls **still pass after** regeneration;
- a **before/after** of the three failing hashes is recorded, so the movement is auditable rather than
  asserted.

**If the format lock's bytes change beyond the hash field, that is a finding, not a regeneration.**

---

## 4. Disposition

**Regenerate `golden.bin` in B1's change**, with the before/after hashes and the byte-diff scope
recorded in `03-B1-REPORT.md`'s follow-up. This is assigned as a bounded follow-up task, because
`m6-b1` did the right thing in stopping and it would be unfair to hand it back an explicit
"regenerate the fixture" instruction without the control attached.

**The general rule this records, for M6 and after:** *a recorded-value fixture may be regenerated when
the rule changes and the property tests still pass; the regeneration must show that only the recorded
value moved.* The check that distinguishes the two cases is not the fixture's colour — it is whether
the property assertions pass independently.