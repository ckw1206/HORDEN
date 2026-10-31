# M2 — Combat core: status and evidence

**Branch `dev`, HEAD `7d02843`.** All numbers below are measured in this session, not estimated.

## Landed

| Task | Deliverable | Evidence | State |
|---|---|---|---|
| T20 | `10` §3.1/§3.2 reconciled with `15` §11.3/§5 (PW-1, PW-2, C22) | doc-only; `grep -c render/harness docs/design/10-modules.md` → 3 | **merged** |
| T21 | `R-6.13`'s damage pipeline; stats recompute; rule-coverage checker | stage order read at `damage-pipeline.ts:126-134`; **mutating to the rejected order fails 4 tests** | **merged** |
| T23 | `R-5.6`'s seven strategies; collision; `R-2.10` spatial hash | **`d2 < bestD2` → `<=` fails the constructed-tie test** | **merged** |
| T24 | `R-8.*` statuses; `R-8.4` stacking; effect registry | **Burn evicting the oldest fails the eviction test**; 11/11 `R-8.*` covered | **merged** |

**Gate at `7d02843`:** lint **0** · typecheck **0** · `test` **51 files / 478 tests** ·
`test:determinism` **13/13**.

## Coordinator verification of worker claims (every one reproduced)

- **T21's stage order** — read the source and mutated it to `5f`→`5b`→`5c`: 4 tests red. The order
  guard is real, not decorative.
- **T23's tie-break** — mutated first-wins to last-wins: the constructed-tie test red. Ties are built
  with **equal keys inserted in descending id order**, so a last-wins implementation cannot pass.
- **T24's eviction** — mutated Burn to evict the **oldest**: the "least remaining ticks" test red.
- **T24b's D1 fix** — no `as never` cast remains anywhere in `src/` or `tests/`.

## Blocking defect D1 — `GameEvent`'s discriminant collides with four `02` §8.2 payloads

**Full analysis: `M2-blocking-D1-event-kind-collision.md`; owner question `Q-23`.**

Reproduced with `tsc`: `GameEvent<"StatusApplied">["kind"]` resolves to **`never`**. `EntitySpawned`,
`StatusApplied`, `StatusExpired` and `TelegraphStarted` cannot be constructed type-safely;
`TelegraphStarted` fails **silently**. The catalogue is owned and frozen by `02` §8.2 and the generated
TypeScript is a faithful transcription, so **the defect is in the owner's artifact**, not the code.

**A local workaround is in place**, documented at `status-effect-system.ts:96-107`: the payload's status
kind is emitted as `statusKind`, with a narrow `as GameEvent<"StatusApplied">` assertion that records the
one known collision instead of the previous `as never` that hid it. The worker **declined to claim a
cast-free fix** and said why — the honest report I want.

**Recommended fix: Option A** — rename the payload field in the four colliding rows
(`statusKind`/`entityKind`/`telegraphKind`). Confined, reversible, and removes the class. **Per §8, if
unanswered when T25 needs to emit a status event, I will take Option A and record it as the owner's
call.**

## How the defect surfaced, and why it is worth recording

T24's first worker was **truncated by a context limit** (`"reason":"length"` in its event log) mid-fix,
leaving a duplicate `kind` property and an `as never` cast. **That is §2's "a stalled or truncated worker
is a failed worker."** I kept its code — 45 files / 419 tests passing, lint clean, the six statuses and
`R-8.4` correct — and dispatched T24b as a **resume in the same worktree** rather than re-running from
scratch, because the truncation had exposed something a clean re-run would have papered over.

**The lesson: an `as never` cast is one keyword long, and it silences exactly the compiler error that
identifies a design defect.** The workaround is cheaper than the diagnosis, which is why this class of
defect survives review.

## Rule coverage (measured, not estimated)

| Scope | Covered |
|---|---|
| `R-8.*` (T24's own section) | **11 / 11** |
| Whole M2 51-ID set (`R-5.*`, `R-6.*`, `R-7.*`, `R-8.*`) | **25 / 51** |
| Remaining | `R-5.1`–`R-5.5`, `R-5.8`–`R-5.17` (abilities/projectiles, T25) · `R-7.1`–`R-7.10` (health/death, **T22 — blocked on `Q-21`**) · `R-6.*` partially |

**The checker is deliberately not wired into `pnpm run test`**, so no task is blocked by a sibling's
missing coverage; it is the batch gate's instrument and runs over all 51 at M2's exit.

## Open, in priority order

1. **`Q-23` (D1)** — blocks T25's status emission. Option A recommended.
2. **`Q-21`** — blocks **T22** (health/death/pooling). `EntityTable.generations` is not hashed and M2's
   death path frees handles.
3. **`Q-20`** — `R-16.5`'s five inputs vs `02` §7.4's six. Blocks M1 push and freezes the fold order.
4. **T25** (projectiles/zones) and **T26** (the `§11.3` feel-check harness) — not started.
5. **T23's reported dependency gaps**, honestly disclosed: targeting/collision read stores other tasks
   own, so the systems are real drivers that are **idle until a store is installed**; LoS and
   ground-clamping are injected predicates stubbed as "unobstructed ray" / `floorY = 0` pending `07`.

---

## A real `R-16.6` violation reached `dev` through a green gate — found while checking T23

**Found by the coordinator inspecting merged code, not by a worker's report.** `R-16.6` states the
permitted transcendental set is *exactly* `sin`, `cos`, `atan2`, `sqrt`, and that
*"`Math.pow`/`**`, `exp`, `log`, `tan`, `asin`, `acos`, and `hypot` are **forbidden in sim**."*

`src/sim/combat/targeting.ts` used **`Math.hypot` at two sites** (lines 267 and 281 before the fix).
T23's report disclosed the dependency but characterised it as *"comparison-derived (in-cone/out), which
`R-16.6` permits"* — **that reading is wrong, and I rejected it.** `R-16.6` does not carve out
comparison-derived uses; it names `hypot` as forbidden outright, and the permitted set is closed
("Nothing else"). A comparison whose inputs differ across engines is still a divergent comparison.

**Why the gate did not catch it — the part worth recording.** The repo *already had* an IR-9 determinism
guard in `.eslintrc.cjs` (`IR9_PROPERTIES`) banning `Math.random`, `Date.now` and `performance.now`. It
did **not** include any `R-16.6` entry. So the situation was exactly the one `AGENTS.md` §3 predicts:

> *"A rule with no check is a rule that will be dropped silently."*

`R-16.6` was cited by name in the code, in design docs and in review — **and had no check**. It survived
four M2 dispatches, a merge, and my own mutation testing, because I was mutation-testing the *behaviour*
rules and never asked what was checking the *float policy*.

**Fix, in two halves:**
1. **The violation** — both sites became `Math.sqrt(x*x + z*z)`, the form `R-16.6`'s own wording names
   for normalisation and distance. All 478 tests still pass, so the substitution is
   behaviour-preserving on the tested paths.
2. **The check** — all seven forbidden transcendentals added to `IR9_PROPERTIES`. **Verified both
   directions**: each of the seven fails lint with its `R-16.6` message when introduced, and `sqrt`
   still passes. A one-directional test could not have shown that the guard rejects legal code.

**The generalisable lesson, and it is the third instance of this shape in two milestones:** M1's guard
failures were all *a check that did not check what it claimed*. This one is different and easier to
miss — **a rule that is correct, well-cited, universally agreed on, and simply not enforced anywhere.**
Citations are not enforcement. When a milestone's Read list names a rule, the question to ask is not
"do we comply?" but **"what fails if we do not?"**


---

## The `R-16.6` guard's first catch: four more violations, in T25's brand-new code

Adding the guard was not a formality. The moment `Math.hypot`/`acos` became lint errors, **T25's merge
failed lint with 4 violations it had written minutes earlier** — before the guard existed:

```
src/sim/combat/projectiles.ts
  336:17  error  'Math.hypot' is restricted from being used. R-16.6
  337:16  error  'Math.hypot' is restricted from being used. R-16.6
  347:17  error  'Math.acos'  is restricted from being used. R-16.6
  368:16  error  'Math.hypot' is restricted from being used. R-16.6
```

**Two different dispatches independently reached for the forbidden functions** — which is the evidence
that this was a *systematic* gap, not one worker's slip. T21's, T23's and T25's workers all wrote
`Math.hypot` where `sqrt(x*x + z*z)` was required, because nothing ever told them not to.

**The fixes:**
- `Math.hypot` ×3 → `Math.sqrt` (the form `R-16.6` names for normalisation and distance).
- **`Math.acos` → `Math.atan2(‖a×b‖, a·b)`** — `R-16.6`'s *"atan2 covers vector-to-angle conversion"*.
  This one needed thought, because the obvious `acos(dot)` is the textbook homing-steer and the rule
  forbids it outright.

**Measured, because "equivalent" is a claim:** the two forms are **not bit-identical**. Over 181 sampled
angles:

```
EXACTLY EQUAL: 126/181     WORST DIFFERENCE: 1.7763568394002505e-15 rad
```

So I am **not** claiming the substitution is transparent. It is within ~1.8e-15 rad of the forbidden
form on the tested sweep, and all 505 tests pass, but a per-tick steer can accumulate a difference over
many ticks. **This is a deliberate, rule-mandated change of arithmetic, not a no-op refactor**, and it is
recorded here so that a future hash change is not misattributed to an unrelated cause. `R-16.6` requires
exactness only on the pinned engine, and the permitted set is closed, so using `acos` was not an option.

## Gate @ `38b4c00` + the R-16.6 follow-up

lint **0** · typecheck **0** · `test` **54 files / 505 tests** · `test:determinism` **13/13**

Registered systems, ascending and unique: **600** (targeting) · **800** (projectile) · **900**
(collision) · **1000** (damage) · **1100** (status-effect).

---

## T22's worker never reported — so I verified its output myself, and found a second defect class

T22's first worker wrote two commits and **stopped without reporting** (`reason: "stop"` in its event
log — not a context limit, just a stop). `AGENTS.md` §2 is explicit: *"a stalled or truncated worker is
a failed worker, whatever status it returned."* So I verified the artifact rather than its (absent)
summary.

**What was genuinely good.** lint **0**, typecheck **0**, **55 files / 536 tests**, and all ten `R-7.*`
IDs have naming tests. `R-7.6`'s boundary test really does tick to `DEATH_DURATION_TICKS - 1` and assert
alive, then to `DEATH_DURATION_TICKS` and assert gone — a real both-sides boundary test.

**The defect I found by mutation.** I mutated the exported `deathWindowElapsed` helper's `>=` to `>`:

```
Tests  30 passed (30)      <- NOTHING FAILED
```

Then I mutated the **inline copy** in `cleanup-system.ts` (`nowTick < record.dyingUntilTick` → `<=`):

```
× R-7.6: the entity is NOT despawned at the death tick but exactly at DEATH_DURATION_TICKS
```

**So `R-7.6`'s boundary is pinned — but only in the duplicate.** `health.ts` exports `isDying` and
`deathWindowElapsed` with the same rule; **no system calls either and no test references either**
(grepped `src/` and `tests/`). The consequence is the worst kind of silent one: **a future edit to
`health.ts` — the file a reader would naturally change — changes nothing at all.**

That is simultaneously `AGENTS.md` §3's *"one file, one job"* and §4's *"a test that still passes when
the implementation body is deleted is a defect"*, in the same artifact. **Dispatched as T22b** with the
measurement above as its evidence.

## A dead-export audit, and why most of it is NOT the same defect

The T22 finding prompted a sweep of every exported `src/sim/combat/**` function that no other `src/`
file calls — 18 of them. **Most are legitimate**, and the distinction matters:

| Helper | Other `src/` callers | Test references | Verdict |
|---|---|---|---|
| `deathWindowElapsed`, `isDying` | **0** | **0** | **dead code + duplicated rule — the defect** |
| `recomputeStatBlock` | 0 | **14** | legitimate: tested API whose consumer is M3's ability system |
| `buildCandidates`, `emitSpread`, `clampToBounds`, … | 0 | several | legitimate: pure functions exercised directly by tests |

**The rule I extracted: a zero-caller export is fine when a test calls it; it is a defect when the rule
also exists a second time in a caller.** `recomputeStatBlock` will be consumed in M3; `deathWindowElapsed`
was *already* duplicated by the only code that needed it.

## Corrected state — worker self-reports vs my measurements

**T22's report does not exist, so this table is entirely my own measurement:**

| Claim | Measured |
|---|---|
| lint / typecheck | **0 / 0** |
| `pnpm run test` | **55 files / 536 tests** |
| `R-7.*` (all ten) covered | **yes** |
| `R-7.6` boundary pinned | **yes — in `cleanup-system.ts`'s inline copy only** |
| `health.ts`'s exported boundary helpers | **dead; unpinned; duplicated** → T22b |


---

# M2 — final position, and why it is NOT being reported as gate-passed

**HEAD `9f38cc3`.** lint **0** · typecheck **0** · `test` **56 files / 545 tests** ·
`test:determinism` **13 / 13** · rule coverage **44/51** (the 7 gaps are M3's ability rules).

## Landed: seven tasks, every claim independently reproduced

| Task | Deliverable | How I verified it |
|---|---|---|
| T20 | `10` §3.1/§3.2 reconciled (PW-1, PW-2, C22) | doc-only; the **owner** doc was corrected, not the consumer |
| T21 | `R-6.13` damage pipeline, stats, coverage checker | mutated to the rejected stage order → **4 tests red** |
| T23 | `R-5.6` seven strategies, collision, spatial hash | mutated first-wins→last-wins → **tie test red**; scope expansion checked against `10` §3.3 row 415 / C5 |
| T24 | `R-8.*` statuses, `R-8.4` stacking table | mutated Burn eviction → **eviction test red** |
| T25 | `R-5.8`–`R-5.11` projectiles, `R-11.14` cap, zones | **3 mutations red**: motion order, pool `release` deleted, drop→recycle |
| T22 | `R-7.*` health, death, DYING pooling | worker never reported → verified by measurement; found the duplicated boundary (below) |
| T27 | **D2 fix** — the systems wired into `stepSimulation` | deleting the seam → **4 tests red** |

**Rule coverage 44/51.** All 7 gaps (`R-5.2/3/4/5/12/15/16`) are ability/loadout rules that `15` §5's
M2 non-goals assign to M3 — each checked against its rule text, not assumed from the ID.

## The three defects I found — two of them by looking where no task pointed

**D1 — `GameEvent`'s discriminant collides with four frozen `02` §8.2 payloads** (`Q-23`). Proven:
the type resolves to `never` (`error TS2322`); `TelegraphStarted` widens to `"TelegraphStarted" & string`
and **fails silently**. The defect is in the **owner's** artifact, so it is an owner call; a documented
workaround is in place. Blocks M4's `EntitySpawned` and M6's `TelegraphStarted`.

**D2 — `stepSimulation` never executed the systems** (`Q-24`). **Zero production callers of
`REGISTRY.run`.** Every M2 rule was reachable only by tests deep-importing the registry, so
`createSim` + `stepSimulation` produced a world where **combat never happened**, and **deleting all
seven systems would have left the suite green.** Found by T26 — which correctly returned **BLOCKED**
rather than build a harness that only appeared to work. Fixed by T27; verified non-vacuous.

**D3 — combat state is not hashed** (`Q-25`, **open**). `R-16.5`'s fold reads `world.stores.byName`
(`state-hash.ts:216`); every M2 combat system writes a per-`World` `WeakMap` store instead
(`health-system.ts:36`, `projectile-system.ts:49`, `status-effect-system.ts:18`) — while
`TargetingSystem:89` reads the *other* `Health`. **Split-brain health model, and combat can diverge
between two runs of one tape without `stateHash` noticing.** It is also why T27's regenerated golden
tape was byte-identical — a red flag the brief asked it to report, and it did.

## M2's gate, honestly

| `15` §5 requirement | State |
|---|---|
| Rules obey the rulebook headlessly | **met for the rules M2 owns** (44/44), each mutation-verified |
| Combat executes via the public sim API | **met** after T27 |
| Combat state is deterministic *and hashed* | **NOT met — D3/Q-25** |
| Combat **visible in the §11.3 harness** (M2's own evidence) | **NOT met, not built** — no `RenderSnapshot` producer, no `PerfCounters`, combat stores unexported |
| §11.5 playtest rows, owner-accepted | **not produced** |

**So: M2 is NOT gate-passed and is NOT push-eligible.** Two independent reasons — D3 leaves combat
determinism unvalidated, and M2's own declared browser evidence does not exist. Reporting either as
complete would be `AGENTS.md` §5's fake functionality and §6's "never describe unfinished work as
finished."

## What M2 needs next, in order

1. **Q-25 / D3** — choose the authoritative store (I recommend unifying on `world.stores.byName`) and
   make combat state hashed, then regenerate the goldens with a hash that **does** move.
2. **The §11.3 harness (T26)** — needs the `RenderSnapshot` producer, `PerfCounters`, and store exports
   first; T26's four blocking claims are all verified.
3. **The M2 review round** — one frozen revision, reviewers in a batch on narrow slices.
4. **§11.5 playtest rows** — owner-accepted.

## The one question I would put to a reviewer of my own work

Every check I ran was correct and **three of them were structurally blind to D2**:

- **mutation testing** always went through `REGISTRY.run` — it proves a *rule* is enforced, never that
  the rule *runs*;
- **`pnpm run test -- combat`**'s 545 tests all deep-import the registry, so the count is real but says
  nothing about the step API;
- **the determinism suite** replays through the public API and passed **because** no systems were wired.

**The question I never asked until T26 forced it: for each integration point, which test would fail if
the two halves were never connected?** A suite that tests each half in isolation cannot answer it — and
that is the fourth instance of this shape in this project, after M1's unenforced `R-16.6`, M0's
one-axis probes, and the `R-7.6` boundary duplicated in an untested copy.

---

## The review dispatch failed twice, the same way — recorded as a mechanism fix

**Attempt 1 (silent, worse):** I built the three reviewer plans with `# M2 review — slice N: …` as the
top-level heading and **no `## Task 9N:` heading**. `task-brief` extracts by task heading, found none, and
`oc-dispatch` exited **0** having dispatched nothing:

```
task 91 not found in /tmp/M2-rev-91.md (no heading matching 'Task 91')
```

**Exit code 0 on a dispatch that did nothing.** I only caught it because I went looking for the findings
and the worktrees did not exist. *The general lesson, and it applies to every delegation tool: a
dispatcher's success status is not evidence that work started — verify the artifact exists.*

**Attempt 2 (loud, better):** with headings fixed, reviewer 92 returned **BLOCKED** and diagnosed the
second bug precisely, before I had noticed it:

> `.sdd/task-92-brief.md` is 7 lines (a title + 3 global constraints) with no request … the diff is
> outside the worktree and unreadable … `.sdd/` is gitignored so the request is in no git ref … base
> `4486045` equals both worktree HEAD and the main repo HEAD, so the change-under-review range is
> unidentified … **This is the exact failure recorded for the previous task-92 reviewer
> (`M1-dispatch-log.md:196-237`), which correctly returned BLOCKED rather than guess.**

**Two distinct causes for the 7-line brief**, both now understood:

1. **My headings were the wrong shape** — fixed by inserting `## Task 9N:` (the M2-tasks trap, again).
2. **`task-brief` copies the task section *plus* `Global Constraints`, and a section ends at the next
   heading of the same-or-higher level** (`task-brief` lines 4-6, 33-35). With `### Global Constraints`
   placed *after* my task body, the task section **terminated at it** and only the heading line printed.
   **Fix: put `Global Constraints` first**, then the task heading and body. Verified — the brief now
   renders 60-69 lines with the full body.

**Reviewer 92 was right to refuse**, and its 85-line route enumeration found a real third problem I had
not considered: **`.sdd/` is gitignored**, so a reviewer cannot reach the request through git, and the
diff must be **copied into the reviewer's own worktree**. That is now the setup:

```
reviewer 91: diff=532958 B  brief=62 lines  nm=yes
reviewer 92: diff=532958 B  brief=60 lines  nm=yes
reviewer 93: diff=532958 B  brief=69 lines  nm=yes
```

**Cleanup detail worth recording:** `oc/task-93` was already held by an **M1** review worktree
(`m1-review-3`). I checked `git rev-list --count dev..oc/task-93` → **0**, confirmed M1's findings are
preserved in `docs/plans/M1-review-round-8-adjudication.md`, then reclaimed the branch. Reviewer 92's
attempt-1 diagnosis is preserved at `.sdd/reviews/batch-m2-1/reviewer-92-BLOCKED-attempt1.md` — a
BLOCKED report is evidence, not waste.


---

## Round 19 — the harness landed, and three gate conditions were measured rather than assumed

### Merged: T29 (review fixes), T30 (harness + `RenderSnapshot` + `PerfCounters`)

**Integrated gate @ `5cb5344`:** lint **0** · typecheck **0** · `test` **65 files / 588 tests** ·
`test:determinism` **19 tests** · `build` **0** · `test:browser` **7 passed**.

### Q-27 resolved against the design — the snapshot producer was M1's

I had raised this as a roadmap-ownership gap. **The design answers it four times**, so it was my call, not
the owner's: `02` §3.1's accumulator pseudocode (M1's headline deliverable) **ends by calling
`publishRenderSnapshot`**; `15` §11.3 says the contract is *"fixed at M1"*; `13` §11.2 puts
`PerfCounters` in **L0 `core`**; and `15` line ~1020 already resolves M6's listing as a *conditional
shape correction* (*"M6 writes nothing in `src/sim/snapshot/**` at all"*).

**Neither artifact existed.** T30 built both. **On attribution I was careful:** `M1-gate-checklist.md`
never claims them — **M1's record is honest**; what is wrong is `15` §11.3's premise that they *"already
exist"*. **A design doc naming a seam is not evidence the seam was built.**

### The harness renders — and I verified it by decoding pixels, not by trusting a summary

T30 could not view its own screenshots (no image input); **neither can I**. So I decoded the PNGs to raw
pixels:

| | damage lab | status lab |
|---|---|---|
| distinct colours | **179** | **179** |
| non-background | white ×87,918 on `(13,15,23)` | white ×86,714 **+ yellow `(224,209,87)` ×1,400** |

**A blank canvas yields 1 colour.** Different md5s, and the **status yellow appears only in the status
lab** — so the two labs render different things, not the same frame twice. **The rendering half is
verified.**

**And the gate's own `size > 0` check could not have found a blank screen** — a 14 KB PNG of nothing
passes it. That is §6's *"a check whose result is the same under both hypotheses"*; T30b replaced it with
a **colour-count assertion plus a control that collapses it**.

### All four harness items closed, and the write-only rule now has a check

`pnpm feel --lab damage|status` measured **exit 124 (timeout)** — it launched a blocking Vite server. Now
**exit 0**, headless, printing the rules the labs exist to show. The `PerfCounters` write-only rule had
**no check** — I proved it by planting a sim counter **read** and watching **24/24 architecture tests stay
green**. Now:
`tests/architecture/perf-write-only.{ts,test.ts}`, suite **24 → 28**, and re-running the same experiment
gives `× no src/sim source reads a perf counter`.

**T29's status-owner fix is now visible in evidence**: the lab prints
`tick=30 kind=Poison targetIndex=10 amount=5`, and the driver seeds `sourceHandle` and `targetHandle` as
**different** handles — so the periodic tick provably lands on the **container's owner**, not the applier.

### Three gate conditions measured, and I am not calling M2 gate-passed

| `15` §3.1 M2 gate | Measured | Verdict |
|---|---|---|
| **1. Rule coverage** | **42/51**; the 9 uncovered are `R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17` | **PARTIALLY MET** — every uncovered ID is an **ability** rule whose code is at `sim/abilities/**`, **M3's write scope**; M2's own goal rules are covered 42/42 |
| **2. Pool non-vacuity, per type** | `DamageInstancePool` **fails correctly**; **`ProjectileStore.despawn` does NOT** — 588/588 green with its release deleted | **NOT MET** — T31 dispatched |
| **3. Determinism** | 19 tests, same seed + tape → identical hash | **MET** |

**Condition 1 is a roadmap contradiction, not an M2 shortfall.** `15` line 712 demands every `R-5.*` have
a naming test *in M2*; `15` line 395 assigns `sim/abilities/**` to *M3*; and **M3's Read list is
`R-9`/`R-10`/`R-16` — `R-5` is not in it.** The nine IDs fall in the seam. **I did not "fix" this by
writing vacuous M2 tests for M3 rules or by editing the gate to pass** — recorded in
`M2-gate-condition-1-contradiction.md` as an owner call.

**Condition 2's defect is the same shape as T29's, one layer out:** there, the *leaf* pool had no
invariant; here the leaf pool has one and **the store's wrapper around it is untested** —
`grep -rn "despawn(" tests/` returns **nothing**. Found only because I re-ran the mutation I had
previously *claimed* was satisfied, and because my first regex **silently failed to apply** (588/588
would otherwise have "confirmed" it).
