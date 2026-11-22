/**
 * R-31.19 — the Armory forge cues: every upgrade-attempt outcome the inventory can produce
 * (R-23.24) and a repair (R-23.27) has its own registered cue with its own files, and the hub
 * port tells the host which one to sound only after the action committed.
 */
import { describe, expect, it, vi } from "vitest";
import { createHubPort, type HubPortSave } from "@/app/hub";
import { CUE_DEFS, cueDef, FORGE_CUES, type ForgeResult } from "@/services/audio";
import type { ProfileDoc } from "@/services/save";
import { upgradeOutcomeOf, upgradeRoll } from "@/services/save/inventory";
import { gearDoc, itemRecord } from "../ui/gear-profile";
import { createCampSeam } from "../app/hub/camp-seam";

/** Every outcome `upgradeOutcomeOf` returns over every level below the cap and every roll. */
function reachableOutcomes(): Set<string> {
  const seen = new Set<string>();
  for (let level = 0; level < 10; level += 1) {
    for (let roll = 0; roll < 100; roll += 0.5) seen.add(upgradeOutcomeOf(level, roll));
  }
  return seen;
}

describe("R-31.19 every forge result has its own cue", () => {
  const results = [...reachableOutcomes(), "repair"].sort();

  it("R-31.19: maps exactly the reachable upgrade outcomes and a repair, nothing else", () => {
    expect(results).toEqual(["break", "fail", "repair", "reset", "success"]);
    expect(Object.keys(FORGE_CUES).sort()).toEqual(results);
  });

  it("R-31.19: gives each result a registered cue on the UI bus, no two the same", () => {
    const cues = results.map((r) => FORGE_CUES[r as ForgeResult]);
    for (const [i, cue] of cues.entries()) {
      expect(cueDef(cue), results[i]).toBeDefined();
      expect(cueDef(cue)!.bus, cue).toBe("ui");
    }
    expect(new Set(cues).size).toBe(results.length);
  });

  it("R-31.19: gives no two forge cues a file in common, and no menu cue one of theirs", () => {
    const forge = new Set(Object.values(FORGE_CUES));
    const files = [...forge].flatMap((cue) => cueDef(cue)!.files);
    expect(new Set(files).size).toBe(files.length);
    const menuFiles = CUE_DEFS.filter((d) => d.bus === "ui" && !forge.has(d.id)).flatMap(
      (d) => d.files,
    );
    for (const file of files) expect(menuFiles, file).not.toContain(file);
  });
});

function rig(doc: ProfileDoc) {
  const held = { doc };
  const save: HubPortSave = {
    load: () => Promise.reject(new Error("unused")),
    peekProfile: () => held.doc,
    ...createCampSeam(
      () => held.doc,
      (next) => {
        held.doc = next;
      },
    ),
  };
  const forge = vi.fn<(result: ForgeResult) => void>();
  const port = createHubPort({
    save,
    settings: { read: vi.fn(), write: vi.fn() },
    isRunLive: () => false,
    onForgeResult: forge,
  });
  return { port, forge };
}

/** The first attempt count whose attempt from `level` on item 1 is `outcome` (R-23.25). */
function attemptsFor(level: number, outcome: string): number {
  for (let attempts = 0; ; attempts += 1) {
    if (upgradeOutcomeOf(level, upgradeRoll(1, attempts)) === outcome) return attempts;
  }
}

describe("R-31.19 the hub port reports a committed forge result", () => {
  it.each(["success", "fail", "reset", "break"] as const)(
    "R-31.19: an upgrade attempt that is a %s reports that outcome once",
    async (outcome) => {
      const item = itemRecord(1, { upgradeLevel: 5, attempts: attemptsFor(5, outcome) });
      const r = rig(gearDoc([item], { gold: 99_999, shards: 999, cores: 99 }));
      expect(await r.port.upgradeItem(1)).toEqual({ ok: true, upgrade: outcome });
      expect(r.forge.mock.calls).toEqual([[outcome]]);
    },
  );

  it("R-31.19: a repair reports `repair` once", async () => {
    const r = rig(gearDoc([itemRecord(1, { broken: true })], { sigils: 1 }));
    expect(await r.port.repairItem(1)).toEqual({ ok: true });
    expect(r.forge.mock.calls).toEqual([["repair"]]);
  });

  it("R-31.19: a refused upgrade or repair, and any other camp action, reports nothing", async () => {
    const r = rig(gearDoc([itemRecord(1), itemRecord(2, { broken: true })]));
    expect((await r.port.upgradeItem(1)).ok).toBe(false);
    expect((await r.port.repairItem(2)).ok).toBe(false);
    expect((await r.port.equipItem("warrior", "gloves", 1)).ok).toBe(true);
    expect(r.forge).not.toHaveBeenCalled();
  });
});
