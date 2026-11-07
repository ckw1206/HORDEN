/**
 * `tests/unit/sim/hash/round-state-placement` — `R-19.3` / `R-16.5`: every `RoundState` field has
 * a hash decision, and the decisions are the fold's input.
 *
 * `ROUND_STATE_PLACEMENT` is `satisfies Record<keyof RoundState, …>`, so a field added to the
 * type without a decision is a compile error; this file checks the runtime halves, from the
 * live inert state rather than a hand-typed list: every key the inert state holds has a
 * decision, every decision is `hashed`, and the decisions' paths are exactly
 * `WORLD_FIELD_PLACEMENT.round.paths`. It also pins the inert defaults (`R-19.3`: "inert").
 */

import { describe, expect, it } from "vitest";
import { ROUND_STATE_PLACEMENT, WORLD_FIELD_PLACEMENT } from "@/sim/hash";
import { createRoundState } from "@/sim/round/types";

describe("R-19.3 / R-16.5: ROUND_STATE_PLACEMENT classifies every RoundState field", () => {
  it("has a decision for exactly the fields the inert state holds", () => {
    expect(Object.keys(ROUND_STATE_PLACEMENT).sort()).toEqual(
      Object.keys(createRoundState()).sort(),
    );
    expect(Object.keys(createRoundState()).length).toBeGreaterThanOrEqual(12);
  });

  it("hashes every field (each is a future-tick input)", () => {
    for (const [field, placement] of Object.entries(ROUND_STATE_PLACEMENT)) {
      expect(placement.hashed, `${field} is not hashed`).toBe(true);
    }
  });

  it("agrees with WORLD_FIELD_PLACEMENT.round.paths, both directions", () => {
    const placement = WORLD_FIELD_PLACEMENT.round;
    if (!placement.hashed) throw new Error("round must be hashed");
    const folded = placement.paths.map((path) => path.join(".")).sort();
    const decided = Object.values(ROUND_STATE_PLACEMENT)
      .map((p) => ("path" in p ? `round.${p.path}` : ""))
      .sort();
    expect(folded).toEqual(decided);
  });

  it("starts inert: no round, no event, neutral modifiers (R-19.3)", () => {
    expect(createRoundState()).toEqual({
      roundIndex: 0,
      eventId: null,
      eventTicksRemaining: 0,
      eventImpHandle: null,
      eventNextStarTick: 0,
      eventTelegraphHandle: null,
      previousEventId: null,
      pendingRoundChoice: false,
      eventSpawnMult: 1,
      eventXpMult: 1,
      buffDamagePct: 0,
      buffRegenPerS: 0,
    });
  });

  it("returns an independent object each call (no shared mutable default)", () => {
    const a = createRoundState();
    const b = createRoundState();
    a.roundIndex = 5;
    expect(b.roundIndex).toBe(0);
  });
});
