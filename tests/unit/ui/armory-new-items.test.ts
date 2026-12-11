import { describe, expect, it } from "vitest";
import { highestItemUid, newArmoryItems } from "@/ui/shell/hub-shell";
import type { ProfileReadModel } from "@/core/contracts";

const profile = (uids: number[]): ProfileReadModel =>
  ({ inventory: { items: uids.map((uid) => ({ uid })) } }) as unknown as ProfileReadModel;

describe("Armory new-item dot", () => {
  it("counts items above the seen mark and nothing before the mark is baselined", () => {
    expect(newArmoryItems(profile([1, 2, 3]), 1)).toBe(2);
    expect(newArmoryItems(profile([1, 2, 3]), 3)).toBe(0);
    expect(newArmoryItems(profile([1, 2, 3]), -1)).toBe(0);
    expect(newArmoryItems(null, 0)).toBe(0);
  });
  it("finds the highest uid held", () => {
    expect(highestItemUid(profile([4, 9, 2]))).toBe(9);
    expect(highestItemUid(profile([]))).toBe(0);
  });
});
