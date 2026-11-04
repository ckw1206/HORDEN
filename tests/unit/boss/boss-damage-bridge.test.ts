/**
 * `R-12.1` / `R-12.2` / `R-12.10` / `R-8.11` — **the boss damage bridge**:
 * damage that lands on a boss's `Health` row must reach `encounter.fsm.health`,
 * so `R-12.2`'s "HP ≤ 0 enters DEAD" is reachable and `stage-system`'s
 * `gateBossDefeated` — the function that opens the gate — can return true.
 *
 * **The defect this file exists to catch.** Before the bridge, `fsm.health` had
 * three readers in `src/sim/` and **no writer**: `boss-system.ts:431`,
 * `boss-store.ts:236` and `stage-system.ts:357` all read it, and `DamageSystem`
 * had zero boss awareness. Measured on a real run, the boss's `Health` row drained
 * `6844.375 → 2500.375` over 24,000 ticks while `fsm.health` stayed frozen at
 * `6844.375000000001`, so `gateBossDefeated` was permanently false.
 *
 * **Both directions, and why both are here.**
 * 1. **Direction 1 — the boss's damage reaches the FSM.** A live Classic sim is
 *    driven to region 2's gate, the encounter is started, real damage instances
 *    are enqueued against the boss handle, and the FSM's health is read before and
 *    after. This asserts the bridge exists *and moves a number*.
 * 2. **Direction 2 — a non-boss's damage is unchanged.** The same shape of
 *    instance is enqueued against a NON-boss handle in the same world, and the
 *    health row's movement is asserted to be exactly the instance's damage. Without
 *    this, a bridge that clamped everything — or that wrote the boss profile onto
 *    every target — would pass direction 1 and silently break every other entity.
 *
 * **The `R-12.10` / `R-8.11` distinction is asserted, not conflated.**
 * `damageCapPerHit = 0` is **uncapped** (`01` line 316), so a boss with the
 * shipped cap still takes full damage; the damage lock is the `R-12.5` i-frame
 * path, and a locked instance deals no damage *and* applies no status (`R-8.11`).
 * Both cases are measured against a live sim, not against the pure helpers — the
 * helper-level contract is already covered by `boss-damage-rules.test.ts`.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import type { EntityHandle } from "@/core/ecs";
import { createDamageInstance, type DamageInstance } from "@/sim/combat/damage-instance";
import {
  applyBossDamagePolicy,
  bossEncountersFor,
  bossStoreFor,
  recordBossDamage,
  type BossFsmState,
} from "@/sim/boss";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

const TAPE = { at: frame };

/** A live Classic sim at the run's real entry state. */
function liveSim(seed = 0xc1a5_51c0): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/**
 * Put the machine in region 2's gate state, the way `stage-system` does: region 2
 * is `wave_gate`, so `REGION_COMPLETE`'s exit is `GATE_ENCOUNTER` (`07` §8.1).
 * Then step once so `BossStartSystem@250` starts and materialises the encounter.
 */
function atRegion2Gate(h: SimHarness): void {
  const stage = h.sim.world.stage;
  stage.regionIndex = 2;
  stage.regionId = "region_verdant_deep" as never;
  stage.state = "GATE_ENCOUNTER";
  h.step(1, TAPE);
}

/** The single live boss encounter's FSM, for the acceptance observables. */
function bossFsm(h: SimHarness) {
  const encounters = bossEncountersFor(h.sim.world);
  expect(encounters.length, "the gate must have started exactly one encounter").toBe(1);
  return encounters[0]!.fsm;
}

/** The boss's bound entity handle, resolved from the store the fold reads. */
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
  expect(found, "the boss must occupy a handle").toBeDefined();
  return found!;
}

/**
 * Enqueue one damage instance against `target` and step the sim once, so
 * `DamageSystem@1000` drains it. The instance is an ordinary hostile attack: not a
 * hazard, not friendly, not shield-bypassing — exactly the shape a player's
 * projectile produces.
 */
function dealDamage(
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

/**
 * Drive the boss to `ACTIVE`, which is the only state `R-12.10` lets damage land
 * in (`DORMANT`/`INTRO` are `R-8.11` locked states, `boss-fsm.ts`'s
 * `isInvulnerable`). `BOSS_INTRO_S = 3.0` s is 180 ticks; the sim is stepped past
 * it with the same zero tape.
 */
function toActive(h: SimHarness): void {
  h.step(200, TAPE);
  expect(bossFsm(h).state, "the boss must be ACTIVE for R-12.10 damage").toBe("ACTIVE");
}

describe("M7.5 — the boss bridge: fsm.health is WRITTEN (R-12.1, R-12.2)", () => {
  it("R-12.2: a landed hit MOVES fsm.health off its spawn value", () => {
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const fsm = bossFsm(h);
    const before = fsm.health;
    // The spawn health is `R-12.11`'s scaled `maxHealth`, and this file must not
    // pin its value: the number is the scaling path's, and hard-coding the
    // evidence doc's `6844.375` would be tuning the test to one difficulty's `D`.
    // What is asserted is the invariant the bridge depends on — the boss starts
    // full, so any decrease below is the bridge's write and nothing else.
    expect(before, "the boss starts at R-12.11's scaled max HP").toBe(fsm.maxHealth);
    expect(before).toBeGreaterThan(0);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    dealDamage(h, player, boss, 100);

    const after = bossFsm(h).health;
    // The acceptance observable, verbatim: it must MOVE. Not "be lower by an
    // amount we derived" — the pipeline's own arithmetic (DR clamp, resistance
    // clamp, the R-6.13 window) decides the exact value, and this file must not
    // re-derive it, or the test would be a second implementation of R-6.13.
    expect(after, "fsm.health must move when the boss is damaged").not.toBe(before);
    expect(after, "damage must reduce health, never raise it").toBeLessThan(before);
  });

  it("R-12.2: fsm.health falls monotonically across repeated hits", () => {
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    const readings: number[] = [bossFsm(h).health];
    for (let i = 0; i < 5; i += 1) {
      dealDamage(h, player, boss, 100);
      readings.push(bossFsm(h).health);
    }

    // Strictly decreasing at every step — the observable `task-4` measured as
    // frozen (`6844.375` twelve times over 24,000 ticks).
    for (let i = 1; i < readings.length; i += 1) {
      expect(readings[i]!, `reading ${i} must be below reading ${i - 1}`).toBeLessThan(
        readings[i - 1]!,
      );
    }
    expect(readings[readings.length - 1]!).toBeLessThan(readings[0]!);
  });

  it("R-12.2: the FSM's health and the Health ROW move by the same amount", () => {
    // The row is what `applyDamageInstance` writes; the FSM is what
    // `gateBossDefeated` reads. A bridge that moved one and not the other by the
    // same `healthDamage` would be the split-brain defect this milestone is for.
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    const rowBefore = healthStoreFor(h.sim.world).peek(boss)!.health;
    const fsmBefore = bossFsm(h).health;

    dealDamage(h, player, boss, 250);

    const rowAfter = healthStoreFor(h.sim.world).peek(boss)!.health;
    const fsmAfter = bossFsm(h).health;
    expect(rowAfter).toBeLessThan(rowBefore);
    // Equal to within float noise: both subtract the SAME `instance.healthDamage`,
    // so any difference would mean one of them computed its own value.
    expect(fsmBefore - fsmAfter).toBeCloseTo(rowBefore - rowAfter, 9);
  });

  it("R-12.2 / R-12.1: a lethal hit leaves health at 0, not negative (R-7.1)", () => {
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    // Far above the boss's whole health pool: `R-6.7`'s floor and the pipeline's
    // arithmetic cannot produce a negative, and `R-7.1` requires `≥ 0`.
    dealDamage(h, player, boss, 1_000_000);

    expect(bossFsm(h).health).toBe(0);
    expect(bossFsm(h).health).toBeGreaterThanOrEqual(0);
  });

  it("R-12.2: health ≤ 0 is reachable, so GATE_ENCOUNTER can be left", () => {
    // The acceptance's second observable, at the level the bridge owns: the FSM
    // reaches a state `gateBossDefeated`'s own predicate accepts. Stated as the
    // predicate's text, so this test and `stage-system.ts:357` cannot drift.
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    const fsm = bossFsm(h);
    expect(fsm.health <= 0 || fsm.state === "DEAD", "not defeated before the hit").toBe(false);

    dealDamage(h, player, boss, 1_000_000);
    expect(fsm.health <= 0 || fsm.state === "DEAD", "gateBossDefeated's predicate").toBe(true);
  });
});

describe("M7.5 — the R-12.10 cap and the R-8.11 lock, against a live boss", () => {
  it("R-12.10: damageCapPerHit = 0 is UNCAPPED — a hit lands in full (01:316)", () => {
    // The shipped bosses declare `BOSS_DAMAGE_CAP_PER_HIT = 0`. A "cap of zero"
    // reading would make the boss invulnerable and freeze `fsm.health` — the
    // exact defect this file exists to catch, in its second costume. So the
    // assertion is that a 100-damage instance moves health by MORE than zero.
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const encounters = bossEncountersFor(h.sim.world);
    expect(encounters[0]!.def.damageCapPerHit, "the shipped cap is 0 = uncapped").toBe(0);

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    const before = bossFsm(h).health;
    dealDamage(h, player, boss, 100);
    const after = bossFsm(h).health;

    expect(before - after, "the hit lands").toBeGreaterThan(0);
    // **Exact, not `>= 1`.** The shipped cap is 0 (`uncapped`, asserted just
    // above) and the instance is un-resisted and crit-excluded, so `R-6.13`'s
    // output is `baseDamage` exactly. `>= 1` would accept a 100-damage hit that
    // landed for 1 — the same vacuity as the non-boss case below, in mirror.
    expect(before - after).toBeCloseTo(100, 9);
  });

  it("R-12.10 / R-6.13 `5c`: a NON-ZERO cap clamps what reaches the FSM, not just the instance", () => {
    // **F-7(a).** Every shipped boss declares `BOSS_DAMAGE_CAP_PER_HIT = 0`
    // (`guardian-rootbeast.ts:251`, `finalboss-rootheart.ts:227`), so every other
    // live-sim assertion in this file runs `5c` as a pass-through and the whole
    // point of the bridge — `cap → pipeline → FSM`, the chain that decides how
    // much HP the FSM actually loses — was measured only in its uncapped case.
    // The cap *value* is covered at the pure level (the `damageCapPerHit: 55`
    // case in the last describe block below); this covers the *chain*.
    //
    // The discriminating value is `30`, which cannot coincide with the unclamped
    // `1200`. `AGENTS.md` §6: an expected value that agrees with the buggy
    // hypothesis proves nothing.
    const CAP = 30;
    const INSTANCE_DAMAGE = 1200;

    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    // Rebind the live encounter with its OWN `def` copy carrying a non-zero cap.
    // `startBossEncounter` binds `def` by reference to the authored record
    // (`boss-system.ts:311`), so writing the cap onto the live encounter's `def`
    // would rewrite a module-level content record shared by every test in this
    // file — including the one that asserts the shipped cap is `0`. A copy bound
    // through the store's own `bind` (which overwrites the slot in place,
    // `boss-store.ts:110`) is the only way to get a non-zero cap into a live sim
    // without touching `src/**` or another test's content.
    const boss = bossHandle(h);
    const store = bossStoreFor(h.sim.world);
    const live = store.peek(boss);
    expect(live, "the gate started one live encounter").toBeDefined();
    expect(live!.def.damageCapPerHit, "as shipped the cap is uncapped").toBe(0);
    store.bind(boss, { ...live!, def: { ...live!.def, damageCapPerHit: CAP } });
    expect(store.peek(boss)!.def.damageCapPerHit, "the cap is live").toBe(CAP);

    const player = playerHandleOf(h.sim.world)!;
    const rowStore = healthStoreFor(h.sim.world);
    const fsmBefore = bossFsm(h).health;
    const rowBefore = rowStore.peek(boss)!.health;

    dealDamage(h, player, boss, INSTANCE_DAMAGE);

    const fsmAfter = bossFsm(h).health;
    const rowAfter = rowStore.peek(boss)!.health;
    // **The cap, exactly.** Not `<= INSTANCE_DAMAGE`, not "less than the uncapped
    // delta": `min(D5f, cap) × M` at `M = 1` is the cap, and the instance is
    // un-resisted, crit-excluded and shieldless, so nothing else can move it.
    expect(fsmBefore - fsmAfter, "the FSM loses the capped amount, not the instance's").toBeCloseTo(
      CAP,
      9,
    );
    expect(
      fsmBefore - fsmAfter,
      "the cap is not a second implementation of the delta",
    ).not.toBeCloseTo(INSTANCE_DAMAGE, 9);
    // The bridge's own invariant survives the clamp: the row and the FSM still
    // moved by the same amount, which is what `gateBossDefeated` reads.
    expect(rowBefore - rowAfter, "the Health row took the same clamp").toBeCloseTo(CAP, 9);
    expect(fsmBefore - fsmAfter, "row and FSM cannot disagree under the cap").toBeCloseTo(
      rowBefore - rowAfter,
      9,
    );
  });

  it("R-8.11 / R-12.5: a hit during the i-frame window does NOT move fsm.health", () => {
    // The lock is expressed through the phase i-frame path, NOT through a 0 cap.
    // `DORMANT`/`INTRO` are invulnerable states (`boss-fsm.ts`), so a hit landing
    // before the boss is ACTIVE must be discarded before step 1 — no damage, and
    // (R-7.5) no event. This is the negative direction for the bridge: a bridge
    // that wrote health unconditionally would pass every positive test above and
    // fail this one.
    const h = liveSim();
    atRegion2Gate(h);
    // One tick after the gate: the encounter exists but is in INTRO/DORMANT.
    expect(bossFsm(h).state).not.toBe("ACTIVE");

    const boss = bossHandle(h);
    const player = playerHandleOf(h.sim.world)!;
    const before = bossFsm(h).health;
    dealDamage(h, player, boss, 100);

    expect(bossFsm(h).health, "a locked instance deals no damage (R-8.11)").toBe(before);
  });
});

describe("M7.5 — direction 2: NON-boss damage is unchanged by the bridge", () => {
  it("a non-boss entity's health row moves by exactly the instance damage", () => {
    // The no-regression direction. The boss bridge reads the encounter store and
    // must be a no-op for every other target; this measures a real non-boss
    // entity's health row against the same shape of instance on the same tick
    // path. The player is a non-boss `Health` row the sim always has.
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const player = playerHandleOf(h.sim.world)!;
    const store = healthStoreFor(h.sim.world);
    const record = store.peek(player);
    expect(record, "the player has a Health row").toBeDefined();

    // A hostile hit on the player, from the boss handle as the source.
    const boss = bossHandle(h);
    const before = record!.health;
    const instance: DamageInstance = createDamageInstance();
    instance.sourceHandle = boss;
    instance.targetHandle = player;
    instance.abilityId = null;
    instance.element = "Physical";
    instance.tick = h.sim.world.tick;
    instance.baseDamage = 50;
    instance.pctPool = 1;
    instance.defenderDR = 0;
    instance.defenderResistance = 0;
    instance.critEligible = false;
    instance.shield = 0;
    h.sim.world.queues.damage.enqueue(instance);
    h.step(1, TAPE);

    const after = store.peek(player)!.health;
    // **The exact delta, not a range.** A `>=1` / `<=50` window accepts *any*
    // non-zero damage, so leaking the boss profile onto this target — a 5-unit
    // cap — passed it while landing 5 for a 50-damage hit, a 10× under-damage on
    // every non-boss in the game. `AGENTS.md` §6: a test whose result is the same
    // under both hypotheses is not evidence.
    //
    // The value is derivable from the rulebook rather than recomputed here: the
    // instance is uncapped, un-resisted (`defenderDR`/`defenderResistance` pinned
    // to 0 above), shieldless, crit-excluded and `pctPool = 1`, so `R-6.13`'s
    // output is `baseDamage` exactly — and `5c`'s cap is 0 (uncapped) and `5b`'s
    // amplifiers have no stacks here, so neither can move it.
    expect(before - after, "the non-boss takes exactly the instance's damage").toBeCloseTo(50, 9);
  });

  it("the bridge does not touch the boss FSM when a non-boss is damaged", () => {
    // The other half of direction 2: damaging a non-boss must not move the boss's
    // FSM health. A bridge that wrote on every instance, regardless of target,
    // would move it.
    const h = liveSim();
    atRegion2Gate(h);
    toActive(h);

    const player = playerHandleOf(h.sim.world)!;
    const boss = bossHandle(h);
    const fsmBefore = bossFsm(h).health;

    const instance: DamageInstance = createDamageInstance();
    instance.sourceHandle = boss;
    instance.targetHandle = player;
    instance.abilityId = null;
    instance.element = "Physical";
    instance.tick = h.sim.world.tick;
    instance.baseDamage = 50;
    instance.pctPool = 1;
    instance.critEligible = false;
    h.sim.world.queues.damage.enqueue(instance);
    h.step(1, TAPE);

    expect(bossFsm(h).health, "the boss FSM is untouched by a non-boss hit").toBe(fsmBefore);
  });

  it("a world with no live boss still damages ordinary entities normally", () => {
    // The negative direction for the bridge's *lookup*: the encounter store is
    // empty before any gate, and every instance must flow through the unchanged
    // path. A bridge that required an encounter — or that threw on its absence —
    // would break every run before region 2.
    const h = liveSim();
    expect(bossEncountersFor(h.sim.world).length, "no boss before the gate").toBe(0);

    const player = playerHandleOf(h.sim.world)!;
    const store = healthStoreFor(h.sim.world);
    const before = store.peek(player)!.health;

    const instance: DamageInstance = createDamageInstance();
    instance.sourceHandle = 1 as EntityHandle;
    instance.targetHandle = player;
    instance.abilityId = null;
    instance.element = "Physical";
    instance.tick = h.sim.world.tick;
    instance.baseDamage = 25;
    instance.pctPool = 1;
    instance.critEligible = false;
    h.sim.world.queues.damage.enqueue(instance);
    h.step(1, TAPE);

    expect(store.peek(player)!.health).toBeLessThan(before);
  });
});

/**
 * The bridge's own contract, at the unit level. The suites above measure it
 * through a live sim; these pin the two branches so a refactor cannot quietly
 * merge the `R-12.10` cap path with the `R-8.11` lock path — the conflation
 * `boss-damage-rules.ts`'s header forbids.
 */
describe("M7.5 — the bridge's two branches are distinct (R-12.10 vs R-8.11)", () => {
  /** A minimal FSM: only the members the bridge reads. */
  function bareFsm(state: BossFsmState["state"], health: number): BossFsmState {
    return {
      state,
      health,
      maxHealth: 100,
      phaseIndex: 1,
      stateTicksLeft: 0,
      deathTicksLeft: 0,
      enraged: false,
      movePhase: "none",
      moveTicksLeft: 0,
      moveTicksTotal: 0,
      currentMoveId: null,
      moveCooldowns: [],
      selectedMoves: [],
      telegraphEmitted: false,
    };
  }

  /** A minimal instance: only the members the bridge reads and writes. */
  function bareInstance() {
    return {
      damageCapPerHit: 0,
      shockStacks: 0,
      vulnStacks: 0,
      applied: false,
      finalDamage: 0,
      healthDamage: 0,
    };
  }

  it("R-8.11: a locked instance is discarded and its cap/stacks are left ALONE", () => {
    // The lock is not a cap: the instance is dropped before step 1, so nothing
    // about its damage inputs may be rewritten on the way out.
    const instance = bareInstance();
    instance.damageCapPerHit = 7;
    instance.shockStacks = 3;
    const locked = applyBossDamagePolicy(
      { fsm: bareFsm("PHASE_TRANSITION", 100), def: { damageCapPerHit: 7 } },
      instance,
      3,
      0,
    );

    expect(locked).toBe(true);
    expect(instance.applied).toBe(true);
    expect(instance.finalDamage).toBe(0);
    expect(instance.healthDamage).toBe(0);
    expect(instance.damageCapPerHit, "the cap is not rewritten on a locked instance").toBe(7);
    expect(instance.shockStacks).toBe(3);
  });

  it("R-12.10: an ACTIVE boss gets the cap verbatim and the halved stacks", () => {
    const instance = bareInstance();
    const locked = applyBossDamagePolicy(
      { fsm: bareFsm("ACTIVE", 100), def: { damageCapPerHit: 55 } },
      instance,
      4,
      4,
    );

    expect(locked).toBe(false);
    expect(instance.damageCapPerHit).toBe(55);
    expect(instance.shockStacks, "R-12.10 halves to 2").toBe(2);
    expect(instance.vulnStacks).toBe(2);
    expect(instance.applied, "the pipeline still has to run it").toBe(false);
  });

  it("R-12.10: a 0 cap stays 0 and is NOT a lock (01:316)", () => {
    const instance = bareInstance();
    const locked = applyBossDamagePolicy(
      { fsm: bareFsm("ACTIVE", 100), def: { damageCapPerHit: 0 } },
      instance,
      0,
      0,
    );

    expect(locked).toBe(false);
    expect(instance.damageCapPerHit).toBe(0);
    expect(instance.applied).toBe(false);
  });

  it("R-12.2/R-7.1: recordBossDamage floors at 0 and never yields a negative", () => {
    const fsm = bareFsm("ACTIVE", 10);
    const health = recordBossDamage(
      { fsm, def: { damageCapPerHit: 0 } },
      { ...bareInstance(), healthDamage: 999 },
    );
    expect(health).toBe(0);
    expect(fsm.health).toBe(0);
  });

  it("R-12.2: recordBossDamage subtracts exactly the instance's healthDamage", () => {
    const fsm = bareFsm("ACTIVE", 1000);
    const health = recordBossDamage(
      { fsm, def: { damageCapPerHit: 0 } },
      { ...bareInstance(), healthDamage: 37.5 },
    );
    expect(health).toBe(962.5);
  });
});
