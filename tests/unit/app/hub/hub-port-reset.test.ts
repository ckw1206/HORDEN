/**
 * `app/hub/hub-port` — the progress reset (`R-15.14`): refused while a run is live, a failed
 * write reports `WRITE_FAILED` and leaves the shell where it is, a commit tells the shell.
 */

import { describe, expect, it, vi } from "vitest";
import { createHubPort, type HubPortSave } from "@/app/hub";
import { defaultProfile } from "@/services/save/defaults";

function rig(options: { live?: boolean; fail?: boolean } = {}) {
  const resetProgress = vi.fn(() =>
    options.fail === true ? Promise.reject(new Error("write failed")) : Promise.resolve(),
  );
  const unused = () => Promise.reject(new Error("unused"));
  const save: HubPortSave = {
    load: unused,
    peekProfile: () => defaultProfile(),
    purchase: unused,
    equipItem: unused,
    unequipSlot: unused,
    upgradeItem: unused,
    rerollAffix: unused,
    salvageItem: unused,
    allocateTreeNode: unused,
    resetSkillTree: unused,
    resetProgress,
  };
  const onProgressReset = vi.fn();
  const port = createHubPort({
    save,
    settings: { read: vi.fn(), write: vi.fn() },
    isRunLive: () => options.live === true,
    onProgressReset,
  });
  return { port, resetProgress, onProgressReset };
}

describe("hub port resetProgress (R-15.14)", () => {
  it("commits through the save service and tells the shell", async () => {
    const { port, resetProgress, onProgressReset } = rig();
    expect(await port.resetProgress()).toStrictEqual({ ok: true });
    expect(resetProgress).toHaveBeenCalledOnce();
    expect(onProgressReset).toHaveBeenCalledOnce();
  });

  it("is refused while a run is live and never reaches the save service", async () => {
    const { port, resetProgress, onProgressReset } = rig({ live: true });
    expect(await port.resetProgress()).toStrictEqual({ ok: false, reason: "RUN_LIVE" });
    expect(resetProgress).not.toHaveBeenCalled();
    expect(onProgressReset).not.toHaveBeenCalled();
  });

  it("a failed write is WRITE_FAILED and the shell stays put", async () => {
    const { port, onProgressReset } = rig({ fail: true });
    expect(await port.resetProgress()).toStrictEqual({ ok: false, reason: "WRITE_FAILED" });
    expect(onProgressReset).not.toHaveBeenCalled();
  });
});
