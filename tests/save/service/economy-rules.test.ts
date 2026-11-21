/**
 * Save-side economy rules named in their titles, asserted at the store: what
 * `settleRun`/`allocateTreeNode` leave in the persisted envelope and how many profile
 * puts they cost. Covers R-15.4, R-15.7, R-15.10, R-15.11 and R-18.8.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { parseEnvelope } from "@/services/save/envelope";
import type { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import {
  V14_PAYLOAD,
  drainWriteQueue,
  freshIndexedDb,
  goldenText,
  installWriteSpy,
  makeResult,
  plant,
  quietService,
} from "./env";

async function seeded(): Promise<SaveService> {
  await plant("profile", SAVE_LOCAL_KEY, goldenText());
  const service = quietService();
  await service.load();
  return service;
}

async function stored(): Promise<ProfileDoc> {
  const text = (await readRecord("profile", SAVE_LOCAL_KEY)) as string;
  const parsed = parseEnvelope<ProfileDoc>(text);
  if (!parsed.ok) throw new Error("stored profile did not parse");
  return parsed.envelope.payload;
}

const START = V14_PAYLOAD.currency.essenceBalance;
/** A first-tier node next to the archer's start node; its first point costs `TREE_COST_BASE` (R-22.14). */
const TREE_NODE = "archer_quickdraw_t1";
/** R-22.14's price of a class's first point, as a literal. */
const FIRST_POINT_PRICE = 30;

describe("R-15.4 run reward: the whole earned total is added to the balance and persisted once", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-15.4: essenceEarned (kill + run + regionClear sources) lands as one addition, in one profile put", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    const result = makeResult({
      runSeed: 777001,
      outcome: "victory",
      essenceEarned: 237,
      essenceBySource: {
        kill: 97,
        elite: 0,
        boss: 0,
        regionClear: 40,
        skip: 0,
        xpCap: 0,
        runComplete: 100,
        survivalScore: 0,
        roundEvent: 0,
      },
    });
    const settled = await service.settleRun(result);
    await drainWriteQueue();

    expect(settled).toMatchObject({
      alreadySettled: false,
      essenceAdded: 237,
      newBalance: START + 237,
    });
    expect((await stored()).currency.essenceBalance).toBe(START + 237);
    expect(spy.putsTo("profile")).toBe(1);
    spy.restore();
  });

  it("R-15.4: a zero-reward run still settles exactly once and leaves the balance unchanged", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    await service.settleRun(makeResult({ runSeed: 777002, essenceEarned: 0 }));
    await drainWriteQueue();
    expect((await stored()).currency.essenceBalance).toBe(START);
    expect(spy.putsTo("profile")).toBe(1);
    spy.restore();
  });
});

describe("R-15.10 currency is never lost", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it.each(["failure", "abandoned"] as const)(
    "R-15.10: a %s run's banked Essence is credited in full and persisted",
    async (outcome) => {
      const service = await seeded();
      const settled = await service.settleRun(
        makeResult({ runSeed: 778001, outcome, essenceEarned: 63 }),
      );
      expect(settled).toMatchObject({ alreadySettled: false, essenceAdded: 63 });
      const doc = await stored();
      expect(doc.currency.essenceBalance).toBe(START + 63);
      expect(doc.lastSettledRunId).toBe(778001);
    },
  );

  it("R-15.10: successive runs accumulate; a later run never reduces what an earlier one banked", async () => {
    const service = await seeded();
    await service.settleRun(makeResult({ runSeed: 778101, outcome: "failure", essenceEarned: 10 }));
    await service.settleRun(
      makeResult({ runSeed: 778102, outcome: "abandoned", essenceEarned: 0 }),
    );
    await service.settleRun(makeResult({ runSeed: 778103, outcome: "failure", essenceEarned: 5 }));
    expect((await stored()).currency.essenceBalance).toBe(START + 15);
  });
});

describe("R-15.7 unlocks are one-way booleans", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-15.7: a settle unlocks a creature; later settles that earn nothing never revoke it; the starter always remains", async () => {
    const service = await seeded();
    expect(V14_PAYLOAD.unlocks.ownedCreatureIds).not.toContain("thornback");

    await service.settleRun(
      makeResult({ runSeed: 779001, outcome: "victory", unlocksEarned: ["thornback"] }),
    );
    expect((await stored()).unlocks.ownedCreatureIds).toStrictEqual([
      "aquafin",
      "emberling",
      "thornback",
    ]);

    await service.settleRun(makeResult({ runSeed: 779002, outcome: "failure", unlocksEarned: [] }));
    const owned = (await stored()).unlocks.ownedCreatureIds;
    expect(owned).toContain("thornback");
    expect(owned).toContain("aquafin");
    expect(owned).toContain("emberling");
  });

  it("R-15.7: a tree point bought with Essence never changes the owned-creature set", async () => {
    const service = await seeded();
    const result = await service.allocateTreeNode("archer", TREE_NODE);
    expect(result.ok).toBe(true);
    expect((await stored()).unlocks.ownedCreatureIds).toStrictEqual([
      ...V14_PAYLOAD.unlocks.ownedCreatureIds,
    ]);
  });
});

describe("R-15.11 no pay-to-win: Essence is earned in-run, nothing is required to be bought", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-15.11: a brand-new profile owns the starter at zero balance and has bought nothing", async () => {
    const service = quietService();
    const loaded = await service.load();
    const doc = loaded.doc;
    expect(doc.currency.essenceBalance).toBe(0);
    expect(doc.unlocks.ownedCreatureIds).toStrictEqual(["emberling"]);
    for (const tree of Object.values(doc.skillTrees.byClass)) expect(tree.essenceSpent).toBe(0);
  });

  it("R-15.11: the only way the balance rises is a settled run; a tree point only ever lowers it", async () => {
    const service = quietService();
    await service.load();

    const refused = await service.allocateTreeNode("archer", TREE_NODE);
    expect(refused).toEqual({ ok: false, reason: "INSUFFICIENT_ESSENCE" });
    expect((await service.loadProfile())?.currency.essenceBalance).toBe(0);

    const price = FIRST_POINT_PRICE;
    await service.settleRun(makeResult({ runSeed: 780001, essenceEarned: price + 7 }));
    expect((await service.loadProfile())?.currency.essenceBalance).toBe(price + 7);

    const bought = await service.allocateTreeNode("archer", TREE_NODE);
    expect(bought.ok).toBe(true);
    expect((await service.loadProfile())?.currency.essenceBalance).toBe(7);
  });
});

describe("R-18.8 single save write per discrete event", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-18.8: load of a clean profile writes nothing; each settle and each tree point is exactly one profile put; an idle service writes nothing more", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    const spy = installWriteSpy();
    await service.load();
    await drainWriteQueue();
    expect(spy.putsTo("profile")).toBe(0);

    await service.settleRun(makeResult({ runSeed: 781001, essenceEarned: 300 }));
    expect(spy.putsTo("profile")).toBe(1);

    expect((await service.allocateTreeNode("archer", TREE_NODE)).ok).toBe(true);
    expect(spy.putsTo("profile")).toBe(2);

    expect((await service.allocateTreeNode("archer", TREE_NODE)).ok).toBe(true);
    expect(spy.putsTo("profile")).toBe(3);

    await drainWriteQueue(10);
    expect(spy.putsTo("profile")).toBe(3);
    spy.restore();
  });

  it("R-18.8: a refused tree point and a re-delivered settle cost zero writes", async () => {
    const service = quietService(); // fresh profile: balance 0, so one Essence cannot buy anything
    await service.load();
    const spy = installWriteSpy();
    const run = makeResult({ runSeed: 781101, essenceEarned: 1 });
    await service.settleRun(run);
    expect(spy.putsTo("profile")).toBe(1);

    expect((await service.settleRun(run)).alreadySettled).toBe(true);
    expect((await service.allocateTreeNode("archer", TREE_NODE)).ok).toBe(false);
    await drainWriteQueue(10);
    expect(spy.putsTo("profile")).toBe(1);
    spy.restore();
  });
});
