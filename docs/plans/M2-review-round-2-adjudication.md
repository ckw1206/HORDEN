# M2 review round 2 — adjudication

**Frozen revision `4486045..f246f5d`** (38 commits, 58 files, +3,837/−62). Three reviewers, each on a
narrow slice, each in its own worktree with the diff, brief and `node_modules` seeded.

**Per `AGENTS.md` §2 I adjudicated every finding against the code.** All were verified by me except where
noted. **Round result: NOT CLOSED — three High findings upheld**, one of which **refutes a number I had
published**, and one of which **both reviewers found independently**.

Baseline measured this session: `test` **65 files / 590 tests**, `test:determinism` **19**, `depcruise`
**no violations**, browser **7/7**.

---

## Reviewer 92 — the seam, and it refuted my coverage claim

### 92-1 UPHELD (High) — **my "42/51" was wrong; the honest figure is 40/51, and two gaps are M2's own**

The checker's semantics are explicit (`tests/unit/combat/rule-coverage.ts:92`): *"test names are pulled
from the `it("…")` / `test("…")` first argument."* The reviewer measured **40/51**. **I reproduced it**,
names-only:

```
total M2 IDs: 51 | covered by TEST NAME: 40 | uncovered: 11
uncovered: R-5.1 R-5.2 R-5.3 R-5.4 R-5.5 R-5.12 R-5.13 R-5.14 R-5.15 R-5.16 R-5.17
```

**My 42 counted an ID appearing anywhere in a test file — including comments.** Two were credited by a
comment and nothing else:

```
tests/unit/combat/zones.test.ts:2    * ... §8, `R-5.13`). Zones are ...
tests/unit/combat/health.test.ts:297 // No second death: EntityDied (the reward trigger, R-5.14) ...
```

**And it is worse than a wrong number.** I had argued all uncovered IDs are ability rules M3 owns.
**`R-5.13` (Area of effect) and `R-5.14` (on-hit/on-kill trigger ordering) are M2's own** — the damage
pipeline and `zones.ts`, both under `15` line 654's *"`src/sim/combat/**` (includes … `combat/collision/**`)"*
and line 674's *"zones, triggers"*. **So two of the eleven are a genuine M2 gap**, and my "roadmap seam"
argument covered them by association rather than by evidence.

**I published a number that my own checker disagreed with, and only a fresh reviewer caught it.**
Corrected in `M2-gate-condition-1-contradiction.md`; **T33 dispatched.** The seam question is now a
**nine-ID** question, not eleven.

### 92-2 UPHELD (High) — a despawned entity's status container survives, and the next occupant inherits it

- `StatusStore` (`src/sim/combat/status-store.ts:37`) keys containers by **entity index** and has **no
  `remove`**.
- `CleanupSystem.finalizeDying` (`src/sim/systems/cleanup-system.ts:62`) unlinks **only the health
  record**.

So entity A dies, its slot is recycled to entity B, and **B silently inherits A's Burn/Poison/Slow**.
`R-8.1` scopes statuses to an entity; a container outliving its entity violates that. **And it is
invisible to `stateHash`** because `StatusEffects` is not folded (Q-26) — so replay would not catch it.
**This is the `R-7.7` generation-reuse class again**, and it is exactly what the reviewer says M3 will hit.

### 92-3 UPHELD (High) — `R-5.14`'s trigger ordering is **unimplemented**

`DamageSystem` never calls `applyStatusToEntity`; **no production path applies a status at all.**
`R-5.14`'s on-hit/on-kill ordering is M2's rule and has no implementation. This is consistent with
`R-5.13`/`R-5.14` being the two uncovered M2 IDs — **the coverage gap and the implementation gap are the
same gap**, found from two directions. **M2's combat core is materially incomplete**, not merely
untested.

### 92-4 UPHELD (Medium) — the `Q-23` workaround diverges from the frozen owner

`02` §8.2 is the **owner** of the event catalogue; M2 renames the payload field `kind`→`statusKind` and
casts past the discriminant. **Disclosed, but per `AGENTS.md` §1 a consumer does not rewrite the owner's
artifact** — the owner is corrected, or the consumer conforms. Correctly escalated, not silently done.

### 92-5 UPHELD (Medium) — the gate checklist's own numbers are not reproducible

The checklist reports coverage as **44/51, 42/51 and 40/51 in the same document**, with stale test counts
(55/540, 3/13) against measured 65/590 and 4/19. **Its "not gate-passed" verdict is correct; its central
number is not.** Fixed by this adjudication — the number is now **40/51** everywhere.

### 92-6 — independently found the §11.5 gap
Same finding as mine (`M2-damage-lab.json` absent). **Converging evidence from a source that had not seen
my note.** T32 covers it.

---

## Reviewer 91 — did the round-1 fixes actually fix anything?

**Items 1 (Health fold), 2 (status tick targets owner), 3 (all five pools), 7 (`02` amendment): PASS
under mutation.** So **round 1's fixes are real** — verified independently, not taken on trust.

### 91-4 UPHELD (Medium) — `runTimerAdvances`' phase gate is untested in the negative direction

Mutating it to **always true** left **392 tests green**. `R-1.15`'s gate decides when `runTimeS` advances;
one direction is pinned, the other is not. **Same shape as the D2 hole**: a rule enforced, its complement
unchecked.

### 91-5 / 93-4 UPHELD (High) — **the write-only check is evadable, and both reviewers found it**

Reviewer 91: *"a destructuring read (`const { hotPathAllocs } = perf`), a computed non-literal key, a
spread, or passing the whole object all evade the tree scan."* Reviewer 93 independently: *"F3
destructuring and computed non-literal key evade the checker."*

**I reproduced it** — planting a destructuring read that **branches** on a counter in a real sim file:

```
 Tests  28 passed (28)        <- green, with a live R-16.3 violation in src/sim/combat/health.ts
```

**This is the second time this exact rule shipped a check that does not hold.** T30 had no check at all; I
proved that by mutation and T30b added one; **the added one is evadable.** The lesson is not "add another
regex" — a syntactic scan cannot enforce a semantic rule, and **two rounds of evidence now say so.**

### 91-6 UPHELD (High) — **the status lab mislabels which status took the periodic tick**

`src/app/dev/lab-observation.ts:188-198`: `currentKind` is set from `entry.kind` **inside the application
loop**, and the ticking loop (line 211-215) never updates it — so `dealDamageTo` attributes **every**
periodic tick to the **last-applied** kind.

**And the committed evidence shows it.** `docs/evidence/M2/M2-status-lab.txt` line 15-16:

```
  tick=30 kind=Poison targetIndex=10 amount=5
  tick=30 kind=Poison targetIndex=10 amount=5
```

**Burn's tick interval is 0.5 s = 30 ticks** (`burn.ts:21`); **Poison's is 1.0 s = 60 ticks**
(`poison.ts:21`). **A tick at tick 30 cannot be Poison.** Both lines are Burn, mislabelled.

**So the artifact I pixel-verified as "real rendering" contains a wrong number** — and the PNG being real
says nothing about the text being right. **My pixel check was sound and insufficient**: it verified the
image, not the claims beside it.

---

## Reviewer 93 — the new surface

### 93-1 UPHELD (High) — `RenderSnapshot` does not conform to `02` §9.1

- **F1: lane 0 is a raw slot index, not the declared `R-16.7` handle** — and *"a `Float32Array` cannot
  hold the handle"*. So the packed layout **cannot represent what the interface declares**.
- **F2: no double buffer**, and `camera?: never` is absent.

`02` §9.1 is explicit: *"The sim writes into buffer A while render reads buffer B; the buffers swap after
each completed tick batch."* **The producer is single-buffered**, so the tearing guarantee the doc states
is not provided. The interface is the owner's; **the producer conforms or the doc is amended** — and since
T30's producer was written *from* that doc, the discrepancy is real work, not a doc-vs-doc dispute.

### 93-3 PASS — layer rules hold **in both directions**, with 6 planted violations all caught
### 93-5 PASS — no M6 content in the harness; the prototype-art label is present; counters measured
### 93-7 PASS — **all 7 named new guards fail when neutered** (the vacuity sweep is clean)
### 93-6 UPHELD (Medium) — committed evidence is not byte-reproducible
Absolute path embedded in the `.txt`, and a nondeterministic PNG. **`14` §15 wants the artifact read back
from disk**; an absolute path makes it machine-specific. T32 covers the reproducibility half.
### 93-8 UPHELD (Medium) — per-frame allocation in the publisher and harness; unstable buffer identity
`AGENTS.md` §4 forbids allocation on any path reached from the fixed-timestep update **or the render
loop**. The snapshot publisher runs every frame.

---

## Round-2 disposition

| Finding | Severity | Disposition |
|---|---|---|
| 92-1 coverage is 40/51, not 42/51; `R-5.13`/`R-5.14` are M2's | High | **UPHELD** — my number corrected |
| 92-2 status container survives despawn, inherited on slot reuse | High | **UPHELD** |
| 92-3 `R-5.14` trigger ordering unimplemented | High | **UPHELD** |
| 92-4 `Q-23` workaround diverges from the frozen owner | Medium | **UPHELD** |
| 92-5 checklist numbers not reproducible | Medium | **UPHELD** — fixed here |
| 91-4 `runTimerAdvances` negative direction untested | Medium | **UPHELD** |
| 91-5 / 93-4 write-only check evadable | High | **UPHELD, reproduced** |
| 91-6 status lab mislabels tick kind | High | **UPHELD, reproduced** |
| 93-1 `RenderSnapshot` non-conformance (handle, double buffer) | High | **UPHELD** |
| 93-6 evidence not byte-reproducible | Medium | **UPHELD** |
| 93-8 per-frame allocation, unstable buffer identity | Medium | **UPHELD** |

**Round 2 produced nine findings at High or Medium, and it is NOT closed (§9).** Fix queue: **T33**
(coverage + `R-5.13`/`R-5.14`), **T34** (status container lifecycle + `R-5.14` ordering), **T35**
(`RenderSnapshot` conformance + allocation), **T36** (write-only check that cannot be evaded + the lab
mislabel + `runTimerAdvances`), with **T32** already running for §11.5.

**What the round confirms:** round 1's fixes are real (four items PASS under mutation), the layer rules
hold both directions, and all seven new guards are non-vacuous. **The failures are in what the guards
*assert*, not whether they can fail** — an evadable check, a mislabelled artifact, a producer that meets
the doc's shape but not its guarantees.

---

## Process note — T32 stalled, and the dispatch reported it as an ERROR

The first T32 dispatch ended with `"status":"ERROR", "error":"status DONE but no commits in
<base>..<base>"` — **the worker reported DONE having committed nothing.** Its worktree sat at the base
commit, `docs/evidence/M2/` had **no `.json`**, and there was no report file.

**Per §2: "a stalled or truncated worker is a failed worker, whatever status it returned."** I checked the
artifact before believing the status, found nothing, and re-dispatched into a **fresh** worktree with a
**fresh** brief (an `oc-dispatch` retry needs the stale branch and directory removed first — the same
mechanical trap as M1's T8).

**Worth recording because the failure mode is the quiet one:** every other dispatch this round produced a
report and a diff I could read. This one produced a status line that *looked* like success
(`DONE`) and no artifact at all. **The check that caught it was `ls` on the expected output path**, not
anything in the dispatch result.

**And the round-2 reviewers hit the same thing in miniature:** reviewer 93 reported that
`.sdd/reviews/batch-m2-2/frozen.diff` was **missing from its worktree** and *"regenerated the missing
input from git diff"*. I had copied it before dispatching — so either the copy raced the dispatch or the
worktree was recreated. **Reviewer 93 recovering the input itself, and saying so, is the behaviour that
made its review usable**; a reviewer that silently reviewed nothing would have returned a clean verdict
on an empty range.

---

# Round 2 fix status — `7f7717f`

| Finding | Fix | My independent re-verification |
|---|---|---|
| 92-1 coverage 40/51; `R-5.13`/`R-5.14` M2's | **T33** — AoE + trigger ordering implemented | coverage by test name **42/51**, nine remaining all M3's |
| 92-2 status container survives despawn | **T34** — `StatusStore.remove` called beside the health unlink | dropping `statuses.remove(handle)` fails *"releases a dead entity's statuses so a recycled slot starts clean"* |
| 92-3 `R-5.14` ordering unimplemented | **T33** — `src/sim/combat/triggers.ts` added | file exists; tests name the rule |
| 92-4 `Q-23` workaround diverges from the owner | **open** | owner call |
| 92-5 checklist numbers not reproducible | **fixed** in the checklist itself | 40/51 → 42/51 recorded with the reason |
| 91-4 `runTimerAdvances` negative direction | **open** (T36 candidate) | — |
| 91-5 / 93-4 evadable write-only check | **T34** — enforced **structurally** | see below |
| 91-6 status lab mislabels tick kind | **T34** | see below |
| 93-1 `RenderSnapshot` non-conformance | **T35 dispatched** | — |
| 93-6 evidence not byte-reproducible | **T32** (JSON half) + regenerated | JSON re-derivation test, proven non-vacuous |
| 93-8 per-frame allocation, unstable buffer identity | **T35** | — |

## The two fixes I checked hardest, because both were "fixed" before and were not

### The write-only rule: T34 changed the approach, and that is why it works

T30 shipped **no check**; T30b added a **text scan**; reviewers 91 and 93 independently showed the scan is
**evadable**; I reproduced it. **T34 stopped patching the scan and made a read impossible by
construction**: `Sim.perf` is now a `PerfCounterSink` whose only members are **void-returning setters**.

**Verified against the real type**, which is the only test that means anything:

```
src/sim/combat/health.ts(279,19): error TS2551: Property 'activeEntities' does not exist on type
  'PerfCounterSink'. Did you mean 'setActiveEntities'?
```

**This is the third attempt at this rule and the first that holds** — and the reason is that the first two
enforced it **syntactically** while the rule is **semantic**. A scan enumerates spellings; a type
enumerates *reachability*. **Worth recording as the general lesson:** when a rule keeps being evaded,
check whether the enforcement mechanism is at the right level, rather than closing the next spelling.

**One honest caveat:** my *first* mutation test of T34's fix **passed** — because I hand-wrote a fake
`{ perf: { activeEntities: number } }` annotation instead of using the real `Sim`. **The fake type
defeated the structural check**, exactly as a fake fixture defeats any test. Re-run against the real
`Sim`, it fails as it should. *Fifth time this milestone that a mutation needed verifying before its
result could be believed.*

### The status lab: the fix is visible in the artifact

Before T34 the committed evidence read `tick=30 kind=Poison` twice; the tick at 30 **cannot** be Poison
(Poison's interval is 60). Measured after:

```
  tick=30 kind=Burn   targetIndex=10 amount=5      <- Burn's interval IS 30
  tick=60 kind=Burn   targetIndex=10 amount=5
  tick=60 kind=Poison targetIndex=10 amount=3      <- both fire at 60, as the intervals predict
```

**Two statuses with different intervals, each attributed to the right one at the right tick** — and the
tape was widened to 65 ticks so both actually fire. **The artefact now corroborates the rule instead of
contradicting it.**

## Round 2 is still NOT closed

`93-1` (`RenderSnapshot` handle + double buffer) is **T35, dispatched**; `91-4` and `92-4` remain open.
**Per §9 the round ends when a round produces no blocker and no high finding** — so M2 stays
**not gate-passed**, and the checklist says so.

**Integrated gate `7f7717f`:** lint 0 · typecheck 0 · **72 files / 632 tests** · determinism **24**.


---

# Round 2 CLOSED — `52a8ea2`

**Every finding is now fixed or rejected in writing with the quoted line** (`AGENTS.md` §9). T36 landed
the last two.

## The event-catalogue collision (D1/Q-23) — resolved by amending the **owner**, not by escalating

I had escalated this to the owner. **That was wrong, and tracing it showed why:** the two halves of the
contradiction are **both in `02-simulation.md`** — the envelope at line 523 (`kind: K`) and the four
catalogue rows in §8.2 that each declare their own `kind`. **A single owning document contradicting
itself is not an owner-versus-consumer dispute**, and `AGENTS.md` §1's *"fix the consumer"* rule does not
apply where the consumer is right and the owner is internally inconsistent.

**What I measured changed the severity assessment.** Not all four rows behaved alike:

| Row | `"<Event>"` ∩ payload | Behaviour |
|---|---|---|
| `StatusApplied`, `StatusExpired` | ∩ `StatusKind` = **`never`** | **hard `TS2322`** — fails loudly |
| `EntitySpawned` | ∩ `EntityKind` (branded `string`) | **compiled** — silently meant two things |
| `TelegraphStarted` | ∩ untyped → `"TelegraphStarted" & string` | **compiled** — silently wrong |

**Two rows fail loudly and two fail silently**, and the silent pair blocked M4 and M6 respectively. That
asymmetry is why the original finding read as "mostly cosmetic" — the loud half made it look handled.

**T36 applied Option A** — payload renames (`entityKind`, `statusKind`, `statusKind`, `telegraphKind`) —
amending `02` §8.2 in the **same change** as the code (§5), and removing M2's `as GameEvent<"StatusApplied">`
workaround. **M2's local workaround had been the honest half of Option A all along**, with a comment
naming the collision and citing the plan; it is now unnecessary.

**Non-vacuity, verified by me:** restoring `kind` on `EntitySpawned` produces

```
error TS2339: Property 'entityKind' does not exist on type 'GameEvent<"EntitySpawned">'
error TS2322: Type '"EntitySpawned"' is not assignable to type '"EntitySpawned" & { readonly __brand: "EntityKind" }'
```

**And a caveat worth recording:** with that regression in place the **runtime test file still passed
4/4**. The check lives in **`typecheck`, not the vitest suite** — so a future session that runs only
`pnpm run test` will not see it. **Typecheck is load-bearing here, and `AGENTS.md` §10 already says to
run lint and typecheck before reporting**; this is the first concrete case in M2 where a rule is enforced
**only** there.

## `runTimerAdvances` — the negative direction is pinned

T36 added *"advances runTimeS in the phases R-1.15 allows (RUN_ACTIVE, BOSS_INTRO)"* and *"does NOT
advance runTimeS in the phases R-1.15 excludes"*. **Verified by mutation** — forcing the gate to
`return true` now yields:

```
× does NOT advance runTimeS in the phases R-1.15 excludes
```

**Reviewer 91's finding is closed**: the round-1-era mutation that left 392 tests green now fails.

## Final disposition — every round-2 finding

| Finding | Severity | Disposition |
|---|---|---|
| 92-1 coverage 40/51; `R-5.13`/`R-5.14` M2's | High | **FIXED** (T33) — 42/51 |
| 92-2 status container survives despawn | High | **FIXED** (T34) — verified red under mutation |
| 92-3 `R-5.14` ordering unimplemented | High | **FIXED** (T33) — `sim/combat/triggers.ts` |
| 92-4 `Q-23` diverges from the frozen owner | Medium | **FIXED** (T36) — owner amended |
| 92-5 checklist numbers not reproducible | Medium | **FIXED** — corrected in place |
| 91-4 `runTimerAdvances` negative direction | Medium | **FIXED** (T36) — verified red |
| 91-5 / 93-4 evadable write-only check | High | **FIXED** (T34) — structural, verified by typecheck |
| 91-6 status lab mislabels tick kind | High | **FIXED** (T34) — evidence regenerated correctly |
| 93-1 `RenderSnapshot` non-conformance | High | **FIXED** (T35) — verified red twice |
| 93-6 / F-4 evidence not byte-reproducible | Medium | **FIXED as documented** — `.json`/`.txt` reproducible, PNG not, and the README says so |
| 93-8 per-frame allocation, buffer identity | Medium | **FIXED** (T35) |

**No blocker and no high finding remains outstanding. Round 2 is closed by §9's test.**

**Integrated gate `52a8ea2`:** lint **0** · typecheck **0** · **75 files / 646 tests** · determinism
**24** · build **0** · `pnpm feel --lab damage` **exit 0**.
