/**
 * The four round-event effects — start, tick and end of each (R-19.7, R-19.8), plus
 * R-19.13 (event Essence), R-19.14 (the imp's boon) and R-19.4 (only `STREAM_EVENT` is drawn).
 *
 * Each effect is driven through the round loop with a one-event registry whose event
 * is eligible at round 1, so the whole path (draw, start, tick, end) is the code under
 * test and no effect function is called around the loop.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blessingAura, demonSurge, starFall, treasureImp } from "@/content/events";
import { ENEMY_DEFS, type EnemyDef } from "@/content/enemies";
import { enterDying } from "@/sim/combat";
import type { HealthStore, TransformStore } from "@/sim/combat";
import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import type { DamageInstance } from "@/sim/combat/damage-instance";
import { createRoundScratch } from "@/sim/round";
import {
  driveRound,
  fromRoundOne,
  impArchetypeCode,
  ofKind,
  placeEnemy,
  roundRun,
} from "./round-harness";

const DURATION = 1200;

describe("R-19.7 Dawn Blessing (player_buff)", () => {
  it("R-19.7: start sets the 25% damage and 2 HP/s regen entries, tick keeps them, end clears them", () => {
    const run = roundRun("survival");
    const { round } = run.sim.world;
    const defs = [blessingAura];
    driveRound(run, defs, 1);
    expect(round.buffDamagePct).toBe(0.25);
    expect(round.buffRegenPerS).toBe(2.0);
    driveRound(run, defs, DURATION - 2);
    expect(round.buffDamagePct).toBe(0.25);
    expect(round.eventTicksRemaining).toBe(2);
    driveRound(run, defs, 1);
    expect(round.buffDamagePct).toBe(0.25);
    driveRound(run, defs, 1);
    expect(round.eventId).toBeNull();
    expect(round.buffDamagePct).toBe(0);
    expect(round.buffRegenPerS).toBe(0);
  });
});

describe("R-19.7 Demon Surge (director_modifier)", () => {
  it("R-19.7: start sets the 1.6x spawn and 2.0x XP multipliers, end returns both to 1", () => {
    const run = roundRun("survival");
    const { round } = run.sim.world;
    const defs = [fromRoundOne(demonSurge)];
    expect([round.eventSpawnMult, round.eventXpMult]).toEqual([1, 1]);
    driveRound(run, defs, 1);
    expect([round.eventSpawnMult, round.eventXpMult]).toEqual([1.6, 2.0]);
    driveRound(run, defs, DURATION - 1);
    expect([round.eventSpawnMult, round.eventXpMult]).toEqual([1.6, 2.0]);
    driveRound(run, defs, 1);
    expect(round.eventId).toBeNull();
    expect([round.eventSpawnMult, round.eventXpMult]).toEqual([1, 1]);
  });
});

describe("R-19.7 / R-19.13 Gilded Imp (spawn_fleeing_enemy)", () => {
  const stubsBefore = ENEMY_DEFS.length;
  let impCode = 0;
  beforeAll(() => {
    impCode = impArchetypeCode();
  });
  afterAll(() => {
    (ENEMY_DEFS as EnemyDef[]).length = stubsBefore;
  });

  /** Start the imp event, realise the requested enemy as the spawn drain would, run one tick. */
  function startImp() {
    const run = roundRun("survival");
    const { world } = run.sim;
    const defs = [fromRoundOne(treasureImp)];
    const scratch = createRoundScratch();
    driveRound(run, defs, 1, scratch);

    const requests = run.sim.spawnScratch.requests;
    expect(requests.count).toBe(1);
    expect(requests.archetypeIds[0]).toBe("treasure_imp");
    const dx = requests.xs[0]! - world.progression.playerX;
    const dz = requests.zs[0]! - world.progression.playerZ;
    const distance = Math.sqrt(dx * dx + dz * dz);
    expect(distance).toBeGreaterThanOrEqual(18);
    expect(distance).toBeLessThanOrEqual(30);
    requests.count = 0;

    const imp = placeEnemy(run.sim, requests.xs[0]!, requests.zs[0]!, impCode);
    driveRound(run, defs, 1, scratch);
    return { run, world, defs, scratch, imp };
  }

  it("R-19.7: start places one request on the ring and the first tick records the imp's handle", () => {
    const { world, imp } = startImp();
    expect(world.round.eventImpHandle).toBe(imp);
  });

  it("R-19.13: an imp killed before the event ends banks 25 Essence once, reason roundEvent, in essenceEarned", () => {
    const { run, world, defs, scratch, imp } = startImp();
    const before = world.progression.essenceEarned;
    const record = (world.stores.byName.get("Health") as HealthStore).recordFor(imp);
    record.health = 0;
    enterDying(record, world.tick);

    const events = driveRound(run, defs, 1, scratch);
    expect(world.progression.essenceEarned).toBe(before + 25);
    const banked = ofKind(events, "EssenceBanked");
    expect(banked).toHaveLength(1);
    expect(banked[0]!.amount).toBe(25);
    expect(banked[0]!.reason).toBe("roundEvent");
    expect(banked[0]!.total).toBe(before + 25);
    expect(world.round.eventImpHandle).toBeNull();

    driveRound(run, defs, DURATION, scratch);
    expect(world.progression.essenceEarned).toBe(before + 25);
  });

  it("R-19.7: an imp killed on the event's last tick still pays", () => {
    const { run, world, defs, scratch, imp } = startImp();
    const before = world.progression.essenceEarned;
    driveRound(run, defs, DURATION - 2, scratch);
    expect(world.round.eventTicksRemaining).toBe(1);
    const record = (world.stores.byName.get("Health") as HealthStore).recordFor(imp);
    record.health = 0;
    enterDying(record, world.tick);
    driveRound(run, defs, 1, scratch);
    expect(world.round.eventId).toBeNull();
    expect(world.progression.essenceEarned).toBe(before + 25);
  });

  it("R-19.7: an imp alive when the event ends escapes: it is queued to despawn and pays nothing", () => {
    const { run, world, defs, scratch, imp } = startImp();
    const before = world.progression.essenceEarned;
    const events = driveRound(run, defs, DURATION, scratch);
    expect(world.round.eventId).toBeNull();
    expect(world.round.eventImpHandle).toBeNull();
    expect(ofKind(events, "EssenceBanked")).toHaveLength(0);
    expect(world.progression.essenceEarned).toBe(before);
    const despawned = world.queues.destroy.drain(world.handles, (h, table) => table.free(h));
    expect(despawned).toContain(imp);

    const record = (world.stores.byName.get("Health") as HealthStore).peek(imp);
    if (record !== undefined) enterDying(record, world.tick);
    driveRound(run, defs, 5, scratch);
    expect(world.progression.essenceEarned).toBe(before);
  });

  /** Kill the imp, with the boon draw forced to `u`; returns the tick the kill was banked on. */
  function killWithDraw(u: number) {
    const started = startImp();
    const { run, world, defs, scratch, imp } = started;
    const stream = world.rng.STREAM_EVENT as { nextFloat(): number };
    const orig = stream.nextFloat;
    let draws = 0;
    stream.nextFloat = () => {
      draws += 1;
      return u;
    };
    const record = (world.stores.byName.get("Health") as HealthStore).recordFor(imp);
    record.health = 0;
    enterDying(record, world.tick);
    driveRound(run, defs, 1, scratch);
    stream.nextFloat = orig;
    return { ...started, draws, killTick: world.tick };
  }

  function boonMods(world: ReturnType<typeof startImp>["world"], id: string) {
    return world.progression.modifiers.filter((m) => m.sourceKind === "buff" && m.sourceId === id);
  }

  it("R-19.14: a caught imp draws once; u below 40/100 grants Gilded Fury, +25% damage for 180 s", () => {
    const { world, draws, killTick } = killWithDraw(0);
    expect(draws).toBe(1);
    const mods = boonMods(world, "imp_fury");
    expect(mods.map((m) => [m.stat, m.op, m.value])).toEqual([["damagePct", "pctAdd", 0.25]]);
    expect(mods[0]!.expiresAtTick).toBe(killTick + 180 * 60);
    expect(boonMods(world, "imp_gale")).toHaveLength(0);
  });

  it("R-19.14: u in the next 30/100 grants Gilded Gale, +15% move and +20% attack speed", () => {
    const { world } = killWithDraw(0.5);
    const mods = boonMods(world, "imp_gale");
    expect(mods.map((m) => [m.stat, m.value])).toEqual([
      ["moveSpeedPct", 0.15],
      ["basicAttackSpeedPct", 0.2],
    ]);
    expect(boonMods(world, "imp_fury")).toHaveLength(0);
  });

  it("R-19.14: the last 30/100 drops one Lodestone at the player and adds no buff", () => {
    const { world } = killWithDraw(0.9);
    const stones = world.loot.pickups.filter((p) => p.lootKind === "lodestone");
    expect(stones).toHaveLength(1);
    expect(
      Math.hypot(
        stones[0]!.x - world.progression.playerX,
        stones[0]!.z - world.progression.playerZ,
      ),
    ).toBeLessThan(1.5);
    expect(world.progression.modifiers.filter((m) => m.sourceKind === "buff")).toHaveLength(0);
  });

  it("R-19.14: an escaped imp grants no boon and makes no boon draw", () => {
    const { run, world, defs, scratch } = startImp();
    const stream = world.rng.STREAM_EVENT as { nextFloat(): number };
    const orig = stream.nextFloat.bind(stream);
    let draws = 0;
    stream.nextFloat = () => {
      draws += 1;
      return orig();
    };
    driveRound(run, defs, DURATION, scratch);
    stream.nextFloat = orig;
    expect(draws).toBe(0);
    expect(world.progression.modifiers.filter((m) => m.sourceKind === "buff")).toHaveLength(0);
    expect(world.loot.pickups.some((p) => p.lootKind === "lodestone")).toBe(false);
  });

  it("R-19.7: a run where no imp was realised (refused spawn) ends with no payment and no error", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const defs = [fromRoundOne(treasureImp)];
    const events = driveRound(run, defs, DURATION + 2);
    expect(world.round.eventId).toBeNull();
    expect(ofKind(events, "EssenceBanked")).toHaveLength(0);
  });
});

describe("R-19.7 Star Fall (hazard_rain)", () => {
  const defs = [fromRoundOne(starFall)];

  function telegraphPosition(world: ReturnType<typeof roundRun>["sim"]["world"]) {
    const handle = world.round.eventTelegraphHandle as EntityHandle;
    const row = (world.stores.byName.get("Transform") as TransformStore).get(idx(handle))!;
    return { handle, x: row["x"] as number, z: row["z"] as number };
  }

  function drained(world: ReturnType<typeof roundRun>["sim"]["world"]): DamageInstance[] {
    const out: DamageInstance[] = [];
    world.queues.damage.drain((i) => out.push(i));
    return out;
  }

  it("R-19.7: the first star is placed one interval after the start and telegraphs for 1.2 s", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const scratch = createRoundScratch();
    driveRound(run, defs, 1, scratch);
    expect(world.round.eventNextStarTick).toBe(world.tick + 120);
    expect(world.round.eventTelegraphHandle).toBeNull();

    const events = driveRound(run, defs, 120, scratch);
    const started = ofKind(events, "TelegraphStarted");
    expect(started).toHaveLength(1);
    expect(started[0]!.telegraphKind).toBe("starfall");
    expect(started[0]!.windupTicks).toBe(72);
    expect(started[0]!.tick).toBe(121);
    expect(world.round.eventTelegraphHandle).toBe(started[0]!.handle);
    expect(world.round.eventNextStarTick).toBe(241);

    const { x, z } = telegraphPosition(world);
    const away = Math.sqrt(
      (x - world.progression.playerX) ** 2 + (z - world.progression.playerZ) ** 2,
    );
    expect(away).toBeLessThanOrEqual(14);
  });

  it("R-19.7: at impact every unit inside 3 m takes 30 Lightning damage with no attacker, units outside take none", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const scratch = createRoundScratch();
    driveRound(run, defs, 121, scratch);
    const star = telegraphPosition(world);

    world.progression.playerX = star.x + 1;
    world.progression.playerZ = star.z;
    const near = placeEnemy(run.sim, star.x, star.z + 2.5);
    const far = placeEnemy(run.sim, star.x + 6, star.z);
    const orbsBefore = world.progression.orbs.length;

    const beforeImpact = driveRound(run, defs, 71, scratch);
    expect(world.tick).toBe(192);
    expect(drained(world)).toHaveLength(0);
    expect(world.round.eventTelegraphHandle).toBe(star.handle);
    expect(ofKind(beforeImpact, "EntityDespawned")).toHaveLength(0);

    const atImpact = driveRound(run, defs, 1, scratch);
    expect(world.tick).toBe(193);
    const hits = drained(world);
    expect(hits).toHaveLength(2);
    for (const hit of hits) {
      expect(hit.sourceHandle).toBeNull();
      expect(hit.element).toBe("Lightning");
      expect(hit.baseDamage).toBe(30);
      expect(hit.ignoresAttackerPools).toBe(true);
    }
    const targets = hits.map((h) => h.targetHandle);
    expect(targets).toContain(near);
    expect(targets).not.toContain(far);

    expect(world.progression.orbs.length).toBe(orbsBefore + 2);
    expect(world.round.eventTelegraphHandle).toBeNull();
    expect(world.handles.isAlive(star.handle)).toBe(false);
    expect(ofKind(atImpact, "EntityDespawned").map((e) => e.handle)).toEqual([star.handle]);
  });

  it("R-19.7: a star that lands away from the player does not hurt the player", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const scratch = createRoundScratch();
    driveRound(run, defs, 121, scratch);
    const star = telegraphPosition(world);
    world.progression.playerX = star.x + 20;
    world.progression.playerZ = star.z;
    driveRound(run, defs, 72, scratch);
    expect(drained(world)).toHaveLength(0);
  });

  it("R-19.7: a telegraph unresolved at round clear is cancelled with no damage and no pickups", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const scratch = createRoundScratch();
    driveRound(run, defs, 121, scratch);
    const star = telegraphPosition(world);
    world.progression.playerX = star.x;
    world.progression.playerZ = star.z;
    placeEnemy(run.sim, star.x, star.z);
    const orbsBefore = world.progression.orbs.length;

    world.run.runTimeS = 1800 / 60;
    const events = driveRound(run, defs, 1, scratch);

    expect(ofKind(events, "RoundCleared")).toHaveLength(1);
    expect(drained(world)).toHaveLength(0);
    expect(world.progression.orbs.length).toBe(orbsBefore);
    expect(world.handles.isAlive(star.handle)).toBe(false);
    expect(ofKind(events, "EntityDespawned").map((e) => e.handle)).toContain(star.handle);
    expect(ofKind(events, "RoundEventEnded").map((e) => e.eventId)).toEqual(["star_fall"]);
  });

  it("R-19.7: at most one telegraph is in flight, and stars keep falling every interval", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const scratch = createRoundScratch();
    const events = driveRound(run, defs, 1201, scratch);
    const starts = ofKind(events, "TelegraphStarted");
    expect(starts.map((e) => e.tick)).toEqual([121, 241, 361, 481, 601, 721, 841, 961, 1081, 1201]);
    // The star placed on the final tick is cancelled by the same tick's end step.
    expect(world.round.eventId).toBeNull();
    expect(world.round.eventTelegraphHandle).toBeNull();
    expect(world.round.eventNextStarTick).toBe(0);
  });
});

describe("R-19.4 effects draw only from STREAM_EVENT", () => {
  it("R-19.4: the imp ring placement and the star placement leave streams 0-3 where they were", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const streams = world.rng as unknown as {
      peekState(name: string): bigint;
    };
    const names = ["STREAM_SIM", "STREAM_COMBAT", "STREAM_LOOT", "STREAM_CHOICE"];
    const before = names.map((n) => streams.peekState(n));
    const eventBefore = streams.peekState("STREAM_EVENT");
    driveRound(run, [fromRoundOne(starFall)], 400);
    driveRound(run, [fromRoundOne(treasureImp)], 1);
    expect(names.map((n) => streams.peekState(n))).toEqual(before);
    expect(streams.peekState("STREAM_EVENT")).not.toBe(eventBefore);
  });
});
