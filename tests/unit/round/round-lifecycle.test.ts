/**
 * `RoundSystem` — R-19.1 (round index), R-19.2 (lifecycle), R-19.3 (round state),
 * R-19.6 (event lifetime), R-19.12 (Survival).
 *
 * The scheduler tests run every registered system; the isolated ones step the loop
 * alone with the stage machine placed by hand, so an edge can be tested without
 * waiting a wave.
 */

import { describe, expect, it } from "vitest";
import { blessingAura, demonSurge } from "@/content/events";
import { VERDANT_REGION_ORDER } from "@/content/maps/verdant_wilds";
import { INTER_WAVE_PAUSE_TICKS, createStageFsm } from "@/sim/stage";
import { classicRoundIndex, createRoundScratch, survivalRoundIndex } from "@/sim/round";
import { REGISTRY } from "@/sim/systems/registry";
import { createRoundSystem } from "@/sim/systems/round-system";
import { ROUND_EVENT_DEFS } from "@/content/events";
import { driveRound, fromRoundOne, ofKind, roundRun, roundTrace } from "./round-harness";

describe("R-19.1 round index", () => {
  it("R-19.1: Classic is (regionIndex - 1) x 5 + max(waveIndex, 1)", () => {
    const stage = createStageFsm("classic", VERDANT_REGION_ORDER[0]!);
    const cases: ReadonlyArray<[number, number, number]> = [
      [1, 0, 1],
      [1, 1, 1],
      [1, 5, 5],
      [2, 1, 6],
      [2, 5, 10],
    ];
    for (const [region, wave, expected] of cases) {
      stage.regionIndex = region;
      stage.waveIndex = wave;
      expect(classicRoundIndex(stage)).toBe(expected);
    }
  });

  it("R-19.1: Survival is 1 + floor(runTimeS / WAVE_DURATION_S), exact on a boundary tick", () => {
    expect(survivalRoundIndex(0)).toBe(1);
    expect(survivalRoundIndex(1799 / 60)).toBe(1);
    expect(survivalRoundIndex(1800 / 60)).toBe(2);
    expect(survivalRoundIndex(3599 / 60)).toBe(2);
    expect(survivalRoundIndex(3600 / 60)).toBe(3);
  });

  it("R-19.1: a Classic run holds round 1 from its first tick and round 2 from the second wave", () => {
    const run = roundRun("classic", undefined, true);
    expect(run.sim.world.round.roundIndex).toBe(0);
    run.step(1);
    expect(run.sim.world.round.roundIndex).toBe(1);
    run.step(2000);
    expect(run.sim.world.stage.waveIndex).toBe(2);
    expect(run.sim.world.round.roundIndex).toBe(2);
  });

  it("R-19.1: a gate encounter is not a round, and the index holds its last value", () => {
    const run = roundRun("classic");
    const { world } = run.sim;
    world.stage.regionIndex = 2;
    world.stage.waveIndex = 5;
    world.stage.state = "WAVE_ACTIVE";
    driveRound(run, ROUND_EVENT_DEFS, 1);
    expect(world.round.roundIndex).toBe(10);
    world.stage.state = "GATE_ENCOUNTER";
    const events = driveRound(run, ROUND_EVENT_DEFS, 5);
    expect(roundTrace(events)).toEqual([]);
    expect(world.round.roundIndex).toBe(10);
  });
});

describe("R-19.2 round lifecycle", () => {
  it("R-19.2: start emits RoundStarted then the event, the event ends, then the clear, in that order", () => {
    const run = roundRun("classic", undefined, true);
    run.step(2000);
    const trace = roundTrace(run.drainEvents());
    expect(trace).toEqual([
      "RoundStarted@1",
      "RoundEventStarted@1",
      "RoundEventEnded@1201",
      "RoundCleared@1800",
      // The clear requests the round-end choice, offered on the next tick (R-19.9). The stage
      // clock is frozen while the choice screen is open (R-19.10), which delays the next round
      // start by the ticks the screen took.
      "RoundChoiceOffered@1801",
      "RoundStarted@1983",
      "RoundEventStarted@1983",
    ]);
  });

  it("R-19.2: the clear is the stage machine's WAVE_COMPLETE entry and requests the round-end choice", () => {
    const run = roundRun("classic");
    const { world } = run.sim;
    run.step(1799);
    expect(world.stage.state).toBe("WAVE_ACTIVE");
    expect(world.round.pendingRoundChoice).toBe(false);
    run.step(1);
    expect(world.stage.state).toBe("WAVE_COMPLETE");
    expect(world.round.pendingRoundChoice).toBe(true);
    expect(ofKind(run.drainEvents(), "RoundCleared").map((e) => e.roundIndex)).toEqual([1]);
  });

  it("R-19.2: a clear fires once, not on every tick of the inter-wave pause", () => {
    const run = roundRun("classic");
    run.step(1800 + INTER_WAVE_PAUSE_TICKS - 5);
    expect(ofKind(run.drainEvents(), "RoundCleared")).toHaveLength(1);
  });

  it("R-19.2: RoundSystem ticks in RUN_ACTIVE only, so no round edge fires in another phase", () => {
    const system = REGISTRY.defs.find((d) => d.id === "RoundSystem");
    expect(system).toBeDefined();
    expect(system!.order).toBe(1375);
    const run = roundRun("classic");
    const { world } = run.sim;
    world.run.phase = "PAUSED";
    run.step(10);
    expect(world.round.roundIndex).toBe(0);
    expect(roundTrace(run.drainEvents())).toEqual([]);
  });

  it("R-19.2: in Survival the clear of round k and the start of round k+1 share a tick, the clear first", () => {
    const run = roundRun("survival");
    run.step(1801);
    const events = run.drainEvents();
    const trace = roundTrace(events);
    expect(trace.slice(-4)).toEqual([
      "RoundCleared@1800",
      "RoundStarted@1800",
      "RoundEventStarted@1800",
      // The round-end choice (R-19.9) is offered on the tick after the clear.
      "RoundChoiceOffered@1801",
    ]);
    const order = events.filter((e) => e.kind === "RoundCleared" || e.kind === "RoundStarted");
    const clearAt = order.findIndex((e) => e.kind === "RoundCleared");
    const startAt = order.findIndex((e, i) => e.kind === "RoundStarted" && i > clearAt);
    expect(clearAt).toBeGreaterThan(-1);
    expect(startAt).toBeGreaterThan(clearAt);
  });
});

describe("R-19.3 round state", () => {
  it("R-19.3: an event writes its state into world.round and the clear returns every modifier to neutral", () => {
    const run = roundRun("classic");
    const { world } = run.sim;
    run.step(2);
    expect(world.round.eventId).toBe("blessing_aura");
    expect(world.round.buffDamagePct).toBe(0.25);
    run.step(1800);
    expect(world.round.buffDamagePct).toBe(0);
    expect(world.round.buffRegenPerS).toBe(0);
    expect(world.round.eventId).toBeNull();
    expect(world.round.previousEventId).toBe("blessing_aura");
  });
});

describe("R-19.6 event lifetime", () => {
  it("R-19.6: an event ends when its ticks elapse, exactly durationS after its start", () => {
    const run = roundRun("classic");
    const { world } = run.sim;
    run.step(1200);
    expect(world.round.eventId).toBe("blessing_aura");
    expect(world.round.eventTicksRemaining).toBe(1);
    run.step(1);
    expect(world.round.eventId).toBeNull();
    expect(world.round.eventTicksRemaining).toBe(0);
  });

  it("R-19.6: its ticks elapse only while RoundSystem runs, so a pause does not consume them", () => {
    const run = roundRun("classic");
    const { world } = run.sim;
    run.step(100);
    const before = world.round.eventTicksRemaining;
    world.run.phase = "PAUSED";
    run.step(300);
    expect(world.round.eventTicksRemaining).toBe(before);
    world.run.phase = "RUN_ACTIVE";
    run.step(10);
    expect(world.round.eventTicksRemaining).toBe(before - 10);
  });

  it("R-19.6: a round clear ends the active event early, with its end step run (the buff is removed)", () => {
    const run = roundRun("classic");
    const { world } = run.sim;
    const defs = [fromRoundOne({ ...blessingAura, durationS: 30 })];
    world.stage.state = "WAVE_ACTIVE";
    world.stage.waveIndex = 1;
    const scratch = createRoundScratch();
    driveRound(run, defs, 10, scratch);
    expect(world.round.eventId).toBe("blessing_aura");
    expect(world.round.buffDamagePct).toBe(0.25);

    world.stage.state = "WAVE_COMPLETE";
    world.stage.interWavePauseTicks = INTER_WAVE_PAUSE_TICKS;
    const events = driveRound(run, defs, 1, scratch);
    expect(roundTrace(events)).toEqual([
      `RoundEventEnded@${world.tick}`,
      `RoundCleared@${world.tick}`,
    ]);
    expect(world.round.eventId).toBeNull();
    expect(world.round.buffDamagePct).toBe(0);
  });

  it("R-19.6: at most one event is active, and the next round's event replaces it only after the clear", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    run.step(1801);
    const events = run.drainEvents();
    const started = ofKind(events, "RoundEventStarted").map((e) => e.eventId);
    const ended = ofKind(events, "RoundEventEnded").map((e) => e.eventId);
    expect(started).toHaveLength(2);
    expect(ended).toHaveLength(1);
    expect(world.round.eventId).toBe(started[1]);
  });
});

describe("R-19.12 Survival", () => {
  it("R-19.12: Survival has rounds and events: round 1 starts with the run and draws blessing_aura", () => {
    const run = roundRun("survival");
    run.step(2);
    expect(run.sim.world.round.roundIndex).toBe(1);
    expect(run.sim.world.round.eventId).toBe("blessing_aura");
  });

  it("R-19.12: a Survival round clears and the next starts by the run clock, with the previous event excluded", () => {
    const run = roundRun("survival");
    run.step(1800);
    const events = run.drainEvents();
    expect(ofKind(events, "RoundCleared").map((e) => e.roundIndex)).toEqual([1]);
    expect(ofKind(events, "RoundStarted").map((e) => e.roundIndex)).toEqual([1, 2]);
    expect(run.sim.world.round.roundIndex).toBe(2);
    expect(run.sim.world.round.eventId).not.toBe("blessing_aura");
    expect(run.sim.world.round.eventId).not.toBeNull();
  });

  it("R-19.12: a Survival boundary passed while the loop did not run is processed on the next run, clear first", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    run.step(5);
    world.run.runTimeS = 1805 / 60;
    run.drainEvents();
    const events = driveRound(run, ROUND_EVENT_DEFS, 1);
    expect(roundTrace(events).map((t) => t.split("@")[0])).toEqual([
      "RoundEventEnded",
      "RoundCleared",
      "RoundStarted",
      "RoundEventStarted",
    ]);
  });
});

describe("R-19.8 registry construction", () => {
  it("R-19.8: createRoundSystem rejects an unregistered effect key and an unsorted registry", () => {
    const badKey = { ...demonSurge, effect: { key: "nope" as never, params: {} } };
    expect(() => createRoundSystem([badKey])).toThrow(/R-19.8/);
    expect(() => createRoundSystem([demonSurge, blessingAura])).toThrow(/ascending/);
    expect(() => createRoundSystem([blessingAura, demonSurge])).not.toThrow();
  });

  it("R-19.8: an event reusing an effect key is data only: a new record runs through the same effect", () => {
    const run = roundRun("survival");
    const surge = {
      ...demonSurge,
      id: "demon_surge" as const,
      minRound: 1,
      effect: { ...demonSurge.effect, params: { spawnMult: 3, xpMult: 4 } },
    };
    driveRound(run, [surge], 2);
    expect(run.sim.world.round.eventSpawnMult).toBe(3);
    expect(run.sim.world.round.eventXpMult).toBe(4);
  });
});
