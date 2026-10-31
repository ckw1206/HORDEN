// NS-1 -- no `switch` / discriminator branch on a content `kind` outside its
// registry (10-modules.md §9, 14-testing.md §10).
//
// The real src/ tree is asserted clean, but that assertion alone is vacuous
// while no content keys exist yet (07/§5: content/keys lands with its
// milestone). The fixture cases below are the negative control that keeps the
// detector live: each banned shape must be flagged, and each sanctioned shape
// must not be (both directions -- AGENTS.md §6).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { findDiscriminatorBranches, isSanctionedFile } from "./no-switch";
import { sourceFiles } from "./import-graph";

describe("NS-1 -- discriminator branches are flagged only outside a registry", () => {
  it("flags a `switch` on `.kind`", () => {
    const src = `interface Def { kind: string }\ndeclare const def: Def;\ndeclare function a(k: string): void;\nexport function f() {\n  switch (def.kind) {\n    case "a": a("a"); break;\n    case "b": a("b"); break;\n  }\n}\n`;
    const hits = findDiscriminatorBranches(src, "src/sim/combat/damage-pipeline.ts");
    expect(hits.map((h) => h.kind)).toEqual(["switch"]);
  });

  it("flags a `switch` on `.type`", () => {
    const src = `declare const enemy: { type: string };\nexport function f() {\n  switch (enemy.type) { case "elite": return 1; }\n  return 0;\n}\n`;
    const hits = findDiscriminatorBranches(src, "src/sim/ai/steering.ts");
    expect(hits.map((h) => h.kind)).toEqual(["switch"]);
  });

  it("flags an `if` comparison on `.kind` / `.type`", () => {
    const src = `declare const effect: { kind: string };\ndeclare const e2: { type: string };\nexport const x = effect.kind === "burn" || e2.type !== "elite";\n`;
    const hits = findDiscriminatorBranches(src, "src/sim/combat/status.ts");
    expect(hits.map((h) => h.kind)).toEqual(["comparison", "comparison"]);
  });

  it("does NOT flag an exhaustive switch that calls assertNever (E2)", () => {
    const src = `type K = "a" | "b";\ndeclare const k: K;\ndeclare function assertNever(x: never): never;\nexport function f(): number {\n  switch (k) {\n    case "a": return 1;\n    case "b": return 2;\n    default: return assertNever(k);\n  }\n}\n`;
    const hits = findDiscriminatorBranches(src, "src/sim/snapshot/ui-projection.ts");
    expect(hits).toEqual([]);
  });

  it("does NOT flag a switch inside a registry file (E1)", () => {
    const src = `declare const def: { kind: string };\nexport function f() { switch (def.kind) { case "a": return 1; } return 0; }\n`;
    expect(findDiscriminatorBranches(src, "src/sim/systems/registry.ts")).toEqual([]);
    expect(findDiscriminatorBranches(src, "src/content/keys/behaviours/registry.ts")).toEqual([]);
  });

  it("sanctions `content/keys/` and `registry.ts` owners only", () => {
    expect(isSanctionedFile("src/content/keys/effects.ts")).toBe(true);
    expect(isSanctionedFile("src/sim/upgrades/registry.ts")).toBe(true);
    expect(isSanctionedFile("src/sim/combat/damage-pipeline.ts")).toBe(false);
  });

  it("no discriminator branch exists in the real source tree", () => {
    const offenders: string[] = [];
    for (const f of sourceFiles("src")) {
      for (const hit of findDiscriminatorBranches(readFileSync(f, "utf8"), f)) {
        offenders.push(`${hit.file}:${hit.line} ${hit.kind} :: ${hit.text}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
