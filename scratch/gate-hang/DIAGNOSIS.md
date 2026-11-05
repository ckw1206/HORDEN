# Gate-tick hang — diagnosis (read-only investigation, never-fix scratch)

Seed `0x0f0f0f0f`, Classic/Normal, re-clocked `driving-tape` → the
`stepSimulation` step that ENTERS `GATE_ENCOUNTER` (region 2 `wave_gate`
clock expiry, tick 19,891) stops making progress: 13+ min, zero ticks, no
exception (prior locator: `scratch/tape-fix/hang-exact.log`). My probes:
`probe-a-trace.test.ts` (system-level), `probe-b-args.test.ts`
(argument-level), `repro-minimal.test.ts` (direct-call proof). Logs:
`trace-a.log`, `trace-b.log`.

## 1. Mechanism — two independent bugs, one interaction (both measured)

### Bug A — the never-terminating loop (the hang itself)

- **The loop line(s):** `SoAStore.forEachRow`
  (`src/sim/ecs/stores.ts:156-163`, `for (let index = 0; index < this.highWater; index++) { if (this.occupancy[index] !== 1) continue; … }`)
  and its twin `SoAStore.slots()` (`stores.ts:143-147`). Every per-tick sweep
  goes through one of them: `rebuildSpatialHash`
  (`src/sim/systems/collision-system.ts:58` ← `targeting-system.ts:76` and
  the Collision system) calls `transformStore.forEachRow`; `enemiesAlive`
  (`src/sim/spawn/spawn-drain.ts:419-423`, generator loop) walks
  `store.slots()`. Trace A hung exactly here: `ENTER TargetingSystem
  order=600` was the last line before the 180-s kill.
- **Why the exit condition is never met:** the loop bound, `highWater`, gets
  stamped to ≈ `2^32 · generation + index + 1` and is never lowered again.
  `materialiseBossEntity` computes `const slot = hero as unknown as number;`
  (`src/sim/spawn/boss-materialisation.ts:444`) — the RAW packed `EntityHandle`
  (`idx + gen·2^32`, `src/core/ecs/index.ts:38`) — and uses it as the store
  index for `enemyStore.set(slot, …)` (`:451-457`) and
  `transformStore.place(slot, …)` (`:475-481`). `SoAStore.set`
  (`stores.ts:46-53`) grows the columns to `slot + 1` and stamps
  `highWater = slot + 1`. When the handle's slot was ever recycled (any gen
  ≥ 1), that index is ≈ 4.29 × 10⁹ / iteration. Measured in trace B:
  `T-PLACE i=8589934630` (= 2·2³² + 38+1… i.e. gen 2) and the sweep visiting
  `FOR row i=8589934630`. Nothing lowers `highWater`: `delete()` clears the
  bit only, and `ensure()` early-returns once the array is that long — the
  store instance is permanently poisoned. The loop is mathematically bounded
  but exits only after ~2–8 billion no-op iterations per sweep, multiple
  sweeps per tick → minutes per 16.7 ms tick. Measured directly:
  **one `rebuildSpatialHash` sweep = 31,021 ms** (`repro-minimal.test.ts`,
  toggle off).
- **What should have advanced it:** `spawn-drain.ts:513-514` is the correct
  production pattern — `const handle = …alloc(); const slot = idx(handle);` —
  the raw handle never belongs in a store. `idx(handle)` keeps `highWater` at
  ~251. The `hero as unknown as number` cast skips `idx()` because the file
  assumed (wrongly) the argument is already a slot index; the docstring at
  `:193` ("the three rows are written at the raw handle") states the bug.
- **The Health row is unaffected:** `healthStore.recordFor(hero)` takes the
  handle and indexes internally via `idx()` — only the Enemy and Transform
  writes blow the watermark.

### Bug B — why the "retry" is per-tick, not once (the step-2 guard never closes)

`encounterLiveFor` (boss-start-system.ts:115-121) →
`bossEncountersFor` (`src/sim/boss/boss-system.ts:275-284`) iterates
`store.slots()` (which yields **bare slot indices**) and calls
`store.peek(index as EntityHandle)`. `BossStore.peek`
(`src/sim/boss/boss-store.ts:129-133`) compares the **full handle** —
`entry.handle === handle` — so a bare index never matches a gen ≥ 1 entry.
Result: an encounter bound to a recycled slot is invisible to every caller,
`encounterLiveFor` is **false forever**, `bossToStart` returns the def every
tick of `GATE_ENCOUNTER`, and step 2 allocates a new handle → binds →
materialises again each tick. Trace B confirms: `T-PLACE` on ticks 19893 /
19894 / 19895 with NEW packed handles (8589934630 → 4294967350 → 4294967373).
So Bug A's poison is re-stamped with a new row each tick — and the Boss
store grows entries per tick (each an invisible ghost-boss state fold).

### Why only wave_gate regions at clock expiry

`materialiseBossEntity` is reached only through `bossToStart`, which is only
true in `GATE_ENCOUNTER`; that state is only entered through
`REGION_COMPLETE → GATE_ENCOUNTER` on `wave_gate`/`final_boss` kinds
(`src/sim/spawn/stage-machine.ts:130`, `gateExitFor`). Region 1 (`wave`)
exits to `PORTAL` — no materialisation. And the whole bug needs a recycled
handle (gen ≥ 1): unit worlds allocate gen-0 slots where
packed == index, so raw-handle writes happen to land on the right slot and
no test ever caught this. `final_boss` would hit the same wall via the
`R-13.6` trigger, if reached.

## 2. Minimal repro (< 2 min, one-line toggle)

`scratch/gate-hang/repro-minimal.test.ts`. Recycles a slot so the next
handle is packed (`gen ≥ 1`), starts the encounter + materialises, then
times ONE `rebuildSpatialHash` sweep and asks `bossEncountersFor`:

| `IDX_FIX` | sweep time | `bossEncountersFor` | conclusion |
|---|---|---|---|
| `false` (shipped path) | **31,021 ms** | `0` | hang reproduces |
| `true` (`idx(i)` on every write) | **0.1 ms** | `0` | Bug A fixed by one line; Bug B is independent |

Run: `HANG_PROBE=1 pnpm exec vitest run scratch/gate-hang/repro-minimal.test.ts`
(31 s when off, 5 ms when on). The guard exists because vitest collects
`scratch/**` — without the env flag all three probes self-skip, so a
committed copy can never hang `pnpm run test` (verified: 607 ms, 3 skipped).
Same flag runs `probe-a-trace.test.ts` / `probe-b-args.test.ts` (each writes
its `.log` next to itself).

## 3. Fix options, ranked by size (rule IDs they must not break)

1. **One line** — `boss-materialisation.ts:444`: `const slot = idx(hero);`
   (+ import `idx` from `@/core/ecs`). Mirrors `spawn-drain.ts:513-514`.
   Must keep: R-16.7 (handle packing — unchanged, just unwrapped), R-11.14
   (the row still counts one enemy), R-16.5 (gen-0 handles behave identically
   to today, so all golden replays/tapes are byte-stable; only gen ≥ 1 ticks
   change — which today are broken anyway).
2. **~5 lines** — fix the lookup: `bossEncountersFor` should read the bound
   entries by index (e.g. iterate `store` entries / add `peekByIndex`) rather
   than casting a bare index to a handle. Alternatively make `peek` fall
   back to an index-only match. Must keep: R-12.1, determinism R-16.5 (the
   fold walks `slots()` + `get()`, untouched), and the R-16.7 stale-handle
   guarantee in the handle-based callers (`take`/`remove` stay correct).
3. **Medium (class fix)** — add a validity guard in `SoAStore.set/setField`:
   an index outside `[0, entityCount + slack)` is a programming error, not a
   store write — turn this defect class into a loud failure instead of a
   poisoned store. Hot-path cost is one integer compare; must keep
   R-13 performance rules and R-16.4 (no order change).

Rules that must not break under any option: R-11.14 (population cap — the
cap check itself reads `enemiesAlive`, see §4), R-1.16 (min-run guard —
untouched), R-7.8 (player death — untouched), R-16.5 (deterministic hash —
the fold's inputs change only for the currently-broken path).

## 4. Does this touch gameplay beyond this test path / escalation 8?

- **Real player:** yes. Any real Classic run that reaches the region-2
  `wave_gate` clock expiry is in this state by construction (thousands of
  kills ⇒ recycled slots ⇒ gen ≥ 1). Each tick takes minutes, a new ghost
  boss materialises every tick, and the store is permanently poisoned — the
  game is effectively frozen at the gate door. Not test-path-only.
- **Escalation 8 (S1-F3, adjudication Fix-8 / "S1-F3 disposition"):**
  the recorded escalation premise — "`bossToStart` will never return the def
  again (`encounterLiveFor` → true forever)" — is measured FALSE on any live
  handle: Bug B makes `encounterLiveFor` **false forever** in GATE_ENCOUNTER,
  and step 2 re-starts the encounter every tick instead. Therefore a step-2
  deferral as option (a) is necessary-but-insufficient: its own gate is
  `enemiesAlive ≥ MAX_ENEMIES_ALIVE` (`spawn-drain.ts:419-423` generator
  loop), and once Bug A has poisoned the store, that count is the same
  ~2–8 billion-iteration sweep. **The stuck condition blocks the step-2
  deferral check itself** — Bug A must be fixed for any deferral design to
  be implementable at all.

## 5. Disagreement with the dispatched suspects

- `spawn-director.ts:305` while-loop: **exonerated.** Every path either
  increments `requests.count` or breaks (guard / empty draw / placement);
  bound is `SPAWN_MAX_SPAWNS_PER_TICK = 20`. Never involved — the hang is
  downstream of the drain, in the SoA stores and the Targeting rebuild.
- `boss-materialisation.ts` "skip and retry": the *anchor-selection* loop
  inside `bossSpawnAnchorFor` is bounded and innocent. The real "retry" is
  Bug B above, and the hang itself is Bug A's SoA watermark. The dispatch
  named the file right; the named line/mechanism was not the cause.
- The dispatch's "which counter/flag is stuck" question: it is not a flag —
  it is the `highWater` store watermark, monotonically stuck once poisoned,
  driving an index sweep that no state can shorten.
