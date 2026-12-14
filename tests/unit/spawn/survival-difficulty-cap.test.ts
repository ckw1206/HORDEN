/** D-711 / R-18.19: Survival's D has no upper clamp; Classic keeps DIFFICULTY_MAX. */
import { describe, expect, it } from "vitest";
import { DIFFICULTY_MAX } from "@/content/balance";
import { difficulty } from "@/sim/spawn/difficulty";

const at = (runTimeS: number, regionIndex: number) =>
  difficulty({ runTimeS, regionIndex, playerLevel: 30, setting: "normal" });

describe("R-18.19 Survival difficulty never stops rising", () => {
  it("keeps Classic at its clamp", () => {
    expect(at(3600, 1)).toBe(DIFFICULTY_MAX);
  });

  it("keeps rising in Survival for as long as the run lasts, and stays finite", () => {
    let prev = at(0, 0);
    for (let t = 60; t <= 4 * 3600; t += 60) {
      const d = at(t, 0);
      expect(d).toBeGreaterThan(prev);
      expect(Number.isFinite(d)).toBe(true);
      prev = d;
    }
    expect(at(1800, 0)).toBeGreaterThan(DIFFICULTY_MAX * 2);
  });
});
