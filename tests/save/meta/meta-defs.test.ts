/**
 * R-15.5 single definition: `priceOf` and `applyPurchase` read the content
 * records (`@/content/meta`); `services/save/meta.ts` holds no price or cap
 * number of its own. Boundary cases of 05 §9.4's ordered checks (R-15.5) and
 * the refusal identity the hub-only gate (R-18.15) relies on.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { META_UPGRADE_DEFS, META_UPGRADE_LEVEL_MAX } from "@/content/meta";
import { applyPurchase, priceOf } from "@/services/save/meta";
import { validateProfileDoc } from "@/services/save/validate";
import { makeProfile } from "./fixtures";

describe("meta.ts reads the content defs (R-15.5)", () => {
  it("priceOf equals costBase × (level + 1) for every def and every level", () => {
    expect(META_UPGRADE_DEFS.length).toBeGreaterThan(0);
    for (const def of META_UPGRADE_DEFS) {
      for (let level = 0; level < META_UPGRADE_LEVEL_MAX; level++) {
        expect(priceOf(def.id, level)).toBe(def.costBase * (level + 1));
      }
    }
  });

  it("the module source declares no base-cost literal and no level-cap literal", () => {
    const src = readFileSync("src/services/save/meta.ts", "utf8")
      .split("\n")
      .filter((line) => !/^\s*(\/\*\*|\*|\/\/)/.test(line))
      .join("\n");
    for (const base of META_UPGRADE_DEFS.map((d) => String(d.costBase))) {
      expect(src).not.toMatch(new RegExp(`\\b${base}\\b`));
    }
    expect(src).not.toMatch(new RegExp(`\\b${META_UPGRADE_LEVEL_MAX}\\b`));
    expect(src).not.toMatch(/META_BASE_COST/);
    expect(src).toMatch(/@\/content\/meta/);
  });

  it("validate.ts declares no META_UPGRADE_LEVEL_MAX of its own and imports it from the owner (R-15.5; AGENTS §1 duplicate definition)", () => {
    const src = readFileSync("src/services/save/validate.ts", "utf8");
    expect(src).not.toMatch(/\b(const|let|var)\s+META_UPGRADE_LEVEL_MAX\b/);
    expect(src).toMatch(
      /import\s*\{[^}]*\bMETA_UPGRADE_LEVEL_MAX\b[^}]*\}\s*from\s*["']@\/content\/meta["']/,
    );
  });

  it("the load-side clamp enforces the content cap: the cap level reads ok, the cap plus one is repaired and clamped to the cap (R-15.5)", () => {
    const atCap = makeProfile({ levels: { vitality: META_UPGRADE_LEVEL_MAX } });
    expect(validateProfileDoc(atCap).status).toBe("ok");
    const overCap = validateProfileDoc(
      makeProfile({ levels: { vitality: META_UPGRADE_LEVEL_MAX + 1 } }),
    );
    expect(overCap.status).toBe("repaired");
    if (overCap.status !== "repaired") return;
    const repair = overCap.repairs.find((r) => r.path === "metaUpgrades.levels.vitality");
    expect(repair?.action).toBe("out-of-range-clamped");
    expect(repair?.rule).toContain("R-15.5");
    expect(repair?.to).toBe(META_UPGRADE_LEVEL_MAX);
    expect(overCap.value.metaUpgrades.levels.vitality).toBe(META_UPGRADE_LEVEL_MAX);
  });
});

describe("applyPurchase boundaries (05 §9.4; R-15.5)", () => {
  it("balance equal to the def-derived cost succeeds and leaves zero", () => {
    for (const def of META_UPGRADE_DEFS) {
      const profile = makeProfile({ balance: def.costBase });
      const r = applyPurchase(profile, def.id);
      expect(r.outcome).toBe("ok");
      expect(r.cost).toBe(def.costBase);
      expect(r.doc.currency.essenceBalance).toBe(0);
      expect(r.doc.metaUpgrades.levels[def.id]).toBe(1);
    }
  });

  it("one essence short refuses insufficient and returns the same object", () => {
    for (const def of META_UPGRADE_DEFS) {
      const profile = makeProfile({ balance: def.costBase - 1 });
      const r = applyPurchase(profile, def.id);
      expect(r.outcome).toBe("insufficient");
      expect(r.doc).toBe(profile);
    }
  });

  it("maxed is reported before insufficient: cap level at zero balance → maxed, cost null", () => {
    for (const def of META_UPGRADE_DEFS) {
      const profile = makeProfile({ balance: 0, levels: { [def.id]: META_UPGRADE_LEVEL_MAX } });
      const r = applyPurchase(profile, def.id);
      expect(r.outcome).toBe("maxed");
      expect(r.cost).toBeNull();
      expect(r.doc).toBe(profile);
    }
  });

  it("one call is one transform: the ok result is a fresh document, the input is not mutated", () => {
    const profile = makeProfile({ balance: 1000 });
    const before = JSON.stringify(profile);
    const r = applyPurchase(profile, "vitality");
    expect(r.doc).not.toBe(profile);
    expect(JSON.stringify(profile)).toBe(before);
  });
});
