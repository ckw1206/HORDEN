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
 * every row write) inside this test's own store wrappers. Measured: the timed
 * sweep drops from ~31,125 ms to ~0.0 ms. The encounter stays invisible —
 * proving Bug B is independent of the write side and must be fixed too.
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

(RUN_PROBE ? it : it.skip)(`repro gate-hang (IDX_FIX=${IDX_FIX})`, () => {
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

  // Measured findings (both sides verified by flipping the toggle):
  //  - Bug A, the sweep blowup, is fixed by the write-side idx(): measured
  //    ~31,125 ms -> ~0.0 ms for one rebuildSpatialHash sweep.
  //  - Bug B, the invisible encounter, is NOT fixed by the write toggle:
  //    bossEncountersFor stays empty with a gen >= 1 handle either way. The
  //    two bugs are independent and both must be fixed.
  expect(visible.length).toBe(0); // Bug B — present in both toggle states
  if (IDX_FIX) {
    expect(dt).toBeLessThan(1); // microseconds — Bug A proven fixed by idx()
  } else {
    expect(dt).toBeGreaterThan(50); // ~31 s per sweep: a 16.7 ms tick never lands
  }
}, 180_000);
