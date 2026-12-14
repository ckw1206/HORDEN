/**
 * The verifier's judgement (`17` §15.4, D-653): an honest tape is verified from the replay's own
 * figures, and every way of lying about a run, a build or a tape is refused with its reason.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { recordBotTape } from "../../backend/verifier/self-test";
import {
  gearLegal,
  treeAllocationLegal,
  verifySubmission,
  type Claim,
} from "../../backend/verifier/verify";
import { TapeWriter, encodeTapeBlob, type RunTapeHeader } from "@/app/replay";
import { loadRunContent } from "@/app/run/create-run-sim";

const BUILD = "build-a";
let honest: { tapeBase64: string; claim: Claim };

beforeAll(async () => {
  // An idle player dies on its own: a finished, rankable survival run.
  honest = await recordBotTape({ build: BUILD, idle: true, abandon: false, ticks: 30_000 });
}, 120_000);

describe("verifySubmission", () => {
  it("verifies an honest run and reports the replay's own figures", async () => {
    expect(honest.claim.outcome).toBe("failure");
    const out = await verifySubmission(honest.tapeBase64, honest.claim, { build: BUILD });
    expect(out.verdict).toBe("verified");
    expect(out.result).toMatchObject({
      mode: "survival",
      creature_id: "emberling",
      difficulty: "Normal",
      outcome: "failure",
      score: honest.claim.score,
      has_build: false,
    });
  });

  it("ignores a score the client made up", async () => {
    const out = await verifySubmission(
      honest.tapeBase64,
      { ...honest.claim, score: honest.claim.score + 1000 },
      { build: BUILD },
    );
    expect(out).toMatchObject({ verdict: "rejected", reason: "claim-mismatch" });
  });

  it("rejects a claimed hash that the replay does not reach", async () => {
    const claim = { ...honest.claim, final_hash: "0000000000000000" };
    expect(await verifySubmission(honest.tapeBase64, claim, { build: BUILD })).toMatchObject({
      verdict: "rejected",
      reason: "hash-mismatch",
    });
    // The same divergence from another build is stale, not a strike.
    expect(await verifySubmission(honest.tapeBase64, claim, { build: "build-b" })).toMatchObject({
      verdict: "stale",
      reason: "build-mismatch",
    });
  });

  it("rejects a claim about another hero, seed or mode", async () => {
    for (const patch of [{ creature_id: "aquafin" }, { seed: "8" }, { mode: "classic" }]) {
      const out = await verifySubmission(
        honest.tapeBase64,
        { ...honest.claim, ...patch },
        { build: BUILD },
      );
      expect(out).toMatchObject({ verdict: "rejected", reason: "claim-mismatch" });
    }
  });

  it("marks another content version stale", async () => {
    const content = { ...loadRunContent(), contentVersion: "next" };
    const out = await verifySubmission(honest.tapeBase64, honest.claim, {
      build: BUILD,
      content: content as never,
    });
    expect(out).toMatchObject({ verdict: "stale", reason: "content-version" });
  });

  it("rejects garbage and truncated tapes", async () => {
    expect(
      await verifySubmission(Buffer.from("not a tape").toString("base64"), honest.claim, {
        build: BUILD,
      }),
    ).toMatchObject({ verdict: "rejected", reason: "bad-tape" });
    const cut = Buffer.from(honest.tapeBase64, "base64").subarray(0, 200).toString("base64");
    expect((await verifySubmission(cut, honest.claim, { build: BUILD })).verdict).toBe("rejected");
  });

  it("does not rank an abandoned or unfinished run", async () => {
    const abandoned = await recordBotTape({ build: BUILD });
    expect(
      await verifySubmission(abandoned.tapeBase64, abandoned.claim, { build: BUILD }),
    ).toMatchObject({ verdict: "rejected", reason: "not-ranked" });

    const header: RunTapeHeader = {
      formatVersion: 1,
      contentVersion: loadRunContent().contentVersion,
      build: BUILD,
      runSeed: 7,
      mode: "survival",
      difficulty: "Normal",
      creatureId: "emberling",
      reduceMotion: false,
      gear: [],
      nodes: {},
    };
    const w = new TapeWriter();
    w.step(1, { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: 0 });
    const blob = await encodeTapeBlob(header, w.bytes());
    expect(
      await verifySubmission(Buffer.from(blob).toString("base64"), honest.claim, { build: BUILD }),
    ).toMatchObject({ verdict: "rejected", reason: "incomplete" });
  });

  it("gives up on a replay past its deadline", async () => {
    const out = await verifySubmission(honest.tapeBase64, honest.claim, {
      build: BUILD,
      deadlineMs: 0,
      now: () => 1,
    });
    expect(out).toMatchObject({ verdict: "error", reason: "replay-timeout" });
  });
});

describe("build legality", () => {
  it("accepts no gear and no tree", () => {
    expect(treeAllocationLegal("mage", {})).toBe(true);
    expect(gearLegal({ gear: [], nodes: {} } as never, "mage")).toBe(true);
  });

  it("refuses an unknown node, too many points and unreachable ranks", () => {
    expect(treeAllocationLegal("mage", { "no-such-node": 1 })).toBe(false);
    expect(treeAllocationLegal("mage", { "no-such-node": 99 })).toBe(false);
    expect(treeAllocationLegal("no-class", { x: 1 })).toBe(false);
  });

  it("refuses made-up gear", () => {
    const item = (over: Record<string, unknown>) =>
      ({
        gear: [{ baseId: "nope", rarity: "common", affixes: [], upgradeLevel: 0, ...over }],
        nodes: {},
      }) as never;
    expect(gearLegal(item({}), "mage")).toBe(false);
    expect(gearLegal(item({ rarity: "mythic" }), "mage")).toBe(false);
    expect(gearLegal(item({ upgradeLevel: 99 }), "mage")).toBe(false);
  });

  it("lets awakening raise the level cap, and no further (R-23.35)", () => {
    const bow = (over: Record<string, unknown>) =>
      ({
        gear: [
          { baseId: "windthread_longbow", rarity: "common", affixes: [], upgradeLevel: 0, ...over },
        ],
        nodes: {},
      }) as never;
    expect(gearLegal(bow({ upgradeLevel: 10 }), "archer")).toBe(true);
    expect(gearLegal(bow({ upgradeLevel: 11 }), "archer")).toBe(false);
    expect(gearLegal(bow({ upgradeLevel: 14, awakening: 1 }), "archer")).toBe(true);
    expect(gearLegal(bow({ upgradeLevel: 15, awakening: 1 }), "archer")).toBe(false);
    expect(gearLegal(bow({ upgradeLevel: 22, awakening: 3 }), "archer")).toBe(true);
    expect(gearLegal(bow({ upgradeLevel: 10, awakening: 4 }), "archer")).toBe(false);
    expect(gearLegal(bow({ upgradeLevel: 10, awakening: 1.5 }), "archer")).toBe(false);
  });

  it("accepts a full set: every class slot and all three accessories", () => {
    const ids = [
      "windthread_longbow",
      "ranger_leafcap",
      "feathermail_jerkin",
      "fernstride_leggings",
      "wildgrip_gloves",
      "moonbead_earring",
      "emberheart_pendant",
    ];
    const gear = ids.map((baseId) => ({ baseId, rarity: "common", affixes: [], upgradeLevel: 0 }));
    expect(gearLegal({ gear, nodes: {} } as never, "archer")).toBe(true);
    expect(gearLegal({ gear: [...gear, gear[0]], nodes: {} } as never, "archer")).toBe(false);
  });
});
