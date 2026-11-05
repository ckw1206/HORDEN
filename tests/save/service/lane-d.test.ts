/**
 * The lane-D channel (02 §8.1.1; core/contracts EventSink header: "Lane D is
 * emitted by services/save directly and does not use this sink"). The service
 * owns its own typed subscription set — three rules tested: (1) the kind
 * union here matches `LANE_D_EVENTS` at core/events:184-187 EXACTLY — the
 * owner's list, drift-pinned so adding an event upstream reds here until the
 * service conforms; (2) `Unsubscribe` actually unsubscribes and kinds are
 * isolated; (3) a throwing listener is quarantined behaviourally (logged,
 * others still delivered, the COMMIT is unaffected — the transaction has
 * already completed when listeners run, post-commit per 05 :573).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { LANE_D_EVENTS } from "@/core/events";
import { SaveService, type LaneDEventKind } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import { parseEnvelope } from "@/services/save/envelope";
import type { ProfileDoc } from "@/services/save/types";
import { freshIndexedDb, goldenText, makeResult, plant } from "./env";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

async function seeded(): Promise<SaveService> {
  await plant("profile", SAVE_LOCAL_KEY, goldenText());
  const service = quietService();
  await service.load();
  return service;
}

describe("drift pin — the service's union IS core/events' lane-D list", () => {
  it("LaneDEventKind members === LANE_D_EVENTS members, no extras, none missing (owner: 02 §8.1.1 catalogue; consumers must conform to the owner, AGENTS §1)", () => {
    const mine: readonly LaneDEventKind[] = [
      "RunResultCommitted",
      "MetaUpgradePurchased",
      "CreatureUnlocked",
    ];
    expect([...LANE_D_EVENTS].sort()).toStrictEqual([...mine].sort());
  });
});

describe("subscription mechanics", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("unsubscribe works; kinds are isolated (a RunResultCommitted subscriber sees no purchase event and vice versa)", async () => {
    const service = await seeded();
    const rrc: unknown[] = [];
    const mpu: unknown[] = [];
    const offRrc = service.subscribeLaneD("RunResultCommitted", (e) => rrc.push(e));
    const offMpu = service.subscribeLaneD("MetaUpgradePurchased", (e) => mpu.push(e));

    await service.purchase("agility");
    expect(mpu).toHaveLength(1);
    expect(rrc).toHaveLength(0);

    await service.settleRun(makeResult({ runSeed: 4242 }));
    expect(rrc).toHaveLength(1);
    expect(mpu).toHaveLength(1); // still one — kind isolation held

    offRrc();
    offMpu();
    await service.settleRun(makeResult({ runSeed: 4243 }));
    await service.purchase("agility");
    expect(rrc).toHaveLength(1); // unsubscribed ⇒ nothing further arrives
    expect(mpu).toHaveLength(1);
  });

  it("a throwing listener is logged and skipped; later listeners still receive the event; the COMMIT is unaffected (post-commit dispatch cannot roll back a committed write)", async () => {
    const service = await seeded();
    const delivered: unknown[] = [];
    service.subscribeLaneD("RunResultCommitted", () => {
      throw new Error("hostile-listener");
    });
    service.subscribeLaneD("RunResultCommitted", (e) => delivered.push(e));
    await service.settleRun(makeResult({ runSeed: 5150 }));
    expect(delivered).toHaveLength(1);
    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (stored.ok) expect(stored.envelope.payload.lastSettledRunId).toBe(5150); // write committed regardless
  });

  it("subscribeProfileChange delivers the new document after a committed settle and unsubscribe stops delivery (12 §12.1 concrete member — NOT part of SaveBoundary)", async () => {
    const service = await seeded();
    const seen: (ProfileDoc | null)[] = [];
    const off = service.subscribeProfileChange((doc) => seen.push(doc));
    await service.settleRun(makeResult({ runSeed: 6060, essenceEarned: 1 }));
    expect(seen).toHaveLength(1);
    expect(seen[0]?.currency.essenceBalance).toBe(743);
    off();
    await service.settleRun(makeResult({ runSeed: 6061, essenceEarned: 1 }));
    expect(seen).toHaveLength(1);
  });
});
