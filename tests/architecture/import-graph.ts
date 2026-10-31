// Import-graph parser for the architecture tests (14-testing.md §10).
//
// Parses the static ES `import` surface from source with the TypeScript
// compiler API -- no bundler, no DOM, no WebGL (10-modules.md §6.3). This is
// deliberately independent of dependency-cruiser: it exists so a violation
// fails a *named* test, and so the rules hold even if a runner forgets to wire
// dependency-cruiser (10 §6.3, 14 §10).
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, dirname, resolve as resolvePath } from "node:path";
import ts from "typescript";

export type Edge = {
  /** Repo-relative POSIX path of the importing file, e.g. `src/render/scene/canvas-host.ts`. */
  from: string;
  /** Repo-relative POSIX path the specifier resolves to, e.g. `src/sim/index.ts`. */
  to: string;
  /** The literal module specifier, unmodified. */
  specifier: string;
  /** True when the whole declarator is `import type` or every specifier is `type`. */
  typeOnly: boolean;
};

/** Layer names, lowest first (10-modules.md §2.1). */
export const LAYERS = ["core", "content", "sim", "services", "render", "ui", "app"] as const;
export type Layer = (typeof LAYERS)[number];

const LAYER_RE: Array<[RegExp, Layer]> = [
  [/^src\/core\//, "core"],
  [/^src\/content\//, "content"],
  [/^src\/sim\//, "sim"],
  [/^src\/services\//, "services"],
  [/^src\/render\//, "render"],
  [/^src\/ui\//, "ui"],
  [/^src\/app\//, "app"],
];

/**
 * The layer a repo-relative POSIX path belongs to. A path outside `src/` (there
 * are none, since the glob is `src/**`) falls back to `app`, matching
 * 10-modules.md §6.3's `layerOf`.
 */
export function layerOf(p: string): Layer {
  return LAYER_RE.find(([re]) => re.test(p))?.[1] ?? "app";
}

function toPosix(p: string): string {
  return p.split("\\").join("/");
}

// Every TypeScript source file under `src`, repo-relative POSIX, sorted for determinism.
// Files whose basename starts with `__` are negatives planted by the negative
// control (or by a developer) and are excluded from the graph, so a planted
// fixture can never race an ordinary test run that reads the tree.
export function sourceFiles(root = "src"): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name) && !entry.name.startsWith("__")) {
        out.push(toPosix(relative(".", full)));
      }
    }
  };
  walk(root);
  return out.sort();
}

function hasExtension(spec: string): boolean {
  return /\.(ts|tsx|js|jsx|json)$/.test(spec);
}

/**
 * Resolve a specifier from a file to a repo-relative POSIX path. `@/x` maps to
 * `src/x` (tsconfig `paths`); a relative specifier joins the file's directory.
 * Extensionless specifiers are resolved against the filesystem (append
 * `.ts`/`.tsx`, then `/index.ts`/`/index.tsx`) so a barrel target is named
 * exactly. An unresolvable specifier is returned as its best textual guess --
 * the tests report it rather than silently dropping it.
 */
export function resolveSpecifier(fromFile: string, spec: string): string {
  let base: string;
  if (spec.startsWith("@/")) base = join("src", spec.slice(2));
  else if (spec.startsWith(".")) base = resolvePath(dirname(fromFile), spec);
  else return spec; // bare package specifier (node_modules) -- not a project edge

  if (hasExtension(spec)) return toPosix(base);

  for (const cand of [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ]) {
    const rel = toPosix(relative(".", cand));
    try {
      readFileSync(rel);
      return rel;
    } catch {
      // try the next candidate
    }
  }
  return toPosix(base);
}

/** Parse one file's static import/export declarations into edges. */
export function fileEdges(fromFile: string): Edge[] {
  const text = readFileSync(fromFile, "utf8");
  const sf = ts.createSourceFile(
    fromFile,
    text,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ false,
    fromFile.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const edges: Edge[] = [];
  const visit = (node: ts.Node): void => {
    const isImport = ts.isImportDeclaration(node);
    const isExport = ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined;
    if (isImport || isExport) {
      const decl = node as ts.ImportDeclaration | ts.ExportDeclaration;
      const specNode = decl.moduleSpecifier;
      if (specNode && ts.isStringLiteral(specNode)) {
        const spec = specNode.text;
        if (spec.startsWith("@/") || spec.startsWith(".")) {
          const { typeOnly } = typeOnlyOf(decl);
          edges.push({
            from: fromFile,
            to: resolveSpecifier(fromFile, spec),
            specifier: spec,
            typeOnly,
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return edges;
}

function typeOnlyOf(decl: ts.ImportDeclaration | ts.ExportDeclaration): { typeOnly: boolean } {
  if (ts.isExportDeclaration(decl)) {
    return { typeOnly: decl.isTypeOnly === true };
  }
  // `import type { … }` -- the whole clause is type-only.
  if (decl.importClause?.isTypeOnly === true) return { typeOnly: true };
  // `import { type A, type B }` -- per-specifier `type` counts too (IR-5a): the
  // declarator imports nothing at runtime.
  const bindings = decl.importClause?.namedBindings;
  if (bindings && ts.isNamedImports(bindings)) {
    const elems = bindings.elements;
    if (elems.length > 0 && elems.every((e) => e.isTypeOnly)) return { typeOnly: true };
  }
  return { typeOnly: false };
}

// The whole graph over the `src` tree, excluding the architecture test tree.
export function importEdges(files: string[] = sourceFiles()): Edge[] {
  const edges: Edge[] = [];
  for (const f of files) edges.push(...fileEdges(f));
  return edges;
}

/** First cycle in the directed edge list, or null. Edges are `from -> to` file pairs. */
export function findCycle(edges: Edge[]): string[] | null {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.from) ?? [];
    list.push(e.to);
    adj.set(e.from, list);
  }
  const WHITE = 0;
  const GREY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  const stack: string[] = [];

  const dfs = (node: string): string[] | null => {
    color.set(node, GREY);
    stack.push(node);
    for (const next of adj.get(node) ?? []) {
      const c = color.get(next) ?? WHITE;
      if (c === GREY) return stack.slice(stack.indexOf(next)).concat(next);
      if (c === WHITE) {
        const found = dfs(next);
        if (found) return found;
      }
    }
    color.set(node, BLACK);
    stack.pop();
    return null;
  };

  for (const node of adj.keys()) {
    if ((color.get(node) ?? WHITE) === WHITE) {
      const found = dfs(node);
      if (found) return found;
    }
  }
  return null;
}
