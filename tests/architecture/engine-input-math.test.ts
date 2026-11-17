// R-16.6 (platform-safe set, D-528): V8's sin, cos, atan2, log, pow and tan return different bits
// on arm64 and x64, so no value fed to the physics engine may come from them. This test holds two
// lines:
//   1. `src/sim/physics` (the module that hands values to the engine) uses none of them.
//   2. A ratchet over the rest of `src/sim`: the files that use them today are listed, and a new
//      file or a new function in a listed file fails. The list only shrinks. A change that feeds
//      the engine from a value one of these files computes first removes the call from that file
//      (a table or a basic-operation form) and deletes its entry here.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const BANNED =
  /\bMath\.(sin|cos|atan2|log|pow|tan|atan|asin|acos|exp|expm1|log1p|log2|log10|sinh|cosh|tanh|cbrt|hypot)\b|\*\*/g;

/** Source with comments and string literals blanked, so prose naming a function does not count. */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/"[^"\n]*"|`[^`]*`|'[^'\n]*'/g, '""');
}

function bannedIn(path: string): string[] {
  const found = new Set<string>();
  for (const m of code(path).matchAll(BANNED)) found.add(m[1] ?? "**");
  return [...found].sort();
}

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...tsFiles(p));
    else if (p.endsWith(".ts")) out.push(p.split("\\").join("/"));
  }
  return out.sort();
}

/** Files under `src/sim` that use a function from the banned set today, and which ones. */
const RATCHET: Readonly<Record<string, readonly string[]>> = {
  "src/sim/abilities/ability-system.ts": ["atan2", "cos", "sin"],
  "src/sim/abilities/behaviors/projectile.ts": ["cos", "sin"],
  "src/sim/abilities/behaviors/sector-strike.ts": ["cos"],
  "src/sim/abilities/targeting-side.ts": ["atan2"],
  "src/sim/combat/projectiles.ts": ["atan2", "sin"],
  "src/sim/combat/targeting.ts": ["cos"],
  "src/sim/loot/sources.ts": ["cos", "sin"],
  "src/sim/player/kinematics/controller.ts": ["cos", "sin"],
  "src/sim/round/effects/hazard-rain.ts": ["cos", "sin"],
  "src/sim/spawn/placement.ts": ["cos", "sin"],
};

describe("platform-safe math for engine inputs (R-16.6, D-528)", () => {
  it("src/sim/physics uses none of the platform-divergent functions", () => {
    const files = tsFiles("src/sim/physics");
    expect(files.length).toBeGreaterThan(0);
    const hits = files.map((f) => [f, bannedIn(f)] as const).filter(([, fns]) => fns.length > 0);
    expect(hits).toEqual([]);
  });

  it("no new sim file or function joins the ratchet list", () => {
    const grew: string[] = [];
    for (const f of tsFiles("src/sim")) {
      const fns = bannedIn(f);
      if (fns.length === 0) continue;
      const allowed = RATCHET[f];
      if (allowed === undefined) grew.push(`${f}: new file uses ${fns.join(", ")}`);
      else for (const fn of fns) if (!allowed.includes(fn)) grew.push(`${f}: new function ${fn}`);
    }
    expect(grew).toEqual([]);
  });

  it("every ratchet entry still names a file that uses the function (the list shrinks as it is fixed)", () => {
    const stale: string[] = [];
    for (const [f, fns] of Object.entries(RATCHET)) {
      const now = bannedIn(f);
      for (const fn of fns)
        if (!now.includes(fn)) stale.push(`${f}: ${fn} is gone, remove it from the list`);
    }
    expect(stale).toEqual([]);
  });

  it("the detector sees a banned call and ignores prose (the control)", () => {
    expect(bannedIn("src/sim/spawn/placement.ts")).toEqual(["cos", "sin"]);
    expect(bannedIn("src/sim/physics/static-world.ts")).toEqual([]);
  });
});
