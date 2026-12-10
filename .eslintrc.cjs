/**
 * ESLint owns what dependency-cruiser cannot see: which identifiers appear
 * inside a file, and the layer boundary rules of AGENTS.md §3 / 10-modules.md
 * §6.2. The path-shaped rules (deep imports, cycles) live in
 * dependency-cruiser.config.cjs.
 *
 * ENFORCEMENT — what this plugin catches, and what it does not. As pinned
 * (eslint-plugin-boundaries 4.2.2), the plugin resolves imports through
 * `eslint-module-utils/resolve`; `settings["import/resolver"]` below extends that
 * Node resolver with the TS extensions, so it DOES catch relative/extensionless
 * layer violations (measured: a root-level `core -> render` import exits 1 with
 * `boundaries/element-types`). It does NOT resolve tsconfig path aliases
 * (`@/render`), because the Node resolver does not read `paths`; catching the alias
 * form would need `eslint-import-resolver-typescript`, which is deliberately
 * not a dependency of this repo.
 * `dependency-cruiser.config.cjs` is the half that resolves the alias form too
 * (it reads `tsconfig.json`), and it is wired into the gate via
 * `pnpm run lint` -> `pnpm run depcruise`. Between the two, every specifier form is
 * covered: relative/extensionless by both, path-alias by dependency-cruiser.
 *
 * (No `@type {import('eslint')...}` JSDoc: eslint 8 ships no types and
 * `@types/eslint` is not a dependency; the file is still lint- and
 * type-checked as plain JS.)
 */

// IR-9 determinism guards (banned globals/properties/constructs in sim/content,
// R-16.1, R-16.3). Defined once: two overrides both need the syntax list, and
// ESLint's `no-restricted-syntax` is a single rule whose LAST matching override
// wins, so every matching override must carry the complete selector list.
const IR9_GLOBALS = [
  "error",
  { name: "Date", message: "IR-9: sim/content must use core/time, not wall-clock Date." },
  { name: "performance", message: "IR-9: no wall-clock in sim/content." },
];
// R-16.6 float policy, enforced as an ALLOW-LIST by `horden/math-allow-list`
// (tools/eslint-plugin-horden). Every reference to the global `Math` in the
// deterministic code (`src/sim`, `src/core`, `src/content`, `src/services/clock`)
// must be a non-computed `Math.<name>` with `<name>` on the list below; a member off
// the list, `Math["sin"]`, `const m = Math`, `const { sin } = Math`, passing `Math`
// as a value and `.Math` off any object fail. A new `Math` member therefore fails by
// default. The global objects `globalThis`, `window` and `self` may appear only as a
// non-computed `<global>.<name>` naming none of `Math`, `globalThis`, `window`, `self`:
// a computed access with any key, a destructure, an alias and passing one as a value
// fail. Any reference to the global `Function` and any `.constructor` access fail, and
// `no-eval`, `no-new-func` and `no-implied-eval` reject code built from strings. What
// the rule cannot see is a `Math` reached through a value whose origin it does not
// track, such as an object handed in from outside these directories.
//
// `sin`, `cos` and `atan2` are R-16.6's permitted set but return different bits
// on arm64 and x64, so this code reaches them only through `core/math`'s
// platform-safe `sinCosOf` and `atan2Of` (R-16.6 amendment, D-581) and they are
// not on the list. The list is `sqrt` plus the *exact* operations and constants
// R-16.6 leaves in scope: rounding and comparison (`abs`, `floor`, `ceil`, `round`,
// `trunc`, `sign`, `min`, `max`), the integer and single-precision conversions
// ECMAScript defines exactly (`imul`, `clz32`, `fround`), and the constants (`PI`,
// `E`, `LN2`, `LN10`, `LOG2E`, `LOG10E`, `SQRT2`, `SQRT1_2`). None is a
// transcendental and R-16.6 forbids none of them. Anything else -- `pow`, `exp`,
// `log*`, `expm1`, `tan`, `atan`, `asin`, `acos`, the hyperbolics, `cbrt`, `hypot`,
// `random` -- is rejected. `**` is rejected by its own selector below.
// `tests/architecture/engine-input-math.test.ts` reads this list from the rule's
// options, so it is defined once.
const R166_ALLOWED_MATH = [
  // R-16.6: exact under IEEE-754 on every platform.
  "sqrt",
  // Exact integer / compare / rounding operations.
  "abs",
  "floor",
  "ceil",
  "round",
  "trunc",
  "sign",
  "min",
  "max",
  // Exact integer and single-precision conversions.
  "imul",
  "clz32",
  "fround",
  // Exact constants.
  "PI",
  "E",
  "LN2",
  "LN10",
  "LOG2E",
  "LOG10E",
  "SQRT2",
  "SQRT1_2",
];
const IR9_PROPERTIES = [
  "error",
  // R-16.1: seeded RNG streams only. Kept here (and named again in IR9_SYNTAX)
  // so the specific rule is reported with its own message; the R-16.6 allow-list
  // also rejects it.
  { object: "Math", property: "random", message: "IR-9/R-16.1: use core/rng streams." },
  { object: "Date", property: "now", message: "IR-9: no wall-clock in sim/content." },
  { object: "performance", property: "now", message: "IR-9." },
];
const IR9_SYNTAX = [
  // R-16.1: seeded RNG streams, never `Math.random` (its own message; the
  // R-16.6 allow-list below also rejects it, but this names the rule).
  {
    selector: "MemberExpression[object.name='Math'][property.name='random']",
    message: "IR-9/R-16.1: use core/rng streams, never Math.random.",
  },
  // R-16.6: the `**` operator is `Math.pow` in disguise and is forbidden in sim.
  {
    selector: "BinaryExpression[operator='**']",
    message: "R-16.6: `**` is forbidden in sim (same as Math.pow); precompute a table.",
  },
  { selector: "NewExpression[callee.name='Audio']", message: "IR-9: no DOM audio in sim/content." },
  { selector: "NewExpression[callee.name='Image']", message: "IR-9: no DOM in sim/content." },
  {
    selector: "CallExpression[callee.name='setTimeout']",
    message: "IR-9: no timers in sim/content.",
  },
  {
    selector: "CallExpression[callee.name='setInterval']",
    message: "IR-9: no timers in sim/content.",
  },
  {
    selector: "MemberExpression[object.name='window']",
    message: "IR-9: no DOM globals in sim/content.",
  },
  {
    selector: "MemberExpression[object.name='document']",
    message: "IR-9: no DOM globals in sim/content.",
  },
];
// NS-1: no branch on a content `kind`/`type` discriminator outside the registry
// that owns it (10-modules.md §9). eslint catches the syntactic shape; the
// architecture test's AST check is the companion, and review is the final gate.
const NS1_SYNTAX = [
  {
    selector: "SwitchStatement > MemberExpression[property.name='kind']",
    message: "NS-1: branch on kind only via a registry lookup (10-modules.md §9).",
  },
  {
    selector: "SwitchStatement > MemberExpression[property.name='type']",
    message: "NS-1: branch on type only via a registry lookup (10-modules.md §9).",
  },
];

module.exports = {
  root: true,
  env: { node: true, es2022: true },
  parser: "@typescript-eslint/parser",
  parserOptions: { ecmaVersion: 2022, sourceType: "module" },
  plugins: ["@typescript-eslint", "boundaries", "horden"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended", "prettier"],
  ignorePatterns: [
    "node_modules/",
    "dist/",
    "coverage/",
    "playwright-report/",
    "test-results/",
    "tools/vfx-proto/",
  ],
  settings: {
    "boundaries/elements": [
      // Most-specific first: `ui/sim-bridge` is its own element type so the
      // IR-5a exception can be expressed (the plugin assigns the first match).
      // No trailing `/*`: the plugin appends `/**/*`, so `src/core/*` would become
      // `src/core/*/**/*` and never match the layer barrel `src/core/index.ts`.
      { type: "sim-bridge", pattern: "src/ui/sim-bridge" },
      { type: "core", pattern: "src/core" },
      { type: "content", pattern: "src/content" },
      { type: "sim", pattern: "src/sim" },
      { type: "services", pattern: "src/services" },
      { type: "render", pattern: "src/render" },
      { type: "ui", pattern: "src/ui" },
      { type: "app", pattern: "src/app" },
    ],
    "boundaries/ignore": ["**/*.test.ts", "**/*.spec.ts"],
    // The plugin resolves through eslint-module-utils/resolve, whose Node resolver
    // does not try `.ts` by default. Adding the TypeScript extensions here lets it
    // resolve extensionless/relative TS specifiers without adding a resolver package.
    "import/resolver": { node: { extensions: [".ts", ".tsx", ".js", ".jsx"] } },
  },
  rules: {
    // AGENTS.md §5: comments explain the code, not its history. The rule lives in
    // tools/eslint-plugin-horden and is tested by tests/architecture/no-history-comments.test.ts.
    "horden/no-history-comments": "error",
    "boundaries/element-types": [
      "error",
      {
        default: "disallow",
        rules: [
          { from: "core", allow: ["core"] },
          { from: "content", allow: ["core", "content"] },
          { from: "sim", allow: ["core", "content", "sim"] },
          { from: "services", allow: ["core", "content", "services", "sim"] },
          { from: "render", allow: ["core", "content", "services", "render", "sim"] },
          // `sim-bridge` is a ui module (§3.2), so ui peers may import it.
          { from: "ui", allow: ["core", "content", "services", "render", "ui", "sim-bridge"] },
          // IR-5a: the one ui element that may name sim (type-only, checked by dep-cruiser).
          {
            from: "sim-bridge",
            allow: ["core", "content", "services", "render", "ui", "sim-bridge", "sim"],
          },
          // IR-6: the composition root imports every layer, including the ui projection seam.
          {
            from: "app",
            allow: ["core", "content", "sim", "services", "render", "ui", "sim-bridge", "app"],
          },
        ],
      },
    ],
    // 10-modules.md §4.1: no wildcard re-exports, no `export =`.
    "no-restricted-syntax": [
      "error",
      {
        selector: "ExportAllDeclaration",
        message: "IR: no `export *`; barrels re-export by name (§4.1).",
      },
      { selector: "TSExportAssignment", message: "IR: no `export =`." },
    ],
  },
  overrides: [
    {
      // src/sim: IR-9 determinism guards + NS-1, except the registry owners and
      // internal helpers. `no-restricted-syntax` must list BOTH sets here: this
      // is the override with the widest match in `src/sim`, and a later override
      // matching the same file would clobber it.
      files: ["src/sim/**/*.ts"],
      excludedFiles: ["src/sim/**/registry.ts", "src/sim/**/internal/**"],
      rules: {
        "no-restricted-globals": IR9_GLOBALS,
        "no-restricted-properties": IR9_PROPERTIES,
        "no-restricted-syntax": ["error", ...IR9_SYNTAX, ...NS1_SYNTAX],
      },
    },
    {
      // Registry owners and internal helpers: still sim, so IR-9 applies; but
      // NS-1 does not -- a registry's own dispatch IS the permitted indirection
      // (10 §9 E1/E3).
      files: ["src/sim/**/registry.ts", "src/sim/**/internal/**/*.ts"],
      rules: {
        "no-restricted-globals": IR9_GLOBALS,
        "no-restricted-properties": IR9_PROPERTIES,
        "no-restricted-syntax": ["error", ...IR9_SYNTAX],
      },
    },
    {
      // IR-9 determinism guard -- banned globals in services/clock (R-16.1,
      // R-16.3). The L3 clock/sim-loop module converts real time into ticks, so
      // it is the most likely place for a wall-clock read; the pattern matches
      // ONLY `src/services/clock`, so it cannot clobber the `src/sim/**` block.
      files: ["src/services/clock/**/*.ts"],
      rules: {
        "no-restricted-globals": IR9_GLOBALS,
        "no-restricted-properties": IR9_PROPERTIES,
        "no-restricted-syntax": ["error", ...IR9_SYNTAX],
      },
    },
    {
      files: ["src/content/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-globals": IR9_GLOBALS,
        "no-restricted-properties": IR9_PROPERTIES,
        "no-restricted-syntax": ["error", ...IR9_SYNTAX],
      },
    },
    {
      // R-16.6's `Math` allow-list over the deterministic code and the L0 helpers it
      // calls. Its own rule key, so no other override's `no-restricted-syntax` clobbers it.
      files: [
        "src/sim/**/*.ts",
        "src/core/**/*.ts",
        "src/content/**/*.{ts,tsx}",
        "src/services/clock/**/*.ts",
      ],
      rules: {
        "horden/math-allow-list": ["error", { allowed: R166_ALLOWED_MATH }],
        // Code built from a string can name any `Math` member the allow-list never sees.
        "no-eval": "error",
        "no-new-func": "error",
        "no-implied-eval": "error",
      },
    },
  ],
};
