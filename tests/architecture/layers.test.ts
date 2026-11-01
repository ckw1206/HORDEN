// 10-modules.md §6.3 / 14-testing.md §10 -- the architecture test.
//
// Parses the import graph from source (not the bundler) and asserts the same
// rules dependency-cruiser carries, so a violation fails a named test with a
// readable message. Rules cite their `10` §5 ID.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import {
  importEdges,
  layerOf,
  sourceFiles,
  findCycle,
  type Edge,
  type Layer,
} from "./import-graph";

function toPosix(p: string): string {
  return p.split("\\").join("/");
}

// Every `src` tree `index.ts` barrel path.
function barrels(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "index.ts" || entry.name === "index.tsx") {
        out.push(toPosix(relative(".", full)));
      }
    }
  };
  walk("src");
  return out.sort();
}

// The layer-pair allow-list (10 §6.3). This map CANNOT express "type-only",
// "from ui/sim-bridge only" or "to sim/index only" -- those three constraints
// belong to the IR-5a test below, which is what actually enforces IR-5's
// carve-out. ui to sim is listed DELIBERATELY: the pair map stays permissive,
// the per-edge test stays strict. Neither may be relaxed.
const ALLOWED: Record<Layer, ReadonlySet<Layer>> = {
  core: new Set(["core"]),
  content: new Set(["core", "content"]),
  sim: new Set(["core", "content", "sim"]),
  services: new Set(["core", "content", "services", "sim"]),
  render: new Set(["core", "content", "services", "render", "sim"]),
  ui: new Set(["core", "content", "services", "render", "ui", "sim"]),
  app: new Set(["core", "content", "sim", "services", "render", "ui", "app"]),
};

// LANE_D -- the three kinds 02 §8.2 lists under "Durable outcomes". 02 owns the
// membership; this list mirrors it (10 §6.3).
const LANE_D = ["RunResultCommitted", "MetaUpgradePurchased", "CreatureUnlocked"] as const;

const edges: Edge[] = importEdges(sourceFiles());

function fmt(list: Edge[]): string {
  return list.map((e) => [e.from, e.specifier, e.to].join(" ")).join("\n");
}

describe("architecture -- layer boundaries (10 §5, IR-0…IR-12)", () => {
  it("IR-0…IR-6: every edge respects the layer allow-list", () => {
    const bad = edges.filter((e) => !ALLOWED[layerOf(e.from)].has(layerOf(e.to)));
    expect(bad, fmt(bad)).toEqual([]);
  });

  it("IR-5/IR-5a: only ui/sim-bridge may reach sim, and only type-only from sim/index", () => {
    const uiToSim = edges.filter((e) => layerOf(e.from) === "ui" && layerOf(e.to) === "sim");
    const bad = uiToSim.filter(
      (e) =>
        !e.from.startsWith("src/ui/sim-bridge/") || // IR-5: nobody else in ui
        e.to !== "src/sim/index.ts" || // IR-5a: only the barrel
        !e.typeOnly, // IR-5a: no runtime value
    );
    expect(bad, fmt(bad)).toEqual([]);
  });

  it("IR-3a: services reach sim only type-only and only through sim/index", () => {
    const svcToSim = edges.filter((e) => layerOf(e.from) === "services" && layerOf(e.to) === "sim");
    const bad = svcToSim.filter((e) => e.to !== "src/sim/index.ts" || !e.typeOnly);
    expect(bad, fmt(bad)).toEqual([]);
  });

  it("IR-4: render reaches sim only through sim/index", () => {
    const renderToSim = edges.filter(
      (e) => layerOf(e.from) === "render" && layerOf(e.to) === "sim",
    );
    const bad = renderToSim.filter((e) => e.to !== "src/sim/index.ts");
    expect(bad, fmt(bad)).toEqual([]);
  });

  it("IR-4a: lane D has exactly one producer -- services/save", () => {
    const emitters = edges.filter(
      (e) =>
        /^src\/(sim|services)\//.test(e.from) &&
        !e.from.startsWith("src/services/save/") &&
        LANE_D.some((k) => readFileSync(e.from, "utf8").includes(`"${k}"`)),
    );
    expect(
      emitters.map((e) => e.from),
      "only services/save may emit a lane-D event",
    ).toEqual([]);
  });

  it("IR-4a: L1 content and L2 sim never name a lane-D event", () => {
    const subscribers = edges.filter(
      (e) =>
        /^src\/(sim|content)\//.test(e.from) &&
        LANE_D.some((k) => readFileSync(e.from, "utf8").includes(`"${k}"`)),
    );
    expect(
      subscribers.map((e) => e.from),
      "a sim/content dependency on a durable outcome breaks the replay contract (R-16.3, R-16.5)",
    ).toEqual([]);
  });

  it("IR-4a: every lane-D payload is declared and carries no tick", () => {
    const declarations = readFileSync("src/core/events/index.ts", "utf8");
    for (const k of LANE_D) {
      // Locate each kind by its PAYLOAD DECLARATION, not by the union member
      // (which carries no fields) and not by a group heading. `core/events`
      // declares payloads as properties of the `EventPayload` type literal
      // (`Kind: { … };`), so match that property and stop at the next property,
      // closing brace or declaration. A missing anchor is a failure, never a
      // silent pass (the vacuity bug this test replaces).
      const declRe = new RegExp(String.raw`\b${k}\s*:\s*\{[\s\S]*?\};`);
      const m = declarations.match(declRe);
      expect(
        m,
        `${k} has no payload declaration in src/core/events/index.ts \u2014 ` +
          `IR-4a cannot be verified against a payload that is not declared there`,
      ).not.toBeNull();
      const body = m![0];
      expect(
        body.length,
        `${k}'s declaration anchor is too short to be substantive`,
      ).toBeGreaterThan(20);
      expect(
        body,
        `${k} is a lane-D event and must carry no \`tick\` (02 \u00a78.1.1)`,
      ).not.toMatch(/\btick\b/);
    }
  });

  it("IR-7/IA-2: nobody imports an internal/ subtree", () => {
    const bad = edges.filter((e) => /\/internal\//.test(e.to));
    expect(bad.map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("IA-1: every cross-layer import terminates at a barrel (…/index.ts)", () => {
    const bad = edges.filter(
      (e) =>
        layerOf(e.from) !== layerOf(e.to) &&
        !/\/index\.ts$/.test(e.to) &&
        !/^src\/app\/(main\.tsx|App\.tsx)$/.test(e.to),
    );
    expect(bad.map((e) => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("IR-8: the import graph is acyclic", () => {
    const cycle = findCycle(edges);
    expect(cycle, cycle ? `cycle: ${cycle.join(" → ")}` : "").toBeNull();
  });

  it("IR-9: sim/content contain no banned source tokens", () => {
    // Scans CODE, not prose. A doc comment that names a banned token to record
    // its absence — `"no Math.random, no wall clock"` — is the recommended way to
    // document `AGENTS.md` §4 compliance, and a raw text match on the whole file
    // flags exactly the files that document the rule best. It fired on
    // `sim/world/ground.ts`, then on `sim/session/session-fsm.ts` and
    // `sim/stage/stage-fsm.ts`; all three were comments.
    //
    // ESLint already enforces this rule by AST (`no-restricted-globals` /
    // `no-restricted-syntax` in `.eslintrc.cjs`) and is comment-blind by
    // construction. This check stays because it is a cheap second net over a
    // different mechanism — but it must not be *weaker* than the rule it backs by
    // reporting a violation where there is none. Stripping comments makes it
    // strictly more precise: every real use still matches, and prose no longer
    // does. The negative control in `clock-determinism-lint.test.ts` plants a
    // genuine `Date.now()` in code, which still fails this.
    const offenders = sourceFiles("src")
      .filter((f) => /^src\/(sim|content)\//.test(f))
      .filter((f) =>
        /Math\.random|Date\.now|performance\.now|setTimeout|setInterval/.test(
          stripComments(readFileSync(f, "utf8")),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("§4.1: no wildcard re-exports in any barrel", () => {
    const offenders = barrels().filter((f) => /export\s+\*\s+from/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});

/**
 * Remove `//` line comments and `/* … *\/` block comments from TypeScript source,
 * so a text scan sees code only.
 *
 * Written as a single left-to-right pass rather than a regex, because a regex
 * cannot tell a comment from the inside of a string: `"https://x"` contains `//`,
 * and `"/*"` contains a block-comment opener. A single pass tracks which of the
 * three states — code, line comment, block comment, string, template — it is in,
 * so each byte is classified once and no state can be entered spuriously.
 *
 * Deliberately does NOT strip string contents: a real `Date.now()` call inside
 * code is what the caller is looking for, and a string mentioning it (a lint
 * message, a doc URL) does not execute. Leaving strings intact keeps the check
 * strictly about executable occurrences.
 */
function stripComments(source: string): string {
  let out = "";
  let i = 0;
  const n = source.length;

  while (i < n) {
    const ch = source[i]!;
    const next = source[i + 1];

    // Line comment: skip to end of line, keep the newline so line-based
    // reasoning elsewhere is unaffected.
    if (ch === "/" && next === "/") {
      while (i < n && source[i] !== "\n") i++;
      continue;
    }

    // Block comment: skip to the closing delimiter, or to EOF if unterminated.
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i += 2;
      continue;
    }

    // String / template literal: copy verbatim, honouring backslash escapes, so
    // a `//` or `/*` inside one is never mistaken for a comment.
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = source[i]!;
        out += c;
        i++;
        if (c === "\\") {
          if (i < n) {
            out += source[i]!;
            i++;
          }
          continue;
        }
        if (c === quote) break;
      }
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}
