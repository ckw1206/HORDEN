// NS-1 detector (10-modules.md §9, 14-testing.md §10).
//
// 14 §10 names `ts-morph` for the AST test that flags a `switch` on a content
// `kind` outside its registry. `ts-morph` is not a Task 1 dependency, so this
// uses the `typescript` compiler API (already a dev dependency) to the same
// effect. The detector is SYNTACTIC and therefore a heuristic, exactly as
// 10 §9 states ("This is a heuristic, not a proof") -- review remains the final
// gate. It flags:
//   - a `switch` whose discriminant is `x.kind` / `x.type` (member or element
//     access), outside a sanctioned file;
//   - a `if (x.kind === "…")` / `x.type !== "…"` comparison against a string,
//     outside a sanctioned file.
import ts from "typescript";

export type DiscriminatorBranch = {
  file: string;
  line: number;
  kind: "switch" | "comparison";
  text: string;
};

const DISCRIMINATOR_PROPS = new Set(["kind", "type"]);

/**
 * Files where a discriminator branch is sanctioned (10 §9's exceptions):
 * - E1/E3: a registry's own factory dispatch, and `content/keys`' declaration
 *   modules -- both named `registry.ts` or living under `content/keys/`.
 * - E2: an exhaustive discriminated-union switch at a boundary, marked by
 *   `assertNever` in its `default` (checked per switch, not per file).
 * - E4: presentation registries are inert w.r.t. the sim; they live in
 *   `render`/`ui` and are out of this detector's sim-facing scope.
 */
export function isSanctionedFile(file: string): boolean {
  return /(^|\/)registry\.ts$/.test(file) || /(^|\/)content\/keys\//.test(file);
}

function discriminatorProp(node: ts.Expression): string | null {
  if (ts.isPropertyAccessExpression(node) && DISCRIMINATOR_PROPS.has(node.name.text)) {
    return node.name.text;
  }
  if (
    ts.isElementAccessExpression(node) &&
    node.argumentExpression &&
    ts.isStringLiteral(node.argumentExpression) &&
    DISCRIMINATOR_PROPS.has(node.argumentExpression.text)
  ) {
    return node.argumentExpression.text;
  }
  return null;
}

function isStringLiteral(node: ts.Expression): boolean {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

/**
 * Detect discriminator branches in one source file. `file` is a display path
 * only. A `switch` marked exhaustive by `assertNever` (E2) is exempt; nothing
 * else is.
 */
export function findDiscriminatorBranches(sourceText: string, file: string): DiscriminatorBranch[] {
  const supposedTsx = file.endsWith(".tsx");
  const sf = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ false,
    supposedTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: DiscriminatorBranch[] = [];
  if (isSanctionedFile(file)) return found;

  const lineOf = (node: ts.Node): number =>
    sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const textOf = (node: ts.Node): string => sourceText.slice(node.getStart(sf), node.end).slice(0, 80);

  const visit = (node: ts.Node): void => {
    if (ts.isSwitchStatement(node) && discriminatorProp(node.expression)) {
      if (!switchHasAssertNever(node, sourceText, sf)) {
        found.push({
          file,
          line: lineOf(node),
          kind: "switch",
          text: textOf(node),
        });
      }
    }

    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      const isEquality =
        op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        op === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
        op === ts.SyntaxKind.EqualsEqualsToken ||
        op === ts.SyntaxKind.ExclamationEqualsToken;
      if (isEquality) {
        const lhsDisc = discriminatorProp(node.left);
        const rhsDisc = discriminatorProp(node.right);
        if (
          (lhsDisc && isStringLiteral(node.right)) ||
          (rhsDisc && isStringLiteral(node.left))
        ) {
          found.push({
            file,
            line: lineOf(node),
            kind: "comparison",
            text: textOf(node),
          });
        }
      }
    }

    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/** E2: a switch whose clauses mention `assertNever` is exhaustive and sanctioned. */
function switchHasAssertNever(node: ts.SwitchStatement, sourceText: string, sf: ts.SourceFile): boolean {
  return sourceText.slice(node.getStart(sf), node.end).includes("assertNever");
}