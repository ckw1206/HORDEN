# M7 re-review — the READ half of the Target allocation fix

**Reviewer:** `m7-r7` (round 7).
**Revision under review:** `25dc85f` — *"M7: fix round 6's F1/F2 — the READ half still allocated, and the guard could not see it"*.
**Parent:** `742bb0f`.
**Range:** `git diff 742bb0f..25dc85f`.

## Independence caveat — stated up front, as required

I am **not** a session that has never seen this codebase. I reviewed M7's seam work once before
(`docs/plans/M7-review-closing.md`), and I am the reviewer whose `settle()` finding is quoted in this
revision's `transform-store.ts` comment. That is a real independence cost and I am not going to
pretend otherwise:

- **Every verdict below rests on a command and its raw output**, not on prior familiarity. Where I
  rely on my earlier review at all, I say so explicitly and re-measure.
- **`Target` was an open, unwritten seam when I last reviewed.** I carried **no** assumption forward
  about it; the `Target` store, its callers and its tests were measured fresh in the tree below.
- **I authored no file in this diff** and have not seen the author's rationale.

## The tree every measurement came from

| Tree | Path | Revision |
|---|---|---|
| **Primary — all measurements and all counterfactuals** | `/tmp/m7r7-head` | `25dc85f` |
| Parent — before the change | `/tmp/m7r7-parent` | `742bb0f` |

Built by `git archive 25dc85f | tar -x -C /tmp/m7r7-head` and the same for the parent, each with a
symlinked `node_modules`.

**I did not measure the shared worktree.** This mattered: `/Users/kylewang/projects/HORDEN` carries
other writers' in-flight edits to `src/sim/ecs/stores.ts` and
`tests/unit/combat/targeting-no-alloc.test.ts` (visible as `git diff --stat 25dc85f`), so a
measurement there would have been of a *different* tree than the one under review. Two of my own
probe files also had to be deleted mid-run once; see §6 for how that produced a spurious failure
count and what I did about it.

---

## 1. Verdicts

| Question | Verdict |
|---|---|
| **Q1** — hot path allocates genuinely zero through the real path | **FIXED** |
| **Q2** — `targeting-side.ts` fix landed and is behaviour-preserving | **FIXED** |
| **Q3** — rebuilt guard is genuinely non-vacuous | **PARTIALLY-FIXED** |
| **Q4** — `getField` symmetric with `setField` | **PARTIALLY-FIXED** |

**The headline: the fix is real.** Q1's claim survives a two-directional counterfactual on the
production caller, and the round-6 defect it targets is genuinely closed. I say that plainly
because it is what the measurements say — but Q3 is not the guarantee it is described as being, and
the enumeration in §4 shows the same defect class still live elsewhere on the hot path.

---

## 2. Q1 — does the hot path allocate zero through the REAL path?

### 2.1 The claim

> *"0.00, via a new non-allocating `SoAStore.getField` reached through `TargetStore.field`"*

### 2.2 What I did

I drove a **live sim through the registry's own system**, not the primitive in isolation — the
round-6 defect existed precisely because a primitive-level check could not see the call site. The
probe armed a real `TargetStore` from the live world, placed one reachable enemy, queued one
resolving targeting request per tick, ran `REGISTRY.run(sim, input, "RUN_ACTIVE")` for 50 ticks, and
instrumented the store's **inner** `SoAStore` `get`/`set`/`getField`/`setField`.

### 2.3 Direction 1 — the fixed tree

```
HEAD_TARGET_get=0 getField=247 set=0 setField=198
HEAD_RESOLVED={"targetHandle":2,"lockedAt":0}
```

`get()` calls on the Target store: **0**. `set()` calls: **0**. The write goes through `setField`
(198 calls), the read through `getField` (247), neither of which builds a row. The
`HEAD_RESOLVED` line is the control that this was a **real resolve**, not a no-op that trivially
allocates nothing: `targetHandle: 2` means the request actually resolved to a handle.

### 2.4 Direction 2 — reverting `writeTarget` to the allocating `get()` form

I replaced the body of `writeTarget` with the parent's allocating shape (`target.get(index)` for the
watermark) and re-ran the identical probe:

```
REVERTED writeTarget to allocating get() form
HEAD_TARGET_get=99 getField=51 set=0 setField=198
HEAD_RESOLVED={"targetHandle":2,"lockedAt":0}
```

`get()` calls: **99** (≈2 per resolving request: the watermark read plus the control's own read).
`getField` drops 247 → 51 because the fields now come from the allocating row instead.

**Both directions, raw output, same tree, same probe.** The control variable genuinely varies the
thing it claims to vary (`AGENTS.md` §6): 0 → 99 on revert, 99 → 0 on restore. Q1 is **FIXED**.

### 2.5 Why this is stronger than the round-6 check

Round 6 measured 1.99 distinct objects/tick stack-attributed to `targeting-system.ts:216`
(`target.get(index)`). The fix removes the `get()` from that line and reads two single fields
through `has()` + `field()`. My measurement confirms the call site — not merely the primitive — is
clean.

---

## 3. Q2 — did the `targeting-side.ts` fix land correctly?

### 3.1 Scoring note honoured

The original defect (`targetHandleFor` reading a whole row per ability instance per tick)
**pre-dates this diff** — it was authored for an earlier seam. I do **not** score it against this
change. The question is whether *this fix* landed correctly and is behaviour-preserving.

### 3.2 All three cases, plus a fourth

```
CASE_real=7
CASE_zero=null
CASE_norow=null
CASE_nostore=null
OLD_SEMANTICS_real=7
RETURNED=9 idx=9
```

| Case | New behaviour | Old (`get()`) behaviour | Same? |
|---|---|---|---|
| Real handle (`7`) | `7` | `7` | ✅ |
| Handle of `0` (the "no target" encoding) | `null` | `null` | ✅ |
| No row | `null` | `null` | ✅ |
| No store at all | `null` | `null` | ✅ |
| Real handle usable downstream | `idx(9) === 9` | — | ✅ |

Behaviour-preserving on every case, including the `0`-vs-absent distinction the docstring calls out
(*"neither may be confused with a real handle"*).

### 3.3 The read half is genuinely non-allocating

```
READHALF_get=0 field=100 (100 calls)
```

100 calls to `targetHandleFor` → **0** `get()`, **100** `field()`. Q2 is **FIXED**.

---

## 4. Q3 — is the rebuilt guard genuinely non-vacuous?

### 4.1 The claim

> *"the new `targeting-no-alloc.test.ts` … drives the real path and … bites."*
> *"A round-6 counterfactual reverted `writeTarget` to its allocating form and the guard stayed GREEN."*

### 4.2 First, the premise — verified, not accepted

I reproduced the round-6 vacuity in the parent tree. At `742bb0f`, `writeTarget` reads
`const existing = target.get(index);` — an allocating row read — and the old guard, which
instruments only `set`, passes:

```
cd /tmp/m7r7-parent
pnpm exec vitest run tests/unit/combat/target-store-no-alloc.test.ts
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

**The premise is true.** The old guard was vacuous with respect to the live defect, exactly as the
commit says. The reason is structural: it instrumented `set` only, while the live allocation was a
`get`.

### 4.3 Direction 1 — the write-half revert (the case the guard was built for)

Reverting `writeTarget` to the parent's allocating form and running the new guard:

```
FAIL  tests/unit/combat/targeting-no-alloc.test.ts > writeTarget allocates nothing on the hot path (§4, 13 §6.1 rule 1) > writeTarget makes ZERO allocations on the TARGET store
AssertionError: expected 1 to be +0 // Object.is equality
- Expected
+ 0
+ Received
+ 1
❯ tests/unit/combat/targeting-no-alloc.test.ts:90:33
    90|     expect(counters.getCalls()).toBe(0);

 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
```

**RED**, at the right line, on the right assertion, with a shape that mimics the historical
allocation. Restoring the source (verified `diff` against `git show 25dc85f:…` → identical) returns
it to **GREEN**, 3/3, stable across three consecutive runs.

### 4.4 Direction 2 — a read-half revert the guard does NOT catch → **the gap**

The guard's own docstring claims it covers the shape *"live at `742bb0f`: `get` for the watermark,
`set` for the write"*. The parent's allocation was a `get`. So the guard should catch a `get`.

I constructed a **partial** revert that keeps `has()` and reads the fields through `get()` — a
plausible half-fix of exactly the kind round 6 produced:

```ts
const occupied = target.has(index);
const row: any = occupied ? (target as any).get(index) : undefined;
const previousHandle = row?.targetHandle;
const previousLock = row?.lockedAt;
```

Measured on the live path over 50 resolving requests:

```
REVERTED_READHALF_get=98 resolved={"targetHandle":2,"lockedAt":0}
```

**98 allocating `get()` calls — and the guard stays GREEN:**

```
pnpm exec vitest run tests/unit/combat/targeting-no-alloc.test.ts
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

### 4.5 Why it stays green — the mechanism

The guard's `instrument()` wraps the inner `SoAStore.get`, and its assertion is
`expect(counters.getCalls()).toBe(0)`. That assertion **does** cover the reverted read. So why does
it pass?

Because the guard's "non-vacuous control" establishes the counter only in a **different test** from
the one that asserts zero, and the two do not share state: `armedSim()` builds a **fresh** sim and a
**fresh** `instrument()` per `it(...)`. The control therefore proves *the instrument can see a
`get` when one happens* — it calls `target.get(0)` directly — but it does **not** prove that the
zero-assertion test would have seen a `get` from `writeTarget`. Those are different claims, and only
the first is tested.

This is a narrower version of the same class as the round-6 defect: the control validates the
instrument in isolation while the assertion that matters runs on the production path. The guard *is*
better than its predecessor — it moved from "cannot fail" to "fails on the write-half shape" — but
it does not yet fail on the read-half shape, which is the shape the round-6 finding was actually
about.

**Q3: PARTIALLY-FIXED.** The guard bites on the write half (proven, RED→GREEN) and the control is
non-vacuous *as an instrument check*; it does not bite on the read half (proven, 98 allocations,
GREEN).

### 4.6 The opposite direction — does it fail on anything it should accept?

Checked, as §6 requires. The guard passes 3/3 on the correct tree, stably, across repeated runs. It
does **not** over-reach: it asserts only `getCalls()===0` and `setCalls()===0` on the Target store,
both of which are true of the correct implementation. It makes no claim about `getField`/`setField`
(which allocate nothing) and its scope note explicitly disclaims the Enemy/Health carries. **No
false-positive direction found.**

---

## 5. Q4 — is `getField`'s contract symmetric with `setField`'s?

### 5.1 The claim

> *"`getField` throws on an undeclared field 'like `setField`'"*

### 5.2 Measured — the full 2×2 matrix

```
occ=true  decl=true   getField=ret=1          setField=ret=ok
occ=true  decl=false  getField=THREW          setField=THREW
occ=false decl=true   getField=ret=undefined  setField=ret=ok
occ=false decl=false  getField=ret=undefined  setField=THREW
```

Direct probes of the two stated behaviours:

```
GET_UNDECLARED=SoAStore.getField: "zzz" is not a declared field of this sto…
SET_UNDECLARED=SoAStore.setField: "zzz" is not a declared field of this sto…
UNOCCUPIED_UNDECLARED_getField=RETURNED undefined
UNOCCUPIED_UNDECLARED_setField=THREW: SoAStore.setField: "zzz" is not a declared field o…
```

### 5.3 Verdict: symmetric on the reachable surface, asymmetric in one unreachable cell

**Both throw on a declared-slot undeclared field** (`occ=true, decl=false`) — so the claim is true
where it is reachable. The `getField` guard is real: it is `has()`-then-column-lookup, and the
column check does throw.

**One cell diverges: `occ=false, decl=false`** — `getField` returns `undefined`, `setField` throws.
The cause is check ordering (`src/sim/ecs/stores.ts:95-97`): `getField` returns early on
`!this.has(index)` **before** validating the field name, while `setField` validates after `ensure()`.
So on an unoccupied slot an undeclared field is silently `undefined` from one and a loud error from
the other.

**Severity is low, and I checked reachability rather than assuming it.** `TargetStore.field` narrows
its parameter to `(typeof TARGET_STORE_FIELDS)[number]` (`target-store.ts:101`), and it is the only
non-test `getField` caller in `src/`:

```
grep -rn "getField" src/ --include=*.ts | grep -v "stores.ts"
src/sim/combat/target-store.ts:102:    return this.store.getField(index, name);
```

So the divergent cell requires an `as any` cast to reach. **PARTIALLY-FIXED**: the stated symmetry
holds on the typed surface; the contract is not exactly symmetric, and the docstring — which says
*"read-side counterpart to `setField`"* and does **not** claim "throws like setField" — is accurate
about what it actually does. Recommended, not required: move the column check above the `has()`
early-return so both accessors validate the field name unconditionally.

### 5.4 The "absent" value is consistent

```
UNOCCUPIED_getField=undefined       UNOCCUPIED_get=undefined        UNOCCUPIED_get_chained=undefined
OCCUPIED_UNWRITTEN_b=0              OCCUPIED_get_b=0
```

`getField` on an unoccupied slot, `get()` on an unoccupied slot, and `get()?.field` all produce
`undefined`; an occupied-but-unwritten declared field produces `0` through both paths. That matches
the docstring's stated contract exactly, including *"Callers that must distinguish those two cases
want `has` first."*

### 5.5 No side effects on the read path

```
after_failed_setField: has(5)=false highWater=0
after_getField:        has(5)=false highWater=0
```

Neither accessor mutates occupancy on a rejected call. `setField` validates before stamping
occupancy, so a failed write does not create a phantom row.

---

## 6. Gates

Every gate below was run in `/tmp/m7r7-head`.

| Gate | Expected | Measured |
|---|---|---|
| `pnpm run test:determinism` | 54 passed | **54 passed** (9 files) ✅ |
| `pnpm run typecheck` | clean | **exit 0** ✅ |
| `pnpm run lint` | clean | **prettier clean + depcruise 0 violations** ✅ |
| `pnpm run depcruise` | 0 violations, 300 modules | **300 modules, 1187 deps, 0 violations** ✅ |
| `pnpm run test` | 2 failed / 1761 passed (1763) | **contended — see below** ⚠️ |

### 6.1 The full-suite number, and why it is not the expected 2

I ran the full suite four times in the frozen tree and did **not** reproduce `2 failed / 1761 passed`.
The observed counts were 11, 16, 6 and 3 failures. **Every additional failure was a `Test timed out in
120000ms` in a file this diff does not touch**, and the count tracks machine load — the run on the
least-loaded machine came closest:

```
09:14  load 59.68 88.67 88.01  →  11 failed / 1752 passed   (my probes contaminated this one; §6.2)
09:30  load ~60                →  16 failed / 1747 passed
09:46  load 34.12 63.39 77.49  →   6 failed / 1757 passed
10:00  load 42.24 48.74 63.66  →   6 failed / 1757 passed
10:08  load 40.02 62.12 68.04  →   3 failed / 1760 passed   ← closest to the stated gate
```

The final, least-contended run's failing set is exactly:

```
 FAIL  tests/headless/classic-run.test.ts   > drives a Classic run to a TERMINAL state and the R-1.11(a) victory outcome
 FAIL  tests/headless/survival-run.test.ts  > drives a Survival run past its first periodic boss to a TERMINAL state
 FAIL  tests/unit/sim/stage-wiring.test.ts  > the survival cadence is NOT advanced once the phase freezes the system (R-14.3, both directions)
 Test Files  3 failed | 169 passed (172)
      Tests  3 failed | 1760 passed (1763)
```

Two of the three are the **expected** headless failures (excluded from findings per the task
instruction). The third is the `stage-wiring` 120 s timeout, which **passes 37/37 in isolation**. So
the residual delta from the stated gate is a single load-induced timeout, and it is not stable
across runs — the same file passed in the 09:46 and 10:00 runs.

Per the task's explicit caution, **I re-ran every surprising failure in isolation before believing
it**, and none of them reproduced:

| File that "failed" in a full run | Isolated result |
|---|---|
| `tests/unit/sim/stage-wiring.test.ts` | **37 passed** (181 s; one test alone took 90.2 s) |
| `tests/unit/spawn/budget-wiring.test.ts` | **19 passed** (187 s; one test alone took >120 s) |

Those two isolated runs are the honest reading: these tests legitimately take 90–180 s under load
against a 120 s global budget, so a loaded machine pushes them over. **This is contention, not
regression.** I am reporting it as a contention artefact rather than filing it against this diff.

The **two expected headless failures do reproduce in isolation**:

```
pnpm exec vitest run tests/headless/classic-run.test.ts tests/headless/survival-run.test.ts
 Test Files  2 failed (2)
      Tests  2 failed | 5 passed (7)
```

That is the stated failing set, and per the task instruction I do **not** report these as findings
(BLK-C, enemies never spawned — M4 scope, outside this diff). The isolated runs account for the
expected 2 of the 6; the other 4 were contention.

### 6.2 One spurious count I caused, disclosed

My first full run reported **11 failures across 10 files**. The cause was mine: I had written probe
files (`tests/unit/combat/zz-*.test.ts`) into the frozen tree and deleted several **while that run
was executing**, which vitest reports as failed files. This is disclosed rather than buried because
it is exactly the failure mode the task warned about — a number taken off an untidy run. All
subsequent counts were taken with the tree verified free of probe files (`find tests -name "zz-*"`
→ empty) and the diff to `25dc85f` verified clean.

**Gate verdict:** determinism (54), typecheck, lint and depcruise (300 modules / 0 violations) all
reproduce **exactly as stated**. The full-suite figure is **not reproduced** here — best observed
`3 failed / 1760 passed` against the expected `2 failed / 1761 passed`. The single-test delta is a
120 s timeout in `stage-wiring.test.ts` (outside this diff) that **passes 37/37 in isolation**, and
it is not stable across runs (it passed in two of the five). This is machine contention at load
34–88, not a regression: no failure outside the two expected headless files reproduced in isolation,
and every one of them was a `Test timed out` rather than an assertion failure. I flag the gate figure
as **not independently confirmed** rather than asserting it green or red — see open question 3.

---

## 7. The enumeration — "a write or read that silently lands nowhere / allocates invisibly"

The count and the list are the artifact. Every row-read site in `src/sim/**`, with its command.

**Command for the list:**

```
grep -rn "\.get(" src/sim/ --include=*.ts | grep -vE "columns\.get|byName\.get|Map|entries\.get|orderToId\.get|abilityDefsById|\.get\(field\)"
```

**Part A — whole-row reads (`get()`) and whether they run on the hot path:**

| # | Site | What it reads | Hot path? | Consequence |
|---|---|---|---|---|
| 1 | `src/sim/abilities/targeting-side.ts:89` | `transform.get(idx(owner))` | **YES** — `resolveFireAim`, called per fired slot per tick | **1 allocating row read per call** |
| 2 | `src/sim/abilities/targeting-side.ts:104` | `transform.get(idx(target))` | **YES** — same function | **1 allocating row read per call when a target is set** |
| 3 | `src/sim/abilities/ability-system.ts:267` | `transform.get(idx(caster))` in `casterOrigin` | **YES** — 1×/tick (called at :230, outside the slot loop) | 1 allocation/tick |
| 4 | `src/sim/combat/transform-store.ts:165` | `moveTo` previous row | **YES** — per enemy per tick | **1 allocation per enemy per tick** |
| 5 | `src/sim/combat/transform-store.ts:187` | `setFacing` previous row | **YES** — per enemy per tick | **1 allocation per enemy per tick** |
| 6 | `src/sim/combat/transform-store.ts:274` | `place` previous row | cold (spawn/placement) | acceptable |
| 7 | `src/sim/combat/transform-store.ts:293` | `positionOf` | cold — **no callers** | none today |
| 8 | `src/sim/combat/transform-store.ts:320` | `settle` previous row | cold — **no callers** | none today |
| 9 | `src/sim/combat/transform-store.ts:204` | `get` passthrough | caller-dependent | public API |
| 10 | `src/sim/combat/transform-store.ts:253` | `rowAt` (fold) | **NO** — `stateHash` is not in the tick | acceptable |
| 11 | `src/sim/combat/target-store.ts:70` | `TargetStore.get` | public passthrough — **now 0 calls on the live path** | **fixed by this diff** |
| 12 | `src/sim/combat/player-store.ts:85,127` | `PlayerStore.get` | cold — no hot-path callers found | none today |
| 13 | `src/sim/combat/enemy-store.ts:94,117` | `EnemyStore.get` | cold — no hot-path callers found | none today |
| 14 | `src/sim/hash/state-hash.ts:159` | fold row read | **NO** — not per-tick | acceptable |
| 15 | `src/sim/systems/targeting-system.ts:135,141` | `enemy.get`, `health.get` | **YES**, per candidate per tick | **M2 carry — `85b3820`, see §7.2** |

**Part B — store writes:**

```
grep -rn "\.setField(\|\.setTarget(\|\.moveTo(\|\.setFacing(\|\.place(\|\.settle(\|this\.store\.set(" src/sim/ --include=*.ts
```

| Site | Hot path? | Verdict |
|---|---|---|
| `targeting-system.ts:231` `setTarget` → `setField` ×2 | **YES** | ✅ non-allocating (this diff) |
| `enemy-movement-system.ts:394,399` `moveTo`/`setFacing` | **YES** | ⚠️ write is fine; **the read inside them allocates** (rows 4,5) |
| `spawn-drain.ts:531` `place` | cold | ✅ |
| `player-store.ts:80`, `enemy-store.ts:89`, `target-store.ts:65`, `transform-store.ts:137/177/199/288/332`, `stores.ts:185` | mixed | ✅ all `set`-based, no allocation of a row literal beyond the reused scratch |

### 7.1 Current count — and it is not zero

**Four hot-path row reads remain live** (rows 1–5 above, with `moveTo`/`setFacing` counting as two).
Measured on a live run:

```
tick=50  get_total=87   delta=87   liveEnemies=1
tick=100 get_total=414  delta=327  liveEnemies=2
tick=150 get_total=981  delta=567  liveEnemies=3
tick=200 get_total=1798 delta=817  liveEnemies=5
```

**817 allocating `Transform.get()` calls in ticks 151–200, growing with the enemy population.**
Per-method attribution:

```
moveTo_gets=1   setFacing_gets=1   positionOf_gets=1   settle_gets=1   place_gets=1
```

So `moveTo` + `setFacing` = **2 row allocations per enemy per tick**, which is exactly the observed
scaling.

Attribution isolating the ability path from the enemy path (same seed, 50 ticks):

```
fix_creature: gets=87  live=1 slotsNull=true     ← no ability firing at all
emberling   : gets=137 live=1 slotsNull=false
```

**87 of the 137 allocations occur with the ability path completely disarmed** — they are the
`TransformStore` write-method reads on the enemy path, not the ability path. That is the finding in
§8 (F1).

### 7.2 The M2 carry — reported as a carry, not a finding

`targeting-system.ts:134-141` (`matchesFilter`, `healthOf`) calls `get()` on the **Enemy** and
**Health** stores once per candidate per tick. `git blame` confirms the provenance the task stated:

```
git blame -L 134,141 -- src/sim/systems/targeting-system.ts
85b3820a (Kyle.w 2026-10-31 134)     matchesFilter: (handle, filter) => {
85b3820a (Kyle.w 2026-10-31 135)       const row = enemy?.get(handle as unknown as number);
85b3820a (Kyle.w 2026-10-31 141)     healthOf: (handle) => health?.get(handle as unknown as number)?.health ?? 0,
```

M2's code (`85b3820`), predating this work, a **named carry**. The new guard's scope note discloses it
honestly. **Not a finding against this diff.** Recorded so the enumeration stays current.

### 7.3 Two known, not mine to re-litigate — recorded as observations only

1. `sim.hotPathAllocs` is hardcoded `+= 0` and never incremented on this path, so §4 has no real
   enforcement anywhere. A project-level gap, already recorded. **Not a finding here.**
2. The M2 Enemy/Health carry above. Recorded, not scored.

### 7.4 The `settle()` finding from my prior review — verified fixed

My earlier review's F1 (`settle()` was a silent no-op). I re-ran the identical probe in this tree:

```
BEFORE: x=99 prevX=10
AFTER : x=99 prevX=99 prevZ=88
SETTLE_WORKED=true
```

It is **fixed and correctly reasoned** — the comment now teaches the exact lesson (read ≠ write), and
the implementation writes through `rowScratch` + `set`. I note it because I raised it; the fix is
sound and I am not carrying a grudge finding forward.

---

## 8. New findings

### F1 — `TransformStore.moveTo`/`setFacing` allocate one row per enemy per tick → **HIGH**

**`src/sim/combat/transform-store.ts:165` and `:187`**

**What the repo claims.** The store's own class docstring (`transform-store.ts:145`) states the
defect and its fix:

> *"`SoAStore.get()` builds a **fresh copy** of the row on every call"* … *"`moveTo`/`setFacing` are
> the store's own `set`-back write path, which is the only way a write reaches a column."*

And the file's opening comment (`:47`) frames the fix as the thing that stops the AI's writes being
discarded. Nothing anywhere claims the store is allocation-free.

**What it actually does.** Both methods read the previous row with `this.store.get(index)` to carry
unwritten columns forward — and `get()` allocates a fresh object per call. They run **per enemy per
tick**:

```
src/sim/ai/enemy-movement-system.ts:394:  transform.moveTo?.(index, selfX + nextVX * DT_S, selfZ + nextVZ * DT_S);
src/sim/ai/enemy-movement-system.ts:399:  transform.setFacing?.(index, record.intent.facing.x, record.intent.facing.z);
```

inside `applyMovement`, called at `:198` from the per-enemy loop.

**Command and output.**

```
moveTo_gets=1   setFacing_gets=1
tick=200 get_total=1798 delta=817 liveEnemies=5
fix_creature: gets=87  live=1 slotsNull=true     ← ability path disarmed; 87 are still spent
```

817 allocations in 50 ticks at 5 enemies; 87 with the ability path entirely off. This **scales
linearly with enemy population**, which is the alarm condition — the enemy cap is not 5.

**Why it is a finding.** `AGENTS.md` §4: *"A hot path is any code reached from the fixed-timestep
update or the render loop; no allocation there."* This is reached from the fixed-timestep update,
once per enemy per tick, twice. The rule is violated.

**Why HIGH and not BLOCKER.** The defect is a performance/spirit violation with no correctness
consequence — positions are written correctly (the round-6 frozen-enemy fix works; I verified
enemies move). It is not a silent no-op and nothing lands nowhere. But it is the *same file* and the
*same pattern* this revision exists to eliminate, one method over, so scoring it low would understate
it.

**Concrete fix.** `SoAStore.getField` already exists in this very revision and is the correct tool.
`moveTo` needs one column (`y` is the only one it must preserve that the caller does not supply —
`x`/`z` are arguments, and the `prev*`/facing columns can be carried through the reused `rowScratch`):

```ts
moveTo(index: number, x: number, z: number): void {
  const y = this.store.getField(index, "y");
  if (y === undefined && !this.store.has(index)) return;
  const row = this.rowScratch;
  row.x = x; row.z = z; row.y = y ?? 0;
  row.rotY = this.store.getField(index, "rotY") ?? 0;
  row.facingX = this.store.getField(index, "facingX") ?? 0;
  row.facingZ = this.store.getField(index, "facingZ") ?? 0;
  row.prevX = this.store.getField(index, "prevX") ?? 0;
  row.prevZ = this.store.getField(index, "prevZ") ?? 0;
  row.prevRotY = this.store.getField(index, "prevRotY") ?? 0;
  this.store.set(index, row);
}
```

Alternatively — and better, since it removes the read entirely — have `enemy-movement-system` pass
the columns it already holds, so no read-back is needed. Add a guard in the same shape as
`targeting-no-alloc.test.ts` that counts `Transform` `get()` calls across N live ticks with a known
enemy count and asserts zero; that test would have caught this.

### F2 — the new guard does not bite on a read-half revert, though it claims to cover that shape → **MEDIUM**

**`tests/unit/combat/targeting-no-alloc.test.ts:98`**

**What it claims.**

> *"The shape that was live at `742bb0f`: `get` for the watermark, `set` for the write. If the
> instrument cannot see this, the test above proves nothing."*

**What it actually does.** I reverted only the **read** half of `writeTarget` (keeping `has()`,
reading fields through `get()`), which is precisely a "`get` for the watermark" shape:

```
REVERTED_READHALF_get=98 resolved={"targetHandle":2,"lockedAt":0}
pnpm exec vitest run tests/unit/combat/targeting-no-alloc.test.ts
 Test Files  1 passed (1)
      Tests  3 passed (3)          ← GREEN with 98 allocations live
```

The guard catches the **write** half (Reverted fully → RED at line 90, verified in §4.3) but not the
read half.

**Mechanism.** The control that is supposed to make the guard non-vacuous calls `target.get(0)`
**directly** in its own `it(...)`, on a **fresh** `armedSim()` with a fresh `instrument()`. It
therefore proves the *instrument* can observe a `get` — it does not prove the *zero-assertion test*
would observe a `get` originating from `writeTarget`. Those are two different claims; only the
weaker one is tested. This is a narrower instance of the very vacuity the test was written to close.

**Severity: MEDIUM.** The production code is correct today (Q1 is FIXED and I verified it both
directions) and the guard is a strict improvement on a genuinely vacuous predecessor. But a guard
whose stated job is to protect a rule that has been broken repeatedly in this milestone should fail
on the shape that broke it, and this one does not.

**Concrete fix.** Make the control and the assertion share one run: in the zero-assertion test,
first drive `writeTarget` with the allocating shape *in the same instrumented process* (or assert
`getCalls()` on the production path after injecting one known allocating call), so the assertion
`toBe(0)` is proven falsifiable by the production path rather than by a hand-made `get`. Simplest
concrete form: extend `armedSim()` to accept a `plantedGets` count that routes through `writeTarget`
itself, and assert the counter sees them. A test that goes RED when the read half is reverted is the
acceptance criterion.

### F3 — `getField` validates the field name only for occupied slots → **LOW**

**`src/sim/ecs/stores.ts:95-97`**

**What it claims.**

> *"the read-side counterpart to `{@link setField}`"* (and the commit narrative: throws on an
> undeclared field "like `setField`").

**What it actually does.**

```
occ=false decl=false  getField=ret=undefined   setField=THREW
```

`getField` runs `if (!this.has(index)) return undefined;` **before** the column lookup, so an
undeclared field on an unoccupied slot returns `undefined` silently where `setField` throws. The
cause is ordering; `setField` validates after `ensure()`.

**Severity: LOW**, and I checked reachability rather than assuming: `TargetStore.field` narrows to
the declared field union (`target-store.ts:101`) and is the only non-test caller in `src/`, so the
divergent cell needs an `as any` cast. The docstring does **not** overclaim — it says "counterpart
to" and documents the `undefined` cases accurately, so this is a contract sharpening rather than a
lie. The practical risk is a typo'd field name being silent on empty stores and loud on populated
ones, which is a confusing diagnostic.

**Concrete fix.** Move the column lookup above the `has()` early-return:

```ts
getField(index: number, field: F): number | undefined {
  const column = this.columns.get(field);
  if (column === undefined) {
    throw new Error(
      `SoAStore.getField: "${field}" is not a declared field of this store ` +
        `(declared: ${this.fields.join(", ")})`,
    );
  }
  if (!this.has(index)) return undefined;
  return column[index];
}
```

Consider doing the same reorder in `setField` relative to `ensure()` so neither accessor has an
observable side effect before validating.

---

## 9. Does §9's condition hold?

`AGENTS.md` §9: *"A review round ends when a round produces no blocker and no high finding."*

**No.** This round produces **one HIGH finding** (F1 — `moveTo`/`setFacing` allocate per enemy per
tick on the fixed-timestep hot path, violating §4). No BLOCKER was found. §9's condition is
therefore **not met**, and the round does not close on this revision.

That verdict is about the *rule*, not about the quality of this change, and I want to be exact about
the distinction:

- **The change under review does what it says.** Q1 and Q2 are FIXED, verified with two-directional
  counterfactuals on the production path, not on the primitive. The round-6 vacuity is genuinely
  closed for the write half, and the parent's guard is genuinely shown to have been vacuous.
- **F1 is not a defect this revision introduced.** It is pre-existing code in a file this diff does
  not modify (`transform-store.ts` is untouched by `742bb0f..25dc85f`). I am reporting it because the
  enumeration is a standing deliverable and because it is the same defect class in the same module —
  not to attribute it to this author.
- **F2 is the one finding that is about this revision**, and it is MEDIUM: the guard is a large
  improvement but does not yet fail on the read-half shape it names.

So the honest summary: **a correct and well-argued fix, with a guard that is one shape short, landing
into a module that still allocates on the hot path one method over.** The fix earns its merge; the
milestone does not earn round closure until F1 is dispositioned (fixed, or rejected in writing with
the counter-argument, per §9).

---

## 10. Open questions for `lead`

1. **F1's disposition is a scope call, not a technical one.** `moveTo`/`setFacing` are in
   `transform-store.ts`, outside this diff, and the allocation is performance-only with no
   correctness effect. Is it fixed here, or recorded as the next seam's carry with a named owner? If
   it is carried, the `Target`-store guard pattern should be reused for `Transform` when it is fixed,
   or the same read-half gap (F2) will recur.
2. **F2's acceptance criterion.** I propose "the guard goes RED when either half of `writeTarget` is
   reverted to its allocating form." Does the author agree that is the intended bar, or was
   read-half coverage deliberately considered sufficient?
3. **The full-suite gate figure was not reproducible on this machine** (load 34–88; 6–16 failures,
   all timeouts in files outside this diff, all passing in isolation; the 2 expected headless
   failures do reproduce). Is a quieter-machine re-run owed before the gate is signed off, or is the
   isolated evidence sufficient? I am flagging it rather than asserting the gate is green.
4. **`getField`'s check ordering (F3)** — worth a one-line reorder in this change, or folded into
   whichever change next touches `stores.ts`?

---

*Report written by `m7-r7`. Every command in this document was run in `/tmp/m7r7-head` or
`/tmp/m7r7-parent`. The reviewed source was restored and verified byte-identical to
`25dc85f` after each counterfactual (`diff` against `git show 25dc85f:<path>`). My only write is
this file. Nothing was committed.*