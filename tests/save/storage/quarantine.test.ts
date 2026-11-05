/**
 * `tests/save/storage/quarantine.test.ts` — the quarantine store: §9.3's
 * copy-on-refusal ("copied to `quarantine` with `{ reason, at }`",
 * `12-save.md:1022`), the §3.2 auto-increment keying (`12-save.md:241`) and
 * the cap `SAVE_QUARANTINE_MAX = 3`, oldest evicted (`12-save.md:247`),
 * which §9.6 keeps whole-store and refuses to raise for D8
 * (`12-save.md:1055-1057`).
 *
 * FIFO is keyed on INSERTION ORDER — auto-increment keys ascend with
 * insertion, so "oldest" is a key-order property, not a timestamp property
 * (the `at` stamp is diagnostic only). The 4th-insert assertion below names
 * WHICH entries survive: a newest-evicted bug, a no-eviction bug, and a
 * cap-of-4 bug each produce different observable states.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";

import {
  openSaveDb,
  quarantineAdd,
  quarantineCount,
  quarantineList,
  readRaw,
  SAVE_DB_VERSION,
  SAVE_QUARANTINE_MAX,
  SaveStorageError,
} from "@/services/save/storage";
import { freshIndexedDb, rawOpen } from "./db-env";

beforeEach(() => {
  freshIndexedDb();
});

/**
 * Plant a foreign value into `quarantine` through the RAW door — a fresh
 * factory, the legit v1 schema, then a plain IndexedDB `add` that bypasses
 * every validation of this layer (the external-writer door records.test.ts
 * uses for the record stores). Auto-increment assigns the key; it is
 * returned so the refusal assertions can name it.
 */
async function plantRaw(value: unknown): Promise<number> {
  const factory = freshIndexedDb();
  const seed = await openSaveDb(); // create the legit 7-store v1 schema first
  seed.close();
  const raw = await rawOpen(factory, SAVE_DB_VERSION);
  try {
    return await new Promise<number>((resolve, reject) => {
      const tx = raw.transaction("quarantine", "readwrite");
      const request = tx.objectStore("quarantine").add(value);
      request.addEventListener("success", () => resolve(request.result as number));
      tx.addEventListener("error", () => reject(tx.error));
      tx.addEventListener("abort", () => reject(tx.error));
    });
  } finally {
    raw.close();
  }
}

describe("quarantine — add / list / count, entry shape §9.3", () => {
  it("add copies the rejected bytes verbatim with { reason, at } and returns its auto-inc key", async () => {
    const t0 = Date.now();
    const rejected = '{"saveVersion":"2.0","payload":"from-a-newer-build"} 😀\uD800';
    const key = await quarantineAdd(rejected, "newer_save_version");
    const t1 = Date.now();

    expect(Number.isInteger(key)).toBe(true);
    expect(key).toBeGreaterThan(0); // auto-increment keys are positive integers

    const items = await quarantineList();
    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item?.key).toBe(key);
    expect(item?.entry.record).toBe(rejected); // the bytes, unmangled
    expect(item?.entry.reason).toBe("newer_save_version");
    expect(item?.entry.at).toBeGreaterThanOrEqual(t0);
    expect(item?.entry.at).toBeLessThanOrEqual(t1);

    // readRaw returns the stored entry with zero interpretation:
    const rawEntry = (await readRaw("quarantine", key)) as { record: string };
    expect(rawEntry.record).toBe(rejected);
  });

  it("count tracks list exactly", async () => {
    expect(await quarantineCount()).toBe(0);
    await quarantineAdd("r1", "integrity_mismatch");
    expect(await quarantineCount()).toBe(1);
    await quarantineAdd("r2", "migration_failed");
    expect(await quarantineCount()).toBe(2);
    expect((await quarantineList()).map((i) => i.entry.reason)).toEqual([
      "integrity_mismatch",
      "migration_failed",
    ]);
  });

  it("list is oldest-first: keys ascend with insertion (auto-increment, 12-save.md:241)", async () => {
    const keys = [
      await quarantineAdd("first", "a"),
      await quarantineAdd("second", "b"),
      await quarantineAdd("third", "c"),
    ];
    const items = await quarantineList();
    expect(items.map((i) => i.key)).toEqual(keys);
    expect(items.map((i) => i.entry.record)).toEqual(["first", "second", "third"]);
    for (let i = 1; i < keys.length; i += 1) {
      expect(keys[i]!).toBeGreaterThan(keys[i - 1]!);
    }
  });
});

describe("quarantineList — the read-path shape gate (12-save.md:241, :1022; both directions)", () => {
  it("legal axis: quarantineAdd's own entries verbatim and a hand-written doc-shape entry read clean", async () => {
    // A hand-written entry in quarantineAdd's exact write shape (§9.3's
    // `{ record, reason, at }`), carrying an EXTRA unknown field — the §7.4
    // read rule ignores unknown fields, never an error (`12-save.md:866`) —
    // planted first so its auto-inc key is lowest. Then the two entries the
    // write path itself produces, read back verbatim.
    const kHand = await plantRaw({
      record: "hand-written-rejected-bytes",
      reason: "newer_save_version",
      at: 1730000000000,
      futureField: true,
    });
    const k1 = await quarantineAdd('{"saveVersion":"2.0"}', "migration_failed"); // the reason 12-save.md:657 names
    const k2 = await quarantineAdd("", ""); // the minimal sanctioned input (see "illegal input" below)

    const items = await quarantineList();
    expect(items.map((i) => i.key)).toEqual([kHand, k1, k2]);
    expect(items.map((i) => i.entry.record)).toEqual([
      "hand-written-rejected-bytes",
      '{"saveVersion":"2.0"}',
      "",
    ]);
    expect(items.map((i) => i.entry.reason)).toEqual([
      "newer_save_version",
      "migration_failed",
      "",
    ]);
    expect(items[0]!.entry.at).toBe(1730000000000); // hand-written `at` survives untouched
    for (const item of items) {
      expect(typeof item.entry.record).toBe("string");
      expect(typeof item.entry.reason).toBe("string");
      expect(Number.isFinite(item.entry.at)).toBe(true);
    }
  });

  it("illegal axis: a planted { malformed: true } is refused naming its key — and readRaw still returns it verbatim", async () => {
    const badKey = await plantRaw({ malformed: true });
    let caught: unknown = null;
    try {
      await quarantineList();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SaveStorageError);
    expect((caught as SaveStorageError).kind).toBe("unexpected-stored-value");
    expect((caught as SaveStorageError).message).toContain(`quarantine / ${badKey}`);
    // The `got` diagnostic for the object branch (storage.ts:479-480): a
    // non-null, non-array object failing any shape clause reports this exact
    // phrase — pinned with its "is …," frame so a changed diagnostic is caught.
    expect((caught as SaveStorageError).message).toContain(
      "is an object without the { record, reason, at } shape,",
    );
    // The byte door stays zero-interpretation: readRaw — the gate's
    // non-overwrite re-read door — hands the foreign value back unchanged
    // and addressable. Refusal is confined to the typed read path.
    expect(await readRaw("quarantine", badKey)).toEqual({ malformed: true });
  });

  it("illegal axis: a planted bare string is refused naming its key", async () => {
    const badKey = await plantRaw("just-a-string");
    let caught: unknown = null;
    try {
      await quarantineList();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SaveStorageError);
    expect((caught as SaveStorageError).kind).toBe("unexpected-stored-value");
    expect((caught as SaveStorageError).message).toContain(`quarantine / ${badKey}`);
    // The `got` diagnostic for the primitive branch (storage.ts:481):
    // `a ${typeof value}` — for a string, "is a string,".
    expect((caught as SaveStorageError).message).toContain("is a string,");
    expect(await readRaw("quarantine", badKey)).toBe("just-a-string");
  });
});

describe("quarantineList — per-axis refusal: ONE illegal field per planted entry (REV2-01)", () => {
  // Each fixture below is fully legal except for exactly ONE field, planted
  // through the same raw door as above. Together they pin every clause of
  // checkQuarantineEntry's conjunction (storage.ts:465-472): a suite whose
  // fixtures break ALL clauses at once stays green when any single clause is
  // deleted (AGENTS §4) — these fixtures cannot.
  async function expectRefusal(
    value: unknown,
    gotPhrase: string,
  ): Promise<{ badKey: number; caught: unknown }> {
    const badKey = await plantRaw(value);
    let caught: unknown = null;
    try {
      await quarantineList();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SaveStorageError);
    expect((caught as SaveStorageError).kind).toBe("unexpected-stored-value");
    expect((caught as SaveStorageError).message).toContain(`quarantine / ${badKey}`);
    expect((caught as SaveStorageError).message).toContain(gotPhrase);
    return { badKey, caught };
  }

  it("record-only-illegal: { record: 42, reason: 'x', at: 1 } is refused on the record clause", async () => {
    // Every other field legal; `at` finite, `reason` string. The ONLY
    // violated clause is `typeof record === "string"` (storage.ts:469).
    const { badKey } = await expectRefusal(
      { record: 42, reason: "x", at: 1 },
      "is an object without the { record, reason, at } shape,",
    );
    expect(await readRaw("quarantine", badKey as number)).toEqual({
      record: 42,
      reason: "x",
      at: 1,
    });
  });

  it("reason-only-illegal: { record: 'r', reason: 7, at: 1 } is refused on the reason clause", async () => {
    // The ONLY violated clause is `typeof reason === "string"` (:470) —
    // and per the module header the reason VOCABULARY is open (any string is
    // legal, :453-462), so only the TYPE can refuse here.
    const { badKey } = await expectRefusal(
      { record: "r", reason: 7, at: 1 },
      "is an object without the { record, reason, at } shape,",
    );
    expect(await readRaw("quarantine", badKey as number)).toEqual({
      record: "r",
      reason: 7,
      at: 1,
    });
  });

  it("at-only-illegal: at = NaN and at = Infinity each refused on the finite clause alone", async () => {
    // typeof NaN/Infinity === "number", so `typeof at === "number"` (:471)
    // PASSES — the only failing clause is `Number.isFinite` (:472). Two
    // independent plantings (each plantRaw re-freshes the database).
    await expectRefusal(
      { record: "r", reason: "x", at: Number.NaN },
      "is an object without the { record, reason, at } shape,",
    );
    await expectRefusal(
      { record: "r", reason: "x", at: Number.POSITIVE_INFINITY },
      "is an object without the { record, reason, at } shape,",
    );
  });

  it("array-guard: a planted array whose ELEMENTS are legal entries is refused naming 'an array'", async () => {
    // Both elements carry a fully legal { record, reason, at } shape — the
    // only illegal fact about the value is that it is an ARRAY (storage.ts:468),
    // and the `got` diagnostic must say exactly that (:477-478). Alone this
    // no-own-props variant cannot discriminate the :468 clause, because with
    // that clause deleted the conjunction still refuses it on the field-type
    // clauses (coordinator ruling, probe measured — the discriminating case
    // is the own-props fixture below).
    const { badKey } = await expectRefusal(
      [
        { record: "r1", reason: "x", at: 1 },
        { record: "r2", reason: "y", at: 2 },
      ],
      "is an array,",
    );
    expect(await readRaw("quarantine", badKey as number)).toEqual([
      { record: "r1", reason: "x", at: 1 },
      { record: "r2", reason: "y", at: 2 },
    ]);
  });

  it("array-guard OBSERVABLE: a planted array carrying record/reason/at AS OWN PROPS is refused naming 'is an array,' (REV2-01 axis 4, corrected)", async () => {
    // THE discriminating fixture for the :468 clause. fake-indexeddb's clone
    // PRESERVES array own props — re-measured this session with a raw node
    // probe against node_modules/fake-indexeddb/build/cjs/index.js: put of
    // [{decoy:1}] with arr.record="r"; arr.reason="x"; arr.at=1 gets back
    // isArray:true with the three fields as own props. This planted value
    // therefore satisfies EVERY clause of the conjunction (storage.ts:465-
    // :472) except `!Array.isArray(value)` — with that clause deleted alone,
    // quarantineList RETURNS this entry as legal and this fixture goes RED.
    // The clause stays: load-bearing under fake-indexeddb, belt-and-braces
    // under a spec-browser clone (coordinator ruling).
    const planted = Object.assign([{ decoy: 1 }], { record: "r", reason: "x", at: 1 });
    const { badKey } = await expectRefusal(planted, "is an array,");
    // Pin the premise through the raw door so the suite re-verifies the
    // probe instead of trusting it (AGENTS §6): the array AND its own props
    // survived the round trip.
    const stored = (await readRaw("quarantine", badKey)) as unknown[] & {
      record: unknown;
      reason: unknown;
      at: unknown;
    };
    expect(Array.isArray(stored)).toBe(true);
    expect(stored).toHaveLength(1);
    expect(Object.prototype.hasOwnProperty.call(stored, "record")).toBe(true);
    expect(stored.record).toBe("r");
    expect(stored.reason).toBe("x");
    expect(stored.at).toBe(1);
  });

  it("null-guard: a planted null is refused naming 'null' (the storage.ts:475-476 branch)", async () => {
    // typeof null === "object" would otherwise fall into the object clause
    // and the property reads would throw an untyped TypeError — this fixture
    // pins both the SaveStorageError kind and the "null" got diagnostic.
    await expectRefusal(null, "is null,");
  });
});

describe('quarantine cap — SAVE_QUARANTINE_MAX = 3, evict-oldest ("oldest evicted", 12-save.md:247)', () => {
  it("the cap is the declared 3 (12-save.md:247) and is NOT raised (§9.6, 12-save.md:1055)", () => {
    expect(SAVE_QUARANTINE_MAX).toBe(3);
  });

  it("the 4th insert evicts EXACTLY the oldest: three remain, first gone, order kept", async () => {
    const k1 = await quarantineAdd("record-one", "r1");
    const k2 = await quarantineAdd("record-two", "r2");
    const k3 = await quarantineAdd("record-three", "r3");
    expect(await quarantineCount()).toBe(3);

    const k4 = await quarantineAdd("record-four", "r4");

    const items = await quarantineList();
    // Exactly MAX remain — no more, no less:
    expect(items).toHaveLength(3);
    expect(await quarantineCount()).toBe(3);
    // The SURVIVORS are the second, third and fourth — identity by record
    // bytes AND by key, so a wrong-victim eviction cannot pass:
    expect(items.map((i) => i.key)).toEqual([k2, k3, k4]);
    expect(items.map((i) => i.entry.record)).toEqual(["record-two", "record-three", "record-four"]);
    // And the evicted one is addressable no more:
    expect(await readRaw("quarantine", k1)).toBeUndefined();
  });

  it("sustained pressure keeps a sliding window of the LAST 3 insertions", async () => {
    const keys: number[] = [];
    for (const n of ["n1", "n2", "n3", "n4", "n5", "n6"]) {
      keys.push(await quarantineAdd(`rec-${n}`, `reason-${n}`));
    }
    const items = await quarantineList();
    expect(items).toHaveLength(3);
    expect(items.map((i) => i.key)).toEqual(keys.slice(3)); // k4,k5,k6 — n1..n3 evicted
    expect(items.map((i) => i.entry.record)).toEqual(["rec-n4", "rec-n5", "rec-n6"]);
  });

  it("eviction is FIFO by insertion, not by the `at` stamp", async () => {
    // Insert order is what FIFO means here; equal/earlier `at` values must
    // not confuse it (the primitive stamps `at` itself, so this asserts the
    // eviction key never consults the stamp).
    const k1 = await quarantineAdd("oldest-by-key", "a");
    await quarantineAdd("second", "b");
    await quarantineAdd("third", "c");
    await quarantineAdd("fourth", "d");
    const keys = (await quarantineList()).map((i) => i.key);
    expect(keys).not.toContain(k1);
    expect(keys).toHaveLength(3);
  });
});

describe("quarantine — illegal input fails loudly, both axes", () => {
  it("rejects non-string records/reasons with typed errors and adds NOTHING", async () => {
    let caught: unknown = null;
    try {
      await quarantineAdd({ envelope: "pre-parsed object" } as unknown as string, "obj");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SaveStorageError);
    expect((caught as SaveStorageError).kind).toBe("invalid-record");

    caught = null;
    try {
      await quarantineAdd("valid-record", 7 as unknown as string);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SaveStorageError);
    expect((caught as SaveStorageError).kind).toBe("invalid-record");

    expect(await quarantineCount()).toBe(0);
  });

  it("sanctioned legal inputs pass (the other axis)", async () => {
    const key = await quarantineAdd("", "");
    expect(Number.isInteger(key)).toBe(true);
    expect(await quarantineCount()).toBe(1);
  });
});
