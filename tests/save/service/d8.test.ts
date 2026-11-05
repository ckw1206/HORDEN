/**
 * D8 per-record behaviour (§6.10 `:803-:816`, §9.6 `:1049-:1056`, §7.1 step 9):
 * one poisoned `characters[id]` NEVER reaches the profile — proven by
 * byte-identity of the profile record across the failing read — while its
 * siblings read untouched; missing → default READ, no write (§6.8);
 * both-slots-bad → quarantine copies land BEFORE the default is written
 * (§9.6 `:1054` order law); newer-version record → quarantined copy then the
 * record is DROPPED ("drop that character's record only", `:809-:810`) and
 * reads default. The profile document is not written, reparsed-as-changed,
 * or reordered on any of these paths.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { defaultCharacter } from "@/services/save/defaults";
import { parseEnvelope } from "@/services/save/envelope";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, quarantineList, readRaw, readRecord } from "@/services/save/storage";
import type { CharacterDoc } from "@/services/save/types";
import {
  envelopeText,
  freshIndexedDb,
  goldenText,
  installTxSpy,
  installWriteSpy,
  plant,
} from "./env";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

const GOOD_CHAR: CharacterDoc = {
  bestRunScore: 1500,
  bestSurvivalTimeS: 610.5,
  runsCompleted: 9,
  tier: 2,
};

describe("S6.10 — one poisoned character record, scoped to itself", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("garbage characters[aquafin] with a good characters[emberling]: sibling reads, profile bytes identical, poison quarantined, default written AFTER the copies", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    await plant("characters", "emberling", envelopeText(GOOD_CHAR));
    const poison = "poison-not-json{{{";
    await plant("characters", "aquafin", poison);
    const profileBytesBefore = await readRaw("profile", SAVE_LOCAL_KEY);

    const service = quietService();
    await service.load();
    const sib = await service.getCharacter("emberling");
    expect(sib.load.class).toBe("loaded");
    expect(sib.doc).toEqual(GOOD_CHAR);

    const spy = installWriteSpy();
    try {
      const poisoned = await service.getCharacter("aquafin");
      expect(poisoned.load.class).toBe("F6-fresh"); // no backup slot ⇒ both-slots-bad equivalent (escalated silence, save-service header)
      expect(poisoned.doc).toEqual(defaultCharacter());
      // §9.6 :1054 order: quarantine copy FIRST, then the default write:
      const seq = spy.order();
      expect(seq.lastIndexOf("add:quarantine")).toBeLessThan(seq.indexOf("put:characters"));
      expect(spy.putsTo("characters")).toBe(1);
      const q = await quarantineList();
      expect(q).toHaveLength(1);
      expect(q[0]?.entry.record).toBe(poison);
      // S6.10 scope law — the profile bytes are IDENTICAL across the failing read:
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toStrictEqual(profileBytesBefore);
      // Sibling on disk still its own good record:
      const still = await readRecord("characters", "emberling");
      expect(typeof still).toBe("string"); // present, untouched (deep-checked below)
      const parsed = parseEnvelope<CharacterDoc>(still as string);
      if (parsed.ok) expect(parsed.envelope.payload).toEqual(GOOD_CHAR);
    } finally {
      spy.restore();
    }
  });

  it("MISSING character → defaultCharacter() read, NOTHING written, NOTHING quarantined (§6.8 defaults are read, never written; §7.3 :858 scope note)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().getCharacter("thornback");
      expect(load.class).toBe("F1-fresh");
      expect(doc).toEqual(defaultCharacter());
      expect(spy.putsTo("characters")).toBe(0); // VACUITY TARGET (D8-default): a write-on-read path puts here
      expect(spy.putsTo("characters_backup")).toBe(0);
      expect(await quarantineList()).toHaveLength(0);
    } finally {
      spy.restore();
    }
  });

  it("newer-version character record → quarantined copy, record DROPPED, reads default — profile untouched (§6.10 :809-:810)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const newer = envelopeText(GOOD_CHAR, { saveVersion: "9.9" });
    await plant("characters", "emberling", newer);
    const profileBytes = await readRaw("profile", SAVE_LOCAL_KEY);
    const service = quietService();
    await service.load();
    const { load, doc } = await service.getCharacter("emberling");
    expect(load.class).toBe("F4-refused");
    expect(doc).toEqual(defaultCharacter());
    expect(await readRecord("characters", "emberling")).toBeUndefined(); // dropped — the QUARANTINE holds the bytes now
    const q = await quarantineList();
    expect(q[0]?.entry.reason).toBe("newer_than_build");
    expect(q[0]?.entry.record).toBe(newer);
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toStrictEqual(profileBytes);
  });

  it("repairable character payload → repaired read + write-back of THAT entry only, backup rotated, profile store never put", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const corrupt: Record<string, unknown> = { ...GOOD_CHAR, tier: "2" }; // string where the §5.1 int lives
    await plant("characters", "emberling", envelopeText(corrupt));
    const service = quietService();
    await service.load();
    const spy = installWriteSpy();
    try {
      const { doc, load } = await service.getCharacter("emberling");
      expect(load.class).toBe("repaired");
      expect(load.writeBack).toBe(true);
      expect(doc.tier).toBe(defaultCharacter().tier); // validator's documented repair
      expect(spy.putsTo("characters")).toBe(1);
      expect(spy.putsTo("profile")).toBe(0); // step 9 :842 — write-back is per-entry, "never for the whole store" (and never the profile)
      const stored = parseEnvelope<CharacterDoc>(
        (await readRecord("characters", "emberling")) as string,
      );
      if (stored.ok) expect(stored.envelope.payload.tier).toBe(defaultCharacter().tier);
    } finally {
      spy.restore();
    }
  });

  it("§8.4 :952 on `characters` — two CONCURRENT recovery writes overlap NEVER at the database (REV5-01 signal)", async () => {
    // The §8.4 serial-mutex law ("within characters, the queue serialises
    // per store, not per key") had ZERO signal on this store: with
    // serializeOnTail bypassed for every non-trigger write the whole suite
    // stayed green (Review 5, three independent bypass experiments). This
    // test forces the overlap to be REACHABLE — two repairable character
    // records read in one synchronous burst, each chain one readonly hop
    // from its rotation write, so in an un-routed world the two readwrite
    // transactions open before either settles. The tail is what prevents it.
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const corruptA: Record<string, unknown> = { ...GOOD_CHAR, tier: "2" }; // the d8-pinned repair shape
    const corruptB: Record<string, unknown> = { ...GOOD_CHAR, runsCompleted: 9, tier: "2" };
    await plant("characters", "emberling", envelopeText(corruptA));
    await plant("characters", "thornback", envelopeText(corruptB));
    const service = quietService();
    await service.load();

    const writeSpy = installWriteSpy();
    const txSpy = installTxSpy(); // counts READWRITE opens only (env.ts)
    try {
      const [a, b] = await Promise.all([
        service.getCharacter("emberling"),
        service.getCharacter("thornback"),
      ]);
      // CONTROLS first (AGENTS §6 — the overlap assertion below is only
      // evidence if two independent rotation writes ACTUALLY happened;
      // with one write, max 1 would be vacuous):
      expect(a.load.class).toBe("repaired");
      expect(b.load.class).toBe("repaired");
      expect(writeSpy.putsTo("characters")).toBe(2); // two write attempts
      expect(txSpy.commits("characters")).toBe(2); // … two transactions COMMITTED — both really opened
      // THE LAW (§8.4 :952): at no point were two characters transactions open.
      expect(txSpy.maxConcurrent("characters")).toBe(1);
    } finally {
      writeSpy.restore();
      txSpy.restore();
    }
  });
});
