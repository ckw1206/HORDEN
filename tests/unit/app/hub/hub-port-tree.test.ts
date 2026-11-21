/**
 * `app/hub/hub-port` — the skill tree actions (`12` §16.4). Rules: R-22.13 (connected nodes),
 * R-22.14 (price paid from the Essence balance), R-22.4 (reset refund), R-18.15 (camp-only).
 */

import { describe, expect, it, vi } from "vitest";
import { createHubPort, toProfileReadModel, type HubPortSave } from "@/app/hub";
import type { ProfileReadModel } from "@/core/contracts";
import { defaultProfile } from "@/services/save/defaults";
import type { ProfileDoc } from "@/services/save";
import { createCampSeam } from "./camp-seam";

function rig(essence: number, options: { live?: boolean; failWrite?: boolean } = {}) {
  const start: ProfileDoc = defaultProfile();
  start.currency.essenceBalance = essence;
  const held = { doc: start };
  const seam = createCampSeam(
    () => held.doc,
    (next) => {
      held.doc = next;
    },
    { failWrite: () => options.failWrite === true },
  );
  const save: HubPortSave = {
    load: () => Promise.reject(new Error("unused")),
    peekProfile: () => held.doc,
    purchase: () => Promise.reject(new Error("unused")),
    ...seam,
  };
  const changed = vi.fn<(profile: ProfileReadModel) => void>();
  const port = createHubPort({
    save,
    settings: { read: vi.fn(), write: vi.fn() },
    isRunLive: () => options.live === true,
    onProfileChanged: changed,
  });
  return { port, held, changed };
}

describe("profile read model (R-22.13)", () => {
  it("R-22.13: carries each class's allocated nodes and Essence spent", () => {
    const doc = defaultProfile();
    doc.skillTrees.byClass.archer = { allocated: { archer_quickdraw_t1: 1 }, essenceSpent: 30 };
    const model = toProfileReadModel(doc);
    expect(model.skillTrees["archer"]).toEqual({
      allocated: { archer_quickdraw_t1: 1 },
      essenceSpent: 30,
    });
    expect(model.skillTrees["mage"]).toEqual({ allocated: {}, essenceSpent: 0 });
  });
});

describe("tree actions (R-22.13, R-22.14, R-22.4, R-18.15)", () => {
  it("R-22.14: allocating pays the price, saves the node and republishes the profile", async () => {
    const r = rig(100);
    expect(await r.port.allocateTreeNode("archer", "archer_quickdraw_t1")).toEqual({ ok: true });
    expect(r.held.doc.currency.essenceBalance).toBe(70);
    expect(r.held.doc.skillTrees.byClass.archer).toEqual({
      allocated: { archer_quickdraw_t1: 1 },
      essenceSpent: 30,
    });
    expect(r.changed).toHaveBeenCalledOnce();
  });

  it("R-22.13, R-22.14: refusals map to the reasons the screen words, and change nothing", async () => {
    const r = rig(10);
    expect(await r.port.allocateTreeNode("archer", "archer_quickdraw_t1")).toEqual({
      ok: false,
      reason: "INSUFFICIENT_ESSENCE",
    });
    expect(await r.port.allocateTreeNode("archer", "archer_quickdraw_t2")).toEqual({
      ok: false,
      reason: "NOT_CONNECTED",
    });
    expect(await r.port.allocateTreeNode("archer", "ghost")).toEqual({
      ok: false,
      reason: "NOT_ALLOWED",
    });
    expect(await r.port.resetSkillTree("archer")).toEqual({
      ok: false,
      reason: "NOTHING_TO_RESET",
    });
    expect(r.held.doc.currency.essenceBalance).toBe(10);
    expect(r.changed).not.toHaveBeenCalled();
  });

  it("R-22.4: reset clears the class tree and refunds its Essence", async () => {
    const r = rig(100);
    await r.port.allocateTreeNode("archer", "archer_quickdraw_t1");
    await r.port.allocateTreeNode("archer", "archer_quickdraw_t2");
    expect(r.held.doc.currency.essenceBalance).toBe(24);
    expect(await r.port.resetSkillTree("archer")).toEqual({ ok: true });
    expect(r.held.doc.currency.essenceBalance).toBe(100);
    expect(r.held.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
  });

  it("R-18.15: both actions are refused while a run is live, and a failed write is WRITE_FAILED", async () => {
    const live = rig(100, { live: true });
    expect(await live.port.allocateTreeNode("archer", "archer_quickdraw_t1")).toEqual({
      ok: false,
      reason: "RUN_LIVE",
    });
    expect(await live.port.resetSkillTree("archer")).toEqual({ ok: false, reason: "RUN_LIVE" });
    const failing = rig(100, { failWrite: true });
    expect(await failing.port.allocateTreeNode("archer", "archer_quickdraw_t1")).toEqual({
      ok: false,
      reason: "WRITE_FAILED",
    });
  });
});
