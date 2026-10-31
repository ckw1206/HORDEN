// The seven layers (10-modules.md §2.1), lowest first. Used to emit the
// per-module `no-deep-import` rules below.
const LAYERS = ["core", "content", "sim", "services", "render", "ui", "app"];

/**
 * Path-shaped import-graph rules (10-modules.md §6.1, IR-0..IR-8).
 * ESLint carries the identifier-level rules (`.eslintrc.cjs`); this config
 * carries what a path can express: which directory may import which, no deep
 * imports, no cycles.
 *
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "IR-8: no cycles at any granularity.",
      from: {},
      to: { circular: true },
    },
    {
      name: "core-imports-nothing",
      severity: "error",
      comment: "IR-0: core is the leaf; it imports only itself + stdlib.",
      from: { path: "^src/core/" },
      to: {
        // No `type-only`/`type-import` exemption: with tsPreCompilationDeps on,
        // listing them would let a type-only upward import (e.g. core -> render)
        // pass IR-0. core is the leaf for type-only imports too.
        pathNot: "^src/core/",
        dependencyTypesNot: ["core", "npm"],
      },
    },
    {
      name: "content-imports-only-core",
      severity: "error",
      comment: "IR-1/IR-11: content is data + schemas over core.",
      from: { path: "^src/content/" },
      to: { pathNot: "^src/(core|content)/", dependencyTypesNot: ["core", "npm"] },
    },
    {
      name: "sim-no-upward",
      severity: "error",
      comment: "IR-2: sim imports only core + content.",
      from: { path: "^src/sim/" },
      to: { pathNot: "^src/(core|content|sim)/", dependencyTypesNot: ["core", "npm"] },
    },
    {
      name: "sim-no-browser-libs",
      severity: "error",
      comment: "IR-10: sim must stay headless (three/react/zustand/idb/rapier direct).",
      from: { path: "^src/sim/" },
      to: {
        path: "node_modules/(three|@react-three|react|react-dom|zustand|idb|@dimforge/rapier3d-deterministic/)",
      },
    },
    {
      name: "services-no-upward",
      severity: "error",
      comment: "IR-3: services import only core + content (+ type-only sim RunResult).",
      from: { path: "^src/services/" },
      to: {
        // Type-only edges are exempt here because IR-3a sanctions
        // services -> sim/index as type-only; that edge is enforced separately
        // and precisely by `services-sim-type-only` below. render/ui/app stay
        // banned for type-only too, via `services-no-render-ui-app`.
        pathNot: "^src/(core|content|services)/",
        dependencyTypesNot: ["core", "npm", "type-only"],
      },
    },
    {
      name: "services-sim-barrel-only",
      severity: "error",
      comment: "IR-3a: services may reach sim only through sim/index.ts (type-only).",
      from: { path: "^src/services/" },
      to: { path: "^src/sim/", pathNot: "^src/sim/index\\.ts$" },
    },
    {
      name: "services-sim-type-only",
      severity: "error",
      comment: "IR-3a: services may reach sim/index only as a type-only import.",
      from: { path: "^src/services/" },
      to: { path: "^src/sim/index\\.ts$", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "services-no-render-ui-app",
      severity: "error",
      comment: "IR-3: no render/ui/app into services.",
      from: { path: "^src/services/" },
      to: { path: "^src/(render|ui|app)/" },
    },
    {
      name: "render-sim-surface-only",
      severity: "error",
      comment: "IR-4: render reads sim only via sim/index (snapshot/event types).",
      from: { path: "^src/render/" },
      to: { path: "^src/sim/", pathNot: "^src/sim/index\\.ts$" },
    },
    {
      name: "render-no-ui-app",
      severity: "error",
      comment: "IR-4: render does not import ui or app.",
      from: { path: "^src/render/" },
      to: { path: "^src/(ui|app)/" },
    },
    {
      name: "ui-no-sim",
      severity: "error",
      comment: "IR-5: ui must not import sim at all (except the sim-bridge exception).",
      from: { path: "^src/ui/", pathNot: "^src/ui/sim-bridge/" },
      to: { path: "^src/sim/" },
    },
    // IR-4a's producer bar ("lane D has exactly one producer, services/save") is NOT
    // expressed here. The lane-D kinds share `core/events/index.ts` with lane S, so a
    // path rule cannot tell a lane-D `EventSink` from a legal lane-S subscription: any
    // `sim`/`services` module that imports the event declarations is flagged whether or
    // not it emits (a tree with no lane-D content at all still fired). 10-modules.md
    // §6.1's own prose eight lines below the original rule concedes exactly this — "No
    // dependency-cruiser row is stated here rather than a wrong one" — and IR-4a's
    // reader half is owned by the §6.3 architecture test, which reads source. Stating no
    // row is better than stating a wrong one, so there is no lane-D row here.
    {
      name: "sim-bridge-sim-type-only",
      severity: "error",
      comment: "IR-5a: only ui/sim-bridge may reach sim, and only from sim/index.",
      from: { path: "^src/ui/sim-bridge/" },
      to: { path: "^src/sim/", pathNot: "^src/sim/index\\.ts$" },
    },
    {
      name: "sim-bridge-type-only",
      severity: "error",
      comment: "IR-5a: ui/sim-bridge imports no sim runtime value.",
      from: { path: "^src/ui/sim-bridge/" },
      to: { path: "^src/sim/", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "ui-no-app",
      severity: "error",
      comment: "ui is imported by app, never the reverse.",
      from: { path: "^src/ui/" },
      to: { path: "^src/app/" },
    },
    {
      name: "app-no-importers",
      severity: "error",
      comment: "IR-6: nothing imports app.",
      from: { pathNot: "^src/app/" },
      to: { path: "^src/app/" },
    },
    {
      name: "no-internal-subtree",
      severity: "error",
      comment: "IR-7/IA-2: internal/ is private to its module.",
      from: {},
      to: { path: "/internal/" },
    },
    // IA-1: a cross-module import must terminate at a module barrel — `index.ts` at
    // ANY depth (§4.1: "Module entrypoint means the directory root (`sim/index.ts`,
    // `sim/upgrades/index.ts`, ...)"). A file that is not an `index.ts` is a leaf.
    // depcruise path rules have no backreference to compare the importer's module
    // with the target's, so the rule is emitted once per layer: "nothing outside
    // `<layer>/` may import a non-barrel file inside `<layer>/`". This exempts
    // same-module sibling imports (legal, §4.1/IA-3) while banning cross-module leaf
    // imports. Granularity and the barrel predicate match 10-modules.md §6.3's
    // architecture test exactly (`layerOf(from) !== layerOf(to) && !/\/index\.ts$/.test(to)`),
    // so a nested module barrel such as `sim/combat/index.ts` is importable.
    ...LAYERS.map((layer) => ({
      name: `no-deep-import-into-${layer}`,
      severity: "error",
      comment: `IA-1: cross-module imports into \`${layer}\` terminate at a barrel (any \`index.ts\`).`,
      from: { pathNot: `^src/${layer}/` },
      to: {
        path: `^src/${layer}/`,
        // Any `index.ts` at any depth is a module barrel (§4.1).
        pathNot: `/index\\.ts$`,
      },
    })),
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    // Type-only imports (`import type`) are invisible to dependency-cruiser
    // unless this is on; without it a type-only upward import is never checked
    // (10-modules.md §6.1's snippet omits it — see the hand-off in the report).
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
    reporterOptions: { dot: {} },
  },
};
