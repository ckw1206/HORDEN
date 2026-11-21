/**
 * `tests/unit/core/unlock-contract` — the unlock vocabulary shared across layers: `UnlockId` and the
 * `UnlockDef` record shape of `05` §10.1 (`R-15.7`). The type-level halves compile under
 * `pnpm run typecheck`; the runtime halves read the design from disk, so a field renamed in the
 * code alone fails against the doc.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { UnlockId } from "@/core/contracts";
import type { UnlockDef } from "@/content/meta";
import { UNLOCK_DEFS } from "@/content/meta";

const PROGRESSION_DOC = readFileSync("docs/design/05-progression-meta.md", "utf8");

describe("05 §10.1 the unlock record shape", () => {
  it("UnlockDef carries the 05 §10.1 fields and an UnlockId is unlock_<creature>", () => {
    // The optional localized requirement line (`11` §4 (11.4.9)) is outside this pin.
    const keys = {
      id: true,
      creatureId: true,
      trigger: true,
      requirementText: true,
    } as const satisfies Record<Exclude<keyof UnlockDef, "requirementTextZhHant">, true>;
    const field = /interface UnlockDef \{([\s\S]*?)\n\}/.exec(PROGRESSION_DOC)?.[1] ?? "";
    for (const key of Object.keys(keys)) expect(field).toContain(`${key}:`);
    const ok: UnlockId = "unlock_thornback";
    // @ts-expect-error an id without the prefix is not an UnlockId
    const bad: UnlockId = "thornback";
    expect([ok, bad]).toHaveLength(2);
  });

  it("the registry holds the three authored unlock records (R-15.7)", () => {
    expect(UNLOCK_DEFS).toHaveLength(3);
  });
});

/** Source files under `dir`, recursively. */
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

describe("the unlock contract type is declared once", () => {
  it("UnlockId has one declaration under src, in core/contracts", () => {
    const declared = sources("src")
      .filter((p) => /^export type UnlockId\b/m.test(readFileSync(p, "utf8")))
      .map((p) => p.replace(/\\/g, "/"));
    expect(declared).toHaveLength(1);
    expect(declared[0]).toMatch(/^src\/core\/contracts\//);
  });
});
