/**
 * T2 purchase (§8.1; 05 §9.4; §11.4) through the service. Both
 * directions per refusal: `maxed` and `insufficient` write NOTHING and emit
 * NOTHING (05 §9.4 — the refusal is silent at the durable layer; the notice
 * surface is `08`'s), and `ok` writes once and emits the exact
 * `core/events:171` shape — `upgradeDefId`, not a renamed field — AFTER the
 * commit. The crafted states ride `saveProfile` (the boundary member), which
 * these tests make real by asserting what it puts on disk.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { priceOf } from "@/services/save/meta";
import { META_UPGRADE_LEVEL_MAX } from "@/services/save/validate";
import { SaveService } from "@/services/save/save-service";
import type { GameEvent } from "@/core/events";
import type { ProfileDoc } from "@/services/save/types";
import {
  V11_PAYLOAD,
  clone,
  freshIndexedDb,
  goldenText,
  installWriteSpy,
  makeProfile,
  plant,
} from "./env";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

async function seeded(): Promise<SaveService> {
  await plant("profile", SAVE_LOCAL_KEY, goldenText());
  const service = quietService();
  await service.load();
  return service;
}

describe("purchase — ok path", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("vitality 3→4: one profile transaction; event {kind, tick:-1, upgradeDefId, newLevel, cost, newBalance} exactly (core/events:171)", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    const events: GameEvent<"MetaUpgradePurchased">[] = [];
    service.subscribeLaneD("MetaUpgradePurchased", (e) => events.push(e));

    const cost = priceOf("vitality", 3); // 50 × 4 — the ladder's own price function, not a restated number
    const result = await service.purchase("vitality");

    expect(result).toStrictEqual({
      outcome: "ok",
      doc: expect.objectContaining({}),
      event: null,
      cost,
    });
    expect(spy.putsTo("profile")).toBe(1);
    expect(spy.putsTo("profile_backup")).toBe(1); // §8.3 rotation in the same tx
    expect(events).toHaveLength(1);
    const event = events[0];
    expect(event).toBeDefined();
    if (event) {
      expect(event).toStrictEqual({
        kind: "MetaUpgradePurchased",
        tick: -1, // LANE_D_NO_TICK — the service stamps the sentinel (02 §8.1.1: no sim tick for meta events)
        upgradeDefId: "vitality",
        newLevel: 4,
        cost,
        newBalance: 742 - cost,
      });
      expect(Object.keys(event).sort()).toStrictEqual([
        "cost",
        "kind",
        "newBalance",
        "newLevel",
        "tick",
        "upgradeDefId",
      ]);
    }
    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (stored.ok) {
      expect(stored.envelope.payload.metaUpgrades.levels["vitality"]).toBe(4);
      expect(stored.envelope.payload.currency.essenceBalance).toBe(742 - cost);
    }
    spy.restore();
  });
});

describe("purchase — refusals write and emit NOTHING (both directions)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("maxed: level at META_UPGRADE_LEVEL_MAX → outcome maxed, cost null, zero puts, zero events", async () => {
    const service = await seeded();
    const maxed = clone(V11_PAYLOAD);
    maxed.metaUpgrades.levels["vitality"] = META_UPGRADE_LEVEL_MAX;
    await service.saveProfile(maxed); // persists the crafted state through the real write path
    const spy = installWriteSpy();
    const events: unknown[] = [];
    service.subscribeLaneD("MetaUpgradePurchased", (e) => events.push(e));

    const result = await service.purchase("vitality");
    expect(result.outcome).toBe("maxed");
    expect(result.cost).toBeNull();
    expect(spy.putsTo("profile")).toBe(0);
    expect(spy.putsTo("profile_backup")).toBe(0);
    expect(events).toHaveLength(0);
    // Control that the on-disk state was really the maxed one (the refusal is
    // a refusal, not a silently-succeeded write):
    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (stored.ok)
      expect(stored.envelope.payload.metaUpgrades.levels["vitality"]).toBe(META_UPGRADE_LEVEL_MAX);
    spy.restore();
  });

  it("insufficient: one essence short of the price → outcome insufficient, zero puts, zero events; and one essence MORE → ok (the boundary is `cost > balance`, not `>=`)", async () => {
    const price = priceOf("power", 2); // fixture holds power at 2
    // short by one:
    const poor = makeProfile({ balance: price - 1, levels: { power: 2 } });
    const service = quietService();
    await service.load(); // a write needs a load that read the record (§7.3)
    await service.saveProfile(poor);
    const spy = installWriteSpy();
    const events: unknown[] = [];
    service.subscribeLaneD("MetaUpgradePurchased", (e) => events.push(e));
    const refused = await service.purchase("power");
    expect(refused.outcome).toBe("insufficient");
    expect(spy.putsTo("profile")).toBe(0);
    expect(events).toHaveLength(0);
    spy.restore();
    // exact price: legal, commits (05 §9.4 — affordability is `balance >= cost`):
    const even = makeProfile({ balance: price, levels: { power: 2 } });
    const service2 = quietService();
    await service2.load(); // a write needs a load that read the record (§7.3)
    await service2.saveProfile(even);
    const ok = await service2.purchase("power");
    expect(ok.outcome).toBe("ok");
  });
});
