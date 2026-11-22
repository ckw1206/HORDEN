/**
 * The Lodestone and the Mending Sigil drops (`R-23.29`–`R-23.31`, `DECISIONS.md` D-578): the
 * elite and boss rolls, their gear-chance scaling, the one-shot vacuum of everything on the
 * ground, the 30 m/s flight and the sigil's run ledger.
 */
import { describe, expect, it } from "vitest";
import { createRngStreams } from "@/core/rng";
import {
  collectAllLoot,
  collectLootWhere,
  createLootState,
  dropBossLoot,
  dropKillLoot,
  dropOneFind,
  dropRoundClearLoot,
  lootLedgerSnapshot,
  type LootWorld,
} from "@/sim/loot";
import { lootProjection } from "@/sim/hash/loot-fold";
import { stepOrbMagnetAndPickup, type OrbState } from "@/sim/progression";
import {
  LODESTONE_CHANCE,
  LODESTONE_PULL_SPEED_MPS,
  LOOT_GEAR_CHANCE_MULT,
  LOOT_PICKUP_LIVE_MAX,
  SIGIL_FINAL_BOSS_CHANCE,
  SIGIL_GUARDIAN_CHANCE,
} from "@/content/gear";
import type { GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";

type Setting = "easy" | "normal" | "hard";
type MutableWorld = { -readonly [K in keyof LootWorld]: LootWorld[K] };

const DT = 1 / 60;

function orb(x: number, z: number): OrbState {
  return { value: 1, healAmount: 0, magnetState: "idle", x, y: 0, z };
}

function makeWorld(
  seed: number,
  setting: Setting = "normal",
  orbs: OrbState[] = [],
): { world: MutableWorld; events: GameEvent[]; emit: EventSink } {
  const streams = createRngStreams(seed);
  const events: GameEvent[] = [];
  const world: MutableWorld = {
    tick: 7,
    loot: createLootState(),
    rng: { STREAM_GEAR: streams.STREAM_GEAR, STREAM_FIND: streams.STREAM_FIND },
    playerClass: { classId: "archer" },
    difficultySetting: setting,
    round: { roundIndex: 1 },
    progression: {
      playerX: 0,
      playerZ: 0,
      orbs,
      challenge: { rewardMult: 1 },
      goldRewardRemainder: 0,
    },
  };
  return { world, events, emit: { emit: (e) => void events.push(e as unknown as GameEvent) } };
}

function droppedKinds(events: GameEvent[]): string[] {
  return (events.filter((e) => e.kind === "LootDropped") as GameEvent<"LootDropped">[]).map(
    (e) => e.lootKind,
  );
}

/**
 * Run `drop` with `STREAM_GEAR` answering 0.5 to every draw and `STREAM_FIND` answering `find`.
 * The source's one `STREAM_FIND` draw is its Lodestone or sigil roll (`R-23.33`), so this pins
 * its threshold exactly whatever the gear draws were.
 */
function withFindDraw(
  setting: Setting,
  find: number,
  drop: (world: MutableWorld, emit: EventSink) => void,
): string[] {
  let finds = 0;
  const pinned = makeWorld(1, setting);
  pinned.world.rng = {
    STREAM_GEAR: { nextFloat: () => 0.5 },
    STREAM_FIND: {
      nextFloat: () => {
        finds += 1;
        return find;
      },
    },
  };
  drop(pinned.world, pinned.emit);
  expect(finds).toBe(1);
  return droppedKinds(pinned.events);
}

const elite = (world: MutableWorld, emit: EventSink) =>
  dropKillLoot(world, emit, "elite", false, 5, 5);
const guardian = (world: MutableWorld, emit: EventSink) => dropBossLoot(world, emit, false, 5, 5);
const finalBoss = (world: MutableWorld, emit: EventSink) => dropBossLoot(world, emit, true, 5, 5);

describe("R-23.32 constants of the Lodestone and sigil rules", () => {
  it("R-23.32: match the rulebook's table", () => {
    expect(LODESTONE_CHANCE).toBe(0.04);
    expect(LODESTONE_PULL_SPEED_MPS).toBe(30);
    expect(SIGIL_FINAL_BOSS_CHANCE).toBe(0.08);
    expect(SIGIL_GUARDIAN_CHANCE).toBe(0.02);
  });
});

describe("R-23.29 the Lodestone rolls on an elite death, scaled like a gear chance", () => {
  it("R-23.29: the elite's STREAM_FIND draw drops a Lodestone below LODESTONE_CHANCE × LOOT_GEAR_CHANCE_MULT, per setting", () => {
    for (const setting of ["easy", "normal", "hard"] as const) {
      const chance = LODESTONE_CHANCE * LOOT_GEAR_CHANCE_MULT[setting];
      expect(withFindDraw(setting, chance - 1e-9, elite)).toContain("lodestone");
      expect(withFindDraw(setting, chance + 1e-9, elite)).not.toContain("lodestone");
    }
    // Easy's 0.032 and Hard's 0.05 differ from Normal's 0.04, so the multiplier is applied.
    expect(withFindDraw("easy", 0.035, elite)).not.toContain("lodestone");
    expect(withFindDraw("normal", 0.035, elite)).toContain("lodestone");
    expect(withFindDraw("normal", 0.045, elite)).not.toContain("lodestone");
    expect(withFindDraw("hard", 0.045, elite)).toContain("lodestone");
  });

  it("R-23.29: over many seeded elite deaths the Lodestone comes at about its scaled chance", () => {
    const N = 20_000;
    const rate = (setting: Setting): number => {
      const { world, events, emit } = makeWorld(0x10de, setting);
      for (let i = 0; i < N; i += 1) {
        dropKillLoot(world, emit, "elite", false, 0, 0);
        collectAllLoot(world.loot, world.progression.orbs, 1, emit);
      }
      return droppedKinds(events).filter((k) => k === "lodestone").length / N;
    };
    for (const setting of ["easy", "normal", "hard"] as const) {
      const p = LODESTONE_CHANCE * LOOT_GEAR_CHANCE_MULT[setting];
      const sigma = Math.sqrt((p * (1 - p)) / N);
      expect(Math.abs(rate(setting) - p), setting).toBeLessThan(4 * sigma);
    }
  });

  it("R-23.29: no other source drops a Lodestone", () => {
    const { world, events, emit } = makeWorld(3);
    for (let i = 0; i < 500; i += 1) {
      dropKillLoot(world, emit, "basic", false, 0, 0);
      dropKillLoot(world, emit, "tank", false, 0, 0);
      dropBossLoot(world, emit, i % 2 === 0, 0, 0);
      dropRoundClearLoot(world, emit);
      collectAllLoot(world.loot, world.progression.orbs, 1, emit);
    }
    expect(droppedKinds(events)).not.toContain("lodestone");
  });
});

describe("R-23.31 Mending Sigil drops from bosses", () => {
  it("R-23.31: the boss's STREAM_FIND draw drops a sigil below its boss's chance, with no difficulty multiplier", () => {
    for (const setting of ["easy", "normal", "hard"] as const) {
      expect(withFindDraw(setting, SIGIL_FINAL_BOSS_CHANCE - 1e-9, finalBoss)).toContain(
        "mending_sigil",
      );
      expect(withFindDraw(setting, SIGIL_FINAL_BOSS_CHANCE + 1e-9, finalBoss)).not.toContain(
        "mending_sigil",
      );
      expect(withFindDraw(setting, SIGIL_GUARDIAN_CHANCE - 1e-9, guardian)).toContain(
        "mending_sigil",
      );
      expect(withFindDraw(setting, SIGIL_GUARDIAN_CHANCE + 1e-9, guardian)).not.toContain(
        "mending_sigil",
      );
    }
  });

  it("R-23.31: over many seeded boss deaths the sigil comes at about 8% (final) and 2% (Guardian or Survival)", () => {
    const N = 20_000;
    const rate = (final: boolean): number => {
      const { world, events, emit } = makeWorld(0x5161);
      for (let i = 0; i < N; i += 1) {
        dropBossLoot(world, emit, final, 0, 0);
        collectAllLoot(world.loot, world.progression.orbs, 1, emit);
      }
      return droppedKinds(events).filter((k) => k === "mending_sigil").length / N;
    };
    for (const [final, p] of [
      [true, SIGIL_FINAL_BOSS_CHANCE],
      [false, SIGIL_GUARDIAN_CHANCE],
    ] as const) {
      const sigma = Math.sqrt((p * (1 - p)) / N);
      expect(Math.abs(rate(final) - p)).toBeLessThan(4 * sigma);
    }
  });

  it("R-23.31, R-23.14: a collected sigil enters the run ledger and its frozen copy; a Lodestone is never banked", () => {
    const { world, emit } = makeWorld(4);
    dropOneFind(world, emit, "mending_sigil", 0, 0);
    dropOneFind(world, emit, "mending_sigil", 0, 0);
    dropOneFind(world, emit, "lodestone", 0, 0);
    collectAllLoot(world.loot, world.progression.orbs, 9, emit);
    const snap = lootLedgerSnapshot(world.loot);
    expect(snap.mendingSigils).toBe(2);
    expect(snap).toEqual({ items: [], emberShards: 0, aetherCores: 0, gold: 0, mendingSigils: 2 });
  });
});

describe("R-23.30 the vacuum: everything on the ground, once", () => {
  /** A world with three orbs (one a heal globe) and gold, shards and gear far from the player. */
  function groundWorld() {
    const orbs = [orb(40, 0), orb(0, -25), { ...orb(-30, 10), value: 0, healAmount: 15 }];
    const w = makeWorld(11, "normal", orbs);
    dropKillLoot(w.world, w.emit, "basic", true, 50, 50); // gold
    dropBossLoot(w.world, w.emit, false, -60, 20); // gold, gear, a core
    return { ...w, orbs };
  }
  const near = (p: { x: number; z: number }) => Math.hypot(p.x, p.z) <= 2.5;

  it("R-23.30: collecting a Lodestone marks every orb, heal globe and loot pickup on the ground", () => {
    const { world, emit, orbs } = groundWorld();
    const before = world.loot.pickups.length;
    dropOneFind(world, emit, "lodestone", 0, 0);
    expect(orbs.every((o) => o.magnetState === "idle")).toBe(true);
    collectLootWhere(world.loot, world.progression.orbs, 8, emit, near);
    expect(world.loot.pickups.length).toBe(before);
    expect(world.loot.pickups.every((p) => p.magnetState === "vacuumed")).toBe(true);
    expect(orbs.map((o) => o.magnetState)).toEqual(["vacuumed", "vacuumed", "vacuumed"]);
  });

  it("R-23.30: pickups and orbs that spawn after the collection are not pulled", () => {
    const { world, emit, orbs } = groundWorld();
    dropOneFind(world, emit, "lodestone", 0, 0);
    collectLootWhere(world.loot, world.progression.orbs, 8, emit, near);
    const marked = world.loot.pickups.length;
    dropKillLoot(world, emit, "basic", true, 70, -70);
    orbs.push(orb(35, 35));
    collectLootWhere(world.loot, world.progression.orbs, 9, emit, near);
    expect(world.loot.pickups.slice(marked).map((p) => p.magnetState)).toEqual(["idle"]);
    expect(orbs[3]!.magnetState).toBe("idle");
  });

  it("R-23.30: without a Lodestone a collection marks nothing", () => {
    const { world, emit, orbs } = groundWorld();
    dropKillLoot(world, emit, "basic", true, 0, 0); // gold at the feet
    collectLootWhere(world.loot, world.progression.orbs, 8, emit, near);
    expect(world.loot.pickups.every((p) => p.magnetState === "idle")).toBe(true);
    expect(orbs.every((o) => o.magnetState === "idle")).toBe(true);
  });

  it("R-23.30, R-23.12: a Lodestone taken by a round clear marks the orbs, never the clear's own drops", () => {
    const { world, emit, orbs } = groundWorld();
    dropOneFind(world, emit, "lodestone", 90, 90);
    collectAllLoot(world.loot, world.progression.orbs, 8, emit);
    dropRoundClearLoot(world, emit);
    expect(world.loot.pickups.length).toBeGreaterThan(0);
    expect(world.loot.pickups.every((p) => p.magnetState === "idle")).toBe(true);
    expect(orbs.every((o) => o.magnetState === "vacuumed")).toBe(true);
  });

  it("R-23.30, R-23.19: gold dropped near a vacuumed gold pickup spawns its own idle pickup, not a merge", () => {
    const { world, emit, events } = makeWorld(13);
    dropKillLoot(world, emit, "basic", true, 40, 0); // the imp's gold
    dropOneFind(world, emit, "lodestone", 0, 0);
    collectLootWhere(world.loot, world.progression.orbs, 8, emit, near);
    const old = world.loot.pickups[0]!;
    const oldAmount = old.amount;
    expect([old.lootKind, old.magnetState]).toEqual(["gold", "vacuumed"]);
    dropKillLoot(world, emit, "basic", true, 40.2, 0); // inside GOLD_MERGE_RADIUS_M
    const gold = world.loot.pickups.filter((p) => p.lootKind === "gold");
    expect(gold.length).toBe(2);
    expect(old.amount).toBe(oldAmount);
    expect([gold[1]!.x, gold[1]!.magnetState]).toEqual([40.2, "idle"]);
    expect(events.some((e) => e.kind === "GoldMerged")).toBe(false);
  });

  it("R-23.30, R-23.12: a Lodestone collected by the live cap marks what was there, not the drop that pushed it out", () => {
    const orbs = [orb(20, 0)];
    const { world, emit } = makeWorld(12, "normal", orbs);
    dropOneFind(world, emit, "lodestone", 90, 90); // the oldest loot pickup
    for (let i = 1; i < LOOT_PICKUP_LIVE_MAX; i += 1)
      dropOneFind(world, emit, "mending_sigil", i, 30);
    expect(world.loot.pickups.filter((p) => p.lootKind !== "gold").length).toBe(
      LOOT_PICKUP_LIVE_MAX,
    );
    dropKillLoot(world, emit, "elite", false, -40, -40); // spawns past the cap
    const last = world.loot.pickups[world.loot.pickups.length - 1]!;
    expect(world.loot.pickups.some((p) => p.lootKind === "lodestone")).toBe(false);
    expect(last.magnetState).toBe("idle");
    expect(
      world.loot.pickups.filter((p) => p.x > 0).every((p) => p.magnetState === "vacuumed"),
    ).toBe(true);
    expect(orbs[0]!.magnetState).toBe("vacuumed");
  });

  it("R-23.30: a vacuumed pickup flies straight at the player at LODESTONE_PULL_SPEED_MPS, ignoring the magnet radius", () => {
    const step = LODESTONE_PULL_SPEED_MPS * DT;
    const far = { ...orb(30, 40), magnetState: "vacuumed" as const }; // 50 m out
    const idle = orb(30, 40);
    for (let t = 1; t <= 10; t += 1) {
      expect(stepOrbMagnetAndPickup(far, 0, 0, 0, DT)).toBe(false);
      expect(Math.hypot(far.x, far.z)).toBeCloseTo(50 - step * t, 9);
    }
    expect(far.x / far.z).toBeCloseTo(30 / 40, 12); // on the straight line
    stepOrbMagnetAndPickup(idle, 0, 0, 0, DT);
    expect([idle.x, idle.z, idle.magnetState]).toEqual([30, 40, "idle"]); // the magnet does not reach
    expect(step).toBe(0.5);
  });

  it("R-23.30: the last step lands on the player and the pickup is collected that tick", () => {
    const close = { ...orb(0.3, 0), magnetState: "vacuumed" as const };
    expect(stepOrbMagnetAndPickup(close, 0, 0, -0.99, DT)).toBe(true); // pickup radius 0.025 m
    expect([close.x, close.z]).toEqual([0, 0]);
  });

  it("R-23.30, R-16.5: the vacuumed state is folded into the loot projection", () => {
    const a = groundWorld();
    const b = groundWorld();
    b.world.loot.pickups[0]!.magnetState = "vacuumed";
    expect(lootProjection(a.world.loot)).not.toEqual(lootProjection(b.world.loot));
  });

  it("R-23.30: the pool resets a vacuumed slot when it is taken again (the pool invariant)", () => {
    const { world, emit } = groundWorld();
    dropOneFind(world, emit, "lodestone", 0, 0);
    collectLootWhere(world.loot, world.progression.orbs, 8, emit, near);
    const released = [...world.loot.pickups];
    expect(released.every((p) => p.magnetState === "vacuumed")).toBe(true);
    collectAllLoot(world.loot, world.progression.orbs, 9, emit);
    expect(world.loot.pool.liveCount).toBe(0);
    expect(world.loot.pickups.length).toBe(0);
    // Take every slot straight from the pool: the reset on acquire clears the vacuumed state.
    const taken = [];
    for (let s = world.loot.pool.acquire(); s !== null; s = world.loot.pool.acquire())
      taken.push(s);
    expect(taken).toEqual(expect.arrayContaining(released));
    expect(taken.every((p) => p.magnetState === "idle")).toBe(true);
  });
});

describe("R-23.33 the find rolls leave STREAM_GEAR exactly as it was without them", () => {
  /**
   * The `STREAM_GEAR` draws each source call takes, recorded from the loot sources as they were
   * before the Lodestone and the sigil existed, for the script below at seed 0x5eed: per round
   * of the loop an elite death, a Guardian death every tenth round, a Basic death; then the
   * final boss. Equal counts from the same seed are equal draws.
   */
  const GEAR_DRAWS_WITHOUT_FINDS: Readonly<Record<Setting, string>> = {
    easy: "1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,5,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,5,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,16",
    normal:
      "1,1,1,1,5,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,5,1,1,1,1,1,1,1,1,1,7,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,10,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,8,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,16",
    hard: "1,1,1,1,5,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,5,1,1,1,1,1,1,1,1,1,7,1,1,6,1,1,1,1,1,1,1,9,1,1,1,1,1,1,1,5,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,6,1,16",
  };

  it("R-23.33, R-23.13: every source call takes the STREAM_GEAR draws it took before the finds, and each elite or boss death one STREAM_FIND draw", () => {
    for (const setting of ["easy", "normal", "hard"] as const) {
      const streams = createRngStreams(0x5eed);
      let gear = 0;
      let find = 0;
      const { world, emit } = makeWorld(0x5eed, setting);
      world.round = { roundIndex: 3 };
      world.rng = {
        STREAM_GEAR: {
          nextFloat: () => {
            gear += 1;
            return streams.STREAM_GEAR.nextFloat();
          },
        },
        STREAM_FIND: {
          nextFloat: () => {
            find += 1;
            return streams.STREAM_FIND.nextFloat();
          },
        },
      };
      const gearCounts: number[] = [];
      const findCounts: number[] = [];
      const expectedFinds: number[] = [];
      const step = (drop: () => void, finds: number): void => {
        gear = 0;
        find = 0;
        drop();
        gearCounts.push(gear);
        findCounts.push(find);
        expectedFinds.push(finds);
      };
      for (let i = 0; i < 60; i += 1) {
        step(() => dropKillLoot(world, emit, "elite", false, 1, 1), 1);
        if (i % 10 === 9) step(() => dropBossLoot(world, emit, false, 1, 1), 1);
        step(() => dropKillLoot(world, emit, "basic", false, 1, 1), 0);
        collectAllLoot(world.loot, world.progression.orbs, 9, emit);
      }
      step(() => dropBossLoot(world, emit, true, 1, 1), 1);
      expect(gearCounts.join(","), setting).toBe(GEAR_DRAWS_WITHOUT_FINDS[setting]);
      expect(findCounts, setting).toEqual(expectedFinds);
    }
  });
});
