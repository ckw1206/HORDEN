// Workflow files name no host (`docs/design/DECISIONS.md` D-564): the runner labels, the shard
// limit and any device come from repository variables, so the same files run on a self-hosted
// runner and on a GitHub-hosted one. A host path, a `--device` option, a self-hosted label or a
// `runs-on` that does not read `CI_RUNNER_LABELS` with the `ubuntu-latest` default fails here.
// The control cases keep the detector live in both directions (`AGENTS.md` §6).
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const WORKFLOWS = resolve(__dirname, "../../.github/workflows");

const RUNS_ON = `runs-on: \${{ fromJSON(inputs.runner == 'ubuntu-latest' && '["ubuntu-latest"]' || vars.CI_RUNNER_LABELS || '["ubuntu-latest"]') }}`;

const FORBIDDEN: readonly (readonly [string, RegExp])[] = [
  ["host path", /\/(?:home|opt)\//],
  ["hard-coded device", /--device\b/],
  ["self-hosted label", /self-hosted/],
];

function violations(yaml: string): string[] {
  const found: string[] = [];
  const lines = yaml.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] as string).trim();
    for (const [name, pattern] of FORBIDDEN) {
      if (pattern.test(line)) found.push(`${i + 1}: ${name}`);
    }
    if (line.startsWith("runs-on:") && line !== RUNS_ON) found.push(`${i + 1}: runs-on`);
  }
  return found;
}

describe("workflow files name no host (D-564)", () => {
  it("flags a host path, a device, a self-hosted label and a literal runs-on", () => {
    expect(violations("  path: /home/deck/cache")).toEqual(["1: host path"]);
    expect(violations("  path: /opt/tools/bin")).toEqual(["1: host path"]);
    expect(violations("  options: --ipc=host --device /dev/dri/renderD128")).toEqual([
      "1: hard-coded device",
    ]);
    expect(violations("  runs-on: [self-hosted, Linux]")).toEqual([
      "1: self-hosted label",
      "1: runs-on",
    ]);
    expect(violations("  runs-on: ubuntu-latest")).toEqual(["1: runs-on"]);
    expect(violations("  runs-on: ${{ fromJSON(vars.CI_RUNNER_LABELS) }}")).toEqual(["1: runs-on"]);
  });

  it("passes the variable-driven forms", () => {
    expect(
      violations(
        [
          `    ${RUNS_ON}`,
          "      options: --ipc=host ${{ vars.CI_CONTAINER_OPTIONS }}",
          "          path: ~/.cache/ms-playwright",
          '      - run: echo "HOME=/github/home"',
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("every workflow file passes and reads its runner from the variable", () => {
    const files = readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(resolve(WORKFLOWS, file), "utf8");
      expect(violations(text), file).toEqual([]);
      expect(text.split(RUNS_ON).length - 1, file).toBeGreaterThan(0);
    }
  });
});
