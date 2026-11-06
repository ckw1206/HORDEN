/**
 * A settings write never rotates over bytes `loadSettings()` did not
 * successfully read (`12-save.md` §6.4 "left byte-for-byte untouched", §7.3
 * F4/F5 rows, §9.3 "never overwritten", §7.1 step 1 for the failed-read F1,
 * §10.2 for the settings record). The twin of `profile-write-refusal.test.ts`.
 *
 * Axes crossed: load outcome (F1 read failure, F4 newer, F5 chain gap) x write
 * path (`saveSettings` + `flushSettings`; the debounced timer; a SECOND write,
 * which is the one that would promote the unread bytes into the backup slot and
 * lose the old backup). Each cell asserts BOTH the primary and the backup slot
 * are byte-identical afterwards and nothing reached the settings stores.
 *
 * Settings have an empty migration chain (module header), so an F5 "step
 * threw" has no step to throw: it is unreachable for this record and is not
 * faked. The reachable F5 is the chain gap, planted at two older versions.
 * `saveSettings` + `flushSettings` is the only settings write entry point
 * (`requestWrite("settings")` is called nowhere else but the load-time
 * write-back, which only runs on a load that DID read the record).
 *
 * Controls (the guard is not a blanket refusal): a first launch, a clean load,
 * and a reload that succeeds after the refused one must all still write.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "@/services/save/defaults";
import {
  SaveService,
  SETTINGS_DEBOUNCE_MS,
  SettingsWriteRefusedError,
} from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import { drainWriteQueue, envelopeText, freshIndexedDb, installWriteSpy, plant } from "./env";

const BACKUP_TEXT = envelopeText(
  { ...defaultSettings(), camSensitivity: 0.7 },
  { createdAt: 1793000000000, updatedAt: 1793000000001 },
);
const CLEAN_TEXT = envelopeText({ ...defaultSettings(), camSensitivity: 0.4 });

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

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

interface Scenario {
  readonly name: string;
  readonly arrange: () => Promise<{ service: SaveService; primary: string }>;
}

async function plantBoth(primary: string): Promise<void> {
  await plant("settings", SAVE_LOCAL_KEY, primary);
  await plant("settings_backup", SAVE_LOCAL_KEY, BACKUP_TEXT);
}

const SCENARIOS: readonly Scenario[] = [
  {
    name: "F1 read failure (store errors on the settings read, then recovers)",
    arrange: async () => {
      await plantBoth(CLEAN_TEXT);
      const fault = installReadFault("settings");
      const service = quietService();
      try {
        const { load } = await service.loadSettings();
        expect(load.class === "F1-fresh" && load.storeError).toBe(true);
      } finally {
        fault.restore(); // the store is healthy again by the time a write is attempted
      }
      return { service, primary: CLEAN_TEXT };
    },
  },
  {
    name: "F4 saveVersion newer than the build",
    arrange: async () => {
      const primary = envelopeText(
        { ...defaultSettings(), camSensitivity: 0.2 },
        { saveVersion: "9.9" },
      );
      await plantBoth(primary);
      const service = quietService();
      expect((await service.loadSettings()).load.class).toBe("F4-refused");
      return { service, primary };
    },
  },
  {
    name: "F5 chain gap (saveVersion 1.0, older than the build; no chain bridges it)",
    arrange: async () => {
      const primary = envelopeText(defaultSettings(), { saveVersion: "1.0" });
      await plantBoth(primary);
      const service = quietService();
      const { load } = await service.loadSettings();
      expect(load).toMatchObject({ class: "F5-refused", detail: "chain-gap" });
      return { service, primary };
    },
  },
  {
    name: "F5 chain gap (saveVersion 0.9)",
    arrange: async () => {
      const primary = envelopeText(defaultSettings(), { saveVersion: "0.9" });
      await plantBoth(primary);
      const service = quietService();
      const { load } = await service.loadSettings();
      expect(load).toMatchObject({ class: "F5-refused", detail: "chain-gap" });
      return { service, primary };
    },
  },
];

type WritePath = (service: SaveService) => Promise<void>;

const WRITE_PATHS: ReadonlyArray<readonly [string, WritePath]> = [
  [
    "saveSettings + flushSettings",
    async (service) => {
      const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
      const settled = saved.then(
        () => "resolved",
        (e: unknown) => e,
      );
      await expect(service.flushSettings()).rejects.toBeInstanceOf(SettingsWriteRefusedError);
      expect(await settled).toBeInstanceOf(SettingsWriteRefusedError);
    },
  ],
  [
    "saveSettings twice (the second write is the one that would promote the unread bytes over the backup)",
    async (service) => {
      for (const camSensitivity of [0.9, 1.1]) {
        const saved = service.saveSettings({ ...defaultSettings(), camSensitivity });
        const settled = saved.then(
          () => "resolved",
          (e: unknown) => e,
        );
        await expect(service.flushSettings()).rejects.toBeInstanceOf(SettingsWriteRefusedError);
        expect(await settled).toBeInstanceOf(SettingsWriteRefusedError);
      }
    },
  ],
];

describe("settings writes after a load that did not read the record (§6.4, §7.3, §9.3, §10.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  for (const scenario of SCENARIOS) {
    for (const [pathName, attempt] of WRITE_PATHS) {
      it(`${scenario.name} x ${pathName}: rejects and leaves primary and backup byte-identical`, async () => {
        const { service, primary } = await scenario.arrange();
        const spy = installWriteSpy();
        try {
          await attempt(service);
          await drainWriteQueue();
          expect(await readRaw("settings", SAVE_LOCAL_KEY)).toBe(primary);
          expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(BACKUP_TEXT);
          expect(spy.putsTo("settings")).toBe(0);
          expect(spy.putsTo("settings_backup")).toBe(0);
          // The cache never runs ahead of disk (§8.4): the refused value is rolled back.
          expect(service.peekSettings()).toEqual(defaultSettings());
        } finally {
          spy.restore();
        }
      });
    }
  }

  it("the refusal carries the load outcome's reason", async () => {
    for (const [index, reason] of [
      [0, "read-failed"],
      [1, "newer-than-build"],
      [2, "migration-failed"],
    ] as const) {
      freshIndexedDb();
      const { service } = await SCENARIOS[index]!.arrange();
      void service
        .saveSettings({ ...defaultSettings(), camSensitivity: 0.9 })
        .catch(() => undefined);
      await expect(service.flushSettings()).rejects.toMatchObject({
        name: "SettingsWriteRefusedError",
        reason,
      });
    }
  });

  describe("the debounced path (fake timers)", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("the timer-driven flush rejects the caller's promise, raises no unhandled rejection, and leaves no timer behind", async () => {
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => unhandled.push(reason);
      process.on("unhandledRejection", onUnhandled);
      try {
        const { service, primary } = await SCENARIOS[1]!.arrange();
        const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
        const settled = saved.then(
          () => "resolved",
          (e: unknown) => e,
        );
        expect(vi.getTimerCount()).toBe(1);
        await vi.advanceTimersByTimeAsync(SETTINGS_DEBOUNCE_MS);
        expect(await settled).toBeInstanceOf(SettingsWriteRefusedError);
        expect(vi.getTimerCount()).toBe(0);
        // let any stray rejection surface to the process hook
        vi.useRealTimers();
        await drainWriteQueue();
        expect(unhandled).toEqual([]);
        expect(await readRaw("settings", SAVE_LOCAL_KEY)).toBe(primary);
        expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(BACKUP_TEXT);
        // flush with nothing pending is a clean no-op afterwards (no stuck deferred)
        await expect(service.flushSettings()).resolves.toBeUndefined();
      } finally {
        process.off("unhandledRejection", onUnhandled);
      }
    });
  });

  it("the refusal clears on the next loadSettings that reads the record: after a read failure recovers, the real record loads and saves on top of its own bytes", async () => {
    const { service } = await SCENARIOS[0]!.arrange();
    void service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 }).catch(() => undefined);
    await expect(service.flushSettings()).rejects.toBeInstanceOf(SettingsWriteRefusedError);
    const { load, doc } = await service.loadSettings(); // store healthy now
    expect(load.class).toBe("loaded");
    expect(doc.camSensitivity).toBe(0.4);
    const saved = service.saveSettings({ ...doc, camSensitivity: 0.6 });
    await service.flushSettings();
    await saved;
    expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(CLEAN_TEXT);
    expect(JSON.parse((await readRaw("settings", SAVE_LOCAL_KEY)) as string).payload).toMatchObject(
      {
        camSensitivity: 0.6,
      },
    );
  });

  it("F4 stays refused across a reload (the record is still newer): still no write", async () => {
    const { service, primary } = await SCENARIOS[1]!.arrange();
    expect((await service.loadSettings()).load.class).toBe("F4-refused");
    void service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 }).catch(() => undefined);
    await expect(service.flushSettings()).rejects.toBeInstanceOf(SettingsWriteRefusedError);
    expect(await readRaw("settings", SAVE_LOCAL_KEY)).toBe(primary);
    expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(BACKUP_TEXT);
  });

  it("settings refusal does not touch the profile write path (separate records)", async () => {
    const { service } = await SCENARIOS[1]!.arrange();
    expect((await service.load()).load.class).toBe("F1-fresh"); // no profile planted: a first launch
    const spy = installWriteSpy();
    try {
      await service.saveProfile({
        ...(service.peekProfile() as NonNullable<ReturnType<SaveService["peekProfile"]>>),
      });
      expect(spy.putsTo("profile")).toBe(1);
      expect(spy.putsTo("settings")).toBe(0);
    } finally {
      spy.restore();
    }
  });

  describe("controls: the guard is not a blanket refusal", () => {
    it("first launch (F1, no record, no read error) still writes its first settings save", async () => {
      const service = quietService();
      const { load } = await service.loadSettings();
      expect(load.class === "F1-fresh" && load.storeError).toBe(false);
      const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
      await service.flushSettings();
      await saved;
      expect(typeof (await readRaw("settings", SAVE_LOCAL_KEY))).toBe("string");
    });

    it("a clean load of a real settings record still saves, rotating the previous bytes to the backup", async () => {
      await plant("settings", SAVE_LOCAL_KEY, CLEAN_TEXT);
      const service = quietService();
      expect((await service.loadSettings()).load.class).toBe("loaded");
      const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
      await service.flushSettings();
      await saved;
      expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(CLEAN_TEXT);
    });
  });
});
