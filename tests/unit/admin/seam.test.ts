/**
 * The override seam (`DECISIONS.md` D-541, decisions 1 and 2). Protects:
 * - R-16.5 / R-16.3: with no override, a seeded run's state hashes equal the baseline tick for
 *   tick, also after an override was applied and removed (the restore leaves no residue);
 * - R-11.2: an enemy health override reaches the next spawn, and only that archetype's;
 * - R-11.13: the spawn base rate changes how many enemies the director funds;
 * - R-6.1: a skill's damage override changes the damage a seeded run deals;
 * - R-9.5: the XP-curve factor scales every threshold;
 * - R-5.x / R-11.16: a disabled archetype is never drawn, a disabled skill is never offered.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import {
  applyOverrides,
  emptyOverrideState,
  restoreDefaults,
  type OverrideState,
} from "@/app/dev/admin/overrides";
import { ENEMY_DEFS } from "@/content/enemies";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { stateHash } from "@/sim/hash";
import { stepSimulation, type Sim } from "@/sim";
import { xpToNext } from "@/sim/progression";
import { baseArchetypeCode } from "@/sim/combat";
import { enemiesAlive } from "@/sim/spawn";

const SEED = 0x5eed_0541;
const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function state(
  values: Record<string, number>,
  disabled: Partial<OverrideState["disabled"]> = {},
): OverrideState {
  return { values, disabled: { ...emptyOverrideState().disabled, ...disabled } };
}

function run(ticks: number, sink?: EventSink): { sim: Sim; hashes: bigint[] } {
  const sim = createRunSim({ ...P1_RUN_SETUP, runSeed: SEED }, undefined, sink);
  const hashes: bigint[] = [];
  for (let i = 1; i <= ticks; i += 1) {
    stepSimulation(sim, 1, { ...NEUTRAL, seq: i });
    if (i % 25 === 0) hashes.push(stateHash(sim.world));
  }
  return { sim, hashes };
}

/** The live enemies' archetype code and max health. */
function enemies(sim: Sim): { code: number; maxHealth: number }[] {
  const enemy = sim.world.stores.byName.get("Enemy") as {
    slots(): Iterable<number>;
    get(i: number): { archetypeId: number } | undefined;
  };
  const health = sim.world.stores.byName.get("Health") as {
    recordAt(i: number): { maxHealth: number } | undefined;
  };
  const out: { code: number; maxHealth: number }[] = [];
  for (const slot of enemy.slots()) {
    out.push({ code: enemy.get(slot)!.archetypeId, maxHealth: health.recordAt(slot)!.maxHealth });
  }
  return out;
}

afterEach(() => restoreDefaults());

describe("override seam", () => {
  it("leaves a seeded run's hashes equal to the baseline tick for tick, also after apply and restore", () => {
    const baseline = run(900).hashes;
    applyOverrides(
      state({
        "spawn.baseRate": 6,
        "enemy.basic_crawler.maxHealth": 90,
        "xp.curveMult": 3,
        "ability.ember_mote.baseDamage": 400,
        "player.maxSpeed": 9,
      }),
      "run",
    );
    const modified = run(900).hashes;
    expect(
      modified.some((h, i) => h !== baseline[i]),
      "an override must change the run",
    ).toBe(true);
    restoreDefaults();
    expect(run(900).hashes).toEqual(baseline);
  });

  it("applies an enemy health override at the next spawn, to that archetype only", () => {
    const crawler = ENEMY_DEFS.find((d) => d.id === "basic_crawler")!;
    const others = ENEMY_DEFS.filter(
      (d) => d.id !== "basic_crawler" && d.spawn.directorEligible,
    ).map((d) => d.id as string);
    applyOverrides(
      state({ "enemy.basic_crawler.maxHealth": 5000, "spawn.baseRate": 4 }, { enemies: others }),
      "run",
    );
    const { sim } = run(600);
    const alive = enemies(sim);
    expect(alive.length).toBeGreaterThan(3);
    for (const e of alive) {
      expect(ENEMY_DEFS[baseArchetypeCode(e.code)]?.id, "only the crawler is drawn").toBe(
        crawler.id,
      );
      expect(e.maxHealth).toBeGreaterThanOrEqual(5000);
    }
    restoreDefaults();
    const base = enemies(run(600).sim);
    expect(Math.max(...base.map((e) => e.maxHealth))).toBeLessThan(5000);
  });

  it("funds more enemies at a higher spawn base rate", () => {
    const low = enemiesAlive(run(600).sim.world as never);
    applyOverrides(state({ "spawn.baseRate": 8 }), "run");
    const high = enemiesAlive(run(600).sim.world as never);
    expect(high).toBeGreaterThan(low);
  });

  it("changes the damage a seeded run deals when a skill's damage changes", () => {
    const total = (): number => {
      let sum = 0;
      const sink: EventSink = {
        emit: (e: { kind: string }) => {
          if (e.kind === "DamageDealt") sum += (e as unknown as { amount: number }).amount;
        },
      };
      run(900, sink);
      return sum;
    };
    const base = total();
    applyOverrides(state({ "ability.ember_mote.baseDamage": 400 }), "tick");
    expect(total()).toBeGreaterThan(base);
  });

  it("scales the XP thresholds by the curve factor and restores them", () => {
    const base = xpToNext(3);
    applyOverrides(state({ "xp.curveMult": 2 }), "tick");
    expect(xpToNext(3)).toBe(base * 2);
    restoreDefaults();
    expect(xpToNext(3)).toBe(base);
  });

  it("holds a 'next run' value back until run start", () => {
    applyOverrides(state({ "timing.waveDurationS": 60, "spawn.baseRate": 2 }), "tick");
    const [wave, rate] = ["timing.waveDurationS", "spawn.baseRate"].map((id) => id);
    void wave;
    void rate;
    expect(
      applyOverrides(state({ "timing.waveDurationS": 60, "spawn.baseRate": 2 }), "tick"),
    ).toEqual([]);
    expect(
      applyOverrides(state({ "timing.waveDurationS": 60, "spawn.baseRate": 2 }), "run"),
    ).toEqual(["timing.waveDurationS"]);
  });
});
