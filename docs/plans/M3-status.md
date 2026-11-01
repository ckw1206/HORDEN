# M3 — Build system: status

**Started:** 2026-10-31, immediately after M2's implementation closed at `6765c6f`.
**Owner instruction:** *"after M1 is done, pls keep working on M2 and further milestones ... and so on."*
The owner is AFK; **M2's gate decisions are queued, not blocking M3's implementation.**

---

## Why M3 started before M2's gate was signed

**M2's implementation and evidence are complete and verified; what is open is a decision, not work.**

- Condition 1 is MET for the **42 rule IDs M2 owns** and NOT MET for **nine that belong to M3's
  `sim/abilities/**`** — and **M3 is precisely the milestone those nine rules govern.**
- So *starting M3 is the thing that makes M2's condition 1 satisfiable.* Waiting would leave both
  milestones blocked on each other.
- The other two open items are documentation decisions the owner reserves (`15` §11.5's evidence path;
  the `R-5` Read-list correction in `docs/plans/M2-M3-R5-read-list-correction.md`).

**This is not "starting the next phase early"** (`AGENTS.md` §5). M2's phase **works**: its gate conditions
2, 3 and 6 are MET, its review rounds closed with a declared residual, and its evidence is on disk. What is
unfinished is a *gate ruling*, and §8 says the coordinator takes the minimal option and records it as the
owner's call when the owner cannot answer before the next dependency.

---

## What M3 owns — 37 rule IDs, measured

| Group | Count | IDs |
|---|---|---|
| `R-9` experience, orbs, level-up, choice generation | 13 | `R-9.1`–`R-9.13` |
| `R-10` upgrades, rarity, eligibility, application, evolutions | 15 | `R-10.1`–`R-10.15` |
| `R-5` ability system (the nine M2 could not own) | 9 | `R-5.1`–`R-5.5`, `R-5.12`, `R-5.15`–`R-5.17` |

**M3's gate (`15` §3.1), verbatim:** *"An upgrade offer is generated, applied, persisted in-run, and
replayed to the same hash."*

---

## Running task list

| # | Task | Status |
|---|---|---|
| **T41** | Ability definitions as data + registry; the runtime instance; slots and starting loadout | **DONE — merged `68a23b3`** |
| **T42** | Firing path: cooldowns, interval vs cooldown, GCD, fire ordering, multi-hit | **DONE — merged `57a735c`** |
| **T43** | Content loader + validator + registry for abilities/upgrades/evolutions | **DONE — merged `b35df2d`** |
| **T44** | Offer generation: eligibility, rarity walk, draw algorithm, fallbacks | **DONE — merged `93db479`** |
| **T45** | Application: level-up state machine, XP/orbs, stat recompute, slot accounting | **DONE — merged `d9d71f0`** |
| **T46** | Evolutions; ultimate; summons | **DONE — merged `0d766d7`** |
| **T48** | Connect the run's progression to the `R-16.5` hash | **DONE — merged `2eb14d2`** |
| **T49** | Fold the ability slot arrays into the hash (`04` §1672 remainder) | **DONE — merged `6bc4860`** |
| **T50** | Fold the `Summon` store + the design-vs-fold agreement check | **DONE — merged `4dc66de`** |
| T47 | In-run persistence + replay to the same hash; the gate artifact | pending T46 |

---

## M3 inherits M2's standards — and one of them is a warning

`docs/plans/M3-tasks.md` carries the seven. **The most expensive one to relearn:**

> **A fix that narrows a hole has not closed it.** Every M2 fix that held made the wrong thing
> **unexpressible**; every fix that failed narrowed a hole.

**The per-entity leak took four attempts.** Round 2 released on one call site; T38 found a second path;
T39 found the release was optional; T40 found the raw `free` bypassed the queue — and only closed it by
making **freeing *is* releasing**. **Each fix was correct where it was applied and wrong about its
boundary.**

**And the coordinator's own instrument failed three times** — the last one on T40 itself, where a probe
built a handle the table had never allocated, so `free` correctly refused it and my experiment could not
distinguish "leak" from "invalid setup". **Verify the instrument before believing its reading**, not just
after.


---

## T41 landed at `68a23b3` — and it took four worker runs

**Integrated gate:** lint **0** · typecheck **0** · **82 files / 693 tests** · determinism **24** ·
depcruise **0**.

### Three runs truncated mid-tool-call, and the diagnosis matters

Runs 1, 2 and 3 all ended with `no report written`, and the captured `last_text` was literally
`"Now remove the unused import in the slots test.\n\n<parameter name=\"edit\">"` — **an output-length
truncation, not a logic failure.** The worker was producing correct work and being cut off mid-write.

**What I did, in order:**

1. **Did not discard the work.** The first run had created 2,117 lines across 25 files.
2. **Committed it myself as `b5ce9c1`** so four runs of effort could not be lost, labelled `(WIP)` with the
   truncation cause in the message.
3. **Diagnosed the truncation** from the event log rather than assuming the worker was confused.
4. **Resumed the same session twice** with progressively narrower briefs — *"one edit per response"*. **The
   session truncated again in 5 seconds / 2 steps**: a poisoned context keeps failing, so resuming it was
   the wrong tool.
5. **Dispatched a fresh session seeded from the WIP commit.** It finished, committed three times, and
   returned `DONE_WITH_CONCERNS`.

**The lesson: a stalled worker's *work* is worth recovering even though its *run* is a failure (`§2`).**
Re-running from scratch would have burned four runs of output; the fresh session needed six minutes.

### What T41 delivered

- **12 ability records** as data (`src/content/abilities/**`), plus `R-10.14`'s registry.
- **A kind-keyed behaviour registry** (`src/sim/abilities/behaviors/`), with a test proving a **new
  ability needs no edit to an existing system** — the `AGENTS.md` §3 property, now checked.
- **The runtime instance** carrying slot, level and cooldown anchor, with `R-5.17`'s persistence modelled
  **structurally**: there is deliberately no method that levels up *and* resets.
- **Slots**: `R-5.1` (4 active with slot 1 pinned, 6 passive, 1 ultimate) and `R-5.2`'s starting loadout.

**Rule IDs now named by build tests:** `R-5.1`, `R-5.2`, `R-5.3`, `R-5.15`, `R-5.17`, `R-10.8`,
`R-10.9`, `R-10.12`, `R-10.14`.

### I verified the central claim myself, not from the report

Mutating `applyLevel` to call `resetCooldown()` — breaking the structural persistence `R-5.17` protects:

```
× survives a level-up with its cooldown state intact (R-5.17)
Tests  1 failed | 11 passed (12)
```

**So the guarantee is real and its test can fail.**

### One scope deviation, disclosed and reviewed

T41c edited `tests/unit/combat/coverage-report.test.ts`, **outside its stated write scope**. Its reason,
which I checked: the M2 coverage gate **hardcoded all nine `R-5` IDs as uncovered**, and once T41's tests
named five of them, **that gate failed** — so `pnpm run test` could not exit 0 without the update. The
gate's own doc anticipates this: *"if an M3 rule gains a test, it fails too, and the expectation is
updated deliberately."* **Accepted as correct and disclosed rather than hidden.**

### The best thing in T41c's report

It discarded one of its own mutation proofs:

> *"mutating `assignActiveSlot`'s loop bound from `i = 1` to `i = 0` kept the suite green, because active
> slot 0 is always pre-filled by the starting loadout, so the test could not distinguish the two
> hypotheses. I discarded it and used the `isStartingSlot` mutation instead."*

**That is `AGENTS.md` §6 applied by a worker unprompted** — *"before trusting a null result, verify your
control variable actually varies the thing it claims to vary."* It is the exact error I made three times
in M2 on my own probes. **A worker catching it in itself is the behaviour this process exists to produce.**


---

## T42 landed at `57a735c` — and it filled the seam M2 left open

**Integrated gate:** lint **0** · typecheck **0** · **85 files / 716 tests** · determinism **24** ·
depcruise **0**.

`R-5.3` (interval vs cooldown), `R-5.4` (no global cooldown), `R-5.5` (explicit ordering),
`R-5.12` (multi-hit) and **`R-5.14` step 3** now have tests. **Ten `R-5` IDs are named by build tests.**

### The `R-5.5` ordering test is a real test, and I verified it fails

M2's most expensive lesson was that a test can pass while testing nothing. An ordering test with **one**
ability ready is exactly that shape. T42's test **forces the tie-break with two abilities sharing a
`slotIndex`** — `aaa_def` and `zzz_def` — so both ordering axes are exercised.

**I reversed the comparator myself:**

```
× R-5.4: two ready abilities both fire on the same tick (no global cooldown)
× R-5.5: several ready abilities resolve ascending slotIndex then ascending defId
× R-5.5: orderActiveInstances sorts by slotIndex ascending regardless of slot population order
Tests  3 failed
```

**Three tests fail when the order is reversed.** The ordering is genuinely protected.

### T42 filled the deferral M2 documented — and asked before assuming it was allowed

It flagged a scope reading it wanted confirmed: the brief said `src/sim/systems/**` was for
**"registration only"**, but also required `R-5.14` step 3 to reach the damage pipeline in production.
**I checked its justification against the source and it holds:**

- `triggers.ts:32` says verbatim *"the ordering is complete here and **M3 fills the**…"* hooks.
- `damage-system.ts:134`'s `applyStatuses: () => {}` was a **documented no-op seam**, not working code.
- `src/sim/combat/**` — the artifact another worker owns — **is untouched** (`git diff` empty).

**Accepted.** Filling an explicitly deferred one-line seam in a file inside the permitted scope is the
smallest option (`§8`), and it flagged the interpretation rather than assuming it.

### T42 reported the most important thing plainly

> *"The firing path is complete and exercised, but no loadout and no per-slot Target store exist yet (both
> are later tasks). In production the `AbilitySystem` therefore sees no slots (idle)… Its tests inject slots
> + a target oracle to drive the registered system end-to-end. **This is reported honestly rather than
> papered over with a fabricated fire.**"*

**That is exactly the report I want.** The firing path is real and tested; it is not yet *reachable* in a
running game until T44/T45 build the loadout. **A worker that had said "abilities fire" would have been
describing a system nothing calls.**

### And it caught a determinism-relevant cycle honestly

`runTimerAdvances` moved from `sim/step.ts` into the `sim/systems/system-def` leaf (with `step.ts`
re-exporting, so the public path is unchanged) to break an **IR-8 import cycle**:
`sim/abilities → sim/step → sim/systems/registry → sim/abilities`. **One implementation of `R-14.3` is
preserved and consumed by both callers** — the alternative would have been a second copy of the phase rule,
which is the exact defect shape M2 spent four rounds removing.


---

## T43 landed at `b35df2d` — content is now data with a validator that names its failures

**Integrated gate:** lint **0** · typecheck **0** · **89 files / 764 tests** · determinism **24** ·
depcruise **0**.

**Twenty M3 rule IDs are now named by build tests** (`R-5.1`–`R-5.5`, `R-5.12`, `R-5.14`, `R-5.15`,
`R-5.17`, `R-9.11`, `R-10.1`, `R-10.2`, `R-10.6`, `R-10.8`–`R-10.10`, `R-10.12`–`R-10.15`).

### The validator's diagnostic is tested on its text, which is the actual requirement

`AGENTS.md` §4 says a validation failure must **name the content file, the field, and the rule ID it
violates** — *"a crash without that is a diagnostics defect, not a content defect."* T43 asserted all three
literally:

```ts
expect(text).toContain("content/upgrades/attributes.ts");
expect(text).toContain("up_attr_damage.maxLevel");
expect(text).toContain("[R-10.8]");
```

**I verified it can fail.** Neutering the cap comparison (`const cap = Number.POSITIVE_INFINITY`):

```
× names the content file, the field and the rule ID in the message (R-10.8)
Tests  1 failed | 3 passed (4)
```

### My first two mutation attempts were invalid, and that is worth recording

Attempt 1 replaced `if (!def.fallback && def.maxLevel > cap)` with `if (false)` and **left the opening
brace**, producing `Tests no tests` — a syntax error, not a result. Attempt 2 produced the same thing.
**Only the third attempt — neutering the value rather than the condition — was a valid experiment.**

**That is the third time in this session my instrument, not the code, was the defect.** The first two
"results" looked like information and were noise.

### T43 found two real design contradictions, both of which I verified

`docs/plans/M3-design-conflicts.md` records four. The two that matter:

- **`11` §5.4 contradicts its own examples.** Line 125 says a universal record authors `["any"]`; lines
  522, 543 and 553 all author `["element:fire", "any"]`. **Neither validator choice is "correct" — the
  design has to pick.**
- **`R-9.11` requires a cap exemption `R-10.8` does not state.** `fallback_heal` is authored with
  `maxLevel: 999` as an `Attribute` record, whose cap is 10. T43 exempts `fallback: true` records and says
  so. **Correct: `R-9.11`'s guarantee has a stated consequence, so it wins.**

### The gap that matters for the gate

**`fallback_essence` does not exist and cannot be authored** — `11` §5.4 marks its `essence` effect member
`[NEW — see Deferred]`. **T43's instinct was right: it authored only `fallback_heal` rather than inventing a
shape the design has not fixed.**

**Consequence: `R-9.11`'s third fallback tier is unimplemented.** T44 is dispatched with this stated
explicitly and forbidden from claiming `R-9.11` complete. **A deferred design member is a legitimate reason
for an unimplemented rule; a fabricated `essence` effect would not be.**


---

## T44 landed at `93db479` — the gate's first condition is now real

**Integrated gate:** lint **0** · typecheck **0** · **92 files / 802 tests** · determinism **24** ·
depcruise **0**.

**Twenty-five M3 rule IDs are named by build tests.** The gate's first condition — *"an upgrade offer is
generated from a seeded stream"* — now has an implementation and tests: `R-10.6` eligibility,
`R-10.3`/`R-10.4` weights, the `04` §8.2 draw walk, `R-9.9` duplicate exclusion, `R-9.11` fallbacks, and
`R-10.13` synergy.

**I verified the draw ordering is protected.** Reversing the ascending-`id` comparator:

```
× R-10.5 walks within-tier members in ascending upgradeDefId order
× R-9.9 excludes ids already offered this screen from the pool
× R-10.13 weights a synergy-tagged upgrade without changing eligibility
Tests  3 failed | 131 passed
```

### T44 found a rulebook sentence that contradicts itself — and asked rather than guessing

`R-10.5` says: *"walk the cumulative distribution **in ascending `upgradeDefId`**, take the first **tier**
whose cumulative ≥ u."* **A cumulative distribution over `upgradeDefId` has no tiers in it.** The sentence
attaches one walk's ordering to the other walk, and then states the within-tier ordering *again* in its next
clause — twice for one walk, never for the other.

T44 implemented **`04` §8.2** instead, whose step 4b is unambiguous (*"ascending tier order
(Common→Rare→Epic→Legendary)"*), and **flagged the reading for confirmation rather than deciding silently.**

**Confirmed, and the adjudication is in `M3-design-conflicts.md` C-5.** `04` §8.2 **owns the `generateOffers`
algorithm** — §1 says *"the owner wins and the consumers conform"*, and `R-10.5` is a consumer here. It is
**not a number**, so *"the rulebook wins on every number"* does not reach it. **And `R-10.5` read literally
cannot be implemented at all.**

**T44 also caught the second-order consequence:** the within-tier draw is weighted by `R-10.13`'s synergy
scalar, not plain-uniform as *"uniformly"* alone suggests — because **a plain uniform draw would make
`R-10.13` unobservable.** It found the reading that keeps every rule meaningful.

### The gap is now a chain, and it terminates in one decision

`M3-design-conflicts.md` C-7 traces it:

| Claim | Depends on | Status |
|---|---|---|
| `R-9.11`'s three-tier ladder | `fallback_essence` | **tier 3 unimplemented** |
| `05` §4.6's "always `CHOICE_COUNT` entries" | `fallback_essence` | **not guaranteed in the degenerate case** |
| `11` §5.4's `essence` effect member | a design decision | **`[NEW — see Deferred]`** |

**Three claims, one deferred design member.** **T44 could have closed all three by inventing an `essence`
effect. It did not** — it implemented two tiers, returned the shortfall honestly in `OfferResult.unfilled`,
and reported the rule as **PARTIALLY implemented**. That is the correct behaviour.


---

## T45 landed at `d9d71f0` — all 37 M3 rule IDs are now named by tests

**Integrated gate:** lint **0** · typecheck **0** · **101 files / 843 tests** · determinism **24** ·
depcruise **0**.

**Every one of M3's 37 owned rule IDs has a test naming it**: all 13 `R-9.*`, all 15 `R-10.*`, and all 9
`R-5.*` that M2 could not own. **M3's condition 1 is MET** — the coverage condition, measured by test name
through `reportFromDisk`.

T45 delivered the level-up FSM (`LU_IDLE`/`LU_GRACE`/`LU_PRESENT`/`LU_APPLY`/`LU_EXIT`), XP orbs with
magnet, `applyUpgrade` with its idempotence guard, the `R-9.5` XP curve **materialised as a load-time table
to respect `R-16.6`'s no-runtime-`pow` rule**, and `startRunLoadout` — **proven by a stepped-sim test in
which the registered `AbilitySystem` actually fires.**

**That last one closes the gap T42 disclosed.** T42 said the firing path was complete but *"in production the
`AbilitySystem` sees no slots (idle)"*. It now has a loadout and fires.

---

## I found a real gate blocker, and then corrected my own diagnosis of it

`docs/plans/M3-gate-condition-4-hash.md` records the full account. The short version:

**M3's gate condition 4 — *"replayed to the same hash"* — is not actually exercised.** Every real caller of
`stateHash` passes a hardcoded constant:

```ts
const LAB_PROGRESSION: Progression = { level: 1, xp: 0 };   // lab-recording.ts:62
const DEV_PROGRESSION: Progression = { level: 1, xp: 0 };   // debug-host.ts:38
```

**A run can level up 49 times and the replay hash does not move.** The determinism gate passes — because it
hashes a constant, always to the same value.

### My first published version of this finding was wrong, and I caught it

I wrote that **the fold itself was not load-bearing** — that `R-16.5` step 4 wasn't really mixing
progression. **That fit the recurring defect shape so well that I believed it.** One probe:

```
stateHash(world, { level: 1,  xp: 0    }) -> 2960073830139788481n
stateHash(world, { level: 40, xp: 9999 }) -> 13933051065903678462n
```

**Different progression → different hash. The fold is correct.** The defect is one layer out: **nothing feeds
it the run's real progression.** I corrected the document and committed the correction.

**The mechanism that made the wrong diagnosis feel right is the same one that has produced every overclaim in
this milestone** — a pattern that recurs six times becomes an expectation, and the expectation outran the
evidence. **What caught it was running the one-second probe instead of publishing the read.**

### T45 reported this honestly before I found it

Its concerns list led with it: *"Its fields are therefore **NOT folded into the `R-16.5` state hash**…
that integration is outstanding and outside this task."* **T45's write scope excluded `sim/hash/**` and
`sim/bootstrap.ts`, so it could not fix it — and it said so rather than leaving it for the gate.**

What T45 could not have flagged is that **the gate's own test is unfalsifiable**, which is the coordinator's
read. That is now T48, dispatched, with one unusual acceptance criterion: **its new test must FAIL against
the pre-fix code, pasted before the fix.** A test written after the fix proves nothing about whether it would
have caught the defect.


---

## T48 + T49 landed — M3's gate condition 4 is now genuinely exercised

**Integrated gate @ `6bc4860`:** lint **0** · typecheck **0** · **103 files / 855 tests** · determinism
**36** · depcruise **0** · build **0**.

### The same defect, twice, one layer apart — and the second was found by asking where else it applied

T48 moved `RunProgression` off a `WeakMap` onto `World` and made `stateHash(world)` take **no progression
argument**: *"so a caller cannot hash a run without its progression by forgetting to pass one."*

**Then I asked the question that M2 taught: *where else does this rule apply?*** `04` §1672 requires the hash
to cover **"the slot arrays, and the per-run applied-count map."** T48 did the map. **The slot arrays were
also in a `WeakMap`** (`slotsByWorld`), and `src/sim/abilities/**` was outside T48's scope.

**So T49 existed because a fix reported as complete had a second instance waiting** — the exact failure shape
of M2's leak chain. **The difference this time is that it was found by enumeration before a review round, not
by one after.**

### Both folds verified by breaking them

| Fix | Mutation | Result |
|---|---|---|
| T48 progression | restore `const run = {level:1,xpTotal:0,…}` | **1 test fails** — the pre-fix defect reproduced exactly |
| T49 slot arrays | `if (false && step === "step4-abilities")` | **4 tests fail** — ability added, level, evolution, empty-vs-loaded |

**Each test catches precisely the defect it was written for.** `04` §1672 is now **fully met**.

### T49's fold is manifest-driven, which is why the guard cannot drift

`WORLD_FIELD_PLACEMENT` classifies every `World` member, and `stateHash` walks the `R-16.5` steps folding
whatever the manifest marks `hashed`. **A member marked `hashed` but omitted from the manifest is a compile
error** (`satisfies` typing) — *"a hash that quietly skipped an expected field would be a constant, the
vacuity `14` §6's mutation test exists to catch."*

**That is the "unexpressible, not merely discouraged" standard applied to the hash itself**, and it is the
strongest form this repository has reached: **the guard is the type system, not a check someone must
remember to run.**

### The remaining WeakMap is not a leak

`targetOracleByWorld` still exists. **I checked what it holds: a function** (`TargetOracle = (instance) =>
boolean`), not sim state, so it is not hash-relevant. **A `WeakMap` is not automatically a defect — a
`WeakMap` holding state the hash must see is.** Recorded so the next reader does not re-derive it.


---

## T46 landed at `0d766d7` — and it disclosed a *new* hash gap in its own work

**Integrated gate:** lint **0** · typecheck **0** · **107 files / 888 tests** · determinism **36** ·
depcruise **0**.

**M3's rule coverage is now 51/51** — the coverage gate reports `M3_UNCOVERED = []`.

I verified the trap I flagged: **removing `output.resetCooldown()` from `evolution.ts:165` fails exactly the
`R-5.17` test.** The test seeds the output with a **non-zero** cooldown, so it can distinguish the two
hypotheses.

### The disclosure that matters

T46 implemented summons as a **handle-keyed registry** (`src/sim/abilities/summon.ts`) because the design's
`Summon` store is **entity-index-keyed in `world.stores.byName`**, and `src/sim/combat/**` was outside its
write scope. **It then reported the consequence of its own scope decision:**

> *"this handle-keyed state is **NOT folded by the `R-16.5` hash** (only `world.stores.byName` is), so a
> future divergence in summon state would not move the replay digest until the design's `Summon` SoA store
> is built…"

**I verified it against the design:**

- `02` §4.4 line 255: `| Summon (ownerHandle, purpose) | SoA | … swept by ability/AI (R-5.16) |`
- `02` line 409 — the **`=hashed` field list** — includes **`Summon (ownerHandle, purpose)`**.
- `02` line 440 states why: *"a divergence changes AI and ability resolution — the same reason `Enemy` is
  hashed."*

**So the design requires summon state in the hash and it is not there.** This is **the third instance of the
same defect in M3** — after progression (T48) and the slot arrays (T49) — and **the same `WeakMap` shape
each time.**

### Why T46 is not at fault, and what it did right

**The correct fix requires editing `sim/combat/component-stores`** (to add the `Summon` store and its
`PER_ENTITY_STORES` row) and `sim/bootstrap` — **both explicitly outside T46's write scope**, the same
boundary that made T45's limitation honest.

**T46 had three options and took the right one:**

1. Edit another worker's owned artifact — **violates §1.**
2. Invent a summon store in its own scope — **would create a second source of truth**, the exact defect M2
   spent four rounds removing.
3. Use the existing generation-safe handle-keyed pattern **and say plainly that it is not hashed.**

**It chose (3) and documented the cost.** That is §8's *"smallest reversible option"* plus §6's honesty
requirement, and it is worth more than a fix that silently diverged.

### The pattern, now named properly

**Three M3 tasks each found the same defect: sim state the design requires in the hash, held in a side
channel the hash cannot see.**

| Task | State | Side channel | Closed by |
|---|---|---|---|
| T48 | progression | `WeakMap` | **T48** — moved onto `World` |
| T49 | ability slots | `WeakMap` | **T49** — moved onto `World` |
| T46 | summons | handle-keyed registry | **OPEN — T50** |

**The lesson is not "WeakMaps are bad"** — `targetOracleByWorld` holds a *function* and is correctly
excluded. **The lesson is that this repository has no check for "is this state supposed to be hashed?"**,
so it is found by hand, one instance per milestone. **T50 both closes the summon instance and adds that
check**: a test that every `=hashed` field in `02`'s list is reachable from `stateHash`.


---

## T50 landed at `4dc66de` — the third instance closed, and the check that finds the fourth

**Integrated gate:** lint **0** · typecheck **0** · **109 files / 900 tests** · determinism **36** ·
depcruise **0** · build **0**.

### The check is the deliverable

T50 delivered **two** things: the `Summon` store at `world.stores.byName` (entity-index-keyed, migrated off
T46's handle-keyed registry), **and** the check that would have found all three instances without a human
noticing:

```
R-16.5: every store the design marks =hashed is in the fold order
R-16.5: no store is folded that the design does not declare in 02 §4.4
R-16.5: every store the world builds is fold-ordered and present in stores.byName
```

**I verified the check can fail** by removing `"Summon"` from the fold order — **5 tests go red, three of
them the new agreement check**, plus the golden tape and its replay. **That is the difference between fixing
an instance and fixing the class.**

### Why this matters more than the fix

**Three instances were found by hand, one per task, each by a different worker noticing.** That is a process
that works only while someone is looking. **The check converts "notice it" into "it fails the build"** —
`AGENTS.md` §3's *"a rule with no check is a rule that will be dropped silently"* applied to the hash itself.

### What T50 disclosed honestly

- **`02` §4.4's `Summon` row is `(ownerHandle, purpose)`, but the implementation also carries
  `lifetimeRemainingTicks`** — which the design assigns to a **`Lifetime` store that is not built.** T50
  did **not** amend the design (outside its scope) and **did not hash the extra field** (the design hashes
  only the two named). **Recorded for the doc owner**, and it is the same shape as C-7: a design member
  that does not exist, so an implementer must either invent it or leave the rule partly unmet.
- **It regenerated `golden.bin` and the two M2 evidence JSONs**, per `14` §6.5, and **reviewed the diff** to
  confirm only `hash` values changed. It also offered the alternative — re-running `pnpm feel --lab` in a
  browser — if I preferred the evidence be rewritten only by the browser tool. **Adding a store to the fold
  changes every hash; that is the rule change's observable effect, not convenience.**

### The side-channel audit, now on record

| State | Where it lived | In the hash? | Status |
|---|---|---|---|
| run progression | `WeakMap` → `World` | ✅ | T48 |
| ability slots | `WeakMap` → `World` | ✅ | T49 |
| summons | handle-keyed registry → `stores.byName` | ✅ | **T50** |
| `targetOracleByWorld` | `WeakMap`, holds a **function** | n/a — not state | correct as-is |
| `Projectile`, `StatusEffects` | `stores.byName` | ❌ not folded | **OWED AND CHECKED — see below** |

### The last row is NOT a fourth instance, and I checked before claiming it was

**I nearly recorded `Projectile`/`StatusEffects` as a silent fourth instance of the same defect. It is
not** — and reading the design before writing the claim is what caught it.

`02` §4.4 line 411 was **amended** (`*[amended 2026-10-31, M2.5]*`) to say, in the design's own words:

> *"This is the **intended** `=hashed` set and it stands as the rule. The fold implemented at M2 reads a
> subset of it: **only `Health`** among the M2 stores is folded today; `Projectile` and `StatusEffects` are
> declared here but not yet read, and **that gap is checked, not silent**."*

And lines 464–472 give the mechanical reason and the guarantee:

> *"they **remain owed**, not cancelled: their absence from the fold is a named, checked gap, asserted by
> `tests/determinism/combat-state-hash.test.ts` ("records which M2 stores the fold hashes"), so **it cannot
> widen unnoticed**. The reason they are not yet folded is mechanical, not a scope decision —
> `Projectile`'s `pos`/`vel` are `Vec3` objects and the projectile rows come from a `Pool` whose slots have
> no index read… which **lands with those stores' milestones**."*

**So M2.5 did exactly what this process asks for: it recorded reality, asserted it with a test, and did not
weaken the intent.** A deferred gap that is *named, checked, and owned by a later milestone* is not a silent
defect — **it is the honest partial state** (`AGENTS.md` §5).

**The distinction is the whole point of this section:**

| | Silent gap | Checked, owed gap |
|---|---|---|
| Recorded in the design? | no | **yes** (`02` §4.4 line 411) |
| Asserted by a test? | no | **yes** — the store-hashable set test |
| Can it widen unnoticed? | **yes** | **no** |
| Owner / milestone? | nobody | **named in the doc** |

**This is the one row of the five that was already handled correctly, and it is the model the other three
should have followed.** T48, T49 and T50 were each real defects because their state was in a side channel
**that nothing recorded or checked.** `Projectile`/`StatusEffects` are simply not built yet — and the design
says so, in a line that names the test that proves it.

**The lesson inverts my earlier framing:** the repository does not lack a check for "is this supposed to be
hashed?" — **it lacked one for *state held outside the store set*.** T50 added precisely that, and this row
shows the store-set gap was already covered.

---

## T51 landed at `7270534` — the blocker is closed and verified

**Integrated gate:** lint **0** · typecheck **0** · **109 files / 904 tests** · determinism **36** ·
depcruise **0** · build **0**.

### The fix is structural, not a patch

Reviewer 93's blocker was that `applyUpgrade` was unreachable: `LevelUpContext.applySelection` was
**optional** and the production context omitted it, so `LU_APPLY` — *a state whose entire meaning is "apply
the selection"* — was a silent no-op.

**T51 made `applySelection` REQUIRED** (`applySelection(run, selection): void`, no `?`) and supplied it in the
production context (`level-up-system.ts:233`). **A future context cannot omit it and still compile.**

**I verified it the way this milestone requires** — by restoring the pre-fix no-op:

```
applySelection: () => {},   // MUTATED: the pre-fix no-op
× R-9.13: a level-up queued while the run has ended is discarded
× R-10.11/R-9.8: a selection delivered to the registered system applies the upgrade to the run
× R-10.11: two distinct selections through the system accumulate on the run
Tests  3 failed
```

**The regression test fails against the exact defect it was written for.** That is the acceptance criterion I
set, and it is met.

### T51 handled `R-9.13` the right way

It found that `R-9.13`'s discard keys on `RUN_RESULTS` **and nothing in `src/` sets that phase**, then:

- **documented the unreachability in `discardLevelUp`'s doc rather than implying it works**;
- **did not invent the run-ending transition**, because the `health <= 0 → RUN_RESULTS` edge is **M5's**;
- **flagged that `05` §3.5 should carry the same note**, and that the doc is outside its write scope.

**That is §8's escalation path used correctly** — smallest reversible option, plus naming the doc amendment it
could not make.

---

## An operational incident I caused, and how it was found

**After merging T51 the gate went red: `lint=1`, `typecheck=1`, `depcruise=1` — with
`Cannot find module '…/node_modules/eslint/bin/eslint.js'`.**

**The cause was my own cleanup.** To clear a branch-name collision I removed the old M2 review worktrees
(`HORDEN.wt/m2-review-3-91/…`). **The main checkout's `node_modules` symlinks pointed *into* that worktree** —
pnpm had linked them there — so deleting it broke eight packages: `eslint`, `typescript`, `vite`, `vitest`,
`prettier`, `dependency-cruiser`, and two eslint plugins.

```
BROKEN: node_modules/eslint -> ../../HORDEN.wt/m2-review-3-91/node_modules/.pnpm/eslint@8.57.1/...
```

**Fixed** with `CI=true pnpm install --frozen-lockfile` (the `CI=true` is required — pnpm aborts a modules
purge without a TTY).

### Why this is worth recording

**The failure was invisible until a command ran.** `git merge` reported success; the code was correct; and
**`test`, `determinism` and `build` all still exit 0** — only `lint`, `typecheck` and `depcruise` broke,
because only *their* binaries lived in the removed worktree.

**If I had verified with `pnpm run test` alone, I would have merged a broken toolchain and never known.**
That is `AGENTS.md` §6's *"a tool call that returned success is not a verified effect"* and §9's reason for
running the **whole** command set rather than the subset a change appears to touch.

**It is also the fifth time in this session that my own instrument — not the code — was the defect:** three
invalid probes, and now a cleanup that silently disabled three of the six gate commands.


---

## Round 1 closed at `d3619cf` — every finding fixed, and I verified each fix

**Integrated gate:** lint **0** · typecheck **0** · **109 files / 909 tests** · determinism **36** ·
depcruise **0** · build **0**.

| Finding | Severity | Disposition | Verified by |
|---|---|---|---|
| F1 `applyUpgrade` unreachable | **blocker** | **fixed** T51 | restoring the pre-fix no-op **fails 3 tests** |
| F2 XP banked at the cap | medium | **fixed** T52 | cap-crossing cases tested |
| F3 `R-10.8` guard had no failing test | low | **fixed** T52 | removing the guard **fails 2 tests** |
| F4 `R-9.13` keys on an unset phase | medium | **documented** | O-4; `05` §3.5 amended |
| F91-1 synergy weighted twice | medium | **upheld → C-8** | `04` §8.2 step 2 amended |
| F91-2 `streamAfter` divergence | low | **upheld** | recorded |
| F91-3 offer draw not replayed | low | **upheld** | see round 2 |
| F91's correction to my C-5 premise | — | **upheld, my error** | corrected in the adjudication |

**No finding was rejected.** That is unusual and worth noting: **every round-1 finding was real**, including
one that falsified a premise in my own adjudication.

### T52 fixed `R-9.7` the right way

**It did not invent a currency.** The excess converts through the **existing** `RunProgression.essenceEarned`
field that the pre-existing `R-9.6` at-cap branch already wrote. **It then stated the remaining gap
precisely:** there is still no Essence *spend* sink, and `R-9.11`'s `essence` effect member remains
undefined — **out of scope, and owned by whichever milestone first spends Essence.**

**That is the distinction the brief asked for: a stated partial is a finding; a fabricated currency is a
defect.**

### What I verified myself, rather than accepting

- **F1:** restored `applySelection: () => {}` (the pre-fix no-op) → **3 tests fail**, including the exact
  regression T51 wrote. The fix is real and the test would have caught the original defect.
- **F3:** `if (false && appliedCountOf(state, def.id) >= def.maxLevel)` → **2 tests fail.** The guard is now
  protected.
- **Both my mutation attempts failed to apply at first** (a guard pattern that did not match, a manifest
  shape I assumed). **I read the source back and corrected the pattern** rather than trusting the green run —
  which is exactly the trap that produced five false "confirmed" results in M2.

### Round 2 is running

Three reviewers dispatched as a batch against one frozen revision, on the slices round 1 did not reach:
**the round-1 fixes themselves (adversarially)**, **the production seam end-to-end**, and **the
offer/determinism seam**.

**Round 2's first slice is the fixes.** §9 does not exempt a fix from review — and in M2 the round-2 closure
was premature precisely because I had personally verified the two fixes that round 3 then broke. **My
verification is not a substitute for an independent reviewer's.**


---

## A tooling defect I fixed in my own dispatch path

**`oc-dispatch` reported `status DONE but no commits in <base>..<head>` for every review-only task** — and
**threw away the report**, so a reviewer that had done 71 steps of real work and written an 18 KB review
looked like a failure.

**The cause** (`oc-dispatch:241`): the status check required **commits** for `DONE`/`DONE_WITH_CONCERNS`:

```sh
DONE | DONE_WITH_CONCERNS) [ "$commits" -gt 0 ] || fail "status $status but no commits in $base..$head" ;;
```

**But a reviewer's write scope is `.sdd/reviews/**` and it is explicitly forbidden from modifying `src/**`**
— so **committing nothing is the correct behaviour**, and the check punished it.

**Why this matters beyond the annoyance:** the first round-5 dispatch reported `ERROR`, and I nearly
re-dispatched without reading the artifact. **The review was on disk the whole time, with a HIGH finding I
would have lost.** That is `AGENTS.md` §6's *"a worker's report is a self-report"* running in reverse — **a
failure report is also a self-report, and I checked the disk instead of believing the status.**

**Patched:** a review plan (detected by `.sdd/reviews` in its write scope) now passes if **a review artifact
exists on disk**, and still fails if there is neither a commit nor an artifact. `bash -n` clean.

**This is the second tool failure in this milestone that only showed up because something else broke** — the
first was the `node_modules` symlinks into a deleted worktree, which silently disabled `lint`, `typecheck`
and `depcruise` while `test`, `determinism` and `build` stayed green.
