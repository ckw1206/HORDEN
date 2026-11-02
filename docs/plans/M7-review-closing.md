# M7 closing review — an independent falsification attempt

**Reviewer:** `m7-r3-closing` (fresh review session; did not author any of this change and was
not shown the authors' rationale).
**Revision under review:** `8b8a384` (`M7: make the gate deterministic, and fold Transform's real
columns`).
**Range:** `9faa981..8b8a384`, 8 commits.
**Report artifact:** this file, written by the reviewer.

---

## 1. The tree I measured in

| Tree | Path | Revision | How built |
|---|---|---|---|
| **Primary (all C1–C5 measurements)** | `/tmp/m7r3-tree` | `8b8a384` | `git archive 8b8a384 \| tar -x -C /tmp/m7r3-tree` |
| Base control | `/tmp/m7r3-base` | `9faa981` | `git archive 9faa981 \| tar -x -C /tmp/m7r3-base` |
| Pre-manifest control (C5) | `/tmp/m7r3-pre` | `4d77a73` | `git archive 4d77a73 \| tar -x -C /tmp/m7r3-pre` |

Each tree is a private extraction with a symlinked `node_modules`. **No measurement in this report
was taken in the live working tree.** This follows the freeze-discipline instruction, after a
previous reviewer lost time to a shared worktree whose population changed under it.

**Note on the base control tree's value — and its limit.** `git archive` reproduces the *committed*
tree. `9faa981` is the commit before this range, so `/tmp/m7r3-base` is the true pre-fix state.
The working tree at `/Users/kylewang/projects/HORDEN` was **not** used for any number below.

---

## 2. Verdicts on C1–C5

| # | Claim | Verdict |
|---|---|---|
| C1 | Gate deterministic; 2 failed / 1752 passed, identical failing set across 3 runs | **PARTIALLY-CONFIRMED** — the *observation* is true, the *causal claim* is refuted |
| C2 | `moveTo`/`setFacing` fixed frozen enemies; mechanism is `get()` copy-on-read | **CONFIRMED** for the instance; **the general bug was not fully swept** |
| C3 | Seams 1–4 landed; only seam 5 remains; loadout reachable at run start | **REFUTED** |
| C4 | Golden tape + M2 evidence regenerated through project tooling, no weakened assertion | **PARTIALLY-CONFIRMED** — legitimate re-derivation, but silent evidence loss |
| C5 | `hash/**` 14 failures → 218 passed; manifest names real columns | **CONFIRMED** |

---

## 3. C1 — determinism of the gate

### 3.1 The observation is true

Three consecutive full-suite runs in the frozen tree, comparing the failing **set**:

```
cd /tmp/m7r3-tree
pnpm exec vitest run --reporter=json --outputFile=/tmp/m7r3-run$i.json     # i = 1,2,3
```

Extracted failing set per run:

```
RUN 1: total=1754 passed=1752 failed=2
FAILSET_COUNT=2
  FAIL: tests/headless/classic-run.test.ts :: ... drives a Classic run to a TERMINAL state and the R-1.11(a) victory outcome
  FAIL: tests/headless/survival-run.test.ts :: ... drives a Survival run past its first periodic boss to a TERMINAL state
RUN 2: total=1754 passed=1752 failed=2   (identical set)
RUN 3: total=1754 passed=1752 failed=2   (identical set)
```

A fourth confirmation run reproduced `2 failed / 1752 passed` with the same two tests. The
observation in C1 — **2 failed / 1752 passed, identical failing set across 3 runs** — is accurate.
`testTimeout: 120_000` is genuinely present at `8b8a384` and genuinely absent at `9faa981`:

```
git show 9faa981:vitest.config.ts | grep -n "testTimeout"   # → no output (exit 1)
```

### 3.2 …but the stated *mechanism* is refuted

The config comment asserts non-determinism was caused by the 5 s default timeout:

> *"The result was a suite whose **failing set** changed between identical runs — measured three
> times at base: `2 failed / 1744 passed`, `2 failed / 1744 passed`, `3 failed / 1743 passed`"*

**The control variable does not vary the thing it claims to vary.** I ran the base tree three times:

```
cd /tmp/m7r3-base && pnpm exec vitest run --reporter=json --outputFile=/tmp/base-run$i.json
BASE RUN1: 2 failed / 1744 passed  SET=["classic-run...","survival-run..."]
BASE RUN2: 2 failed / 1744 passed  SET=["classic-run...","survival-run..."]
BASE RUN3: 2 failed / 1744 passed  SET=["classic-run...","survival-run..."]
```

At `9faa981` — with **no** `testTimeout` and the 5 s default — the gate was **already deterministic**:
3/3 runs, identical failing set, zero timeouts. The claimed `3 failed / 1743 passed` run never
reproduced here.

More decisive: **the two failures are assertion failures, not timeouts.** At base, isolated:

```
cd /tmp/m7r3-base && pnpm exec vitest run tests/headless/classic-run.test.ts tests/headless/survival-run.test.ts
  Test Files  2 failed (2)
       Tests  2 failed | 5 passed (7)
    Duration  2.46s
```

Per-test durations at base: **989 ms** and **1074 ms** — one fifth of the 5 s budget. Measured
failure shape:

```
drives a Classic run to a TERMINAL state ... dur=989ms   timedOut=false
drives a Survival run past its first periodic boss ...  dur=1074ms  timedOut=false
```

`timedOut=false` is `/Test timed out in/.test(message) === false`; the message begins
`AssertionError: M5 gate condition FAILED: a Classic run did not reach a terminal RunResult.` The
only occurrence of the string "timeout" anywhere in the failure text is a stack frame
(`at runWithTimeout (.../@vitest+runner.../chunk-artifact.js:2272:10)`).

At `8b8a384` the same two tests still fail, on the same assertions, and now take **49–67 s** each
(pool scheduling changed, not the verdict):

```
RUN1 classic dur=62338ms  Survival dur=67504ms
RUN2 classic dur=50735ms  Survival dur=54687ms
RUN3 classic dur=49088ms  Survival dur=52495ms
```

So the raised timeout is what allows them to run to their own conclusion in ~60 s instead of being
**cut short**, but the result is unchanged either way: **red**. The change did not turn a flaky red
into a green; it made a deterministic red cheaper to observe and more honest to report.

`tests/headless/` is **byte-identical** across this range — no test body, tick budget or assertion
was touched:

```
git diff 9faa981..8b8a384 --stat -- tests/headless/     # → no output
```

### 3.3 What `testTimeout` actually buys

It is a real improvement — a suite that can be starved by a wall-clock budget unrelated to its work
is a latent trap, and the two slow fixtures genuinely exceed 5 s under the `8b8a384` pool. But the
comment's claim that the base failing **set** changed between identical runs is **not reproducible**
on this machine. The honest framing is *"a latent flake risk removed"*, not *"non-determinism
fixed"*. The `3 failed` data point in the comment is unreproduced and should either be reproduced
with its command or withdrawn.

---

## 4. C2 — the frozen-enemy fix

### 4.1 The mechanism is confirmed at the source

`src/sim/ecs/stores.ts:56-63`:

```ts
get(index: number): SoAFields<F> | undefined {
  if (!this.has(index)) return undefined;
  const row = {} as SoAFields<F>;
  for (const field of this.fields) {
    row[field] = this.columns.get(field)![index] ?? 0;
  }
  return row;                       // ← fresh object per call
}
```

`const row = transform.get(i); row["x"] = …` writes into a throwaway and is discarded. The claim is
**correct**. The fix routes writes through the store's own `set`:

```
src/sim/ai/enemy-movement-system.ts:394:  transform.moveTo?.(index, selfX + nextVX * DT_S, selfZ + nextVZ * DT_S);
src/sim/ai/enemy-movement-system.ts:399:  transform.setFacing?.(index, record.intent.facing.x, record.intent.facing.z);
```

### 4.2 The fix works — verified by live measurement, not by reading

```
AFTER_200=["2:13.914,-17.070","3:-19.795,-12.852","4:-14.616,-22.320","5:-1.549,-20.520","6:28.584,0.367"]
AFTER_400=["2:12.581,-15.736","3:-18.462,-11.519","4:-13.283,-20.987","5:-0.663,-19.187","6:27.271,0.258","7:-0.542,-22.502"]
ROWS=5 MOVED=true
```

Enemies genuinely move. The claim of a working fix is **confirmed**.

### 4.3 The fix is INCOMPLETE — one instance of the same bug survives → **HIGH**

`settle()` performs the *identical* `get()`-then-mutate, and is a silent no-op:

`src/sim/combat/transform-store.ts:307-313`

```ts
  settle(index: number): void {
    const row = this.store.get(index);   // ← fresh copy
    if (row === undefined) return;
    row.prevX = row.x;                   // ← discarded
    row.prevZ = row.z;                   // ← discarded
    row.prevRotY = row.rotY;             // ← discarded
  }
```

Measured, with a control that proves the probe can see a real write:

```
BEFORE settle: x=99 z=88 prevX=10 prevZ=20
AFTER  settle: x=99 z=88 prevX=10 prevZ=20
SETTLE_WORKED=false
PLACE_PERSISTED=true      ← control: place() does persist, so the probe is live
```

`prevX` should become `99`; it stays `10`. The method's own docstring claims:
*"Move the interpolation buffer to the current values without changing `x`/`z`/`rotY` — the `R-2.12`
"settle" used when an entity is placed for the first time or teleported, so the renderer does not
draw a one-tick slide from an unrelated position."* It does nothing of the sort.

**Severity: HIGH** — not BLOCKER, because I verified `settle()` currently has **zero callers**:

```
grep -rn "\.settle(" src/ tests/ | grep -v browser     # → no callers
grep -rn "settle" tests/ --include=*.ts                 # → no test of the store method
```

So it is a latent trap, not a live player-visible defect. It is nevertheless the *exact* bug the
commit existed to fix, shipped in the same file by the same change — which is precisely the
"a fix that repairs one instance of a general bug is a partial fix" case. This is the second
occurrence of this defect class in the same module, after the author had already written two long
comment blocks about it.

**Concrete fix:** `settle` must write through the scratch row, exactly as `moveTo` does:

```ts
  settle(index: number): void {
    const previous = this.store.get(index);
    if (previous === undefined) return;
    const row = this.rowScratch;
    row.x = previous.x;
    row.z = previous.z;
    row.y = previous.y;
    row.rotY = previous.rotY;
    row.facingX = previous.facingX;
    row.facingZ = previous.facingZ;
    row.prevX = previous.x;      // settle: buffer := current
    row.prevZ = previous.z;
    row.prevRotY = previous.rotY;
    this.store.set(index, row);
  }
```

A unit test asserting `prevX === x` after `settle` would have caught it; `TransformStore` has no
dedicated unit test file at all (`ls tests/unit/sim/combat/` → does not exist; the only
`TransformStore` reference in tests is `tests/unit/sim/snapshot-row-aliasing.test.ts`, which builds
its own fake).

### 4.4 The rest of the sweep — where I looked and found nothing

Per `AGENTS.md` §2, a null result needs its commands. I swept the whole class:

```
grep -rn 'row\[' src/sim/
```
All hits are either comments, the store's own internals, `boss-store.ts:221-223` (builds a fresh
object and passes it to `set`), or reads (`enemy-movement-system.ts:189-190, 468`). Verified
read-only.

```
grep -rn -A3 "const row = this\.store\.get(index)" src/sim/combat/*.ts
```
Remaining `get()` sites: `transform-store.ts:293` (`positionOf` — copies out to
`positionScratch` and returns it; is read-only), `transform-store.ts:308` (**the defect above**),
`player-store.ts:85,127` and `enemy-store.ts:94,117` (all plain `return this.store.get(index)`,
read-only passthroughs).

`forEachRow` scratch-row retention — the M4 precedent — was checked at every call site:
`enemy-movement-system.ts:465` (read-only grid insert), `collision-system.ts:58`,
`targeting-system.ts:175`, `enemy-attack-system.ts:185` (ignores the row),
`player-entity.ts:146`, `run-termination.ts:259`, `publish-render-snapshot.ts:374` (documented copy).
**No instance retains a `forEachRow` scratch row past its callback.** One surviving defect, in
`settle()`.

---

## 5. C3 — "seams 1–4 are landed, only seam 5 remains" → **REFUTED**

### 5.1 The measured counterexample is real

```
PROBE_A_START_IDS=["emberling","aquafin","thornback"]
PROBE_A={"emberling":"SLOTS","aquafin":"SLOTS","thornback":"SLOTS","fix_creature":"NULL","creature.default":"NULL"}
PROBE_B_LIVE_SLOTS={"fix_creature":"NULL(no loadout)","emberling":"NON-NULL","creature.default":"NULL(no loadout)"}
```

`publishStartingLoadout` returns `null` for `fix_creature` because `CREATURE_LOADOUT`
(`src/sim/progression/start-loadout-caller.ts:69-77`) contains exactly three rows —
`emberling`, `aquafin`, `thornback`. `fix_creature` is the headless test fixture
(`tests/harness/content-fixture`, `src/app/dev/fixture-loader.ts:104`).

A live `bootstrapSim` world built with `creatureId: "fix_creature"` has `world.slots === null`:

```
SLOTS_FROM_BOOTSTRAP_ONLY=null
```

The author's own comment at `src/sim/bootstrap.ts:578-608` concedes this in full:

> *"That broke **every** headless test: `tests/headless/**` and the shared harness build their sims
> with `creatureId: "fix_creature"` … which is not a creature `CREATURE_LOADOUT` declares"*
> *"**Stated plainly as a limitation.** A *production* run started with an unrecognised id would
> also be silently kitless."*

So the loadout path is reachable **only** for three ids, none of which the gate uses in a real run.

### 5.2 The loadout path is never exercised by the gate — and the one test that appears to test it does not

Every gate fixture uses `fix_creature` (or `creature.default`), both of which return `null`:

```
grep -rn 'creatureId' tests/ | grep -c 'fix_creature'   # the dominant fixture id
```

The single test that looks like loadout-reachability evidence is
`tests/unit/spawn/reward-drops.test.ts:404-419`:

```ts
  it("R-5.2: the run starts with a published, non-null slot set", () => {
    const sim = liveSim();
    const published = publishStartingLoadoutFor(sim);   // ← calls publishStartingLoadout(sim.world, "emberling")
    expect(published).toBe(true);
```

with, at line 428:

```ts
function publishStartingLoadoutFor(sim: Sim): boolean {
  return publishStartingLoadout(sim.world, "emberling") !== null;   // ← hardcoded id
}
```

This does **not** test that a run starts with a loadout. It **manually re-invokes the producer with
a different, hardcoded creature id** and then asserts the value it just wrote. It would pass
identically if `bootstrapSim`'s own call at `src/sim/bootstrap.ts:610` were deleted outright — the
test's title (*"the run starts with a published, non-null slot set"*) describes a claim the
assertion does not establish. Per `AGENTS.md` §4, *"a test that still passes when the
implementation body is deleted"* is a defect, and this is that shape one layer over: the assertion
survives deletion of the production wiring.

Because the fixture id is `fix_creature`, `bootstrapSim` never publishes for the gate's own runs, so
**`AbilitySystem` is idle in every headless test** — `abilitySlotsFor` returns `null`,
`ability-system.ts:102` returns early. This is the M3 "firing path complete but unreachable"
condition, *still open*, now with the additional property that the one test named after it cannot
detect its absence.

### 5.3 Why this matters for the gate

C3 asserts seams 1–4 landed and only seam 5 (the player cannot fire) remains. But the loadout seam
is not *landed* in the sense that matters: it is **declared and unreachable in the gate**. Seam 5
being open is therefore not the only remaining gap — the seam that would *feed* seam 5 is also
unexercised, so the claim that only one seam remains is false.

### 5.4 Concrete fix

1. Add a `fix_creature` row to `CREATURE_LOADOUT` (or add a fixture-creature record), so the gate's
   own sims publish. This is the minimal change that makes the path reachable in the gate; the
   author's stated reason for *not* adding one (`R-15.8` records outstanding) is a reason to add a
   fixture row, not a reason to leave every gate run kitless.
2. Rewrite `reward-drops.test.ts:404-419` to assert the **production** path: build a sim with
   `creatureId: "emberling"` through `bootstrapSim` (config, not a manual call) and assert
   `abilitySlotsFor(sim.world) !== null` **without** calling `publishStartingLoadout` in the test
   body. Then verify by deleting `bootstrap.ts:610` and watching that test go red.
3. Report the id→kitless miss as a validation gap at the run-config boundary, not silently.

---

## 6. C4 — golden tape and M2 evidence regeneration

### 6.1 The golden tape change is exactly what it claims

```
old size 370  new size 370  differing bytes: 8
bytes 0..38   identical: true
bytes 46..370 identical: true
old hash bytes 38..46: 2a72b5027cd3f6d1
new hash bytes 38..46: 66ffb83d4a6e1a41
```

The **only** changed bytes are the 8-byte recorded hash field. The tape frames, the seed, the
`contentVersion` (`fixture-v0`) and the encoded `creatureId` are byte-identical. The generator is
the project's own (`tests/determinism/golden-tape.test.ts`, `WRITE_GOLDEN=1`), and the test asserts
`committed` equals a fresh `encodeReplayFixture(buildGoldenFixture())`. **This is a real
re-derivation, not a weakened assertion.** Confirmed.

### 6.2 No assertion or tolerance was loosened anywhere in the range

```
git diff 9faa981..8b8a384 | grep -nE "^[-+].*(toBeCloseTo|tolerance|THRESHOLD|epsilon|1e-)"   # → only two new `len < 1e-9` guards in new normalisation code, not assertion relaxations
```

Every changed assertion in `tests/` is listed by:

```
git diff 9faa981..8b8a384 -- tests/ | grep -E "^[-+].*(expect|toBe|toThrow)"
```

The only two **edits to an existing assertion** in the entire range are:

```diff
-    expect(() => stateHash(world)).toThrow(/rotY/);
+    expect(() => stateHash(world)).toThrow(/store row at index 0 is missing field "(y|z|rotY)"/);
-    expect(HASHED_FIELDS.Transform).not.toContain("prevPos");
+    expect(HASHED_FIELDS.Transform).not.toContain("prevX");
```

Both are legitimate, and I checked the first carefully because it is the one that *looks* loosened:

- The rule under test is *"a store row missing a `=hashed` field is a loud failure"*. Pinning
  `/rotY/` asserted **which field the fold happens to reach first** — a claim about declaration
  order, not about the rule. The regex `(y|z|rotY)` still requires the throw, still requires the
  message to name a missing manifest field, and still requires the message to identify the row
  index. It is a *shape* assertion where the old one was an order-dependent accident.
- Its non-vacuity is preserved: the regex is anchored on `store row at index 0 is missing field`,
  so a generic throw, a wrong-index throw, or a silent zero all fail.
- I confirmed the old assertion genuinely broke for the stated reason — at `4d77a73` the failure is
  literally `AssertionError: expected [Function] to throw error matching /rotY/ but got 'stateHash:
  store row at index 0 is mi…'`.

`prevPos` → `prevX` is a rename matching the store's real columns. **No weakening found.**

### 6.3 Finding: the M2 evidence regeneration silently deleted 1,390 characters of provenance → **MEDIUM**

The M2 digests moved, which is expected — `HASHED_FIELDS.Transform` gained three folded columns, so
every `R-16.5` digest moves by construction. The regeneration is genuine: the digests **re-derive
from the committed tape** through the project's own test:

```
cd /tmp/m7r3-tree && pnpm exec vitest run tests/determinism/lab-recording.test.ts
 ✓ tests/determinism/lab-recording.test.ts (5 tests) 30ms
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

`lab-recording.test.ts` rebuilds the lab world from the recorded tape and asserts
`replayed.checkpoints` deep-equals `recorded.checkpoints`. The new values are re-derivable, so this
is **not** a papered-over regression. Confirmed to that extent.

**But the regeneration also dropped the `revisionNote` field entirely:**

```
OLD keys=tapeId,seed,contentVersion,revisionNote,progression,checkpointIntervalTicks,checkpoints
NEW keys=tapeId,seed,contentVersion,progression,checkpointIntervalTicks,checkpoints
OLD revisionNote length=1390 chars
NEW has revisionNote? false
```

The deleted text was the audit trail for the M5 and M6 digest revisions — it explained *why* the
digests had moved each time, and stated that no assertion was loosened. Its loss is a **tooling**
consequence, not a hand-edit: `tools/feel-lab.mjs:296` does

```js
writeFileSync(json, `${JSON.stringify(recording, null, 2)}\n`, "utf8");
```

and the `LabRecording` interface (`src/app/dev/lab-recording.ts:43-59`) has fields
`tapeId`, `seed`, `contentVersion`, `progression`, `checkpointIntervalTicks`, `checkpoints` — **no
`revisionNote`**. The generator structurally cannot emit it, so every future regeneration will keep
deleting it.

This is a regression against the project's own precedent. The M6 revision (`0b7e91c`) handled the
same situation correctly — the note was **appended to**, preserving prior text as an exact prefix,
and `docs/plans/m6-evidence/14-GOLDEN2-REPORT.md:102` states the control explicitly: *"prefix
preserved=True … nothing was overwritten or lost."* M7's regeneration destroyed the record M6 was
careful to preserve.

**Severity: MEDIUM.** No live behaviour depends on it and the digests remain re-derivable. But the
file's whole purpose is to be reproducible *evidence*, and the historical account of three digest
revisions now exists only in git history. An evidence file that silently loses its revision log on
regeneration is a provenance defect.

**Concrete fix:** add an optional `revisionNote?: string` to `LabRecording`
(`src/app/dev/lab-recording.ts:43`), have `tools/feel-lab.mjs` preserve the existing file's note as
a prefix and append this revision's entry (matching the M6 pattern), then re-run
`node tools/feel-lab.mjs --lab damage` and `--lab status` and restore the M5/M6 text from
`git show 9faa981:docs/evidence/M2/M2-damage-lab.json`. Add a test asserting the note survives
regeneration — otherwise the next regeneration deletes it again.

---

## 7. C5 — the `hash/**` manifest fix

### 7.1 The number is exact

```
cd /tmp/m7r3-pre (4d77a73)  →  Test Files  3 failed | 7 passed (10)
                               Tests  14 failed | 204 passed (218)
cd /tmp/m7r3-tree (8b8a384) →  FIXED hash suite: total=218 passed=218 failed=0
```

**14 failures → 218 passed, verbatim.** Confirmed.

### 7.2 The mechanism is confirmed — `pos` genuinely cannot be folded

`src/sim/hash/state-hash.ts:139-146`:

```ts
  // A nested non-array object would need its keys folded in an order, and plain
  // object key order is banned for an order-sensitive result (AGENTS.md §4). No
  // hashed field is a nested record today, so this is a loud failure rather than
  // a reflection over unordered keys: a store that needs one declares the
  // sub-fields in its manifest instead.
  throw new TypeError(
    "stateHash: cannot hash a nested object field — declare its sub-fields in the manifest",
  );
```

The throw exists exactly as claimed. And `pos` is not merely awkward — it is **unrepresentable**.
`SoAStore` is backed by `Float64Array` (`src/sim/ecs/stores.ts`), so a nested object cannot even be
stored; my probe shows it coerces silently:

```
STORED_VALUE=null typeof=number
```

So the design's `pos` vector could never round-trip through the store at all. The amendment is not a
convenience; it corrects an unimplementable requirement. The failing tests at `4d77a73` confirm the
mechanism:

```
TypeError: stateHash: store row at index 0 is missing field "x"
TypeError: stateHash: store row at index 1 is missing field "x"
AssertionError: Transform's manifest fields diverge from 02 §7.4.1: expected [ 'rotY', 'x', 'y', 'z' ] to deeply equal [ 'pos', 'rotY' ]
```

### 7.3 Is amending `02` legitimate? — Yes, and it followed the §8 procedure

This is the boundary worth the hard look, so I checked ownership rather than assuming.

- **`02-simulation.md` owns the manifest.** Its header (`02-simulation.md:4`) reads
  *"**Owner layer(s):** L2 `sim` (owner)"*, and §7.4.1 is the store-by-store hash decision for the
  sim layer. The manifest is `sim/hash`'s artefact, so `02` is its owning document. Per `AGENTS.md`
  §1 (*"the owner wins and the consumers conform"*), the owner is the correct place to amend.
- **The amendment is scoped to the owner's own artifact.** The change is confined to the
  `Transform` row of §7.4.1 and the §7.4 prose list — both in `02`. It did not edit a *consumer* to
  agree with a competing declaration.
- **It followed §8's "when the design is wrong" procedure**, which requires *stop, quote, state
  reality, propose*. The amended row quotes the old text, states the measured reality (the fold
  throws; `pos` is a 3-vector), cites the source (`sim/hash/state-hash.ts`), proposes the
  correction, and explains why the digest stays key-order-independent. That is the §8 shape.
- **It is dated and attributed** (*"Amended at M7 (`task-15` Seam 1)"*), so the amendment is
  visible rather than laundered.

**Judgement: the amendment was legitimate.** A reviewer changing a design doc to match code is
normally the red flag this review was asked to hunt; here the code was right, the doc was
unimplementable, the doc's own owner made the edit, and the procedure was followed. The one thing I
would have escalated rather than decided — whether the *rulebook* (`01-core-rules.md`) carries any
number that this touches — is clean: the amendment explicitly reasons that the named field list
wins over prose and accounts for §4.4's "fixed 5 floats" (`four hashed columns here plus the three
interpolation-only ones`), and no `R-` number changed.

### 7.4 The `toThrow` change — legitimate fix, not a loosening

Judged in §6.2 above: **legitimate**. It replaces an order-dependent accident with a shape
assertion that still requires the throw and still names the missing field.

### 7.5 One documentation slip → **LOW**

`src/sim/hash/store-row-coverage.ts` — the new `TRANSFORM_ROW_FULLY_CLASSIFIED` docstring says:

> *"`Transform`'s row is covered by `posX`/`posZ`/`rotY` (hashed) plus the three explicitly-excluded
> `R-2.12` interpolation buffers."*

But the real columns are `x`/`y`/`z`/`rotY` — `posX`/`posZ` do not exist anywhere. The same stale
pair appears in `src/sim/combat/index.ts:62-64`:

> *"Its row is flat (`posX`/`posZ`/`rotY`, plus the `R-2.12` buffers)"*

`HASHED_FIELDS.Transform` is `["x", "y", "z", "rotY"]`. Two comments name columns that the code does
not have — misleading precisely on the point this change was made to fix.

**Concrete fix:** replace `posX`/`posZ` with `x`/`y`/`z` in both comments.

---

## 8. The "also check" items

### 8.1 `tests/architecture/no-switch.test.ts` — PASSES, and the fix is a registry, not a dodge

The architecture suite passes in the full gate (all 3 runs). The file (read in full) tests **both
directions** per `AGENTS.md` §6: it asserts banned shapes are flagged *and* that sanctioned shapes
(e.g. `assertNever`, a registry file) are not, plus a negative control over the real `src/` tree:

```ts
  it("no discriminator branch exists in the real source tree", () => {
    for (const f of sourceFiles("src")) { ... expect(offenders).toEqual([]); }
```

The seam-3 change registered `EnemyAttackSystem` as a **data row** in `src/sim/systems/registry.ts`
(append-only, with `order: 210` and a `phaseMask`), not as a `switch` on a content `kind`. Confirmed
a registry table. No dodge.

### 8.2 `budget-wiring.test.ts` 19 → 20 — CORRECT, not a masked registration

Enumerated the live registry:

```
PROBE_COUNT=20
PROBE_DEFS=RunTimer@50, PlayerMovementSystem@100, EnemyAISystem@200, EnemyAttackSystem@210,
BossStartSystem@250, SpawnSystem@300, TargetingSystem@600, AbilitySystem@700, ProjectileSystem@800,
CollisionSystem@900, DamageSystem@1000, HealthSystem@1050, StatusEffectSystem@1100,
ExperienceSystem@1125, LevelUpSystem@1150, BossSystem@1300, StageSystem@1350, RewardSystem@1400,
RunTerminationSystem@1500, CleanupSystem@1600
```

`EnemyAttackSystem@210` is a real, distinct, correctly-placed system: strictly above `EnemyAISystem`
(200), whose think produces the intent it consumes, and strictly below `BossStartSystem` (250). It
has a genuine driver with 12+ dedicated tests (`tests/unit/spawn/enemy-attack.test.ts`). The pin
went 19 → 20 for a legitimate new registration, and the test still additionally asserts strict
ascending order and no duplicate orders — the invariant it protects is intact. **Correct.**

### 8.3 `pnpm run depcruise` — REPRODUCED

```
cd /tmp/m7r3-tree && pnpm exec depcruise --config dependency-cruiser.config.cjs src
✔ no dependency violations found (295 modules, 1143 dependencies cruised)
```

**295 modules / 0 violations, reproduced exactly as claimed.**

### 8.4 `AGENTS.md` §5 — no fake functionality found; one reachability caveat

```
grep -rni "not in this phase|placeholder|TODO|FIXME|not implemented|unimplemented" src/ --include=*.ts
```

Every hit is either honest self-labelling (*"placeholder art"* in `render/game/palette.ts:75`,
*"named here as unimplemented rather than stubbed"* in `render/game/camera.ts:31`) or an explicit
explanation of why a module is *not* a placeholder (`src/content/balance/caps.ts:63`). This is the
§5 *legal* partial state — unfinished surfaces are labelled, not disguised.

**One caveat, not a §5 violation:** `src/render/game/` (~1,700 lines across 7 files) has **no
production consumer** —

```
grep -rn "render/game" src/ --include=*.ts --include=*.tsx   # → only self-references inside src/render/game/
grep -rn "GameRenderer\|createGameRenderer" src/ tests/ | grep -v "^src/render/game/"
  → tests/browser/m7-game-render.spec.ts only
```

`createGameRenderer` is exported and exercised only by the Playwright spec; no app entry mounts it.
Building the renderer was intended (`M7-KICKOFF.md:271-272`), and M7's own docs state repeatedly
that `PARTIAL` is the expected outcome (`M7-KICKOFF.md:236, 272, 318`), so this is **not** an
unfinished surface described as finished. I record it because a future reader could mistake
"renderer exists and its browser test passes" for "the game renders", and nothing in
`docs/evidence/M7/` says otherwise — that evidence file has no prose field at all, only stats.

---

## 9. Findings

| # | File:line | Severity | Summary |
|---|---|---|---|
| **F1** | `src/sim/combat/transform-store.ts:307-313` | **HIGH** | `settle()` is the same `get()`-then-mutate bug the commit fixed 100 lines above; it is a silent no-op (measured: `prevX` stays `10`, should be `99`) |
| **F2** | `tests/unit/spawn/reward-drops.test.ts:404-428`, `src/sim/bootstrap.ts:610` | **HIGH** | The only loadout-reachability test manually re-invokes the producer with a hardcoded `"emberling"`; it would pass with the production call deleted. Gate fixtures use `fix_creature` → `world.slots === null` in every gate run |
| **F3** | `vitest.config.ts:29-63` | **MEDIUM** | The determinism rationale's causal claim is refuted: at `9faa981` the gate was already deterministic (3/3 runs, identical set, 0 timeouts); the 2 failures are assertion failures at 989 ms/1074 ms, far under the 5 s default |
| **F4** | `docs/evidence/M2/*.json`, `tools/feel-lab.mjs:296`, `src/app/dev/lab-recording.ts:43-59` | **MEDIUM** | Regeneration silently deleted the 1,390-char `revisionNote`; `LabRecording` has no field for it, so every future run deletes it again — regressing the M6 prefix-preserving precedent |
| **F5** | `src/sim/hash/store-row-coverage.ts` (Transform docstring), `src/sim/combat/index.ts:62-64` | **LOW** | Comments name columns `posX`/`posZ` that do not exist; real columns are `x`/`y`/`z` |
| **F6** | `src/render/game/**` | **LOW** | ~1,700 lines with zero production consumers; correctly reported as `PARTIAL`, but the M7 evidence JSON carries no prose stating it |

### F1 — detail

**Claimed** (`transform-store.ts:303-305`): *"Move the interpolation buffer to the current values
without changing `x`/`z`/`rotY` — the `R-2.12` "settle" used when an entity is placed for the first
time or teleported, so the renderer does not draw a one-tick slide from an unrelated position."*

**Actually does:** nothing. Command and output:

```
BEFORE settle: x=99 z=88 prevX=10 prevZ=20
AFTER  settle: x=99 z=88 prevX=10 prevZ=20
SETTLE_WORKED=false
PLACE_PERSISTED=true
```

**Fix:** rewrite `settle` to write through `this.rowScratch` + `this.store.set(index, row)` (shape
given in §4.3), and add a `TransformStore` unit test asserting `prevX === x` after `settle`.

### F2 — detail

**Claimed** (`reward-drops.test.ts:405`): *"R-5.2: the run starts with a published, non-null slot
set"*.

**Actually does:** calls `publishStartingLoadout(sim.world, "emberling")` from the test body
(line 428) and asserts the return of that call. It never exercises `bootstrapSim`'s own publication.
The gate's real fixtures return `null`:

```
PROBE_B_LIVE_SLOTS={"fix_creature":"NULL(no loadout)","emberling":"NON-NULL","creature.default":"NULL(no loadout)"}
```

**Fix:** add a fixture creature row to `CREATURE_LOADOUT` so gate sims publish; rewrite the test to
assert the production path via `config.creatureId` with no manual call; prove it detects regression
by deleting `src/sim/bootstrap.ts:610` and observing the new test fail.

### F3 — detail

**Claimed** (`vitest.config.ts:30-39`): the base failing set *"changed between identical runs —
measured three times at base: `2 failed / 1744 passed`, `2 failed / 1744 passed`, `3 failed / 1743
passed`"*.

**Actually does:** at `9faa981`, 3/3 runs give `2 failed / 1744 passed` with an identical failing
set and zero timeouts. The two failures are assertion failures (`AssertionError: M5 gate condition
FAILED…`) at 989 ms and 1074 ms. `tests/headless/` is byte-identical across the range.

**Fix:** restate the rationale as *"a latent wall-clock flake risk removed"* rather than
*"non-determinism fixed"*, and either reproduce the `3 failed` observation with its command or
withdraw it. The `testTimeout` change itself is defensible and should stay.

### F4 — detail

**Claimed** (commit `ae44473`): *"Regenerated with the project's own generators, never by editing an
expected value."* True as far as the digests go — `lab-recording.test.ts` passes 5/5, so they
re-derive.

**Actually does:** also drops `revisionNote` (1,390 chars) because `LabRecording` has no such field
and `tools/feel-lab.mjs:296` serialises only the struct. M6's `0b7e91c` preserved the note as a
prefix; M7's regeneration deleted it.

**Fix:** add `revisionNote?: string` to `LabRecording`, preserve-and-append in `feel-lab.mjs`, restore
the M5/M6 text from `git show 9faa981:docs/evidence/M2/*.json`, and add a regression test.

---

## 10. Merge verdict

**Do not merge as a milestone close.** `8b8a384` is a **substantial, mostly honest** change — three
of the five claims hold up, the frozen-enemy fix is real and verified by live measurement, the
design-doc amendment was properly owned and properly escalated, depcruise is clean, and no
assertion or tolerance was weakened anywhere in the range. F3 and F5 are corrections to prose;
F4 is a tooling fix. None of those block.

**F1 and F2 are the blockers on the claim set.** F1 is the defect the commit was written to fix,
still live in the same file — and it means the C2 claim (*"fixed a defect where every enemy in the
game was frozen"*) is true only of the one call site that was patched, not of the bug class. F2
means C3's *"seams 1–4 are landed"* is false in the way that matters most: the loadout seam is
unreachable in every gate run, and the single test named after it cannot detect that. Together they
mean `AGENTS.md` §7.1 condition 1 (*"the milestone's own gate has passed"*) is being asserted
against a gate that never exercises the path the seam exists to open.

**Required before merge:** fix F1 and F2 (both small, both with a stated test that would catch
regression). F3 is required too, because §7.1 condition 1 and §6 *"evidence over claims"* both turn
on the determinism rationale being accurate — an unreproduced `3 failed` data point is a fabricated
number in a committed config comment, however benign the intent.

**Recommended, non-blocking:** F4, F5, F6.

Round count is not a quality measure (§9). This round produced two HIGH findings, so the review
round has **not** closed, and the milestone is not push-eligible.

---

## 11. Open questions for `lead`

1. **F2 is a design question, not just a test fix.** Adding a fixture row to `CREATURE_LOADOUT`
   means the interim table grows to cover a non-authored creature. Per §8 that is a design-doc
   amendment to a table `04` §3.1/§3.2 owns — I did not have the owner's call, so I am returning it.
   Is a `fix_creature` row acceptable, or should the fixture id change to `emberling` across
   `tests/harness/**` instead? The second is larger but keeps `CREATURE_LOADOUT` clean.
2. **Does any milestone gate actually require the loadout path to be exercised?** If seam 5's
   acceptance criteria assume a published loadout, then C3's gap blocks the *next* seam too, and the
   seam ordering in `M7-KICKOFF` should say so.
3. **The `3 failed / 1743 passed` observation in `vitest.config.ts:35-37`** — can the author supply
   the command and tree that produced it? I could not reproduce it at `9faa981` in 3 attempts. If it
   is not reproducible, the comment should say what *was* observed.
4. **`src/render/game/` has no production consumer.** Is mounting it in `src/app` in scope for M7,
   or does it carry to M8? M7's docs anticipate `PARTIAL`, so I read this as intended — but the M7
   evidence JSON has no prose field stating it, and I could not confirm the intent from a doc that
   names this module explicitly.

---

*Report written by `m7-r3-closing`. Every command in this document was run in one of the three
frozen trees named in §1. Nothing was committed.*