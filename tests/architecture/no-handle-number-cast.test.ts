// `R-16.7` / `R-2.11`: a packed `EntityHandle` is not a store key. Slot-keyed
// component stores are read with `idx(handle)` from `@/core/ecs`; casting a
// handle through `as unknown as number` compiles, reads the right row only at
// generation 0, and misses on every recycled slot.
//
// The guard is deliberately literal: any `as unknown as number` under `src/sim/`
// fails unless its file and line text are on the allow list below with a reason.
// Allowed entries match by file and trimmed line text, not line number, so an
// unrelated edit above an allowed line does not break the guard.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../..");
const ROOT = resolve(REPO, "src/sim");
const PATTERN = /\bas\s+unknown\s+as\s+number\b/;

/** Sanctioned uses: repo-relative file, the trimmed line text, and why it is not a handle key. */
const ALLOW: readonly { readonly file: string; readonly line: string; readonly reason: string }[] =
  [];

function sourceFiles(dir: string, out: string[] = []): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const names = entries.map((e) => e.name).sort();
  for (const name of names) {
    const entry = entries.find((e) => e.name === name)!;
    const path = join(dir, name);
    if (entry.isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

/** Every unallowed `as unknown as number` line in `text`, as `file:line: text`. */
function findCasts(file: string, text: string): string[] {
  const hits: string[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (!PATTERN.test(line)) continue;
    const trimmed = line.trim();
    if (ALLOW.some((a) => a.file === file && a.line === trimmed)) continue;
    hits.push(`${file}:${i + 1}: ${trimmed}`);
  }
  return hits;
}

describe("R-16.7: no handle-to-number cast in src/sim", () => {
  it("src/sim contains no unallowed `as unknown as number`", () => {
    const files = sourceFiles(ROOT);
    expect(files.length).toBeGreaterThan(50);
    const hits: string[] = [];
    for (const path of files) {
      hits.push(...findCasts(relative(REPO, path), readFileSync(path, "utf8")));
    }
    expect(hits, "use idx(handle) from @/core/ecs for slot-keyed stores").toEqual([]);
  });

  it("every allow-list entry names a reason and still matches a real line", () => {
    for (const entry of ALLOW) {
      expect(entry.reason.length).toBeGreaterThan(0);
      const text = readFileSync(resolve(REPO, entry.file), "utf8");
      expect(text.split("\n").some((l) => l.trim() === entry.line)).toBe(true);
    }
  });

  it("the matcher rejects the cast and passes idx(handle) (both directions)", () => {
    const file = "src/sim/systems/probe.ts";
    expect(findCasts(file, "const row = store.get(handle as unknown as number);")).toHaveLength(1);
    expect(findCasts(file, "const row = store.get(h as  unknown  as number);")).toHaveLength(1);
    expect(findCasts(file, "const row = store.get(idx(handle));")).toEqual([]);
    expect(findCasts(file, "const n = value as unknown as EntityHandle;")).toEqual([]);
  });
});
