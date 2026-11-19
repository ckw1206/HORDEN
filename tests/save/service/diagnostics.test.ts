/**
 * §7.5 diagnostics + §7.4 F3's "Logged with the field path" (`12-save.md`)
 * — what the LOG PORT actually receives out of `SaveService`, asserted in BOTH
 * directions (AGENTS §6): a repair must name itself, and a clean load must
 * stay silent.
 *
 * This file pins the §7.3/§7.5 rule for repairs, not only refusals. A port
 * that heard only F4 (`save-service.ts`), F5 and the write-failure paths
 * would leave the repairs themselves, the F2 detection and the F6
 * escalation silent: an operator reading the port could not distinguish a
 * load that rewrote a dozen fields from a clean one, nor a corrupt primary
 * recovered from a backup from a load that never faltered.
 * `LoadOutcome.repairs` carries the paths to the CALLER, so the diagnostics
 * channel must carry them too — the split §7.5 forbids.
 *
 * Every arm pairs a presence assertion with its absence control, because a
 * logger that always fires passes a presence test for free (§6's
 * both-directions rule; the F1 arm below is the noise control).
 *
 * DISCRIMINATION (§6), four source-level breaks:
 *   • `logRepairs` body emptied           → 5 RED (every presence arm), the
 *     absence controls GREEN — the lines are load-bearing, not decoration.
 *   • `logRepairs`'s empty-list guard out → 2 RED, and exactly the ABSENCE
 *     arms (clean profile load, clean settings load) — the controls really do
 *     police noise, which is the half a presence test cannot see.
 *   • the two refusal `this.log` lines out → 3 RED (the F2 arm and both F6
 *     arms), every F3 arm GREEN — the refusal half stands on its own.
 *   • the reject arm back to `new Error` → 1 RED (the typed arm), the
 *     message-prose half still GREEN, proving the test keys on the `kind`
 *     discriminant and not on the surviving message text.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { defaultCharacter, defaultSettings } from "@/services/save/defaults";
import {
  SaveInputRejectedError,
  SaveService,
  type LoadOutcome,
  type SaveInputRejectionKind,
} from "@/services/save/save-service";
import { SAVE_LOCAL_KEY } from "@/services/save/storage";
import type { SettingsDoc } from "@/services/save/types";
import { V14_PAYLOAD, envelopeText, freshIndexedDb, goldenText, plant } from "./env";

type Entry = Record<string, unknown>;
interface RepairLine {
  path: string;
  action: string;
}

function capturing(): { entries: Entry[]; service: SaveService } {
  const entries: Entry[] = [];
  return { entries, service: new SaveService({ log: (e) => entries.push(e as Entry) }) };
}

function fLines(entries: readonly Entry[], fClass: string): Entry[] {
  return entries.filter((e) => e["fClass"] === fClass);
}

/** `repairs` exists only on the arms that carry one — read it without
 * pretending the union is wider than it is (`save-service.ts`). */
function repairsOf(load: LoadOutcome): readonly RepairLine[] {
  return (load as { readonly repairs?: readonly RepairLine[] }).repairs ?? [];
}

function repairPaths(line: Entry | undefined): string[] {
  return ((line?.["repairs"] ?? []) as readonly RepairLine[]).map((r) => r.path);
}

const UNPARSEABLE = "this is not an envelope at all";

describe("§7.5 / §7.4 — an applied F3 repair names its field paths — BOTH directions", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("profile: a repaired load logs ONE F3 line carrying every repair path", async () => {
    // `currency` is a NUMBER here: not a record, so the §7.4
    // wrong-type-arm restores D1's default — a real per-field repair with a
    // real path, not a migration.
    await plant("profile", SAVE_LOCAL_KEY, envelopeText({ ...V14_PAYLOAD, currency: 42 }));
    const { entries, service } = capturing();
    const { load } = await service.load();
    expect(load.class).toBe("repaired"); // control: the repair DID happen
    expect(repairsOf(load).map((r) => r.path)).toContain("currency");

    const f3 = fLines(entries, "F3");
    expect(f3).toHaveLength(1);
    expect(f3[0]).toMatchObject({ where: "loadProfile", fClass: "F3", via: "primary" });
    expect(repairPaths(f3[0])).toContain("currency");
  });

  it("profile: a clean load logs NO F3 line (§7.5's silence half — 'a v-current load runs zero steps')", async () => {
    // THE OTHER DIRECTION. Without it, a logger that emitted an F3 line on
    // every load — including the clean ones §6.8 declares silent — would pass
    // the arm above. `goldenText()` is the v-current fixture, so a correct
    // load repairs nothing and must log nothing.
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const { entries, service } = capturing();
    const { load } = await service.load();
    expect(load.class).toBe("loaded"); // control: the load ran, it did not skip
    expect(repairsOf(load)).toStrictEqual([]);
    expect(fLines(entries, "F3")).toStrictEqual([]);
  });

  it("profile via backup: the recovered-repaired arm attributes the repair to the backup slot", async () => {
    await plant("profile", SAVE_LOCAL_KEY, UNPARSEABLE);
    await plant("profile_backup", SAVE_LOCAL_KEY, envelopeText({ ...V14_PAYLOAD, unlocks: 7 }));
    const { entries, service } = capturing();
    const { load } = await service.load();
    expect(load.class).toBe("recovered-repaired");
    const f3 = fLines(entries, "F3");
    expect(f3).toHaveLength(1);
    expect(f3[0]).toMatchObject({ where: "loadProfile", via: "profile_backup" });
    expect(repairPaths(f3[0])).toContain("unlocks");
  });

  it("settings: a repaired loadSettings logs F3 with the settings paths; a clean one logs nothing", async () => {
    await plant(
      "settings",
      SAVE_LOCAL_KEY,
      envelopeText({
        camSensitivity: 99,
        difficulty: "nightmare",
        reduceMotion: "yes",
        locale: "en-US",
        highContrastHud: false,
        masterVolume: 0.8,
        musicVolume: 0.6,
        sfxVolume: 0.8,
        audioMuted: false,
        shakeIntensity: 1,
        bloom: true,
        damageNumbers: true,
        cameraDistance: 1,
      }),
    );
    const { entries, service } = capturing();
    const { load } = await service.loadSettings();
    expect(load.class).toBe("repaired");
    const f3 = fLines(entries, "F3");
    expect(f3).toHaveLength(1);
    expect(f3[0]).toMatchObject({ where: "loadSettings", via: "primary" });
    expect(repairPaths(f3[0]).sort()).toStrictEqual([
      "settings.camSensitivity",
      "settings.difficulty",
      "settings.reduceMotion",
    ]);

    // …and the same service reading a CLEAN settings record stays quiet.
    const clean = capturing();
    await clean.service.loadSettings(); // absent record → F1 default, nothing repaired
    expect(clean.entries.filter((e) => e["where"] === "loadSettings")).toStrictEqual([]);
  });

  it("character: a repaired getCharacter logs F3 with the id and the field path; a clean one stays quiet", async () => {
    await plant(
      "characters",
      "emberling",
      envelopeText({ ...defaultCharacter(), bestRunScore: -5 }),
    );
    const { entries, service } = capturing();
    const { load } = await service.getCharacter("emberling");
    expect(load.class).toBe("repaired");
    const f3 = fLines(entries, "F3");
    expect(f3).toHaveLength(1);
    expect(f3[0]).toMatchObject({ where: "getCharacter", id: "emberling", via: "primary" });
    expect(repairPaths(f3[0])).toStrictEqual(["character.bestRunScore"]);

    const clean = capturing();
    const second = await clean.service.getCharacter("emberling"); // now repaired on disk
    expect(second.load.class).toBe("loaded");
    expect(fLines(clean.entries, "F3")).toStrictEqual([]);
  });
});

describe("§7.3 symmetry — F2 and F6 name themselves the way F4/F5 already did", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("F2 with a GOOD backup: the F2 line fires on the detection, and no F6 line is invented", async () => {
    await plant("profile", SAVE_LOCAL_KEY, UNPARSEABLE);
    await plant("profile_backup", SAVE_LOCAL_KEY, goldenText());
    const { entries, service } = capturing();
    const { load } = await service.load();
    expect(load.class).toBe("recovered"); // control: recovery happened
    const f2 = fLines(entries, "F2");
    expect(f2).toHaveLength(1);
    expect(f2[0]).toMatchObject({ where: "loadProfile", fClass: "F2" });
    const f2Line = f2[0] as Entry; // length asserted above
    expect(typeof f2Line["detail"]).toBe("string");
    expect((f2Line["detail"] as string).length).toBeGreaterThan(0);
    expect(fLines(entries, "F6")).toStrictEqual([]); // it did NOT escalate
  });

  it("F6 (both slots bad): F2 names the primary AND F6 names the escalation", async () => {
    await plant("profile", SAVE_LOCAL_KEY, UNPARSEABLE);
    await plant("profile_backup", SAVE_LOCAL_KEY, envelopeText("not a profile payload"));
    const { entries, service } = capturing();
    const { load } = await service.load();
    expect(load.class).toBe("F6-fresh");
    expect(fLines(entries, "F2")).toHaveLength(1);
    const f6 = fLines(entries, "F6");
    expect(f6).toHaveLength(1);
    const f6Line = f6[0] as Entry; // length asserted above
    expect(f6Line).toMatchObject({ where: "loadProfile", fClass: "F6" });
    expect(f6Line["detail"]).toMatch(/both slots bad/);
  });

  it("F6 (no backup slot at all): the detail says so, rather than claiming two bad reads", async () => {
    await plant("profile", SAVE_LOCAL_KEY, UNPARSEABLE);
    const { entries, service } = capturing();
    const { load } = await service.load();
    expect(load.class).toBe("F6-fresh");
    expect((fLines(entries, "F6")[0] as Entry)["detail"]).toMatch(/no backup slot/);
  });

  it("control (noise, the other direction): a first launch logs NO F-class line at all", async () => {
    // Empty store → F1. §7.5's first sentence is also a prohibition: "On first
    // launch: nothing". A build that logged F1/F2/F6 noise on every new
    // install would make the lines above worthless.
    const { entries, service } = capturing();
    const { load } = await service.load();
    expect(load.class).toBe("F1-fresh");
    expect(entries.filter((e) => typeof e["fClass"] === "string")).toStrictEqual([]);
  });
});

describe("the settings and character readers name their REFUSALS too (§7.5 symmetry)", () => {
  // WHY: §7.5's rule (`12-save.md`) covers every load outcome, in the doc's
  // own words — "Diagnostics go to the console/log, with the field path, the
  // class, and the outcome" — so the settings and character readers name
  // their refusals as the PROFILE reader does (F4, F5, F2, F6).
  // Without that, the reader that resets a player's controls, and the
  // per-character reader, would refuse in total silence: an operator searching
  // the port for "loadSettings" or "getCharacter" would find the write
  // failures and nothing about the refusal that caused them. Same shape as the profile lines (`where` + `fClass` +
  // `detail`, plus `id` where the record is per-key), so ONE filter finds a
  // refusal in any store. Every arm keeps its absence control, and each class
  // is asserted not to fire on the neighbouring arm.
  //
  // DISCRIMINATION (§6), five source-level breaks:
  //   • settings F4+F5 lines out          → 2 RED, the settings F4/F5 arms
  //   • settings F2+F6 lines out          → 2 RED, the settings recovery arms
  //   • all four D8 lines out             → 2 RED, the two character arms
  //     (in every case the neighbouring classes stayed GREEN — each class
  //     stands on its own line, none of it is one blanket log)
  //   • F2 hoisted to fire on every FAILED settings read → 4 RED: the strict
  //     `toStrictEqual` line-sets catch the extra F2 on F4/F5/F6
  //   • an F-class line pushed into the CLEAN ok-arm of each reader → 2 RED
  //     (settings control) and 1 RED (the character control), proving the
  //     absence controls are live in both readers, not decoration.
  beforeEach(() => {
    freshIndexedDb();
  });

  function fClasses(entries: readonly Entry[]): string[] {
    return entries
      .filter((e) => typeof e["fClass"] === "string")
      .map((e) => `${e["where"]}:${e["fClass"]}`);
  }

  it("settings F4 — a newer-than-build settings record refuses, and says so once", async () => {
    await plant(
      "settings",
      SAVE_LOCAL_KEY,
      envelopeText(
        {
          camSensitivity: 1,
          difficulty: "normal",
          reduceMotion: false,
          locale: "en-US",
          highContrastHud: false,
          masterVolume: 0.8,
          musicVolume: 0.6,
          sfxVolume: 0.8,
          audioMuted: false,
          shakeIntensity: 1,
          bloom: true,
          damageNumbers: true,
          cameraDistance: 1,
        },
        {
          saveVersion: "9.9",
        },
      ),
    );
    const { entries, service } = capturing();
    const { load } = await service.loadSettings();
    expect(load.class).toBe("F4-refused"); // control: the refusal really happened
    expect(fClasses(entries)).toStrictEqual(["loadSettings:F4"]); // and ONLY F4
  });

  it("settings F5 — a record the chain cannot bridge refuses with an F5 line", async () => {
    await plant(
      "settings",
      SAVE_LOCAL_KEY,
      envelopeText(
        {
          camSensitivity: 1,
          difficulty: "normal",
          reduceMotion: false,
          locale: "en-US",
          highContrastHud: false,
          masterVolume: 0.8,
          musicVolume: 0.6,
          sfxVolume: 0.8,
          audioMuted: false,
          shakeIntensity: 1,
          bloom: true,
          damageNumbers: true,
          cameraDistance: 1,
        },
        {
          saveVersion: "0.9",
        },
      ),
    );
    const { entries, service } = capturing();
    const { load } = await service.loadSettings();
    expect(load.class).toBe("F5-refused");
    expect(fClasses(entries)).toStrictEqual(["loadSettings:F5"]);
  });

  it("settings F2 with a GOOD backup — the F2 line fires on the primary, no F6 is invented", async () => {
    await plant("settings", SAVE_LOCAL_KEY, UNPARSEABLE);
    await plant(
      "settings_backup",
      SAVE_LOCAL_KEY,
      envelopeText({
        camSensitivity: 2,
        difficulty: "hard",
        reduceMotion: true,
        locale: "en-US",
        highContrastHud: false,
        masterVolume: 0.8,
        musicVolume: 0.6,
        sfxVolume: 0.8,
        audioMuted: false,
        shakeIntensity: 1,
        bloom: true,
        damageNumbers: true,
        cameraDistance: 1,
      }),
    );
    const { entries, service } = capturing();
    const { load } = await service.loadSettings();
    expect(load.class).toBe("recovered");
    expect(fClasses(entries)).toStrictEqual(["loadSettings:F2"]);
  });

  it("settings F6 — both slots bad names the escalation; no backup slot says so instead", async () => {
    await plant("settings", SAVE_LOCAL_KEY, UNPARSEABLE);
    await plant("settings_backup", SAVE_LOCAL_KEY, envelopeText("not a settings payload"));
    const both = capturing();
    const bothLoad = await both.service.loadSettings();
    expect(bothLoad.load.class).toBe("F6-fresh");
    expect(fClasses(both.entries)).toStrictEqual(["loadSettings:F2", "loadSettings:F6"]);
    const f6 = both.entries.filter((e) => e["fClass"] === "F6")[0] as Entry;
    expect(f6["detail"]).toMatch(/both slots bad/);

    freshIndexedDb();
    await plant("settings", SAVE_LOCAL_KEY, UNPARSEABLE);
    const single = capturing();
    const singleLoad = await single.service.loadSettings();
    expect(singleLoad.load.class).toBe("F6-fresh");
    const f6Single = single.entries.filter((e) => e["fClass"] === "F6")[0] as Entry;
    expect(f6Single["detail"]).toMatch(/no backup slot/);
  });

  it("control — a legal settings record and an absent one log no F-class line at all", async () => {
    await plant(
      "settings",
      SAVE_LOCAL_KEY,
      envelopeText({
        camSensitivity: 1,
        difficulty: "normal",
        reduceMotion: false,
        locale: "en-US",
        highContrastHud: false,
        masterVolume: 0.8,
        musicVolume: 0.6,
        sfxVolume: 0.8,
        audioMuted: false,
        shakeIntensity: 1,
        bloom: true,
        damageNumbers: true,
        cameraDistance: 1,
      }),
    );
    const clean = capturing();
    const loaded = await clean.service.loadSettings();
    expect(loaded.load.class).toBe("loaded");
    expect(fClasses(clean.entries)).toStrictEqual([]);

    freshIndexedDb();
    const absent = capturing();
    const first = await absent.service.loadSettings();
    expect(first.load.class).toBe("F1-fresh");
    expect(fClasses(absent.entries)).toStrictEqual([]);
  });

  it("character F4/F5 — a per-record refusal names the class AND the id (§5.1: nowhere else)", async () => {
    await plant(
      "characters",
      "emberling",
      envelopeText(defaultCharacter(), { saveVersion: "9.9" }),
    );
    const newer = capturing();
    const newerLoad = await newer.service.getCharacter("emberling");
    expect(newerLoad.load.class).toBe("F4-refused");
    const f4 = newer.entries.filter((e) => e["fClass"] === "F4")[0] as Entry;
    expect(f4).toMatchObject({ where: "getCharacter", id: "emberling" });
    expect(fClasses(newer.entries)).toStrictEqual(["getCharacter:F4"]);

    freshIndexedDb();
    await plant("characters", "aquafin", envelopeText(defaultCharacter(), { saveVersion: "0.9" }));
    const gap = capturing();
    const gapLoad = await gap.service.getCharacter("aquafin");
    expect(gapLoad.load.class).toBe("F5-refused");
    expect(fClasses(gap.entries)).toStrictEqual(["getCharacter:F5"]);
    expect((gap.entries.filter((e) => e["fClass"] === "F5")[0] as Entry)["id"]).toBe("aquafin");
  });

  it("character F2/F6 — recovery names F2 alone; both-slots-bad names F2 AND F6 with the id", async () => {
    await plant("characters", "thornback", UNPARSEABLE);
    await plant("characters_backup", "thornback", envelopeText(defaultCharacter()));
    const recovered = capturing();
    const recLoad = await recovered.service.getCharacter("thornback");
    expect(recLoad.load.class).toBe("recovered");
    expect(fClasses(recovered.entries)).toStrictEqual(["getCharacter:F2"]);

    freshIndexedDb();
    await plant("characters", "thornback", UNPARSEABLE);
    await plant("characters_backup", "thornback", envelopeText("not a character payload"));
    const both = capturing();
    const bothLoad = await both.service.getCharacter("thornback");
    expect(bothLoad.load.class).toBe("F6-fresh");
    expect(fClasses(both.entries)).toStrictEqual(["getCharacter:F2", "getCharacter:F6"]);
    const f6 = both.entries.filter((e) => e["fClass"] === "F6")[0] as Entry;
    expect(f6["id"]).toBe("thornback");
    expect(f6["detail"]).toMatch(/both slots bad/);
  });

  it("control — a clean character read logs no F-class line, repaired or not (§7.4's F3 line aside)", async () => {
    await plant("characters", "emberling", envelopeText(defaultCharacter()));
    const { entries, service } = capturing();
    const { load } = await service.getCharacter("emberling");
    expect(load.class).toBe("loaded");
    expect(fClasses(entries)).toStrictEqual([]);

    freshIndexedDb();
    const absent = capturing();
    const missing = await absent.service.getCharacter("nobody");
    expect(missing.load.class).toBe("F1-fresh");
    expect(fClasses(absent.entries)).toStrictEqual([]);
  });
});

describe("§7.4 — saveSettings: the repaired input is logged, the rejection is typed", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("a clamped input is repaired into the record AND names itself on the port", async () => {
    const { entries, service } = capturing();
    await service.loadSettings(); // a write needs a load that read the record (§7.3)
    service.saveSettings({ ...defaultSettings(), camSensitivity: 99 } as SettingsDoc);
    await service.flushSettings();
    const f3 = fLines(entries, "F3");
    expect(f3).toHaveLength(1);
    expect(f3[0]).toMatchObject({ where: "saveSettings", via: "primary" });
    expect(repairPaths(f3[0])).toStrictEqual(["settings.camSensitivity"]);
    expect((service.peekSettings() as SettingsDoc).camSensitivity).toBe(5); // clamped, not echoed
  });

  it("control: a legal settings document logs no F3 line", async () => {
    const { entries, service } = capturing();
    await service.loadSettings(); // a write needs a load that read the record (§7.3)
    service.saveSettings({ ...defaultSettings(), reduceMotion: true });
    await service.flushSettings();
    expect(fLines(entries, "F3")).toStrictEqual([]);
    expect(entries.filter((e) => e["where"] === "saveSettings")).toStrictEqual([]);
  });

  it("the rejection is a SaveInputRejectedError with a kind, not prose to substring-match", async () => {
    const { service } = capturing();
    const rejection = await service
      .saveSettings(null as unknown as SettingsDoc)
      .then(() => null)
      .catch((error: unknown) => error);
    expect(rejection).toBeInstanceOf(SaveInputRejectedError); // the typed arm
    const typed = rejection as SaveInputRejectedError;
    const kind: SaveInputRejectionKind = typed.kind; // the discriminant is typed, not a string
    expect(kind).toBe("not-a-settings-record");
    // The validator's own words survive on `.reason` (they cite the doc line),
    // and `message` keeps its previous text so nothing downstream breaks.
    expect(typed.reason).toMatch(/12-save\.md §7\.4/);
    expect(typed.message).toMatch(/^saveSettings: input rejected \(/);
  });

  it("control: a structurally valid input does NOT reject (the rule rejects only material)", async () => {
    const { service } = capturing();
    await service.loadSettings(); // a write needs a load that read the record (§7.3)
    await service.saveSettings(defaultSettings());
    await service.flushSettings();
    expect(service.peekSettings()).toEqual(defaultSettings());
  });
});
