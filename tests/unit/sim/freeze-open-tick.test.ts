/**
 * `07` §8.4 / R-19.11 — a choice screen freezes the sim from the moment it opens.
 * A system earlier in the tick that moves the session into `LEVEL_UP` must stop
 * every later system whose mask excludes it, on that same tick, not one tick late.
 */
import { describe, expect, it } from "vitest";
import type { Sim } from "@/sim";
import { REGISTRY, createSystemRegistry, phaseMask, type SystemDef } from "@/sim/systems/registry";

const INPUT = { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: 0 };

describe("R-19.11 the tick that opens a choice", () => {
  it("R-19.11: a system masked to RUN_ACTIVE does not run after an earlier system opens LEVEL_UP", () => {
    const ran: string[] = [];
    const sim = {
      world: { run: { phase: "RUN_ACTIVE" }, progression: { levelUpState: "LU_PRESENT" } },
    } as unknown as Sim;
    const opener: SystemDef = {
      id: "LevelUpSystem" as SystemDef["id"],
      order: 10,
      phaseMask: phaseMask("RUN_ACTIVE", "LEVEL_UP"),
      needsRender: false,
      run: (s) => {
        ran.push("opener");
        (s.world.run as { phase: string }).phase = "LEVEL_UP";
      },
    };
    const gameplay: SystemDef = {
      id: "StageSystem" as SystemDef["id"],
      order: 20,
      phaseMask: phaseMask("RUN_ACTIVE"),
      needsRender: false,
      run: () => {
        ran.push("gameplay");
      },
    };
    createSystemRegistry([opener, gameplay]).run(sim, INPUT, "RUN_ACTIVE");
    expect(ran).toEqual(["opener"]);
  });

  it("R-19.11: a system whose mask includes the new phase still runs", () => {
    const ran: string[] = [];
    const sim = {
      world: { run: { phase: "RUN_ACTIVE" }, progression: { levelUpState: "LU_PRESENT" } },
    } as unknown as Sim;
    const opener: SystemDef = {
      id: "LevelUpSystem" as SystemDef["id"],
      order: 10,
      phaseMask: phaseMask("RUN_ACTIVE", "LEVEL_UP"),
      needsRender: false,
      run: (s) => {
        (s.world.run as { phase: string }).phase = "LEVEL_UP";
      },
    };
    const during: SystemDef = {
      id: "CleanupSystem" as SystemDef["id"],
      order: 20,
      phaseMask: phaseMask("RUN_ACTIVE", "LEVEL_UP"),
      needsRender: false,
      run: () => {
        ran.push("during");
      },
    };
    createSystemRegistry([opener, during]).run(sim, INPUT, "RUN_ACTIVE");
    expect(ran).toEqual(["during"]);
  });

  it("R-19.11: in the real registry StageSystem and RoundSystem exclude LEVEL_UP", () => {
    for (const id of ["StageSystem", "RoundSystem"]) {
      const def = REGISTRY.defs.find((d) => d.id === id)!;
      expect(def.phaseMask & phaseMask("LEVEL_UP")).toBe(0);
    }
  });
});
