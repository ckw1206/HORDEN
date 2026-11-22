/**
 * The audio registry against the rulebook and the disk: R-31.14 (the cue table equals the
 * rulebook's), every R-31 constant equals its table row, R-31.15 (every cue is reachable and
 * every binding names real cues), R-31.16 (menu cues exist), and the shipped files.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as core from "@/core/contracts";
import {
  allCueFiles,
  CUE_DEFS,
  cueDef,
  EVENT_BINDINGS,
  FORGE_CUES,
  LOCOMOTION_CUES,
  STATE_CUES,
  UI_CUES,
} from "@/services/audio";
import * as constants from "@/services/audio/constants";
import { SYNTH_PATHS, SYNTH_PREFIX } from "@/services/audio/synth";
import { UI_CLICK_RULES } from "@/app/shell/audio-host";

const REPO = resolve(import.meta.dirname, "../../..");
const AUDIO_DIR = resolve(REPO, "public/assets/audio");
const rulebook = readFileSync(resolve(REPO, "docs/design/01-core-rules.md"), "utf8");
const section = rulebook.slice(
  rulebook.indexOf("\n## 31. Audio"),
  rulebook.indexOf("\n## Deferred (needs a decision)\n"),
);

/** The table rows of the section, each as its trimmed cells, for rows whose first cell is backticked. */
function tableRows(): string[][] {
  return section
    .split("\n")
    .filter((line) => /^\| `/.test(line))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim().replace(/`/g, "")),
    );
}

const num = (cell: string): number => Number(cell.replace("−", "-"));

describe("R-31.14 the cue table is the registry", () => {
  const rows = tableRows().filter((r) => r.length === 10);

  it("R-31.14: has one rulebook row per registry cue, in order, with the same values", () => {
    expect(rows.map((r) => r[0])).toEqual(CUE_DEFS.map((d) => d.id));
    CUE_DEFS.forEach((def, i) => {
      const r = rows[i]!;
      expect([
        def.id,
        def.bus,
        def.gain,
        def.pitchMin,
        def.pitchMax,
        def.cooldownS,
        def.maxVoices,
        def.priority,
      ]).toEqual([
        r[0],
        r[1],
        num(r[2]!),
        num(r[3]!),
        num(r[4]!),
        num(r[5]!),
        num(r[6]!),
        num(r[7]!),
      ]);
      expect(def.spatial ? "yes" : "no").toBe(r[8]);
      expect(def.streak ? "yes" : "no").toBe(r[9]);
    });
  });

  it("R-31.14: keeps every record sane: unique ids, a pitch range that is a range, positive caps", () => {
    expect(new Set(CUE_DEFS.map((d) => d.id)).size).toBe(CUE_DEFS.length);
    for (const d of CUE_DEFS) {
      expect(d.files.length, d.id).toBeGreaterThan(0);
      expect(new Set(d.files).size, d.id).toBe(d.files.length);
      expect(d.pitchMin, d.id).toBeGreaterThan(0);
      expect(d.pitchMax, d.id).toBeGreaterThanOrEqual(d.pitchMin);
      expect(d.gain, d.id).toBeGreaterThan(0);
      expect(d.gain, d.id).toBeLessThanOrEqual(1);
      expect(d.maxVoices, d.id).toBeGreaterThanOrEqual(1);
      expect(d.cooldownS, d.id).toBeGreaterThan(0);
      expect(cueDef(d.id)).toBe(d);
    }
  });
});

describe("R-31 constants equal their rulebook rows", () => {
  const table = new Map(
    tableRows()
      .filter((r) => r.length === 4 && /^AUDIO_/.test(r[0]!))
      .map((r) => [r[0]!, num(r[1]!)] as const),
  );
  const code = new Map<string, number>(
    [...Object.entries(constants), ...Object.entries(core)].filter(
      ([name, value]) => /^AUDIO_/.test(name) && typeof value === "number",
    ) as [string, number][],
  );

  it("R-31.2: lists every AUDIO_ constant of the code, and only those", () => {
    expect([...table.keys()].sort()).toEqual([...code.keys()].sort());
  });

  it.each([...table.entries()])("%s is %s", (name, value) => {
    expect(code.get(name)).toBe(value);
  });
});

describe("R-31.15 and R-31.16 every cue is reachable and every reference is real", () => {
  const known = new Set(CUE_DEFS.map((d) => d.id));
  const bound = Object.values(EVENT_BINDINGS).flatMap((b) => b!.cues);
  const uiClicks = UI_CLICK_RULES.map(([, cue]) => cue);

  it("R-31.15: names only registered cues in the bindings, the menu rules and the locomotion list", () => {
    for (const cue of [
      ...bound,
      ...UI_CUES,
      ...LOCOMOTION_CUES,
      ...STATE_CUES,
      ...Object.values(FORGE_CUES),
      ...uiClicks,
      "ui_click",
      "ui_hover",
      "ui_error",
    ]) {
      expect(known.has(cue), cue).toBe(true);
    }
  });

  it("R-31.15: leaves no registered cue unplayed", () => {
    const played = new Set([
      ...bound,
      ...UI_CUES,
      ...LOCOMOTION_CUES,
      ...STATE_CUES,
      ...Object.values(FORGE_CUES),
    ]);
    expect(CUE_DEFS.map((d) => d.id).filter((id) => !played.has(id))).toEqual([]);
  });

  it("R-31.15: binds the events the task names", () => {
    for (const kind of [
      "DamageDealt",
      "EntityDied",
      "TelegraphStarted",
      "BossDefeated",
      "AbilityFired",
      "XpCollected",
      "EssenceBanked",
      "LootDropped",
      "LootCollected",
      "LevelUpOffered",
      "UpgradeApplied",
      "RunEnded",
    ] as const) {
      expect(EVENT_BINDINGS[kind], kind).toBeDefined();
    }
  });
});

describe("the shipped audio files (D-540)", () => {
  const onDisk: string[] = [];
  for (const pack of readdirSync(AUDIO_DIR)) {
    const dir = resolve(AUDIO_DIR, pack);
    if (!statSync(dir).isDirectory()) continue;
    for (const file of readdirSync(dir)) if (file.endsWith(".ogg")) onDisk.push(`${pack}/${file}`);
  }

  const packFiles = allCueFiles().filter((file) => !file.startsWith(SYNTH_PREFIX));

  it("R-31.17: names only synth sounds that have a recipe, and uses every recipe", () => {
    const named = allCueFiles().filter((file) => file.startsWith(SYNTH_PREFIX));
    expect([...named].sort()).toEqual([...SYNTH_PATHS].sort());
  });

  it("R-31.14: has every file the registry names, as a non-empty Ogg", () => {
    expect(packFiles.length).toBeGreaterThan(40);
    for (const file of packFiles) {
      const bytes = readFileSync(resolve(AUDIO_DIR, file));
      expect(bytes.length, file).toBeGreaterThan(1000);
      expect(bytes.subarray(0, 4).toString("latin1"), file).toBe("OggS");
    }
  });

  it("R-31.14: ships no file the registry does not use, and stays under 2 MB in all", () => {
    expect([...onDisk].sort()).toEqual([...packFiles].sort());
    const total = onDisk.reduce((sum, file) => sum + statSync(resolve(AUDIO_DIR, file)).size, 0);
    expect(total).toBeLessThan(2 * 1024 * 1024);
  });

  it("R-31.14: carries each pack's licence file and a note naming every pack and its source", () => {
    const note = readFileSync(resolve(AUDIO_DIR, "LICENSE-NOTE.md"), "utf8");
    for (const [dir, slug] of [
      ["impact", "impact-sounds"],
      ["rpg", "rpg-audio"],
      ["ui", "interface-sounds"],
      ["jingle", "music-jingles"],
    ] as const) {
      expect(readFileSync(resolve(AUDIO_DIR, dir, "License.txt"), "utf8")).toContain(
        "Creative Commons Zero",
      );
      expect(note).toContain(`https://kenney.nl/assets/${slug}`);
    }
    expect(note).toContain("CC0");
  });
});
