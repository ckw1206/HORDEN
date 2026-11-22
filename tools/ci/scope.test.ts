/**
 * The CI scope classifier (`tools/ci/scope.sh`, `DECISIONS.md` D-596): which jobs and vitest
 * projects a change's files run. Each case pins both flags, so a classifier that always answers
 * the same (or is emptied) fails at least one case.
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./scope.sh", import.meta.url));

function classify(paths: readonly string[]): { code: boolean; balance: boolean } {
  const r = spawnSync("bash", [SCRIPT], { input: paths.join("\n"), encoding: "utf8" });
  expect(r.status, r.stderr).toBe(0);
  const out = Object.fromEntries(
    r.stdout
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  ) as Record<string, string>;
  expect(Object.keys(out).sort()).toEqual(["balance", "code"]);
  return { code: out.code === "true", balance: out.balance === "true" };
}

describe("CI scope classification (D-596)", () => {
  it("a docs-only change runs neither the code gates nor the balance gates", () => {
    expect(classify(["docs/design/01-core-rules.md", "README.md", "src/ui/root/kit/icons/NOTICE.md"])).toEqual({
      code: false,
      balance: false,
    });
  });

  it("a UI-only change runs the code gates but not the balance gates", () => {
    expect(classify(["src/ui/hud/hud.tsx", "src/render/scene/post.ts", "docs/design/12-ui.md"])).toEqual({
      code: true,
      balance: false,
    });
  });

  it("a sim change runs everything", () => {
    expect(classify(["src/ui/hud/hud.tsx", "src/sim/index.ts"])).toEqual({ code: true, balance: true });
    expect(classify(["src/content/balance/difficulty-constants.ts"])).toEqual({ code: true, balance: true });
    expect(classify(["tests/harness/play-bot.ts"])).toEqual({ code: true, balance: true });
    expect(classify(["src/app/run/create-run-sim.ts"])).toEqual({ code: true, balance: true });
  });

  it("a CI workflow, classifier, config or lockfile change runs everything", () => {
    for (const path of [
      ".github/workflows/ci.yml",
      "tools/ci/scope.sh",
      "vitest.config.ts",
      "package.json",
      "pnpm-lock.yaml",
    ]) {
      expect(classify([path]), path).toEqual({ code: true, balance: true });
    }
  });

  it("an empty diff is unknown and runs everything", () => {
    expect(classify([])).toEqual({ code: true, balance: true });
    expect(classify(["", ""])).toEqual({ code: true, balance: true });
  });

  it("a path outside every listed scope counts as code", () => {
    expect(classify(["tools/glyphs/build.mjs"])).toEqual({ code: true, balance: false });
    expect(classify([".github/workflows/browser.yml"])).toEqual({ code: true, balance: false });
  });
});
