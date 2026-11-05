/**
 * T1 settle (§11.1) through the service: commit shape, the anti-double-commit
 * guard measured AT THE STORE (writes and emissions counted, not inferred),
 * the post-commit-only emission rule proven by the abort pair (aborted ⇒
 * zero events, committed ⇒ exactly the values `settle.ts` BUILT — published
 * untouched, including the `LANE_D_NO_TICK` sentinel), and the §8.3 rotation
 * (backup promoted in the same transaction as the primary put).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { applySettle } from "@/services/save/settle";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, quarantineList, readRecord } from "@/services/save/storage";
import type { GameEvent } from "@/core/events";
import { V11_PAYLOAD, freshIndexedDb, goldenText, installWriteSpy, makeResult, plant } from "./env";
import { parseEnvelope } from "@/services/save/envelope";
import type { ProfileDoc } from "@/services/save/types";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

async function seeded(): Promise<SaveService> {
  await plant("profile", SAVE_LOCAL_KEY, goldenText());
  const service = quietService();
  await service.load();
  return service;
}

const RESULT = makeResult({
  runSeed: 555001,
  essenceEarned: 100,
  unlocksEarned: ["thornback"], // aquafin already owned in the fixture, emberling is the starter
  totalKills: 30,
});

describe("settleRun — a real settle", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("ONE profile transaction (backup promoted in it), balance+flag landed, events AFTER commit verbatim from settle.ts, CreatureUnlocked only for NEWLY unlocked (§11.1/§11.2; 05 §8.2 :567-:573)", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    const committed: GameEvent<"RunResultCommitted">[] = [];
    const unlocked: GameEvent<"CreatureUnlocked">[] = [];
    service.subscribeLaneD("RunResultCommitted", (e) => committed.push(e));
    service.subscribeLaneD("CreatureUnlocked", (e) => unlocked.push(e));

    const result = await service.settleRun(RESULT);

    expect(result).toStrictEqual({
      alreadySettled: false,
      runId: 555001,
      essenceAdded: 100,
      newBalance: 842, // 742 from the golden fixture + 100
    });
    // ONE transaction: primary put once, backup promoted once (§8.3 :934-:941).
    expect(spy.putsTo("profile")).toBe(1);
    expect(spy.putsTo("profile_backup")).toBe(1);
    // The event is the value applySettle BUILT — deep-equal, tick sentinel included (§11.1 :1093; 05 :571).
    const expected = applySettle(V11_PAYLOAD, RESULT);
    expect(expected.event).not.toBeNull();
    expect(committed).toHaveLength(1);
    expect(committed[0]).toStrictEqual(expected.event);
    // D3 diff: thornback NEW; aquafin/emberling already in the before-set → NOT emitted (:804 derived-count discipline).
    expect(unlocked).toStrictEqual([
      { kind: "CreatureUnlocked", tick: -1, creatureId: "thornback", runId: 555001 },
    ]);
    // Landed on disk, both halves of the guard atomically (§11.2 :1097-:1098 same transaction):
    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    expect(stored.ok).toBe(true);
    if (stored.ok) {
      expect(stored.envelope.payload.currency.essenceBalance).toBe(842);
      expect(stored.envelope.payload.lastSettledRunId).toBe(555001);
      expect(stored.envelope.payload.unlocks.ownedCreatureIds).toContain("thornback");
    }
    spy.restore();
  });

  it("a settle that unlocks NOTHING emits no CreatureUnlocked (the starter is in every before-set — §5.4 :551 invariant)", async () => {
    const service = await seeded();
    const unlocked: unknown[] = [];
    service.subscribeLaneD("CreatureUnlocked", (e) => unlocked.push(e));
    await service.settleRun(
      makeResult({ runSeed: 555002, unlocksEarned: ["emberling", "aquafin"] }),
    );
    expect(unlocked).toHaveLength(0);
  });
});

describe("settleRun — the duplicate guard AT THE STORE (both directions)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("double settle of the SAME runSeed: ONE write and ONE emission total; the second call writes nothing, emits nothing, reports alreadySettled (§11.1 :1099-:1100)", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    const events: unknown[] = [];
    service.subscribeLaneD("RunResultCommitted", (e) => events.push(e));
    service.subscribeLaneD("CreatureUnlocked", (e) => events.push(e));

    const first = await service.settleRun(RESULT);
    spy.reset();
    events.length = 0; // count the SECOND call's emissions only
    const second = await service.settleRun(RESULT);

    expect(first.alreadySettled).toBe(false);
    expect(second).toStrictEqual({ alreadySettled: true });
    expect(spy.putsTo("profile")).toBe(0); // VACUITY TARGET: an unguarded path puts here
    expect(spy.putsTo("profile_backup")).toBe(0);
    expect(events).toHaveLength(0);
    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (stored.ok) expect(stored.envelope.payload.currency.essenceBalance).toBe(842);
    spy.restore();
  });

  it("near-duplicate — seed one off — MUST commit (the guard keys on runSeed alone, no fuzzy matching)", async () => {
    const service = await seeded();
    await service.settleRun(RESULT);
    const spy = installWriteSpy();
    const near = await service.settleRun(makeResult({ runSeed: 555002, essenceEarned: 5 }));
    expect(near.alreadySettled).toBe(false);
    expect(spy.putsTo("profile")).toBe(1);
    spy.restore();
  });
});

describe("settleRun — forced-abort pair (§8.4 :952-:955; §11.1 :1100)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("a failing put ⇒ rejected promise, ZERO events, disk and cache both rolled back (flag un-advanced), NOTHING quarantined — and the same settle RETRIES and commits once", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    const events: unknown[] = [];
    service.subscribeLaneD("RunResultCommitted", (e) => events.push(e));
    service.subscribeLaneD("CreatureUnlocked", (e) => events.push(e));

    spy.throwNextPutTo("profile");
    await expect(service.settleRun(RESULT)).rejects.toThrow();
    expect(events).toHaveLength(0); // aborted ⇒ NOT emitted (§11.1 "emitted AFTER the transaction commits")
    // Disk unchanged — the guard flag did not advance (§11.2 "rides inside the payload" ⇒ abort rolls it back too):
    const onDisk = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (onDisk.ok)
      expect(onDisk.envelope.payload.lastSettledRunId).toBe(V11_PAYLOAD.lastSettledRunId);
    // Cache rolled back to the last committed snapshot (§8.4 :955):
    expect(service.peekProfile()?.lastSettledRunId).toBe(V11_PAYLOAD.lastSettledRunId);
    expect(await quarantineList()).toHaveLength(0);

    // Retry path: the banked-once-or-zero-times contract (§11.3 :1117) — the SAME
    // result settles now, exactly once.
    const retry = await service.settleRun(RESULT);
    expect(retry.alreadySettled).toBe(false);
    expect(events).toHaveLength(2); // RRC + CreatureUnlocked(thornback) — exactly one round, banked on the retry
    const after = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (after.ok) expect(after.envelope.payload.lastSettledRunId).toBe(555001);
    spy.restore();
  });
});

describe("REV3-01 — a failed write owns ONLY its own job (chained settles never phantom-report)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  const base = V11_PAYLOAD.currency.essenceBalance;

  it("settle B folded while settle A's transaction is OPEN, and A FAILS: B rejects, nothing emits, nothing lands — cache == disk", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    const committed: number[] = [];
    service.subscribeLaneD("RunResultCommitted", (e) => committed.push(e.runId));

    spy.throwNextPutTo("profile");
    // Handlers attach AT CREATION — these forced rejections land within
    // microtasks; a late-attached `expect(...).rejects` leaves them unowned
    // for a tick (the harness leak class: a test that forces a failure owns
    // it immediately, §6 — no unowned rejections in the tail).
    let bOutcome: Promise<unknown> | null = null;
    spy.onNextPutTo("profile", () => {
      // Synchronous injection at A's put attempt — INSIDE A's transaction
      // body, before the request exists. B folds onto A's UNCOMMITTED doc
      // and chains behind A: the exact interleaving the pre-fix code lied
      // about (measured pre-fix: B RESOLVED `{newBalance: 772}` while disk
      // held 742 and zero events — a banked-zero-times settle reported
      // banked; §11.3 violated by the service itself).
      const pB = service.settleRun(
        makeResult({ runSeed: 770002, essenceEarned: 20, unlocksEarned: [] }),
      );
      bOutcome = pB.then(
        () => {
          throw new Error("a chained settle must NOT resolve over a failed base");
        },
        (error: unknown) => error,
      );
    });
    const aError = await service
      .settleRun(makeResult({ runSeed: 770001, essenceEarned: 10, unlocksEarned: [] }))
      .then(
        () => {
          throw new Error("the failed write must reject ITS OWN caller");
        },
        (error: unknown) => error,
      );
    expect(String(aError)).toContain("forced-write-failure(test)");

    expect(bOutcome).not.toBeNull(); // the hook fired — B folded mid-transaction
    // No caller receives a balance/report for a failed write — the chained
    // caller REJECTS (the honest smallest result), never resolving with a
    // claim the disk cannot honour.
    const bError = await bOutcome!;
    expect(String(bError)).toMatch(/skipped|earlier queued/);
    expect(spy.putsTo("profile")).toBe(1); // B's job SKIPPED: no second put ever reached the store
    expect(committed).toEqual([]); // §11.1 :1100 — aborted/failed writes emit NOTHING

    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (!stored.ok) throw new Error("fixture golden must still parse");
    expect(stored.envelope.payload.currency.essenceBalance).toBe(base); // neither settle landed
    expect(stored.envelope.payload.lastSettledRunId).toBe(V11_PAYLOAD.lastSettledRunId);
    // The whole-cache rollback may wipe B's fold ONLY because B was told:
    // cache == disk, and B's re-delivery re-banks (§11.3 zero-times, not twice).
    expect(service.peekProfile()?.currency.essenceBalance).toBe(base);
    spy.restore();
  });

  it("after a failed settle: the next trigger writes, and re-delivering the failed runId banks it — exactly ONE commit event per committed settle (§8.4 :955, §11.3)", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    const committed: number[] = [];
    service.subscribeLaneD("RunResultCommitted", (e) => committed.push(e.runId));

    const runA = makeResult({ runSeed: 780001, essenceEarned: 10, unlocksEarned: [] });
    const runB = makeResult({ runSeed: 780002, essenceEarned: 20, unlocksEarned: [] });

    spy.throwNextPutTo("profile");
    // The failed attempt is owned end-to-end: it rejects its caller.
    await expect(service.settleRun(runA)).rejects.toThrow("forced-write-failure(test)");
    spy.reset();

    // §8.4 `:955` "retries only on a subsequent trigger": the NEXT trigger's
    // job captures the current failure epoch and writes for real…
    const resB = await service.settleRun(runB);
    expect(resB).toMatchObject({ alreadySettled: false });
    if (!("newBalance" in resB)) throw new Error("first bank must not be alreadySettled");
    expect(resB.newBalance).toBe(base + 20);
    // …and A's re-delivery finds the rolled-back cache (its flag never set),
    // so it re-banks exactly once (§11.3 `:1113-:1117` — banked once, never
    // twice, and the failed attempt banked it zero).
    const resA = await service.settleRun(runA);
    expect(resA).toMatchObject({ alreadySettled: false });
    if (!("newBalance" in resA)) throw new Error("re-bank must not be alreadySettled");
    expect(resA.newBalance).toBe(base + 30);

    expect(committed).toEqual([runB.runSeed, runA.runSeed]); // one event per COMMITTED settle; zero for the failure
    const stored = parseEnvelope<ProfileDoc>(
      (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (!stored.ok) throw new Error("committed doc must parse");
    expect(stored.envelope.payload.currency.essenceBalance).toBe(base + 30);
    expect(stored.envelope.payload.lastSettledRunId).toBe(runA.runSeed);
    expect(spy.putsTo("profile")).toBe(2); // the two committed writes — the skip path writes NOTHING
    spy.restore();
  });
});

describe("§8.5 persistence request — first WRITE only", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("a load-only session NEVER asks; the first write asks EXACTLY once; the outcome never gates saving", async () => {
    const calls: number[] = [];
    const storage = {
      persist: () => {
        calls.push(calls.length);
        return Promise.resolve(true);
      },
    };
    Object.defineProperty(globalThis, "navigator", {
      value: { ...(globalThis.navigator ?? {}), storage },
      configurable: true,
      writable: true,
    });
    const service = quietService();
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    await service.load();
    expect(calls).toHaveLength(0); // never at load (:963 "not at boot, and never on a load-only path")
    expect(service.persistenceMode).toBe("unasked");
    await service.settleRun(RESULT);
    expect(calls).toHaveLength(1);
    await service.settleRun(makeResult({ runSeed: 555099 }));
    expect(calls).toHaveLength(1); // once per SESSION — no retry loop (:963)
    expect(service.persistenceMode).toBe("granted");
  });
});
