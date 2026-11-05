/**
 * M8 GATE SUITE (T6b) — the durability arms of the roadmap exit gate.
 *
 * CONTRACT (`15-roadmap.md` §5 M8; table row :169 VERBATIM): "**Essence
 * survives reload**; a v1 fixture migrates forward to the current version"
 * — the reload half lives here: settle → a FRESH service instance reads the
 * SAME store → the banked balance persists, and its `lastSettledRunId` guard
 * survives too (the run cannot be banked twice across the reload — "survives"
 * means the durable value, not a cached one).
 *
 * And the gate's quarantine half (`:1320-1322`, VERBATIM): "**Quarantine is
 * asserted, not assumed:** the future-version fixture must leave the on-disk
 * record **unmodified** — the test re-reads the raw store after the refusal
 * and asserts the bytes are unchanged (`12` §7.3 F4's 'non-overwrite' is the
 * claim; the re-read is the evidence)." The refusal contract is the table
 * row's: "refuse and start fresh **with quarantine and non-overwrite**,
 * matching `12` §7.3 class F4" (`:1308-:1310`).
 *
 * Discrimination (§6): harness-level break-demos RUN per headline assertion
 * (footers name them). The F4 byte-identity law also holds an on-record
 * src-level proof from the fix rounds: tests/save/service/f-classes.test.ts
 * :180-:194 pins it at the service seam with the same readRaw re-read (the
 * F4 NO-WRITE branch, save-service.ts:709-:729 — deleted-branch falsification
 * proven there); this gate file re-derives it at the GATE level because the
 * roadmap demands the evidence in the gate suite itself.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { canonicalPayload } from "@/services/save/canonical";
import { defaultProfile } from "@/services/save/defaults";
import { parseEnvelope } from "@/services/save/envelope";
import { fnv1a64Hex } from "@/services/save/integrity";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, quarantineList, readRaw } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import {
  V11_PAYLOAD,
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  goldenText,
  installWriteSpy,
  makeResult,
  plant,
} from "../service/env";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

describe("M8 gate :169 — Essence survives reload", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("settle → RELOAD (fresh SaveService, same store): balance persists from the BYTES, and the run cannot bank twice", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const earned = 25;
    const base = V11_PAYLOAD.currency.essenceBalance;

    const writer = quietService();
    await writer.load();
    const settle = await writer.settleRun(makeResult({ runSeed: 60601, essenceEarned: earned }));
    expect(settle.alreadySettled).toBe(false);
    if (settle.alreadySettled) return;
    expect(settle.newBalance).toBe(base + earned); // control: the banking itself is what we reload

    // RELOAD = a NEW instance on the same IndexedDB — no shared memory:
    const reader = quietService();
    const reloaded = await reader.load();
    expect(reloaded.load.class).toBe("loaded"); // read what was written, un-migrated/un-repaired
    expect(reloaded.doc.currency.essenceBalance).toBe(base + earned); // ESSENCE SURVIVED
    expect(reloaded.doc.lastSettledRunId).toBe(60601); // the guard survived with it

    // the durable value, not a cached one — read the BYTES:
    const raw = await readRaw("profile", SAVE_LOCAL_KEY);
    const stored = parseEnvelope<ProfileDoc>(raw as string);
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(stored.envelope.payload.currency.essenceBalance).toBe(base + earned);
    expect(fnv1a64Hex(canonicalPayload(stored.envelope.payload))).toBe(
      fnv1a64Hex(canonicalPayload(reloaded.doc)),
    );

    // double-bank across the reload is impossible: the persisted
    // lastSettledRunId makes the SAME run a guarded no-op (§11.1 dedupe):
    const spy = installWriteSpy();
    try {
      const again = await reader.settleRun(makeResult({ runSeed: 60601, essenceEarned: earned }));
      expect(again.alreadySettled).toBe(true);
      expect(spy.putsTo("profile")).toBe(0); // and it wrote NOTHING while refusing
      expect(reader.peekProfile()?.currency.essenceBalance).toBe(base + earned); // no double credit
    } finally {
      spy.restore();
    }
    // BREAK-DEMO (harness-level, RUN 2026-11-05): a DEMO-only re-plant of the
    // UNBANKED golden payload (valid digest) between the settle and the
    // reload — the "essence did not survive the bytes" hypothesis → RED at
    // `expected 742 to be 767` on the reloaded balance pin (the raw-bytes
    // pin is the second net); restored → GREEN.
  });
});

describe("M8 gate :1320-1322 — post-refusal RAW re-read (F4 non-overwrite asserted)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("future-version record: refusal + quarantine copy + stored bytes BYTE-IDENTICAL after, fresh default never written over it", async () => {
    const future = envelopeText(V11_PAYLOAD, { saveVersion: "9.9" }); // real digest, future stamp
    await plant("profile", SAVE_LOCAL_KEY, future);
    const bytesBefore = await readRaw("profile", SAVE_LOCAL_KEY);
    expect(bytesBefore).toBe(future); // control: the planted future bytes are what we compare against

    const spy = installWriteSpy();
    try {
      const service = quietService();
      const result = await service.load();
      expect(result.load.class).toBe("F4-refused"); // "refuse", :1308
      if (result.load.class === "F4-refused") expect(result.load.saveVersion).toBe("9.9");
      // "start fresh" is the IN-MEMORY session default…
      expect(result.doc).toStrictEqual(defaultProfile());
      // …never a write to THE RECORD: zero puts on `profile` AND its backup.
      // ("with quarantine and non-overwrite", :1308-:1310 — the quarantine ADD
      // below is the contract's REQUIRED write; non-overwrite binds the record
      // stores. The on-disk bytes are byte-for-byte unchanged — the gate's
      // demanded re-read evidence, next.)
      // DEFERRED-WRITE HAZARD (M8 fix round, P4): the service's writes are
      // promise-chained queue jobs, and a load path that queues one behind the
      // refused load would have RETURNED BEFORE IT REACHED THE STORE — so the
      // awaits above prove the refusal returned, not that nothing followed.
      // The yield below hands the queue its turns (microtask chain + one
      // macrotask so an IDB request that was already issued can complete)
      // while the spy is STILL LIVE, so a late write is counted here instead of
      // landing after the evidence was collected. It is a yield, not a service
      // API: `SaveService` exposes a flush for the debounced settings queue
      // only (`flushSettings()`), never for the record stores — which is
      // exactly why the drain belongs in the harness.
      // DUTY-BEARING LINE — never remove in a refactor. The drain is what makes
      // the two put-counters below able to see anything: a write deferred onto
      // the service's write queue has not run yet at this point, so without the
      // drain `putsTo(...)` reads 0 for a refusal that DID write, and the byte
      // re-read can race the commit. Measured both ways (fix round P4, re-run by
      // round-2 audit R2-B): with a deferred write and NO drain the whole arm
      // PASSES blind; with the drain it reports `expected 1 to be +0`.
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(0);
      expect(spy.putsTo("profile_backup")).toBe(0);
      const bytesAfter = await readRaw("profile", SAVE_LOCAL_KEY);
      expect(bytesAfter).toStrictEqual(bytesBefore);
      // and the bytes are STILL the future record — not a default, not
      // empty, not re-stamped: a downgrade session can still recover them.
      expect(bytesAfter).toBe(future);
      // "Quarantine is asserted, not assumed": a copy of the EXACT refused
      // bytes landed in the quarantine store (§9.3 :1022 shape):
      const q = await quarantineList();
      expect(q).toHaveLength(1);
      expect(q[0]?.entry.record).toBe(future);
      expect(q[0]?.entry.reason).toBe("newer_than_build");
      expect(typeof q[0]?.entry.at).toBe("number");
    } finally {
      // The spy outlives EVERY assertion that reads the store, including the
      // raw re-read (the previous shape restored it before the re-read, which
      // left the puts counter blind to anything still in flight).
      spy.restore();
    }
    // BREAK-DEMO (harness-level, RUN): after the refused load, a RAW
    // overwrite of the profile store with the fresh-default text (simulating
    // the forbidden F4-overwrite src) → the byte-identity re-read went RED.
    // The assertion therefore DOES re-read live bytes — it cannot pass a
    // src that overwrites, which is the entire falsification :1320-1322
    // demands ("the re-read is the evidence").
    // BREAK-DEMO (harness-level, M8 fix round RUN 2026-11-05, P4 — the
    // DEFERRED half, measured on BOTH shapes): a DEMO-only un-awaited
    // `writeRecord("profile", …)` issued from a promise chain immediately
    // after the refused load. Against the PRE-FIX shape (no drain) the whole
    // test went GREEN — `2 passed` with a real overwrite of the record in
    // flight: the counter read 0 because nothing had reached the door yet, and
    // the re-read won the race too, so BOTH halves were blind, not just the
    // counter. With the drain live the same DEMO goes RED at
    // `spy.putsTo("profile")` — `expected 1 to be +0`. DEMO line removed,
    // drain restored, file byte-compared against the per-item copy → GREEN.
  });
});
