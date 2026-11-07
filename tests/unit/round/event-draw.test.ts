/**
 * `sim/round/event-draw` — R-19.5, the round-start event draw.
 *
 * Each case uses a scripted stream, so the pick is a function of the draw and the
 * eligible set only. The cases are chosen so a draw that ignores `minRound`, the mode,
 * the previous-event exclusion, the weights or the id order picks a different event.
 */

import { describe, expect, it } from "vitest";
import { ROUND_EVENT_DEFS } from "@/content/events";
import type { RoundEventDef, RoundEventId } from "@/content/keys";
import type { Rng } from "@/core/rng";
import { drawRoundEvent } from "@/sim/round";

/** A stream that returns the scripted floats in order and counts every draw. */
function scripted(values: readonly number[]): Rng & { draws: number } {
  const stream = {
    draws: 0,
    nextU32(): number {
      throw new Error("the draw uses nextFloat only");
    },
    nextFloat(): number {
      const value = values[stream.draws] ?? 0;
      stream.draws += 1;
      return value;
    },
  };
  return stream;
}

function draw(
  roundIndex: number,
  previous: RoundEventId | null,
  u: number,
  mode: "classic" | "survival" = "classic",
  defs: readonly RoundEventDef[] = ROUND_EVENT_DEFS,
): { id: RoundEventId | null; draws: number } {
  const rng = scripted([u]);
  const def = drawRoundEvent(defs, roundIndex, mode, previous, rng);
  return { id: def === null ? null : def.id, draws: rng.draws };
}

describe("R-19.5 event draw", () => {
  it("R-19.5: round 1's only eligible event is blessing_aura, for every draw, and it still draws once", () => {
    for (const u of [0, 0.25, 0.5, 0.999999]) {
      const result = draw(1, null, u);
      expect(result.id).toBe("blessing_aura");
      expect(result.draws).toBe(1);
    }
  });

  it("R-19.5: blessing_aura is not removed by the previous-event rule when it is the only eligible event", () => {
    expect(draw(1, "blessing_aura", 0.5).id).toBe("blessing_aura");
  });

  it("R-19.5: a minRound gate admits an event only from its round (treasure and surge from 2, star from 3)", () => {
    // Round 2: blessing_aura 30, demon_surge 25, treasure_imp 25 (total 80); star_fall is
    // absent, so u = 0.99 lands in the last bucket, treasure_imp.
    expect(draw(2, null, 0.99).id).toBe("treasure_imp");
    // Round 3 adds star_fall (cumulative 55..75 of 100 in id order), which u = 0.6 reaches.
    expect(draw(3, null, 0.6).id).toBe("star_fall");
    expect(draw(2, null, 0.6).id).toBe("demon_surge");
  });

  it("R-19.5: the previous round's event is removed when more than one is eligible", () => {
    // Round 2, previous blessing_aura: eligible demon_surge (25), treasure_imp (25).
    expect(draw(2, "blessing_aura", 0).id).toBe("demon_surge");
    expect(draw(2, "blessing_aura", 0.99).id).toBe("treasure_imp");
    // The same draw with no previous event can pick blessing_aura.
    expect(draw(2, null, 0).id).toBe("blessing_aura");
  });

  it("R-19.5: walks eligible events in ascending id and picks the first whose cumulative weight is >= u x total", () => {
    // Round 3, no previous: blessing_aura 30, demon_surge 25, star_fall 20, treasure_imp 25.
    // Cumulative: 30, 55, 75, 100 over total 100.
    expect(draw(3, null, 0.29).id).toBe("blessing_aura");
    expect(draw(3, null, 0.31).id).toBe("demon_surge");
    expect(draw(3, null, 0.54).id).toBe("demon_surge");
    expect(draw(3, null, 0.56).id).toBe("star_fall");
    expect(draw(3, null, 0.74).id).toBe("star_fall");
    expect(draw(3, null, 0.76).id).toBe("treasure_imp");
  });

  it("R-19.5: the weights decide the pick (a registry with one weight changed picks differently)", () => {
    const heavy = ROUND_EVENT_DEFS.map((def) =>
      def.id === "treasure_imp" ? { ...def, weight: 1000 } : def,
    );
    expect(draw(3, null, 0.5, "classic", heavy).id).toBe("treasure_imp");
    expect(draw(3, null, 0.5).id).toBe("demon_surge");
  });

  it("R-19.5: an event whose modes exclude the mode is not eligible", () => {
    const classicOnly = ROUND_EVENT_DEFS.map((def) =>
      def.id === "blessing_aura" ? { ...def, modes: ["classic" as const] } : def,
    );
    const survival = draw(1, null, 0.5, "survival", classicOnly);
    expect(survival.id).toBeNull();
    expect(survival.draws).toBe(0);
    expect(draw(1, null, 0.5, "classic", classicOnly).id).toBe("blessing_aura");
  });

  it("R-19.5: an empty eligible set starts no event and draws nothing", () => {
    const none = draw(1, null, 0.5, "classic", []);
    expect(none.id).toBeNull();
    expect(none.draws).toBe(0);
  });

  it("R-19.5: a round makes exactly one draw whenever the set is non-empty", () => {
    for (const round of [1, 2, 3, 7]) {
      expect(draw(round, "blessing_aura", 0.4).draws).toBe(1);
    }
  });
});
