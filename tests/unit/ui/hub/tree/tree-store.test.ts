/**
 * Tree store (`08` §16.3). Rules: R-22.13 and R-22.14 (an allocation re-reads the durable
 * profile, a refusal changes nothing), R-22.4 (reset), R-18.15 (a refusal reason is shown).
 */
import { describe, expect, it, vi } from "vitest";
import type { ProfileReadModel, TreeOutcome } from "@/core/contracts";
import { createTreeStore } from "@/ui/hub/tree";

const profile = (essenceBalance: number): ProfileReadModel =>
  ({ essenceBalance, skillTrees: {} }) as unknown as ProfileReadModel;

function port(outcome: TreeOutcome, fresh = profile(70)) {
  return {
    allocateTreeNode: vi.fn(() => Promise.resolve(outcome)),
    resetSkillTree: vi.fn(() => Promise.resolve(outcome)),
    readProfile: vi.fn(() => Promise.resolve(fresh)),
  };
}

describe("createTreeStore", () => {
  it("R-22.14: a committed allocation re-reads the durable profile and reports it done", async () => {
    const p = port({ ok: true });
    const store = createTreeStore(p, profile(100), "archer");
    await store.getState().allocate("archer_quickdraw_t1");
    expect(p.allocateTreeNode).toHaveBeenCalledWith("archer", "archer_quickdraw_t1");
    expect(store.getState().profile.essenceBalance).toBe(70);
    expect(store.getState()).toMatchObject({ done: "allocated", refusal: null, pending: false });
  });

  it("R-22.13: a refusal keeps the profile, names the reason and does not re-read", async () => {
    const p = port({ ok: false, reason: "NOT_CONNECTED" });
    const store = createTreeStore(p, profile(100), "archer");
    await store.getState().allocate("archer_quickdraw_b9");
    expect(p.readProfile).not.toHaveBeenCalled();
    expect(store.getState().profile.essenceBalance).toBe(100);
    expect(store.getState()).toMatchObject({ done: null, refusal: "NOT_CONNECTED" });
  });

  it("R-22.4: reset calls the port for the current class and closes the dialog", async () => {
    const p = port({ ok: true });
    const store = createTreeStore(p, profile(0), "mage");
    store.getState().askRespec();
    expect(store.getState().confirming).toBe(true);
    await store.getState().respec();
    expect(p.resetSkillTree).toHaveBeenCalledWith("mage");
    expect(store.getState()).toMatchObject({ done: "reset", confirming: false });
  });

  it("a rejected write is WRITE_FAILED, and a second request while one is pending is inert", async () => {
    const failing = {
      allocateTreeNode: vi.fn(() => Promise.reject(new Error("x"))),
      resetSkillTree: vi.fn(),
      readProfile: vi.fn(),
    };
    const store = createTreeStore(failing, profile(10), "archer");
    await store.getState().allocate("n");
    expect(store.getState().refusal).toBe("WRITE_FAILED");
    const slow = port({ ok: true });
    const s2 = createTreeStore(slow, profile(10), "archer");
    const first = s2.getState().allocate("a");
    await s2.getState().allocate("b");
    await first;
    expect(slow.allocateTreeNode).toHaveBeenCalledTimes(1);
  });

  it("selecting a class clears the selection and the refusal", () => {
    const store = createTreeStore(port({ ok: true }), profile(0), "archer");
    store.getState().selectNode("archer_quickdraw_t1");
    store.getState().selectClass("warrior");
    expect(store.getState()).toMatchObject({
      classId: "warrior",
      selectedId: null,
      refusal: null,
    });
  });
});
