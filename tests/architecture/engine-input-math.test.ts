// R-16.6 (platform-safe set, D-528, D-581): V8's sin, cos, atan2, log, pow and tan return
// different bits on arm64 and x64, so no file under `src/sim` calls any of them (nor the other
// non-basic `Math` functions). Sin, cos and atan2 come from `core/math`'s `sinCosOf` and
// `atan2Of`, which use basic operations only. The lint allow-list (`.eslintrc.cjs`, R-16.6) holds
// the same line at authoring time; this test holds it over the source text.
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

describe("platform-safe math in sim (R-16.6, D-528, D-581)", () => {
  it("src/sim/physics uses none of the platform-divergent functions", () => {
    const files = tsFiles("src/sim/physics");
    expect(files.length).toBeGreaterThan(0);
    const hits = files.map((f) => [f, bannedIn(f)] as const).filter(([, fns]) => fns.length > 0);
    expect(hits).toEqual([]);
  });

  it("no file under src/sim uses a platform-divergent function", () => {
    const files = tsFiles("src/sim");
    expect(files.length).toBeGreaterThan(100);
    const hits = files
      .map((f) => `${f}: ${bannedIn(f).join(", ")}`)
      .filter((l) => !l.endsWith(": "));
    expect(hits).toEqual([]);
  });

  it("the detector sees a banned call and ignores prose (the control)", () => {
    expect(bannedIn("src/render/scene/camera-rig.ts").length).toBeGreaterThan(0);
    expect(bannedIn("src/core/math/unit-circle.ts")).toEqual([]);
  });
});
