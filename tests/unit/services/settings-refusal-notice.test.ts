/**
 * C6's moment — the corrupt-settings notice belongs to the LOAD moment, and
 * to nothing else.
 *
 * RULES PROTECTED: `08` §11.2 (C6 tells the player the record "could not be
 * read on this device" — its moment is the load that lost the record),
 * `12` §10 ("A load that did not read the record refuses writes" — a refusal
 * is armed by that load and stays armed until a load reads the record),
 * `12` §8.4 (a refused or failed write is the save service's own log entry,
 * with the rollback keeping the cache honest).
 *
 * CONTROLS (§6, both directions): a clean load notices nothing; a refused
 * load notices exactly once (the load-moment firing is the owner-ratified
 * behavior and is not weakened); a refused mid-session write writes zero
 * bytes and its rejection still reaches a caller awaiting it.
 */

import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SettingsWriteRefusedError } from "@/services/save";
import { defaultSettings } from "@/services/save/defaults";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import { SaveService } from "@/services/save/save-service";
import { createSettingsService, NOTICE_SETTINGS_RESET } from "@/services/settings";
import {
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  installWriteSpy,
  plant,
  type WriteSpy,
} from "../../save/service/env";

const BACKUP_TEXT = envelopeText({ ...defaultSettings(), camSensitivity: 0.7 });
const CLEAN_TEXT = envelopeText({ ...defaultSettings(), camSensitivity: 0.4 });

function noopInput() {
  return { setCamSensitivity: () => undefined, setInvertY: () => undefined };
}

describe("C6 fires at its load moment only (08 §11.2; 12 §10)", () => {
  let spy: WriteSpy;
  beforeEach(() => {
    freshIndexedDb();
    spy = installWriteSpy();
  });
  afterEach(() => spy.restore());

  function serviceWith(logSink: (entry: Record<string, unknown>) => void, notices: string[]) {
    return createSettingsService({
      save: new SaveService({ log: logSink }),
      input: noopInput(),
      onNotice: (t: string) => notices.push(t),
    });
  }

  /**
   * A settings record newer than the build: `loadSettings` answers
   * `F4-refused` (12 §7.3) and every write of that session is refused until a
   * load reads the record (12 §10).
   */
  async function refusedOnLoad() {
    const refusedText = envelopeText(
      { ...defaultSettings(), camSensitivity: 0.2 },
      { saveVersion: "9.9" },
    );
    await plant("settings", SAVE_LOCAL_KEY, refusedText);
    await plant("settings_backup", SAVE_LOCAL_KEY, BACKUP_TEXT);
    const notices: string[] = [];
    const logEntries: Record<string, unknown>[] = [];
    const svc = serviceWith((entry) => logEntries.push(entry), notices);
    await svc.load();
    spy.reset();
    return { svc, notices, logEntries, refusedText };
  }

  it("a clean load notices nothing — C6 is not a load-success greeting (`08` §11.2)", async () => {
    await plant("settings", SAVE_LOCAL_KEY, CLEAN_TEXT);
    const notices: string[] = [];
    const svc = serviceWith(() => undefined, notices);
    await svc.load();
    expect(notices).toEqual([]);
  });

  it("a refused load notices C6 exactly once — the load moment is the ratified moment (`08` §11.2, `12` §7.3)", async () => {
    const { svc, notices } = await refusedOnLoad();
    expect(svc.read().camSensitivity).toBe(1); // defaults, not the refused record
    expect(notices).toEqual([NOTICE_SETTINGS_RESET]);
  });

  it("a refused mid-session write notices nothing, logs to the service, still rejects, and touches no bytes (`08` §11.2, `12` §8.4/§10)", async () => {
    const { svc, notices, logEntries, refusedText } = await refusedOnLoad();
    notices.length = 0; // the load-moment notice (asserted next door) is not this test's subject

    svc.write({ camSensitivity: 2.5 });
    svc.write({ camSensitivity: 3 }); // coalesced burst: one refused write
    await expect(svc.flush()).rejects.toBeInstanceOf(SettingsWriteRefusedError);
    await drainWriteQueue();

    // The rule: a refusal resets no bytes mid-session, so the reset-toast
    // does not fire again — C6's moment already passed and said its piece.
    expect(notices).toEqual([]);
    // The honest halves of the same rule: the record keeps the refused bytes
    // (§6.4/§9.3 — refusal never overwrites), no write ever reaches the store,
    // and the save service logged the refusal its own way (§8.4).
    expect(String(await readRecord("settings", SAVE_LOCAL_KEY))).toBe(refusedText);
    expect(spy.putsTo("settings")).toBe(0);
    expect(
      logEntries.some(
        (e) => e["where"] === "settingsWrite" && String(e["failed"]).includes("refused"),
      ),
    ).toBe(true);
  });
});
