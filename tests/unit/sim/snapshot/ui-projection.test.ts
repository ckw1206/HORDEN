/**
 * `publishUiProjection` / `publishUiProjectionIfDue` (`02` §9.2) on real seeded
 * Classic runs: fixture content, the sanctioned `campaignTape` input seam, and a
 * state oracle read independently from the stores and the event stream — never
 * from the projection under test.
 *
 * Basis: seed 2 under `campaignTape` first gains XP at tick 545, takes its first
 * hit at 1309 and opens its first level-up screen at 1334 (measured; the test
 * locates each moment by watching state, so a different tick would still pass).
 *
 * Rules held: R-1.14 phase, R-1.15 `runTimeS`, R-7.1/R-7.3 health and shield,
 * R-9.5/R-9.6/R-9.7 level and XP, R-9.8 the level-up FSM, R-9.10 budgets,
 * R-5.15/R-5.17 ability cooldowns, R-12.3 boss phase, R-16.5 hash identity.
 */

import { describe, expect, it, vi } from "vitest";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { campaignTape } from "../../../harness/driving-tape";
import {
  UI_HEARTBEAT_TICKS,
  createUiProjection,
  publishUiProjection,
  publishUiProjectionIfDue,
} from "@/sim";
import { stateHash } from "@/sim/hash";
import { deliverLevelUpSelection, xpToNext } from "@/sim/progression";
import type { HealthStore } from "@/sim/combat";
import { BossStore, startBossEncounter } from "@/sim/boss";
import { BOSS_DEFS } from "@/content/bosses";
import { TICKS_PER_SECOND } from "@/core/time";
import type { InputFrame } from "@/core/input";
import type { UiProjection } from "@/core/contracts";

const SEED = 1;
const DEATH_SEED = 0xc1a5_51c0;
const PLAYER_SLOT = 1;

function run(seed: number, answerLevelUps = false): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps,
  });
}

function tapeFor(h: SimHarness): { at(seq: number): InputFrame } {
  return campaignTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    h.sim,
  );
}

function playerHealth(h: SimHarness) {
  const store = h.sim.world.stores.byName.get("Health") as HealthStore;
  return store.recordAt(PLAYER_SLOT)!;
}

/** Step one tick at a time until `done` holds, failing if `limit` ticks pass first. */
function stepUntil(
  h: SimHarness,
  tape: { at(seq: number): InputFrame },
  limit: number,
  done: () => boolean,
): void {
  for (let i = 0; i < limit; i += 1) {
    if (done()) return;
    h.step(1, tape);
  }
  expect(done(), `condition not reached within ${limit} ticks`).toBe(true);
}

describe("publishUiProjection — HUD fields from a real run (02 §9.2)", () => {
  it("fills phase, health, level, XP, time, region and loadout from sim state at run start", () => {
    const h = run(SEED);
    const tape = tapeFor(h);
    h.step(5, tape);
    const out = createUiProjection();
    publishUiProjection(h.sim, out);

    const world = h.sim.world;
    const hp = playerHealth(h);
    expect(out.phase).toBe("RUN_ACTIVE"); // R-1.14
    expect(out.hp).toBe(hp.health); // R-7.1
    expect(out.hpMax).toBe(hp.maxHealth);
    expect(out.hpMax).toBeGreaterThan(0);
    expect(out.shield).toBe(hp.shield); // R-7.3
    expect(out.level).toBe(1); // R-9.6
    expect(out.xp).toBe(0); // R-9.7
    expect(out.xpToNext).toBe(xpToNext(1)); // R-9.5
    expect(out.xpToNext).toBeGreaterThan(0);
    expect(out.runTimeS).toBe(world.run.runTimeS); // R-1.15
    expect(out.runTimeS).toBeCloseTo(5 / TICKS_PER_SECOND, 10);
    expect(out.regionIndex).toBe(world.stage.regionIndex); // R-13.1
    expect(out.regionIndex).toBe(1);
    expect(out.essenceRunTotal).toBe(world.progression.essenceEarned); // R-15.4
    expect(out.goldRunTotal).toBe(world.loot.ledger.gold); // R-23.14
    expect(out.choice).toBeUndefined();
    expect(out.boss).toBeUndefined();

    const start = world.slots!.active[0]!;
    expect(out.activeAbilities).toHaveLength(1);
    expect(out.activeAbilities[0]).toMatchObject({
      slotIndex: 0,
      abilityId: start.defId,
      level: 1,
    });
    const ult = world.slots!.ultimate!;
    expect(out.ultimate).toEqual({
      abilityId: ult.defId,
      cooldownLeft: 0,
      cooldownMax: ult.cadenceTicks / TICKS_PER_SECOND, // R-5.15
      ready: true, // R-5.17
    });
  });

  it("shows a fired ability's remaining cooldown in seconds (R-5.17)", () => {
    const h = run(SEED);
    const tape = tapeFor(h);
    const out = createUiProjection();
    const instance = h.sim.world.slots!.active[0]!;
    stepUntil(h, tape, 3000, () => instance.cooldownRemainingTicks > 0);
    publishUiProjection(h.sim, out);
    const row = out.activeAbilities[0]!;
    expect(row.cooldownLeft).toBe(instance.cooldownRemainingTicks / TICKS_PER_SECOND);
    expect(row.cooldownLeft).toBeGreaterThan(0);
    expect(row.cooldownLeft).toBeLessThanOrEqual(row.cooldownMax);
  });

  it("drops hp after a hit, and tracks the Health row exactly (R-7.1)", () => {
    const h = run(SEED, true);
    const tape = tapeFor(h);
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    const startHp = out.hp;
    expect(out.hp).toBe(out.hpMax);

    stepUntil(h, tape, 3000, () => playerHealth(h).health < playerHealth(h).maxHealth);
    publishUiProjection(h.sim, out);
    expect(out.hp).toBeLessThan(startHp);
    expect(out.hp).toBe(playerHealth(h).health);
    expect(out.hpMax).toBe(startHp);
  });

  it("raises xp, then level, after kills; xpToNext follows the level (R-9.5, R-9.6, R-9.7)", () => {
    const h = run(SEED);
    const tape = tapeFor(h);
    const out = createUiProjection();
    const prog = h.sim.world.progression;

    stepUntil(h, tape, 3000, () => prog.xpTotal > 0);
    publishUiProjection(h.sim, out);
    expect(out.xp).toBe(prog.xpTotal);
    expect(out.xp).toBeGreaterThan(0);
    expect(out.level).toBe(1);

    stepUntil(h, tape, 3000, () => prog.level >= 2);
    publishUiProjection(h.sim, out);
    expect(out.level).toBe(2);
    expect(out.level).toBe(prog.level);
    expect(out.xp).toBe(prog.xpTotal);
    expect(out.xpToNext).toBe(xpToNext(2));
  });

  it("holds hp, hpMax and shield at 0 once the player row is despawned (R-7.6)", () => {
    const h = run(DEATH_SEED, true);
    const tape = tapeFor(h);
    const out = createUiProjection();
    stepUntil(h, tape, 9000, () => h.sim.world.run.phase === "RUN_RESULTS");
    publishUiProjection(h.sim, out);
    expect(out.phase).toBe("RUN_RESULTS");
    expect(out.hp).toBe(0);
    expect(out.hpMax).toBe(0);
    expect(out.shield).toBe(0);
    expect(out.choice).toBeUndefined();
  });

  it("reports region 0 in Survival (R-1.12)", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: SEED,
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    h.step(1);
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    expect(out.regionIndex).toBe(0);
    expect(out.phase).toBe("RUN_ACTIVE");
  });
});

describe("publishUiProjection — the level-up offer (R-9.8, R-9.9, R-9.10)", () => {
  it("has choice exactly while an offer is open, and clears it once a selection is delivered", () => {
    const h = run(SEED);
    const tape = tapeFor(h);
    const out = createUiProjection();
    const prog = h.sim.world.progression;

    // Oracle, independent of the projection: the offer is open from the
    // `LevelUpOffered` event until the selection is delivered.
    let offerOpen = false;
    let graceTickSeen = false;
    let ticksChecked = 0;
    const observe = (): void => {
      for (const e of h.drainEvents()) if (e.kind === "LevelUpOffered") offerOpen = true;
      publishUiProjection(h.sim, out);
      expect(out.choice !== undefined, `tick ${h.sim.world.tick}`).toBe(offerOpen);
      if (h.sim.world.run.phase === "LEVEL_UP" && !offerOpen) graceTickSeen = true;
      ticksChecked += 1;
    };

    while (!offerOpen && ticksChecked < 3000) {
      h.step(1, tape);
      observe();
    }
    expect(offerOpen, "no level-up opened").toBe(true);
    expect(graceTickSeen, "R-9.8 grace: LEVEL_UP with no offer yet").toBe(true);

    expect(out.phase).toBe("LEVEL_UP");
    expect(out.choice).toMatchObject({
      level: prog.level,
      rerolls: prog.rerollsRemaining,
      banishes: prog.banishesRemaining,
    });
    expect(out.level).toBe(2);

    // Frozen while open (R-9.8): further ticks keep the offer up.
    h.step(10, tape);
    observe();
    expect(out.choice).toBeDefined();

    deliverLevelUpSelection(prog, { kind: "skip" });
    offerOpen = false;
    publishUiProjection(h.sim, out);
    expect(out.choice).toBeUndefined();

    for (let i = 0; i < 20; i += 1) {
      h.step(1, tape);
      observe();
    }
    expect(out.phase).toBe("RUN_ACTIVE");
    expect(out.level).toBe(2);
  });

  it("reuses one choice block across offers and one row per slot across calls", () => {
    const h = run(SEED);
    const tape = tapeFor(h);
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    const rows = out.activeAbilities;
    const ultimate = out.ultimate;
    const row0 = rows[0];

    const blocks = new Set<unknown>();
    let offers = 0;
    for (let i = 0; i < 6000 && offers < 2; i += 1) {
      h.step(1, tape);
      publishUiProjection(h.sim, out);
      if (out.choice !== undefined) {
        blocks.add(out.choice);
        offers += 1;
        deliverLevelUpSelection(h.sim.world.progression, { kind: "skip" });
      }
    }
    expect(offers, "two level-ups did not open").toBe(2);
    expect(blocks.size).toBe(1);
    expect(out.activeAbilities).toBe(rows);
    expect(out.ultimate).toBe(ultimate);
    expect(out.activeAbilities[0]).toBe(row0);
  });
});

describe("publishUiProjection — the boss bar (R-12.2, R-12.3)", () => {
  it("is absent with no boss, then mirrors the bound encounter through its phase change", () => {
    const h = run(SEED);
    h.step(1);
    const world = h.sim.world;
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    expect(out.boss).toBeUndefined();

    const bossHandle = world.handles.alloc();
    const encounter = startBossEncounter(
      world,
      BOSS_DEFS.find((d) => !d.isFinal)!,
      1,
      1,
      bossHandle,
    );
    publishUiProjection(h.sim, out);
    expect(out.boss).toEqual({
      handle: bossHandle,
      phase: encounter.fsm.phaseIndex,
      hp: encounter.fsm.health,
      hpMax: encounter.fsm.maxHealth,
      displayName: encounter.def.displayName,
      enraged: encounter.fsm.enraged,
    });
    expect(out.boss!.hpMax).toBeGreaterThan(0);

    // The projection follows the encounter: new phase and HP show on the next fill.
    encounter.fsm.phaseIndex += 1;
    encounter.fsm.health = encounter.fsm.maxHealth / 2;
    publishUiProjection(h.sim, out);
    expect(out.boss!.phase).toBe(encounter.fsm.phaseIndex);
    expect(out.boss!.hp).toBe(encounter.fsm.maxHealth / 2);

    // The throttle treats a boss phase change as an edge.
    const gated = createUiProjection();
    expect(publishUiProjectionIfDue(h.sim, gated)).toBe(true);
    h.step(1);
    // That tick's trigger moved the session into BOSS_INTRO (R-12.9): a phase edge.
    expect(h.sim.world.run.phase).toBe("BOSS_INTRO");
    expect(publishUiProjectionIfDue(h.sim, gated)).toBe(true);
    h.step(1);
    expect(publishUiProjectionIfDue(h.sim, gated)).toBe(false);
    encounter.fsm.phaseIndex += 1;
    expect(publishUiProjectionIfDue(h.sim, gated)).toBe(true);
    expect(gated.boss!.phase).toBe(encounter.fsm.phaseIndex);

    (world.stores.byName.get("Boss") as BossStore).remove(bossHandle);
    publishUiProjection(h.sim, out);
    expect(out.boss).toBeUndefined();
  });
});

describe("publishUiProjection — the boss read is allocation-free (R-12.3, AGENTS.md §4)", () => {
  it("R-12.3: shows the lowest-slot bound boss without creating a store iterator", () => {
    const h = run(SEED);
    h.step(1);
    const world = h.sim.world;
    const def = BOSS_DEFS.find((d) => !d.isFinal)!;
    // Two bound bosses, bound out of slot order, so "lowest slot" is observable.
    const high = world.handles.alloc();
    const low = world.handles.alloc();
    expect(low).not.toBe(high);
    startBossEncounter(world, def, 1, 1, high);
    const lowEncounter = startBossEncounter(world, def, 1, 1, low);
    lowEncounter.fsm.phaseIndex += 1;

    // `slots()` is a generator method: calling it allocates an iterator per publish.
    const slots = vi.spyOn(BossStore.prototype, "slots");
    try {
      const out = createUiProjection();
      publishUiProjection(h.sim, out);
      publishUiProjection(h.sim, out);
      expect(slots, "the per-publish boss read must not iterate the store").not.toHaveBeenCalled();

      const store = world.stores.byName.get("Boss") as BossStore;
      const first = store.lowestEntry()!;
      expect(out.boss!.handle).toBe(first.handle);
      expect(out.boss!.phase).toBe(first.encounter.fsm.phaseIndex);
    } finally {
      slots.mockRestore();
    }
  });
});

describe("publishUiProjection — read-only (R-16.5)", () => {
  it("leaves the state hash identical whether or not it publishes every tick", () => {
    const TICKS = 2500; // spans the first level-up (tick 1334) and several fights
    const trace = (publish: boolean): { hashes: bigint[]; initial: bigint; level: number } => {
      const h = run(SEED, true);
      const tape = tapeFor(h);
      const out = createUiProjection();
      const gated = createUiProjection();
      const hashes: bigint[] = [];
      const initial = stateHash(h.sim.world);
      for (let t = 1; t <= TICKS; t += 1) {
        h.step(1, tape);
        if (publish) {
          publishUiProjection(h.sim, out);
          publishUiProjectionIfDue(h.sim, gated);
        }
        if (t % 50 === 0 || t === TICKS) hashes.push(stateHash(h.sim.world));
      }
      return { hashes, initial, level: h.sim.world.progression.level };
    };

    const quiet = trace(false);
    const loud = trace(true);
    expect(loud.hashes).toEqual(quiet.hashes);
    // Controls: the run advanced and levelled, so equality is not vacuous.
    expect(quiet.level).toBeGreaterThanOrEqual(2);
    expect(quiet.hashes[quiet.hashes.length - 1]).not.toBe(quiet.initial);
    expect(new Set(quiet.hashes).size).toBe(quiet.hashes.length);
  });

  it("changes no world field and no hash across a single publish, even with a level-up open", () => {
    const h = run(SEED);
    const tape = tapeFor(h);
    stepUntil(h, tape, 3000, () => h.sim.world.progression.levelUpState === "LU_PRESENT");
    const world = h.sim.world;
    const prog = world.progression;
    const before = [world.tick, world.run.phase, prog.level, prog.xpTotal, prog.levelUpState];
    const hashBefore = stateHash(world);
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    publishUiProjectionIfDue(h.sim, out);
    expect(out.choice).toBeDefined();
    expect([world.tick, world.run.phase, prog.level, prog.xpTotal, prog.levelUpState]).toEqual(
      before,
    );
    expect(stateHash(world)).toBe(hashBefore);
  });
});

describe("publishUiProjectionIfDue — edges plus a 10 Hz heartbeat (02 §9.2)", () => {
  it("fills first, skips a quiet tick without touching out, and beats on the heartbeat", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: SEED,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    const zero: InputFrame = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };
    const tape = { at: (seq: number): InputFrame => ({ ...zero, seq }) };
    const out = createUiProjection();

    h.step(1, tape);
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(out.phase).toBe("RUN_ACTIVE");

    // Nothing on the edge list changes while the run idles at the origin.
    out.hp = -999;
    h.step(1, tape);
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(false);
    expect(out.hp).toBe(-999);

    let beats = 0;
    let lastBeat = h.sim.world.tick;
    for (let i = 0; i < UI_HEARTBEAT_TICKS * 3; i += 1) {
      h.step(1, tape);
      if (publishUiProjectionIfDue(h.sim, out)) {
        if (out.level === 1 && out.hp === playerHealth(h).health) {
          expect(h.sim.world.tick - lastBeat).toBeLessThanOrEqual(UI_HEARTBEAT_TICKS);
        }
        beats += 1;
        lastBeat = h.sim.world.tick;
      }
    }
    expect(beats).toBeGreaterThanOrEqual(2);
    expect(out.hp).toBe(playerHealth(h).health);
  });

  it("publishes on a phase edge: the level-up opening and closing", () => {
    const h = run(SEED);
    const tape = tapeFor(h);
    const out = createUiProjection();
    const published: UiProjection["phase"][] = [];
    const prog = h.sim.world.progression;

    stepUntil(h, tape, 3000, () => {
      if (publishUiProjectionIfDue(h.sim, out)) published.push(out.phase);
      return out.choice !== undefined;
    });
    expect(published).toContain("LEVEL_UP");

    deliverLevelUpSelection(prog, { kind: "skip" });
    stepUntil(h, tape, 60, () => {
      publishUiProjectionIfDue(h.sim, out);
      return out.phase === "RUN_ACTIVE";
    });
    expect(out.choice).toBeUndefined();
  });
});
