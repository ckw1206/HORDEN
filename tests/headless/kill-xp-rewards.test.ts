/**
 * `tests/headless/kill-xp-rewards` — a natural seeded run turns enemy kills into
 * XP orbs, Essence and a level-up through the registered system order
 * (`R-5.14` step 4, `R-7.6`, `R-9.1`, `R-9.3`, `R-9.7`, `R-9.8`).
 *
 * Nothing here seeds a claim, an orb or a health row: enemies come from the spawn
 * director and drain, die to the player's starting kit, and every reward is read
 * back from the sim's own state and event stream. The expected values are
 * recomputed per death from the dying enemy's `ENEMY_DEFS` record, reached through
 * its `Enemy` row's `archetypeId` column.
 *
 * Non-vacuity: the run must produce enemy deaths (asserted first), so a zero orb
 * total cannot pass by the run never killing anything.
 */

import { describe, expect, it } from "vitest";

import { ENEMY_DEFS, tierEssenceValue, tierXpValue } from "@/content/enemies";
import type { GameEvent } from "@/core/events";
import { idx } from "@/core/ecs";
import type { EnemyStore } from "@/sim/combat/enemy-store";
import { baseArchetypeCode, eliteDefForArchetypeCode, setInvulnerable } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { SKIP_ESSENCE, XP_REGION_MULTIPLIER_SLOPE } from "@/sim/progression/constants";

import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

/** The seed `campaign-driving.test.ts` measures. */
const SEED = 0x0f0f_0f0f;

/**
 * Ticks driven. The first enemy death on this seed lands near tick 195 and the first
 * orb is collected near tick 553 (measured on the P1.5 sim).
 */
const WATCH_TICKS = 6000;

function harness(): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    // Round-event shard orbs (R-19.7) can level the player up mid-run; an unanswered
    // level-up screen would stall the run, so each is skipped (R-9.10).
    answerLevelUps: true,
  });
  // Fixture condition: with real enemy velocity (R-11.8) and difficulty stat scaling
  // (R-11.6) the idle player is killed by about tick 800-900 on this seed, and
  // RUN_RESULTS freezes the spawn systems (R-14.3) before the XP that reaches a
  // level threshold (R-9.7) is collected. Kills and rewards are the subject, not
  // survival, so R-7.5 invulnerability keeps the run live through the production setter.
  const player = playerHandleOf(h.sim.world);
  if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
  return h;
}

interface Observed {
  enemyDeaths: number;
  expectedXp: number;
  expectedEssence: number;
  awardedXp: number;
  /** XP the round events spawned as orbs (R-19.7 Star Fall shards), not kill drops (R-9.1). */
  eventXp: number;
  levelReached: number;
  /** Offer screens opened (level-up and round-end); the harness skips each one. */
  offersOpened: number;
}

/**
 * Drive the zero-input tape one tick at a time and account every enemy death and
 * every XP award. The `Enemy` row is read on the death tick, while the entity is
 * still in its `R-7.6` `DYING` window and before cleanup releases the slot.
 */
function observe(h: SimHarness, ticks: number): Observed {
  const enemies = h.sim.world.stores.byName.get("Enemy") as EnemyStore;
  const out: Observed = {
    enemyDeaths: 0,
    expectedXp: 0,
    expectedEssence: 0,
    awardedXp: 0,
    eventXp: 0,
    levelReached: 0,
    offersOpened: 0,
  };
  /** Whole-shard XP amounts seen on ticks with no death (R-19.7 Star Fall shards). */
  const shardAmounts: number[] = [];
  for (let t = 0; t < ticks; t += 1) {
    const orbsBefore = orbXp(h);
    let tickExpectedXp = 0;
    const awardedBefore = out.awardedXp;
    h.step(1);
    const events: GameEvent[] = h.drainEvents();
    const killThisTick = events.some((e) => e.kind === "EntityDied");
    for (const e of events) {
      if (e.kind === "EntityDied") {
        const row = enemies.get(idx((e as GameEvent<"EntityDied">).handle));
        if (row === undefined) continue;
        // An elite's column is a composite code: drops come from its base archetype and
        // the tier, hence the XP and Essence, from the elite's own record (R-9.1, R-11.20).
        const def = ENEMY_DEFS[baseArchetypeCode(row.archetypeId)];
        if (def === undefined) continue;
        const elite = eliteDefForArchetypeCode(row.archetypeId);
        const xpValue = elite === undefined ? def.xpValue : tierXpValue(elite.tier);
        const essenceValue = elite === undefined ? def.essenceValue : tierEssenceValue(elite.tier);
        out.enemyDeaths += 1;
        // `R-9.1`: per-orb value × `xpOrbCount`, scaled by the region at spawn.
        const regionMult = 1 + XP_REGION_MULTIPLIER_SLOPE * (h.sim.world.stage.regionIndex - 1);
        // R-9.1 and R-19.7: the active round event's XP multiplier (1.0 unless Demon Surge is
        // running) scales the orbs at spawn; the drop happens on the death tick.
        const eventMult = h.sim.world.round.eventXpMult;
        const deathXp = xpValue * def.drops.xpOrbCount * regionMult * eventMult;
        out.expectedXp += deathXp;
        tickExpectedXp += deathXp;
        // `R-9.3`: every MVP record's `essenceDropChance` is 1.0, so each kill banks.
        out.expectedEssence += essenceValue;
      } else if (e.kind === "XpAwarded") {
        out.awardedXp += (e as GameEvent<"XpAwarded">).amount;
      } else if (e.kind === "LevelUpOffered" || e.kind === "RoundChoiceOffered") {
        out.offersOpened += 1;
      } else if (e.kind === "LevelReached") {
        out.levelReached += 1;
      }
    }
    // XP spawned this tick = change in ground XP + XP collected this tick. A tick with no
    // enemy death can only have spawned it from a round event (R-19.7), never a kill (R-9.1).
    // A shard can also land on a tick that has a death: then the surplus over the deaths'
    // declared XP counts as shard XP only when it equals a whole shard seen on a death-free
    // tick, so a kill that drops the wrong amount still fails the XP equation below.
    const spawned = orbXp(h) - orbsBefore + (out.awardedXp - awardedBefore);
    if (!killThisTick) {
      out.eventXp += spawned;
      if (spawned > 0) shardAmounts.push(spawned);
    } else {
      const surplus = spawned - tickExpectedXp;
      if (shardAmounts.some((amount) => Math.abs(amount - surplus) < 1e-9)) out.eventXp += surplus;
    }
    // LEVEL_UP is a pause the harness answers on its next tick (R-9.8, R-9.10), not an end.
    const phase = h.sim.world.run.phase;
    if (phase !== "RUN_ACTIVE" && phase !== "LEVEL_UP") break;
  }
  return out;
}

/** XP still lying on the ground as uncollected orbs. */
function orbXp(h: SimHarness): number {
  let sum = 0;
  for (const orb of h.sim.world.progression.orbs) sum += orb.value;
  return sum;
}

describe("R-5.14/R-9.3 kills award XP in a natural run", () => {
  it("R-9.1/R-9.3: every enemy death drops its record's XP and banks its Essence", () => {
    const h = harness();
    const seen = observe(h, WATCH_TICKS);

    expect(seen.enemyDeaths, "the run killed no enemy; the check would be vacuous").toBeGreaterThan(
      0,
    );
    // Every orb a death dropped is either collected (an `XpAwarded`) or still on
    // the ground. Their sum, less the shard XP the round events spawned (R-19.7),
    // is the XP the dying records declare (R-9.1).
    expect(seen.awardedXp + orbXp(h) - seen.eventXp).toBeCloseTo(seen.expectedXp, 9);
    expect(seen.expectedXp).toBeGreaterThan(0);
    // `R-9.3`: the Essence award is banked directly per kill.
    // R-9.10, R-19.10: each offer screen the harness skipped also banked SKIP_ESSENCE; a
    // screen still open at the end has not been skipped yet.
    const skipped =
      seen.offersOpened - (h.sim.world.progression.levelUpState === "LU_PRESENT" ? 1 : 0);
    expect(h.sim.world.progression.essenceEarned).toBeCloseTo(
      seen.expectedEssence + skipped * SKIP_ESSENCE,
      9,
    );
  });

  it("R-9.7/R-9.8: collected kill XP reaches the player and queues a level-up", () => {
    const h = harness();
    const seen = observe(h, WATCH_TICKS);

    expect(seen.awardedXp, "no orb was ever collected").toBeGreaterThan(0);
    expect(seen.levelReached, "no level threshold was crossed").toBeGreaterThan(0);
    expect(h.sim.world.progression.level).toBeGreaterThan(1);
  });
});
