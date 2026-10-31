# M2 review round 3 — adjudication

**Frozen revision `4486045..eb57cfb`** — 90 files, +7,481/−102, `frozen.diff` 397,050 bytes. Three
reviewers, one slice each, **none of whom had seen an author's rationale** (§2).

**Round 3 result: NOT CLOSED.** Two **High** findings, both reproduced by me. **Round 2's closure was
premature** — and the reason is worth stating plainly: I closed it on the strength of *"I re-ran each
mutation and each fix went red"*, which tests **whether the fix works where it was applied**, not
**whether it was applied everywhere it was needed**.

---

## Reviewer 91

### F-91-1 UPHELD (High) — the write-only guarantee is evadable **by class**, from outside `src/sim/**`

The structural fix makes a **direct** read a compile error, and I could not break that directly. **The
reviewer broke it a different way: the type system constrains the value's type, not who may cast it.**

```ts
// src/core/perf/<helper>.ts  (planted, never committed)
export function readActiveEntities(perf: PerfCounterSink): number {
  return (perf as unknown as PerfCounters).activeEntities;
}
```

called from a sim system. **I reproduced it:**

```
$ pnpm run typecheck                                    -> clean
$ pnpm exec vitest run tests/architecture/              -> Tests  39 passed (39)
```

**A sim system's behaviour can depend on a live counter — the exact `R-16.3` violation — and nothing
notices.** The scan filters `startsWith("src/sim/")`; the helper is in `core`. **The reviewer also found
that `sourceFiles()` skips any file beginning `__`**, so a sim file named `__helpers.ts` that casts and
reads passes too. **A name-convention exclusion is not a guarantee.**

**This is the fourth attempt at this rule and the fourth failure**, and the sequence is now the useful
artifact: *no check* → *evadable text scan* → *evadable structural type* → **still evadable by cast from
outside the guarded tree**. Each fix narrowed the hole; none closed the class. **The lesson is not "try
harder on the type" — it is that the rule is about *information flow*, and neither a text scan nor a
nominal type expresses information flow.** T37 addresses it as such.

### F-91-2 UPHELD (High) — round 2's status-container fix covers **one of two** slot-freeing paths

`statuses.remove(handle)` sits at `cleanup-system.ts:71`, inside `finalizeDying`. **Line 117 drains the
second path:**

```ts
// `02` §4.3: the destroy queue's drain is the only other place a slot frees.
sim.world.queues.destroy.drain(sim.world.handles);
```

`DestroyQueue.drain` (`ecs/lifecycle.ts:36-43`) calls `table.free(handle)` **and nothing else** — no
`StatusStore.remove`, no `HealthStore.remove`. **The code comment shows the author knew this path
existed**, and the fix still only touched the other one.

**I reproduced it at runtime** — freed a slot through the destroy queue, then took the same index in the
next generation:

```
× a slot freed via the destroy queue starts clean for its next occupant
```

**The round-2 defect, verbatim, on the path round 2 did not fix.** This is §4's shape with a twist: the
round-2 *test* was real and did fail under mutation — **it just tested one path**, and a passing test on
one path reads exactly like coverage of the rule.

**Latent, not live:** nothing currently calls `queue.destroy(...)`. **The reviewer said so, and I confirm
it** — but a latent leak behind an untested path is what M4's spawn director will hit.

### F-91-3 / F-91-4 UPHELD (Low)
The cast evasions are caught **only by `pnpm run test`** (a session running only `test` misses them —
typecheck is the load-bearing command); and a test **mutates tracked evidence files**, so a run can leave
the tree dirty.

---

## Reviewer 92 — the gate, measured independently

**Condition 1: the checker is sound, and the number is confirmed.** Reviewer 92 read
`rule-coverage.ts`, enumerated IDs from `01-core-rules.md` **by its own command**, and reproduced
**42/51** — matching my post-T33 figure exactly. Whole-token matching verified (a test naming `R-5.1`
does not credit `R-5.11`).

**Condition 2: no pool's non-vacuity survives deletion of `release`.** Every pooled type listed; the
blocker criterion is met. One qualification recorded as a weaker-named test for a single pool.

**Condition 3: verified positive and negative** — two identical runs, and a mutated tape produces a
different hash.

**§11.5: both JSON files re-derive at HEAD** (`tests/determinism/lab-recording.test.ts`, 5 tests) — the
recorded seed, `contentVersion` and three checkpoints each at 0/60/120 correspond to the code that
produces them. **The `.txt` does not reproduce** — its last line embeds the PNG's run-specific byte size.

**No blocker.** Reviewer 92's four findings are medium/low, and **Finding 1 is the honest recording of the
roadmap contradiction I flagged** — it agrees the nine remaining IDs are M3's and asks only that the
qualification be stated where the gate is read, which the checklist now does.

## Reviewer 93 — adversarial

**Criterion D (unfolded mutable sim state, store by store)** and **C (every `as`/`@ts-expect-error`
listed and judged)** returned clean — a real contribution given this milestone's history.

**F1 UPHELD (Medium) — `R-16.6` is enforced by an enumerated deny-list, not by the rule.**
`.eslintrc.cjs:48-54` bans **seven `Math` spellings**; `R-16.6` permits exactly
`sin`/`cos`/`atan2`/`sqrt` and forbids the rest, **naming `**` explicitly**. The reviewer confirmed
`**`, `Math.log2`, `Math.tanh`, `Math.cbrt`, `Math.expm1`, `Math.atanh` all pass lint inside `src/sim/**`
while the banned control (`Math.hypot`) does not.

**So the guard catches what someone thought to list, and `R-16.6` names a spelling that is not on the
list.** Latent today. **This is the third distinct instance of "enumerated spellings instead of the
mechanism" in this milestone** — the same defect class as the write-only scan and the `R-7.6` duplicate.
**A pattern that has now appeared three times independently is not a coincidence; it is how this codebase
fails.**

**F2 UPHELD (Medium)** — `publishRenderSnapshot` allocates a `player` object per frame, and the test
asserting otherwise cannot see it. **The allocation test passes while the allocation happens** — §4's
"a test that still passes when the implementation body is deleted" class.

**F3 UPHELD (Low/Medium)** — the `.txt` is documented as reproducible but is not; the PNG byte size is
embedded in it. **My own README asserted the `.txt` was byte-stable** — it is stable *in content* and not
*in that line*. **I wrote a claim my own artifact did not support**, and a fresh reviewer caught it.

**F4 UPHELD (Low)** — the harness tree-shaking guarantee has no check.

---

# Round-3 disposition

| Finding | Severity | Disposition |
|---|---|---|
| 91-1 write-only evadable by cast from outside `src/sim/**` | **High** | **UPHELD, reproduced** → T37 |
| 91-2 status container leaks on the destroy-queue path | **High** | **UPHELD, reproduced** → T38 |
| 91-3 cast evasions caught only by `test`, not `typecheck` | Low | **UPHELD** → T37 |
| 91-4 a test mutates tracked evidence files | Low | **UPHELD** → T38 |
| 92-1..4 gate findings, condition 1 qualification | Medium/Low | **UPHELD** — recorded in the checklist |
| 93-F1 `R-16.6` is an enumerated deny-list | Medium | **UPHELD, reproduced** → T37 |
| 93-F2 per-frame `player` allocation; test cannot see it | Medium | **UPHELD** → T37 |
| 93-F3 `.txt` documented reproducible but is not | Low/Medium | **UPHELD** → T38 |
| 93-F4 harness tree-shaking unverified | Low | **UPHELD** → T38 |
| 92 condition 2, 93 criteria C and D | — | **PASS** |

**Two High findings stand. Round 3 is NOT closed, and M2 is not push-eligible.**

## The honest correction to my own record

**I closed round 2 one message before this round opened, and round 3 immediately found two High defects in
exactly the two fixes I had personally verified by mutation.**

**My verification was not wrong — it was incomplete in a way that produced false confidence.** I asked
*"does the fix make the mutation go red?"* and it did, both times. I did not ask **"where else does this
rule apply, and is that path guarded too?"** **F-91-2 is that question, and its answer was on line 117 of
the file I had open.**

**What I will change:** for any fix whose defect was *"a rule enforced in one place while a second copy of
the path went unexercised"*, the mutation test is **not sufficient**. The fix must ship with an
**enumeration of the paths** and a per-path verdict. **T38's brief requires exactly that**, and it is the
reason the round-2 fix failed.

---

## Which mechanism enforces which rule (`AGENTS.md` §2)

The coordinator is accountable for naming this. Measured at `eb57cfb` by running each command with the
rule violated.

| Rule | Enforcing mechanism | Status |
|---|---|---|
| §3 downward-only imports | `pnpm run depcruise` (+ lint) | **enforced** — reviewer 93 verified **both directions** (illegal imports → 4 errors; legal `render→sim/index`, `app→sim/combat` → clean) |
| §4 no `Math.random`/`Date.now`/`performance.now` in sim | ESLint `no-restricted-properties` | **enforced** |
| `R-16.6` transcendentals in sim | ESLint deny-list of **7 spellings** | **NOT enforced as written** — `**`, `log2`, `tanh`, `cbrt`, `expm1`, `atanh` all pass (93-F1) → T37 |
| `R-16.3` `PerfCounters` is write-only | nominal type `PerfCounterSink` + a text scan over `src/sim/**` | **NOT enforced** — evadable by a cast from a helper outside `src/sim/**`, and by an `__`-prefixed filename (91-1) → T37 |
| §4 no allocation in the render loop | **none** — no check exists | **NOT enforced** (93-F2) → T37 |
| `R-7.7` generation reuse correctness | tests, per store | **partly** — the status/health release missed the destroy-queue path (91-2) → T38 |
| `R-1.15` run-timer phase gate | `tests/unit/sim/step-seam.test.ts`, both directions | **enforced** (T36, verified red) |
| Rule-ID coverage | `tests/unit/combat/rule-coverage.ts`, test names, whole-token | **enforced** — reviewer 92 independently reproduced 42/51 |
| Pool non-vacuity | per-type round-trip tests with `release` deleted | **enforced** — reviewer 92 confirmed no pool survives |
| Determinism (same seed+tape → same hash) | `pnpm run test:determinism`, positive **and** negative | **enforced** |
| Event catalogue discriminant | `tests/unit/core/event-kind-collision.test.ts` **via typecheck only** | **enforced, but only by `typecheck`** (91-3) |
| Layer-rule *negative* direction (`perf` may not cross out of sim) | **none** | **NOT enforced** → T37 |

**Three rules are enforced only by `pnpm run typecheck` and not by `pnpm run test`** — the event
discriminant, the cast evasions, and the perf sink. **A session that runs only the test suite would see
green on all three.** `AGENTS.md` §10 requires lint *and* typecheck before reporting; this table is why.

**Four rules in this table are enforced by an enumerated list rather than by the rule they cite.** That is
the milestone's dominant failure shape, now with four independent instances: the write-only scan, the
`R-16.6` deny-list, the `sourceFiles()` `__` exclusion, and — from M1 — the `R-7.6` duplicate boundary.
