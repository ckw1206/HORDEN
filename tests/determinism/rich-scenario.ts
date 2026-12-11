/**
 * `tests/determinism/rich-scenario` — the long replay scenario behind
 * `rich-replay.test.ts`: one seeded Classic run driven by a recorded input tape
 * and a short scripted scenario, long enough to exercise combat damage, spawning,
 * XP collection with level-ups, and a gate boss encounter inside one `R-16.5` hash.
 *
 * Why a script as well as a tape. The script drops orbs at fixed ticks so that
 * collection and level-ups land at known points regardless of where the tape's
 * kills drop theirs, and walking to the region-2 gate takes ~20,000 ticks. The
 * script reaches both through the production entry points the unit suites use
 * (`spawnXpOrbs`, and the stage machine's `GATE_ENCOUNTER` state, which
 * `BossStartSystem` then reacts to). The script is a function of the tick alone,
 * so the replay stays a pure function of seed + tape + script.
 *
 * The gate edit writes `stage.state = "GATE_ENCOUNTER"` directly, which skips the stage
 * machine's own gate-entry transition (the walk that would have put it there); that is
 * acceptable for a hash gate because what it hashes is the state the boss, damage and
 * XP systems reach from that point on, not how the stage machine got there.
 *
 * Three constants are deliberately out of this gate's reach, and no scenario can change
 * that without a `src` edit: `XP_BASE` is only the documented input of the
 * materialised `XP_CURVE` table (no code reads it, so `XP_CURVE` is the hashed value),
 * `ENRAGE_SPEED_MULT` is read only by `enrageSpeedMult`, which nothing in `src` calls, and `MAGNET_PULL_SPEED_MPS` is unobservable while `MAGNET_RADIUS_MULT` equals 1, because
 * an orb inside the magnet radius is also inside the pickup radius and is collected on
 * the tick it is pulled. The Shock arc is reached through a scenario-supplied
 * `nearestEnemyWithin` hook, because the production `StatusEffectSystem` stubs that
 * hook to `null`.
 *
 * The tape is not hand-written: `buildRichFixture` drives the run with the campaign
 * tape (`tests/harness/driving-tape`), records the frames it produced, and the
 * fixture stores those frames. Replays read the recording, never the live driver.
 * The recording window opens part-way into the campaign cycle, so the run fights on
 * the approach leg while it banks XP and then holds the portal anchor through the
 * gate work. Chasing the nearest hostile for all 3,600 ticks keeps the player inside
 * melee range of a growing swarm, which under the difficulty-seeded director
 * (`R-11.5`, `R-12.11`) kills the run before the boss's last phase; the hold leg is
 * the cycle's survivable pattern, the player still under attack and killing what
 * comes.
 */

import type { Sim } from "@/sim";
import {
  createDamageInstance,
  type HealthStore,
  type StatusStore,
  type StatusWorldHooks,
} from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { bossEncountersFor } from "@/sim/boss";
import type { AbilityDefId } from "@/core/ids";
import { idx, type EntityHandle } from "@/core/ecs";
import { deliverLevelUpSelection, spawnXpOrbs, type LevelUpSelection } from "@/sim/progression";
import { UPGRADE_DEFS } from "@/content/upgrades";
import type { InputFrame } from "@/core/input";
import { FIX_VERSION } from "../harness/content-fixture";
import { campaignTape, DRIVE_FIGHT_TICKS } from "../harness/driving-tape";
import { answerOpenLevelUp } from "../harness/level-up-responder";
import {
  replayTape,
  type ReplayFixture,
  type ReplayOptions,
  type ScriptStep,
} from "./replay-harness";

/**
 * The seed the rich tape is recorded under (a literal, not a random draw). Under this
 * seed the hold leg keeps the run alive to its last tick while the director still
 * pushes a live swarm onto the anchor, so every scripted state — XP, level-ups, the
 * boss's phase thresholds, the late arc — lands inside the hashed window.
 */
export const RICH_RUN_SEED = 0x0f0f_2103;

/** Ticks the rich replay steps. */
export const RICH_TICKS = 3600;

/** Where the rich fixture is committed. */
export const RICH_FIXTURE_URL = new URL("../fixtures/replays/rich.bin", import.meta.url);

/** The tick the stage machine is put into region 2's gate state. */
const GATE_TICK = 1500;

/**
 * Where the recording window opens inside the campaign tape's cycle
 * (`tests/harness/driving-tape`). With this start, the run spends its first
 * `DRIVE_FIGHT_TICKS - RICH_TAPE_START` ticks on the approach leg — chasing the
 * nearest hostile, banking combat damage and XP — and the rest on the hold leg,
 * standing in the portal radius from just before `GATE_TICK` to the end. The hold
 * keeps the player and the swarm in contact through the boss work without the
 * approach leg's steady walk into fresh melee contact, which ends the run before
 * the boss's last phase under the difficulty-seeded director (`R-11.5`).
 */
const RICH_TAPE_START = DRIVE_FIGHT_TICKS - (GATE_TICK - 100);

/**
 * Drop a pile of orbs `offsetM` metres from the player so collection and level-ups run
 * through the sim. An offset past the pickup radius leaves the orbs idle until the
 * recorded movement walks the player onto them, so collection timing is hashed.
 */
function dropOrbs(tier: string, count: number, offsetM: number): ScriptStep["apply"] {
  return (sim: Sim): void => {
    const run = sim.world.progression;
    spawnXpOrbs(run, tier, 1, count, run.playerX + offsetM, run.playerZ);
  };
}

/** The sturdiest living non-player entity: the gate boss once it is up. */
function sturdiestNonPlayer(sim: Sim): EntityHandle | undefined {
  const world = sim.world;
  const player = playerHandleOf(world);
  let target: EntityHandle | undefined;
  let sturdiest = 0;
  (world.stores.byName.get("Health") as HealthStore).forEachAscending((handle, record) => {
    if (handle !== player && record.maxHealth > sturdiest) {
      sturdiest = record.maxHealth;
      target = handle;
    }
  });
  return target;
}

type PositionStore = {
  get(index: number): Record<string, number> | undefined;
  moveTo(index: number, x: number, z: number): void;
};

/** Queue one damage instance, through the seam `DamageSystem` drains each tick. */
function enqueueHit(
  sim: Sim,
  source: EntityHandle | null,
  target: EntityHandle,
  baseDamage: number,
  element: "Physical" | "Lightning",
): void {
  const world = sim.world;
  const hit = createDamageInstance();
  hit.sourceHandle = source;
  hit.targetHandle = target;
  hit.abilityId = "scenario_hit" as AbilityDefId;
  hit.element = element;
  hit.baseDamage = baseDamage;
  hit.pctPool = 1;
  hit.tick = world.tick;
  hit.seq = world.queues.damage.length;
  world.queues.damage.enqueue(hit);
}

/**
 * Move one other living enemy to `ARC_OFFSET_M` from `target`, so a Shock arc has a
 * second creature inside `SHOCK_ARC_RANGE_M`.
 */
const ARC_OFFSET_M = 2;
function placeArcVictim(sim: Sim, target: EntityHandle): void {
  const world = sim.world;
  const player = playerHandleOf(world);
  const transform = world.stores.byName.get("Transform") as PositionStore;
  const at = transform.get(idx(target));
  if (at === undefined) return;
  let victim: EntityHandle | undefined;
  (world.stores.byName.get("Health") as HealthStore).forEachAscending((handle) => {
    if (victim === undefined && handle !== player && handle !== target) victim = handle;
  });
  if (victim !== undefined) transform.moveTo(idx(victim), at["x"]! + ARC_OFFSET_M, at["z"]!);
}

/**
 * Queue one hit on the sturdiest living non-player entity (the gate boss once it is
 * up), after applying `shockStacks` Shock stacks to it through its status container.
 * With `arc`, a second enemy is first placed inside arc range and the container gets a
 * `nearestEnemyWithin` hook that finds it, so each Shock application arcs to it. Natural
 * play never produces a hit weak enough to reach the damage floor, and no creature
 * starts with a shock source, so the scenario supplies both.
 */
function hitFirstEnemy(baseDamage: number, shockStacks: number, arc = false): ScriptStep["apply"] {
  return (sim: Sim): void => {
    const world = sim.world;
    const player = playerHandleOf(world);
    const target = sturdiestNonPlayer(sim);
    if (target === undefined || player === undefined) return;
    if (shockStacks > 0) {
      if (arc) placeArcVictim(sim, target);
      const transform = world.stores.byName.get("Transform") as PositionStore;
      const hooks: StatusWorldHooks = {
        nearestEnemyWithin: (of, range) => {
          const from = transform.get(idx(of));
          if (from === undefined) return null;
          let best: EntityHandle | null = null;
          let bestD2 = range * range;
          (world.stores.byName.get("Health") as HealthStore).forEachAscending((handle) => {
            if (handle === of || handle === player) return;
            const p = transform.get(idx(handle));
            if (p === undefined) return;
            const d2 = (p["x"]! - from["x"]!) ** 2 + (p["z"]! - from["z"]!) ** 2;
            if (d2 <= bestD2) {
              best = handle;
              bestD2 = d2;
            }
          });
          return best;
        },
        dealDamageTo: (victim, amount, element) => {
          enqueueHit(sim, null, victim, amount, element === "Lightning" ? "Lightning" : "Physical");
        },
      };
      const container = (world.stores.byName.get("StatusEffects") as StatusStore).containerFor(
        target,
      );
      for (let i = 0; i < shockStacks; i += 1) {
        container.applyStatus(
          "Shock",
          {
            sourceHandle: null,
            sourceDamage: baseDamage,
            nowTick: world.tick,
            element: "Lightning",
          },
          hooks,
        );
      }
    }
    enqueueHit(sim, player, target, baseDamage, "Physical");
  };
}

/**
 * Queue one hit worth `fraction` of the gate boss's maximum health. The amount is a
 * fixed share of max health, never "enough to land on X", so the boss's remaining
 * health keeps the history of every earlier hit (a hit computed from current health
 * would erase it). The fractions below are chosen so the boss ends each pair of hits
 * just above and then just below a phase threshold; moving a threshold moves the
 * tick the phase changes. Used only while the boss carries no Shock.
 */
function hitBossFraction(fraction: number): ScriptStep["apply"] {
  return (sim: Sim): void => {
    const world = sim.world;
    const player = playerHandleOf(world);
    const encounter = bossEncountersFor(world)[0];
    const target = sturdiestNonPlayer(sim);
    if (encounter === undefined || target === undefined || player === undefined) return;
    enqueueHit(sim, player, target, fraction * encounter.fsm.maxHealth, "Physical");
  };
}

/**
 * Hits on consecutive ticks around the tick Shock (applied at 2000) expires, so a
 * duration one tick longer or shorter changes which hits take the Shock bonus.
 */
const SHOCK_EDGE_HITS: readonly ScriptStep[] = Array.from({ length: 11 }, (_, i) => ({
  tick: 2175 + i,
  apply: hitFirstEnemy(20, 0),
}));

/**
 * Answer an open level-up screen the way the UI would: through
 * `deliverLevelUpSelection`, which does nothing unless the screen is open.
 */
function answerLevelUp(selection: LevelUpSelection): ScriptStep["apply"] {
  return (sim: Sim): void => {
    deliverLevelUpSelection(sim.world.progression, selection, sim.world.slots);
  };
}

/** An attribute upgrade, so the apply path (R-10.11) runs and alters derived stats. */
const ATTRIBUTE_UPGRADE_ID = UPGRADE_DEFS.find((def) => def.category === "Attribute")!.id;

/**
 * Answers every `KILL_LEVEL_UP_PERIOD` ticks for the level-ups the run's own kills
 * open (`R-9.3`), through the harness's level-up responder, which stands in for
 * the level-up UI the sim does not have yet. Without them a kill's level-up
 * screen stays open and suspends the boss work below. They stop before the 2800
 * orb drop, whose level-ups the explicit answers at 3000–3020 close, and resume
 * after them. An answer does nothing unless a screen is open.
 *
 * The responder skips rather than picking an offer: the offered candidates reach
 * the outside only on the `LevelUpOffered` event, and the replay harness's event
 * sink discards every event, so a script step cannot see them. The tick-1000 step
 * still exercises the apply path (`R-10.11`).
 */
const KILL_LEVEL_UP_PERIOD = 10;
function killLevelUpAnswers(fromTick: number, toTick: number): ScriptStep[] {
  const steps: ScriptStep[] = [];
  for (let tick = fromTick; tick < toTick; tick += KILL_LEVEL_UP_PERIOD) {
    steps.push({
      tick,
      apply: (sim: Sim): void => {
        answerOpenLevelUp(sim);
      },
    });
  }
  return steps;
}

/**
 * Restore the player to full health. The level-up grace ticks and the boss intro
 * run the world as `R-14.4` and `R-12.9` say, which leaves the scripted player
 * close to death late in the fight; the run must stay live to its last tick.
 */
function restorePlayerHealth(sim: Sim): void {
  const handle = playerHandleOf(sim.world);
  if (handle === undefined) return;
  const record = (sim.world.stores.byName.get("Health") as HealthStore).peek(handle);
  if (record !== undefined) record.health = record.maxHealth;
}

/** The scenario's explicit steps, in ascending tick order. */
const SCENARIO_STEPS: readonly ScriptStep[] = [
  { tick: 300, apply: dropOrbs("basic", 4, 1) },
  { tick: 600, apply: dropOrbs("basic", 3, 3) },
  { tick: 900, apply: dropOrbs("elite", 3, 1) },
  { tick: 1000, apply: answerLevelUp({ kind: "apply", upgradeDefId: ATTRIBUTE_UPGRADE_ID }) },
  { tick: 1010, apply: answerLevelUp({ kind: "skip" }) },
  {
    tick: GATE_TICK,
    apply: (sim: Sim): void => {
      const stage = sim.world.stage;
      stage.regionIndex = 2;
      stage.regionId = "region_verdant_deep" as never;
      stage.state = "GATE_ENCOUNTER";
    },
  },
  { tick: 1800, apply: hitFirstEnemy(0.5, 0) },
  { tick: 1900, apply: hitFirstEnemy(1.5, 0) },
  // Two Shock stacks with an arc victim in range, then hits straddling Shock's expiry.
  { tick: 2000, apply: hitFirstEnemy(40, 2, true) },
  ...SHOCK_EDGE_HITS,
  // Bracket the first phase threshold from both sides; the boss is invulnerable for
  // the transition that follows the second hit.
  { tick: 2250, apply: hitBossFraction(0.2334) },
  { tick: 2330, apply: hitBossFraction(0.024) },
  // Bracket the second threshold: phase 3 and enrage, with time left to act enraged.
  { tick: 2420, apply: hitBossFraction(0.31) },
  { tick: 2500, apply: hitBossFraction(0.016) },
  // Orbs drop after the boss work: an open level-up screen suspends damage resolution.
  { tick: 2800, apply: dropOrbs("elite", 3, 1) },
  { tick: 3000, apply: answerLevelUp({ kind: "skip" }) },
  { tick: 3010, apply: answerLevelUp({ kind: "skip" }) },
  { tick: 3020, apply: answerLevelUp({ kind: "skip" }) },
  { tick: 3040, apply: restorePlayerHealth },
  { tick: 3200, apply: restorePlayerHealth },
  { tick: 3300, apply: restorePlayerHealth },
  { tick: 3400, apply: restorePlayerHealth },
  { tick: 3480, apply: restorePlayerHealth },
  { tick: 3560, apply: restorePlayerHealth },
  // A late Shock with an arc victim in range: by now other enemies are alive near the boss.
  { tick: 3500, apply: hitFirstEnemy(30, 1, true) },
];

/**
 * The scripted scenario, in ascending tick order. The stable sort keeps an explicit
 * step ahead of a kill level-up answer on the same tick.
 */
export const RICH_SCRIPT: readonly ScriptStep[] = [
  ...SCENARIO_STEPS,
  ...killLevelUpAnswers(1020, 2800),
  ...killLevelUpAnswers(3030, RICH_TICKS),
].sort((a, b) => a.tick - b.tick);

/** The options every rich replay and the recorder share. */
export const RICH_OPTIONS: ReplayOptions = { seed: null, script: RICH_SCRIPT };

/** An empty-tape fixture carrying the rich run's header and config. */
function emptyRichFixture(): ReplayFixture {
  return {
    header: { runSeed: RICH_RUN_SEED, contentVersion: FIX_VERSION, expectedHash: 0n },
    tape: { frames: [], at: (seq: number) => ({ ...NEUTRAL, seq }) },
    config: { mode: "classic", difficulty: "Normal", creatureId: "emberling", reduceMotion: false },
  };
}

const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/**
 * Record the rich fixture: drive the run live with the campaign tape, keep the frames,
 * and stamp the hash of a replay of those frames as `expectedHash`.
 */
export function buildRichFixture(): ReplayFixture {
  const frames: InputFrame[] = [];
  let driver: { at(seq: number): InputFrame } | undefined;
  replayTape(emptyRichFixture(), {
    ...RICH_OPTIONS,
    extraTicks: RICH_TICKS,
    frameFor: (sim, tick) => {
      driver ??= campaignTape(
        () => ({ x: sim.world.progression.playerX, z: sim.world.progression.playerZ }),
        sim,
      );
      const frame = driver.at(tick + RICH_TAPE_START);
      // The run's own tick number, as a live session's input counter would carry
      // it; only the cycle position was shifted.
      return { ...frame, seq: tick };
    },
    onFrame: (frame) => frames.push(frame),
  });
  const base: ReplayFixture = {
    ...emptyRichFixture(),
    tape: {
      frames,
      at: (seq: number) => frames[seq] ?? frames[frames.length - 1]!,
    },
  };
  return { ...base, header: { ...base.header, expectedHash: replayTape(base, RICH_OPTIONS).hash } };
}
