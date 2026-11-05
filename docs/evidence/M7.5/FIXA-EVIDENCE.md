# M7.5-fix-a — EVIDENCE (author's artifact)

**What this file is.** The evidence artifact for `docs/plans/M7.5-fixa-HANDOFF.md`
(both items). Every command here was run in this session, at the working tree of
base revision `8c33a26`; nothing was committed or pushed. Transcripts were
captured while running, not reconstructed. This file's own line count is the
last row of §5, read back from disk like every other count in it.

**Rule IDs this change is held to:** `R-1.11(b)/(c)`, `R-1.12`, `R-1.14`, `R-1.16`,
`R-7.6`, `R-7.8`, `R-16.5`, `R-11.14`, `R-12.1`, `R-12.2`, `R-5.16`.

**Corroboration on record:** the coordinator independently ran
`pnpm exec vitest run tests/headless/classic-death-driving.test.ts
tests/unit/session/run-termination.test.ts` and measured **17/17 passed**
(952 ms), before this file existed. This file carries that same ground from the
author's side, including the halves the coordinator did not run.

---

## 1. The change, in one line each

- **Item 1 (death latch):** `playerDeathTick` (`src/sim/session/run-termination.ts`)
  reads the `DeathLatch` **before** the `Player`-row guard, so a death already
  recorded is answered from the record, not from a handle the `R-7.6` despawn
  removes 24 ticks after death while the `R-7.8` lockout runs 72. No rulebook
  value moved; no hashed field touched; no new store. This also closes
  **O-2**: `R-1.12`'s Survival now terminates on player death, by the same change.
- **Item 2 (conforming pass + F-7(b)):** seven consumer sites conformed to the
  owner's amended `R-11.14` (`docs/design/01-core-rules.md:600`), text-only, no
  numbers changed; and the boss-bridge FSM write gained the symmetric
  `record !== undefined` guard in `src/sim/systems/damage-system.ts:213-214`.

---

## 2. Both directions — raw output, as run

### 2a. The observable M7.5 could not produce: a driven Classic run

`tests/headless/classic-death-driving.test.ts` — real fixture content, the
sanctioned `campaignTape` input seam, seed `0xc1a5_51c0`, one tick per step; the
run is never written by the test. A temporary probe line captured the measured
ticks; the line was removed immediately after and the file re-verified clean
(`grep -n probe` → no matches). Raw:

```text
$ pnpm exec vitest run tests/headless/classic-death-driving.test.ts
M7.5-fix-a probe: deathTick=6467 endTick=6539 delta=72
 ✓ tests/headless/classic-death-driving.test.ts (1 test) 1230ms
     ✓ a driven Classic run whose player dies reaches RUN_RESULTS with an outcome, not before death + 72 and not never  1229ms
      Tests  1 passed (1)
```

The tick values sit exactly on the rulebook: `6467` is the measured
`EntityDied handle=1` of `JOB1-DRIVING-TEST.md` §3; `+72` is `R-7.8`'s
`PLAYER_DEATH_LOCKOUT_S` at 60 Hz; `endTick − deathTick = 72` — neither before,
never. Inside the test (not just the probe): the phase is asserted `RUN_ACTIVE`
on **every tick** up to death+71 with `outcome=null` and zero `RunEnded`; the
ending is `RUN_RESULTS` / `outcome="lost"` / payload `outcome="failure"`; and
`playerHandleOf(world)` is **undefined at death+71 and at the ending tick** —
the `Player` store was empty for both checks, so only the latch could answer.

### 2b. The three unit directions (`tests/unit/session/run-termination.test.ts`)

Named, from the verbose run (times trimmed):

```text
✓ ... > R-7.8/R-1.11(b) — a DESPAWNED, previously-dead player still terminates the run at the lockout tick 7ms
✓ ... > R-1.11(b) — THE OTHER DIRECTION: a world that never had a player never reports a death 3ms
✓ ... > R-7.8 — THE OTHER DIRECTION: a live run has a real, alive player that nothing damages, so the predicate is false 0ms
```

The first test steps to `observedAt + 71` with the synthetic `Player` store set
to **zero rows**, asserts `RUN_ACTIVE` / `outcome null` / no `RunEnded`, then
steps the 72nd tick and asserts `RUN_RESULTS` / `"lost"` / `RunEnded outcome
"failure"`. The second deletes the `Player` store, asserts `playerDeathTick`
returns `null`, `playerIsDead` `false`, `diedAtTick` stays `-1`, and
`stepRunTermination` ends nothing. The full file:

```text
$ pnpm exec vitest run tests/unit/session/run-termination.test.ts
 Test Files  1 passed (1)
      Tests  16 passed (16)
   Start at  09:43:42
   Duration  730ms
```

**Non-vacuity of these tests is proven in §3, not asserted.**

---

## 3. Non-vacuity — two mutation studies, each read back from disk BEFORE the run

The dispatch's warning: four workers on this milestone reported "all tests
passed" against mutations that never applied. Both studies below therefore
**sed the the mutated region back out of the file** and print it before the
test run that must fail. If a mutation had not landed, the printed line would
not show the mutated text and the failing run below would be unfalsifiable.

### 3a. `run-termination.ts` — the latch read re-disabled

Mutation: restore the original defect (row guard before the latch read):

```text
$ sed -n '197,207p' src/sim/session/run-termination.ts   # read-back, BEFORE the run
export function playerDeathTick(world: RunWorld, latch?: DeathLatch): number | null {
  if (latch !== undefined) {
    // MUTATION (M7.5-fix-a non-vacuity study, temporary): row guard before the
    // latch read — this is the original defect, restored for one test run.
    const handle = playerHandle(world);
    if (handle === undefined) return null;
    if (latch.diedAtTick >= 0) return latch.diedAtTick + PLAYER_DEATH_LOCKOUT_TICKS;
    const record = healthRecordFor(world, handle);
    if (record === undefined) return null;
```

Run against that file:

```text
$ pnpm exec vitest run tests/unit/session/run-termination.test.ts
 FAIL  tests/unit/session/run-termination.test.ts > R-7.8 — the death lockout constant and the death predicate > R-7.8/R-1.11(b) — a DESPAWNED, previously-dead player still terminates the run at the lockout tick
AssertionError: expected null to be 273 // Object.is equality
- Expected: 273
+ Received: null
 ❯ tests/unit/session/run-termination.test.ts:287:68
      Tests  1 failed | 15 passed (16)
```

Note what the failure is: `null` where the fix's deadline belongs — the
predicate, starved of its latch, answers "no death" forever, which is exactly
the real-world trace (`phase=RUN_ACTIVE` past 140,000 ticks). The mutation was
then reverted (read-back confirming the restored region: the line
`if (latch.diedAtTick >= 0) return ...` first again, no `MUTATION` marker), and
the file re-run to 16/16.

### 3b. `damage-system.ts` — the F-7(b) guard removed

Read-back first:

```text
$ sed -n '214p' src/sim/systems/damage-system.ts
      if (encounter !== undefined) recordBossDamage(encounter, instance); // MUTATION: guard removed
```

Run against it — direction 1 fails with the defect's actual arithmetic (the FSM
lost 250 HP while no row was written), direction 2 still passes, so the pair
discriminates:

```text
$ pnpm exec vitest run tests/unit/combat/damage-system-fsm-guard.test.ts
     × direction 1 — a bound encounter with NO Health row: fsm.health must not move 17ms
     ✓ direction 2 — with the Health row present: FSM and row move by the SAME amount 5ms
AssertionError: fsm.health advanced off an instance that damaged no row: expected 2450.2083333333335 to be 2700.2083333333335
      Tests  1 failed | 1 passed (2)
```

Both mutations reverted; final combined run of the three death/guard files:

```text
 Test Files  3 passed (3)
      Tests  19 passed (19)
```

---

## 4. `pnpm run test:determinism` — the live R-16.5 check

This is the half the coordinator deliberately did not run. A termination-path
change must not move `R-16.5`'s state hash; the golden tape (9 files) is the
live check for that. Full suite output:

```text
$ pnpm run test:determinism
 ✓ tests/determinism/combat-state-hash.test.ts (6 tests) 11ms
 ✓ tests/determinism/progression-hash.test.ts (6 tests) 11ms
 ✓ tests/determinism/golden-tape.test.ts (1 test) 13ms
 ✓ tests/determinism/abilities-hash.test.ts (6 tests) 22ms
 ✓ tests/determinism/store-fold.test.ts (5 tests) 22ms
 ✓ tests/determinism/replay.test.ts (7 tests) 23ms
 ✓ tests/determinism/level-up-draw-hash.test.ts (4 tests) 35ms
 ✓ tests/determinism/lab-recording.test.ts (6 tests) 29ms

 Test Files  9 passed (9)
      Tests  54 passed (54)
   Start at  09:43:43
   Duration  935ms
```

The replay and golden-tape tests re-replay the committed tape and compare the
`R-16.5` hash across runs with a mutated-tick control that must *differ*
(`14` §6). They pass, so the fix moved no hashed state. Supporting static checks:

```text
$ pnpm run typecheck        # exit 0
$ pnpm run depcruise        # exit 0 — 302 modules, 1204 dependencies, no violations
```


---

## 5. Measured line counts — `wc -l`, read back from disk after all edits

```text
$ wc -l src/sim/session/run-termination.ts \
        tests/unit/session/run-termination.test.ts \
        tests/headless/classic-death-driving.test.ts \
        tests/unit/combat/damage-system-fsm-guard.test.ts
     461 src/sim/session/run-termination.ts
     474 tests/unit/session/run-termination.test.ts
     159 tests/headless/classic-death-driving.test.ts
     166 tests/unit/combat/damage-system-fsm-guard.test.ts
    1260 total
```

Conforming-pass edits are text-only single-site lines, sized by
`git diff --numstat` (added/removed lines against base revision; the working
tree also carries M7.5 Job 1's in-flight edits, which are **not** part of this
change's footprint — the conforming sites are):

| file | ±| note |
|---|---|---|
| `docs/design/02-simulation.md` | 1/1 | `:886` |
| `docs/design/06-enemies-bosses.md` | 1/1 | `:464` |
| `docs/design/13-performance.md` | 1/1 | `:99` |
| `src/sim/spawn/spawn-director.ts` | 1/1 | `:108` |
| `src/app/dev/fight-lab.ts` | 4/3 | `:104` and `:210` |
| `src/content/balance/caps.ts` | 23/6 | includes Job 1's earlier body prose; this change's part is the `:31` heading |
| `src/sim/systems/spawn-system.ts` | 18/6 | `:151` heading; rest is Job 1 prose |
| `src/sim/systems/damage-system.ts` | 53/1 | F-7(b) guard + the Job 1 bridge's own in-flight lines |

`docs/design/01-core-rules.md` — **not touched** (owner's copy of the amended
`R-11.14`, per §1 of the dispatch). The two prose sites that already retire the
qualifier correctly (`src/sim/spawn/spawn-drain.ts:64-77/:393`, the `caps.ts`
body) were **left alone by choice**, not by omission: a grep for the old
qualifier as asserted-fact hits only them, as retired prose.

---

## 6. What this change did NOT verify, and the state it inherits

Stated plainly, per §6 of `AGENTS.md`:

1. **The FULL headless suite was not run, deliberately.** The dispatch's rule
   of the road forbids `pnpm run test` here because another session is working
   in the tree and contention flips slow tests against their caps. Only the
   narrow files above were run, all at my revision.
2. **Two headless fixtures fail at my revision and are not mine to fix.**
   Measured, A/B (the only file swapped was `run-termination.ts`, reverted and
   restored after): with the fix reverted, `classic-run.test.ts` "victory" and
   `survival-run.test.ts` "terminal" still fail in this working tree — they
   expect a terminal victory and were written when the run could never end.
   With the fix in, `classic-run` wave-clock and `survival-run` cadence/manual-
   exit assertions additionally fail. The attribution is measured, not argued:
   an idle Survival fixture (seed `0x5a2b_1a1c`, zero-input tape) drives the
   REAL player from 100 HP to 0 by tick 2991 in this working tree — the live
   melee path that M7.5 Job 1 wired now reaches the player, as
   `classic-death-driving.test.ts` proves in Classic. With the defect the run
   silently never ended, so those fixtures' long-window control assertions
   stayed true. They assert rule-relevant states and must be rewritten by their
   owners against a player that can actually die — I did not touch
   `classic-run.test.ts` (dispatch forbids) and `survival-run.test.ts` is not
   this change's scope.
3. **`campaign-driving.test.ts` test 4 will not self-remove.** Its self-cleaning
   marker asserts the phase equals `RUN_TERMINAL`, which is not this tree's
   phase name (`RUN_RESULTS`), so its body fails either way and the
   "expected-to-fail" cue never fires. Flagged for M7.5's owner; untouched.
4. **Prettier: three files still fail** — `tests/harness/input-tape.ts`,
   `tests/headless/control-tape.test.ts`,
   `tests/unit/combat/store-class-guard.test.ts` — M7.5 Job 1's, known state,
   reported as such; a repo-wide `prettier --write` is forbidden here. My files
   pass: only my own files were formatted.
5. **Not verified (out of reach):** anything requiring a browser — this was, by
   design, complete-sim evidence. The driving run is headless gameplay, not a
   rendered flow.
6. **Open question flagged upward, not fixed here:** the survival fixture's
   player loses HP with zero `DamageDealt` events measured across the run
   (probe: `damageDealt=0`, one `EntityDied handle=1`). Either the event
   doesn't publish on that path or the counter missed them; that is the damage
   bridge's territory, not mine. My fix only had to answer: given a dead
   player, does the run terminate? It now does, on time, in both modes.

**Bottom line.** `R-1.11(b)` fires at death+72 in a driven run for the first
time; `R-1.12`'s Survival terminates only on death or manual exit (O-2 closed
by this same change); `R-11.14`'s amended text is the law of one place; and the
FSM write cannot outrun the row write. No commits.

*This file's own measured size, read back from disk after the final append:
288 lines — the count of this paragraph's command (`wc -l` on the completed
file), stated here and verifiable with one command.*

---

## Correction note — fix round, 2026-11-04 (appended per adjudication S2-F4; §6.2 above is NOT rewritten)

1. **§6.2's death tick is stale in the current tree.** The `2991` figure is not
   reproduced. A seed-pinned probe (`scratch/fixround/death-probe.test.ts`,
   zero tape, `runSeed 0x5a2b1a1c`, run twice with identical results) measures
   the player's first death observation at tick **4408** and the terminal
   `RUN_RESULTS` at **4480** (= 4408 + `R-7.8`'s 72-tick lockout). Command:
   `pnpm exec vitest run scratch/fixround/death-probe.test.ts`.
2. **§6.2's "fixtures fail / I did not touch" is stale at `dad3b31`.** Both
   fixtures named there (`classic-run.test.ts`, `survival-run.test.ts`) were
   new-in-diff and rewritten by other work at that revision, and they pass by
   design in the fix round's tree: survival 4/4, classic 3/3, measured 11-04
   (`pnpm exec vitest run tests/headless/survival-run.test.ts
   tests/headless/classic-run.test.ts`). The "must be rewritten by their owners
   against a player that can actually die" instruction is therefore spent: the
   rewrites landed, and this round's fix worker re-driven them to green.
3. This note corrects the two factual claims adjudication S2-F4 named — nothing
   else in this file is edited. Sections 1–5 above stand as fix-a measured them.

**2026-11-04 — base-revision note (tape-fix worker, append-only).** This file was
measured against the `8c33a26` lineage base; the current base is `3587df1` plus the
working-tree fixes (gate-tick hang fix — `boss-materialisation` `idx(handle)` write and
`BossStore.entryAt` read side — and the tape re-clock), and
`docs/evidence/M7.5/GATE-HANG-FIX.md` **supersedes §6.2's fixture-failure states**
(campaign-driving is 4/4 there, §3.6).
