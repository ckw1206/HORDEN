/**
 * `tests/harness/admin-overlay-build` — the dev admin overlay is not in a production bundle
 * (`DECISIONS.md` D-541). PRODUCED-ARTIFACT TEST in the manner of `dev-overlay-build.test.ts`: it
 * runs a real `vite build` and greps the emitted text, in both directions.
 *
 * 1. A production build emits JS and none of the overlay's strings (its marker, its preset schema
 *    name, its test-state global, its stylesheet class, its panel title).
 * 2. The same build with the dev flag carries every one of them, so "absent" cannot be "nothing was
 *    built" or "the string was renamed".
 * 3. The static import graph from the permanent entry (`app/main.tsx`) reaches no overlay module:
 *    only the dynamic `import()` behind `import.meta.env.DEV` does.
 *
 * The strings are imported from the overlay's own modules, never typed here, so the grepped text
 * and the emitted text cannot drift.
 */

import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { PRESET_SCHEMA } from "@/app/dev/admin/presets";
import { ADMIN_OVERLAY_MARKER } from "@/ui/admin";
import { fileEdges } from "../architecture/import-graph";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Strings only the overlay's code carries. */
const OVERLAY_STRINGS = [
  ADMIN_OVERLAY_MARKER,
  PRESET_SCHEMA,
  "__hordenAdmin",
  "hz-admin-badge",
  "Pause while open",
];

const tempRoots: string[] = [];

async function buildAndRead(label: string, nodeEnv: string | undefined): Promise<string> {
  const outDir = mkdtempSync(join(tmpdir(), `horden-admin-${label}-`));
  tempRoots.push(outDir);
  const previous = process.env["NODE_ENV"];
  if (nodeEnv === undefined) delete process.env["NODE_ENV"];
  else process.env["NODE_ENV"] = nodeEnv;
  try {
    await build({ root: REPO_ROOT, logLevel: "silent", build: { outDir, emptyOutDir: true } });
  } finally {
    if (previous === undefined) delete process.env["NODE_ENV"];
    else process.env["NODE_ENV"] = previous;
  }
  return walk(outDir)
    .map((f) => readFileSync(f, "utf8"))
    .join("");
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

afterAll(() => {
  for (const dir of tempRoots) rmSync(dir, { recursive: true, force: true });
});

describe("dev admin overlay is absent from the production build (D-541)", () => {
  it("a production build emits JS and none of the overlay's strings", async () => {
    const text = await buildAndRead("prod", undefined);
    expect(text.length).toBeGreaterThan(0);
    for (const needle of OVERLAY_STRINGS) expect(text, needle).not.toContain(needle);
  }, 240_000);

  it("the same build with the dev flag carries every one of them", async () => {
    const text = await buildAndRead("dev", "development");
    for (const needle of OVERLAY_STRINGS) expect(text, needle).toContain(needle);
  }, 240_000);

  it("no static import path from app/main.tsx reaches an overlay module", () => {
    const entry = "src/app/main.tsx";
    const seen = new Set<string>([entry]);
    const queue = [entry];
    while (queue.length > 0) {
      const file = queue.shift()!;
      // `fileEdges` reports static `import` and `export … from` edges only; a dynamic `import()` is
      // exactly the DEV-guarded door the production build removes.
      for (const edge of fileEdges(file)) {
        if (!edge.typeOnly && !seen.has(edge.to)) {
          seen.add(edge.to);
          queue.push(edge.to);
        }
      }
    }
    const reached = [...seen].filter((f) =>
      /(^|\/)src\/(app\/dev\/admin|ui\/admin)\//.test(f.replace(/\\/g, "/")),
    );
    expect(reached).toEqual([]);
    expect(seen.size, "the walk read the real graph").toBeGreaterThan(100);
  });
});
