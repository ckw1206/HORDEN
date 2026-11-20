import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ENEMY_BAKE_FPS,
  MODEL_ENEMY_COARSE_TRIANGLES_MAX,
  MODEL_ENEMY_FACE_AHEAD_MIN_M,
  MODEL_ENEMY_FILE_BYTES_MAX,
  MODEL_ENEMY_TRIANGLES_MAX,
} from "@/render/models";
import { ENEMY_GHOST_SHRINK_FROM, ENEMY_HIT_BLEND_RAMP } from "@/render/scene";

/**
 * R-27.17 to R-27.19: each constant equals the value in the rulebook's table
 * (`docs/design/01-core-rules.md`), read from the table itself, so a value changed on one side
 * only fails here.
 */

const doc = readFileSync("docs/design/01-core-rules.md", "utf8");

/** The `(value, rule)` of the table row of `name`. */
function row(name: string): { value: number; rule: string } {
  const line = doc.split("\n").find((l) => l.startsWith(`| \`${name}\` |`));
  if (line === undefined) throw new Error(`no rulebook table row for ${name}`);
  const cells = line.split("|").map((c) => c.trim());
  return { value: Number(cells[2]), rule: cells[4]! };
}

describe("enemy model constants equal the rulebook table", () => {
  it.each([
    ["MODEL_ENEMY_TRIANGLES_MAX", MODEL_ENEMY_TRIANGLES_MAX, "R-27.17"],
    ["MODEL_ENEMY_COARSE_TRIANGLES_MAX", MODEL_ENEMY_COARSE_TRIANGLES_MAX, "R-27.17"],
    ["MODEL_ENEMY_FILE_BYTES_MAX", MODEL_ENEMY_FILE_BYTES_MAX, "R-27.17"],
    ["MODEL_ENEMY_FACE_AHEAD_MIN_M", MODEL_ENEMY_FACE_AHEAD_MIN_M, "R-27.17"],
    ["ENEMY_BAKE_FPS", ENEMY_BAKE_FPS, "R-27.18"],
    ["ENEMY_HIT_BLEND_RAMP", ENEMY_HIT_BLEND_RAMP, "R-27.19"],
    ["ENEMY_GHOST_SHRINK_FROM", ENEMY_GHOST_SHRINK_FROM, "R-27.19"],
  ] as const)("%s", (name, actual, rule) => {
    expect(row(name)).toEqual({ value: actual, rule });
  });

  it("the table reader fails on a name that is not in the table", () => {
    expect(() => row("ENEMY_NOT_A_RULE")).toThrow();
  });
});
