/**
 * A profile write never rotates over bytes the load did not successfully read
 * (`12-save.md` §6.4 "does **not** overwrite the record" / "left byte-for-byte
 * untouched", §7.3 F4/F5 rows, §9.3 "left in place (never deleted, never
 * overwritten)", §7.1 step 1 for the failed-read F1).
 *
 * Axes crossed, not swept one at a time: load outcome (F1 read failure, F4
 * newer, F5 chain gap, F5 step throw) x write path (`settleRun`, `purchase`,
 * `saveProfile`). Each cell asserts that BOTH the primary and the backup slot
 * are byte-identical after the write attempt and that nothing reached the
 * profile stores. The control rows prove the guard is not a blanket refusal:
 * a first launch (F1, no record, no read error), a clean load, and a reload
 * that succeeds after the failed one must all still write.
 *
 * `purchase` cannot reach a write from a refused session through the public
 * surface (the fresh default holds no Essence, so it returns `insufficient`
 * before writing), so its cells seed the cached balance directly. That is the
 * only way to make the write path reachable, and the cell fails on the old
 * code because the default-plus-balance document is rotated over the record.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import {
  V11_PAYLOAD,
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  goldenText,
  installWriteSpy,
  makeProfile,
  makeResult,
  plant,
} from "./env";

const BACKUP_TEXT = envelopeText(V11_PAYLOAD, {
  createdAt: 1793000000000,
  updatedAt: 1793000000001,
});

interface Gettable {
  get(query: IDBValidKey | IDBKeyRange): IDBRequest;
}

/** Every `get` against `store` raises inside the transaction: the §7.1 step 1 read failure. */
function installReadFault(store: string): { restore(): void } {
  const proto = (globalThis as unknown as { IDBObjectStore: { prototype: Gettable } })
    .IDBObjectStore.prototype;
  const original = proto.get;
  proto.get = function (this: { name: string }, query: IDBValidKey | IDBKeyRange): IDBRequest {
    if (this.name === store) throw new Error(`forced-read-failure(test):${store}`);
    return original.call(this, query);
  };
  return {
    restore: () => {
      proto.get = original;
    },
  };
}

interface Scenario {
  readonly name: string;
  readonly expectedClass: string;
  /** Plants the stored record(s) and returns the service after its refused load. */
  readonly arrange: () => Promise<{ service: SaveService; primary: string }>;
}

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

const SCENARIOS: readonly Scenario[] = [
  {
    name: "F1 read failure (store errors on the profile read, then recovers)",
    expectedClass: "F1-fresh",
    arrange: async () => {
      const primary = goldenText();
      await plant("profile", SAVE_LOCAL_KEY, primary);
      await plant("profile_backup", SAVE_LOCAL_KEY, BACKUP_TEXT);
      const fault = installReadFault("profile");
      const service = quietService();
      try {
        const { load } = await service.load();
        expect(load.class === "F1-fresh" && load.storeError).toBe(true);
      } finally {
        fault.restore(); // the store is healthy again by the time a write is attempted
      }
      return { service, primary };
    },
  },
  {
    name: "F4 saveVersion newer than the build",
    expectedClass: "F4-refused",
    arrange: async () => {
      const primary = envelopeText(V11_PAYLOAD, { saveVersion: "9.9" });
      await plant("profile", SAVE_LOCAL_KEY, primary);
      await plant("profile_backup", SAVE_LOCAL_KEY, BACKUP_TEXT);
      const service = quietService();
      expect((await service.load()).load.class).toBe("F4-refused");
      return { service, primary };
    },
  },
  {
    name: "F5 chain gap",
    expectedClass: "F5-refused",
    arrange: async () => {
      const primary = envelopeText(V11_PAYLOAD, { saveVersion: "0.9" });
      await plant("profile", SAVE_LOCAL_KEY, primary);
      await plant("profile_backup", SAVE_LOCAL_KEY, BACKUP_TEXT);
      const service = quietService();
      expect((await service.load()).load.class).toBe("F5-refused");
      return { service, primary };
    },
  },
  {
    name: "F5 step throw",
    expectedClass: "F5-refused",
    arrange: async () => {
      const primary = envelopeText({ ...V11_PAYLOAD }, { saveVersion: "1.0" });
      await plant("profile", SAVE_LOCAL_KEY, primary);
      await plant("profile_backup", SAVE_LOCAL_KEY, BACKUP_TEXT);
      const service = quietService();
      expect((await service.load()).load.class).toBe("F5-refused");
      return { service, primary };
    },
  },
];

type WritePath = (service: SaveService) => Promise<unknown>;

const WRITE_PATHS: ReadonlyArray<readonly [string, WritePath]> = [
  ["settleRun", (service) => service.settleRun(makeResult({ runSeed: 777, essenceEarned: 40 }))],
  [
    "purchase",
    (service) => {
      // Reaching a purchase write needs a funded cache; see the header.
      (service as unknown as { profile: ProfileDoc }).profile = makeProfile({ balance: 100000 });
      return service.purchase("vitality");
    },
  ],
  ["saveProfile", (service) => service.saveProfile(makeProfile({ balance: 5 }))],
];

describe("profile writes after a load that did not read the record (§6.4, §7.3, §9.3)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  for (const scenario of SCENARIOS) {
    for (const [pathName, attempt] of WRITE_PATHS) {
      it(`${scenario.name} x ${pathName}: rejects and leaves primary and backup byte-identical`, async () => {
        const { service, primary } = await scenario.arrange();
        const spy = installWriteSpy();
        try {
          await expect(attempt(service)).rejects.toThrow(/refus/i);
          await drainWriteQueue();
          expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(primary);
          expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe(BACKUP_TEXT);
          expect(spy.putsTo("profile")).toBe(0);
          expect(spy.putsTo("profile_backup")).toBe(0);
          // The cache never runs ahead of disk (§8.4): the refused mutation is rolled back.
          expect(service.peekProfile()?.currency.essenceBalance).toBe(0);
        } finally {
          spy.restore();
        }
      });
    }
  }

  it("a refused settle emits nothing (aborted write => no emission, §11.1)", async () => {
    const { service } = await SCENARIOS[1]!.arrange();
    const events: unknown[] = [];
    service.subscribeLaneD("RunResultCommitted", (e) => events.push(e));
    await expect(service.settleRun(makeResult({ runSeed: 778 }))).rejects.toThrow();
    expect(events).toHaveLength(0);
  });

  it("the refusal clears on the next load that reads the record: after a read failure recovers, the real profile loads and settles on top of its own bytes", async () => {
    const { service } = await SCENARIOS[0]!.arrange();
    await expect(service.settleRun(makeResult({ runSeed: 779 }))).rejects.toThrow(/refus/i);
    const { load, doc } = await service.load(); // store healthy now
    expect(load.class).toBe("loaded");
    expect(doc.currency.essenceBalance).toBe(V11_PAYLOAD.currency.essenceBalance);
    const settled = await service.settleRun(makeResult({ runSeed: 779, essenceEarned: 40 }));
    expect(settled).toMatchObject({ alreadySettled: false });
    expect(service.peekProfile()?.currency.essenceBalance).toBeGreaterThan(
      V11_PAYLOAD.currency.essenceBalance,
    );
  });

  it("F4 stays refused across a reload (the record is still newer): still no write", async () => {
    const { service, primary } = await SCENARIOS[1]!.arrange();
    expect((await service.load()).load.class).toBe("F4-refused");
    await expect(service.settleRun(makeResult({ runSeed: 780 }))).rejects.toThrow(/refus/i);
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(primary);
  });

  describe("controls: the guard is not a blanket refusal", () => {
    it("first launch (F1, no record, no read error) still writes its first settle", async () => {
      const service = quietService();
      const { load } = await service.load();
      expect(load.class === "F1-fresh" && load.storeError).toBe(false);
      const settled = await service.settleRun(makeResult({ runSeed: 781, essenceEarned: 40 }));
      expect(settled).toMatchObject({ alreadySettled: false });
      expect(typeof (await readRaw("profile", SAVE_LOCAL_KEY))).toBe("string");
    });

    it("a clean load of a real profile still settles and purchases, rotating the previous bytes to the backup", async () => {
      await plant("profile", SAVE_LOCAL_KEY, goldenText());
      const service = quietService();
      expect((await service.load()).load.class).toBe("loaded");
      await service.settleRun(makeResult({ runSeed: 782, essenceEarned: 40 }));
      expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe(goldenText());
      const purchase = await service.purchase("vitality");
      expect(purchase.outcome).toBe("ok");
    });
  });
});
