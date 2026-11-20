/**
 * R-33.11: every on-screen key or button name comes from `InputPrompt`. A literal keycap
 * (`className="hz-key"` or a `<kbd`) outside `ui/root/kit` is a prompt that would not follow
 * the active input method. The dev-only admin overlay is the one allow-listed path (its
 * toggle key is a developer's, not the player's). Also holds the layer line of the pad code:
 * `services/input` imports no three, react or zustand (IR-10).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
}

const KEYCAP_HOME = "src/ui/root/kit/input-prompt.tsx";
const ALLOWED = [KEYCAP_HOME, "src/ui/admin/"];

describe("R-33.11 no literal keycaps", () => {
  it("R-33.11: no hz-key class name and no <kbd element outside the InputPrompt file and the admin overlay", () => {
    const offenders: string[] = [];
    for (const file of sources("src/ui")) {
      if (ALLOWED.some((a) => file.startsWith(a))) continue;
      const text = readFileSync(file, "utf8");
      if (!file.endsWith(".tsx")) continue;
      if (/className=["'{`][^"'}`]*\bhz-key\b/.test(text) || /<kbd[\s>]/.test(text)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("R-33.11: the check can fail: the home file does write a keycap", () => {
    expect(readFileSync(KEYCAP_HOME, "utf8")).toMatch(/<kbd/);
  });

  it("R-33.2: services/input, pad code included, imports no three, react or zustand", () => {
    const offenders: string[] = [];
    for (const file of sources("src/services/input")) {
      const imports = readFileSync(file, "utf8").match(/from\s+["']([^"']+)["']/g) ?? [];
      for (const line of imports) {
        if (/["'](three|react|react-dom|zustand)(\/[^"']*)?["']/.test(line))
          offenders.push(`${file}: ${line}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("R-33.2: the pad producer reads no clock and no unseeded randomness", () => {
    const banned = /Date\.now|performance\.now|new Date\(|Math\.random|requestAnimationFrame/;
    const offenders = sources("src/services/input")
      .filter((file) =>
        banned.test(readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")),
      )
      .sort();
    expect(offenders).toEqual([]);
  });

  it("R-33.3: the pad shaping uses no transcendental (sin, cos, atan2, pow)", () => {
    for (const file of ["stick-shape.ts", "pad-producer.ts"]) {
      const text = readFileSync(join("src/services/input/pad", file), "utf8").replace(
        /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
        "",
      );
      expect(text, file).not.toMatch(/Math\.(sin|cos|tan|atan2?|pow|exp|log)\b/);
    }
  });
});
