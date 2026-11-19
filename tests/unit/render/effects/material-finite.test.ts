/**
 * Rule protected: R-29.13 (every value the effect shaders write is finite). GLSL leaves
 * `pow(x, y)` undefined for `x < 0`, and a real GPU returns NaN; one NaN pixel in the HDR target
 * becomes a black frame once the bloom blurs it. So every `pow()` base in the effect vertex and
 * fragment shaders is clamped at 0 where it is computed: it is `max(x, 0)` or `clamp(x, 0, hi)`,
 * or a local every declaration of which is one. The headless suite has no GPU, so the shader text
 * is what is checked.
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

/** The name and top-level arguments of `expr` when it is one whole call, else null. */
function call(expr: string): { fn: string; args: string[] } | null {
  const head = /^(\w+)\(/.exec(expr);
  if (!head) return null;
  const args: string[] = [];
  let depth = 0;
  let from = head[0].length;
  for (let i = from; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === "(") depth += 1;
    else if (ch === "," && depth === 0) {
      args.push(expr.slice(from, i).trim());
      from = i + 1;
    } else if (ch === ")") {
      if (depth > 0) depth -= 1;
      else {
        args.push(expr.slice(from, i).trim());
        return i === expr.length - 1 ? { fn: head[1]!, args } : null;
      }
    }
  }
  return null;
}

const ZERO = /^0(\.0*)?$/;

/** `max(x, 0)` or `clamp(x, 0, hi)`, written in place or as every declaration of a local. */
function clampedAtZero(base: string, src: string): boolean {
  const exprs = /^\w+$/.test(base)
    ? [...src.matchAll(new RegExp(`float ${base} = ([^;]+);`, "g"))].map((m) => m[1]!.trim())
    : [base];
  return (
    exprs.length > 0 &&
    exprs.every((expr) => {
      const c = call(expr);
      if (c?.fn === "max") return c.args.length === 2 && ZERO.test(c.args[1]!);
      if (c?.fn === "clamp") return c.args.length === 3 && ZERO.test(c.args[1]!);
      return false;
    })
  );
}

describe("effect shaders write finite values — R-29.13", () => {
  it("R-29.13: the shader's PI rounds past pi, so sin(PI * 1.0) is negative", () => {
    const src = materialFor("ring", new Texture()).fragmentShader;
    const pi = Number(/const float PI = ([\d.]+);/.exec(src)![1]);
    expect(Math.sin(Math.fround(pi))).toBeLessThan(0);
  });

  it("R-29.13: every pow() base in every family, vertex and fragment, is clamped at 0", () => {
    const tex = new Texture();
    const bad: string[] = [];
    let seen = 0;
    for (const prim of VFX_PRIMS) {
      const m = materialFor(prim, tex);
      for (const src of [m.vertexShader, m.fragmentShader]) {
        for (const base of powBases(src)) {
          seen += 1;
          if (!clampedAtZero(base, src)) bad.push(`${prim}: pow(${base}, …)`);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect([...new Set(bad)]).toEqual([]);
  });

  it("R-29.13: no face normal or angle is taken of a vector that can be zero", () => {
    const tex = new Texture();
    for (const prim of VFX_PRIMS) {
      const src = materialFor(prim, tex).fragmentShader;
      expect(src).not.toMatch(/normalize\(cross\(/);
      for (const line of src
        .split("\n")
        .filter((l) => l.includes("atan(") && !l.trim().startsWith("//"))) {
        expect(line).toMatch(/length\(\w+\) > [\d.e-]+ \? atan\(/);
      }
    }
  });

  it("R-29.13: the check rejects a base that can go negative", () => {
    const src =
      "float ndv = clamp(x, 0.0, 1.0); float lo = clamp(x, -1.0, 1.0); float k = pow(sin(PI * t), 0.8)" +
      " * pow(ndv, 2.0) * pow(max(y, -1.0), 2.0) * pow(max(y, 0.0), 2.0) * pow(lo, 2.0)" +
      " * pow(max(y, 0.0) - 1.0, 2.0) * pow(clamp(y, 0.0, 1.0), 2.0)";
    const verdicts = powBases(src).map((b) => clampedAtZero(b, src));
    expect(verdicts).toEqual([false, true, false, true, false, false, true]);
  });
});
