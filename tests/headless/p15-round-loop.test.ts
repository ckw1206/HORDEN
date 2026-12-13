/**
 * Headless **P1.5 round loop** (`01` R-19.1, R-19.2, R-19.5, R-19.9, R-11.23): a seeded
 * Classic run answered through its level-ups reaches round 3, draws round events,
 * spawns more than one archetype, and the UI projection shows the round block and a
 * `"round"`-source choice.
 *
 * The loop steps one tick at a time and publishes the projection after each, so a
 * round-end choice is observed while it is open, before the responder answers it.
 *
 * The drive is the scripted `tests/harness/play-bot`: it kites the pack, breaks
 * contact when its health dips and re-engages when the regen has rebuilt it
 * (`R-7.2`), which keeps the run alive across the wave fight. Measured on seed
 * 0x15_a1_0001: round 2 ends at 1983 and round 3 opens at 3993; a held straight frame
 * reaches only round 2 — the daemons catch a player who does not kite (`R-11.7`). After
 * D-694's flow field that seed's bot run stops in round 2; 0x15_a1_0002 reaches round 3.
 */

import { describe, expect, it } from "vitest";
import { makeSim } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { answerOpenLevelUp } from "../harness/level-up-responder";
import { PlayBot } from "../harness/play-bot";
import { createUiProjection, publishUiProjection } from "@/sim";
import { enemyDefForArchetypeCode } from "@/sim/spawn";
import type { InputFrame } from "@/core/input";

const SEED = 0x15_a1_0002;
const TARGET_ROUND = 3;
const TICK_LIMIT = 12_000;

describe("P1.5 round loop — a seeded Classic run (R-19.1, R-19.2, R-19.9)", () => {
  it("reaches round 3, draws events, spawns several archetypes and offers a round choice", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: SEED,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    const { sim } = h;
    const bot = new PlayBot(sim, createFixtureSpec().build(), "normal");
    const hud = createUiProjection();
    const enemyStore = sim.world.stores.byName.get("Enemy") as {
      slots(): Iterable<number>;
      archetypeCodeAt(index: number): number | undefined;
    };

    const events = new Set<string>();
    const archetypes = new Set<string>();
    const roundChoiceRounds = new Set<number>();
    let sawRoundBlock = false;
    let sawRoundChoice = false;

    for (let t = 0; t < TICK_LIMIT && sim.world.round.roundIndex < TARGET_ROUND; t += 1) {
      h.step(1, { at: (seq: number): InputFrame => bot.frame(seq) });
      bot.observe();
      for (const event of h.drainEvents()) {
        if (event.kind === "RoundEventStarted") {
          events.add((event as unknown as { eventId: string }).eventId);
        }
      }
      for (const slot of enemyStore.slots()) {
        const code = enemyStore.archetypeCodeAt(slot);
        const id = code === undefined ? undefined : enemyDefForArchetypeCode(code)?.id;
        if (id !== undefined) archetypes.add(id);
      }
      publishUiProjection(sim, hud);
      if (hud.round !== undefined && hud.round.index >= 1) sawRoundBlock = true;
      if (hud.choice?.source === "round") {
        sawRoundChoice = true;
        roundChoiceRounds.add(hud.choice.roundIndex ?? 0);
      }
      answerOpenLevelUp(sim);
      if (sim.world.run.phase === "RUN_RESULTS") break;
    }

    expect(sim.world.round.roundIndex, "the run reached round 3").toBeGreaterThanOrEqual(
      TARGET_ROUND,
    );
    expect(events.size, "at least one round event drawn").toBeGreaterThanOrEqual(1);
    expect(archetypes.size, "more than one archetype spawned").toBeGreaterThan(1);
    expect(sawRoundBlock, "the projection carried a round block").toBe(true);
    expect(sawRoundChoice, "the projection offered a round-source choice").toBe(true);
    expect([...roundChoiceRounds].every((r) => r >= 1)).toBe(true);
  });
});
