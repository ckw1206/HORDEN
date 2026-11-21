"use strict";
/**
 * Repo-local ESLint plugin. `horden/no-history-comments` enforces AGENTS.md §5:
 * a comment explains the code as it is now; git holds history. `horden/math-allow-list`
 * enforces R-16.6's float policy on the global `Math` (see that rule's own comment).
 *
 * The rule scans comment text only, never code. Each entry below names one family of
 * history narration. Patterns are deliberately narrow: they match the shapes that
 * identify a ticket, task, review marker, ruling or date, and leave the sanctioned
 * citation forms alone (rule IDs like `R-2.11`, `§` anchors, `D-11`, `Q-17`, `@M7`
 * test tags, and design-doc anchors like `15` §5 M4).
 */

/** @type {ReadonlyArray<{ id: string; re: RegExp; message: string }>} */
const HISTORY_PATTERNS = [
  {
    id: "task-id",
    re: /\bT[0-9]{2,3}\b|\btask[- ]?[0-9]+\b|\bM[0-9]+(?:\.[0-9]+)?-[0-9]+\b/i,
    message: "a task or ticket id",
  },
  {
    id: "round",
    re: /\b(?:fix|review|grill)[- ]rounds?\b|\brounds?-[0-9]|\b(?:review|fix|grill|M[0-9]+) rounds? [0-9]|\b(?:this|last|previous) round\b/i,
    message: "review-round narration",
  },
  {
    id: "review-finding",
    re: /\breview findings?\b|\bREV-?[0-9]+\b/i,
    message: "a review finding or REV id",
  },
  {
    id: "owner-decision",
    re: /\bowner(?:[- ]approved| decision| instruction| ruling)\b/i,
    message: "an owner decision",
  },
  {
    id: "coordinator",
    re: /\bcoordinator/i,
    message: "a coordinator ruling",
  },
  {
    id: "date",
    re: /\b20[0-9]{2}-[0-9]{2}-[0-9]{2}\b/,
    message: "a dated note",
  },
  {
    id: "fix-n",
    re: /\bFix [0-9]+\b|\bpre-fix\b/,
    message: "a numbered fix or pre-fix narration",
  },
  {
    id: "file-line",
    re: /[A-Za-z0-9_-]+\.(?:[cm]?[jt]sx?|md):[0-9]+/,
    message: "a positional file:line citation",
  },
  {
    // The same positional citation spelled with the word "line": a two-digit design-doc
    // number (bare or in backticks) or a source/doc file name, then "line", then a digit.
    // Prose that names no file or doc token directly before "line N" passes.
    id: "file-line",
    re: /(?<![0-9A-Za-z.])`?[0-9]{2}`? lines? [0-9]|[A-Za-z0-9_-]+\.(?:[cm]?[jt]sx?|md)`? lines? [0-9]/,
    message: "a positional file line-number citation",
  },
];

/**
 * First banned-history match in `text`, or `null`. Exported for the rule's own test.
 *
 * @param {string} text
 * @returns {{ id: string; message: string; match: string; index: number } | null}
 */
function findHistory(text) {
  for (const p of HISTORY_PATTERNS) {
    const m = p.re.exec(text);
    if (m) return { id: p.id, message: p.message, match: m[0], index: m.index };
  }
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const noHistoryComments = {
  meta: {
    type: "problem",
    docs: {
      description: "comments explain the code, not its history (AGENTS.md §5)",
    },
    schema: [],
    messages: {
      history:
        "Comment contains {{what}} (`{{match}}`). Comments carry no history: state the current invariant or reason, cite a rule ID or doc section, and leave history to git (AGENTS.md §5).",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          // Report every offending line so the location points at the narration, and
          // so a block comment with two hits needs both fixed.
          const lines = comment.value.split("\n");
          let reported = false;
          lines.forEach((text, i) => {
            const hit = findHistory(text);
            if (!hit) return;
            reported = true;
            // `comment.loc` spans the delimiters; the first line of `value` starts two
            // characters after the comment's own start for both `//` and `/*`.
            const line = comment.loc.start.line + i;
            const column = i === 0 ? comment.loc.start.column + 2 + hit.index : hit.index;
            context.report({
              loc: {
                start: { line, column },
                end: { line, column: column + hit.match.length },
              },
              messageId: "history",
              data: { what: hit.message, match: hit.match },
            });
          });
          if (reported || lines.length < 2) continue;
          // A phrase wrapped across lines ("owner" / "decision") has no per-line hit.
          const joined = lines.map((l) => l.replace(/^\s*(?:\*|\/\/)?\s*/, "")).join(" ");
          const hit = findHistory(joined);
          if (hit) {
            context.report({
              loc: comment.loc,
              messageId: "history",
              data: { what: hit.message, match: hit.match },
            });
          }
        }
      },
    };
  },
};

/**
 * R-16.6: every reference to the global `Math` must be a plain, non-computed member access
 * `Math.<name>` whose name is on the `allowed` option. Anything else is reported: a member off
 * the list, a computed access (`Math["sin"]`), an alias (`const m = Math`), a destructure
 * (`const { sin } = Math`), passing `Math` as a value, writing to a member, and reaching `Math`
 * through another object (`globalThis.Math`). A local binding named `Math` is not the global
 * and is left alone (scope analysis resolves it).
 *
 * The global objects `globalThis`, `window` and `self` are held to the same shape, because any
 * other use of them can reach `Math` by a name the rule cannot read: each may appear only as a
 * non-computed, non-optional `<global>.<name>` whose name is not `Math`, `globalThis`, `window`
 * or `self`. A computed access with any key (`globalThis[k]`), a destructure
 * (`const { Math: M } = globalThis`), an alias and passing one as a value are reported. A local
 * binding with one of those names is left alone. Every reference to the global `Function` and
 * every `.constructor` access (`(() => 0).constructor(...)` builds a function from a string) are
 * reported too; `no-eval`, `no-new-func` and `no-implied-eval` (`.eslintrc.cjs`) cover the rest of
 * code built from strings.
 */
const GLOBAL_OBJECTS = new Set(["globalThis", "window", "self"]);

const mathAllowList = {
  meta: {
    type: "problem",
    docs: { description: "R-16.6: only allow-listed, non-computed Math members" },
    schema: [
      {
        type: "object",
        properties: { allowed: { type: "array", items: { type: "string" } } },
        required: ["allowed"],
        additionalProperties: false,
      },
    ],
    messages: {
      member:
        "R-16.6: Math.{{name}} is not on the allow-list (sqrt and exact ops/constants only; sin/cos/atan2 through core/math's sinCosOf/atan2Of, D-581).",
      shape:
        "R-16.6: use `Math` only as `Math.<allowed member>`; aliasing, destructuring, computed access and passing Math as a value bypass the allow-list.",
      global:
        "R-16.6: use `{{name}}` only as `{{name}}.<name>`; computed access, destructuring, aliasing and passing it as a value can reach Math past the allow-list.",
      dynamic:
        "R-16.6: `{{name}}` builds code from a string, which can reach Math past the allow-list.",
    },
  },
  create(context) {
    const allowed = new Set(context.options[0].allowed);
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    function check(id) {
      const parent = id.parent;
      const isMemberObject =
        parent && parent.type === "MemberExpression" && parent.object === id && !parent.computed;
      if (!isMemberObject || parent.optional) {
        context.report({ node: id, messageId: "shape" });
        return;
      }
      const name = parent.property.name;
      if (!allowed.has(name)) {
        context.report({ node: parent, messageId: "member", data: { name } });
        return;
      }
      const grand = parent.parent;
      const written =
        (grand.type === "AssignmentExpression" && grand.left === parent) ||
        (grand.type === "UpdateExpression" && grand.argument === parent) ||
        (grand.type === "UnaryExpression" && grand.operator === "delete");
      if (written) context.report({ node: parent, messageId: "shape" });
    }
    function checkGlobalObject(id) {
      const parent = id.parent;
      const ok =
        parent &&
        parent.type === "MemberExpression" &&
        parent.object === id &&
        !parent.computed &&
        !parent.optional &&
        !GLOBAL_OBJECTS.has(parent.property.name) &&
        parent.property.name !== "Math";
      if (!ok) context.report({ node: id, messageId: "global", data: { name: id.name } });
    }
    function globalRefs(globalScope, name) {
      const variable = globalScope.set.get(name);
      const refs = variable ? [...variable.references] : [];
      for (const ref of globalScope.through) if (ref.identifier.name === name) refs.push(ref);
      return refs;
    }
    return {
      "Program:exit"(program) {
        const globalScope = sourceCode.getScope ? sourceCode.getScope(program) : context.getScope();
        for (const ref of globalRefs(globalScope, "Math")) check(ref.identifier);
        for (const name of GLOBAL_OBJECTS)
          for (const ref of globalRefs(globalScope, name)) checkGlobalObject(ref.identifier);
        for (const ref of globalRefs(globalScope, "Function"))
          context.report({ node: ref.identifier, messageId: "dynamic", data: { name: "Function" } });
      },
      MemberExpression(node) {
        const p = node.property;
        const key = node.computed ? (p.type === "Literal" ? p.value : undefined) : p.name;
        if (key === "Math") context.report({ node, messageId: "shape" });
        else if (key === "constructor")
          context.report({ node, messageId: "dynamic", data: { name: ".constructor" } });
      },
    };
  },
};

module.exports = {
  rules: { "no-history-comments": noHistoryComments, "math-allow-list": mathAllowList },
  findHistory,
  HISTORY_PATTERNS,
};
