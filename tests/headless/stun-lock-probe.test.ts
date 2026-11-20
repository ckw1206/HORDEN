/**
 * R-8.12 lock probe: a player who stands still and never dodges, against each boss through all
 * three phases (the last is enraged, R-12.7). The player's health is topped up every tick so the
 * run never ends; nothing else is touched. Measured per boss and seed: the longest run of
 * consecutive stunned ticks, the stunned share of the fight, and the shortest gap between two
 * stuns. The acceptance bound for the share is 0.30 (D-556); it is reported, then asserted.
 */
import { describe, expect, it } from "vitest";
import { idx } from "@/core/ecs";
import type { InputFrame } from "@/core/input";
import { STUN_IMMUNITY_TICKS, playerStunTicks, type PlayerStore } from "@/sim/combat";
import { bossEncountersFor } from "@/sim/boss";
import { playerHandleOf } from "@/sim/player";
import { healthStoreFor } from "@/sim/systems/health-system";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

const STUN_SHARE_BOUND = 0.3;
const PHASE_TICKS = 1800;
const SEEDS = [0xc1a5_51c0, 1, 2] as const;
const STAND = {
  at: (seq: number): InputFrame => ({
    move: { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  }),
};

interface Measure {
  boss: string;
  seed: number;
  ticks: number;
  stunnedTicks: number;
  longestRun: number;
  stuns: number;
  shortestGap: number;
  perPhase: number[];
}

function fight(seed: number, region: 2 | 3): Measure {
  const h: SimHarness = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  const stage = h.sim.world.stage;
  stage.regionIndex = region;
  stage.regionId = (region === 2 ? "region_verdant_deep" : "region_rootheart_sanctum") as never;
  stage.state = "GATE_ENCOUNTER";
  h.step(1, STAND);
  h.step(200, STAND);
  const enc = bossEncountersFor(h.sim.world)[0]!;
  expect(enc.fsm.state).toBe("ACTIVE");
  const player = playerHandleOf(h.sim.world)!;
  const record = healthStoreFor(h.sim.world).peek(player)!;
  const players = h.sim.world.stores.byName.get("Player") as PlayerStore;

  const m: Measure = {
    boss: enc.def.id,
    seed,
    ticks: 0,
    stunnedTicks: 0,
    longestRun: 0,
    stuns: 0,
    shortestGap: Number.POSITIVE_INFINITY,
    perPhase: [],
  };
  let run = 0;
  let gap = 0;
  let wasStunned = false;
  let sawStun = false;
  const tick = (): void => {
    record.health = record.maxHealth;
    h.step(1, STAND);
    const stunned = (players.getField(idx(player), "stunTicksLeft") ?? 0) > 0;
    m.ticks += 1;
    if (stunned) {
      m.stunnedTicks += 1;
      run += 1;
      if (!wasStunned) {
        m.stuns += 1;
        if (sawStun) m.shortestGap = Math.min(m.shortestGap, gap);
        sawStun = true;
      }
      gap = 0;
    } else {
      gap += 1;
      run = 0;
    }
    m.longestRun = Math.max(m.longestRun, run);
    wasStunned = stunned;
  };
  const phases = [1, 2, 3];
  for (const phase of phases) {
    if (phase > 1) {
      enc.fsm.health = enc.fsm.maxHealth * (phase === 2 ? 0.5 : 0.2);
      for (
        let i = 0;
        i < 600 && !(enc.fsm.phaseIndex === phase && enc.fsm.state === "ACTIVE");
        i += 1
      ) {
        record.health = record.maxHealth;
        h.step(1, STAND);
      }
      expect(enc.fsm.phaseIndex, `${enc.def.id} reached phase ${phase}`).toBe(phase);
    }
    const before = m.stunnedTicks;
    for (let i = 0; i < PHASE_TICKS; i += 1) tick();
    m.perPhase.push((m.stunnedTicks - before) / PHASE_TICKS);
  }
  return m;
}

describe("R-8.12: the stun-lock probe (measured, bound 0.30)", () => {
  for (const [region, name] of [
    [2, "guardian_rootbeast"],
    [3, "finalboss_rootheart"],
  ] as const) {
    it(`R-8.12: a standing player vs ${name} is stunned for at most ${STUN_SHARE_BOUND} of the fight and never locked`, () => {
      for (const seed of SEEDS) {
        const m = fight(seed, region);
        console.log(
          `STUN_PROBE boss=${m.boss} seed=${m.seed} ticks=${m.ticks} stunned=${m.stunnedTicks} ` +
            `fraction=${(m.stunnedTicks / m.ticks).toFixed(4)} perPhase=${m.perPhase.map((p) => p.toFixed(4)).join("/")} ` +
            `stuns=${m.stuns} longestRun=${m.longestRun} shortestGap=${m.shortestGap}`,
        );
        expect(m.stuns, `${m.boss} seed ${seed} stunned the player at all`).toBeGreaterThan(0);
        expect(m.stunnedTicks / m.ticks).toBeLessThanOrEqual(STUN_SHARE_BOUND);
        expect(m.longestRun).toBeLessThanOrEqual(playerStunTicks(0));
        expect(m.shortestGap).toBeGreaterThanOrEqual(STUN_IMMUNITY_TICKS);
      }
    });
  }
});
