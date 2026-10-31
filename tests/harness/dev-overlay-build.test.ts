/**
 * `tests/harness/dev-overlay-build` — the automated half of `15-roadmap.md` §5
 * M1's exit gate clause 2: the dev overlay marker is **absent from the
 * production build**. PRODUCED-ARTIFACT TEST: it runs a real `vite build` and
 * greps the emitted bundle for {@link DEV_OVERLAY_MARKER}, rather than trusting a
 * manual `grep dist/` that dies with the session (`AGENTS.md` §3: "A rule with no
 * check is a rule that will be dropped silently").
 *
 * **Both directions (`AGENTS.md` §6).** A test that only ever greps for an
 * absent string passes for the wrong reason — it cannot tell "correctly gated
 * out" from "never built". This file therefore:
 *
 *  1. builds production and asserts the marker is **absent**;
 *  2. builds with the dev flag (`NODE_ENV=development`, per Vite's own docs:
 *     `import.meta.env.DEV` is `true` when `NODE_ENV` is not `production`) and
 *     asserts the marker is **present** — proving the same build would carry the
 *     overlay if the gate let it through;
 *  3. asserts each build actually emitted JS, so "absent" cannot be "nothing
 *     was built".
 *
 * The build runs through Vite's JS API in this process (`vite`'s docs, "Modes /
 * NODE_ENV": `import.meta.env.DEV` is the opposite of `PROD`), with the output
 * directed to a temp dir so the repo's `dist/` is untouched. The marker is
 * imported from `@/ui/debug`, never a literal, so the grepped string and the
 * emitted string cannot drift (`15` §3.2).
 *
 * **The §11.3 harness is checked here too (T38 Fix 4).** `15` §11.3.1 requires
 * the feel-check harness be *"absent, not merely unused"* from the production
 * build, and that guarantee had no check. It is asserted on the **same**
 * production text (and the dev build carries {@link HARNESS_MARKER}), so the
 * harness guarantee costs no extra build and the two dev gates cannot diverge.
 * A refactor that pulls the harness into the static graph — or drops the
 * `import.meta.env.DEV` guard in `src/app/main.tsx` — makes the production
 * assertion fail.
 */

import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { DEV_OVERLAY_MARKER } from "@/ui/debug";
import { HARNESS_MARKER } from "@/render/harness";

/** The repo root: this file is `tests/harness/`, so two levels up. */
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** A clean temp directory per build, removed when the suite ends. */
const tempRoots: string[] = [];
function freshOutDir(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `horden-build-${label}-`));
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

describe("dev overlay is absent from the production build (15 §5 M1 clause 2)", () => {
  it("a production build emits JS but NOT the overlay marker", async () => {
    const text = await buildAndRead(freshOutDir("prod"), undefined);
    // The positive control: a build did happen. Without this, "marker absent"
    // would also be true of a build that produced nothing.
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toContain(DEV_OVERLAY_MARKER);
    // 15 §11.3.1: the §11.3 feel-check harness is *absent, not merely unused*
    // from the production build too — the same guarantee, checked on the same
    // production text so no second build is needed (T38 Fix 4). The positive
    // direction is the dev build below, which carries BOTH markers.
    expect(text).not.toContain(HARNESS_MARKER);
  });

  it("the same build with the dev flag DOES carry the overlay marker", async () => {
    const text = await buildAndRead(freshOutDir("dev"), "development");
    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain(DEV_OVERLAY_MARKER);
    expect(text).toContain(HARNESS_MARKER);
  });
});
