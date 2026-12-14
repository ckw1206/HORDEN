/**
 * `StatusEffectSystem`'s application sink test (`R-8.2`, b). This
 * exercises `applyStatusToEntity` end to end through a real `Sim`, capturing the
 * `StatusApplied` event it emits — so that emit is covered by a test rather than
 * being dead, untested code (`AGENTS.md` §6). The event carries the payload's
 * status kind under `statusKind` (`02` §8.2: the field is `statusKind`, not `kind`, to avoid
 * colliding with the envelope's discriminant).
 */
import { describe, expect, it } from "vitest";
import { createSim, type SimDeps } from "@/sim";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { EntityHandle } from "@/core/ids";
import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_EVENT,
  STREAM_LOOT,
  STREAM_SIM,
  type Rng,
  type RngFactory,
  type RngStreamName,
  type RngStreams,
} from "@/core/rng";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";
import { applyStatusToEntity, StatusEffectSystem } from "@/sim/systems/status-effect-system";

const TARGET = 1 as EntityHandle;

function stream(seed: number): Rng {
  let state = seed >>> 0;
  return {
    nextU32(): number {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return state >>> 0;
    },
    nextFloat(): number {
      return this.nextU32() / 2 ** 32;
    },
  };
}

function rngFactory(): RngFactory {
  return {
    create(runSeed: number): RngStreams {
      const names: readonly RngStreamName[] = [
        STREAM_SIM,
        STREAM_COMBAT,
        STREAM_LOOT,
        STREAM_CHOICE,
        STREAM_COSMETIC,
        STREAM_EVENT,
      ];
      const streams = {} as Record<RngStreamName, Rng>;
      names.forEach((name, i) => {
        streams[name] = stream(runSeed + i + 1);
      });
      return streams as RngStreams;
    },
  };
}

/** A capturing sink so the emitted `StatusApplied` can be inspected. */
function capturingSink(): { sink: EventSink; events: GameEvent[] } {
  const events: GameEvent[] = [];
  return {
    sink: {
      emit<K extends EventKind>(event: GameEvent<K>): void {
        events.push(event);
      },
    },
    events,
  };
}

function deps(sink: EventSink): SimDeps {
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: 12345,
    },
  };
}

describe("StatusEffectSystem.applyStatusToEntity (R-8.2)", () => {
  it("R-8.2: emits StatusApplied carrying the status kind under statusKind", () => {
    const { sink, events: captured } = capturingSink();
    const sim = createSim(deps(sink));

    const instance = applyStatusToEntity(
      sim,
      TARGET,
      "Burn",
      { sourceHandle: null, sourceDamage: 100, nowTick: 0, element: "Physical" },
      { alive: true, invulnerable: false, cappedToZero: false },
    );

    expect(instance).not.toBeNull();
    expect(instance!.kind).toBe("Burn");
    expect(captured).toHaveLength(1);
    const event = captured[0]! as unknown as {
      kind: string;
      tick: number;
      targetHandle: EntityHandle;
      statusKind: string;
      stacks: number;
    };
    expect(event.kind).toBe("StatusApplied"); // the envelope discriminant
    expect(event.statusKind).toBe("Burn"); // the payload's status kind
    expect(event.targetHandle).toBe(TARGET);
    expect(event.stacks).toBe(1);
  });

  it("R-8.2: applies no status and emits no event for an ineligible entity", () => {
    const { sink, events: captured } = capturingSink();
    const sim = createSim(deps(sink));

    const dead = applyStatusToEntity(
      sim,
      TARGET,
      "Burn",
      { sourceHandle: null, sourceDamage: 100, nowTick: 0, element: "Physical" },
      { alive: false, invulnerable: false, cappedToZero: false },
    );
    expect(dead).toBeNull();
    expect(captured).toHaveLength(0);
  });

  it("D-711: emits StatusExpired once a kind's last instance is gone, so the render lets go of a frozen pose", () => {
    const { sink, events: captured } = capturingSink();
    const sim = createSim(deps(sink));
    applyStatusToEntity(
      sim,
      TARGET,
      "Freeze",
      { sourceHandle: null, sourceDamage: 100, nowTick: 0, element: "Water" },
      { alive: true, invulnerable: false, cappedToZero: false },
    );
    const world = sim.world as unknown as { tick: number };
    for (let i = 0; i < 200; i += 1) {
      world.tick += 1;
      StatusEffectSystem.run(sim, {} as Parameters<typeof StatusEffectSystem.run>[1]);
    }
    const expired = captured.filter((e) => e.kind === "StatusExpired") as unknown as {
      targetHandle: EntityHandle;
      statusKind: string;
    }[];
    expect(expired).toEqual([
      expect.objectContaining({ targetHandle: TARGET, statusKind: "Freeze" }),
    ]);
  });
});
