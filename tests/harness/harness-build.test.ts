/**
 * `tests/harness/harness-build` — `15` §11.3.1's guarantee, checked: the §11.3
 * feel-check harness is **absent, not merely unused**, from the production build.
 *
 * **The defect this catches.** §11.3.1 requires the harness be *"absent, not
 * merely hidden"* — tree-shaken from a production build because it is gated on
 * `import.meta.env.DEV` and reached through a dynamic import. That is a claim
 * about the emitted bundle, and nothing checked it: a refactor that moved the
 * harness into the static graph (or dropped the DEV guard) would carry the whole
 * lab into production silently (`AGENTS.md` §3: "a rule with no check is a rule
 * that will be dropped silently").
 *
 * **Both directions (`AGENTS.md` §6).** A one-directional "marker absent" test
 * cannot tell "correctly tree-shaken" from "never built". This file therefore:
 *
 *  1. builds production and asserts {@link HARNESS_MARKER} is **absent**;
 *  2. builds with the dev flag (`NODE_ENV=development`) and asserts the marker
 *     is **present** — the same build carries the harness when the gate lets it
 *     through, so the production result is a real exclusion, not an empty build;
 *  3. asserts each build emitted JS, so "absent" cannot be "nothing was built".
 *
 * The build runs through Vite's JS API in this process with the output directed
 * to a temp dir, the same pattern as `dev-overlay-build.test.ts`, so the repo's
 * `dist/` is untouched and no server or port is needed. The marker is imported
 * from `@/render/harness`, never a literal, so the grepped string and the emitted
 * string cannot drift (`15` §3.2).
 */

import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { HARNESS_MARKER } from "@/render/harness";

/** The repo root: this file is `tests/harness/`, so two levels up. */
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Clean temp directories per build, removed when the suite ends. */
const tempRoots: string[] = [];
function freshOutDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `horden-harness-build-${label}-`));
  tempRoots.push(dir);
  return dir;
}

/**
 * Build the app with `NODE_ENV` set (or removed) and return the emitted text.
 * `NODE_ENV` is restored afterwards so the surrounding vitest process is
 * unaffected. No shell, no port, no network: pure Vite bundling.
 */
async function buildAndRead(outDir: string, nodeEnv: string | undefined): Promise<string> {
  const previous = process.env["NODE_ENV"];
  if (nodeEnv === undefined) delete process.env["NODE_ENV"];
  else process.env["NODE_ENV"] = nodeEnv;
  try {
    await build({ root: REPO_ROOT, logLevel: "silent", build: { outDir, emptyOutDir: true } });
  } finally {
    if (previous === undefined) delete process.env["NODE_ENV"];
    else process.env["NODE_ENV"] = previous;
  }

  let text = "";
  for (const file of walkSync(outDir)) text += readFileSync(file, "utf8");
  return text;
}

/** Every file under `dir`, recursively, in a stable order (no key-order reliance). */
function walkSync(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSync(path));
    else out.push(path);
  }
  return out;
}

afterAll(() => {
  for (const dir of tempRoots) rmSync(dir, { recursive: true, force: true });
});

describe("feel-check harness is absent from the production build (15 §11.3.1)", () => {
  it("a production build emits JS but NOT the harness marker", async () => {
    const text = await buildAndRead(freshOutDir("prod"), undefined);
    // The positive control: a build did happen. Without this, "marker absent"
    // would also be true of a build that produced nothing.
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toContain(HARNESS_MARKER);
  });

  it("the same build with the dev flag DOES carry the harness marker", async () => {
    const text = await buildAndRead(freshOutDir("dev"), "development");
    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain(HARNESS_MARKER);
  });
});
