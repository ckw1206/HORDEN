/** `R-21.11` / `R-5.12` — Thornstorm Flurry: four sweeps from the fire tick's origin and aim, 0.12 s apart. */
import { describe, expect, it } from "vitest";
import { thornstormFlurry } from "@/content/abilities";
import { secondsToTicks } from "@/core/time";
import { foldAbilityZones } from "@/sim/hash/zone-fold";
import { peekAbilityZones } from "@/sim/systems/ability-zones";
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

const AIM_PLUS_X = Math.PI / 2;

function run() {
  const h = newHarness();
  immortal(h.sim);
  equip(h.sim, [thornstormFlurry]);
  placePlayer(h.sim, 0, 0);
  const target = spawnDummy(h.sim, 2, 0);
  h.drainEvents();
  return { h, target };
}

describe("R-21.11 thornstorm_flurry", () => {
  it("R-21.11: deals multiHitTicks hits to one enemy, hit k at fire tick + k × 0.12 s", () => {
    const { h, target } = run();
    drive(h, 40, tape(AIM_PLUS_X));
    const hits = damageEvents(h.drainEvents(), target).filter(
      (e) => e.abilityId === "thornstorm_flurry",
    );
    const spacing = secondsToTicks(thornstormFlurry.multiHitIntervalS);
    expect(hits.length).toBe(thornstormFlurry.multiHitTicks);
    hits.forEach((e, k) => expect(e.tick - hits[0]!.tick).toBe(k * spacing));
  });

  it("R-21.11: later hits use the fire tick's aim, not the caster's later one", () => {
    const { h, target } = run();
    drive(h, 3, tape(AIM_PLUS_X));
    // Turn away after the first hit: the pending sweeps still face +x and keep landing.
    drive(h, 40, tape(-AIM_PLUS_X));
    const hits = damageEvents(h.drainEvents(), target).filter(
      (e) => e.abilityId === "thornstorm_flurry",
    );
    expect(hits.length).toBe(thornstormFlurry.multiHitTicks);
  });

  it("R-21.11: pending sweeps are zone-store state and are hashed (aim)", () => {
    const { h } = run();
    for (let i = 0; i < 10 && (peekAbilityZones(h.sim.world)?.liveCount ?? 0) === 0; i += 1) {
      h.step(1, tape(AIM_PLUS_X));
    }
    const zone = peekAbilityZones(h.sim.world)!.records.find((z) => z.live)!;
    expect(zone.sector).toBe(true);
    const before = foldAbilityZones(0n, h.sim.world);
    zone.aimX = -zone.aimX;
    expect(foldAbilityZones(0n, h.sim.world)).not.toBe(before);
  });

  it("R-21.11: every sweep slot is released after the last hit (zone pool invariant)", () => {
    const { h } = run();
    drive(h, 60, tape(AIM_PLUS_X));
    expect(peekAbilityZones(h.sim.world)!.liveCount).toBe(0);
  });
});
