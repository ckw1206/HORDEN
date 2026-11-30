/**
 * R-11.26: every param name the modifier registry owns has a combine rule, and the
 * registry's load-time check names the file, field and rule when one is missing.
 */

import { describe, expect, it } from "vitest";
import {
  ELITE_MODIFIER_DEFS,
  MODIFIER_PARAM_COMBINE,
  MODIFIER_PARAM_NAMES,
  validateModifierRegistry,
} from "@/content/enemies/elites";

describe("R-11.26 — modifier param combine rules", () => {
  it("every registry param name has a combine rule", () => {
    expect(MODIFIER_PARAM_NAMES.length).toBeGreaterThan(0);
    for (const name of MODIFIER_PARAM_NAMES) {
      expect(["additive", "factor", "burst"]).toContain(MODIFIER_PARAM_COMBINE[name]);
    }
  });

  it("the load check fails, naming file, field and rule, when a rule is removed", () => {
    expect(() => validateModifierRegistry(ELITE_MODIFIER_DEFS)).not.toThrow();
    for (const name of MODIFIER_PARAM_NAMES) {
      const without: Record<string, "additive" | "factor" | "burst"> = {
        ...(MODIFIER_PARAM_COMBINE as Record<string, "additive" | "factor" | "burst">),
      };
      delete without[name];
      expect(() => validateModifierRegistry(ELITE_MODIFIER_DEFS, without)).toThrow(
        new RegExp(`modifiers/index\\.ts: param "${name}" has no combine rule \\(R-11\\.26\\)`),
      );
    }
  });

  it("a record declaring a param with no rule fails, naming the record and field", () => {
    const stray = { ...ELITE_MODIFIER_DEFS[0]!, params: { mysteryPct: 1 } };
    expect(() => validateModifierRegistry([stray])).toThrow(
      /params\.mysteryPct has no combine rule \(R-11\.26\)/,
    );
  });
});
