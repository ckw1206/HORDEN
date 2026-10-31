import { describe, expect, it } from "vitest";
import { buildFixMinWorld, FIX_MIN_WORLD_IDS } from "./fix-min-world";

// 14 §3: a FIX_* stub declares exactly the records a test needs, one per kind
// (02 §10.2). This pins that the minimal world resolves each declared record and
// nothing else -- so a later edit that drops a record fails here rather than in
// a distant test that assumed it existed.
describe("fixtures/content/fix-min-world", () => {
  const reg = buildFixMinWorld().build();

  it.each(Object.entries(FIX_MIN_WORLD_IDS))("resolves the declared %s record", (kind, id) => {
    const result = reg.lookup<{ id: string }>(kind, id);
    expect(result.found).toBe(true);
    if (result.found) {
      expect(result.record.id).toBe(id);
    }
  });

  it("does not resolve a record it did not declare", () => {
    expect(reg.lookup("region", "fix_min_region").found).toBe(false);
  });
});
