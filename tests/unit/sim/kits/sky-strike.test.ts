/**
 * Thunderfall's `sky_strike` delivery: one bolt (a one-wave circle) on each of the nearest foes,
 * landing after the fall time and one `lineStepS` apart, with no target cap inside a circle.
 */
import { describe, expect, it } from "vitest";
import { thunderfall } from "@/content/abilities";
import type { EntityHandle } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import {
  damageEvents,
  drive,
  equip,
  immortal,
  newHarness,
  spawnDummy,
  tape,
} from "../../abilities/ability-harness";
import { placePlayer } from "./kit-helpers";

type Harness = ReturnType<typeof newHarness>;

function setup(level: number): Harness {
  const h = newHarness();
  immortal(h.sim);
  equip(h.sim, [thunderfall], null, [level]);
  placePlayer(h.sim, 0, 0);
  return h;
}

const hitsOn = (events: ReturnType<Harness["drainEvents"]>, handle: EntityHandle) =>
  damageEvents(events, handle).filter((e) => e.abilityId === "thunderfall");

describe("sky_strike (Thunderfall)", () => {
  it("level 1 strikes only the nearest foe, once, after the fall time", () => {
    const h = setup(1);
    const near = spawnDummy(h.sim, 5, 0);
    const mid = spawnDummy(h.sim, 9, 0);
    const far = spawnDummy(h.sim, 12, 0);
    h.drainEvents();
    drive(h, 90, tape(0));
    const events = h.drainEvents();
    expect(hitsOn(events, near).length).toBe(1);
    expect(hitsOn(events, mid).length).toBe(0);
    expect(hitsOn(events, far).length).toBe(0);
  });

  it("level 3 strikes the two nearest foes, the second one lineStepS later", () => {
    const h = setup(3);
    const a = spawnDummy(h.sim, 5, 0);
    const b = spawnDummy(h.sim, 9, 0);
    const c = spawnDummy(h.sim, 12, 0);
    h.drainEvents();
    drive(h, 90, tape(0));
    const events = h.drainEvents();
    const first = hitsOn(events, a);
    const second = hitsOn(events, b);
    expect(first.length).toBe(1);
    expect(second.length).toBe(1);
    expect(hitsOn(events, c).length).toBe(0);
    expect(second[0]!.tick - first[0]!.tick).toBe(secondsToTicks(thunderfall.lineStepS!));
  });

  it("the maximum level's storm circle hits every foe inside it, with no target cap", () => {
    const h = setup(5);
    // Eight foes packed within 5 m of the nearest one: all inside the 6 m circle.
    const crowd: EntityHandle[] = [];
    for (let i = 0; i < 8; i += 1)
      crowd.push(spawnDummy(h.sim, 6 + (i % 4) * 1.2, (i >> 2) * 2 - 1));
    h.drainEvents();
    drive(h, 90, tape(0));
    const events = h.drainEvents();
    for (const handle of crowd) expect(hitsOn(events, handle).length).toBeGreaterThan(0);
  });
});
