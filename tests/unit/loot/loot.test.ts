import { describe, expect, it } from "vitest";
import { createRngStreams, RNG_STREAM_COUNT, RNG_STREAM_NAMES } from "@/core/rng";
import {
  collectAllLoot,
  collectLootWhere,
  createLootState,
  dropBossLoot,
  dropKillLoot,
  dropRoundClearLoot,
  lootLedgerSnapshot,
  rollGearInto,
  rollRarity,
  createLootPickup,
  type LootWorld,
} from "@/sim/loot";
import {
  AFFIXES,
  BASE_ITEMS,
  GEAR_AFFIX_COUNT,
  GEAR_AFFIX_ROLL_MIN,
  GOLD_MERGE_RADIUS_M,
  GOLD_PICKUP_LIVE_MAX,
  IMPLICIT_STAT,
  LOOT_PICKUP_LIVE_MAX,
} from "@/content/gear";
import type { GameEvent } from "@/core/events";
import type { ClassId } from "@/content/keys";
import type { EventSink } from "@/core/contracts";

type Setting = "easy" | "normal" | "hard";

function makeWorld(
  seed: number,
  classId: ClassId | null = "archer",
  setting: Setting = "normal",
  roundIndex = 1,
): {
  world: { -readonly [K in keyof LootWorld]: LootWorld[K] };
  events: GameEvent[];
  emit: EventSink;
} {
  const streams = createRngStreams(seed);
  const events: GameEvent[] = [];
  const world: { -readonly [K in keyof LootWorld]: LootWorld[K] } = {
    tick: 7,
    loot: createLootState(),
    rng: { STREAM_GEAR: streams.STREAM_GEAR, STREAM_FIND: streams.STREAM_FIND },
    playerClass: classId === null ? null : { classId },
    difficultySetting: setting,
    round: { roundIndex },
    progression: {
      playerX: 10,
      playerZ: 20,
      orbs: [],
      challenge: { rewardMult: 1 },
      goldRewardRemainder: 0,
    },
  };
  return { world, events, emit: { emit: (e) => void events.push(e as unknown as GameEvent) } };
}

/** A stub stream returning the queued values in order. */
function fixed(values: number[]): { nextFloat(): number } {
  let i = 0;
  return { nextFloat: () => values[i++] ?? 0.5 };
}

describe("R-23.13 STREAM_GEAR is stream index 6", () => {
  it("R-23.13: is the seventh of the streams and drawing from it leaves the other streams alone", () => {
    expect(RNG_STREAM_COUNT).toBe(8);
    expect(RNG_STREAM_NAMES[6]).toBe("STREAM_GEAR");
    const a = createRngStreams(99);
    const b = createRngStreams(99);
    for (let i = 0; i < 10; i += 1) a.STREAM_GEAR.nextFloat();
    for (const name of RNG_STREAM_NAMES.filter((n) => n !== "STREAM_GEAR")) {
      expect(a.peekState(name)).toBe(b.peekState(name));
    }
    expect(a.peekState("STREAM_GEAR")).not.toBe(b.peekState("STREAM_GEAR"));
  });
});

describe("R-23.10 rarity draw", () => {
  it("R-23.10: walks common, epic, rare, ultimate over weights 60 / 10 / 28 / 2 at round 1 Normal", () => {
    const pick = (u: number) => rollRarity(fixed([u]), 1, "normal", "common");
    expect([0, 0.59, 0.61, 0.69, 0.71, 0.97, 0.99].map(pick)).toEqual([
      "common",
      "common",
      "epic",
      "epic",
      "rare",
      "rare",
      "ultimate",
    ]);
  });
  it("R-23.10: a rarity floor raises a lower result to it, and never lowers a higher one", () => {
    expect(rollRarity(fixed([0]), 1, "normal", "epic")).toBe("epic");
    expect(rollRarity(fixed([0.99]), 1, "normal", "rare")).toBe("ultimate");
  });
  it("R-23.10: round growth and the difficulty multiplier shift weight to the non-common tiers", () => {
    // Hard, round 11: growth min(1.4, 2) × 1.4 = 1.96; total = 60 + 1.96 × 40 = 138.4; common = 60.
    expect(rollRarity(fixed([59 / 138.4]), 11, "hard", "common")).toBe("common");
    expect(rollRarity(fixed([61 / 138.4]), 11, "hard", "common")).toBe("epic");
    // Round 40 caps the growth at 2.0 (Normal): total 140, common ends at 60/140.
    expect(rollRarity(fixed([61 / 140]), 40, "normal", "common")).toBe("epic");
    expect(rollRarity(fixed([59 / 140]), 40, "normal", "common")).toBe("common");
  });
});

describe("R-23.11 slot and base draw, R-23.5 affix roll", () => {
  it("every drop is for the run's class or a universal slot, with one base per slot", () => {
    const streams = createRngStreams(5);
    const slot = createLootPickup();
    const scratch = new Array<number>(AFFIXES.length).fill(0);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i += 1) {
      expect(rollGearInto(slot, streams.STREAM_GEAR, "mage", 5, "normal", "common", scratch)).toBe(
        true,
      );
      const base = BASE_ITEMS[slot.baseIndex]!;
      expect(base.classId === undefined || base.classId === "mage").toBe(true);
      expect(base.slot).not.toBe("top");
      expect(base.slot).not.toBe("pants");
      seen.add(base.id);
    }
    expect([...seen].sort()).toEqual(
      [
        "ashweave_robe",
        "emberheart_pendant",
        "emberwood_staff",
        "moonbead_earring",
        "starlit_circlet",
        "wildgrip_gloves",
      ].sort(),
    );
  });
  it("a Warrior weapon draws its type, so both weapons appear", () => {
    const streams = createRngStreams(8);
    const slot = createLootPickup();
    const scratch = new Array<number>(AFFIXES.length).fill(0);
    const weapons = new Set<string>();
    for (let i = 0; i < 300; i += 1) {
      rollGearInto(slot, streams.STREAM_GEAR, "warrior", 1, "normal", "common", scratch);
      const base = BASE_ITEMS[slot.baseIndex]!;
      if (base.slot === "weapon") weapons.add(base.id);
    }
    expect([...weapons].sort()).toEqual(["dawnsplitter_greatsword", "ironroot_sword_shield"]);
  });
  it("affixes are distinct, exclude the implicit stat and roll q in [GEAR_AFFIX_ROLL_MIN, 1)", () => {
    const streams = createRngStreams(11);
    const slot = createLootPickup();
    const scratch = new Array<number>(AFFIXES.length).fill(0);
    for (let i = 0; i < 300; i += 1) {
      rollGearInto(slot, streams.STREAM_GEAR, "archer", 30, "hard", "ultimate", scratch);
      expect(slot.rarity).toBe("ultimate");
      expect(slot.affixCount).toBe(GEAR_AFFIX_COUNT.ultimate);
      const ids = slot.affixIndex.slice(0, slot.affixCount);
      expect(new Set(ids).size).toBe(ids.length);
      const implicit = IMPLICIT_STAT[BASE_ITEMS[slot.baseIndex]!.slot];
      for (let k = 0; k < slot.affixCount; k += 1) {
        const affix = AFFIXES[ids[k]!]!;
        expect(affix.slots).toContain(BASE_ITEMS[slot.baseIndex]!.slot);
        expect(affix.stat === implicit.stat && affix.element === implicit.element).toBe(false);
        expect(slot.affixQ[k]).toBeGreaterThanOrEqual(GEAR_AFFIX_ROLL_MIN);
        expect(slot.affixQ[k]).toBeLessThan(1);
      }
    }
  });
  it("the same seed rolls the same item (determinism)", () => {
    const roll = (seed: number): string => {
      const s = createRngStreams(seed);
      const slot = createLootPickup();
      rollGearInto(
        slot,
        s.STREAM_GEAR,
        "warrior",
        3,
        "normal",
        "common",
        new Array<number>(AFFIXES.length).fill(0),
      );
      return JSON.stringify([slot.rarity, slot.baseIndex, slot.affixIndex, slot.affixQ]);
    };
    expect(roll(42)).toBe(roll(42));
    expect(roll(42)).not.toBe(roll(43));
  });
});

describe("R-23.19 gold pickups merge", () => {
  it("a drop within GOLD_MERGE_RADIUS_M adds to the lowest-index live pickup and emits GoldMerged", () => {
    const { world, events, emit } = makeWorld(1);
    // Two imps' gold at one point, then one inside the radius, then one outside it.
    dropKillLoot(world, emit, "basic", true, 0, 0);
    dropKillLoot(world, emit, "basic", true, GOLD_MERGE_RADIUS_M - 0.01, 0);
    dropKillLoot(world, emit, "basic", true, GOLD_MERGE_RADIUS_M + 0.5, 0);
    const gold = world.loot.pickups.filter((p) => p.lootKind === "gold");
    expect(gold.map((p) => p.amount)).toEqual([60, 30]);
    expect(events.filter((e) => e.kind === "GoldMerged")).toEqual([
      { kind: "GoldMerged", tick: 7, lootIndex: gold[0]!.index, amount: 60 },
    ]);
  });
  it("R-23.19: gold has its own cap: past GOLD_PICKUP_LIVE_MAX the oldest gold pickup is collected at once", () => {
    const { world, events, emit } = makeWorld(1);
    for (let i = 0; i < GOLD_PICKUP_LIVE_MAX + 1; i += 1)
      dropKillLoot(world, emit, "basic", true, i * 5, 0);
    expect(world.loot.pickups.length).toBe(GOLD_PICKUP_LIVE_MAX);
    expect(world.loot.ledger.gold).toBe(30);
    expect(events.filter((e) => e.kind === "LootCollected").length).toBe(1);
  });
});

describe("R-23.12 loot pickups and their cap", () => {
  it("past LOOT_PICKUP_LIVE_MAX the oldest loot pickup is collected at once; gold does not count", () => {
    const { world, events, emit } = makeWorld(3);
    dropKillLoot(world, emit, "basic", true, 0, 0); // a gold pickup, outside the loot class
    for (let i = 0; i < LOOT_PICKUP_LIVE_MAX + 2; i += 1)
      dropBossLoot(world, emit, false, i * 5, 0);
    const nonGold = world.loot.pickups.filter((p) => p.lootKind !== "gold");
    expect(nonGold.length).toBe(LOOT_PICKUP_LIVE_MAX);
    expect(world.loot.pickups.some((p) => p.lootKind === "gold")).toBe(true);
    expect(events.filter((e) => e.kind === "LootCollected").length).toBeGreaterThan(0);
  });
  it("a pickup is pulled and collected by R-9.2's radius, in ascending index, into the ledger (R-23.14)", () => {
    const { world, events, emit } = makeWorld(4);
    dropKillLoot(world, emit, "basic", true, 100, 100); // far away: stays
    dropKillLoot(world, emit, "basic", true, 10.5, 20); // within the pickup radius of the player at (10, 20)
    collectLootWhere(world.loot, [], 8, emit, (p) => Math.hypot(p.x - 10, p.z - 20) <= 2.5);
    expect(world.loot.pickups.map((p) => p.x)).toEqual([100]);
    expect(world.loot.ledger.gold).toBe(30);
    expect(events.filter((e) => e.kind === "LootCollected").length).toBe(1);
  });
  it("collectAllLoot empties the ground into the ledger, oldest first (round clear and portal)", () => {
    const { world, emit } = makeWorld(5);
    dropKillLoot(world, emit, "basic", true, 100, 100);
    dropKillLoot(world, emit, "basic", true, 200, 200);
    collectAllLoot(world.loot, [], 9, emit);
    expect(world.loot.pickups.length).toBe(0);
    expect(world.loot.ledger.gold).toBe(60);
    expect(world.loot.pool.liveCount).toBe(0);
  });
  it("the pool invariant: allocate, release everything, nothing live", () => {
    const { world, emit } = makeWorld(6);
    for (let i = 0; i < 200; i += 1) dropRoundClearLoot(world, emit);
    collectAllLoot(world.loot, [], 9, emit);
    expect(world.loot.pool.liveCount).toBe(0);
    expect(world.loot.pickups.length).toBe(0);
  });
});

describe("R-23.14 the run loot ledger", () => {
  it("is frozen into a snapshot with items in collection order", () => {
    const { world, emit } = makeWorld(7);
    dropBossLoot(world, emit, true, 0, 0);
    collectAllLoot(world.loot, [], 9, emit);
    const snap = lootLedgerSnapshot(world.loot);
    expect(snap.items.length).toBe(2);
    expect(snap.gold).toBe(150);
    expect(snap.aetherCores).toBe(3);
    expect(Object.isFrozen(snap)).toBe(true);
    expect(Object.isFrozen(snap.items[0])).toBe(true);
    expect(snap.items.every((i) => i.rarity === "epic" || i.rarity === "ultimate")).toBe(true);
  });
});

describe("R-23.18 gold drops", () => {
  it("normal tiers drop only when u < GOLD_KILL_CHANCE, by tier amount, floored to at least 1", () => {
    for (const [tier, amount] of [
      ["basic", 1],
      ["fast", 1],
      ["tank", 2],
      ["ranged", 2],
      ["explosive", 2],
    ] as const) {
      const hit = makeWorld(1);
      hit.world.rng = { ...hit.world.rng, STREAM_GEAR: fixed([0.19]) };
      dropKillLoot(hit.world, hit.emit, tier, false, 0, 0);
      expect(hit.world.loot.pickups.map((p) => p.amount)).toEqual([amount]);
      const miss = makeWorld(1);
      miss.world.rng = { ...miss.world.rng, STREAM_GEAR: fixed([0.2]) };
      dropKillLoot(miss.world, miss.emit, tier, false, 0, 0);
      expect(miss.world.loot.pickups.length).toBe(0);
    }
    const easy = makeWorld(1, "archer", "easy");
    easy.world.rng = { ...easy.world.rng, STREAM_GEAR: fixed([0.1]) };
    dropKillLoot(easy.world, easy.emit, "basic", false, 0, 0); // floor(0.8) is 0, minimum 1
    expect(easy.world.loot.pickups.map((p) => p.amount)).toEqual([1]);
  });
  it("the Gilded Imp always pays its fixed gold in place of the roll; an elite always pays", () => {
    const imp = makeWorld(1, "archer", "hard");
    imp.world.rng = { ...imp.world.rng, STREAM_GEAR: fixed([0.99]) };
    dropKillLoot(imp.world, imp.emit, "basic", true, 0, 0);
    expect(imp.world.loot.pickups.map((p) => p.amount)).toEqual([42]);
    const elite = makeWorld(1);
    elite.world.rng = { STREAM_GEAR: fixed([0.99]), STREAM_FIND: fixed([0.99]) };
    dropKillLoot(elite.world, elite.emit, "elite", false, 0, 0);
    expect(elite.world.loot.pickups.map((p) => [p.lootKind, p.amount])).toEqual([
      ["gold", 8],
      ["ember_shard", 1],
    ]);
  });
  it("a round clear pays GOLD_ROUND_BASE + GOLD_ROUND_STEP × roundIndex, at the player's feet (R-23.12)", () => {
    const { world, emit } = makeWorld(2, "archer", "normal", 5);
    dropRoundClearLoot(world, emit);
    const gold = world.loot.pickups.find((p) => p.lootKind === "gold")!;
    expect(gold.amount).toBe(30);
    expect(Math.hypot(gold.x - 10, gold.z - 20)).toBeCloseTo(1.5, 9);
  });
  it("no class, no gear: a run without a class drops no item", () => {
    const { world, emit } = makeWorld(2, null);
    for (let i = 0; i < 50; i += 1) dropBossLoot(world, emit, true, 0, 0);
    expect(world.loot.pickups.some((p) => p.lootKind === "gear")).toBe(false);
  });
});

describe("R-23.9 loot sources", () => {
  it("R-23.9: a round clear drops shards of ROUND_SHARDS_BASE + floor(round / 2) and an item at ROUND_GEAR_CHANCE", () => {
    const hit = makeWorld(1, "archer", "normal", 7);
    hit.world.rng = { ...hit.world.rng, STREAM_GEAR: createRngStreams(1).STREAM_GEAR };
    let gear = 0;
    let rounds = 0;
    for (let i = 0; i < 2000; i += 1) {
      const w = makeWorld(i, "archer", "normal", 7);
      dropRoundClearLoot(w.world, w.emit);
      const shards = w.world.loot.pickups.find((p) => p.lootKind === "ember_shard");
      expect(shards!.amount).toBe(2 + 3);
      gear += w.world.loot.pickups.filter((p) => p.lootKind === "gear").length;
      rounds += 1;
    }
    expect(gear / rounds).toBeGreaterThan(0.26);
    expect(gear / rounds).toBeLessThan(0.34);
  });
  it("R-23.9: a Guardian drops one item of at least rare and one core; the final boss two items of at least epic and three cores", () => {
    const g = makeWorld(3);
    dropBossLoot(g.world, g.emit, false, 0, 0);
    const gear = g.world.loot.pickups.filter((p) => p.lootKind === "gear");
    expect(gear.length).toBe(1);
    expect(["rare", "epic", "ultimate"]).toContain(gear[0]!.rarity);
    expect(g.world.loot.pickups.find((p) => p.lootKind === "aether_core")!.amount).toBe(1);
    expect(g.world.loot.pickups.find((p) => p.lootKind === "gold")!.amount).toBe(60);
    const f = makeWorld(3);
    dropBossLoot(f.world, f.emit, true, 0, 0);
    const fg = f.world.loot.pickups.filter((p) => p.lootKind === "gear");
    expect(fg.length).toBe(2);
    for (const p of fg) expect(["epic", "ultimate"]).toContain(p.rarity);
    expect(f.world.loot.pickups.find((p) => p.lootKind === "aether_core")!.amount).toBe(3);
  });
  it("R-23.9: difficulty floors each material quantity: Easy's Guardian core is floor(1 × 0.75) = 0, so none spawns", () => {
    const e = makeWorld(3, "archer", "easy");
    dropBossLoot(e.world, e.emit, false, 0, 0);
    expect(e.world.loot.pickups.some((p) => p.lootKind === "aether_core")).toBe(false);
    const h = makeWorld(3, "archer", "hard");
    dropBossLoot(h.world, h.emit, true, 0, 0);
    expect(h.world.loot.pickups.find((p) => p.lootKind === "aether_core")!.amount).toBe(4); // floor(3 × 1.5)
  });
  it("every spawn emits LootDropped with its drop order index and kind", () => {
    const { world, events, emit } = makeWorld(9);
    dropBossLoot(world, emit, true, 3, 4);
    const dropped = events.filter((e) => e.kind === "LootDropped") as GameEvent<"LootDropped">[];
    expect(dropped.map((e) => e.lootIndex)).toEqual(dropped.map((_, i) => i));
    expect(dropped.map((e) => e.lootKind)).toEqual(["gold", "gear", "gear", "aether_core"]);
    expect(dropped[1]!.rarity).not.toBeNull();
    expect(dropped[0]!.rarity).toBeNull();
    expect(dropped[0]).toMatchObject({ amount: 150, x: 3, z: 4, tick: 7 });
  });
});

describe("R-23.9 drop tables over seeds and difficulty", () => {
  const sequence = (seed: number, setting: Setting): string => {
    const { world, emit } = makeWorld(seed, "warrior", setting, 4);
    for (let r = 0; r < 30; r += 1) {
      world.round = { roundIndex: r + 1 };
      dropRoundClearLoot(world, emit);
      collectAllLoot(world.loot, [], 1, emit);
    }
    return JSON.stringify(lootLedgerSnapshot(world.loot));
  };
  it("a fixed seed yields a fixed item sequence, and another seed a different one", () => {
    expect(sequence(77, "normal")).toBe(sequence(77, "normal"));
    expect(sequence(77, "normal")).not.toBe(sequence(78, "normal"));
  });
  it("Hard yields more items, more gold and more materials than Easy over many seeds", () => {
    const totals = (setting: Setting): { items: number; gold: number; shards: number } => {
      let items = 0;
      let gold = 0;
      let shards = 0;
      for (let seed = 1; seed <= 150; seed += 1) {
        const ledger = JSON.parse(sequence(seed, setting)) as {
          items: unknown[];
          gold: number;
          emberShards: number;
        };
        items += ledger.items.length;
        gold += ledger.gold;
        shards += ledger.emberShards;
      }
      return { items, gold, shards };
    };
    const easy = totals("easy");
    const hard = totals("hard");
    expect(hard.items).toBeGreaterThan(easy.items);
    expect(hard.gold).toBeGreaterThan(easy.gold);
    expect(hard.shards).toBeGreaterThan(easy.shards);
  });
});
