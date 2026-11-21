// Workflow files name no host (`docs/design/DECISIONS.md` D-564): the runner labels, the shard
// limit and any device come from repository variables, so the same files run on a self-hosted
// runner and on a GitHub-hosted one. A line fails here when it holds an absolute host path under
// `/home/`, `/opt/`, `/var/`, `/srv/`, `/mnt/` or `/dev/` (`/dev/null` excepted), a bind mount of
// an absolute host path (`-v`, `--volume`, `--mount` with an absolute source) or a `volumes:`
// key, one of the container options `--device`, `--gpus`, `--group-add` or `--privileged`, a
// literal `max-parallel` number, the label `self-hosted`, or a `runs-on` that does not read
// `CI_RUNNER_LABELS` with the `ubuntu-latest` default. The control cases keep the detector live
// in both directions (`AGENTS.md` §6).
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const WORKFLOWS = resolve(__dirname, "../../.github/workflows");

const RUNS_ON = `runs-on: \${{ fromJSON(inputs.runner == 'ubuntu-latest' && '["ubuntu-latest"]' || vars.CI_RUNNER_LABELS || '["ubuntu-latest"]') }}`;

const FORBIDDEN: readonly (readonly [string, RegExp])[] = [
  ["host path", /\/(?:home|opt|var|srv|mnt)\/|\/dev\/(?!null\b)/],
  ["host bind mount", /(?:^|\s)(?:-v|--volume)[\s=]+["']?\/|--mount\b.*\b(?:source|src)=["']?\//],
  ["container volumes", /^-?\s*volumes:/],
  ["host container option", /--(?:device|gpus|group-add|privileged)\b/],
  ["literal max-parallel", /^max-parallel:\s*["']?\d/],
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

/**
 * The browser shard name `verified` reads a verdict from (D-564, "Verdict reuse"): a dispatch's
 * `gpu_args` or `container_options` input marks it, and so does a `runner=ubuntu-latest` dispatch
 * that sets aside a configured runner, device or GPU switches (that run renders in software). The
 * repository variables never mark it on their own, so a push run and a dispatch run on the
 * configured host compare like with like.
 */
const RUNNER_OVERRIDE =
  "(inputs.runner == 'ubuntu-latest' && (vars.CI_RUNNER_LABELS || vars.CI_CONTAINER_OPTIONS || vars.CI_BROWSER_GPU_ARGS))";
const BROWSER_SHARD_NAME =
  "name: browser (${{ matrix.name }}${{ (inputs.gpu_args || inputs.container_options || " +
  RUNNER_OVERRIDE +
  ") && ', host options' || '' }})";

/** The browser workflow's lines that name a shard job `browser (...)`, trimmed. */
function shardNames(yaml: string): string[] {
  return yaml
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("name: browser ("));
}

describe("the browser shard's verdict mark (D-564)", () => {
  it("marks a dispatch override and not the repository variables", () => {
    const names = shardNames(readFileSync(resolve(WORKFLOWS, "browser.yml"), "utf8"));
    expect(names).toEqual([BROWSER_SHARD_NAME]);
    // Every `vars.` read sits behind the `runner=ubuntu-latest` gate, which a push never meets.
    expect((names[0] as string).replace(RUNNER_OVERRIDE, "")).not.toMatch(/vars\./);
  });

  it("the check fails on a name that the variables mark, on a name with no mark, and on one without the runner mark", () => {
    const withVars =
      "    name: browser (${{ matrix.name }}${{ (inputs.gpu_args || inputs.container_options || vars.CI_BROWSER_GPU_ARGS) && ', host options' || '' }})";
    expect(shardNames(withVars)).not.toEqual([BROWSER_SHARD_NAME]);
    expect(shardNames("    name: browser (${{ matrix.name }})")).not.toEqual([BROWSER_SHARD_NAME]);
    const noRunnerMark =
      "    name: browser (${{ matrix.name }}${{ (inputs.gpu_args || inputs.container_options) && ', host options' || '' }})";
    expect(shardNames(noRunnerMark)).not.toEqual([BROWSER_SHARD_NAME]);
    expect(shardNames(`    ${BROWSER_SHARD_NAME}`)).toEqual([BROWSER_SHARD_NAME]);
  });
});

describe("workflow files name no host (D-564)", () => {
  it("flags host paths, mounts, host container options, a self-hosted label and a literal runs-on", () => {
    for (const dir of ["home", "opt", "var", "srv", "mnt", "dev"]) {
      expect(violations(`  path: /${dir}/deck/cache`), dir).toEqual(["1: host path"]);
    }
    expect(violations("  options: --ipc=host -v /data:/data")).toEqual(["1: host bind mount"]);
    expect(violations("  options: --volume=/data:/data")).toEqual(["1: host bind mount"]);
    expect(violations("  options: --mount type=bind,source=/data,target=/data")).toEqual([
      "1: host bind mount",
    ]);
    expect(violations("    volumes:")).toEqual(["1: container volumes"]);
    expect(violations("  options: --ipc=host --device /dev/dri/renderD128")).toEqual([
      "1: host path",
      "1: host container option",
    ]);
    expect(violations("  options: --gpus all")).toEqual(["1: host container option"]);
    expect(violations("  options: --group-add video")).toEqual(["1: host container option"]);
    expect(violations("  options: --privileged")).toEqual(["1: host container option"]);
    expect(violations("      max-parallel: 1")).toEqual(["1: literal max-parallel"]);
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
          "          if ! command -v curl >/dev/null; then",
          "      max-parallel: ${{ fromJSON(inputs.runner != 'ubuntu-latest' && vars.CI_BROWSER_MAX_PARALLEL || '256') }}",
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
