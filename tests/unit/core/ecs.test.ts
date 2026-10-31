import { describe, expect, it } from "vitest";
import { NULL_HANDLE, allocHandle, freeHandle, gen, idx } from "@/core/ecs";

// charter §2.2 / R-16.7: handle = (generation << 32) | index,
// index = uint32 (low 32 bits), generation = uint16 (high bits).
describe("core/ecs handle packing", () => {
  describe("NULL_HANDLE", () => {
    it("is index 0 / generation 0", () => {
      expect(NULL_HANDLE).toBe(0);
      expect(idx(NULL_HANDLE)).toBe(0);
      expect(gen(NULL_HANDLE)).toBe(0);
    });
  });

  describe("idx / gen", () => {
    it("recovers an index round-tripped through packing", () => {
      expect(idx(allocHandle(7, 0))).toBe(7);
    });
    it("recovers a generation round-tripped through packing", () => {
      expect(gen(allocHandle(0, 3))).toBe(3);
    });
    it("keeps a large index within the uint32 range", () => {
      expect(idx(allocHandle(0xffffffff, 1))).toBe(0xffffffff);
    });
  });

  describe("allocHandle / freeHandle", () => {
    it("keeps the generation the slot currently holds", () => {
      expect(gen(allocHandle(2, 5))).toBe(5);
    });
    it("allocates the same index it is given", () => {
      expect(idx(allocHandle(9, 0))).toBe(9);
    });
    it("bumps the generation on free so a stale handle cannot match", () => {
      const handle = allocHandle(0, 0);
      const freed = freeHandle(handle);
      expect(gen(freed)).toBe(gen(handle) + 1);
      expect(idx(freed)).toBe(idx(handle));
    });
  });
});
