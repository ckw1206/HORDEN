/**
 * Headless **P1.5 round loop** (`01` R-19.1, R-19.2, R-19.5, R-19.9, R-11.23): a seeded
 * Classic run answered through its level-ups reaches round 3, draws round events,
 * spawns more than one archetype, and the UI projection shows the round block and a
 * `"round"`-source choice.
 *
 * The loop steps one tick at a time and publishes the projection after each, so a
 * round-end choice is observed while it is open, before the responder answers it.
 */

import { describe, expect, it } from "vitest";
import { makeSim } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { answerOpenLevelUp } from "../harness/level-up-responder";
import { createUiProjection, publishUiProjection } from "@/sim";
import { enemyDefForArchetypeCode } from "@/sim/spawn";
import type { InputFrame } from "@/core/input";

const SEED = 0x15_a1_0001;
const TARGET_ROUND = 3;
const TICK_LIMIT = 12_000;

const HELD: InputFrame = {
  move: { x: 1, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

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
      h.step(1, { at: (seq: number): InputFrame => ({ ...HELD, seq }) });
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
