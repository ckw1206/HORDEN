/**
 * `tests/unit/app/hub/hub-port-purchase` — the hub port's purchase path (`08` §4.6, `05` §9.4):
 * `R-15.5` refusals leave the profile unchanged and write nothing, and `R-18.15` refuses
 * every purchase while a run is live.
 */

import { describe, expect, it, vi } from "vitest";

import type { MetaUpgradeId } from "@/core/contracts";
import { createHubPort, type HubPortSave } from "@/app/hub";
import { META_UPGRADE_LEVEL_MAX } from "@/services/save/validate";
import { applyPurchase, type PurchaseResult } from "@/services/save/meta";
import type { ProfileDoc } from "@/services/save";

import { createCampSeam } from "./camp-seam";
import { clone, makeProfile, type ProfileOptions } from "../../../save/meta/fixtures";

interface Rig {
  readonly port: ReturnType<typeof createHubPort>;
  readonly store: { profile: ProfileDoc };
  /** One entry per durable write, as `SaveService.purchase` performs on an `ok` outcome. */
  readonly writes: ProfileDoc[];
  readonly purchase: ReturnType<typeof vi.fn<HubPortSave["purchase"]>>;
}

function rig(options: ProfileOptions, live: () => boolean, failWrite = false): Rig {
  const store = { profile: makeProfile(options) };
  const writes: ProfileDoc[] = [];
  const purchase = vi.fn<HubPortSave["purchase"]>((id: MetaUpgradeId): Promise<PurchaseResult> => {
    const result = applyPurchase(store.profile, id);
    if (result.outcome !== "ok") return Promise.resolve(result);
    if (failWrite) return Promise.reject(new Error("write failed"));
    store.profile = result.doc;
    writes.push(result.doc);
    return Promise.resolve(result);
  });
  const save: HubPortSave = {
    load: () => Promise.reject(new Error("unused")),
    peekProfile: () => store.profile,
    purchase,
    ...createCampSeam(
      () => store.profile,
      (doc) => {
        store.profile = doc;
      },
    ),
  };
  const settings = { read: vi.fn(), write: vi.fn() };
  const port = createHubPort({ save, settings, isRunLive: live });
  return { port, store, writes, purchase };
}

describe("R-15.5 purchaseUpgrade refusals leave the profile unchanged and write nothing", () => {
  it("R-15.5: a profile that cannot pay gets INSUFFICIENT_ESSENCE", async () => {
    const r = rig({ balance: 49 }, () => false);
    const before = clone(r.store.profile);
    expect(await r.port.purchaseUpgrade("vitality")).toEqual({
      ok: false,
      reason: "INSUFFICIENT_ESSENCE",
    });
    expect(r.store.profile).toEqual(before);
    expect(r.writes).toHaveLength(0);
  });

  it("R-15.5: a maxed upgrade gets MAX_LEVEL even with Essence to spare", async () => {
    const r = rig({ balance: 100_000, levels: { power: META_UPGRADE_LEVEL_MAX } }, () => false);
    const before = clone(r.store.profile);
    expect(await r.port.purchaseUpgrade("power")).toEqual({ ok: false, reason: "MAX_LEVEL" });
    expect(r.store.profile).toEqual(before);
    expect(r.writes).toHaveLength(0);
  });

  it("R-15.5: a write that fails reports WRITE_FAILED", async () => {
    const r = rig({ balance: 1000 }, () => false, true);
    expect(await r.port.purchaseUpgrade("agility")).toEqual({ ok: false, reason: "WRITE_FAILED" });
  });

  it("R-15.5: the good direction: a payable purchase is ok, writes once and raises the level", async () => {
    const r = rig({ balance: 1000 }, () => false);
    expect(await r.port.purchaseUpgrade("recovery")).toEqual({ ok: true });
    expect(r.writes).toHaveLength(1);
    const model = await r.port.readProfile();
    expect(model.metaLevels.recovery).toBe(1);
    expect(model.essenceBalance).toBeLessThan(1000);
  });
});

describe("R-18.15 the hub port refuses a purchase while a run is live", () => {
  it("R-18.15: with a run live, a payable purchase returns RUN_LIVE and never reaches the save", async () => {
    const r = rig({ balance: 1000 }, () => true);
    const before = clone(r.store.profile);
    expect(await r.port.purchaseUpgrade("vitality")).toEqual({ ok: false, reason: "RUN_LIVE" });
    expect(r.purchase).not.toHaveBeenCalled();
    expect(r.writes).toHaveLength(0);
    expect(r.store.profile).toEqual(before);
  });

  it("R-18.15: the guard reads the live state at call time, so the same port buys once the run ends", async () => {
    let live = true;
    const r = rig({ balance: 1000 }, () => live);
    expect(await r.port.purchaseUpgrade("vitality")).toEqual({ ok: false, reason: "RUN_LIVE" });
    live = false;
    expect(await r.port.purchaseUpgrade("vitality")).toEqual({ ok: true });
    expect(r.writes).toHaveLength(1);
  });
});

describe("08 §4.6 the profile read model carries the meta levels and the statistics", () => {
  it("copies the durable levels and the nine counters", async () => {
    const r = rig(
      { balance: 7, levels: { precision: 3 }, statistics: { totalKills: 12, totalRuns: 2 } },
      () => false,
    );
    const model = await r.port.readProfile();
    expect(model.metaLevels).toEqual({
      vitality: 0,
      power: 0,
      agility: 0,
      precision: 3,
      recovery: 0,
    });
    expect(model.statistics.totalKills).toBe(12);
    expect(model.statistics.totalRuns).toBe(2);
    expect(Object.keys(model.statistics)).toHaveLength(9);
    expect(model.metaLevels).not.toBe(r.store.profile.metaUpgrades.levels);
  });
});
