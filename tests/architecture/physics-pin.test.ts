// R-16.5's physics artifact constraint and 19 §2's pin rule, for the physics engine adopted by
// DECISIONS.md D-527. Protects: the exact version, the determinism-bearing package name, the wasm
// bytes (by SHA-256, both the file and the copy inlined in the -compat JS) and that no `src` file
// imports the engine yet (phase 1 does not wire it into the tick).
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PACKAGE = "@dimforge/rapier3d-deterministic-compat";
const VERSION = "0.21.0";
/** sha256 of rapier_wasm3d_bg.wasm, 3 105 893 B. The same binary ships in `@dimforge/rapier3d-deterministic@0.21.0`. */
const WASM_SHA256 = "4e9890fd2df60072f9db06a33e4030221249c1b3687b722b2388c21f09e97551";
const WASM_BYTES = 3105893;
const dir = join("node_modules", PACKAGE, "dist");
const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

describe("physics artifact pin (R-16.5, 19 §2, D-527)", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };

  it("pins the determinism-bearing package at an exact version", () => {
    expect(pkg.dependencies[PACKAGE]).toBe(VERSION);
    const installed = JSON.parse(
      readFileSync(join("node_modules", PACKAGE, "package.json"), "utf8"),
    ) as {
      version: string;
    };
    expect(installed.version).toBe(VERSION);
  });

  it("does not depend on the plain (non-deterministic) Rapier packages directly", () => {
    const direct = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of Object.keys(direct)) {
      expect(name, `${name} is a non-deterministic Rapier build (R-16.5)`).not.toMatch(
        /^@dimforge\/rapier3d(-compat)?$|^@dimforge\/rapier2d/,
      );
    }
  });

  it("ships the recorded wasm bytes", () => {
    const wasm = readFileSync(join(dir, "rapier_wasm3d_bg.wasm"));
    expect(wasm.length).toBe(WASM_BYTES);
    expect(sha(wasm)).toBe(WASM_SHA256);
  });

  it("inlines the same wasm bytes in the -compat JS the app would load", () => {
    const js = readFileSync(join(dir, "rapier.mjs"), "utf8");
    const at = js.indexOf("AGFzbQ");
    expect(at).toBeGreaterThan(0);
    let end = at;
    while (/[A-Za-z0-9+/=]/.test(js[end] ?? "")) end += 1;
    const inlined = Buffer.from(js.slice(at, end), "base64");
    expect(inlined.length).toBe(WASM_BYTES);
    expect(sha(inlined)).toBe(WASM_SHA256);
  });

  it("is not imported by any src file in phase 1 (the engine is not in the tick)", () => {
    const hits: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (
          /\.(ts|tsx)$/.test(e.name) &&
          /rapier/i.test(readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))
        )
          hits.push(p);
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});
