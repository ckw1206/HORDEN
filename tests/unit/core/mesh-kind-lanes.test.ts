/**
 * `tests/unit/core/mesh-kind-lanes` — `16` §12.1: the `meshKind` lane values live in one
 * table, `core/contracts`' `MESH_KIND`, extended by appending. Lanes 0–6 keep their
 * meaning; 7–16 are the P1.5 models. The lane table is read from `16` §12.1 on disk, so
 * a constant dropped, renamed or renumbered in the code fails against the design.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { MESH_KIND } from "@/core/contracts";

const DOC = readFileSync("docs/design/16-object-specs.md", "utf8");

interface LaneRow {
  readonly lane: number;
  readonly constant: string;
  readonly objectId: string;
}

/** The rows of `16` §12.1's table: `| 7 | \`ENEMY_FAST\` | \`fast_skitter\` |`. */
function designLanes(): LaneRow[] {
  const start = DOC.indexOf("### 12.1 Mesh-kind lanes");
  const end = DOC.indexOf("### 12.2 ");
  if (start < 0 || end < 0) throw new Error("16 §12.1 not found");
  return [
    ...DOC.slice(start, end).matchAll(/^\|\s*(\d+)\s*\|\s*`([A-Z_]+)`\s*\|\s*`([a-z_]+)`/gm),
  ].map((m) => ({ lane: Number(m[1]), constant: m[2]!, objectId: m[3]! }));
}

describe("16 §12.1: the mesh-kind lanes", () => {
  it("parses the twenty-eight design rows (non-vacuous)", () => {
    expect(designLanes()).toHaveLength(28);
  });

  it("MESH_KIND holds exactly the design's constants at the design's values", () => {
    const fromDesign = Object.fromEntries(designLanes().map((r) => [r.constant, r.lane]));
    expect({ ...MESH_KIND }).toEqual(fromDesign);
  });

  it("lane values are the contiguous integers 0..27, each used once", () => {
    const values = Object.values(MESH_KIND).sort((a, b) => a - b);
    expect(values).toEqual(Array.from({ length: 28 }, (_, i) => i));
  });

  it("lanes 0-6 keep their P1 values (append-only)", () => {
    expect([
      MESH_KIND.UNSPECIFIED_OR_PROJECTILE,
      MESH_KIND.ENEMY_BASIC,
      MESH_KIND.ENEMY_ELITE,
      MESH_KIND.BOSS,
      MESH_KIND.PLAYER,
      MESH_KIND.XP_ORB,
      MESH_KIND.HEAL_GLOBE,
    ]).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("no second lane table exists in src/ (one owner)", () => {
    const sites: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (
          /\.(ts|tsx)$/.test(name) &&
          /\bENEMY_TREASURE\s*:\s*\d/.test(readFileSync(path, "utf8"))
        )
          sites.push(path);
      }
    };
    walk("src");
    expect(sites).toEqual(["src/core/contracts/mesh-kind.ts"]);
  });
});
