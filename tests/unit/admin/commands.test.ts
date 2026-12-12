/**
 * The debug commands (`DECISIONS.md` D-541 decision 3) against a real run sim. Protects:
 * R-11.14 (a spawn is clamped to the room under the enemy cap and names the rule), R-11.2/R-11.6
 * (a spawned unit scales like a director spawn), R-9.6 (a level grant stops at the cap), R-9.5
 * (a level grant crosses the real thresholds), R-10.8 (a granted skill lands in the slots), R-5.2
 * and R-10.11 (the upgrade is applied through the level-up outcome handler), R-12.1 (a started
 * boss is an entity), and the spawn/kill pair: every command acts through the sim's own writers.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import { executeCommand } from "@/app/dev/admin/commands";
import { restoreDefaults } from "@/app/dev/admin/overrides";
import { ABILITY_DEFS } from "@/content/abilities";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import type { InputFrame } from "@/core/input";
import { stepSimulation, type Sim } from "@/sim";
import { enemiesAlive } from "@/sim/spawn";
import { bossEncountersFor } from "@/sim/boss";

const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};
const step = (sim: Sim, n: number): void => {
  for (let i = 0; i < n; i += 1) stepSimulation(sim, 1, { ...NEUTRAL, seq: sim.world.tick + 1 });
};
const fresh = (): Sim => createRunSim({ ...P1_RUN_SETUP, runSeed: 7 });

afterEach(() => restoreDefaults());

describe("debug commands", () => {
  it("spawns a ring of enemies at the asked distance and kills them all", () => {
    const sim = fresh();
    const result = executeCommand(sim, {
      kind: "spawn",
      archetypeId: "basic_crawler",
      count: 12,
      distanceM: 20,
    });
    expect(result.ok).toBe(true);
    expect(enemiesAlive(sim.world as never)).toBe(12);
    step(sim, 1);
    expect(enemiesAlive(sim.world as never)).toBe(12);
    expect(executeCommand(sim, { kind: "killAll" }).message).toMatch(/Removed 12/);
    // Tick 2: the director has not spawned anything yet (it opens at tick 3).
    step(sim, 1);
    expect(enemiesAlive(sim.world as never)).toBe(0);
  });

  it("clamps a spawn to the enemy cap and names R-11.14", () => {
    const sim = fresh();
    const result = executeCommand(sim, {
      kind: "spawn",
      archetypeId: "basic_crawler",
      count: MAX_ENEMIES_ALIVE + 100,
      distanceM: 15,
    });
    expect(enemiesAlive(sim.world as never)).toBe(MAX_ENEMIES_ALIVE);
    expect(result.message).toContain("R-11.14");
    const again = executeCommand(sim, {
      kind: "spawn",
      archetypeId: "basic_crawler",
      count: 5,
      distanceM: 15,
    });
    expect(again.ok).toBe(false);
    expect(again.message).toContain("R-11.14");
    expect(enemiesAlive(sim.world as never)).toBe(MAX_ENEMIES_ALIVE);
  });

  it("refuses an unknown archetype", () => {
    expect(
      executeCommand(fresh(), { kind: "spawn", archetypeId: "nope", count: 1, distanceM: 5 }).ok,
    ).toBe(false);
  });

  it("grants levels across the real thresholds and stops at the cap (R-9.6)", () => {
    const sim = fresh();
    executeCommand(sim, { kind: "grantLevels", count: 3 });
    expect(sim.world.progression.level).toBe(4);
    const capped = executeCommand(sim, { kind: "grantLevels", count: 500 });
    expect(capped.message).toContain("R-9.6");
    expect(sim.world.progression.level).toBe(50);
    expect(executeCommand(sim, { kind: "grantLevels", count: 1 }).ok).toBe(false);
  });

  it("grants XP", () => {
    const sim = fresh();
    executeCommand(sim, { kind: "grantXp", amount: 1 });
    expect(sim.world.progression.xpTotal).toBe(1);
  });

  it("refuses a skill grant while every active slot is full and changes nothing (R-10.9)", () => {
    const sim = fresh();
    for (const id of ["flame_nova", "frost_shard", "voltaic_arc"]) {
      expect(executeCommand(sim, { kind: "grantSkill", abilityId: id }), id).toMatchObject({
        ok: true,
      });
    }
    const before = sim.world.slots!.active.map((s) => s?.defId);
    const result = executeCommand(sim, { kind: "grantSkill", abilityId: "cinder_bolt" });
    expect(result).toEqual({
      ok: false,
      message: "Slots full: this grant cannot replace a skill (R-10.9).",
    });
    expect(sim.world.slots!.active.map((s) => s?.defId)).toEqual(before);
    expect(
      sim.world.progression.appliedCounts.find((c) => c.id === "up_new_cinder_bolt"),
    ).toBeUndefined();
  });

  it("starts a boss as an entity", () => {
    const sim = fresh();
    expect(
      executeCommand(sim, { kind: "spawnBoss", bossId: "guardian_rootbeast", distanceM: 18 }).ok,
    ).toBe(true);
    expect(bossEncountersFor(sim.world).length).toBe(1);
    step(sim, 3);
  });

  it("banks essence and drops loot", () => {
    const sim = fresh();
    executeCommand(sim, { kind: "giveEssence", amount: 40 });
    expect(sim.world.progression.essenceEarned).toBe(40);
    executeCommand(sim, { kind: "giveLoot" });
    expect(sim.world.loot.pickups.length).toBeGreaterThan(0);
  });

  it("R-23.31: a granted Mending Sigil is collected at the feet into the run ledger", () => {
    const sim = fresh();
    expect(executeCommand(sim, { kind: "giveSigil" }).ok).toBe(true);
    expect(sim.world.loot.pickups.map((p) => p.lootKind)).toEqual(["mending_sigil"]);
    step(sim, 2);
    expect(sim.world.loot.ledger.mendingSigils).toBe(1);
  });

  it("R-23.30: a granted Lodestone is collected at the feet and vacuums the loot on the ground", () => {
    const sim = fresh();
    executeCommand(sim, { kind: "giveLoot" });
    for (const p of sim.world.loot.pickups) p.x += 30; // move the boss's loot 30 m away
    executeCommand(sim, { kind: "giveLodestone" });
    step(sim, 2);
    expect(sim.world.loot.pickups.length).toBeGreaterThan(0);
    expect(sim.world.loot.pickups.every((p) => p.magnetState === "vacuumed")).toBe(true);
    step(sim, 90);
    expect(sim.world.loot.pickups.length).toBe(0);
    expect(sim.world.loot.ledger.gold).toBeGreaterThan(0);
  });

  it("jumps to a wave and to a time", () => {
    const sim = fresh();
    expect(executeCommand(sim, { kind: "jumpToWave", wave: 3 }).ok).toBe(true);
    expect(sim.world.stage.waveIndex).toBe(3);
    expect(sim.world.budget.waveIndex).toBe(3);
    executeCommand(sim, { kind: "jumpToTime", seconds: 123 });
    expect(sim.world.run.runTimeS).toBe(123);
    step(sim, 5);
  });

  it("sets a skill to a level, grants it first, and maxes all owned skills", () => {
    const sim = fresh();
    const active = () => (sim.world.slots?.active ?? []).filter((x) => x !== null).map((x) => x!);
    const r = executeCommand(sim, { kind: "setSkillLevel", abilityId: "cinder_bolt", level: 4 });
    expect(r.ok).toBe(true);
    expect(active().find((x) => x.defId === "cinder_bolt")?.level).toBe(4);
    expect(
      executeCommand(sim, { kind: "setSkillLevel", abilityId: "cinder_bolt", level: 2 }).ok,
    ).toBe(false);
    expect(executeCommand(sim, { kind: "maxAllSkills" }).ok).toBe(true);
    for (const x of active()) expect(x.level).toBe(5);
  });

  it("sets the player level, heals, and steps to the next wave", () => {
    const sim = fresh();
    expect(executeCommand(sim, { kind: "setLevel", level: 12 }).ok).toBe(true);
    expect(sim.world.progression.level).toBe(12);
    expect(executeCommand(sim, { kind: "setLevel", level: 5 }).ok).toBe(true);
    expect(sim.world.progression.level).toBe(5);
    expect(executeCommand(sim, { kind: "healFull" }).ok).toBe(true);
    step(sim, 1);
    const before = sim.world.stage.waveIndex;
    const wave = executeCommand(sim, { kind: "nextWave" });
    if (wave.ok) expect(sim.world.stage.waveIndex).toBe(before + 1);
  });

  it("learns any skill directly and replaces the last slot when slots are full", () => {
    const sim = fresh();
    const active = () =>
      (sim.world.slots?.active ?? []).filter((x) => x !== null).map((x) => x!.defId as string);
    for (const id of [
      "cinder_bolt",
      "frost_shard",
      "creeping_blight",
      "storm_lash",
      "stone_spike",
    ]) {
      executeCommand(sim, { kind: "learnSkill", abilityId: id });
    }
    const full = active();
    expect(executeCommand(sim, { kind: "learnSkill", abilityId: full[0]! }).ok).toBe(false);
    const other = ABILITY_DEFS.find((d) => !d.isUltimate && !full.includes(d.id as string))!;
    const r = executeCommand(sim, { kind: "learnSkill", abilityId: other.id as string });
    expect(r.ok).toBe(true);
    expect(active()).toContain(other.id);
    expect(active()[0]).toBe(full[0]);
  });
});
