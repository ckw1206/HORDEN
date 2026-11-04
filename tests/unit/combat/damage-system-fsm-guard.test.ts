/**
 * `tests/unit/combat/damage-system-fsm-guard.test.ts` — F-7(b), the symmetric
 * guard on the boss-bridge write (`M7.5-fix-a`).
 *
 * **The defect.** `DamageSystem` writes the target's `Health` row under
 * `record !== undefined` (damage-system.ts `:202`), but — before this change —
 * called `recordBossDamage(encounter, instance)` on `encounter !== undefined`
 * **alone** (`:207`). An instance aimed at a bound encounter whose `Health` row
 * was gone could therefore move `encounter.fsm.health` with no damage applied to
 * any row: the two halves of "the FSM's HP and the health row move by the same
 * amount" became unconditional and conditional, in opposite directions.
 *
 * **The reachability claim, stated plainly (it was assessed, not assumed).** The
 * previous worker judged the defect production-**unreachable**, and this author
 * agrees: with materialisation in the tree, a live gate boss that occupies an
 * `Enemy` slot also occupies a `Health` row, and the boss's own death path runs
 * through the row — the encounter cannot stay ACTIVE while its row is absent
 * long enough for a queued instance to arrive (the row's `R-7.6` DYING window is
 * where death resolution lives, and there the record is still present). The
 * guard lands anyway because it costs one condition, closes the asymmetry the
 * line-accurate reading found, and — per `AGENTS.md` §6 — pinning an unreachable
 * state with an unguarded write is a latent defect, not a non-defect.
 *
 * **Both directions, as a guard test must be written** (`AGENTS.md` §6): a test
 * that survives both hypotheses (guarded / unguarded) would be worth nothing,
 * and the second test is deliberately NOT "today's behaviour" — it asserts the
 * symmetric-amount invariant the guard exists to PROTECT, so a fix that simply
 * silenced the bridge would fail it. Direction 1 asserts the guard bites:
 * with the row gone, `fsm.health` must not move by one point. Direction 2
 * asserts the live path: with the row present, FSM and row move by the same
 * amount, exactly as `R-12.2`'s bridge contract requires.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import type { EntityHandle } from "@/core/ecs";
import { createDamageInstance, type DamageInstance } from "@/sim/combat/damage-instance";
import { bossEncountersFor, bossStoreFor } from "@/sim/boss";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

const TAPE = { at: frame };

/** A live Classic sim (the same fixture basis as `boss-damage-bridge.test.ts`). */
function liveSim(seed = 0xc1a5_51c0): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** Region 2's gate, started and materialised by `BossStartSystem@250`. */
function atRegion2Gate(h: SimHarness): void {
  const stage = h.sim.world.stage;
  stage.regionIndex = 2;
  stage.regionId = "region_verdant_deep" as never;
  stage.state = "GATE_ENCOUNTER";
  h.step(1, TAPE);
  // Past `BOSS_INTRO_S = 3.0 s`, so the FSM is ACTIVE and `R-8.11`'s lock is not
  // what explains a frozen FSM.
  h.step(200, TAPE);
  expect(bossFsm(h).state).toBe("ACTIVE");
}

function bossFsm(h: SimHarness) {
  const encounters = bossEncountersFor(h.sim.world);
  expect(encounters.length, "the gate must have started exactly one encounter").toBe(1);
  return encounters[0]!.fsm;
}

function bossHandle(h: SimHarness): EntityHandle {
  const store = bossStoreFor(h.sim.world);
  let found: EntityHandle | undefined;
  for (const index of store.slots()) {
    const handle = index as EntityHandle;
    if (store.peek(handle) !== undefined) {
      expect(found, "exactly one boss occupies a slot").toBeUndefined();
      found = handle;
    }
  }
  return found!;
}

/** The ordinary hostile-attack instance shape, from `boss-damage-bridge.test.ts`. */
function queueDamage(
  h: SimHarness,
  source: EntityHandle,
  target: EntityHandle,
  damage: number,
): void {
  const instance: DamageInstance = createDamageInstance();
  instance.sourceHandle = source;
  instance.targetHandle = target;
  instance.abilityId = null;
  instance.element = "Physical";
  instance.tick = h.sim.world.tick;
  instance.baseDamage = damage;
  instance.pctPool = 1;
  instance.defenderDR = 0;
  instance.defenderResistance = 0;
  instance.critEligible = false;
  instance.bypassShield = false;
  instance.ignoresAttackerPools = false;
  instance.friendlyFire = false;
  h.sim.world.queues.damage.enqueue(instance);
  h.step(1, TAPE);
}

describe("F-7(b) — the FSM write is gated the same way the row write is (R-12.2)", () => {
  it("direction 1 — a bound encounter with NO Health row: fsm.health must not move", () => {
    // The defect's direction, and the discriminating one: before the guard this
    // assertion failed (the FSM advanced off an instance that hit no row), and
    // after the mutation study it is the assertion that proves the guard applied.
    const h = liveSim();
    atRegion2Gate(h);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    const fsmBefore = bossFsm(h).health;
    expect(
      healthStoreFor(h.sim.world).peek(boss),
      "the materialised boss starts with a Health row",
    ).toBeDefined();

    // The precondition F-7(b) describes: encounter bound, row gone.
    healthStoreFor(h.sim.world).remove(boss);
    expect(healthStoreFor(h.sim.world).peek(boss)).toBeUndefined();

    queueDamage(h, player, boss, 250);

    // No row was damaged ⇒ nothing may have been damaged.
    expect(bossFsm(h).health, "fsm.health advanced off an instance that damaged no row").toBe(
      fsmBefore,
    );
  });

  it("direction 2 — with the Health row present: FSM and row move by the SAME amount", () => {
    // The other direction, and deliberately not a pin of today's behaviour: this
    // asserts the invariant the guard exists to protect (both writes land, equally),
    // so a change that merely silenced `recordBossDamage` would fail here.
    const h = liveSim();
    atRegion2Gate(h);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    const rowBefore = healthStoreFor(h.sim.world).peek(boss)!.health;
    const fsmBefore = bossFsm(h).health;
    expect(fsmBefore).toBeGreaterThan(0);

    queueDamage(h, player, boss, 250);

    const rowDelta = rowBefore - healthStoreFor(h.sim.world).peek(boss)!.health;
    const fsmDelta = fsmBefore - bossFsm(h).health;
    expect(rowDelta, "the row must take the damage").toBeGreaterThan(0);
    expect(fsmDelta).toBeCloseTo(rowDelta, 9);
  });
});
