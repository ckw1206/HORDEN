# M6 — the B3 finding, and the escalation it raises

**Raised by:** `m6-b3` (`08-B3-REPORT.md`), reported as **PARTIAL**. **Verified by the M6 seat** with
its own commands. **Escalated to:** the coordinator / owner, because it is a **capability gap**, not a
defect a worker can close inside a declared scope.

---

## 1. What B3 built, and what it refused

| Part | Outcome |
|---|---|
| 1. The Survival termination path | **FIXED** — `src/sim/session/run-termination.ts:397` writes `"lost"`; `RunTerminationSystem@1500` performs `R-1.14`'s `RUN_ACTIVE → RUN_RESULTS` and emits `02` §8.2's `RunEnded`. |
| 2. `src/sim/progression/run-result.ts` | **DONE**, 474 lines. Option (i) taken: `R-1.11`'s vocabulary is produced at the payload boundary with `RunState.outcome`'s type unchanged. |
| 3. Both gate fixtures green | **NOT DONE — and B3 refuses to fake it.** |

**B3's refusal is correct, and this is the milestone's most important result.** It is the same
standard M5 set when it declined a false green that was one fixture away.

---

## 2. The measured reason — three independent facts, each verified by the M6 seat

### (a) There is no player entity

```
$ grep -n "Player:" src/sim/hash/store-construction.ts
114:  Player: "owed",
165:  Player: "entity system — no writer yet"
```
Every `handles.alloc()` call site is a **spawned enemy** (`spawn-drain.ts:280`) or a **boss**
(`boss-start-system.ts:148`). `boss-start-system` passes `NULL_HANDLE` as the encounter's
`playerHandle`, and its own comment records that no player entity exists. The player is the
`world.progression.playerX/Y/Z` mirror — **which carries no health.**

### (b) Nothing damages the player

```
$ grep -rn 'resolveMeleeAttack' src/ | grep -v enemy-attack-executor
src/sim/systems/run-termination-system.ts:83: * a boss ...; `R-11.10`'s `resolveMeleeAttack`
src/sim/session/run-termination.ts:90: *     $ grep -rn 'resolveMeleeAttack' src/ | grep -v enemy-attack-executor.ts
```
**Both hits are prose *describing* the absence.** `R-11.10`'s melee resolution has **no production
caller** — the AI records `intent.attack` and nothing reads it. B3 measured **0 `DamageDealt` events
across 6000 live Survival ticks.**

### (c) The rulebook's own death rule is unimplementable as written

`R-7.8` is explicit: *"When the player's health reaches 0, the run immediately transitions to
`RUN_RESULTS` with outcome `failure`, after a `PLAYER_DEATH_LOCKOUT_S = 1.2` s death animation…"*

```
$ grep -rn "PLAYER_BASE_HEALTH\|PLAYER_MAX_HEALTH" src/ docs/design/
(no matches)
```
**The player's maximum health does not exist anywhere — not in `src/`, not in the design docs.**
`R-7.8` specifies what happens at zero health; **no rule and no content record says what the player's
health starts at.**

---

## 3. Why B3 did not invent the trigger — and why the M6 seat agrees

Inventing it would have produced three defects at once:

1. **Fake functionality** (`AGENTS.md` §5) — a death path that renders and appears to work over a
   fabricated number.
2. **A fabricated rulebook value** — `PLAYER_BASE_HEALTH` has no declaration site, so writing one
   would be inventing a rule rather than implementing one, which `AGENTS.md` §1 forbids and §8
   requires be raised as an amendment instead.
3. **Runs dying for reasons the rulebook does not describe** — the resulting fixture would go green
   while asserting a property no rule grants.

**A false green is worse than a reported red.** B3's judgment matches M5's, and it is the second time
in two milestones that this project's standard has been honoured under pressure.

---

## 4. The decisive consequence B3 found, which is worse than the brief assumed

`M6-KICKOFF.md` treated B3 as *"a Survival termination path"* — an end condition to wire. **It is
not:** the missing thing is the **player entity itself**, and it is missing from **both** gate
fixtures in **both** directions:

- **Classic cannot complete either.** B3 measured that a steering tape charging region 1's portal
  reaches region 2 at tick 9991 and then **stalls at `GATE_ENCOUNTER` from ~19892 to 200000**,
  because **the guardian never dies** (`health` pinned at `2700.2083…`, unchanged across 3000 ticks).
- **Survival cannot end.** Nothing can kill the player, and no tape requests an exit.

**So task-12's tape fix is necessary but NOT sufficient.** Without it the gate cannot see B1 or B2;
with it alone, the Classic fixture still cannot go green, because the player does **not** need to
exist only to *die* — the player must also **deal damage**, which is what makes a boss killable and
therefore what makes `R-1.11(a)` reachable at all.

**The single missing capability is: a player entity with a Health row, and the player-faction damage
path (`R-11.10`'s execution wired, or the ability path that produces damage instances) that lets it
both deal and receive damage.** One capability unblocks both fixtures and makes `R-1.11` reachable.

---

## 5. The escalation, stated plainly

**This is not a worker defect and it is not inside any declared scope.** `15` §M5's write scope and
M6's own (`15` §M6, FIX 2) contain `src/sim/world/**`, `src/sim/stage/**`, `src/sim/session/**`,
`src/render/**`, `src/ui/sim-bridge/**`, `src/sim/snapshot/**`, `tests/perf/**` — **none of which
owns a player entity system.** This is the **same class of error `M5-CLOSURE-DECISION.md` §2.1
identified**: a gate naming capability outside the scope that gates it.

**The M6 seat therefore reports M6 as `PARTIAL`**, naming:
- **Job 1: B1 ✅ · B2 ✅ · B3 ⚠️ PARTIAL** — the termination *path* is built and mutation-proven; its
  **trigger** does not exist in the tree.
- **Job 2: ✅ complete** — four reviewers, every finding fixed or rejected in writing.
- **Job 3: not started**, because §0's ordering forbids a renderer over a run that cannot terminate.

**The decision this needs is not the M6 seat's to take alone:** either (a) a capability is assigned
to a milestone and scoped (`sim/player/**` — an entity, a health row from a rulebook number that does
not yet exist, and a damage path), or (b) the M6 gate is amended in writing to accept a
non-terminating replay, which the M6 seat recommends **against** — an unrenderable end state is
exactly what M6 exists to make visible.

**Rulebook gaps to close, raised as amendments, NOT edited by M6 (which does not own the rulebook):**
- `A-B3-1` — retype `RunState.outcome` and delete the translation expression (raised by B3 in
  `run-result.ts`).
- **`A-M6-1` — `R-7.8`'s player death rule has no `PLAYER_BASE_HEALTH`/`PLAYER_MAX_HEALTH` declaration
  site.** The rule is unimplementable until the number exists. This is a **rulebook gap**, and
  `AGENTS.md` §1 requires it be raised rather than inlined.