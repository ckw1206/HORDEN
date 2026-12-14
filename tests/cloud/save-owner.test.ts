/** `app/cloud/save-owner`: one local save per account on a browser (`17` §9.8, D-707). */

import { describe, expect, it } from "vitest";
import {
  claimSave,
  isNewAccount,
  LEGACY_SAVE_DB,
  releaseSave,
  saveDbName,
  saveOwner,
  settleSignedOut,
} from "@/app/cloud/save-owner";
import type { KeyValueStorage } from "@/services/cloud";

function storage(): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe("save owner", () => {
  it("plays the un-keyed save until an account claims it", () => {
    const s = storage();
    expect(saveOwner(s)).toBeNull();
    expect(saveDbName(s)).toBe(LEGACY_SAVE_DB);
  });

  it("gives the un-keyed save to the account signed in at the first boot", () => {
    const s = storage();
    expect(isNewAccount(s, "u1")).toBe(false);
    expect(claimSave(s, "u1", true, "fresh")).toBe(true);
    expect(saveDbName(s)).toBe(LEGACY_SAVE_DB);
    releaseSave(s);
    expect(saveDbName(s)).toBe("fresh");
  });

  it("keeps the signed-out save apart from an account whose cloud holds progress", () => {
    const s = storage();
    settleSignedOut(s);
    expect(isNewAccount(s, "u1")).toBe(true);
    claimSave(s, "u1", true, "fresh");
    expect(saveDbName(s)).toBe(`${LEGACY_SAVE_DB}-u-u1`);
    releaseSave(s);
    expect(saveDbName(s)).toBe(LEGACY_SAVE_DB);
  });

  it("carries the signed-out save into an account whose cloud is empty", () => {
    const s = storage();
    settleSignedOut(s);
    claimSave(s, "u1", false, "fresh");
    expect(saveDbName(s)).toBe(LEGACY_SAVE_DB);
    releaseSave(s);
    expect(saveDbName(s)).toBe("fresh");
  });

  it("gives every account on one browser its own save and returns to it", () => {
    const s = storage();
    settleSignedOut(s);
    claimSave(s, "u1", true, "fresh-1");
    const first = saveDbName(s);
    claimSave(s, "u2", true, "fresh-2");
    const second = saveDbName(s);
    expect(second).not.toBe(first);
    expect(isNewAccount(s, "u1")).toBe(false);
    claimSave(s, "u1", false, "fresh-3");
    expect(saveDbName(s)).toBe(first);
    releaseSave(s);
    expect(saveDbName(s)).toBe(LEGACY_SAVE_DB);
  });

  it("a second settle leaves the map alone", () => {
    const s = storage();
    settleSignedOut(s);
    claimSave(s, "u1", false, "fresh");
    releaseSave(s);
    settleSignedOut(s);
    expect(saveDbName(s)).toBe("fresh");
  });

  it("reports a claim that storage refuses, and a corrupt map reads as none", () => {
    const blocked: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => undefined,
    };
    expect(claimSave(blocked, "u1", true, "fresh")).toBe(false);
    const s = storage();
    s.map.set("horden-save-dbs", "{not json");
    expect(saveDbName(s)).toBe(LEGACY_SAVE_DB);
  });
});
