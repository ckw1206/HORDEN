/**
 * Minimal reproduction of the gate-tick hang — < 2 minutes, no tape replay.
 *
 * Mechanism being proved (measured here):
 *   (A) `materialiseBossEntity` writes `Enemy`/`Transform` rows at the RAW
 *       PACKED HANDLE (`idx + gen*2**32`) instead of `idx(handle)`
 *       (boss-materialisation.ts:444, versus the correct spawn-drain.ts:513-514
 *       `const slot = idx(handle)`). `SoAStore.set` stamps
 *       `highWater = handle + 1 ≈ 4.3e9` (stores.ts:46-53), and every per-tick
 *       sweep is `for (index = 0; index < this.highWater; index += 1)`
 *       (stores.ts:144 slots() / :158 forEachRow) — billions of empty-slot
 *       checks per tick. `rebuildSpatialHash` (collision-system.ts:58, called
 *       from TargetingSystem targeting-system.ts:76) is the timed sweep here;
 *       `enemiesAlive` (spawn-drain.ts:419-423 generator loop) is its per-tick
 *       twin in SpawnSystem.
 *   (B) `bossEncountersFor` peeks with a BARE slot index cast to EntityHandle
 *       (boss-system.ts:277-279), while `BossStore.peek` compares the FULL
 *       handle including generation (boss-store.ts:129-133) — so with any
 *       gen ≥ 1 handle the bound encounter is invisible to every caller,
 *       `encounterLiveFor` is false forever, and step 2 re-starts the
 *       encounter EVERY tick of GATE_ENCOUNTER (the "skip and retry" path;
 *       trace-b logged a new T-PLACE on each of ticks 19893–19895).
 *
 * The ONE-LINE TOGGLE: `IDX_FIX` applies the candidate fix (`idx(i)` before
 * every row write) inside this test's own store wrappers. Measured pre-fix:
 * the timed sweep dropped from ~31,125 ms to ~0.0 ms, and the encounter stayed
 * invisible — proving Bug B independent of the write side. Both bugs were then
 * fixed in `src` (M7.5 gate fix, `docs/evidence/M7.5/GATE-HANG-FIX.md`).
 *
 * **POST-FIX STATUS (measured on the fixed src):** this repro calls `src`, so
 * it now runs the FIXED path in BOTH toggle states — `idx()` on an
 * already-unpacked index is the identity, the toggle is inert, and the
 * raw-handle write it once toggled back into no longer exists in `src`.
 * Measured: `IDX_FIX=false` → sweep 0.1 ms, `bossEncountersFor` length 1;
 * `IDX_FIX=true` → sweep 0.0 ms, length 1. The expectations below are the
 * FIXED ones (fast sweep, visible encounter); the 31,021 ms / 0-visible
 * figures above are the historical pre-fix record (base `3587df1`), kept as
 * the record and deliberately NOT resurrected — reproducing the poison sweep
 * today would mean inlining the buggy write here (new synthetic diagnostics),
 * which this file does not do. It stands as a sentinel: if either fix
 * regresses, the sweep blows up or the encounter disappears, and this fails.
 * Never commit — scratch diagnostics.
 */
import { it, expect } from "vitest";
import { makeSim, type SimHarness } from "../../tests/harness/make-sim";
import { createFixtureSpec } from "../../tests/harness/content-fixture";
import { materialiseBossEntity } from "@/sim/spawn/boss-materialisation";
import { startBossEncounter, bossEncountersFor } from "@/sim/boss";
import { rebuildSpatialHash } from "@/sim/systems/collision-system";
import { BOSS_DEFS } from "@/content/bosses";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { idx } from "@/core/ecs";
import type { Sim } from "@/sim/bootstrap";

/** TOGGLE — flip to true to apply the candidate idx() fix to the row writes. */
const IDX_FIX = false;

const GATE_REGION = "region_verdant_deep"; // kind "wave_gate" — the region-2 map

// Committed as the minimal repro; vitest collects scratch/**, so this runs
// ONLY with HANG_PROBE=1. Without it the suite skips — the bug-side run
// allocates multi-GB store columns and takes ~31 s.
const RUN_PROBE = process.env.HANG_PROBE === "1";

(RUN_PROBE ? it : it.skip)(
  `repro gate-hang (IDX_FIX=${IDX_FIX})`,
  () => {
    const h: SimHarness = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0x0f0f_0f0f,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    const world = h.sim.world;
    h.step(1);

    // Recycle a slot so the next handle carries generation >= 1 — what any long
    // run has by its first gate tick (thousands of kills have pushed freed slots
    // onto the free-list; entity.ts free() bumps generations, alloc() pops them).
    // Unit worlds never recycle: gen stays 0, packed == index, and every symptom
    // hides — which is why no unit test ever caught this.
    const spare = world.handles.alloc();
    const spareIdx = idx(spare);
    world.handles.free(spare);
    const bossHandle = world.handles.alloc();
    expect(idx(bossHandle)).toBe(spareIdx); // same slot, recycled
    expect(bossHandle).toBeGreaterThan(1e9); // packed with generation >= 1

    // Wrap the stores materialise writes through, applying idx() only when the
    // toggle is on. Toggle off = the shipped code path, byte for byte.
    const enemyStore = world.stores.byName.get("Enemy") as {
      set(index: number, row: object): void;
    };
    const transformStore = world.stores.byName.get("Transform") as {
      place(index: number, p: { x: number; z: number }, rotY: number): void;
    };
    if (IDX_FIX) {
      const origSet = enemyStore.set.bind(enemyStore);
      enemyStore.set = (i: number, row: object) => origSet(idx(i), row);
      const origPlace = transformStore.place.bind(transformStore);
      transformStore.place = (i: number, p: { x: number; z: number }, r: number) =>
        origPlace(idx(i), p, r);
    }

    // BossStartSystem steps 2 + 3, called directly (the gate-tick shape).
    const def = BOSS_DEFS.find((d) => !d.isFinal)!;
    const region = requireRegion(GATE_REGION);
    const encounter = startBossEncounter(world, def, 1, 1, bossHandle);
    materialiseBossEntity(world, bossHandle, def, encounter, region, 0, 0);
    void encounter;

    // --- Measurement (B): is the bound encounter visible to the systems? ---
    const visible = bossEncountersFor(world);
    console.log(`[repro] bossEncountersFor length = ${visible.length}`);

    // --- Measurement (A): cost of ONE per-tick sweep. ---
    const t0 = performance.now();
    rebuildSpatialHash(h.sim as unknown as Sim);
    const dt = performance.now() - t0;
    console.log(`[repro] one rebuildSpatialHash sweep = ${dt.toFixed(1)} ms`);

    // Measured findings, historical and current (both verified by flipping the
    // toggle, pre-fix and post-fix):
    //  - PRE-FIX (base 3587df1): sweep ~31,021 ms on the raw-handle write vs
    //    ~0.0 ms with the write-side idx(); `bossEncountersFor` stayed 0 in BOTH
    //    toggle states until the `BossStore.entryAt` lookup fix landed.
    //  - POST-FIX (now): the fixed src takes the fast path in both toggle states
    //    and the bound gen >= 1 encounter is visible — measured 0.1 ms / 1 with
    //    IDX_FIX=false and 0.0 ms / 1 with IDX_FIX=true (the toggle is inert:
    //    idx() on an already-unpacked index is the identity).
    expect(visible.length, "the gen >= 1 encounter must be visible (Bug B fixed)").toBe(1);
    expect(dt, `one sweep must be millisecond-order, measured ${dt.toFixed(2)} ms`).toBeLessThan(1);
  },
  180_000,
);
