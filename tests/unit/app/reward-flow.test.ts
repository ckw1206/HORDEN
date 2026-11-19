/**
 * The reward loop's app-side pieces: the sink's reward queue (`R-24.13`, `R-24.14`, `R-28.9`), the
 * HUD reaction projector (`R-28.13`) and the presentation gate (`R-28.9`, `R-28.12`).
 */
import { describe, expect, it } from "vitest";
import { createHitFlashSink } from "@/app/run";
import { createPresentationGate } from "@/app/run/presentation-hold";
import { createReactionProjector } from "@/app/run/reactions";
import { MESH_KIND } from "@/core/contracts";
import {
  LEVEL_UP_BEAT_S,
  REWARD_KIND,
  RUN_END_BEAT_DEFEAT_S,
  RUN_END_BEAT_VICTORY_S,
} from "@/render/scene";
import {
  HUD_HURT_FULL_FRACTION,
  HUD_HURT_MIN_STRENGTH,
  HUD_LOW_HEALTH_FRACTION,
  THREAT_ARROW_MAX,
  THREAT_ARROW_MIN_DIST_M,
  THREAT_ARROW_PUBLISH_S,
  THREAT_ARROW_QUANTUM_DEG,
  hurtStrength,
  isLowHealth,
  quantizeBearingDeg,
  threatBearingDeg,
  threatIsOffScreen,
} from "@/ui/store";
import { makeSnapshot } from "../render/scene/snapshot-fixture";

describe("createHitFlashSink — reward queue (R-24.13, R-24.14, R-28.9)", () => {
  it("queues a level-up, an XP pickup and a loot pickup with their values, in order, and no other event", () => {
    const sink = createHitFlashSink(8);
    sink.emit({ kind: "LevelReached", tick: 1, level: 4 });
    sink.emit({ kind: "XpCollected", tick: 1, orbValue: 7, totalXp: 20, level: 4 });
    sink.emit({ kind: "LootCollected", tick: 1, lootIndex: 3 });
    // Events that look alike but are not rewards.
    sink.emit({ kind: "LevelUpOffered", tick: 1, level: 4, candidates: [] });
    sink.emit({ kind: "GoldMerged", tick: 1, lootIndex: 3, amount: 5 });
    sink.emit({
      kind: "LootDropped",
      tick: 1,
      lootIndex: 3,
      lootKind: "gear" as never,
      rarity: null,
      amount: 1,
      x: 0,
      z: 0,
    });
    sink.emit({ kind: "XpAwarded", tick: 1, amount: 3, convertedToEssence: 0 });
    const seen: [number, number][] = [];
    sink.drainRewards((r) => seen.push([r.cause, r.value]));
    expect(seen).toEqual([
      [REWARD_KIND.LEVEL_UP, 4],
      [REWARD_KIND.XP_COLLECTED, 7],
      [REWARD_KIND.LOOT_COLLECTED, 0],
    ]);
    sink.drainRewards((r) => seen.push([r.cause, r.value]));
    expect(seen).toHaveLength(3);
  });

  it("drops rewards past its capacity instead of growing", () => {
    const sink = createHitFlashSink(4);
    for (let i = 0; i < 100; i += 1) {
      sink.emit({ kind: "XpCollected", tick: 1, orbValue: 1, totalXp: i, level: 1 });
    }
    let n = 0;
    sink.drainRewards(() => (n += 1));
    expect(n).toBe(4);
  });
});

describe("R-28.13 reaction maths", () => {
  it("hurtStrength runs from the minimum to 1 as the hit grows to the full fraction of max health", () => {
    expect(hurtStrength(0, 100)).toBe(0);
    expect(hurtStrength(10, 0)).toBe(0);
    expect(hurtStrength(0.001, 100)).toBeCloseTo(HUD_HURT_MIN_STRENGTH, 3);
    expect(hurtStrength(100 * HUD_HURT_FULL_FRACTION, 100)).toBe(1);
    expect(hurtStrength(100, 100)).toBe(1);
    expect(hurtStrength(100 * HUD_HURT_FULL_FRACTION * 0.5, 100)).toBeCloseTo(
      (HUD_HURT_MIN_STRENGTH + 1) / 2,
      6,
    );
  });

  it("isLowHealth is on at and below the fraction while alive, off above it and when dead", () => {
    expect(isLowHealth(100 * HUD_LOW_HEALTH_FRACTION, 100)).toBe(true);
    expect(isLowHealth(10, 100)).toBe(true);
    expect(isLowHealth(100 * HUD_LOW_HEALTH_FRACTION + 1, 100)).toBe(false);
    expect(isLowHealth(0, 100)).toBe(false);
    expect(isLowHealth(5, 0)).toBe(false);
  });

  it("threatBearingDeg: up is 0 and the screen's right is 90, whatever the camera yaw", () => {
    // The camera looks along (sin yaw, cos yaw): yaw 0 looks along +z.
    expect(threatBearingDeg(0, 10, 0)).toBeCloseTo(0, 6);
    expect(threatBearingDeg(-10, 0, 0)).toBeCloseTo(90, 6); // right of a +z look is −x
    expect(threatBearingDeg(0, -10, 0)).toBeCloseTo(180, 6);
    expect(threatBearingDeg(10, 0, 0)).toBeCloseTo(270, 6);
    // Turn the camera a quarter turn to +x: a threat on +x is now straight ahead.
    expect(threatBearingDeg(10, 0, Math.PI / 2)).toBeCloseTo(0, 6);
    expect(threatBearingDeg(0, 10, Math.PI / 2)).toBeCloseTo(90, 6);
  });

  it("threatIsOffScreen: far, or well off the heading, is off; near and ahead is not", () => {
    expect(threatIsOffScreen(THREAT_ARROW_MIN_DIST_M, 0)).toBe(true);
    expect(threatIsOffScreen(THREAT_ARROW_MIN_DIST_M - 1, 10)).toBe(false);
    expect(threatIsOffScreen(5, 120)).toBe(true);
    expect(threatIsOffScreen(5, 240)).toBe(true);
    expect(threatIsOffScreen(5, 350)).toBe(false);
  });

  it("quantizeBearingDeg snaps to the quantum and wraps 360 to 0", () => {
    expect(quantizeBearingDeg(5)).toBe(THREAT_ARROW_QUANTUM_DEG);
    expect(quantizeBearingDeg(359)).toBe(0);
    expect(quantizeBearingDeg(90.7)).toBe(92);
  });
});

describe("createReactionProjector (R-28.13)", () => {
  const snapshot = (rows: [number, number, number][]) =>
    makeSnapshot(
      rows.map(([meshKind, x, z], i) => ({ index: i + 1, x, z, meshKind })),
      { tick: 1, alpha: 0 },
    );

  it("a hit bumps the counter with its strength; an unhurt frame changes nothing", () => {
    const p = createReactionProjector();
    const before = p.state;
    p.playerHurt(0, 100);
    expect(p.state).toBe(before);
    p.playerHurt(10, 100);
    expect(p.state.hurtSeq).toBe(1);
    expect(p.state.hurtStrength).toBeCloseTo(hurtStrength(10, 100), 9);
    p.playerHurt(30, 100);
    expect(p.state.hurtSeq).toBe(2);
    expect(p.state.hurtStrength).toBe(1);
  });

  it("each level reached bumps the level counter", () => {
    const p = createReactionProjector();
    p.levelReached();
    p.levelReached();
    expect(p.state.levelSeq).toBe(2);
  });

  it("a far boss and a near-but-behind elite get arrows; a near visible one and a plain enemy do not", () => {
    const p = createReactionProjector();
    const snap = snapshot([
      [MESH_KIND.BOSS, 0, 40], // far, straight ahead
      [MESH_KIND.ENEMY_ELITE, 0, -6], // near, behind
      [MESH_KIND.ELITE_STORMSHELL, 0, 6], // near, ahead: visible
      [MESH_KIND.ENEMY_BASIC, 0, -50], // plain enemy
    ]);
    expect(p.update(snap, 0, 1)).toBe(true);
    const kinds = p.state.threats.map((t) => `${t.kind}@${t.angleDeg}`);
    expect(kinds).toEqual(["elite@180", "boss@0"]); // nearest first
    expect(p.state.threats.map((t) => t.id)).toEqual([
      snap.entityHandles[1],
      snap.entityHandles[0],
    ]);
  });

  it("keeps only the nearest THREAT_ARROW_MAX", () => {
    const p = createReactionProjector();
    const rows: [number, number, number][] = [];
    for (let i = 0; i < 7; i += 1) rows.push([MESH_KIND.ENEMY_ELITE, 0, -10 - i * 5]);
    p.update(snapshot(rows), 0, 1);
    expect(p.state.threats).toHaveLength(THREAT_ARROW_MAX);
    // Nearest first: the three closest of the seven, in order.
    expect(p.state.threats.map((t) => t.id)).toEqual(
      [1, 2, 3].map((n) => p.state.threats[n - 1]!.id),
    );
    const dists = p.state.threats.map((t) => t.id);
    expect(new Set(dists).size).toBe(THREAT_ARROW_MAX);
  });

  it("publishes a change only when a bearing moves a whole step, and no faster than the publish interval", () => {
    const p = createReactionProjector();
    const snap = snapshot([[MESH_KIND.BOSS, 0, -40]]);
    expect(p.update(snap, 0, 1)).toBe(true);
    const published = p.state;
    // The same frame again: nothing changed, so no new state.
    expect(p.update(snap, 0, 1)).toBe(false);
    expect(p.state).toBe(published);
    // A turn of a hair is inside one quantum: still nothing.
    expect(p.update(snap, 0.01, 1)).toBe(false);
    expect(p.state).toBe(published);
    // A real turn changes it.
    expect(p.update(snap, 0.6, 1)).toBe(true);
    expect(p.state).not.toBe(published);
    // A new change inside the publish interval waits.
    expect(p.update(snap, 1.2, THREAT_ARROW_PUBLISH_S / 4)).toBe(false);
  });

  it("an arrow goes when its threat does", () => {
    const p = createReactionProjector();
    p.update(snapshot([[MESH_KIND.BOSS, 0, -40]]), 0, 1);
    expect(p.state.threats).toHaveLength(1);
    p.update(snapshot([]), 0, 1);
    expect(p.state.threats).toHaveLength(0);
  });
});

describe("createPresentationGate (R-28.9, R-28.12)", () => {
  const outcome = (o: "victory" | "defeat") => () => o;

  it("holds the upgrade overlay for LEVEL_UP_BEAT_S after the phase begins, then releases it", () => {
    const gate = createPresentationGate();
    expect(gate.observe("PLAYING", outcome("defeat"))).toBe(false);
    expect(gate.hold).toBe("none");
    gate.observe("LEVEL_UP", outcome("defeat"));
    expect(gate.hold).toBe("level_up");
    gate.step(LEVEL_UP_BEAT_S * 0.9);
    expect(gate.hold).toBe("level_up");
    gate.step(LEVEL_UP_BEAT_S * 0.2);
    expect(gate.hold).toBe("none");
    // The same phase seen again starts no new hold.
    gate.observe("LEVEL_UP", outcome("defeat"));
    expect(gate.hold).toBe("none");
  });

  it("a later level-up gets its own beat, and leaving the phase clears a hold still running", () => {
    const gate = createPresentationGate();
    gate.observe("LEVEL_UP", outcome("defeat"));
    gate.observe("PLAYING", outcome("defeat"));
    expect(gate.hold).toBe("none");
    gate.observe("LEVEL_UP", outcome("defeat"));
    expect(gate.hold).toBe("level_up");
  });

  it("holds the results for the outcome's beat and says once that the run-end hold began", () => {
    for (const [o, beat] of [
      ["victory", RUN_END_BEAT_VICTORY_S],
      ["defeat", RUN_END_BEAT_DEFEAT_S],
    ] as const) {
      const gate = createPresentationGate();
      expect(gate.observe("RUN_RESULTS", outcome(o))).toBe(true);
      expect(gate.observe("RUN_RESULTS", outcome(o))).toBe(false);
      expect(gate.hold).toBe("run_end");
      gate.step(beat - 0.01);
      expect(gate.hold).toBe("run_end");
      gate.step(0.02);
      expect(gate.hold).toBe("none");
    }
  });

  it("R-28.14: a defeat's beat starts when the player dies, so the hold only waits out what is left of it", () => {
    const gate = createPresentationGate();
    gate.playerDied();
    // The R-7.8 lockout (`PLAYER_DEATH_LOCKOUT_S`) is longer than the beat: the results open on the tick they arrive.
    for (let i = 0; i < 72; i += 1) gate.step(1 / 60);
    expect(gate.observe("RUN_RESULTS", outcome("defeat"))).toBe(true);
    expect(gate.hold).toBe("none");
    // Dying only a moment before the results leaves the rest of the beat.
    const late = createPresentationGate();
    late.playerDied();
    late.step(0.2);
    late.observe("RUN_RESULTS", outcome("defeat"));
    expect(late.hold).toBe("run_end");
    late.step(RUN_END_BEAT_DEFEAT_S - 0.2 - 0.01);
    expect(late.hold).toBe("run_end");
    late.step(0.02);
    expect(late.hold).toBe("none");
    // A victory has no death before it: its beat is whole even after a recorded death.
    const won = createPresentationGate();
    won.playerDied();
    won.step(5);
    won.observe("RUN_RESULTS", outcome("victory"));
    expect(won.hold).toBe("run_end");
    // A reset forgets a death: the next run's defeat holds its whole beat.
    const again = createPresentationGate();
    again.playerDied();
    again.step(5);
    again.reset();
    again.observe("RUN_RESULTS", outcome("defeat"));
    expect(again.hold).toBe("run_end");
  });

  it("a zero or negative frame step does not advance the hold, and reset clears it", () => {
    const gate = createPresentationGate();
    gate.observe("RUN_RESULTS", outcome("defeat"));
    gate.step(0);
    gate.step(-5);
    expect(gate.hold).toBe("run_end");
    gate.reset();
    expect(gate.hold).toBe("none");
  });
});
