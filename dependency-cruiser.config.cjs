// The seven layers (10-modules.md §2.1), lowest first. Used to emit the
// per-layer `no-deep-import` rules below.
const LAYERS = ["core", "content", "sim", "services", "render", "ui", "app"];

// Predicate A -- an entrypoint barrel at ANY depth. `10-modules.md` §4.1: "Module
// entrypoint means the directory root (`sim/index.ts`, `sim/upgrades/index.ts`, ...)".
// Used ONLY by the IA-1 deep-import rules, whose question is "is the target a barrel?".
const BARREL = "/index\\.ts$";

// Predicate B -- specifically `src/sim/index.ts`, the single sim surface. NOT the same as
// BARREL, and NOT interchangeable: IR-4 says "`render` imports `sim` ONLY through `sim/index`'s
// read-only surface ... It may not ... reach any other sim module." So `render -> sim/combat`
// (a nested barrel, which BARREL would accept) is a violation of IR-4, while `render -> sim/index`
// is legal. IR-3a (services) and IR-5a (ui/sim-bridge) have the same single-surface bar. The
// rules below use this constant precisely because there is no `index.ts`-depth predicate that can
// express "only the sim layer barrel".
const SIM_BARREL = "^src/sim/index\\.ts$";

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
      comment: "IR-10: sim must stay headless (three/react/zustand/idb).",
      from: { path: "^src/sim/" },
      to: {
        path: "node_modules/(three|@react-three|react|react-dom|zustand|idb)/",
      },
    },
    {
      // D-527/D-528: the physics engine package is imported by exactly one file, and by no
      // module outside `sim/physics`. `sim/physics` is reached through its barrel only.
      name: "engine-package-one-importer",
      severity: "error",
      comment: "D-528: only src/sim/physics/engine.ts imports the physics engine package.",
      from: { path: "^src/", pathNot: "^src/sim/physics/engine\\.ts$" },
      to: { path: "node_modules/@dimforge/" },
    },
    {
      name: "physics-sim-only",
      severity: "error",
      comment: "D-528: render, ui and services never import the sim's physics module.",
      from: { path: "^src/(render|ui|services)/" },
      to: { path: "^src/sim/physics/" },
    },
    {
      name: "audio-no-sim",
      severity: "error",
      comment:
        "D-540: the audio module is presentation; it never imports the sim (R-31), and only `app` reaches it.",
      from: { path: "^src/services/audio/" },
      to: { path: "^src/sim/" },
    },
    {
      name: "audio-app-only",
      severity: "error",
      comment: "D-540: services/audio is consumed by app (the shell host and the run sink) only.",
      from: { path: "^src/", pathNot: "^src/(app|services/audio)/" },
      to: { path: "^src/services/audio/" },
    },
    {
      name: "net-no-sim",
      severity: "error",
      comment:
        "Co-op lockstep (03-coop-backend): services/net moves bytes and inputs only; it never imports the sim, and only `app` reaches it.",
      from: { path: "^src/services/net/" },
      to: { path: "^src/(sim|render|ui|app)/" },
    },
    {
      name: "net-app-only",
      severity: "error",
      comment:
        "Co-op lockstep: services/net is consumed by app, and by services/cloud for its CoopBackend type and adapter (D-681).",
      from: { path: "^src/", pathNot: "^src/(app|services/net|services/cloud)/" },
      to: { path: "^src/services/net/" },
    },
    {
      name: "social-app-only",
      severity: "error",
      comment:
        "Friends (26): services/social is consumed by app, and by services/cloud for its SocialClient type and adapter.",
      from: { path: "^src/", pathNot: "^src/(app|services/social|services/cloud)/" },
      to: { path: "^src/services/social/" },
    },
    {
      // IR-10, the services half: the ban is stated for every module outside
      // `core`/`content`. `sim` is covered by `sim-no-browser-libs` above;
      // this rule covers `services`. IR-10's exceptions for `services/save`
      // (`idb`, handled by `idb-only-in-save`) and `sim/physics` (injected
      // Rapier, never a direct import -- so no exception is needed or granted
      // here) are the only carve-outs. `render`/`ui`/`app` (three/react/zustand)
      // are outside this rule's `from`, so the sanctioned edges are untouched.
      name: "services-no-browser-libs",
      severity: "error",
      comment:
        "IR-10: services must not import three/react/zustand/rapier-direct (idb only in save).",
      from: { path: "^src/services/" },
      to: {
        path: "node_modules/(three|@react-three|react|react-dom|zustand)/",
      },
    },
    {
      // IR-10: `idb` is sanctioned ONLY in `services/save` (the one IndexedDB
      // writer). Anywhere else that imports it is a violation.
      name: "idb-only-in-save",
      severity: "error",
      comment: "IR-10: idb is sanctioned only in services/save.",
      from: { path: "^src/", pathNot: "^src/services/save/" },
      to: { path: "node_modules/idb/" },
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
      name: "migrations-no-content",
      severity: "error",
      comment:
        "12-save.md S6.3: a migration step freezes the ids it needs as literals and never reads the content registry, so a content change cannot change how an old save migrates.",
      from: { path: "^src/services/save/migrations/" },
      to: { path: "^src/content/" },
    },
    {
      name: "services-sim-barrel-only",
      severity: "error",
      comment: "IR-3a: services may reach sim only through sim/index.ts (SIM_BARREL, not BARREL).",
      from: { path: "^src/services/" },
      to: { path: "^src/sim/", pathNot: SIM_BARREL },
    },
    {
      name: "services-sim-type-only",
      severity: "error",
      comment: "IR-3a: services may reach sim only as a type-only import.",
      from: { path: "^src/services/" },
      to: { path: "^src/sim/", dependencyTypesNot: ["type-only"] },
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
      comment: "IR-4: render reads sim only through sim/index.ts (SIM_BARREL, not BARREL).",
      from: { path: "^src/render/" },
      to: { path: "^src/sim/", pathNot: SIM_BARREL },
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
      comment:
        "IR-5a: ui/sim-bridge may reach sim only through sim/index.ts (SIM_BARREL, not BARREL).",
      from: { path: "^src/ui/sim-bridge/" },
      to: { path: "^src/sim/", pathNot: SIM_BARREL },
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
    // depcruise path rules have no backreference to compare the importer's module with the
    // target's (verified: `to.pathNot: "^src/$1/"` never matches — `$1` is ignored), so the
    // rule is emitted once per HEAD/LAYER: "nothing outside `<layer>/` may import a
    // non-barrel file inside `<layer>/`". This bans cross-layer leaf imports — including the
    // `@/`-aliased form, which depcruise resolves via tsconfig paths — while a same-layer
    // import is not this rule's concern. The barrel predicate (`BARREL`) matches
    // 10-modules.md §6.3's architecture test exactly (`!/\/index\.ts$/.test(to)`), so a
    // nested module barrel such as `sim/combat/index.ts` is importable (§4.1).
    //
    // RESIDUAL GAP (module-granular IA-1 within one layer), NOT expressible here: a file in
    // `src/<layer>/` reaching a non-barrel file inside a SIBLING sub-directory that HAS its
    // own barrel (e.g. `content/index.ts -> content/enemies/roster` while `content/enemies/
    // index.ts` exists, so `enemies` is a module) is an IA-1 violation that no static
    // depcruise path rule can catch — it needs source/target directory equality, which
    // depcruise cannot express. §4.1 places IA-1 enforcement in dependency-cruiser AND the
    // §6.3 architecture test; the module-granular half belongs to that test (and its current
    // predicate is layer-granular, so it has the same limit). Note the reviewer's I1 case is
    // different and LEGAL: `content/enemies/` there has NO barrel, and §4.1 says "A
    // directory without a barrel is not a module and cannot be imported from outside its
    // parent" — importing it from its parent (`content/index.ts`) is exactly the sanctioned
    // path.
    ...LAYERS.map((layer) => ({
      name: `no-deep-import-into-${layer}`,
      severity: "error",
      comment: `IA-1: cross-layer imports into \`${layer}\` terminate at a barrel (any \`index.ts\`).`,
      from: { pathNot: `^src/${layer}/` },
      to: {
        path: `^src/${layer}/`,
        // Any `index.ts` at any depth is a module barrel (§4.1).
        pathNot: BARREL,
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
