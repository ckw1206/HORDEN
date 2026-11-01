/**
 * `R-12.8` / `R-12.12` / `R-12.13` / `R-5.14` — arena mechanics, the summon
 * budget, and the death/reward sequence (`06` §9.5–§9.8; `15` §5 M4's T13).
 *
 * Three properties get deliberate negative coverage:
 * - **`R-12.8`'s slam erupts exactly once, after its wind-up** — asserted by
 *   stepping to just before the wind-up ends (no eruption) and then across it
 *   (exactly one), then again (no second eruption).
 * - **`R-12.12`'s two caps are different ceilings** — asserted by exhausting the
 *   boss cap while the world has room, then the world cap while the boss has
 *   room. A single-cap test cannot tell them apart.
 * - **`R-5.14`'s "rewards granted once"** — asserted by calling the resolver on
 *   many ticks in a row and requiring exactly one grant. This is the defect a
 *   latch exists for: the FSM's `DEAD` state is observable on every tick.
 */

import { describe, expect, it } from "vitest";
import { secondsToTicks } from "@/core/time";
import type { EntityHandle } from "@/core/ids";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import {
  BOSS_SUMMON_CAP,
  RIFT_EMIT_COUNT,
  RIFT_SPAWN_INTERVAL_S,
  SLAM_ZONE_RADIUS_M,
  SLAM_ZONE_WINDUP_S,
  finalbossRootheart,
  guardianRootbeast,
} from "@/content/bosses";
import { tierEssenceValue } from "@/content/enemies";
import {
  armBossRift,
  clampBudgetToCap,
  createArenaState,
  createBossRewardState,
  emitBossDefeated,
  emitBossDied,
  isBudgetWithinCap,
  raisePhaseHazards,
  raiseSlamZone,
  resolveBossRewards,
  resolveSummon,
  stepArena,
  summonHeadroom,
} from "@/sim/boss";

/**
 * A capturing event sink (lane S), matching `EventSink`'s generic `emit`
 * signature. Typing `emit` non-generically would be assignable in the other
 * direction but not this one, and the narrower form is what the emitters take.
 */
function capturingSink(): EventSink & { readonly events: GameEvent[] } {
  const events: GameEvent[] = [];
  return {
    events,
    emit<K extends EventKind>(event: GameEvent<K>): void {
      events.push(event);
    },
  };
}

const slamMechanic = guardianRootbeast.arenaMechanics.find((m) => m.kind === "slamZone")!;
const riftMechanic = finalbossRootheart.arenaMechanics.find((m) => m.kind === "bossRift")!;

describe("R-12.8 — slamZone erupts after its wind-up, exactly once", () => {
  it("creates the hazard in its telegraph phase, not erupted", () => {
    const arena = createArenaState();
    const hazard = raiseSlamZone(arena, 4, -2, slamMechanic);
    expect(hazard.erupted).toBe(false);
    expect(hazard.windupTicksLeft).toBe(secondsToTicks(SLAM_ZONE_WINDUP_S));
    expect(hazard.radiusM).toBe(SLAM_ZONE_RADIUS_M);
    expect(arena.hazards).toHaveLength(1);
  });

  it("does NOT erupt before the wind-up elapses, then erupts exactly once", () => {
    const arena = createArenaState();
    raiseSlamZone(arena, 0, 0, slamMechanic);
    const total = secondsToTicks(SLAM_ZONE_WINDUP_S);

    // One tick short: no eruption (the negative direction).
    let eruptedSoFar = 0;
    for (let i = 0; i < total - 1; i += 1) {
      eruptedSoFar += stepArena(arena, 1).erupted.length;
    }
    expect(eruptedSoFar).toBe(0);
    expect(arena.hazards).toHaveLength(1);

    // The final tick: exactly one eruption.
    const final = stepArena(arena, 1);
    expect(final.erupted).toHaveLength(1);
    expect(final.erupted[0]!.erupted).toBe(true);

    // And the hazard is consumed: no second eruption on later ticks.
    expect(stepArena(arena, 1).erupted).toHaveLength(0);
    expect(arena.hazards).toHaveLength(0);
  });

  it("reports whether a telegraph is visible while the hazard waits", () => {
    const arena = createArenaState();
    raiseSlamZone(arena, 0, 0, slamMechanic);
    // R-12.6: the indicator is visible for the whole wind-up.
    expect(stepArena(arena, 1).telegraphActive).toBe(true);
  });

  it("carries the R-12.8 damage and Fire element on the eruption", () => {
    const arena = createArenaState();
    const hazard = raiseSlamZone(arena, 1, 1, slamMechanic);
    expect(hazard.damage).toBe(slamMechanic.damage);
    expect(hazard.element).toBe("Fire");
  });

  it("a hazard hook's radius override wins over the mechanic's", () => {
    const arena = createArenaState();
    const hazard = raiseSlamZone(arena, 0, 0, slamMechanic, { kind: "slamZone", radiusM: 9 });
    expect(hazard.radiusM).toBe(9);
  });
});

describe("R-12.8 — bossRift emits on its interval", () => {
  it("arms at one interval and emits RIFT_EMIT_COUNT adds", () => {
    const arena = createArenaState();
    armBossRift(arena, riftMechanic);
    expect(arena.riftTicksLeft).toBe(secondsToTicks(RIFT_SPAWN_INTERVAL_S));

    let emissions = 0;
    let lastCount = 0;
    for (let i = 0; i < secondsToTicks(RIFT_SPAWN_INTERVAL_S); i += 1) {
      const r = stepArena(arena, 1);
      if (r.riftEmission !== null) {
        emissions += 1;
        lastCount = r.riftEmission.count;
      }
    }
    expect(emissions).toBe(1);
    expect(lastCount).toBe(RIFT_EMIT_COUNT);
  });

  it("re-arms after emitting, so it fires repeatedly", () => {
    const arena = createArenaState();
    armBossRift(arena, riftMechanic);
    let emissions = 0;
    const span = secondsToTicks(RIFT_SPAWN_INTERVAL_S) * 3;
    for (let i = 0; i < span; i += 1) {
      if (stepArena(arena, 1).riftEmission !== null) emissions += 1;
    }
    expect(emissions).toBe(3);
  });

  it("raises no hazard when disarmed", () => {
    const arena = createArenaState();
    for (let i = 0; i < 100; i += 1) {
      expect(stepArena(arena, 1).riftEmission).toBeNull();
    }
  });
});

describe("R-12.5 — phase-entry hazards", () => {
  it("raises the phase's hooks at the player's position", () => {
    const arena = createArenaState();
    const lookup = (kind: string) => guardianRootbeast.arenaMechanics.find((m) => m.kind === kind);
    raisePhaseHazards(arena, [{ kind: "slamZone" }], 7, -3, lookup);
    expect(arena.hazards).toHaveLength(1);
    expect(arena.hazards[0]!.x).toBe(7);
    expect(arena.hazards[0]!.z).toBe(-3);
  });

  it("a bossRift hook arms the spawner instead of creating a hazard", () => {
    const arena = createArenaState();
    const lookup = (kind: string) => finalbossRootheart.arenaMechanics.find((m) => m.kind === kind);
    raisePhaseHazards(arena, [{ kind: "bossRift" }], 0, 0, lookup);
    expect(arena.hazards).toHaveLength(0);
    expect(arena.riftMechanic).not.toBeNull();
  });

  it("an unknown mechanic is skipped rather than throwing", () => {
    const arena = createArenaState();
    raisePhaseHazards(arena, [{ kind: "slamZone" }], 0, 0, () => undefined);
    expect(arena.hazards).toHaveLength(0);
  });
});

describe("R-12.12 — the summon cap, and the second cap it composes with (R-11.14)", () => {
  it("grants the full request when both ceilings have room", () => {
    const r = resolveSummon({ requested: 3, enemyDefId: null }, 0, 0);
    expect(r.granted).toBe(3);
    expect(r.limitedByBossCap).toBe(false);
    expect(r.limitedByWorldCap).toBe(false);
  });

  it("is bounded by the BOSS cap when the boss is nearly full", () => {
    // 11 of 12 living adds ⇒ headroom 1, well inside the world cap.
    const r = resolveSummon({ requested: 6, enemyDefId: null }, BOSS_SUMMON_CAP - 1, 0);
    expect(r.granted).toBe(1);
    expect(r.limitedByBossCap).toBe(true);
    expect(r.limitedByWorldCap).toBe(false);
  });

  it("is bounded by the WORLD cap when the arena is nearly full (R-11.14)", () => {
    // The boss has full headroom; the world is one short.
    const r = resolveSummon({ requested: 6, enemyDefId: null }, 0, MAX_ENEMIES_ALIVE - 1);
    expect(r.granted).toBe(1);
    expect(r.limitedByWorldCap).toBe(true);
    expect(r.limitedByBossCap).toBe(false);
  });

  it("never exceeds either cap, and never goes negative past one", () => {
    expect(summonHeadroom(BOSS_SUMMON_CAP, 0)).toBe(0);
    expect(summonHeadroom(BOSS_SUMMON_CAP + 5, 0)).toBe(0);
    expect(summonHeadroom(0, MAX_ENEMIES_ALIVE + 10)).toBe(0);
    const r = resolveSummon({ requested: 5, enemyDefId: null }, BOSS_SUMMON_CAP, MAX_ENEMIES_ALIVE);
    expect(r.granted).toBe(0);
  });

  it("a non-positive request grants nothing and consumes nothing", () => {
    const r = resolveSummon({ requested: 0, enemyDefId: null }, 0, 0);
    expect(r.granted).toBe(0);
    expect(r.limitedByBossCap).toBe(false);
    expect(r.limitedByWorldCap).toBe(false);
    expect(resolveSummon({ requested: -3, enemyDefId: null }, 0, 0).granted).toBe(0);
  });

  it("isBudgetWithinCap / clampBudgetToCap hold the R-12.12 ceiling", () => {
    expect(isBudgetWithinCap(BOSS_SUMMON_CAP)).toBe(true);
    expect(isBudgetWithinCap(BOSS_SUMMON_CAP + 1)).toBe(false);
    expect(clampBudgetToCap(BOSS_SUMMON_CAP + 10)).toBe(BOSS_SUMMON_CAP);
    expect(clampBudgetToCap(-1)).toBe(0);
  });
});

describe("R-5.14 / R-9.1 / R-12.13 — the death and reward sequence", () => {
  it("grants the tier's R-9.1 Essence once, read from its owner", () => {
    const state = createBossRewardState();
    const first = resolveBossRewards(state, guardianRootbeast);
    expect(first.grantedNow).toBe(true);
    expect(first.essence).toBe(tierEssenceValue("guardian"));

    // R-5.14/R-7.6: "death rewards are granted once". The FSM's DEAD state is
    // observable on many ticks, so the negative direction is many calls.
    for (let i = 0; i < 50; i += 1) {
      const again = resolveBossRewards(state, guardianRootbeast);
      expect(again.grantedNow).toBe(false);
      expect(again.essence).toBe(0);
    }
  });

  it("uses the finalboss row for the final boss", () => {
    const state = createBossRewardState();
    expect(resolveBossRewards(state, finalbossRootheart).essence).toBe(
      tierEssenceValue("finalboss"),
    );
    // The final boss's Essence row must exceed the guardian's (R-9.1's ladder).
    expect(tierEssenceValue("finalboss")).toBeGreaterThan(tierEssenceValue("guardian"));
  });

  it("only the final boss resolves the run to victory (R-1.11, R-12.13)", () => {
    const guardianState = createBossRewardState();
    expect(resolveBossRewards(guardianState, guardianRootbeast).outcome).toBeNull();

    const finalState = createBossRewardState();
    expect(resolveBossRewards(finalState, finalbossRootheart).outcome).toBe("victory");
  });

  it("emits EntityDied once, with the handle and tick", () => {
    const sink = capturingSink();
    const state = createBossRewardState();
    const handle = 7 as EntityHandle;

    expect(emitBossDied(state, sink, handle, 120, 3 as EntityHandle)).toBe(true);
    expect(emitBossDied(state, sink, handle, 121, 3 as EntityHandle)).toBe(false);

    expect(sink.events).toHaveLength(1);
    expect(sink.events[0]!.kind).toBe("EntityDied");
    expect(sink.events[0]!.tick).toBe(120);
  });

  it("emits BossDefeated once, carrying the tier (R-12.13)", () => {
    const sink = capturingSink();
    const state = createBossRewardState();
    const handle = 9 as EntityHandle;

    expect(emitBossDefeated(state, sink, handle, 400, finalbossRootheart)).toBe(true);
    expect(emitBossDefeated(state, sink, handle, 401, finalbossRootheart)).toBe(false);

    expect(sink.events).toHaveLength(1);
    expect(sink.events[0]!.kind).toBe("BossDefeated");
    const payload = sink.events[0] as GameEvent<"BossDefeated">;
    expect(payload.tier).toBe("finalboss");
  });

  it("orders EntityDied before BossDefeated (06 §9.8)", () => {
    const sink = capturingSink();
    const state = createBossRewardState();
    const handle = 1 as EntityHandle;

    const rewards = resolveBossRewards(state, guardianRootbeast);
    emitBossDied(state, sink, handle, 10, 2 as EntityHandle);
    emitBossDefeated(state, sink, handle, 34, guardianRootbeast);

    expect(rewards.grantedNow).toBe(true);
    expect(sink.events.map((e) => e.kind)).toEqual(["EntityDied", "BossDefeated"]);
    // BossDefeated lands at despawn, DEATH_DURATION_S after the death event.
    expect(sink.events[1]!.tick).toBeGreaterThan(sink.events[0]!.tick);
  });
});
