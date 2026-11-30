/**
 * Two elite derivations the spawn drain uses:
 *
 * - `R-11.18`/`R-8.6`: the elite Freeze-Immunity window is a function of the
 *   hashed `archetypeId` code alone (`eliteFreezeImmunityTicks`), so a reader can
 *   derive it instead of keeping a copy;
 * - `R-11.3`/`R-16.4`: an elite's modifier pool is walked in ascending registry
 *   index, built by construction rather than by the built-in sort (`AGENTS.md` §4).
 */

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FREEZE_IMMUNITY_ELITE_S } from "@/content/balance";
import { ELITE_DEFS } from "@/content/enemies/elites";
import type { EliteModifierId } from "@/content/keys";
import { secondsToTicks } from "@/core/time";
import { NO_MODIFIER, NOT_ELITE, encodeArchetypeCode } from "@/sim/combat";
import { eliteFreezeImmunityTicks } from "@/sim/spawn";
import { elitePoolIndices } from "@/sim/combat/elite-codes";

describe("R-11.18: the elite Freeze-Immunity window is derived from the archetype code", () => {
  it("an elite code yields FREEZE_IMMUNITY_ELITE_S in ticks, for every elite", () => {
    for (let elite = 0; elite < ELITE_DEFS.length; elite += 1) {
      const code = encodeArchetypeCode(0, elite, NO_MODIFIER);
      expect(eliteFreezeImmunityTicks(code)).toBe(secondsToTicks(FREEZE_IMMUNITY_ELITE_S));
    }
  });

  it("a plain code yields undefined, which keeps R-8.6's default", () => {
    expect(eliteFreezeImmunityTicks(encodeArchetypeCode(0, NOT_ELITE, NO_MODIFIER))).toBe(
      undefined,
    );
  });
});

describe("R-11.3/R-16.4: an elite's modifier pool is ascending by registry index", () => {
  const ids = ["mod_frenzied", "mod_volatile", "mod_warded"] as EliteModifierId[];

  it("returns ascending indices whatever order the pool lists them in", () => {
    expect(elitePoolIndices([ids[2]!, ids[0]!, ids[1]!])).toEqual([0, 1, 2]);
    expect(elitePoolIndices([ids[1]!, ids[2]!])).toEqual([1, 2]);
  });

  it("skips an id the registry does not ship", () => {
    expect(elitePoolIndices(["mod_unshipped" as EliteModifierId, ids[1]!])).toEqual([1]);
  });

  it("src/sim/spawn calls no built-in sort (AGENTS.md §4)", () => {
    const dir = fileURLToPath(new URL("../../../src/sim/spawn/", import.meta.url));
    const offenders: string[] = [];
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".ts")) continue;
      const code = readFileSync(`${dir}${name}`, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .filter((line) => !/^\s*\/\//.test(line))
        .join("\n");
      if (/\.sort\(/.test(code)) offenders.push(name);
    }
    expect(offenders).toEqual([]);
  });
});
