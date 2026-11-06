/**
 * Two ways a write could still reach bytes the session never read (`12-save.md`
 * §6.4 "left byte-for-byte untouched", §7.3 "A load that did not read the record
 * refuses writes to it", §9.3).
 *
 * Reload window: the refusal persists through a reload until that reload's result is
 * installed. A write issued while the reload is still reading is refused when the record
 * was already refused. Axes crossed: record (profile, settings) x prior refusal (F1 read
 * failure, F4, F5) x the reload's outcome (still refused, or reading the real bytes), plus
 * a reload that throws before it installs anything.
 *
 * Backup read failure: an F2 whose `*_backup` read THROWS has not seen the backup, so it
 * is not F6; it refuses writes and leaves both slots alone. A backup that is genuinely
 * ABSENT keeps the F2 -> F6 behaviour (covered in `f-classes.test.ts`), and the same
 * fixture with the fault removed recovers from the backup.
 *
 * Every probe asserts on what reached the database (prototype-level put spy and raw
 * re-reads), not on the service's own bookkeeping.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { defaultSettings } from "@/services/save/defaults";
import {
  ProfileWriteRefusedError,
  SaveService,
  SettingsWriteRefusedError,
} from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import {
  V11_PAYLOAD,
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  goldenText,
  installWriteSpy,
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
/** Not JSON: the F2 "decode" detector fires on it. */
const GARBAGE = "{ this is not an envelope";

interface Gettable {
  get(query: IDBValidKey | IDBKeyRange): IDBRequest;
}

/** Every `get` against `store` raises inside the transaction (§7.1 step 1 read failure). */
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

/** The next `add` against `store` raises inside the transaction (`quarantineAdd` uses `add`, not `put`). */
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

/** Record the moment a promise settles, so a probe can prove it ran INSIDE the reload window. */
function track<T>(p: Promise<T>): { done: () => boolean } {
  let done = false;
  const settle = (): void => {
    done = true;
  };
  p.then(settle, settle);
  return { done: () => done };
}

/* ------------------------------------------------------------------ *
 * Reload window                                                       *
 * ------------------------------------------------------------------ */

interface Arranged {
  readonly service: SaveService;
  readonly primary: string;
  readonly backup: string;
  /** What a later load reads, as a class name (F4/F5 stay refused; the F1 case reads for real). */
  readonly reloadClass: "F4-refused" | "F5-refused" | "loaded";
}

type Kind = "profile" | "settings";

interface RefusalCase {
  readonly name: string;
  readonly arrange: (kind: Kind) => Promise<Arranged>;
}

function plantPair(kind: Kind, primary: string): Promise<void> {
  const [p, b] =
    kind === "profile"
      ? (["profile", "profile_backup"] as const)
      : (["settings", "settings_backup"] as const);
  return plant(p, SAVE_LOCAL_KEY, primary).then(() =>
    plant(b, SAVE_LOCAL_KEY, kind === "profile" ? PROFILE_BACKUP : SETTINGS_BACKUP),
  );
}

async function firstLoad(service: SaveService, kind: Kind): Promise<string> {
  return kind === "profile"
    ? (await service.load()).load.class
    : (await service.loadSettings()).load.class;
}

function recordText(kind: Kind, saveVersion?: string): string {
  return kind === "profile"
    ? saveVersion === undefined
      ? goldenText()
      : envelopeText(V11_PAYLOAD, { saveVersion })
    : saveVersion === undefined
      ? SETTINGS_GOOD
      : envelopeText({ ...defaultSettings(), camSensitivity: 0.2 }, { saveVersion });
}

const CASES: readonly RefusalCase[] = [
  {
    name: "prior F1 read failure, reload reads the real record",
    arrange: async (kind) => {
      const primary = recordText(kind);
      await plantPair(kind, primary);
      const fault = installReadFault(kind);
      const service = quietService();
      try {
        expect(await firstLoad(service, kind)).toBe("F1-fresh");
      } finally {
        fault.restore();
      }
      return {
        service,
        primary,
        backup: kind === "profile" ? PROFILE_BACKUP : SETTINGS_BACKUP,
        reloadClass: "loaded",
      };
    },
  },
  {
    name: "prior F4 (record newer than the build), reload is refused again",
    arrange: async (kind) => {
      const primary = recordText(kind, "9.9");
      await plantPair(kind, primary);
      const service = quietService();
      expect(await firstLoad(service, kind)).toBe("F4-refused");
      return {
        service,
        primary,
        backup: kind === "profile" ? PROFILE_BACKUP : SETTINGS_BACKUP,
        reloadClass: "F4-refused",
      };
    },
  },
  {
    name: "prior F5 (chain gap), reload is refused again",
    arrange: async (kind) => {
      const primary = recordText(kind, "0.9");
      await plantPair(kind, primary);
      const service = quietService();
      expect(await firstLoad(service, kind)).toBe("F5-refused");
      return {
        service,
        primary,
        backup: kind === "profile" ? PROFILE_BACKUP : SETTINGS_BACKUP,
        reloadClass: "F5-refused",
      };
    },
  },
];

/** Issue one write of `kind` and return its settled outcome. */
function issueWrite(service: SaveService, kind: Kind, seed: number): Promise<unknown> {
  if (kind === "profile") {
    return service.settleRun(makeResult({ runSeed: seed, essenceEarned: 40 }));
  }
  const saved = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
  // `flushSettings` rejects with the same error the caller's promise carries.
  const flushed = service.flushSettings();
  return Promise.all([saved, flushed]);
}

function refusalClass(
  kind: Kind,
): typeof ProfileWriteRefusedError | typeof SettingsWriteRefusedError {
  return kind === "profile" ? ProfileWriteRefusedError : SettingsWriteRefusedError;
}

function reload(service: SaveService, kind: Kind): Promise<unknown> {
  return kind === "profile" ? service.load() : service.loadSettings();
}

describe("a write issued while a reload is in flight (refusal persists until the reload installs)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  for (const kind of ["profile", "settings"] as const) {
    for (const scenario of CASES) {
      it(`${kind}: ${scenario.name}: the in-flight write is refused and both slots stay byte-identical`, async () => {
        const { service, primary, backup } = await scenario.arrange(kind);
        const spy = installWriteSpy();
        try {
          const second = reload(service, kind); // NOT awaited: the window under test
          const reloadTrack = track(second);
          const write = issueWrite(service, kind, 900);
          await expect(write).rejects.toBeInstanceOf(refusalClass(kind));
          // The probe really ran inside the window: the reload had not finished.
          expect(reloadTrack.done()).toBe(false);
          await second;
          await drainWriteQueue();
          const [p, b] =
            kind === "profile"
              ? (["profile", "profile_backup"] as const)
              : (["settings", "settings_backup"] as const);
          expect(await readRaw(p, SAVE_LOCAL_KEY)).toBe(primary);
          expect(await readRaw(b, SAVE_LOCAL_KEY)).toBe(backup);
          expect(spy.putsTo(p)).toBe(0);
          expect(spy.putsTo(b)).toBe(0);
        } finally {
          spy.restore();
        }
      });
    }

    it(`${kind}: a reload that THROWS before installing does not lift the refusal`, async () => {
      await plantPair(kind, recordText(kind, "9.9"));
      const service = quietService();
      expect(await firstLoad(service, kind)).toBe("F4-refused");
      // A different newer record, so the reload's quarantine copy is not deduplicated
      // against the first load's and really issues a put.
      const primary = recordText(kind, "9.8");
      await plant(kind, SAVE_LOCAL_KEY, primary);
      const spy = installWriteSpy();
      let addFault: { restore(): void } | undefined;
      try {
        // F4 quarantines a copy before installing; make that put throw out of the load.
        addFault = installAddFaultOnce("quarantine");
        await expect(reload(service, kind)).rejects.toThrow();
        await expect(issueWrite(service, kind, 901)).rejects.toBeInstanceOf(refusalClass(kind));
        await drainWriteQueue();
        const p = kind === "profile" ? "profile" : "settings";
        expect(await readRaw(p, SAVE_LOCAL_KEY)).toBe(primary);
        expect(spy.putsTo(p)).toBe(0);
      } finally {
        addFault?.restore();
        spy.restore();
      }
    });

    it(`${kind}: control: a write issued AFTER the reload read the real record goes through on top of those bytes`, async () => {
      const { service, primary } = await CASES[0]!.arrange(kind);
      const spy = installWriteSpy();
      try {
        const second = reload(service, kind);
        await expect(issueWrite(service, kind, 902)).rejects.toBeInstanceOf(refusalClass(kind));
        await second; // the real bytes are installed now
        await issueWrite(service, kind, 903);
        const [p, b] =
          kind === "profile"
            ? (["profile", "profile_backup"] as const)
            : (["settings", "settings_backup"] as const);
        expect(spy.putsTo(p)).toBe(1);
        expect(await readRaw(b, SAVE_LOCAL_KEY)).toBe(primary); // rotated from the real bytes
        expect(await readRaw(p, SAVE_LOCAL_KEY)).not.toBe(primary);
      } finally {
        spy.restore();
      }
    });
  }

  it("profile: a first load in an empty session (no prior refusal) still writes after its own load", async () => {
    const service = quietService();
    const settled = await service.settleRun(makeResult({ runSeed: 904, essenceEarned: 40 }));
    expect(settled).toMatchObject({ alreadySettled: false });
    expect(typeof (await readRaw("profile", SAVE_LOCAL_KEY))).toBe("string");
  });
});

/* ------------------------------------------------------------------ *
 * F2 with a backup read that throws                                   *
 * ------------------------------------------------------------------ */

describe("F2 with a backup read that throws is not F6 (the backup was never read)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  for (const kind of ["profile", "settings"] as const) {
    const primaryStore = kind;
    const backupStore = `${kind}_backup`;
    const goodBackup = kind === "profile" ? PROFILE_BACKUP : SETTINGS_BACKUP;

    it(`${kind}: no write reaches either slot, the outcome is honest, and writes are refused with read-failed`, async () => {
      await plant(primaryStore, SAVE_LOCAL_KEY, GARBAGE);
      await plant(backupStore as "profile_backup", SAVE_LOCAL_KEY, goodBackup);
      const service = quietService();
      const spy = installWriteSpy();
      const fault = installReadFault(backupStore);
      try {
        const result = kind === "profile" ? await service.load() : await service.loadSettings();
        expect(result.load).toMatchObject({
          class: "F1-fresh",
          storeError: true,
          writeBack: false,
        });
        fault.restore(); // the store is healthy again by the time a write is attempted
        await drainWriteQueue();
        expect(await readRaw(primaryStore, SAVE_LOCAL_KEY)).toBe(GARBAGE);
        expect(await readRaw(backupStore as "profile_backup", SAVE_LOCAL_KEY)).toBe(goodBackup);
        expect(spy.putsTo(primaryStore)).toBe(0);
        expect(spy.putsTo(backupStore)).toBe(0);
        const err: unknown = await issueWrite(service, kind, 910).then(
          () => null,
          (e: unknown) => e,
        );
        expect(err).toBeInstanceOf(refusalClass(kind));
        expect((err as { reason: string }).reason).toBe("read-failed");
        await drainWriteQueue();
        expect(await readRaw(primaryStore, SAVE_LOCAL_KEY)).toBe(GARBAGE);
        expect(await readRaw(backupStore as "profile_backup", SAVE_LOCAL_KEY)).toBe(goodBackup);
        expect(spy.putsTo(primaryStore)).toBe(0);
        expect(spy.putsTo(backupStore)).toBe(0);
      } finally {
        fault.restore();
        spy.restore();
      }
    });

    it(`${kind}: control: the same fixture without the fault recovers from the backup (F2 recovered) and a write goes through`, async () => {
      await plant(primaryStore, SAVE_LOCAL_KEY, GARBAGE);
      await plant(backupStore as "profile_backup", SAVE_LOCAL_KEY, goodBackup);
      const service = quietService();
      const result = kind === "profile" ? await service.load() : await service.loadSettings();
      expect(result.load.class).toBe("recovered");
      const spy = installWriteSpy();
      try {
        await issueWrite(service, kind, 911);
        expect(spy.putsTo(primaryStore)).toBe(1);
        expect(await readRaw(primaryStore, SAVE_LOCAL_KEY)).not.toBe(GARBAGE);
      } finally {
        spy.restore();
      }
    });

    it(`${kind}: a later load that can read the backup lifts the refusal`, async () => {
      await plant(primaryStore, SAVE_LOCAL_KEY, GARBAGE);
      await plant(backupStore as "profile_backup", SAVE_LOCAL_KEY, goodBackup);
      const service = quietService();
      const fault = installReadFault(backupStore);
      try {
        await reload(service, kind);
      } finally {
        fault.restore();
      }
      await expect(issueWrite(service, kind, 912)).rejects.toBeInstanceOf(refusalClass(kind));
      expect(((await reload(service, kind)) as { load: { class: string } }).load.class).toBe(
        "recovered",
      );
      await issueWrite(service, kind, 913);
    });
  }
});
