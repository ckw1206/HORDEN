import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { bankEssence, createRunProgression, resolveMetaStats } from "@/sim/progression";
import { resolveChallenge } from "@/content/challenges";
import type { EventSink } from "@/core/contracts";
import type { GameEvent } from "@/core/events";
import { PlayBot, driveRun } from "../../harness/play-bot";

describe("R-24.6 EssenceBanked carries the award's world position (02 §8.2)", () => {
  it("bankEssence emits the position it was given, the amount, the source and the new total", () => {
    const run = createRunProgression(resolveMetaStats({}), resolveChallenge(undefined));
    const seen: GameEvent<"EssenceBanked">[] = [];
    bankEssence(run, "skip", 5, { emit: (e) => void seen.push(e), tick: 9, x: 3.5, z: -7.25 });
    bankEssence(run, "boss", 7, { emit: (e) => void seen.push(e), tick: 10, x: -1, z: 2 });
    expect(seen).toEqual([
      { kind: "EssenceBanked", tick: 9, amount: 5, reason: "skip", total: 5, x: 3.5, z: -7.25 },
      { kind: "EssenceBanked", tick: 10, amount: 7, reason: "boss", total: 12, x: -1, z: 2 },
    ]);
  });
  it("a bank with no sink announces nothing and a zero award announces nothing", () => {
    const run = createRunProgression(resolveMetaStats({}), resolveChallenge(undefined));
    const seen: unknown[] = [];
    bankEssence(run, "skip", 5);
    bankEssence(run, "skip", 0, { emit: (e) => void seen.push(e), tick: 1, x: 1, z: 1 });
    expect(seen).toEqual([]);
  });
  it("a played run announces kill awards at the dead unit, away from the player", () => {
    const events: GameEvent[] = [];
    const sink: EventSink = { emit: (e) => void events.push(e as unknown as GameEvent) };
    const sim = createRunSim(
      { runSeed: 3, mode: "classic", creatureId: "emberling", difficulty: "Normal" },
      loadRunContent(),
      sink,
    );
    const bot = new PlayBot(sim, loadRunContent(), "normal");
    driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), { maxTicks: 1800 });
    const banked = events.filter((e) => e.kind === "EssenceBanked") as GameEvent<"EssenceBanked">[];
    const kills = banked.filter((e) => (e.reason as string) === "kill");
    expect(kills.length).toBeGreaterThan(0);
    for (const e of banked) {
      expect(Number.isFinite(e.x)).toBe(true);
      expect(Number.isFinite(e.z)).toBe(true);
    }
    expect(kills.some((e) => Math.hypot(e.x, e.z) > 0.01)).toBe(true);
  });
});
