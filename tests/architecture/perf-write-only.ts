// The `PerfCounters` write-only detector (`13-performance.md` §11.2/§11.4,
// `R-16.3`; `14` §10, `AGENTS.md` §3).
//
// `13` §11.2: sim systems *"increment plain counters… they never read a metric,
// never branch on frame time, never let measured cost change behaviour."* The
// rule had no check — T30's review inserted a function that read a counter and
// branched on it, and every architecture test still passed. This detector is
// that missing check.
//
// It uses the `typescript` compiler API (already a dev dependency) rather than a
// regex, so it classifies a member access by its **syntactic position**: a
// counter member is a **write** when it is the target of an assignment or a
// `++`/`--`, and a **read** otherwise. A read is a violation. The detector is a
// heuristic — a cast or an aliased copy could slip past — but it is the check
// `AGENTS.md` §3 requires and is proven non-vacuous in both directions by
// `perf-write-only.test.ts`.
import ts from "typescript";
import { PERF_COUNTER_KEYS as CORE_PERF_COUNTER_KEYS } from "@/core/perf";

/**
 * The counter member names, **derived from the owner** rather than hand-copied.
 *
 * This list used to be a second, hand-maintained copy of
 * `core/perf/perf-counters.ts`'s `PERF_COUNTER_KEYS`, and the copy is how
 * `hotPathAllocs` survived as a policed name long after nothing wrote it: the
 * detector would have kept flagging reads of a counter that could not exist,
 * while the real drift (a declared counter with no writer) sat outside every
 * check. `AGENTS.md` §1 gives the shared artifact one owner; a copy is a
 * divergence waiting to happen. Importing the owner means a counter added or
 * removed there is policed here in the same change, with no second edit.
 */
export const PERF_COUNTER_KEYS: readonly string[] = [...CORE_PERF_COUNTER_KEYS];

/** Assignment and update operators that make a member a **write** target. */
const WRITE_OPERATORS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
]);

/** A counter read found in a sim source file. */
export interface CounterRead {
  readonly file: string;
  readonly line: number;
  /** The full member expression, e.g. `perf.activeEntities`. */
  readonly text: string;
}

const KEYS = new Set(PERF_COUNTER_KEYS);

/** The counter member name a property/element access names, or `null`. */
function counterMember(node: ts.Node): string | null {
  if (ts.isPropertyAccessExpression(node) && KEYS.has(node.name.text)) return node.name.text;
  if (
    ts.isElementAccessExpression(node) &&
    node.argumentExpression !== undefined &&
    ts.isStringLiteralLike(node.argumentExpression) &&
    KEYS.has(node.argumentExpression.text)
  ) {
    return node.argumentExpression.text;
  }
  return null;
}

/**
 * Whether a counter member access is a **write**: the direct target of an
 * assignment (`perf.x = …`, `perf.x += …`) or of a `++`/`--`. A call such as
 * `recordPerf(perf)` names the object, not a member, so it is out of scope here.
 */
function isWriteTarget(node: ts.PropertyAccessExpression | ts.ElementAccessExpression): boolean {
  const parent = node.parent;
  if (ts.isBinaryExpression(parent)) {
    return parent.left === node && WRITE_OPERATORS.has(parent.operatorToken.kind);
  }
  if (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) {
    return (
      parent.operand === node &&
      (parent.operator === ts.SyntaxKind.PlusPlusToken ||
        parent.operator === ts.SyntaxKind.MinusMinusToken)
    );
  }
  return false;
}

/**
 * Detect reads of a `PerfCounters` member in one source file's text. Returns one
 * entry per read; `file` is a display path only.
 */
export function detectCounterReads(file: string, source: string): CounterRead[] {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const found: CounterRead[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      if (counterMember(node) !== null && !isWriteTarget(node)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        found.push({ file, line: line + 1, text: node.getText(sourceFile) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/** The read-side names a sim file must never reach (the cast residual backstop). */
const READ_SIDE_NAMES: readonly RegExp[] = [
  /\bPerfCountersStore\b/, // the concrete read-capable class (`snapshot`)
  /\bsnapshotPerfCounters\b/, // the L0 snapshot helper
  /\.snapshot\s*\(/, // the store's read method
];

/**
 * Detect a sim file reaching the **read side** of the profiler (`13` §11.4,
 * `R-16.3`). The type system already makes a read through `sim.perf`
 * impossible; this is the backstop for the one residual class — an explicit `as`
 * cast or a direct import of the read-capable shape. `createPerfCountersStore`
 * and `PerfCounterSink` (the legal write surface) are not matched: the `\b`
 * anchors keep the substring inside `createPerfCountersStore` out.
 */
export function detectReadSideEscapes(file: string, source: string): CounterRead[] {
  const found: CounterRead[] = [];
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) continue;
    if (READ_SIDE_NAMES.some((re) => re.test(line))) {
      found.push({ file, line: i + 1, text: line.trim() });
    }
  }
  return found;
}
