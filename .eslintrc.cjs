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
 * form would need `eslint-import-resolver-typescript`, which is not in Task 1's
 * dependency scope and is deliberately not installed.
 * `dependency-cruiser.config.cjs` is the half that resolves the alias form too
 * (it reads `tsconfig.json`), and it is wired into the gate via
 * `pnpm run lint` -> `pnpm run depcruise`. Between the two, every specifier form is
 * covered: relative/extensionless by both, path-alias by dependency-cruiser.
 *
 * (No `@type {import('eslint')...}` JSDoc: eslint 8 ships no types and
 * `@types/eslint` is not a Task 1 dependency; the file is still lint- and
 * type-checked as plain JS.)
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
