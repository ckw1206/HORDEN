/**
 * The service starts "not-loaded" and refuses every write to a record until a load
 * installs a result that READ it (or found it genuinely absent) — `12-save.md` §6.4
 * "left byte-for-byte untouched", §7.3 "A load that did not read the record refuses
 * writes to it", §9.3. The sibling `write-refusal-reload.test.ts` covers a write after
 * a refused load; this file covers the two ways a write could still reach unread bytes
 * BEFORE any load has installed:
 *
 *  - a write issued before or during the FIRST load (the refusal fields would otherwise
 *    start `null`, and `saveProfile` / `saveSettings` never load);
 *  - a FIRST load that throws before installing (the forced quarantine `add` failure).
 *
 * Axes crossed, not swept one at a time: record (profile, settings) x moment of the
 * write (during the un-awaited first load, after a first load that threw, with no load
 * at all) x write path where one exists (`saveProfile`, a funded `purchase`).
 * Every probe asserts on what reached the database (prototype-level put spy and raw
 * re-reads), not on the service's own bookkeeping. Controls run in the other direction:
 * a first load over an empty store or over a real record still lets the write through.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { defaultSettings } from "@/services/save/defaults";
import {
  ProfileWriteRefusedError,
  SaveService,
  SettingsWriteRefusedError,
} from "@/services/save/save-service";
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

const PROFILE_BACKUP = envelopeText(V11_PAYLOAD, {
  createdAt: 1793000000000,
  updatedAt: 1793000000001,
});
const SETTINGS_BACKUP = envelopeText(
  { ...defaultSettings(), camSensitivity: 0.7 },
  { createdAt: 1793000000000, updatedAt: 1793000000001 },
);
const SETTINGS_GOOD = envelopeText({ ...defaultSettings(), camSensitivity: 0.4 });

type Kind = "profile" | "settings";

const PRIMARY_STORE = { profile: "profile", settings: "settings" } as const;
const BACKUP_STORE = { profile: "profile_backup", settings: "settings_backup" } as const;

function backupText(kind: Kind): string {
  return kind === "profile" ? PROFILE_BACKUP : SETTINGS_BACKUP;
}

/** A record newer than this build (F4 on load); `tag` makes two of them byte-different. */
function newerRecord(kind: Kind, saveVersion: string): string {
  return kind === "profile"
    ? envelopeText(V11_PAYLOAD, { saveVersion })
    : envelopeText({ ...defaultSettings(), camSensitivity: 0.2 }, { saveVersion });
}

function realRecord(kind: Kind): string {
  return kind === "profile" ? goldenText() : SETTINGS_GOOD;
}

/** The next `add` against `store` raises inside the transaction (`quarantineAdd` uses `add`). */
function installAddFaultOnce(store: string): { restore(): void } {
  const proto = (
    globalThis as unknown as {
      IDBObjectStore: { prototype: { add(v: unknown, k?: IDBValidKey): IDBRequest } };
    }
  ).IDBObjectStore.prototype;
  const original = proto.add;
  let armed = true;
  proto.add = function (this: { name: string }, value: unknown, key?: IDBValidKey): IDBRequest {
    if (armed && this.name === store) {
      armed = false;
      throw new Error(`forced-add-failure(test):${store}`);
    }
    return key === undefined ? original.call(this, value) : original.call(this, value, key);
  };
  return {
    restore: () => {
      proto.add = original;
    },
  };
}

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

function track<T>(p: Promise<T>): { done: () => boolean } {
  let done = false;
  const settle = (): void => {
    done = true;
  };
  p.then(settle, settle);
  return { done: () => done };
}

async function plantPair(kind: Kind, primary: string): Promise<void> {
  await plant(PRIMARY_STORE[kind], SAVE_LOCAL_KEY, primary);
  await plant(BACKUP_STORE[kind], SAVE_LOCAL_KEY, backupText(kind));
}

function startLoad(service: SaveService, kind: Kind): Promise<{ load: { class: string } }> {
  return kind === "profile" ? service.load() : service.loadSettings();
}

/** One write of `kind`, via the path that does not load by itself, settled. */
function issueWrite(service: SaveService, kind: Kind): Promise<unknown> {
  if (kind === "profile") return service.saveProfile(makeProfile({ balance: 5 }));
  const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
  const flushed = service.flushSettings(); // rejects with the same error the caller's promise carries
  return Promise.all([saved, flushed]);
}

function refusalClass(
  kind: Kind,
): typeof ProfileWriteRefusedError | typeof SettingsWriteRefusedError {
  return kind === "profile" ? ProfileWriteRefusedError : SettingsWriteRefusedError;
}

async function rejection(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    () => null,
    (e: unknown) => e,
  );
}

async function expectBytes(kind: Kind, primary: string, backup: string): Promise<void> {
  expect(await readRaw(PRIMARY_STORE[kind], SAVE_LOCAL_KEY)).toBe(primary);
  expect(await readRaw(BACKUP_STORE[kind], SAVE_LOCAL_KEY)).toBe(backup);
}

describe("a write before the first load has installed is refused (not-loaded)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  for (const kind of ["profile", "settings"] as const) {
    it(`${kind}: a write issued DURING the un-awaited first load is refused, and the first load then reports F4 over untouched bytes`, async () => {
      const primary = newerRecord(kind, "9.9");
      await plantPair(kind, primary);
      const service = quietService();
      const spy = installWriteSpy();
      try {
        const first = startLoad(service, kind); // NOT awaited: the window under test
        const firstTrack = track(first);
        const err = await rejection(issueWrite(service, kind));
        expect(err).toBeInstanceOf(refusalClass(kind));
        expect((err as { reason: string }).reason).toBe("not-loaded");
        // The probe really ran inside the window: the first load had not finished.
        expect(firstTrack.done()).toBe(false);
        await expectBytes(kind, primary, backupText(kind));
        expect(spy.putsTo(PRIMARY_STORE[kind])).toBe(0);
        expect(spy.putsTo(BACKUP_STORE[kind])).toBe(0);
        expect((await first).load.class).toBe("F4-refused");
        await drainWriteQueue();
        await expectBytes(kind, primary, backupText(kind));
        expect(spy.putsTo(PRIMARY_STORE[kind])).toBe(0);
        expect(spy.putsTo(BACKUP_STORE[kind])).toBe(0);
      } finally {
        spy.restore();
      }
    });

    it(`${kind}: a first load that THROWS before installing leaves the write refused and the stored bytes untouched`, async () => {
      const primary = newerRecord(kind, "9.9");
      await plantPair(kind, primary);
      const service = quietService();
      const spy = installWriteSpy();
      const fault = installAddFaultOnce("quarantine"); // F4 quarantines before it installs
      try {
        await expect(startLoad(service, kind)).rejects.toThrow(/forced-add-failure/);
      } finally {
        fault.restore();
      }
      try {
        const err = await rejection(issueWrite(service, kind));
        expect(err).toBeInstanceOf(refusalClass(kind));
        expect((err as { reason: string }).reason).toBe("not-loaded");
        await drainWriteQueue();
        await expectBytes(kind, primary, backupText(kind));
        expect(spy.putsTo(PRIMARY_STORE[kind])).toBe(0);
        expect(spy.putsTo(BACKUP_STORE[kind])).toBe(0);
      } finally {
        spy.restore();
      }
    });

    it(`${kind}: a write with no load at all, over a real stored record, is refused and the bytes are untouched`, async () => {
      const primary = realRecord(kind);
      await plantPair(kind, primary);
      const service = quietService();
      const spy = installWriteSpy();
      try {
        const err = await rejection(issueWrite(service, kind));
        expect(err).toBeInstanceOf(refusalClass(kind));
        expect((err as { reason: string }).reason).toBe("not-loaded");
        await drainWriteQueue();
        await expectBytes(kind, primary, backupText(kind));
        expect(spy.putsTo(PRIMARY_STORE[kind])).toBe(0);
        expect(spy.putsTo(BACKUP_STORE[kind])).toBe(0);
      } finally {
        spy.restore();
      }
    });
  }

  it("profile: a funded purchase issued while refused rejects and leaves the bytes untouched (the cell reaches the write path)", async () => {
    const primary = newerRecord("profile", "9.9");
    await plantPair("profile", primary);
    const service = quietService();
    expect((await service.load()).load.class).toBe("F4-refused");
    // Seed a cache that can afford the purchase: the public surface cannot (the refused
    // default holds no Essence and would return `insufficient` before writing).
    (service as unknown as { profile: ProfileDoc }).profile = makeProfile({ balance: 100000 });
    const spy = installWriteSpy();
    try {
      const err = await rejection(service.purchase("vitality"));
      expect(err).toBeInstanceOf(ProfileWriteRefusedError);
      expect((err as { reason: string }).reason).toBe("newer-than-build");
      await drainWriteQueue();
      await expectBytes("profile", primary, PROFILE_BACKUP);
      expect(spy.putsTo("profile")).toBe(0);
      expect(spy.putsTo("profile_backup")).toBe(0);
    } finally {
      spy.restore();
    }
  });

  it("profile: a funded purchase on a service that never loaded rejects (not-loaded) and leaves the bytes untouched", async () => {
    const primary = realRecord("profile");
    await plantPair("profile", primary);
    const service = quietService();
    (service as unknown as { profile: ProfileDoc }).profile = makeProfile({ balance: 100000 });
    const spy = installWriteSpy();
    try {
      const err = await rejection(service.purchase("vitality"));
      expect(err).toBeInstanceOf(ProfileWriteRefusedError);
      expect((err as { reason: string }).reason).toBe("not-loaded");
      await drainWriteQueue();
      await expectBytes("profile", primary, PROFILE_BACKUP);
      expect(spy.putsTo("profile")).toBe(0);
      expect(spy.putsTo("profile_backup")).toBe(0);
    } finally {
      spy.restore();
    }
  });
});

describe("controls: the not-loaded refusal is lifted by a load that read the record (or found none)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("profile: the same funded purchase, seeded identically, commits once a clean load has run (the purchase cells above can discriminate)", async () => {
    await plantPair("profile", goldenText());
    const service = quietService();
    expect((await service.load()).load.class).toBe("loaded");
    (service as unknown as { profile: ProfileDoc }).profile = makeProfile({ balance: 100000 });
    const spy = installWriteSpy();
    try {
      const result = await service.purchase("vitality");
      expect(result.outcome).toBe("ok");
      expect(spy.putsTo("profile")).toBe(1);
    } finally {
      spy.restore();
    }
  });

  it("profile: an EMPTY store: load, then a write succeeds", async () => {
    const service = quietService();
    const { load } = await service.load();
    expect(load.class === "F1-fresh" && load.storeError).toBe(false);
    await service.saveProfile(makeProfile({ balance: 5 }));
    expect(typeof (await readRaw("profile", SAVE_LOCAL_KEY))).toBe("string");
  });

  it("profile: settleRun on a never-loaded service over an empty store loads itself and writes", async () => {
    const service = quietService();
    const settled = await service.settleRun(makeResult({ runSeed: 920, essenceEarned: 40 }));
    expect(settled).toMatchObject({ alreadySettled: false });
    expect(typeof (await readRaw("profile", SAVE_LOCAL_KEY))).toBe("string");
  });

  it("profile: purchase on a never-loaded service over an empty store loads itself (and refuses for lack of Essence, not for the guard)", async () => {
    const service = quietService();
    const result = await service.purchase("vitality");
    expect(result.outcome).toBe("insufficient");
    expect(service.peekProfile()).not.toBeNull();
  });

  it("profile: over a planted valid record: load, then a write lands on top of the real bytes", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    const { load, doc } = await service.load();
    expect(load.class).toBe("loaded");
    const spy = installWriteSpy();
    try {
      await service.saveProfile({ ...doc, currency: { ...doc.currency, essenceBalance: 4321 } });
      expect(spy.putsTo("profile")).toBe(1);
      expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe(goldenText());
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).not.toBe(goldenText());
    } finally {
      spy.restore();
    }
  });

  it("settings: an EMPTY store: loadSettings, then saveSettings + flush lands", async () => {
    const service = quietService();
    const { load } = await service.loadSettings();
    expect(load.class === "F1-fresh" && load.storeError).toBe(false);
    const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
    await service.flushSettings();
    await saved;
    expect(typeof (await readRaw("settings", SAVE_LOCAL_KEY))).toBe("string");
  });

  it("settings: over a planted valid record: loadSettings, then a write lands on top of the real bytes", async () => {
    await plant("settings", SAVE_LOCAL_KEY, SETTINGS_GOOD);
    const service = quietService();
    expect((await service.loadSettings()).load.class).toBe("loaded");
    const spy = installWriteSpy();
    try {
      const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
      await service.flushSettings();
      await saved;
      expect(spy.putsTo("settings")).toBe(1);
      expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(SETTINGS_GOOD);
      expect(await readRaw("settings", SAVE_LOCAL_KEY)).not.toBe(SETTINGS_GOOD);
    } finally {
      spy.restore();
    }
  });
});
