/**
 * T3 settings (§10) through the service: the §8.2 `:929` debounce window is
 * OBSERVED (fake timers advancing the real 400 ms — three rapid slider moves
 * produce exactly ONE write of the LAST value), the `:930` flush path is
 * immediate and does not double-write when the timer later fires, and —
 * §10.2 `:1037-:1041` — every settings failure ends at `defaultSettings()`
 * while the PROFILE store is never touched (separate records: the separation
 * is proven by a store-level write counter, not by the code path).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "@/services/save/defaults";
import { SaveService, SETTINGS_DEBOUNCE_MS } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import { envelopeText, freshIndexedDb, goldenText, installWriteSpy, plant } from "./env";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

describe("debounce — §8.2 :929 one write per window, LAST value wins", () => {
  beforeEach(() => {
    freshIndexedDb();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  it("three rapid saves: nothing written mid-window; ONE write of the last value after the window", async () => {
    const service = quietService();
    await service.loadSettings(); // F1 — defaults, nothing written
    const spy = installWriteSpy();
    try {
      const p1 = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.2 });
      const p2 = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.5 });
      vi.advanceTimersByTime(SETTINGS_DEBOUNCE_MS - 1);
      // REV3-02 — the mid-window count is only a claim once microtasks have
      // drained: the old synchronous read counted 0 even with the debounce
      // deleted (an immediate flush still needs its microtask chain to
      // reach the spy — the assertion was VACUOUS: it could not fail). The
      // async yield drains the chain; the window claim is now load-bearing
      // (break-demo: delete the debounce → this line goes RED).
      await vi.advanceTimersByTimeAsync(0);
      expect(spy.putsTo("settings")).toBe(0); // mid-window: still nothing (§8.2 "a burst … one write")
      const p3 = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.9 });
      vi.advanceTimersByTime(SETTINGS_DEBOUNCE_MS);
      await vi.waitFor(() => expect(spy.putsTo("settings")).toBe(1));
      expect(spy.putsTo("settings")).toBe(1); // VACUITY TARGET (debounce count): each extra coalesced write lands here
      expect(spy.putsTo("settings_backup")).toBe(0); // first write: no prior record to promote
      const stored = JSON.parse((await readRecord("settings", SAVE_LOCAL_KEY)) as string) as {
        payload: { camSensitivity: number };
      };
      expect(stored.payload.camSensitivity).toBe(0.9); // LAST value, not the first
      // The coalesced promise shared by ALL THREE calls resolves once, with the write:
      await Promise.all([p1, p2, p3]);
    } finally {
      spy.restore();
      vi.useRealTimers();
    }
  });

  it("flushSettings (run start / page hide, :930): immediate single write; the later timer does NOT write twice", async () => {
    const service = quietService();
    await service.loadSettings();
    const spy = installWriteSpy();
    try {
      const p = service.saveSettings({ ...defaultSettings(), reduceMotion: true });
      await service.flushSettings();
      expect(spy.putsTo("settings")).toBe(1);
      await p;
      vi.advanceTimersByTime(SETTINGS_DEBOUNCE_MS * 3);
      await Promise.resolve();
      expect(spy.putsTo("settings")).toBe(1); // the fired-then-cleared timer must not double-write
      // Control: a save AFTER a flush starts a fresh window that DOES write.
      const p2 = service.saveSettings({ ...defaultSettings(), reduceMotion: false });
      vi.advanceTimersByTime(SETTINGS_DEBOUNCE_MS);
      await vi.waitFor(() => expect(spy.putsTo("settings")).toBe(2));
      await p2;
    } finally {
      spy.restore();
      vi.useRealTimers();
    }
  });
});

describe("settings failure classes — end at defaultSettings(), profile untouched (§10.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("missing settings → F1-fresh defaults, zero writes", async () => {
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().loadSettings();
      expect(load.class).toBe("F1-fresh");
      expect(doc).toEqual(defaultSettings());
      expect(spy.putsTo("settings")).toBe(0);
    } finally {
      spy.restore();
    }
  });

  it("unreadable settings with unreadable backup → F6 defaults READ (not written — §5.3, smallest reversible), BOTH slots quarantined, profile store never touched", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText()); // a perfectly good profile
    await plant("settings", SAVE_LOCAL_KEY, "garbage settings");
    await plant("settings_backup", SAVE_LOCAL_KEY, "garbage backup");
    const spy = installWriteSpy();
    try {
      const service = quietService();
      const { doc, load } = await service.loadSettings();
      expect(load.class).toBe("F6-fresh");
      expect(doc).toEqual(defaultSettings());
      expect(spy.putsTo("settings")).toBe(0); // settings F6 reads the default; the §9.3 fresh-WRITE sentence names `profile` only (escalated)
      expect(spy.putsTo("profile")).toBe(0); // ":1041 never reported as a progression problem" — and here, not even written near
      const seq = spy.order();
      expect(seq.filter((s) => s === "add:quarantine")).toHaveLength(2);
      // The profile record is still exactly the golden bytes, untouched by the settings loss:
      expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe(goldenText());
    } finally {
      spy.restore();
    }
  });

  it("corrupt settings payload repairs through the same pipeline and writes back once (same machinery as profile, scoped)", async () => {
    await plant(
      "settings",
      SAVE_LOCAL_KEY,
      envelopeText({ camSensitivity: "wide", difficulty: "normal", reduceMotion: false }),
    );
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().loadSettings();
      expect(load.class).toBe("repaired");
      expect(doc.camSensitivity).toBe(defaultSettings().camSensitivity); // validator's documented clamp/repair
      expect(spy.putsTo("settings")).toBe(1);
    } finally {
      spy.restore();
    }
  });
});

describe("REV3-05 — failed settings write: cache never ahead of disk (§8.4 :955, §10.2 per-record)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("forced put failure: flush REJECTS (every caller owns its rejection), the cache rolls back to last-committed, and the NEXT trigger writes for real", async () => {
    const service = quietService();
    await service.loadSettings(); // F1 defaults — disk holds nothing yet
    const committed = defaultSettings().camSensitivity;
    expect(service.peekSettings()?.camSensitivity).toBe(committed);
    const spy = installWriteSpy();
    try {
      spy.throwNextPutTo("settings");
      const p = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.3 });
      // §8.4 `:955` "propagates the failure to its caller": measured pre-fix
      // the flush resolved and only the deferred carried the error — a
      // `pagehide` caller (`:930`) never saw it. Both halves owned here:
      await expect(service.flushSettings()).rejects.toThrow("forced-write-failure(test)");
      await expect(p).rejects.toThrow("forced-write-failure(test)"); // the coalesced T3 caller

      // "does not leave the cache ahead of the disk": measured pre-fix, the
      // cache carried 0.3 forever — the read path served bytes no store
      // ever held, and a later `flushSettings()` found nothing pending
      // (measured: 0 extra writes). Rollback is to the last committed value.
      expect(service.peekSettings()?.camSensitivity).toBe(committed);

      // "retries once on a subsequent trigger": the UI still holds the
      // player's value; the next T3 trigger writes it FOR REAL.
      const p2 = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.7 });
      await service.flushSettings();
      await p2;
      const stored = JSON.parse((await readRecord("settings", SAVE_LOCAL_KEY)) as string) as {
        payload: { camSensitivity: number };
      };
      expect(stored.payload.camSensitivity).toBe(0.7); // landed, not just cached
      expect(service.peekSettings()?.camSensitivity).toBe(0.7);
      expect(spy.putsTo("settings")).toBe(2); // the failed attempt + the real re-attempt
    } finally {
      spy.restore();
    }
  });
});
