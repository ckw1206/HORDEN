/**
 * `tests/determinism/rich-replay` — the long-run replay gate (`14-testing.md` §6;
 * `R-16.5`).
 *
 * The 8-frame golden tape (`golden-tape.test.ts`) hashes a world that has seen almost
 * nothing, so most sim constants never reach its hash. This gate replays a recorded
 * 3,600-tick Classic run (`tests/fixtures/replays/rich.bin`) that has taken combat
 * damage, run the spawn director, collected XP and levelled up, and fought a live gate
 * boss through every phase transition into enrage (see `rich-scenario.ts` for how each state is reached). Changing a damage,
 * knockback, XP or spawn constant moves its hash, so the recorded hash fails.
 *
 * Properties asserted:
 * - the run really reaches the states above (a read-only observer, so a scenario that
 *   silently stops reaching them fails here instead of passing on a hollow hash);
 * - replaying the committed tape reproduces its recorded `expectedHash`, and two
 *   replays agree;
 * - vacuity controls: one extra tick, one altered input frame, and the same tape
 *   without the scripted scenario each hash differently;
 * - the committed `rich.bin` is byte-identical to a fresh recording.
 *
 * Regenerating the fixture is a deliberate act, done only after a rule change that
 * legitimately alters sim behaviour, never to turn a red replay green:
 * `WRITE_RICH=1 pnpm exec vitest run tests/determinism/rich-replay.test.ts`, then review
 * the changed hash and commit `rich.bin` with the rule change. Record it on the pinned
 * CI engine (Linux x64, Node from `.nvmrc`): `sin`/`cos`/`atan2` differ in the last bit
 * across CPU architectures, and the hash is exact only on that engine (R-16.6).
 *
 * Reads no wall clock and no unseeded randomness: the seed, scenario and recording
 * rule are literals in `rich-scenario`.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bossEncountersFor } from "@/sim/boss";
import { HealthStore } from "@/sim/combat";
import {
  encodeReplayFixture,
  loadReplayFixture,
  replayTape,
  type ReplayFixture,
  type ScriptStep,
} from "./replay-harness";
import {
  buildRichFixture,
  RICH_FIXTURE_URL,
  RICH_OPTIONS,
  RICH_RUN_SEED,
  RICH_SCRIPT,
  RICH_TICKS,
} from "./rich-scenario";

const RICH_PATH = fileURLToPath(RICH_FIXTURE_URL);

function loadRich(): ReplayFixture {
  return loadReplayFixture(new Uint8Array(readFileSync(RICH_PATH)));
}

/** What the run looked like at its last tick, read without touching sim state. */
interface Observed {
  level: number;
  xpTotal: number;
  bossEncounters: number;
  /** The gate boss's phase index and enrage flag: past phase 1 only if damage crossed a threshold. */
  bossPhase: number;
  bossEnraged: boolean;
  stage: string;
  phase: string;
  liveHealthRows: number;
  /** Health rows below their maximum: entities that have taken damage and not died. */
  damagedRows: number;
}

function observeAtEnd(fixture: ReplayFixture): Observed {
  let seen: Observed | undefined;
  const observer: ScriptStep = {
    tick: RICH_TICKS - 1,
    apply: (sim) => {
      const world = sim.world;
      const health = world.stores.byName.get("Health") as HealthStore;
      let liveHealthRows = 0;
      let damagedRows = 0;
      health.forEachAscending((_handle, record) => {
        liveHealthRows += 1;
        if (record.health < record.maxHealth) damagedRows += 1;
      });
      const boss = bossEncountersFor(world)[0];
      seen = {
        bossPhase: boss?.fsm.phaseIndex ?? 0,
        bossEnraged: boss?.fsm.enraged ?? false,
        level: world.progression.level,
        xpTotal: world.progression.xpTotal,
        bossEncounters: bossEncountersFor(world).length,
        stage: world.stage.state,
        phase: world.run.phase,
        liveHealthRows,
        damagedRows,
      };
    },
  };
  replayTape(fixture, { ...RICH_OPTIONS, script: [...RICH_SCRIPT, observer] });
  return seen!;
}

describe("determinism/rich replay gate (R-16.5)", () => {
  it("the committed rich.bin is byte-identical to a fresh recording", () => {
    const fresh = encodeReplayFixture(buildRichFixture());
    if (process.env["WRITE_RICH"] === "1") writeFileSync(RICH_PATH, fresh);
    expect(new Uint8Array(readFileSync(RICH_PATH))).toEqual(fresh);
  });

  it("carries the rich run's seed and a tape of RICH_TICKS frames", () => {
    const fixture = loadRich();
    expect(fixture.header.runSeed).toBe(RICH_RUN_SEED);
    expect(fixture.tape.frames.length).toBe(RICH_TICKS);
  });

  it("the replay reaches combat, spawning, XP, a level-up and a boss through its phases", () => {
    const seen = observeAtEnd(loadRich());
    expect(seen.phase).toBe("RUN_ACTIVE");
    expect(seen.stage).toBe("GATE_ENCOUNTER");
    expect(seen.bossEncounters).toBe(1);
    expect(seen.bossPhase, "the boss crossed every phase threshold").toBe(3);
    expect(seen.bossEnraged, "the boss enraged on entering its last phase").toBe(true);
    expect(seen.level).toBeGreaterThanOrEqual(4);
    expect(seen.xpTotal).toBeGreaterThan(0);
    expect(seen.liveHealthRows).toBeGreaterThan(2);
    expect(seen.damagedRows).toBeGreaterThan(0);
  });

  it("replaying the tape reproduces its recorded expectedHash exactly", () => {
    const fixture = loadRich();
    expect(replayTape(fixture, RICH_OPTIONS).hash).toBe(fixture.header.expectedHash);
  });

  it("run A and run B: two replays hash identically", () => {
    const fixture = loadRich();
    const runA = replayTape(fixture, RICH_OPTIONS);
    const runB = replayTape(fixture, RICH_OPTIONS);
    expect(runB.hash).toBe(runA.hash);
    expect(runA.ticks).toBe(RICH_TICKS);
  });

  it("vacuity control: one extra tick produces a different hash", () => {
    const fixture = loadRich();
    const mutated = replayTape(fixture, { ...RICH_OPTIONS, extraTicks: 1 });
    expect(mutated.hash).not.toBe(fixture.header.expectedHash);
    expect(mutated.ticks).toBe(RICH_TICKS + 1);
  });

  it("vacuity control: one altered input frame produces a different hash", () => {
    const fixture = loadRich();
    // The first frame at or after tick 200 on which the tape steers while the run is active:
    // reversing an idle frame, or one read during a level-up pause, changes nothing, so the
    // control picks a frame whose movement the sim acts on.
    const active: boolean[] = [];
    const phaseSteps: ScriptStep[] = fixture.tape.frames.map((_f, i) => ({
      tick: i,
      apply: (sim) => {
        active[i] = sim.world.run.phase === "RUN_ACTIVE";
      },
    }));
    const script = [...RICH_SCRIPT, ...phaseSteps].sort((a, b) => a.tick - b.tick);
    replayTape(fixture, { ...RICH_OPTIONS, script });
    const steered = fixture.tape.frames.findIndex(
      (f, i) => i >= 200 && active[i] === true && (f.move.x !== 0 || f.move.y !== 0),
    );
    expect(steered, "the tape steers after tick 200").toBeGreaterThanOrEqual(200);
    const frames = fixture.tape.frames.map((f, i) =>
      i === steered ? { ...f, move: { x: -f.move.x, y: -f.move.y }, aimYaw: f.aimYaw + 1 } : f,
    );
    expect(frames[steered]).not.toEqual(fixture.tape.frames[steered]);
    const altered = replayTape(
      { ...fixture, tape: { frames, at: (seq) => frames[seq] ?? frames[frames.length - 1]! } },
      RICH_OPTIONS,
    );
    expect(altered.hash).not.toBe(fixture.header.expectedHash);
  });

  it("vacuity control: the same tape without the scripted scenario hashes differently", () => {
    const fixture = loadRich();
    const unscripted = replayTape(fixture, { ...RICH_OPTIONS, script: [] });
    expect(unscripted.hash).not.toBe(fixture.header.expectedHash);
  });
});
