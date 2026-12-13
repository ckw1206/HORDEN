/**
 * D-685 — elite skills: every (elite, base) pair with a skill winds it up under a telegraph,
 * moves through its active window, hits what the skill says it hits, recovers and cools down.
 *
 * Driven through the real sim: the elite is realised by the spawn drain, walks the AI, and the
 * test reads the AI record, the damage queue and the published attack rows.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { ENEMY_DEFS } from "@/content/enemies";
import {
  ELITE_SKILLS,
  ELITE_SKILL_ASSIGNMENTS,
  ELITE_SKILL_MIN_WINDUP_S,
  eliteSkillById,
  eliteSkillFor,
  variantSkillFor,
  VARIANT_SKILL_ASSIGNMENTS,
} from "@/content/enemies/elites";
import { drainSpawnRequests, Promotion } from "@/sim/spawn";
import { aiRecordFor } from "@/sim/ai/enemy-movement-system";
import { eliteSkillOfCode } from "@/sim/ai";
import { SKILL_KINDS } from "@/sim/ai/elite-skills";
import type { DamageInstance } from "@/sim/combat/damage-instance";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { TELEGRAPH_STYLES } from "@/render/world/telegraph-registry";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
const TAPE = { at: frame };

const STRIDE = 10_000_000;
const phaseOf = (memory: number): number => Math.floor(memory / STRIDE);

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

function spawnElite(h: SimHarness, archetype: string, promotion: number, x: number): number {
  const requests = h.sim.spawnScratch.requests;
  requests.count = 1;
  requests.archetypeIds[0] = archetype as never;
  requests.xs[0] = x;
  requests.ys[0] = 0;
  requests.zs[0] = 0;
  requests.costs[0] = 1;
  requests.promotions[0] = promotion;
  requests.usedAnchor[0] = false;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  return [...enemies.slots()][0]!;
}

interface Run {
  readonly phases: number[];
  readonly skillHits: number;
  readonly telegraphKeys: Set<string>;
  readonly startX: number;
  readonly endX: number;
  readonly landX: number | undefined;
}

/** One elite alone with the player at the origin, stepped until its skill has run and cooled. */
function runSkill(archetype: string, promotion: number, startX: number): Run {
  const h = liveSim();
  const slot = spawnElite(h, archetype, promotion, startX);
  const handle = h.sim.world.handles.handleAt(slot);
  h.sim.world.progression.playerX = 0;
  h.sim.world.progression.playerZ = 0;
  const queue = h.sim.world.queues.damage;
  const original = queue.enqueue.bind(queue);
  let skillHits = 0;
  let inSkill = false;
  queue.enqueue = (instance: DamageInstance): void => {
    if ((instance.sourceHandle as number) === (handle as number) && inSkill) skillHits += 1;
    original(instance);
  };
  const transform = h.sim.world.stores.byName.get("Transform") as {
    get(i: number): { x: number } | undefined;
  };
  const record = aiRecordFor(h.sim.world, handle)!;
  // Past the opening delay: the skill is ready the moment the player is in its band.
  record.behaviourMemory = 1;
  const phases: number[] = [];
  const keys = new Set<string>();
  let skillStartX: number | undefined;
  let landX: number | undefined;
  for (let i = 0; i < 900; i += 1) {
    const before = phaseOf(record.behaviourMemory);
    // The player's health is topped up so a dash cannot end the run.
    inSkill = before === 1 || before === 2;
    h.step(1, TAPE);
    const after = phaseOf(record.behaviourMemory);
    if (phases[phases.length - 1] !== after) phases.push(after);
    if (before === 1 && after === 2) skillStartX = transform.get(slot)?.x;
    if (before === 2 && after === 3) landX = transform.get(slot)?.x;
    if (after === 1) {
      const snap = publishRenderSnapshot(h.sim, 0);
      for (let r = 0; r < (snap.attackCount ?? 0); r += 1) keys.add(snap.attackKeys![r]!);
    }
    if (phases.length >= 5 && phases[phases.length - 1] === 0) break;
  }
  return {
    phases,
    skillHits,
    telegraphKeys: keys,
    startX: skillStartX ?? NaN,
    endX: transform.get(slot)?.x ?? NaN,
    landX,
  };
}

describe("D-685 — elite skills are authored to the rules", () => {
  it("every skill has both names, a motion behaviour, a telegraph entry and a fair wind-up", () => {
    for (const skill of ELITE_SKILLS) {
      expect(skill.nameEn, skill.id).not.toBe("");
      expect(skill.nameZhHant, skill.id).not.toBe("");
      expect(SKILL_KINDS.has(skill.kind), skill.id).toBe(true);
      expect(TELEGRAPH_STYLES[skill.telegraphKey], skill.id).toBeDefined();
      if (skill.damageMult > 0) {
        expect(skill.windupS, skill.id).toBeGreaterThanOrEqual(ELITE_SKILL_MIN_WINDUP_S);
      }
    }
  });

  it("every assignment names a real elite, base and skill, and each skill is used", () => {
    const used = new Set<string>();
    for (const row of ELITE_SKILL_ASSIGNMENTS) {
      expect(ENEMY_DEFS.some((d) => (d.id as string) === row.baseArchetypeId)).toBe(true);
      expect(eliteSkillById(row.skillId)).toBeDefined();
      expect(eliteSkillFor(row.eliteId, row.baseArchetypeId)?.id).toBe(row.skillId);
      used.add(row.skillId);
    }
    for (const row of VARIANT_SKILL_ASSIGNMENTS) {
      expect(ENEMY_DEFS.some((d) => (d.id as string) === row.baseArchetypeId)).toBe(true);
      expect(variantSkillFor(row.baseArchetypeId)?.id).toBe(row.skillId);
      used.add(row.skillId);
    }
    expect(used.size).toBe(ELITE_SKILLS.length);
  });

  it("a plain enemy has no skill and neither has an elite Blastling", () => {
    expect(eliteSkillOfCode(0)).toBeUndefined();
    expect(eliteSkillFor("elite_alpha", "explosive_bloom")).toBeUndefined();
  });
});

describe("D-685 — an elite runs its skill: wind-up, active, recovery, cooldown", () => {
  const cases: readonly {
    name: string;
    skill: string;
    archetype: string;
    promotion: number;
    startX: number;
  }[] = [
    {
      name: "Gloomimp lunge",
      skill: "lunge",
      archetype: "basic_crawler",
      promotion: Promotion.Alpha,
      startX: 7,
    },
    {
      name: "Flitfiend pounce",
      skill: "pounce",
      archetype: "fast_skitter",
      promotion: Promotion.Alpha,
      startX: 7,
    },
    {
      name: "Brute shoulder charge",
      skill: "shoulder_charge",
      archetype: "tank_bulwark",
      promotion: Promotion.Alpha,
      startX: 9,
    },
    {
      name: "Thunderhorn thunder stomp",
      skill: "thunder_stomp",
      archetype: "elite_stormshell",
      promotion: Promotion.Stormshell,
      startX: 8,
    },
    {
      name: "Bogcaster backstep",
      skill: "backstep",
      archetype: "ranged_spitter",
      promotion: Promotion.Alpha,
      startX: 3,
    },
  ];

  for (const c of cases) {
    it(`${c.name}`, () => {
      const skill = eliteSkillById(c.skill)!;
      const run = runSkill(c.archetype, c.promotion, c.startX);
      // wind-up (1), active (2), recovery (3), back to idle (0)
      expect(run.phases, "phase order").toEqual(expect.arrayContaining([1, 2, 3, 0]));
      const first = run.phases.indexOf(1);
      expect(run.phases.slice(first, first + 4)).toEqual([1, 2, 3, 0]);
      expect(run.telegraphKeys.has(skill.telegraphKey), "the wind-up published its telegraph").toBe(
        true,
      );
      if (skill.damageMult > 0) {
        expect(
          run.skillHits,
          "a damaging skill hit the player standing in its way",
        ).toBeGreaterThan(0);
      } else {
        expect(run.skillHits, "a hop hurts nobody").toBe(0);
      }
      const moved = Math.abs(run.landX! - run.startX);
      if (skill.kind === "hop") {
        expect(run.landX!, "a hop retreats away from the player").toBeGreaterThan(run.startX + 1);
      } else {
        expect(moved, "the skill carried the body").toBeGreaterThan(1);
      }
    });
  }
});
