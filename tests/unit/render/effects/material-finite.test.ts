/**
 * Rule protected: R-29.13 (every value the effect shaders write is finite). GLSL leaves
 * `pow(x, y)` undefined for `x < 0`, and a real GPU returns NaN; one NaN pixel in the HDR target
 * becomes a black frame once the bloom blurs it. So every `pow()` base in the effect fragment
 * shader is clamped at 0 where it is computed: it opens with `max(` or `clamp(`, or is a local
 * declared from one. The headless suite has no GPU, so the shader text is what is checked.
 */
import { describe, expect, it } from "vitest";
import { Texture } from "three";
import { materialFor } from "@/render/effects/material";
import { VFX_PRIMS } from "@/render/effects";

/** The first argument of every `pow(` call in `src`, read up to its top-level comma. */
function powBases(src: string): string[] {
  const out: string[] = [];
  for (let at = src.indexOf("pow("); at >= 0; at = src.indexOf("pow(", at + 4)) {
    let depth = 0;
    let i = at + 4;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      else if (ch === "," && depth === 0) break;
    }
    out.push(src.slice(at + 4, i).trim());
  }
  return out;
}

function clampedAtZero(base: string, src: string): boolean {
  if (/^(max|clamp)\(/.test(base)) return true;
  if (!/^\w+$/.test(base)) return false;
  return new RegExp(`float ${base} = (max|clamp)\\(`).test(src);
}

describe("effect shaders write finite values — R-29.13", () => {
  it("R-29.13: the shader's PI rounds past pi, so sin(PI * 1.0) is negative", () => {
    const src = materialFor("ring", new Texture()).fragmentShader;
    const pi = Number(/const float PI = ([\d.]+);/.exec(src)![1]);
    expect(Math.sin(Math.fround(pi))).toBeLessThan(0);
  });

  it("R-29.13: every pow() base in every family is clamped at 0", () => {
    const tex = new Texture();
    const bad: string[] = [];
    let seen = 0;
    for (const prim of VFX_PRIMS) {
      const src = materialFor(prim, tex).fragmentShader;
      for (const base of powBases(src)) {
        seen += 1;
        if (!clampedAtZero(base, src)) bad.push(`${prim}: pow(${base}, …)`);
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect([...new Set(bad)]).toEqual([]);
  });

  it("R-29.13: the check rejects a base that can go negative", () => {
    const src = "float ndv = clamp(x, 0.0, 1.0); float k = pow(sin(PI * t), 0.8) * pow(ndv, 2.0);";
    const verdicts = powBases(src).map((b) => clampedAtZero(b, src));
    expect(verdicts).toEqual([false, true]);
  });
});
