import { describe, expect, it } from "vitest";
import { buildDamageLabFrame, HIT_FLASH_S, watchDamageFeedback } from "@/render/harness";
import { PRES_HIT_FLASH_S } from "@/render/models";
import { buildLabSim, driveHit } from "@/app/dev";
import { publishRenderSnapshot } from "@/sim";
import { idx, allocHandle } from "@/core/ecs";

/**
 * The §11.3 damage lab's integration, headless: a real sim, a real damage hit
 * through `world.queues.damage`, and a frame built from the published snapshot
 * and the resulting `DamageDealt`. This is what proves the harness is not vacuous
 * — a `DamageDealt` the `DamageSystem` published becomes a damage number at the
 * target's snapshot position, and the target's quad flashes (`15` §11.3.1).
 *
 * No WebGL and no DOM: the lab's *output* is the {@link buildDamageLabFrame}
 * rows, which the renderer consumes (`AGENTS.md` §4).
 */
describe("render/harness damage lab integration — 15 §11.3", () => {
  it("drives a real DamageDealt into a damage number and a hit flash", () => {
    const { sim, drain } = buildLabSim("damage");
    // The lab's fixture targets are seeded into the sim's stores.
    const snapshot = publishRenderSnapshot(sim, 0);
    expect(snapshot.entities.length).toBeGreaterThan(0);

    driveHit(sim, 10, 12, false);
    const events = drain();
    expect(events.some((e) => e.kind === "DamageDealt")).toBe(true);

    const feedback = watchDamageFeedback(events, new Map());
    const frame = buildDamageLabFrame(
      publishRenderSnapshot(sim, 0),
      events,
      { flashUntil: feedback },
      HIT_FLASH_S,
    );

    expect(frame.numbers.length).toBeGreaterThan(0);
    expect(frame.numbers[0]!.amount).toBeGreaterThan(0);
    const flashed = frame.quads.find((q) => q.index === idx(allocHandle(10, 0)))!;
    expect(flashed.flash).toBeGreaterThan(0);
  });

  it("flashes for the shipped window, from one declaration site — 09 §7.3", () => {
    // The lab tunes the same window the shipped models use, so a lab hit is the hit a
    // player sees. A second declaration of the window lets the lab show a feel the
    // game does not have.
    expect(HIT_FLASH_S).toBe(PRES_HIT_FLASH_S);
    expect(HIT_FLASH_S).toBeGreaterThan(0);
  });
});
