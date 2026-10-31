import { describe, expect, it } from "vitest";
import { isContentMiss } from "@/content/registry";
import { createFixtureSpec, loadRealRegistry, FIX_VERSION } from "./content-fixture";

// 14 §3 "Content fixture vs real loader" (R-10.14, R-16.8): FIX_* stub
// registries declare exactly the records a test needs with a fixed version
// string; loadRealRegistry() returns the shipped registry with its real version
// folded into the hash seed. Unit tests use stubs.
describe("harness/content-fixture", () => {
  it("builds a registry carrying the fixed version string", () => {
    const reg = createFixtureSpec().build();
    expect(reg.contentVersion).toBe(FIX_VERSION);
  });

  it("declares exactly the records a test needs, and nothing more", () => {
    const reg = createFixtureSpec()
      .creature("fix_creature", { id: "fix_creature" })
      .ability("fix_ability", { id: "fix_ability" })
      .build();

    const found = reg.lookup<{ id: string }>("creature", "fix_creature");
    expect(found.found).toBe(true);
    if (found.found) {
      expect(found.record.id).toBe("fix_creature");
    }

    // A second record the spec did not declare is a typed miss, not `undefined`.
    const miss = reg.lookup("enemy", "not_declared");
    expect(isContentMiss(miss)).toBe(true);
  });

  it("contentVersion is a fixed string, not a wall-clock or random fingerprint", () => {
    expect(FIX_VERSION).toBe(createFixtureSpec().build().contentVersion);
  });

  it("loadRealRegistry reports honestly that no shipped content exists yet", () => {
    // The real content/ substores have no records at M0 (15-roadmap.md §5 M0).
    // The loader must not fabricate an empty registry that pretends to be real.
    expect(() => loadRealRegistry()).toThrow(/content/i);
  });
});
