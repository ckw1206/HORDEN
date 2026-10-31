// The structural `PerfCounters` read guard (`13` §11.2/§11.4, `R-16.3`; `14`
// §10, `AGENTS.md` §3).
//
// T34 Fix 3 replaced the syntactic scan with a **type-level** guarantee: `Sim`
// exposes `perf` as `PerfCounterSink` — `void`-returning set methods and no
// readable field — so a sim read is a compile error. A syntactic scan kept
// losing the argument (destructuring, a computed key, a spread, whole-object
// pass-through, an alias and a helper read all evaded it), so the enforcement
// is now the type system plus this test, which drives the **real compiler**
// over each named evasion and asserts it is rejected.
//
// This module runs `tsc` against a throwaway program that imports the real
// `@/core/perf` and `@/sim` types through the project's own `paths` mapping, so
// the result is the actual compiler's verdict, not a re-implementation.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** One evasion attempt: its name, its source, and whether it must be rejected. */
export interface Evasion {
  readonly name: string;
  readonly source: string;
  /** `true` for the six evasions; `false` for the legal-write control. */
  readonly mustFail: boolean;
}

const REPO = resolve(import.meta.dirname, "../..");

/**
 * Compile `source` as a module that imports the real `@/core/perf` and `@/sim`
 * types, and return the compiler's output. `ok` is false when `tsc` exits
 * non-zero (a type error), which is the rejection we assert for an evasion.
 */
export function compileEvasion(source: string): { ok: boolean; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "perf-read-guard-"));
  try {
    writeFileSync(join(dir, "evasion.ts"), source, "utf8");
    const tsconfig = {
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        types: [],
        baseUrl: REPO,
        paths: { "@/*": ["src/*"] },
      },
      files: ["evasion.ts"],
    };
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(tsconfig), "utf8");
    try {
      const output = execFileSync(
        "pnpm",
        ["exec", "tsc", "-p", join(dir, "tsconfig.json")],
        { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
      return { ok: true, output };
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string };
      return { ok: false, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}