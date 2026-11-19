import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as animation from "@/render/scene/player-animation";
import { BASE_CLIPS, LAYER_CLIPS, PLAYER_CLIPS } from "@/render/scene/player-animation";
import { ABILITY_DEFS } from "@/content/abilities";
import { skillActionKind } from "@/render/scene/skill-action";

/**
 * R-27.15 (R-27.9 to R-27.14) pins every constant of R-27.9 to R-27.14 to the table in the rulebook, so a value
 * changed in `src` without the rulebook (or the other way round) fails here.
 */

const RULES = readFileSync("docs/design/01-core-rules.md", "utf8");
const START = RULES.indexOf("**R-27.15");
const TABLE = RULES.slice(START, RULES.indexOf("## Deferred (needs a decision)", START));
const ROWS = [...TABLE.matchAll(/^\| `(ANIM_[A-Z_]+)` \| ([^|]+) \|/gm)].map(
  (m) => [m[1]!, m[2]!.trim()] as const,
);

/** A table cell as numbers: `27/28`, `0.30, 0.35, 0.35` or `ground 0.15, jump_start 0.06`. */
function cell(text: string): number | readonly number[] | Record<string, number> {
  if (/[a-z]/.test(text)) {
    return Object.fromEntries(
      text.split(",").map((p) => [p.trim().split(" ")[0]!, Number(p.trim().split(" ")[1])]),
    );
  }
  const nums = text.split(",").map((p) => {
    const [n, d] = p.trim().split("/");
    return d === undefined ? Number(n) : Number(n) / Number(d);
  });
  return nums.length === 1 ? nums[0]! : nums;
}

describe("R-27.15 constants", () => {
  it("R-27.15: lists every ANIM_ constant the module exports, and no other", () => {
    const exported = Object.keys(animation).filter((k) => k.startsWith("ANIM_"));
    expect(ROWS.map(([name]) => name).sort()).toEqual(exported.sort());
  });

  it.each(ROWS)("%s equals the rulebook's %s", (name, value) => {
    const actual = (animation as unknown as Record<string, unknown>)[name];
    const want = cell(value);
    if (typeof want === "number") expect(actual).toBeCloseTo(want, 12);
    else if (Array.isArray(want)) {
      expect(Array.from(actual as number[])).toEqual(want);
    } else expect(actual).toEqual(want);
  });

  it("the spine shares sum to one and the backward switch has a dead band (R-27.12)", () => {
    expect(animation.ANIM_WARP_SPINE_SHARE.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(animation.ANIM_WARP_BACKWARD_ENTER_DEG).toBeGreaterThan(
      animation.ANIM_WARP_BACKWARD_EXIT_DEG,
    );
  });
});

describe("R-27.14 which clip a skill plays", () => {
  it("melee arcs and projectiles attack, every other delivery casts, for every skill in the content", () => {
    for (const def of ABILITY_DEFS) {
      const want =
        def.deliveryKind === "melee_arc" || def.deliveryKind === "projectile" ? "attack" : "cast";
      expect(skillActionKind(def.id), def.id).toBe(want);
    }
    expect(new Set(ABILITY_DEFS.map((d) => skillActionKind(d.id)))).toEqual(
      new Set(["attack", "cast"]),
    );
  });

  it("a skill the content does not know plays the attack", () => {
    expect(skillActionKind("no_such_skill")).toBe("attack");
  });
});

describe("R-27.9 clip names", () => {
  it("the base and layer clips are the twelve clips of a player class", () => {
    expect(PLAYER_CLIPS).toHaveLength(12);
    expect(new Set([...BASE_CLIPS, ...LAYER_CLIPS]).size).toBe(12);
  });
});
