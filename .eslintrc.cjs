/**
 * ESLint owns what dependency-cruiser cannot see: which identifiers appear
 * inside a file, and the layer boundary rules of AGENTS.md §3 / 10-modules.md
 * §6.2. The path-shaped rules (deep imports, cycles) live in
 * dependency-cruiser.config.cjs.
 *
 * IMPORTANT — the `boundaries` plugin here is ADVISORY, not enforcing. As pinned
 * (eslint-plugin-boundaries 4.2.2), the plugin resolves imports through
 * `eslint-module-utils/resolve`, which uses Node's resolver by default. It therefore
 * does NOT resolve TypeScript path aliases (`@/render/...`) or extensionless relative
 * specifiers (`../../render/scene`), so it does NOT catch a layer violation in either
 * form. Measured: with `src/sim/probe/probe.ts` importing `../render/scene/index` (relative)
 * or `@/render/scene` (alias), `pnpm exec eslint src` reports no boundary error.
 * dependency-cruiser.config.cjs is the half that actually enforces the layer rules, and it
 * is wired into the gate via `pnpm run lint` -> `pnpm run depcruise`. Making this plugin
 * enforcing would require adding an `import/resolver` (eslint-import-resolver-typescript),
 * which is not in Task 1's dependency scope.
 *
 * @type {import('eslint').Linter.Config}
 */
module.exports = {
  root: true,
  env: { node: true, es2022: true },
  parser: "@typescript-eslint/parser",
  parserOptions: { ecmaVersion: 2022, sourceType: "module" },
  plugins: ["@typescript-eslint", "boundaries"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended", "prettier"],
  ignorePatterns: ["node_modules/", "dist/", "coverage/", "playwright-report/", "test-results/"],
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
          { from: "ui", allow: ["core", "content", "services", "render", "ui"] },
          // IR-5a: the one ui element that may name sim (type-only, checked by dep-cruiser).
          {
            from: "sim-bridge",
            allow: ["core", "content", "services", "render", "ui", "sim"],
          },
          { from: "app", allow: ["core", "content", "sim", "services", "render", "ui", "app"] },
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
      // IR-9: determinism guard -- banned globals in sim/content (R-16.1, R-16.3).
      files: ["src/sim/**/*.{ts,tsx}", "src/content/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-globals": [
          "error",
          { name: "Date", message: "IR-9: sim/content must use core/time, not wall-clock Date." },
          { name: "performance", message: "IR-9: no wall-clock in sim/content." },
        ],
        "no-restricted-properties": [
          "error",
          { object: "Math", property: "random", message: "IR-9/R-16.1: use core/rng streams." },
          { object: "Date", property: "now", message: "IR-9: no wall-clock in sim/content." },
          { object: "performance", property: "now", message: "IR-9." },
        ],
        "no-restricted-syntax": [
          "error",
          {
            selector: "NewExpression[callee.name='Audio']",
            message: "IR-9: no DOM audio in sim/content.",
          },
          {
            selector: "NewExpression[callee.name='Image']",
            message: "IR-9: no DOM in sim/content.",
          },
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
        ],
      },
    },
  ],
};
