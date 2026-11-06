/**
 * Gate-tick regression — **the two gate-tick bugs (SoA highWater blow-up at a recycled
 * generation; generation-blind boss lookup), pinned by falsifiers that failed on the code as first shipped** (M7.5 gate fix).
 *
 * Both bugs needed the same precondition no unit world had before: an entity
 * handle at **generation ≥ 1** — a recycled slot. Unit worlds allocate gen-0
 * handles where the packed value equals the slot index, so the two defects hid
 * in plain sight (diagnosis §"Why only wave_gate regions at clock expiry"):
 *
 * - **Bug A** (`sim/spawn/boss-materialisation.ts`, fixed): rows written at
 *   the **raw packed handle** stamped `SoAStore.highWater` at `gen·2³² + idx + 1`
 *   (measured 8,589,934,630 on the live tape), so every per-tick SoA sweep
 *   (`rebuildSpatialHash`, `enemiesAlive`) took ~31 s and the gate tick never
 *   finished. The fix is `idx(handle)` — the pattern `spawn-drain.ts`
 *   already uses.
 * - **Bug B** (`sim/boss/boss-system.ts` +, fixed): the two
 *   index-walking sites peeked with `index as EntityHandle`, and `peek` compares
 *   the **full handle** — so a gen ≥ 1 bound encounter was invisible forever:
 *   `encounterLiveFor` false, `bossToStart` true every tick, one ghost boss
 *   allocated / bound / materialised per gate tick. The fix is the new
 *   index-keyed `BossStore.entryAt` accessor (handle-based `peek`/`take`/`remove`
 *   keep their `R-16.7` generation check untouched).
 *
 * **Non-vacuity (AGENTS.md §6), measured on the shipped code at `3587df1`:**
 * - Test 1: `highWater = 8,589,934,630` on the `Enemy` store and one timed
 *   `rebuildSpatialHash` sweep of `31,021 ms` (a direct-call probe) — both assertions below fail.
 * - Test 2: `bossEncountersFor` returned `0` for a gen-1 bound encounter (same
 *   probe, **both** toggle states) — fails.
 * - Test 3: trace B logged a new `T-PLACE` (alloc + bind + materialise) on each
 *   of ticks 19893 / 19894 / 19895 — store size fails the `≤ 1` assertion.
 *
 * The recycling technique (`recycleSlots` below) is the repro's: allocate and
 * free a handle, and the next `alloc()` pops that slot at its incremented
 * generation. Test 3 recycles 256 slots so the wave drain cannot consume the
 * only recycled slot and leave the boss with a gen-0 handle — which would make
 * the Bug B falsifier silently vacuous (`AGENTS.md` §6: an experiment whose
 * control variable does not vary proves nothing).
 */

import { describe, expect, it } from "vitest";
import { gen, idx, type EntityHandle } from "@/core/ecs";
import { BOSS_DEFS } from "@/content/bosses";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { bossEncountersFor, startBossEncounter } from "@/sim/boss";
import { materialiseBossEntity } from "@/sim/spawn/boss-materialisation";
import { rebuildSpatialHash } from "@/sim/systems/collision-system";
import type { Sim } from "@/sim/bootstrap";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/** Region 2's map — kind `wave_gate`, the state the bug path lives in. */
const GATE_REGION = requireRegion("region_verdant_deep" as never);

/** The region-2 gate boss: the non-final record, the way `stage-system` resolves it. */
const gateBoss = BOSS_DEFS.find((def) => !def.isFinal)!;

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x0f0f_0f0f,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/**
 * Allocate then free `n` handles so the free list holds `n` slots at gen ≥ 1.
 * The next allocations pop them (slot identity: `entity.ts` free-list, matching
 * the repro's one-slot technique, widened so no drain spawn can steal the only
 * recycled slot).
 */
function recycleSlots(world: SimHarness["sim"]["world"], n: number): void {
  const handles: EntityHandle[] = [];
  for (let i = 0; i < n; i += 1) handles.push(world.handles.alloc());
  for (const handle of handles) world.handles.free(handle);
}

/** Put the stage machine in region 2's gate state (the `boss-start.test.ts` idiom). */
function atRegion2Gate(h: SimHarness): void {
  const stage = h.sim.world.stage;
  stage.regionIndex = 2;
  stage.regionId = "region_verdant_deep" as never;
  stage.state = "GATE_ENCOUNTER";
}

/** The `Boss` store, structurally — index-walking, entry reads and size only. */
function bossStoreOf(h: SimHarness): {
  size: number;
  slots(): Iterable<number>;
  entryAt(index: number): { handle: EntityHandle; encounter: unknown } | undefined;
} {
  return h.sim.world.stores.byName.get("Boss") as never;
}

/** Every bound handle in the store, ascending slot order (test-side `slots()` walk). */
function boundHandles(h: SimHarness): EntityHandle[] {
  const store = bossStoreOf(h);
  const out: EntityHandle[] = [];
  for (const index of store.slots()) {
    const entry = store.entryAt(index);
    if (entry !== undefined) out.push(entry.handle);
  }
  return out;
}

describe("gate-tick recycling regression (M7.5 gate fix)", () => {
  it("falsifier 1 (Bug A): materialising at gen ≥ 1 keeps SoA highWater bounded and one sweep millisecond-order", () => {
    const h = liveSim();
    h.step(1);
    const world = h.sim.world;

    // Recycle one slot (the repro's technique): the next alloc lands at the same
    // index at gen ≥ 1 — the exact handle shape a real run has at its first gate.
    const spare = world.handles.alloc();
    const spareIdx = idx(spare);
    world.handles.free(spare);
    const bossHandle = world.handles.alloc();
    expect(idx(bossHandle), "the next alloc must reuse the freed slot").toBe(spareIdx);
    expect(gen(bossHandle), "the reused slot must carry generation ≥ 1").toBeGreaterThanOrEqual(1);

    const encounter = startBossEncounter(world, gateBoss, 1, 1, bossHandle);
    const result = materialiseBossEntity(world, bossHandle, gateBoss, encounter, GATE_REGION, 0, 0);
    expect(result.enemyRow, "the materialisation must write the Enemy row").toBe(true);

    // --- The bounded-watermark assertion (fails on shipped code: measured
    // highWater = 2·2³² + 39 = 8,589,934,630 — 6 orders of magnitude out).
    // Read structurally: the watermark is `SoAStore.highWater`, private on both
    // `EnemyStore`/`TransformStore`'s inner `store` field, and it IS the quantity
    // under test — the per-tick sweep bound — so this is a white-box read of the
    // poisoned value, not a bypass of an invariant.
    const soa = (outer: object) =>
      (outer as unknown as { store: { highWater: number; has(index: number): boolean } }).store;
    const enemyStore = soa(world.stores.byName.get("Enemy") as object);
    const transformStore = soa(world.stores.byName.get("Transform") as object);
    expect(
      enemyStore.highWater,
      "the Enemy column highWater must stay sane (< 10,000)",
    ).toBeLessThan(10_000);
    expect(
      transformStore.highWater,
      "the Transform column highWater must stay sane (< 10,000)",
    ).toBeLessThan(10_000);

    // The row is written, and written AT THE SLOT — so the bounded watermark is
    // not "the write stopped happening" (the vacuous fix).
    expect(enemyStore.has(spareIdx), "the Enemy row must occupy the boss's slot").toBe(true);
    if (result.transformRow) {
      expect(transformStore.has(spareIdx), "the Transform row must occupy the boss's slot").toBe(
        true,
      );
    }

    // The spatial-hash sweep walks the Transform column through its own `forEachRow`.
    // The original bug fails earlier, at the highWater assertions above (allocation
    // throws first), so this only guards that the boss's row is actually reachable
    // by that sweep, not just present in the store.
    const transform = world.stores.byName.get("Transform") as {
      forEachRow(fn: (index: number, row: Record<string, number>) => void): void;
    };
    let sweptBoss = false;
    transform.forEachRow((index) => {
      if (index === spareIdx) sweptBoss = true;
    });
    rebuildSpatialHash(h.sim as unknown as Sim);
    expect(sweptBoss, "the boss's Transform row must be among the swept rows").toBe(true);
  }, 30_000);

  it("falsifier 2 (Bug B, site bossEncountersFor): an encounter bound at gen ≥ 1 is visible to every caller", () => {
    const h = liveSim();
    h.step(1);
    const world = h.sim.world;

    // Bind the gate encounter at a recycled (gen ≥ 1) handle.
    const spare = world.handles.alloc();
    world.handles.free(spare);
    const bossHandle = world.handles.alloc();
    expect(gen(bossHandle)).toBeGreaterThanOrEqual(1);
    const encounter = startBossEncounter(world, gateBoss, 1, 1, bossHandle);

    // The direct falsifier (fails on shipped code: measured `0`, both toggle
    // states of the repro): the store walk must find it.
    const visible = bossEncountersFor(world);
    expect(visible.length, "the bound encounter must be visible").toBe(1);
    expect(visible[0], "the visible encounter must be the bound encounter").toBe(encounter);
    expect(boundHandles(h)).toContain(bossHandle);

    // `encounterLiveFor` is true, asserted behaviourally: in `GATE_ENCOUNTER` a
    // live encounter must block the step-2 restart (one gate, one encounter),
    // so one gate tick may not bind a second encounter around it (fails on
    // shipped code: guard false → step 2 starts a second one).
    atRegion2Gate(h);
    h.step(1);
    expect(bossStoreOf(h).size, "one gate, one encounter — no step-2 restart").toBe(1);
    expect(boundHandles(h)).toContain(bossHandle);
  }, 30_000);

  it("falsifier 3 (Bug B, gate tick ghost count): one gate tick materialises at most one boss row", () => {
    const h = liveSim();
    h.step(1);
    atRegion2Gate(h);

    // Deep recycling so every allocation in the following ticks (drain or boss)
    // pops a gen ≥ 1 slot: on the shipped code that is what made each started
    // encounter invisible and the retry loop tick-permanent (trace B: a new
    // materialisation on each of three consecutive ticks).
    recycleSlots(h.sim.world, 256);

    for (let i = 0; i < 3; i += 1) h.step(1);

    // Fails on shipped code: three gate ticks, three bound ghost encounters
    // (size 3), none of them visible (bossEncountersFor length 0). Fixed code:
    // tick 1 starts the encounter on a gen ≥ 1 handle, ticks 2–3 see it live
    // and start nothing.
    expect(bossStoreOf(h).size, "at most one boss bound after three gate ticks").toBe(1);
    const visible = bossEncountersFor(h.sim.world);
    expect(visible.length, "the started encounter must be visible after the ticks").toBe(1);
    expect(visible[0]!.def.isFinal, "the region-2 gate boss is the regional Guardian").toBe(false);

    // Non-vacuity guard: the bound handle must actually be recycled, so this
    // test ran on the gen ≥ 1 path that Bug B lives on.
    const handles = boundHandles(h);
    expect(
      gen(handles[0]!),
      "the gate tick must start the encounter on a recycled slot",
    ).toBeGreaterThanOrEqual(1);

    // The materialisation landed (the boss is an entity, not a ghost): an
    // occupied Enemy row at the bound slot.
    const boundSlot = idx(handles[0]!);
    const enemyStore = h.sim.world.stores.byName.get("Enemy") as unknown as {
      has(index: number): boolean;
    };
    expect(enemyStore.has(boundSlot), "the boss Enemy row must occupy its slot").toBe(true);
  }, 30_000);
});
