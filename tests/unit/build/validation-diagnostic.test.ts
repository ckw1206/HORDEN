import { describe, expect, it } from "vitest";
import type { UpgradeDef } from "@/content/upgrades";
import { attrDamage } from "@/content/upgrades";
import {
  assertValid,
  buildContentRegistry,
  createContentResolver,
  validateUpgrade,
  type ContentIssue,
} from "@/content/registry";

/**
 * `AGENTS.md` §4's acceptance sentence: *"A validation failure names the content
 * file, the field, and the rule ID it violates — a crash without that is a
 * diagnostics defect, not a content defect."* These tests assert the **text** of
 * the diagnostic, not merely that something throws.
 */

const resolver = createContentResolver();

function brokenUpgrade(): UpgradeDef {
  const bad = JSON.parse(JSON.stringify(attrDamage)) as UpgradeDef;
  (bad as { maxLevel: number }).maxLevel = 99;
  return bad;
}

describe("content validation diagnostic — names file, field and rule ID", () => {
  it("names the content file, the field and the rule ID in the message (R-10.8)", () => {
    const issues = validateUpgrade(brokenUpgrade(), "content/upgrades/attributes.ts", resolver);
    expect(issues.length).toBeGreaterThan(0);
    const text = issues.map((i) => `${i.file} :: ${i.field} :: [${i.ruleId}]`).join("\n");
    expect(text).toContain("content/upgrades/attributes.ts");
    expect(text).toContain("up_attr_damage.maxLevel");
    expect(text).toContain("[R-10.8]");
  });

  it("throws a message that names every file/field/rule in assertValid (R-10.8)", () => {
    let caught: Error | undefined;
    try {
      assertValid({
        ok: false,
        issues: [
          {
            file: "content/upgrades/attributes.ts",
            field: "up_attr_damage.maxLevel",
            ruleId: "R-10.8",
            message: "maxLevel 99 exceeds the Attribute cap 10",
          },
        ] satisfies ContentIssue[],
      });
    } catch (error) {
      caught = error as Error;
    }
    expect(caught).toBeDefined();
    expect(caught!.message).toContain("content/upgrades/attributes.ts");
    expect(caught!.message).toContain("up_attr_damage.maxLevel");
    expect(caught!.message).toContain("[R-10.8]");
  });

  it("does not throw when the report is clean (R-10.14)", () => {
    expect(() => assertValid({ ok: true, issues: [] })).not.toThrow();
  });

  it("returns a typed miss for an unknown upgrade id, not a throw (R-10.14)", () => {
    const registry = buildContentRegistry({ contentVersion: "test-1", stores: {} });
    const result = registry.lookup<UpgradeDef>("upgrade", "nope");
    expect(result.found).toBe(false);
  });
});
