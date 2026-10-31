/**
 * Per-effect status tests (`R-8.3`, `R-8.5`, `R-8.6`, `R-8.7`, `R-7.3`; task 24).
 * Every test name contains the `R-*` it asserts.
 *
 * The discriminating rows (requirements 2–4): Slow's **both** directions,
 * Freeze's **immunity branch** (Slow present, Freeze absent), and the
 * Poison-vs-Burn **shield** asymmetry on an identical shielded target — a test
 * where both bypass (or neither) would pass trivially, so the two measured
 * numbers are asserted to differ.
 */
import { describe, expect, it } from "vitest";
import type { Element } from "@/core/content-enums";
import type { EntityHandle } from "@/core/ids";
import { createRngStreams } from "@/core/rng";
import {
  StatusContainer,
  createDamageInstance,
  runPipeline,
  type StatusWorldHooks,
} from "@/sim/combat";
import { BURN_TICK_FRACTION, BURN_DURATION_TICKS } from "@/sim/combat/status-effects/burn";
import { POISON_TICK_FRACTION, POISON_DURATION_TICKS } from "@/sim/combat/status-effects/poison";
import { SHOCK_ARC_DAMAGE_FRACTION, SHOCK_ARC_RANGE_M } from "@/sim/combat/status-effects/shock";
import { SLOW_DEFAULT_MAGNITUDE, SLOW_DURATION_TICKS } from "@/sim/combat/status-effects/slow";
import { FREEZE_DURATION_TICKS } from "@/sim/combat/status-effects/freeze";

const SOURCE = 9 as EntityHandle;
const combatRng = () => createRngStreams(7).STREAM_COMBAT;

/** Apply one instance of `kind` with the given magnitude. */
function apply(
  container: StatusContainer,
  kind: Parameters<StatusContainer["applyStatus"]>[0],
  magnitude = 0,
): void {
  container.applyStatus(kind, {
    sourceHandle: SOURCE,
    sourceDamage: 100,
    nowTick: 0,
    element: "Physical",
    magnitude,
  });
}

/** A hooks object that records damage dealt and answers nearest-enemy by range. */
function recordingHooks(near: EntityHandle | null): {
  hooks: StatusWorldHooks;
  dealt: Array<{ target: EntityHandle; amount: number; element: Element; bypass: boolean }>;
} {
  const dealt: Array<{ target: EntityHandle; amount: number; element: Element; bypass: boolean }> =
    [];
  return {
    dealt,
    hooks: {
      nearestEnemyWithin: (_h, range) =>
        range >= SHOCK_ARC_RANGE_M && near !== null ? near : null,
      dealDamageTo: (target, amount, element, bypass) =>
        dealt.push({ target, amount, element, bypass }),
    },
  };
}

describe("Slow — strongest-wins, both directions (R-8.3, R-8.4, R-8.8)", () => {
  it("R-8.4: a STRONGER Slow replaces the magnitude", () => {
    const container = new StatusContainer();
    apply(container, "Slow", 0.2);
    apply(container, "Slow", 0.5);
    expect(container.instances).toHaveLength(1);
    expect(container.instances[0]!.magnitude).toBeCloseTo(0.5, 12);
  });

  it("R-8.4: a WEAKER Slow keeps the magnitude and refreshes duration to base", () => {
    const container = new StatusContainer();
    apply(container, "Slow", 0.5);
    container.instances[0]!.remainingTicks = 10; // aged
    apply(container, "Slow", 0.2); // weaker
    expect(container.instances).toHaveLength(1);
    expect(container.instances[0]!.magnitude).toBeCloseTo(0.5, 12); // magnitude kept
    expect(container.instances[0]!.remainingTicks).toBe(SLOW_DURATION_TICKS); // refreshed
  });

  it("R-8.8: multiple Slow sources never stack — only one instance exists", () => {
    const container = new StatusContainer();
    apply(container, "Slow", SLOW_DEFAULT_MAGNITUDE);
    apply(container, "Slow", SLOW_DEFAULT_MAGNITUDE);
    expect(container.instances).toHaveLength(1);
  });
});

describe("Freeze — immunity branch (R-8.6)", () => {
  it("R-8.6: a Freeze expiry sets the immunity flag, and an incoming Freeze then becomes Slow", () => {
    const container = new StatusContainer();
    apply(container, "Freeze");
    expect(container.instances[0]!.kind).toBe("Freeze");

    // Expire the Freeze at tick 100: R-8.6 grants the flag directly after expiry.
    container.instances[0]!.remainingTicks = 1;
    container.advanceAndExpire(100, () => undefined);
    expect(container.instances).toHaveLength(0);
    expect(container.isFreezeImmune(100)).toBe(true);

    // While immune, an incoming Freeze applies Slow instead and emits no Freeze.
    container.applyStatus("Freeze", {
      sourceHandle: SOURCE,
      sourceDamage: 100,
      nowTick: 100,
      element: "Physical",
    });
    const kinds = container.instances.map((x) => x.kind);
    expect(kinds).toEqual(["Slow"]);
    expect(container.instances[0]!.magnitude).toBeCloseTo(SLOW_DEFAULT_MAGNITUDE, 12);
    expect(container.instances[0]!.remainingTicks).toBe(SLOW_DURATION_TICKS);
  });

  it("R-8.6: the immunity flag clears after FREEZE_IMMUNITY_TICKS, and Freeze applies again", () => {
    const container = new StatusContainer();
    apply(container, "Freeze");
    container.instances[0]!.remainingTicks = 1;
    container.advanceAndExpire(100, () => undefined);
    expect(container.isFreezeImmune(100)).toBe(true);
    expect(container.isFreezeImmune(280)).toBe(false); // 100 + 180 ticks
    container.applyStatus("Freeze", {
      sourceHandle: SOURCE,
      sourceDamage: 100,
      nowTick: 280,
      element: "Physical",
    });
    expect(container.instances.map((x) => x.kind)).toEqual(["Freeze"]);
  });

  it("R-8.4: a second Freeze while not immune refreshes duration rather than adding a stack", () => {
    const container = new StatusContainer();
    apply(container, "Freeze");
    container.instances[0]!.remainingTicks = 10;
    apply(container, "Freeze");
    expect(container.instances).toHaveLength(1);
    expect(container.instances[0]!.remainingTicks).toBe(FREEZE_DURATION_TICKS);
  });
});

describe("Shock — on-apply arc (R-8.3)", () => {
  it("R-8.3: Shock arcs to the nearest enemy in range for 0.5 × S Lightning", () => {
    const container = new StatusContainer();
    const arcTarget = 42 as EntityHandle;
    const { hooks, dealt } = recordingHooks(arcTarget);
    container.applyStatus(
      "Shock",
      { sourceHandle: SOURCE, sourceDamage: 80, nowTick: 0, element: "Physical" },
      hooks,
    );
    expect(dealt).toHaveLength(1);
    expect(dealt[0]!.target).toBe(arcTarget);
    expect(dealt[0]!.amount).toBeCloseTo(SHOCK_ARC_DAMAGE_FRACTION * 80, 12);
    expect(dealt[0]!.element).toBe("Lightning");
  });

  it("R-8.3: Shock applies no arc when no enemy is within SHOCK_ARC_RANGE_M", () => {
    const container = new StatusContainer();
    const { hooks, dealt } = recordingHooks(null);
    container.applyStatus(
      "Shock",
      { sourceHandle: SOURCE, sourceDamage: 80, nowTick: 0, element: "Physical" },
      hooks,
    );
    expect(dealt).toHaveLength(0);
    expect(container.instances).toHaveLength(1); // the instance still exists
  });
});

/** Build a tick damage instance exactly as the status system queues one. */
function tickInstance(target: EntityHandle, amount: number, element: Element, bypass: boolean) {
  const inst = createDamageInstance();
  inst.targetHandle = target;
  inst.element = element;
  inst.baseDamage = amount;
  inst.pctPool = 1;
  inst.ignoresAttackerPools = true;
  inst.critEligible = false;
  inst.bypassShield = bypass;
  inst.shield = 50;
  inst.healthBefore = 1000;
  return inst;
}

describe("Poison bypasses shields, Burn does not (R-7.3)", () => {
  it("R-7.3: Poison's tick bypasses the shield while Burn's is absorbed — bypass read from the effect modules", () => {
    // Drive the bypass flag through each effect module's own `onTick`, so a
    // module that passes the wrong `bypassShield` is what this test catches.
    // (A fixture that hardcodes `bypass` would pass even if the module were
    // wrong — the mirror danger `AGENTS.md` §6 warns about.)
    function tickThroughModule(kind: "Poison" | "Burn"): {
      absorbed: number;
      healthDamage: number;
    } {
      const container = new StatusContainer();
      const target = 1 as EntityHandle;
      let result = { absorbed: 0, healthDamage: 0 };
      const hooks: StatusWorldHooks = {
        nearestEnemyWithin: () => null,
        dealDamageTo: (_t, amount, element, bypass) => {
          const inst = tickInstance(target, amount, element, bypass);
          runPipeline(inst, combatRng());
          result = { absorbed: inst.absorbed, healthDamage: inst.healthDamage };
        },
      };
      container.applyStatus(
        kind,
        { sourceHandle: SOURCE, sourceDamage: 100, nowTick: 0, element: "Physical" },
        hooks,
      );
      // Advance to the kind's first tick interval: Burn 30, Poison 60.
      container.tick(kind === "Burn" ? 30 : 60, hooks);
      return result;
    }

    const poison = tickThroughModule("Poison");
    const burn = tickThroughModule("Burn");

    // Poison: shield untouched, all damage reaches health (bypass=true in the module).
    expect(poison.absorbed).toBe(0);
    expect(poison.healthDamage).toBeCloseTo(POISON_TICK_FRACTION * 100, 12);
    // Burn: shield absorbs the (small) tick entirely (bypass=false in the module).
    expect(burn.absorbed).toBeCloseTo(BURN_TICK_FRACTION * 100, 12);
    expect(burn.healthDamage).toBeCloseTo(0, 12);
    // The two numbers differ, so neither a both-bypass nor a neither-bypass
    // implementation passes this test.
    expect(poison.absorbed).not.toBeCloseTo(burn.absorbed, 12);
  });
});

describe("Periodic damage lands on the container's OWNER, not the applier (finding 92-1)", () => {
  it("R-8.5: a Burn applied to A by B≠A ticks damage onto A", () => {
    // The container belongs to the entity it sits on. Before the fix `tick`/
    // `onApply` substituted `instance.sourceHandle` (the applier) for the target,
    // so this probe saw the damage land on B (9) instead of A (3).
    const owner = 3 as EntityHandle;
    const applier = 9 as EntityHandle;
    const container = new StatusContainer(owner);
    const { hooks, dealt } = recordingHooks(null);

    container.applyStatus(
      "Burn",
      { sourceHandle: applier, sourceDamage: 100, nowTick: 0, element: "Physical" },
      hooks,
    );
    container.tick(30, hooks); // first Burn tick interval

    expect(dealt).toHaveLength(1);
    // The target assertion the existing tests never made — this is why the
    // defect survived: they checked amount and bypass, never who was hit.
    expect(dealt[0]!.target).toBe(owner);
    expect(dealt[0]!.target).not.toBe(applier);
  });

  it("R-8.5: a Poison applied to A by B≠A ticks damage onto A and bypasses shields", () => {
    const owner = 3 as EntityHandle;
    const applier = 9 as EntityHandle;
    const container = new StatusContainer(owner);
    const { hooks, dealt } = recordingHooks(null);

    container.applyStatus(
      "Poison",
      { sourceHandle: applier, sourceDamage: 100, nowTick: 0, element: "Physical" },
      hooks,
    );
    container.tick(60, hooks); // first Poison tick interval

    expect(dealt).toHaveLength(1);
    expect(dealt[0]!.target).toBe(owner);
    expect(dealt[0]!.bypass).toBe(true);
  });
});

describe("Reused tick args are rewritten per instance, not shared stale (finding 93-4)", () => {
  it("R-8.5: two Burn instances on one container both tick with their own S", () => {
    // The container reuses ONE `tickScratch` args object across instances
    // (finding 93-4: the per-instance args object + closure were removed from
    // the hot path). If the scratch were not rewritten per instance, the second
    // instance's tick would carry the first's `instance`/`tickDamage` — so the
    // two dealt amounts are asserted to differ.
    const owner = 3 as EntityHandle;
    const container = new StatusContainer(owner);
    const { hooks, dealt } = recordingHooks(null);

    container.applyStatus(
      "Burn",
      { sourceHandle: 9 as EntityHandle, sourceDamage: 100, nowTick: 0, element: "Physical" },
      hooks,
    );
    container.applyStatus(
      "Burn",
      { sourceHandle: 9 as EntityHandle, sourceDamage: 200, nowTick: 0, element: "Physical" },
      hooks,
    );
    container.tick(30, hooks); // first Burn tick interval for both

    expect(dealt).toHaveLength(2);
    // 0.05 × S for each, in creation order — a stale reused scratch would make
    // both equal.
    expect(dealt[0]!.amount).toBeCloseTo(BURN_TICK_FRACTION * 100, 12);
    expect(dealt[1]!.amount).toBeCloseTo(BURN_TICK_FRACTION * 200, 12);
    expect(dealt[0]!.target).toBe(owner);
    expect(dealt[1]!.target).toBe(owner);
  });
});

describe("Tick formulas (R-8.5)", () => {
  it("R-8.5: Burn ticks 0.05 × S per instance, Poison 0.03 × S, captured once", () => {
    expect(BURN_TICK_FRACTION).toBe(0.05);
    expect(POISON_TICK_FRACTION).toBe(0.03);
    const container = new StatusContainer();
    const { hooks, dealt } = recordingHooks(null);
    container.applyStatus(
      "Burn",
      { sourceHandle: SOURCE, sourceDamage: 200, nowTick: 0, element: "Physical" },
      hooks,
    );
    // Advance to the Burn tick interval (0.5 s = 30 ticks).
    container.tick(30, hooks);
    expect(dealt).toHaveLength(1);
    expect(dealt[0]!.amount).toBeCloseTo(0.05 * 200, 12);

    const poison = new StatusContainer();
    const p = recordingHooks(null);
    poison.applyStatus(
      "Poison",
      { sourceHandle: SOURCE, sourceDamage: 200, nowTick: 0, element: "Physical" },
      p.hooks,
    );
    poison.tick(60, p.hooks); // 1.0 s = 60 ticks
    expect(p.dealt[0]!.amount).toBeCloseTo(0.03 * 200, 12);
    expect(p.dealt[0]!.bypass).toBe(true); // Poison bypasses shields (R-7.3)
    expect(dealt[0]!.bypass).toBe(false); // Burn does not
  });

  it("R-8.5: durations match the roster (Burn 4.0 s, Poison 6.0 s)", () => {
    expect(BURN_DURATION_TICKS).toBe(240);
    expect(POISON_DURATION_TICKS).toBe(360);
  });
});
