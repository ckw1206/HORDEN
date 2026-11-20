# 10 — Modules, layers, and separability

**Status:** authoritative for separability.
**Owner layer(s):** all (L0 `core` … L6 `app`). This document governs every layer's boundaries, not its internals.
**Depends on:** `DESIGN-CHARTER.md` §2.3–§2.6; `01-core-rules.md` (`R-*` cited, never restated); the init brief (§14–§19).
**Rule IDs owned:** none. The IR-/IA-/NS- identifiers below are architecture rules of this document.

> **Built versus planned.** The tree in §3 is the real `src/` tree. Modules marked _planned_ do not exist yet and are built when a milestone needs them (`AGENTS.md` §5). **Adopted stack** (`DECISIONS.md` D-14): three.js rendering, React for menus/HUD/screens, a Zustand UI view-model store; the run renderer is three.js (`src/render/scene/`), the in-run UI is React with a Zustand store (`src/ui/`), and `src/app/run/` composes them with the sim (P1). **Rapier** is adopted and migrating in phases (`DECISIONS.md` D-527, D-528): `sim/physics` holds the engine's static world behind a seam; enemies and bosses resolve there in every run (D-529), and the player is still the custom controller in `sim/player/kinematics` (swept against `sim/world`'s solids) until a later step moves it. **Tailwind** is deferred until a milestone needs it. The runtime dependencies are `idb`, `three`, `react`, `react-dom` and `zustand`.

---

## 1. Purpose and the three mechanisms

**The goal, in the user's words: changing one file must not break the whole game.**

Concretely, that means a developer who adds a status effect, tunes an enemy, or swaps a renderer must be able to do it by touching a bounded, declared set of files — and must be *forbidden by the build* from accidentally reaching into the rest. The requirement is not documentation discipline; it is enforced by three mechanisms that together make the codebase a set of replaceable parts rather than a web of imports.

| # | Mechanism | What it delivers | Where specified |
|---|---|---|---|
| (a) | **The layer model with downward-only imports** | A module can be changed without knowing anything above it, because nothing above it is importable from it. The sim cannot break render by changing because it cannot name render. | §2 |
| (b) | **Public entrypoints hiding internals** | A module's surface is exactly its exported names. Everything unexported is free to change; two modules can both evolve internally as long as their entrypoints hold. | §4, §5 |
| (c) | **Data-driven registries that make extensions additive** | A new ability, enemy, effect, system, or event is *added to a table*, never *branched into an existing one*. The classic "one giant `switch` grows forever" failure mode is structurally impossible. | §7, §8, §9 |

Everything below elaborates these three. Mechanism (a) is the load-bearing one: §5 states the import rules as enforceable constraints, and §6 states the three tools that enforce them, all of which must pass. Mechanisms (b) and (c) are what make the rules *ergonomic* rather than merely restrictive — an author who wants to add content has a clean, documented path (§7) that touches no existing file they do not expect to touch.

The payoff section is §7, **Extension recipes**: a file-by-file checklist per extension, each stating explicitly which files are *not* touched. If a recipe ever requires editing a file it does not list, the design is wrong — that is the falsifiable test of this whole document.

---

## 2. The layer model

Strict downward-only dependencies (charter §2.3). A module may import **only** from layers strictly below it, and only through that module's public entrypoint (§5). This is the separability spine: a change in a lower layer can break the layers above it, but a change in an upper layer can never break a lower one, because the lower layer does not know the upper one exists.

```
L6  app          composition root (Vite entry, providers, routing, the one place layers meet)   → all
L5  ui           React + Zustand view-model: HUD, level-up overlay, results screen (built); debug overlay (dev-only)         → L4,L3,L1,L0
L4  render       three.js run renderer (`render/scene`), camera rig, VFX, audio playback (VFX, audio not built)  → L3,L2(read-only),L1,L0
L3  services     save, asset loading, input capture, audio bus, clock, sim driver              → L1,L0
L2  sim          engine: ecs, systems, rules, spawn, combat, progression, ai, boss, stage      → L1,L0
L1  content      data definitions + schemas + validation, balance tables                       → L0
L0  core         contracts, math, rng, ids, events, time, errors                               → nothing
```

### 2.1 The layer table

| Layer | Directory | Responsibility | May depend on | May **not** depend on | Why |
|---|---|---|---|---|---|
| **L0 `core`** | `src/core/` | Pure contracts and primitives that every layer may use: the entity handle, the math library, RNG streams, the tick/time helpers, the event type declarations, error types, the packed id allocator. No game rules, no content. | nothing (leaf) | every other layer | It is the shared vocabulary. If it depended on anything, every layer would transitively depend on that thing and the model would collapse. It must be dependency-free so it can be imported anywhere, including inside a unit test with no other layer present. |
| **L1 `content`** | `src/content/` | Data definitions and their schemas: ability/upgrade/evolution records, enemy/boss/elite defs, region/arena/hazard defs, creature records, balance tables (XP curve, spawn weights), the behaviour key tables. Plain data plus schema validators. | L0 | L2 `sim`, L3, L4, L5, L6 | Content is *data*. It must be loadable and validated with no engine present (a schema test runs with only `core`). If content imported sim, sim's iteration order and RNG would leak into data authoring, and the "data-only change" promise (§8) would be false. |
| **L2 `sim`** | `src/sim/` | The game engine: ECS, component stores, the scheduler and system registry, combat, abilities, progression, AI, boss FSM, stage FSM, spatial hash, pools, rule implementations. Consumes content read-only through a registry snapshot. | L1, L0 | L3 `services`, L4 `render`, L5 `ui`, L6 `app`; `three`, `react`, any DOM | The sim must run **headless**: in Vitest, no DOM, no WebGL, no timers (charter §2.3, R-14.12). This is the single rule that makes the whole of gameplay unit-testable and replayable. It also keeps gameplay truth free of any rendering or wall-clock concern. |
| **L3 `services`** | `src/services/` | The app-side infrastructure the sim and above consume through injected seams: the frame clock / `SimLoop` driver, OS input capture (produces `InputFrame`), the audio bus, the asset loader, the save service (`idb`), settings persistence. | L1, L0 | L4, L5, L6 | Services are the boundary between the pure engine and the browser. The sim must not import them (it receives them as injected `deps`, charter §2.6); they must not import render/ui or they would drag three/react into headless code. Save must not know about React. |
| **L4 `render`** | `src/render/` | three.js adapters (via R3F or direct: undecided, D-14): scene, camera rig, instanced actors, VFX, telegraph indicators, camera shake, audio *playback* of bus cues. Reads sim snapshots and events only. | L3, **L2 read-only**, L1, L0 | L5, L6; must never *write* sim state | Rendering reads the snapshot and never owns gameplay truth (charter §2.3, R-2.12). Lane S it may take only through sim's read-only snapshot/reader types and `EventSource` — enforced as a narrow allow-list (§6, rule IR-4). Lane D it takes directly from `services/save`, with no sim in the path (IR-4a). This is why a renderer swap cannot change the game's outcome. |
| **L5 `ui`** | `src/ui/` | React menus, HUD, level-up overlay, pause, results, settings, laboratory, character select. Consumes the throttled UI-state projection and events; owns React/Zustand UI state. | L4, L3, L1, L0 | L6; **L2 directly (at all)** | UI must never read per-frame sim state directly (charter §2.3); it reads the projection (a plain data shape) rather than importing `sim`. This keeps 60 Hz ticks decoupled from React renders (init brief §15.1) and lets the whole UI be developed against a fixture projection with no sim. |
| **L6 `app`** | `src/app/` | The composition root: the Vite entry, `<App/>`, routing between hub and run, React providers, and the *one* module (`src/app/run/`) that wires sim + services + render + ui together and starts the loop. | all layers | — (topmost) | Someone must be allowed to import everything, or nothing could be assembled. Concentrating that in exactly one directory means "no upward imports" is enforceable everywhere else, and the assembly point is a single reviewable file. |

### 2.2 Why downward-only, in one line each

- **Headless testability.** Nothing below a layer can reach up into it, so the sim and content can be exercised by Vitest with no browser (R-14.12; §12).
- **Replaceability.** A layer can be rewritten as long as it keeps its entrypoint (§5); the layers above see only the entrypoint.
- **Blast radius.** A change's possible breakage is bounded above by its layer, never below and never sideways outside declared pushes.
- **Determinism containment.** Every rule that touches wall-clock or unordered iteration (R-16.3) is confined to `sim`, `core`, and `content` by construction, so lint and the architecture test have a small surface to police.

### 2.3 Per-layer contents

The real modules of each layer are in §3.1; planned ones in §3.2.

---

## 3. The module map

### 3.1 The real tree

`src/` today (built unless marked _planned_). Every module has one `index.ts` entrypoint (§4); a directory without one is internal to its parent (§4.1); `internal/` subtrees are private (IR-7).

```
src/
  core/        L0   index.ts barrel
    contracts/        cross-layer type contracts (EventSink, SnapshotReader, HubPort, the UI projection, …; §11)
    content-enums/    closed enums shared by content and sim
    ecs/              entity handle packing (R-16.7)
    errors/           error types with rule-ID / field diagnostics
    events/           the frozen event catalogue types (02 §8.2 owns it)
    ids/              branded ids
    input/            InputFrame (R-14.6)
    math/             Vec2/Vec3, clamps, capsule/AABB primitives
    perf/             perf counters (write-only from hot paths)
    rng/              SplitMix64 and the named streams (R-16.1)
    time/             tick/time helpers
  content/     L1
    tuning/           the live-tuning seam: `LIVE_TUNING` read by the sim, cache rebuilders (D-541)
    abilities/ upgrades/ evolutions/ enemies/(+elites/) bosses/ hazards/ player/ balance/
    events/           RoundEventDef records and their index (11 §5.21)
    maps/verdant_wilds/   region data
    keys/             closed key unions (behaviour, status, effect kinds)
    registry/         ContentRegistry, resolver, validation (load-time schema checks)
    creatures/        the three CharacterDef records
    challenges/       ChallengeDef and ChallengeModifierDef records (R-1.17)
    meta/             upgrades/ (five MetaUpgradeDef, 05 §9.1) and unlocks/ (three UnlockDef, 05 §10.1), collected by meta/index.ts
    (planned) objects, equipment, skins
  sim/         L2
    index.ts          the only surface other layers may name (IR-4)
    bootstrap.ts      createSim(deps)
    step.ts           stepSimulation: the fixed 1/60 s tick
    ecs/ (+pools/)    World, component stores, lifecycle
    systems/          one file per system + registry.ts (fixed order)
    combat/ (+status-effects/)   damage pipeline, health, targeting, collision, projectiles
    abilities/ (+behaviors/)     ability instances and behaviour registry
    upgrades/         offer generator, eligibility, apply, evolution
    progression/      XP curve, level-up FSM, loadout, RunResult, Essence ledger, meta-stats (metaStatsFromLevels), unlock-eval
    ai/ (+behaviours/)           enemy behaviours, movement and attack systems, steering
    spawn/            spawn director, wave controller, caps, elite promotion
    round/            RoundSystem, round state, event-effect registry and effects (R-19)
    boss/             boss FSM, moves, arena mechanics, rewards
    stage/            stage FSM, portal, transitions, final-boss gate
    session/          session FSM, run termination
    lifecycle/ player/ spatial/ world/ physics/ snapshot/ hash/
                      entity lifecycle constants, player entity and kinematic controller
                      (player/kinematics), spatial hash, static world and its sweep/slide
                      (world/ also holds the enemy-move seam), the physics engine's static
                      world (physics/, the one importer of the engine package), render
                      snapshot publication, R-16.5 state hash
  services/    L3
    clock/            SimLoop (fixed-step accumulator)
    save/             SaveService (single IndexedDB writer), envelope, canonical JSON, digest,
                      migrations/, quarantine, settle, meta, unlocks, stats
    input/            InputService (keyboard, pointer and pad to the per-frame InputFrame; pointer lock);
                      InputDevices (app-lifetime: polls the pad source once a frame, the active pad,
                      the input method, R-33.1, R-33.2); input-method (the switch machine);
                      action-bindings (the one bindings table, R-33.6); key-labels;
                      pad/ (pad-source, pad-state, pad-profile, pad-producer, stick-shape: R-33.3 to
                      R-33.5, R-33.9; nav-intent: the menu presses of R-33.8, R-33.10). No three, react or zustand (IR-10)
    settings/         SettingsService and difficulty
    (planned) audio, assets
  render/      L4
    scene/            three.js run renderer (instanced actors, camera rig, ground), canvas host; toon material, outline pass, sky, and the mesh-kind registry that consumes models/
    models/           procedural model recipes, the geometry builder and the model registry (09 §11.11, 16 §12)
    materials/        the material registry, the procedural detail textures and the shared material library (09 §10.13)
    shake/            camera shake controller and cue table (R-4.5, R-28.4); below `scene`, which imports it and re-exports its budget
    world/            static world meshes (floor, boxes), decals, the boss intro
    harness/          lab renderer/driver used by the dev labs
    (planned) actors, effects, telegraphs, audio playback
  ui/          L5
    debug/            dev overlay and its view-model (no React)
    admin/            dev admin overlay panel: React over a published view-model (D-541; not re-exported by `ui`, so a production page never reaches it)
    store/ hud/ overlays/ root/
                      Zustand view-model store (store/input-store: the input method, pad family and
                      bindings the prompts read; written by app/shell/pad-pump; store/menu-press: the pad's menu presses, published by app/shell and read by the in-run overlays), in-run HUD, level-up, pause and results overlays, mount
      root/kit/       (UI v2) the component kit: window/button/tag styles (WINDOW_CSS), Notice, Toast,
                      Confirm, Tooltip, LaterShelf, LocaleMenu, the i18n catalogs and Intl formatters,
                      monogram; InputPrompt, Hint and prompt-strings (R-33.11); imported as `../root/kit` (see the note below)
    start/            Start (N-1) with Boot drawn inside its window
    shell/            the hub shell: routes Start, Boot and the hub tabs; the top bar; the hub keys
    hub/              Camp (camp.tsx, creature-details.tsx), the settings tab; lab/, collection/,
                      statistics/ tabs, one subfolder each, view-models pure over (read model, content)
    settings/         the settings panel shared by the hub tab and the pause overlay
    (planned) sim-bridge/ (the projection push lives in app/run today, below)
  app/         L6
    main.tsx          Vite entry: mounts the game; dev labs behind import.meta.env.DEV
    run/              run composition: sim + input + clock + renderer + UI store, RunUiBridge,
                      restart, results hand-over, the pause notice; the run's metaStats built once
                      from the profile's durable levels
    hub/              HubPort over the save and settings services (profile read model; purchaseUpgrade,
                      which refuses while a run is live, R-18.15)
    shell/            app shell and run lifecycle; pad-pump (polls the devices between runs, feeds the
                      input store)
  tools/glyphs/, public/assets/input/glyphs.svg
                    the controller glyph sprite and the script that draws it (R-33.9)
    dev/              feel/fight/save labs and fixtures (dev only; DECISIONS.md D-11)
    dev/admin/        dev admin overlay host, tunables registry, override store, commands, presets (dev only; D-541)
    (planned) routes
```

Tests live outside `src/` except co-located unit tests; layout is `14-testing.md` §3.

### 3.2 Planned modules and their layer

| Planned module | Layer | Built when |
|---|---|---|
| `ui/sim-bridge` | L5 | not scheduled: the UI projection is pushed by `app/run` (`run-driver.ts`, `UiProjection` in `core/contracts`) |
| `render/effects`, `render/actors` | L4 | when presentation needs them |
| `services/audio`, `services/assets` | L3 | when presentation needs them |
| `app/routes` | L6 | not scheduled: the route graph is `ui/shell/screen-flow.ts` |
| `content/objects`, `content/equipment`, `content/skins` | L1 | not scheduled (`11` §5.18–§5.20) |

`ui/sim-bridge` is the one L5 module allowed a type-only import of `sim/index.ts` (IR-5a). The dependency-cruiser and ESLint rules for it already exist and are inert until the directory exists.

`ui/root/kit` is a module of its own inside `ui/root`, with its own barrel. Every `ui/**` sibling imports it through that barrel as `../root/kit` (or `../../root/kit`), never through `ui/root`'s barrel: `ui/root` mounts the HUD, the overlays, the settings panel and the store, so a module under them that imported `../root` would close an import cycle (rejected by dependency-cruiser's `no-circular`). The kit itself imports nothing from `ui/**` outside it.

---

## 4. Public-API (barrel) policy

A module's **entire** surface is its barrel. Nothing else crosses a module boundary.

### 4.1 How the surface is declared

- Every module directory has exactly one `index.ts` barrel. A module's public surface = the set of names re-exported from that barrel. No other file in the directory is importable from outside the module.
- Barrels re-export **by name**, explicitly: `export { DamageSystem } from "./damage-system";` **never** `export * from "…"`. Wildcard re-exports are banned because they make the surface implicit and let internals leak silently.
- A barrel may not contain logic — only `export` statements and `export type` statements. A barrel with a `const`, a function body, or a side effect is a bug.
- Module *entrypoint* means the directory root (`sim/index.ts`, `sim/upgrades/index.ts`, `content/enemies/index.ts`, …). A directory without a barrel is not a module and cannot be imported from outside its parent; treat it as internal (e.g. `sim/combat/collision/` may be reached only through `sim/combat`'s barrel).

### 4.2 Deep imports are forbidden

**Rule IA-1 (deep-import ban):** an import path may terminate at a module's barrel only. `import { runPipeline } from "@/sim/combat/damage-pipeline"` is a **build error**; the correct form is `import { runPipeline } from "@/sim/combat"`. This is enforced by dependency-cruiser (§6, rule `no-deep-import`) and by the vitest architecture test (§6.3).

Rationale: the barrel *is* the contract. If internals were importable, a caller could depend on a file the owner never intended to support, and the owner could no longer refactor freely (defeating mechanism (b)).

### 4.3 What counts as a public export

A name is public iff it is re-exported from a module barrel. Everything else — every symbol in a module directory not named in the barrel — is **internal**. The bar for promoting a symbol to the barrel:

1. Another module needs it (a caller exists), **or** it is a type that appears in another module's barrel signature.
2. It is specified somewhere in `docs/design/` (a doc names it), **or** it is a `core/contracts` type.
3. Its promotion is reviewed as an API change, not a code change.

If a symbol satisfies none of these, it stays internal.

### 4.4 How internals are marked

We choose **an `internal/` subtree** over a naming convention (a `_` prefix or `@internal` JSDoc) because subtrees are visible in the file tree and are expressible as a path rule, whereas prefixes require every author to remember a convention. Concretely:

- Within a large module (`sim/`, `content/`, `services/`, `render/`, `ui/`), any file the module owner does *not* want imported by peers lives under a sibling `internal/` directory (`sim/combat/internal/…`) **or** is simply not re-exported from the barrel (the default, and preferred). The `internal/` subtree is reserved for helpers that are shared *within* the module but are too numerous to keep flat; it is used sparingly.
- **Rule IA-2:** no module may import another module's `internal/` subtree, at any depth (dependency-cruiser, §6).
- `@internal` JSDoc tags are used only as documentation and are **not** the enforcement mechanism.

### 4.5 Deprecation and the freedom rule

**Rule IA-3 (freedom rule):** anything not exported from a barrel may change, be renamed, or be deleted at will, by anyone, in any PR, with no notice. This is the concrete payoff of mechanisms (a) and (b): the change surface is exactly the barrel, so the set of things you must be careful about is small and declared.

Corollary — **Rule IA-4 (deprecation):** removing or changing a name that *is* in a barrel is a breaking change and must go through the migration path: keep the old export as a `@deprecated` re-export for one release, update all call sites (found by lint, §6), then delete. A barrel name is removed only when `rg`/lint finds zero callers outside the owning module.

---


## 5. Import rules

The complete, enforceable list. Each rule is a named constant so it can be cited by tests, PR review, and dependency-cruiser config. "Import" below means a static ES `import`; dynamic `import()` obeys the same rules.

| ID | Rule | One-line reason |
|---|---|---|
| **IR-0** | `core` imports nothing from the project. It may use only the standard library and its own files. | The shared vocabulary must not create cycles or drag any layer under every other. |
| **IR-1** | `content` imports only `core`. | Content is data; a schema test must run with no engine present. |
| **IR-2** | `sim` imports only `core` and `content`. | Headless determinism (R-16.3, R-14.12): no DOM, no `three`, no `react`, no timers, no `services`. |
| **IR-3** | `services` imports `core` and `content`, and may import `sim` only through `sim/index.ts` and only type-only (IR-3a). It must not import `render`, `ui` or `app`. | Services are the browser boundary injected *into* sim; they must stay out of the render/React graph. Enforced by dependency-cruiser `services-no-upward`, `services-sim-barrel-only`, `services-sim-type-only`. |
| **IR-3a** | `services/save/*` may `import type` from `sim/index` (`RunResult` and other snapshot/result *types*); it imports no sim runtime value. | The save layer persists a run result without depending on sim implementation. |
| **IR-4** | `render` imports `sim` **only** through `sim/index`'s read-only surface: `RenderSnapshot`/`UiProjection` readers and the **lane S** `EventSource`. It may not call `stepSimulation`, mutate sim state, or reach any other sim module. `render` must not import `ui` or `app`. **This rule covers lane S only.** Lane D does not reach `render` through `sim`: it is delivered directly from its L3 producer, `services/save`, and its subscription is scoped by IR-4a. | Rendering reads snapshots and never owns gameplay truth (R-2.12); a renderer swap cannot change the outcome. |
| **IR-4a** | **Lane D has exactly one producer and a fixed consumer scope.** The producer is `services/save` (L3, `SaveService`) — no `sim` module, and no other `services/*` module, may emit a lane-D event. It may be subscribed to by `render` (L4), `ui` (L5) and `app` (L6); **L1 `content` and L2 `sim` must never subscribe to it or read it** (`02` §8.1.1 states exactly this bar — L1/L2, and neither more nor less). **L0 is not barred:** `core/events` is where §8.5 requires the lane-D kinds to be *declared*, so `core` declaring them is mandated, not forbidden; what is forbidden is a *sim-layer* read, because that is the one that would make the simulation depend on a durable outcome. A lane-D event carries **no `tick`** and may never be hashed, replayed, or inferred into gameplay state. | The lanes differ in *producer*, not just in payload (`02` §8.1.1). A sim subscription to a durable outcome would make the simulation depend on a wall-clock write and break the replay contract (R-16.3, R-16.5); a second L3 emitter would be a general bus by the back door (IR-12, `02` §8.5). This row states the owner's bar and adds none of its own. |
| **IR-5** | `ui` must **not** import `sim` at all — no values, no types, not even `sim/index`. It consumes the UI projection (a plain data shape) and the Zustand store the projection is pushed into. | Decouples 60 Hz ticks from React renders (init §15.1) and lets the whole UI run against a fixture projection. |
| **IR-5a** | The sole exception to IR-5: `ui/sim-bridge` may `import type { UiProjection }` from `sim/index` and must import no sim runtime value, call no sim function, and reach no other `sim/*` module. Every other `ui/**` module remains bound by IR-5 unqualified. | `ui/sim-bridge` is the module that *performs* the projection push (LAY-1); it must name the projection's type to write it. Sited at L5 so the write stays downward (`ui` → `ui/store`), never upward. Enforced by dependency-cruiser rule `sim-bridge-sim-type-only` (§6.1). |
| **IR-6** | `app` may import every layer. Nothing imports `app`. | One composition root; "no upward imports" stays enforceable everywhere else. |
| **IR-7** | No module imports another module's `internal/` subtree (IA-2). | Internals are not a public contract; keeping them unreachable preserves the freedom rule. |
| **IR-8** | No circular dependencies, at any granularity (module or file). | Cycles make the dependency graph unnavigable and defeat blast-radius reasoning. Enforced by dependency-cruiser `no-circular`. |
| **IR-9** | No side-effectful top-level code in `sim/**` or `content/**`: no top-level `Math.random`, `Date.now`, `performance.now`, `setTimeout`/`setInterval`, `new Audio`, DOM access, or registry mutation that depends on import order. Registries are populated by explicit `register…()` calls from the module barrel or by declarative data, never by import side effects. | Any of these makes sim non-deterministic (R-16.1–R-16.3) or makes test order significant. |
| **IR-10** | `sim` imports none of `three`, `@react-three/*`, `react`, `react-dom`, `zustand`, `idb`, or a physics engine package except in `sim/physics/engine.ts`, the one file that imports it (`DECISIONS.md` D-527, D-528); `services` imports none of `three`, `@react-three/*`, `react`, `react-dom`, `zustand` or the engine; `idb` is imported only under `services/save/`. `render`, `ui` and `app` are not restricted by package name. The engine package is the determinism-bearing build (`R-16.5`'s physics artifact constraint, binding since D-527); `render`, `ui` and `services` never import `sim/physics` (`physics-sim-only`); the app's boot and the dev lab mount import it (to load the wasm and install the enemy mover, D-529) and no `sim` module outside `sim/physics` does, so `sim/player/kinematics` does not import it until the step that moves the player. | Keeps the sim/graphics/IO dependency sets disjoint. Enforced by dependency-cruiser `sim-no-browser-libs`, `services-no-browser-libs`, `engine-package-one-importer`, `physics-sim-only`, `idb-only-in-save`. |
| **IR-11** | `content/**` may not import from any `sim/`, `render/`, `ui/`, `services/`, or `app/` module. | Content is authored data; the direction is always content → sim, never back. |
| **IR-12** | Cross-layer communication is **commands down, events/snapshots up** (§10): a lower layer never calls an upper layer; an upper layer never mutates lower-layer state except through the layer's declared command API. | This is the rule that makes state ownership (§10) hold; everything else about layers is about *imports*, this one is about *writes*. |

> Rules IR-0…IR-8 are path/import-shape constraints and are mechanically enforced (§6). IR-9 and IR-12 are behavioural and are enforced partly by lint (banned identifiers, §6.2) and partly by review; the architecture test asserts the visible half (no `Math.random`/`Date.now` tokens in `sim`/`content`).


---


---

## 6. Enforcement

Three independent mechanisms; all must pass in `pnpm run lint` and `pnpm run test`. Each catches something the others miss.

### 6.1 dependency-cruiser — import-graph rules

`dependency-cruiser.config.cjs` (run by `pnpm run depcruise`, also part of `pnpm run lint`) reads `tsconfig.json`, so it resolves relative, extensionless and `@/` alias specifiers alike. Its forbidden rules:

| Rule name | Enforces |
|---|---|
| `no-circular` | IR-8 |
| `core-imports-nothing`, `content-imports-only-core` | IR-0, IR-1 |
| `sim-no-upward` | IR-2 (sim imports only core and content) |
| `sim-no-browser-libs`, `services-no-browser-libs`, `idb-only-in-save` | IR-10 |
| `services-no-upward`, `services-no-render-ui-app` | IR-3 |
| `services-sim-barrel-only`, `services-sim-type-only` | IR-3, IR-3a (type-only import of `sim/index.ts`) |
| `render-sim-surface-only`, `render-no-ui-app` | IR-4 |
| `ui-no-sim`, `ui-no-app` | IR-5 |
| `sim-bridge-sim-type-only`, `sim-bridge-type-only` | IR-5a |
| `app-no-importers` | IR-6 |
| `no-internal-subtree` | IR-7 |
| `no-deep-import-into-<layer>` (one per layer) | IA-1/IA-2: a layer is imported only through its barrel |

IR-4a's producer bar (lane D has one producer) is not a path rule, because lane-D and lane-S kinds share `core/events`; it is checked by the architecture test (§6.3).

### 6.2 eslint — identifier-level and boundary rules

`.eslintrc.cjs` (ESLint 8, legacy config, `eslint-plugin-boundaries`):

- `boundaries/element-types` mirrors the layer table, with `ui/sim-bridge` as its own element so IR-5a can be expressed. The plugin resolves relative and extensionless imports but **not** tsconfig path aliases; dependency-cruiser covers the alias form, so between the two every specifier form is covered.
- **IR-9 determinism guards** in `src/sim/**` and `src/content/**`: banned globals (`Date`, `performance`), `Math.random`, `Date.now`, `performance.now`, `new Audio`/`new Image`, timers, `window`/`document`, and the `R-16.6` float policy as an allow-list (`Math.<name>` is rejected unless it is `sin`/`cos`/`atan2`/`sqrt`, an exact op or a constant; `**` is rejected).
- **NS-1** (§9): `no-restricted-syntax` bans `switch` on a content `kind`/`type` outside registries, `effect-handlers` and listed behaviour modules.
- No `export *` and no `export =` (barrels re-export by name, §4.1).
- Perf rules for hot paths (`13-performance.md`).
- **`horden/no-history-comments`** (`tools/eslint-plugin-horden`, everywhere): comments explain the code, not its history (`AGENTS.md` §5). It fails on task ids, review-round and ruling narration, ISO dates and `file.ts:123` citations in comments; rule IDs, `§` anchors, `D-11`/`Q-17`-style ids and `@M7` tags pass. `tests/architecture/no-history-comments.test.ts` pins both directions.

### 6.3 The architecture tests

`tests/architecture/**` (Vitest) checks what neither tool sees: `layers.test.ts` and `import-graph.ts` build the import graph and assert the layer table; `negative.test.ts` plants illegal imports and asserts they are rejected (both directions: illegal input fails, sanctioned input passes); `determinism-lint.test.ts`, `float-policy-lint.test.ts` and `clock-determinism-lint.test.ts` run ESLint over planted sources; `no-switch.test.ts` asserts NS-1; `system-order.test.ts` asserts the fixed system order; the `perf-*` tests guard hot-path counters and allocation.

### 6.4 What each mechanism catches

| Violation | dependency-cruiser | eslint | architecture test |
|---|---|---|---|
| Upward or sideways import, any specifier form | yes | relative forms | yes |
| Deep import past a barrel | yes | no | yes |
| Cycle | yes | no | yes |
| `Math.random`/`Date.now`/timers/DOM in sim | no | yes | yes (planted sources) |
| `switch` on a content kind | no | yes | yes |
| Lane-D producer/subscriber bar (IR-4a) | no | no | yes |

A rule with no check is dropped silently (`AGENTS.md` §3): when a rule above has no row here, writing its check is part of the change that needs it.

---

## 7. Extension recipes

The payoff of this document. Each recipe is a file-by-file checklist. **"Not touched" is load-bearing:** if completing a recipe requires editing a file it does not list, the design has failed and the fix is to add a registry entry, not to branch an existing system (§9). File creation is listed first; *modification* of an existing file is always exactly one registry/index line and is called out separately.

### 7.1 Add a new ability (data + behaviour)

An ability is a **`AbilityDef` record** (L1) plus, if its behaviour is new, one **behaviour factory** (L2).

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/abilities/<ability-id>.ts` | The `AbilityDef` record: id, name, targeting strategy, cooldown/interval, damage shape, slot rules, tags. |
| 2 | modify (1 line) | `src/content/abilities/index.ts` | Add the def to `ABILITY_DEFS`. |
| 3 | create *(only if new behaviour)* | `src/sim/abilities/behaviors/<behavior-key>.ts` | The `BehaviorFactory` — spawns projectiles/zones/etc. via the public combat API. |
| 4 | modify (1 line) *(only if new behaviour)* | `src/sim/abilities/behaviors/table.ts` | Add the factory to `PRODUCTION_BEHAVIOR_TABLE` under its `DeliveryKind`. |
| 5 | modify (1 line) *(only if new behaviour)* | `src/content/keys/index.ts` | Add the new kind to the `DeliveryKind` union and `DELIVERY_KINDS`. |
| 6 | create *(tests)* | `tests/unit/sim/abilities/<behavior-key>.test.ts` | Headless unit test. |

**Not touched:** `sim/abilities/ability-system.ts`, `sim/systems/registry.ts`, `sim/combat/*`, any renderer, any UI file, any other ability. The ability system fires *whatever the def says* by looking the behaviour up in the registry — it never names an ability. If the delivery kind already exists (a projectile/zone/aura variant), steps 3–5 are omitted entirely and the change is **pure data, two files**.

### 7.2 Add a new enemy archetype

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/enemies/<archetype-id>.ts` | The `EnemyDef`: hp/speed/damage base, behaviour id, spawn weight, body shape, elite-eligibility. |
| 2 | modify (1 line) | `src/content/enemies/index.ts` | Add to `ENEMY_DEFS`. |
| 3 | modify (1 line) | `src/content/balance/spawn-weights.ts` | Add the weight to `SPAWN_WEIGHTS`. |
| 4 | create *(only if new behaviour)* | `src/sim/ai/behaviours/<behavior-id>.ts` | The `EnemyBehaviour` module (think + emit intent/attack requests). |
| 5 | modify (1 line) *(only if new behaviour)* | `src/sim/ai/behaviours/registry.ts` | Register the behaviour. |
| 6 | create *(visuals, optional)* | `src/render/models/` recipe + `render/models/registry.ts` line (R20) | The archetype's model, drawn through `render/scene/visuals.ts` (R14). |

**Not touched:** `sim/spawn/spawn-director.ts`, `wave-controller.ts`, `placement.ts`, `archetype-table.ts`, `sim/ai/enemy-attack-executor.ts`, the enemy movement and attack systems. The spawn director picks archetypes by weight from the table; the AI system dispatches by behaviour id. A *pure data* enemy (existing behaviour) is steps 1–3 only.

### 7.3 Add a new elite modifier

An elite modifier is an `EliteModifierDef` record (`{ id, kind, params }`, `06` §6.2) in `ELITE_MODIFIER_DEFS`; elite records (`ELITE_DEFS`) draw one from their `modifierPool`, and `sim/spawn/elite-promotion.ts` promotes.

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/enemies/elites/modifiers/<modifier-id>.ts` | The `EliteModifierDef`: `kind` and its `params`. |
| 2 | modify (1 line) | `src/content/enemies/elites/modifiers/index.ts` | Add to `ELITE_MODIFIER_DEFS`. |
| 3 | modify (1 line) | `src/content/enemies/elites/<elite-id>.ts` | Add the id to each elite's `modifierPool` that may draw it. |
| 4 | create *(only if it adds behaviour)* | `src/sim/ai/behaviours/<overlay-id>.ts` | The overlay behaviour module. |
| 5 | modify (1 line) | `src/sim/ai/behaviours/registry.ts` | Register the overlay. |

**Not touched:** `sim/spawn/elite-promotion.ts` (it rolls from the table), any system. Modifiers that only change stats are **pure data, three files**.

### 7.4 Add a new upgrade

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/upgrades/<upgrade-id>.ts` | The `UpgradeDef`: category (`attribute` / `ability_upgrade` / `fallback`), rarity, eligibility predicate id, effect list, level cap. |
| 2 | modify (1 line) | `src/content/upgrades/index.ts` | Add to `UPGRADE_DEFS`. |
| 3 | create *(only if a new effect kind)* | `src/content/keys/index.ts` + `src/sim/upgrades/apply.ts` handler | — see §7.4a |

**Not touched:** `sim/upgrades/offer-generator.ts`, `rarity.ts`, `eligibility.ts`, `sim/abilities/slots.ts`, `level-up-system`, the level-up overlay. The generator draws from `UPGRADE_DEFS` weighted by rarity and filtered by eligibility; the overlay renders whatever offers arrive. **A stat-only upgrade is pure data, two files.**

#### 7.4a The one exception: a genuinely new *effect kind*

Most upgrades only push `StatModifier`s or reference an existing ability. If an upgrade needs a new *effect kind*, that kind must exist in `content/keys`' `UpgradeEffectKind` union and have a handler in the apply dispatch. This is the single place a recipe touches an existing sim file, and it is by design: the apply dispatch is a **registry** (§9), so adding a kind is *adding a table entry* in `EFFECT_HANDLERS`, not editing a `switch`. Files: `src/content/keys/index.ts` (+1 union member), `src/sim/upgrades/apply.ts` (`EFFECT_HANDLERS`) (+1 registry entry, this file only), and the def. No other file changes — because every upgrade of that kind references the kind by string.

### 7.5 Add an evolution recipe

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/evolutions/<evolution-id>.ts` | The `EvolutionDef`: base ability id, required upgrade ids/levels, resulting ability overrides (stat deltas, behaviour override key or none). |
| 2 | modify (1 line) | `src/content/evolutions/index.ts` | Add to `EVOLUTION_DEFS`. |
| 3 | create *(only if the evolved form is a new behaviour)* | `src/sim/abilities/behaviors/<key>.ts` + `registry.ts` + `content/keys` | As in §7.1 steps 3–5. |
| 4 | create *(test)* | `tests/unit/sim/upgrades/<evolution-id>.test.ts` | Headless arming + application test. |

**Not touched:** `sim/upgrades/evolution.ts`, `level-up-system`, the offer generator. The resolver checks `EVOLUTION_DEFS` against the run's owned abilities/upgrades each offer pass; a recipe that references *existing* abilities and only changes stats is **pure data, two files**.

### 7.6 Add a status effect

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/sim/combat/status-effects/<effect-id>.ts` | The effect module: `apply`/`onTick`/`onExpire`, stack policy, the `EffectKind` it registers under. |
| 2 | modify (1 line) | `src/sim/combat/status-effects/registry.ts` | Add to `STATUS_EFFECT_REGISTRY`. |
| 3 | modify (1 line) | `src/content/keys/index.ts` | Add the kind to `EffectKind`. |
| 4 | create *(test)* | `tests/unit/sim/combat/status-effects/<effect-id>.test.ts` | Deterministic apply/tick/expire test. |

**Not touched:** `sim/combat/status.ts` (the container only stores and ticks instances by kind), `StatusEffectSystem`, the damage pipeline, any renderer (new statuses reuse the VFX-kind mapping, which is a render-side registry an author *may* extend as a display-only change). No system branches on an effect id.

### 7.7 Add a new map region

The MVP scope is one region family (`verdant_wilds`); the recipe is written so a second region is additive (R-13.1–R-13.3).

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/maps/<region-set>/region-<region-id>.ts` | The `RegionDef` (`11` §5.11): bounds, elevation, obstacles, hazards, spawn and portal anchors, player start, boss arena. |
| 2 | modify | `src/content/maps/<region-set>/colliders.ts` | The region's collider set. |
| 3 | modify (1 line) | `src/content/maps/<region-set>/index.ts` | Add to the region lookup table. |
| 4 | modify (1 line) *(if it introduces a new hazard kind)* | `src/content/keys/index.ts` | Add to `HazardKind`. |
| 5 | create *(only if a new hazard kind)* | `src/content/hazards/<kind>.ts` (hazard def; the tick behaviour is not yet registry-keyed in `sim`; _planned_) | The hazard tick module. |
| 6 | create *(optional, presentation)* | `src/render/world/` | Environment meshes for the region (`public/assets/` intake not built). |

**Not touched:** `sim/stage/*`, `sim/world/{ground,bounds,static}.ts`, `sim/spawn/*`, any system. Regions are *loaded* by `sim/stage/transition.ts` through the map lookup; the world queries (ground/bounds/static) read whatever the loaded region supplies. A region reusing existing hazard kinds is **pure data, three files**.

### 7.8 Add or replace an object's 3D model

The property this buys: **a model is swapped with no code change.** Not built: there is no GLB
intake, no `public/assets/models/` tree and no `services/assets` loader yet; models are procedural
recipes (R20).

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create *(if a new object)* | one record in the object-spec section of `11-content-schemas.md` | The per-object spec: `objectId`, class, collision shape, dimensions, budgets, required clips, `glbPath`, `status`. |
| 2 | create | `public/assets/models/<class>/<objectId>.glb` | The conforming model, or nothing at all while `status: placeholder`. The `models/` segment is required — `09` §11.1's layout and `16` §2.1's `glbPath` both place every object GLB under `public/assets/models/`. |
| 3 | create *(if the source is not already glTF)* | a manifest beside the source (`content/assets/<assetId>.asset.json`, `09` §11.6.1) | Source format, declared scale, forward-axis and pivot overrides, clip-name mapping — the declarations the converter cannot infer. |
| 4 | run | the **build-time intake step** (`09` §11) | Normalises the source to the `09` §11.3 contract and **rejects** a non-conforming file with a named error. Output is checked in, like the map colliders above. |
| 5 | **modify nothing in `src/`** | — | A replacement **keeps the same `objectId`**, so the record's `modelId` is unchanged and `glbPath` re-derives from that id by `09` §11.1's convention. There is **no `.ts` edit** in a replacement. |
| 6 | modify (2 fields) | the object-spec record (`16` §4) | Re-record `visualBoundsM` to the new mesh's measured extent and advance `status`. These are the **only** two fields a swap touches (`16` §6.3 step 3). |

Step 5 never edits `src/content/<class>/index.ts`. `16` §6.3 step 5 states the acceptance rule:
*"**If any `.ts` file appears in the diff, the swap was not a swap**"*, and `16` §6.4's **S10** is
*"No `.ts` file is in the diff"*. A replacement reuses the object's **`objectId`** (this section's
next paragraph says so), and `glbPath` is **derived** from that id by naming convention rather than
stored (`16` §2.3, `09` §11.1) — so nothing in `src/` has any reason to change. Editing `index.ts`
would be a **new object**, not a replacement, and would make a model swap a code change. `16` owns
the swap contract (`16` §1.2); `10` owns this recipe, and the recipe conforms to the contract.

**Where a `.ts` edit *is* legitimate, and why it is a different recipe.** Adding a genuinely new
object — a new `EnemyDef`, a new boss — is §7.1's "add content" recipe, and it does create a record
and touch a registry `index.ts`. That is a **new object with a new `objectId`**, which the paragraph
below already distinguishes. It is not this recipe.

**Not touched:** any system, any component, `render/actors/*`, `services/assets/*`, and — for a
replacement — **`src/content/**` in full**. The render layer resolves `modelId` through the registry
and binds by **mesh-kind**; the spec fixes pivot, forward axis, clip names and scale so a replacement
cannot silently rotate, sink or resize. The swap's whole diff is: one `.glb` added, one `.glb`
removed, and two fields of the object-spec record.

**A different `objectId` is a new object, not a replacement** — reusing an id for a different
creature changes what every existing citation means. Rename the old record to a tombstone
(§7.3 of `11`) rather than repurposing its id.

### 7.9 Add a new permanent upgrade

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/meta/upgrades/<meta-upgrade-id>.ts` | The `MetaUpgradeDef` of `05` §9.1: `stat` (a `MetaStatKey`), `effectPerLevel`, `costBase`, `levelMax`. |
| 2 | modify (1 line) | `src/content/meta/index.ts` | Add to `META_UPGRADE_DEFS`. |
| 3 | modify (1 line) | `src/core/contracts/meta.ts` | Add the id to `MetaUpgradeId`; a new `stat` also needs a `MetaStatKey` and a consumer, which is a rulebook change (R-15.13). |
| 4 | create *(test)* | `tests/unit/sim/progression/meta-<meta-upgrade-id>.test.ts` | Asserts the clamped term reaches the run at bootstrap. |

**Not touched:** `services/save/meta.ts` (it purchases from `META_UPGRADE_DEFS`), `sim/progression/meta-stats.ts` (it folds whatever the table supplies at run start), `ui/hub` (the laboratory renders the table). **No save-schema change:** D2 holds one level per id (`12` §2.2) and a missing key reads as level `0`, so a new id needs no migration; only `MetaUpgradeId` in `core/contracts` grows. (`DECISIONS.md` D-302).

### 7.10 Add a new UI screen

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/ui/<area>/<screen>.tsx` | The screen component, reading **only** `ui/store` + the UI projection. |
| 2 | create *(if it needs new UI state)* | `src/ui/store/<screen>-store.ts` | A Zustand store for this screen's UI-only state. |
| 3 | modify (1 line) | `src/ui/shell/screen-flow.ts` | Add the screen to the route graph. |
| 4 | create *(test)* | `tests/unit/ui/<area>/<screen>.test.tsx` | Renders against a **fixture** `UiProjection`; needs no sim. |

**Not touched:** any `sim/`, `services/`, or `render/` file; `app/run`'s projection push (unless the screen needs a new projection field, in which case the underlying sim doc owns the projection change and this recipe adds one field read). The screen cannot accidentally couple to sim because **IR-5 forbids importing it at all** — the boundary rule is what makes this recipe safe.

### 7.11 Add a new event type

Events are declared once in `core/events` (the payload union) and consumed by whoever subscribes.

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | modify (1 line in the union + 1 in the map) | `src/core/events/index.ts` | Add the payload interface and the `EventKind` member. |
| 2 | modify (1 line) | emitting site's own module | The owning system emits the event where the fact occurs. |
| 3 | modify (1 line) | `src/render/<consumer>` or `src/services/audio` or `src/ui/store` | Optional subscriber (render FX, audio cue, HUD toast). |

**Not touched:** any module that does not care about the event; the event bus; any other events. Subscribers are additive — a new event type adds a case to *no* existing `switch` because the sim writes it into the event buffer and consumers iterate the buffer by kind via their own dispatch table. `core/events` is the **single declaration site**; no module declares its own event union.

### 7.12 Add a new system to the scheduler

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/sim/systems/<my-system>.ts` | The system module exporting a `SystemDef` (`id`, `order`, `phaseMask`, `run(sim, input)`). |
| 2 | modify (1 line) | `src/sim/systems/registry.ts` | Add the `SystemDef` to `REGISTRY` with its `order`. |
| 3 | create *(test)* | `tests/unit/sim/systems/<my-system>.test.ts` | Headless step test over a fixture world. |

**Not touched:** `sim/step.ts` (it runs *whatever is registered*, by phase mask), every other system, the loop. The scheduler iterates `REGISTRY` sorted by `order`; a system declares which session phases it runs in via its phase mask. A system that needs a new *phase* is a rare, deliberate change owned by `02-simulation.md`; ordinary systems never require one.

---

## 8. Registry tables

The canonical list of every registry in the codebase. A **registry** is a data structure mapping a stable string key to a value (a factory, a handler, or a record), read by exactly one consumer family and written only at module-load/assembly time. If you find yourself writing a `switch` over a discriminated value, the value should be a registry key instead (§9).

| # | Registry | Location | Key type | Entry shape | Who reads it | Rule to add an entry |
|---|---|---|---|---|---|---|
| R1 | **Ability behaviour** | `src/sim/abilities/behaviors/table.ts` (`PRODUCTION_BEHAVIOR_TABLE`; the table type and builder are `behaviors/registry.ts`) | `DeliveryKind` (from `content/keys`) | `BehaviorFactory` (`behaviors/behavior.ts`) | `sim/abilities/ability-system.ts` | Create a factory file, add one line to the table, add the kind to `DeliveryKind`/`DELIVERY_KINDS`. Nothing else. |
| R2 | **Enemy behaviour modules** | `src/sim/ai/behaviours/registry.ts` | `EnemyBehaviourId` | `EnemyBehaviour` — `{ think(ctx, enemy) => { intent, attacks } }` | `sim/spawn/spawn-drain.ts` (`BEHAVIOURS.factoryFor`) | Create a module file, add one line; add the id to the union. |
| R3 | **Status effect** | `src/sim/combat/status-effects/registry.ts` | `EffectKind` | `StatusEffectDef` — `{ apply, onTick?, onExpire?, stackPolicy }` | `sim/combat/status.ts` (driven by `sim/systems/status-effect-system.ts`) | Create the effect module, add one line, add the kind to `content/keys`. |
| R4 | **Upgrade effect handlers** | `src/sim/upgrades/apply.ts` (`EFFECT_HANDLERS`) | `UpgradeEffectKind` | `(run, mod: UpgradeEffect) => void` | `sim/upgrades/apply.ts` | Add one map entry; no other file. (§7.4a) |
| R5 | **Event definitions** | `src/core/events/index.ts` | `EventKind` | payload interface + map entry | every emitter/subscriber | Add the payload type and one union member; consumers opt in. (§7.11) |
| R6 | **System registry** | `src/sim/systems/registry.ts` | `SystemId` | `SystemDef` — `{ id, order, phaseMask, run }` | `sim/step.ts` | Create the system file, add one line with its order key. (§7.12) |
| R7 | **Content registry** | `src/content/registry/index.ts` | content ids (`AbilityDefId`, `EnemyDefId`, …) | `ContentRegistry` (`registry/registry.ts`, `lookup(kind, id)`), built by `loadContent()` (`registry/resolver.ts`) | `sim/bootstrap.ts`; systems import the `*_DEFS` they read through each content barrel | Add the def to its `*_DEFS` index; the registry assembles automatically. |
| R8 | **Upgrade definitions** | `src/content/upgrades/index.ts` | `UpgradeDefId` | `UpgradeDef` | `sim/upgrades/offer-generator.ts`, `eligibility.ts` | Create the def file, add one line. (§7.4) |
| R9 | **Evolution recipes** | `src/content/evolutions/index.ts` | `EvolutionDefId` | `EvolutionDef` | `sim/upgrades/eligibility.ts`, `sim/upgrades/deliverable.ts` (applied by `sim/upgrades/evolution.ts`) | Create the recipe file, add one line. (§7.5) |
| R10 | **Hazard kinds** | `src/content/hazards/index.ts` (defs); a sim hazard registry is _planned_ | `HazardKind` | hazard tick module `(ctx, hazard) => void` | `sim/world/hazards.ts`, `CollisionSystem` | Create the module, add one line, add the kind to `content/keys`. (§7.7) |
| R11 | **Elite records** | `src/content/enemies/elites/index.ts` (`ELITE_DEFS`) | `EliteDef["id"]` | `EliteDef` | `sim/spawn/spawn-drain.ts`, `sim/systems/spawn-system.ts`, `sim/combat/elite-codes.ts` | Create the def, add one line. Modifiers are R29. |
| R12 | **Spawn weights** | `src/content/balance/spawn-weights.ts` (`SPAWN_WEIGHTS`) | `RegionWeightKey` | `SpawnWeightRow` (one weight per archetype column) | `sim/spawn/archetype-table.ts` | Add one row. (§7.2) |
| R13 | **Targeting strategies** | `src/sim/combat/targeting.ts` (`resolvers`) | `TargetStrategy` | `(ctx, params) => EntityHandle[]` | `sim/systems/targeting-system.ts` | Add one map entry beside the existing strategies. |
| R14 | **Actor visuals** (L4) | `src/render/scene/visuals.ts` (`VISUALS`) | `MeshKindId` (the snapshot's mesh-kind lane) | `VisualSpec` | `render/scene` | Add one entry; **presentation only** — never affects sim. |
| R15 | **Audio cues** (L3) | `src/services/audio/cues.ts` (cues) and `bindings.ts` (event kind → cues) | cue id / `EventKind` | cue record (`R-31.14`) / binding (`R-31.15`) | `services/audio`, `app/run/audio-sink` | Add one cue record and one binding entry; **presentation only**. |
| R16 | **Meta upgrades** | `src/content/meta/index.ts` (`META_UPGRADE_DEFS`) | `MetaUpgradeId` (`core/contracts`) | `MetaUpgradeDef` | `services/save/meta.ts`, `sim/progression/meta-stats.ts`, `ui/hub/lab` | Create the def, add one line, add the id to `MetaUpgradeId`. (§7.9) |
| R17 | **Unlocks** | `src/content/meta/index.ts` (`UNLOCK_DEFS`) | `UnlockId` (`core/contracts`) | `UnlockDef` | `sim/progression/unlock-eval.ts`, `services/save/unlocks.ts` (merges the earned ids), `ui/hub` | Create the def, add one line. |
| R18 | **Round-event effects** | `src/sim/round/effects/registry.ts` | `RoundEventEffectKey` (from `content/keys`) | `RoundEventEffect` — `{ start, tick, end }` | `sim/systems/round-system.ts` | Create the effect file, add one line, add the key to `content/keys`. |
| R19 | **Round-event definitions** | `src/content/events/index.ts` | `RoundEventId` | `RoundEventDef` | `sim/round/event-draw.ts` | Create the def file, add one line. (R-19.5) |
| R20 | **Model recipes** (L4) | `src/render/models/registry.ts` | `MeshKindId` | `ModelRecipe` | `render/scene` (mesh-kind registry) | Add one recipe file and one line; **presentation only** — never affects sim. |
| R21 | **Materials** (L4) | `src/render/materials/registry.ts` | `MaterialId` | `MaterialDef` — `{ pattern, tileM, strength, glow }` | `render/materials/library.ts`, `render/scene/material-binding.ts` | Add one id and one row; bind it in `material-binding.ts`; **presentation only** — never affects sim. |
| R22 | **Challenges and their modifiers** | `src/content/challenges/index.ts` | `ChallengeDef.id`, `ChallengeModifierDef.id` | `ChallengeDef`, `ChallengeModifierDef` | `sim/bootstrap` (`resolveChallenge`), `ui/hub/camp` | Create the def file, add one line to its source list. (R-1.17) |
| R23 | **Granted-trigger effects** | `src/sim/progression/granted-triggers/registry.ts` (`TRIGGER_EFFECT_HANDLERS`) | `TriggerEffect["kind"]` (`content/upgrades/types.ts`) | `(effect, runtime) => void` | `fireGrantedTriggers` in the same file, called by `sim/systems/damage-system.ts` | Add the effect variant to `TriggerEffect` and one handler; the mapped type makes a missing handler a compile error. |
| R24 | **Boss move behaviours** | `src/sim/boss/boss-move-behaviours.ts` (`BOSS_MOVE_BEHAVIOURS`) | `BossMoveKind` | `BossMoveShapeTest` — `(effect, ctx) => boolean` | `resolveBossMove` in the same file, called by `sim/boss/boss-system.ts` | Add the kind to `BossMoveKind` and one shape test. (R-12.14) |
| R25 | **Boss move effects** | `src/content/bosses/moves.ts` (`BOSS_MOVE_EFFECTS`, `bossMoveEffectFor`) | `BossMoveEffectDef.id` (a move's `abilityRef`) | `BossMoveEffectDef` | `sim/boss/boss-move-behaviours.ts`, `content/bosses/validate.ts` | Add one record to the list. (R-12.14) |
| R26 | **Creatures** | `src/content/creatures/index.ts` (`CHARACTER_DEFS`, `charactersById`) | `CharacterDef.id` | `CharacterDef` | `content/registry/creatures.ts`, `app/run/create-run-sim.ts`, `sim/progression/start-loadout-caller.ts`, `ui/shell/hub-shell.tsx` | Create the creature file, add one element. (R-15.8) |
| R27 | **Bosses** | `src/content/bosses/index.ts` (`BOSS_DEFS`, `bossDefsById`) | `BossDefId` | `BossDef` | `sim/boss/boss-system.ts`, `sim/spawn/boss-invocation.ts`, `sim/spawn/boss-materialisation.ts`, `sim/systems/stage-system.ts` | Create the boss file, add one element. (R-11.1) |
| R28 | **Upgrade prerequisites** | `src/sim/upgrades/eligibility.ts` (`PREREQUISITE_HANDLERS`) | `Prerequisite["kind"]` (`content/upgrades/types.ts`) | `(prereq, input) => boolean` | `prerequisiteHolds` in the same file | Add the kind to `Prerequisite` and one handler. (R-10.10) |
| R29 | **Elite modifiers** | `src/content/enemies/elites/modifiers/index.ts` (`ELITE_MODIFIER_DEFS`, `eliteModifierIndexOf`) | `EliteModifierId` | `EliteModifierDef` — `{ id, kind, params }` | `sim/combat/elite-codes.ts`, `sim/spawn/spawn-drain.ts` | Create the modifier file, add one line. (§7.3) |

**Registries R1–R13, R16–R19 and R22–R29 affect gameplay and live below the render boundary. R14–R15, R20 and R21 are presentation registries and are inert with respect to the simulation** — adding to them can change what a player *sees* but never what the sim *computes* (this is the concrete meaning of R-2.12).

---

## 9. The no-switch rule

**NS-1 (the rule):** no code outside a registry's own entry may branch on a content `kind` / `type` discriminator. A `switch (def.kind)`, an `if (effect.kind === "burn")`, a `def.type === "elite"` comparison — any of these, outside the registry that owns that discriminator, is a violation.

**Why:** a new content kind must **never** require editing an existing system. If a system branches on `kind`, then adding a kind means editing the system, which is exactly the "changing one file breaks the game" failure this document exists to prevent. Registries invert it: the system calls `REGISTRY[def.kind](...)`, so a new kind is a new table entry and zero edits to the system.

**Mechanically checked?** Partially:

- **dependency-cruiser / eslint** cannot detect a `switch` semantically. eslint *can* flag the syntactic shapes: a `no-restricted-syntax` rule bans `SwitchStatement` and `switch` on a member expression whose property is `kind` or `type` **outside** the registry owners (`registry.ts`) and `internal/` helpers:

  ```js
  // .eslintrc.cjs (legacy config)
  const NS1_SYNTAX = [
    { selector: "SwitchStatement > MemberExpression[property.name='kind']", message: "NS-1: …" },
    { selector: "SwitchStatement > MemberExpression[property.name='type']", message: "NS-1: …" },
  ];
  overrides: [{
    files: ["src/sim/**/*.ts"],
    excludedFiles: ["src/sim/**/registry.ts", "src/sim/**/internal/**"],
    rules: { "no-restricted-syntax": ["error", ...IR9_SYNTAX, ...NS1_SYNTAX] },
  }]
  ```
- **the architecture test** asserts that the file that *defines* each key union (in `content/keys`) has exactly one consumer map (its registry) — i.e. that no second module imports the union for the purpose of exhaustive branching. This is a heuristic, not a proof.
- **review** is the final gate: `CODEOWNERS`/reviewer attention on any new `kind`/`type` comparison.

**Sanctioned exceptions** (the only places a discriminator branch is allowed):

| # | Exception | Why it is allowed |
|---|---|---|
| E1 | The **registry's own factory dispatch** (`PRODUCTION_BEHAVIOR_TABLE[kind]`, `STATUS_EFFECT_REGISTRY[kind]`, `EFFECT_HANDLERS[kind]`, `ELITE_DEFS[...]`) | This *is* the indirection the rule demands; there is exactly one, and it is a table, not a chain. |
| E2 | **Exhaustive TS discriminated-union handling at a boundary** — a `switch` over a union that the compiler proves exhaustive (`assertNever` in the default) in a *boundary* module (e.g. `sim/snapshot/publish-render-snapshot.ts` projecting each entity kind to a DTO, or `content/schemas` narrowing a raw literal). | The switch is exhaustive and the compiler *fails the build* when a new member appears, so adding a kind forces a compile error at a single, known place rather than silent misbehaviour. This is additive-safe (the author is told exactly what to handle) and is permitted **only** where the union is closed and the module is the declaration's boundary. |
| E3 | **`content/keys`' own declaration modules** | The union and its registry map are defined together; that is their purpose. |
| E4 | **Presentation registries** (R14/R15) branching on `EventKind` to pick a cue/VFX | Inert with respect to the sim (R-2.12); a missing case is a cosmetic gap, not a gameplay divergence. Prefer a registry, but a presentation `switch` does not violate separability. |

**Not sanctioned** (the common mistakes): branching on `ability.slot`, on `enemy.archetype`, on `upgrade.category`, or on any def field outside a registry; `instanceof` checks in lieu of a kind key; a `default:` that silently no-ops instead of `assertNever` in an exhaustive boundary switch (that turns E2 into an E2-abuse).

---

## 10. State ownership

Every important piece of mutable state has exactly one writer. This is where cross-layer bugs die: a piece of state with two writers has no owner, and the second writer is always a bug waiting to happen.

| State | Single owner (writer) | Readers | Communication direction |
|---|---|---|---|
| **Sim run state** — the `World`: entity stores, component data, the run's RNG streams, the session/level-up/stage FSMs, `runTimeS`, spawn budget, boss state | `sim/**` (only the sim steps its own state) | `sim` reads/writes freely; **no other layer writes it** | **Commands down:** L6 `app/run` constructs it; input arrives as a latched `InputFrame`; the sim does everything else itself. Nothing outside `sim` mutates it. |
| **Render snapshot** (`RenderSnapshot`) | `sim/snapshot/publish-render-snapshot.ts` writes; it is **read-only** to everyone else | `render/**` reads it; `ui` never reads it (it reads the UI projection via Zustand) | **Snapshot up:** the sim publishes it; `render` consumes. `render` never writes back. |
| **UI projection** (`UiProjection`) | `sim/snapshot/ui-projection.ts` writes | `app/run` copies the projection into the Zustand store once it is due (`publishUiProjectionIfDue`); `ui/**` reads Zustand | **Snapshot up → projection:** sim → `app/run` → Zustand → React. The push is at L6 `app/run` (`run-driver.ts`), which may import both `sim` and `ui`; the `ui/sim-bridge` carve-out (IR-5a) is not used, so `ui` imports no `sim`. |
| **UI / Zustand state** — selected run mode, menu panes, hover, modal open/closed, settings-in-view, tooltip | `ui/store` (the stores themselves) | `ui/**` components | UI state is written only by UI. `app/run`'s projection push is the **only** non-UI writer, and it writes only projection-derived fields (HP, XP, offer list) — never menu/local state. |
| **Settings** (`camSensitivity`, `invertY`, `uiScale`, `shakeIntensity`, `bloom`, `damageNumbers`, `cameraDistance`, `reducedMotion`, `difficulty`, …; `HubPort` in `core/contracts`) | `services/settings` | `app/run` (reads at assembly), `render/scene/camera-rig.ts`, `ui` | **Commands down:** settings are read once at run start; a change during a run applies at the next assembly or via an explicit command. |
| **Input** (`InputFrame`) | `services/input` latches the frame | `sim` reads it via the latched seam (R-18.2); nothing else | **Command down:** input → sim, one direction, latched so a frame is never half-read. |
| **Durable save state** — profile, Essence, unlocks, meta tiers, statistics, settings | `services/save/save-service.ts` — **the only IndexedDB writer** (R-18.8) | `ui/hub` reads via `app/hub`'s `HubPort` over the service | **Transaction up:** a run ends → `RunResult` → `settleRun` → one write. No other module opens IndexedDB. |
| **Audio playback state** | `services/audio` | `app/run/audio-sink` submits cues from the event queue | **Command down:** the app layer submits cues; the mixer owns its voices and clock. |
| **Asset cache** (not built) | `services/assets` | `render`, `app/run` | Lazy-load on demand; the cache is a pure memo, no gameplay effect. |
| **Interpolation buffers** (not built as a module) | `render/snapshot` | `render/**` | Written only by the render interpolation from snapshots (presentation-only, R-2.12). |

**Direction summary.** Flow downward is **commands** (construct, latch input, submit cues, start/stop). Flow upward is **events and snapshots** (lane S: the sim emits per-tick events and publishes the two projections; `app/run` pushes the projection into Zustand; the settle path pushes a `RunResult` into the save service). **No layer ever reaches *up* to read or mutate the layer above it**, and no layer above `sim` ever mutates sim state — that is IR-12, and this table is its enforcement in the small.

**The bus has two producer lanes, and this map states both.** `02` §8.1.1 owns the definition; the module-map consequences are IR-4a. Lane membership is a property of the event, fixed in the frozen catalogue (`02` §8.2), not a choice a caller makes:

| | Lane S — simulation facts | Lane D — durable-outcome facts |
|---|---|---|
| Producer | L2 `sim` systems, during the fixed tick | **exactly one** L3 producer: `services/save` (`SaveService`), the only IndexedDB writer |
| Route to a consumer | through `sim/index`'s read-only surface (IR-4) | **directly from `services/save`** — no sim module is in the path |
| Buffer | the double-buffered per-tick buffer | emitted on commit completion; **no per-tick buffer** |
| `tick` field | required | **absent** — there is no tick to correlate it with |
| May be subscribed to by | L3, L4, L5 | L4 `render`, L5 `ui`, L6 `app` |
| **Must never be subscribed to by** | — | **L1 `content` and L2 `sim`** (IR-4a) |
| In the state hash | never | never |

Lane D carries exactly three events — `RunResultCommitted`, `MetaUpgradePurchased`, `CreatureUnlocked` — and the sim is deliberately *not* a consumer of its own durable outcomes: a sim decision that depended on a save outcome would make the simulation depend on a wall-clock write and break the replay contract (`02` §8.1.1; R-16.3, R-16.5). The sim learns of a run's end from `RunEnded` (lane S) and reads committed Essence from the UI projection, never from a lane-D event. **A second L3 emitter is a catalogue change (`02` §8.1.1/§8.2 + a line here), not a local choice** — an unlisted emitter would be a free-form global bus by the back door.

---

## 11. Interface-first contracts

These are the cross-layer interfaces every implementation must honour. They live in **L0 `core/contracts`** (and the read-only snapshot/event types in `core/events`) — they are **the only types that cross a layer boundary**. No module may define a competing shape for any of these; a caller that needs one of these behaviours imports the `core/contracts` type, not a concrete class.

```ts
// ─────────────────────────────────────────────────────────── core/contracts

/** The unit the scheduler runs. Every system implements this. */
export interface System {
  readonly id: SystemId;                 // stable, PascalCase string
  readonly order: number;                // sort key
  readonly phaseMask: SessionPhaseMask;  // which session phases tick it
  run(ctx: SystemContext): void;
}

/** What a system receives each tick (structural injection — no globals). */
export interface SystemContext {
  readonly world: World;                 // sim-internal; not exported past sim/index
  readonly content: ContentReader;
  readonly events: EventSink;            // write-only outbound
  readonly input: Readonly<InputFrame>;  // latched command
  readonly dtTicks: number;              // always FIXED (R-16.2)
  readonly clock: Readonly<SimClock>;
}

/** A behaviour factory: how an ability instance produces its effect. */
export interface BehaviorFactory {
  readonly key: BehaviorKey;
  spawn(ctx: AbilityContext, instance: AbilityInstance): void;
  tick?(ctx: AbilityContext, instance: AbilityInstance): void;
}

/** A status-effect factory. */
export interface EffectFactory {
  readonly kind: EffectKind;
  readonly stackPolicy: "refresh" | "stack" | "ignore";
  apply(ctx: CombatContext, target: EntityHandle, inst: StatusInstance): void;
  onTick?(ctx: CombatContext, target: EntityHandle, inst: StatusInstance): void;
  onExpire?(ctx: CombatContext, target: EntityHandle, inst: StatusInstance): void;
}

/**
 * Write-only event bus, **lane S**. Sim holds this; consumers never write to sim through it.
 * Lane D does not use this sink: it is emitted by `services/save` on commit completion (IR-4a).
 */
export interface EventSink {
  emit<K extends EventKind>(kind: K, payload: GameEvent<K>): void;
}

/**
 * Read-only event stream. Render/audio/UI hold this.
 *
 * Two producers feed consumers through this type, and a consumer's *layer* decides which
 * lane it may take (IR-4a). Lane S reaches a consumer through `sim/index` (IR-4). Lane D
 * reaches L4/L5/L6 **directly from `services/save`** — no sim module is in that path — and
 * is never available to L1 `content` or L2 `sim`. A lane-D event carries no `tick`.
 */
export interface EventSource {
  drain(): ReadonlyArray<GameEvent<EventKind>>;   // consumed once per frame
}

/** Read-only view of the run for the renderer. Double-buffered; never mutated by readers. */
export interface SnapshotReader {
  readonly frame: Readonly<RenderSnapshot>;
  readonly alpha: number;                // interpolation factor in [0,1)
}

/** Read-only, throttled view for the UI. A plain data shape — no sim types leak. */
export interface UiProjectionReader {
  readonly state: Readonly<UiProjection>;
}

/** Read-only content access; the engine never writes content. */
export interface ContentReader {
  ability(id: AbilityDefId): Readonly<AbilityDef>;
  enemy(id: EnemyDefId): Readonly<EnemyDef>;
  upgrade(id: UpgradeDefId): Readonly<UpgradeDef>;
  region(id: RegionId): Readonly<RegionDef>;
  readonly version: string;              // CONTENT_VERSION (R-16.6)
}

/** The save boundary: the sim sees only this, never IndexedDB, never React. */
export interface SaveBoundary {
  loadProfile(): Promise<Profile | null>;
  saveProfile(p: Profile): Promise<void>;         // called ONLY by services/save
  settleRun(result: RunResult): Promise<SettleResult>;
}
```

**Where these are declared today.** `core/contracts` holds `EventSink`, `EventSource`, `RenderSnapshot`, `SnapshotReader`, `UiProjection`, `UiProjectionReader`, `HubPort` and `RunUiBridge`. The others are declared with their producer, because their signatures name types from the layer that produces them (§3 of `AGENTS.md`): the scheduler unit is `SystemDef` (`sim/systems/system-def.ts`, `run(sim, input)`; sim-internal, it crosses no layer); `BehaviorFactory` is a function type in `sim/abilities/behaviors/behavior.ts`; the status-effect factory is `StatusEffectDef` (`sim/combat/status-effects/def.ts`); `SaveBoundary` is `services/save/save-service.ts`; content access is `ContentRegistry.lookup(kind, id)` (`content/registry`) rather than a `ContentReader`. `SystemContext` and `EffectFactory` are not built.

**Hard rules for these types:**

1. **Location:** they live in `core/contracts` (or `core/events` for event payloads). If an interface here needs a concrete type that lives in a higher layer, the design is wrong — hoist the *type* down to `core` or split the interface.
2. **`World` is not a cross-layer type.** `SystemContext.world` is `World`, but `World` is **not** exported from `sim/index` to render/ui — only `sim/snapshot`'s read-only `RenderSnapshot`/`UiProjection` cross the boundary (IR-4, IR-5). `World` crosses from `sim` only to other `sim` modules.
3. **No implementation may add a field to a cross-layer interface out of band.** Widening `SnapshotReader` is a change to this document's contract and to `02-simulation.md`, reviewed as such.
4. **Directions are in the type.** `EventSink` has only `emit`; `EventSource` has only `drain`; `SnapshotReader` is all `readonly`. The type system, not convention, prevents a reader from writing.
5. **The contracts are the seam at which fakes are injected.** A test fakes `ContentReader`, `EventSink`, and `SaveBoundary` — never a concrete system.

---

## 12. Testability as a structural property

Separability is not only about not breaking things; it is about being able to *prove* nothing is broken, cheaply. The layer model makes the sim testable headlessly by construction.

**Why the sim is headless-testable.**

- `sim` imports only `core` + `content` (IR-2). It cannot reach `three`, `react`, `document`, `window`, or a real clock. So there is nothing to mock: a test constructs a `World`, injects a fake `ContentReader` (or the real `content/registry`), injects a `SimLoop`-free tick, and calls `stepSimulation`.
- Time is a **tick count**, not wall-clock (R-16.2). A test advances N ticks deterministically; there is no `await`, no fake timers, no flakiness.
- RNG is the 5 seeded streams (R-16.1); a test seeds them and gets identical output every run.
- Player physics is `sim/player/kinematics`, a pure function of the world's colliders and the player's state (the engine is adopted but does not move the player yet, `DECISIONS.md` D-527, D-528), so a test needs no bridge or stub.
- The session FSM exposes phase masks, so a test can drive the run from `BOOTSTRAP` to `RUN_RESULTS` in pure ticks.

**The canonical test harness (a structural seam for tests only):**

`tests/harness/make-sim.ts` exports `makeSim(opts): SimHarness`: one call builds a sim over the real or a fixture content registry (`tests/harness/content-fixture.ts`) with injected deps and steps it. It lives outside `src/`, so no production module can import it.

**Seams that exist purely for tests** (declare them; do not accidentally couple to them):

| Seam | Purpose | Owner |
|---|---|---|
| `SimDeps` injection | Swap clock, input source, event sink, physics module, content reader | `sim/bootstrap.ts` |
| `tests/harness/make-sim.ts` (`makeSim`) | One-line world + fake-content + step loop | `tests/harness` |
| Deterministic seed parameter on `createSim` | Reproducible runs and golden hashes (R-16.5) | `sim/bootstrap.ts` |
| `hashState` | Assert two runs are identical / a run matches a golden hash | `sim/hash` |
| Fixture `UiProjection` / `RenderSnapshot` builders | Test `ui/**` and `render/**` with no sim | `sim/snapshot` (builders); consumed by `ui`/`render` tests |
| `SaveBoundary` fake | Test the settle path with no IndexedDB | `services/save` |

**The rule that makes it hold:**

> **T-1:** no test for `sim/**` or `content/**` logic may require a WebGL context, a DOM, a browser, a real timer, or a network. Such a test may exist only for `render/**` or `ui/**`, and even there the *sim-side* logic it touches must already have a headless test.

Consequently the test pyramid is: many headless `sim`/`content` unit tests (fast, deterministic, no environment), a smaller set of `ui` component tests against fixture projections, and a handful of Playwright end-to-end tests that exist to prove the *wiring* in `app/run` — not to test gameplay rules, which are already covered headlessly. If a gameplay rule can only be tested in Playwright, a seam is missing.

---

## 13. P4 modules and registries (classes, gear, skill tree)

**Status:** designed for P4 (`15-roadmap.md` §13), not built. The feature set is specified in
`01-core-rules.md` §20–§25, `20-equipment.md`, `21-skill-tree.md` and `22-skill-vfx.md`. Each module joins §3's map, and each
registry joins §8's table, in the branch that creates it; until then neither exists (`AGENTS.md` §5).

| Module | Layer | Public entrypoint holds | Registry it owns |
|---|---|---|---|
| `content/classes` | L1 | `ClassDef` records, the dash-style key union, the `WeaponType` union and R-23.3's rows, validation (R-20.5) | classes; dash styles; weapon types |
| `content/gear` | L1 | base items, affixes, materials, slots, validation | gear bases; affixes |
| `content/skill-trees` | L1 | tree records, heartwood ids, validation | skill trees; heartwood ids |
| `sim/build` | L2 | the pure tree-and-gear fold, the R-22.8 clamp, heartwood effects | heartwood effects |
| `sim/loot` | L2 | the loot system, loot pickups, the run loot ledger | — |
| `ui/hub/armory`, `ui/hub/tree` | L5 | the two hub screens (`08` §16) | — |
| `render/feedback` (B1, built) | L4 | the damage-number pool and its glyph mesh, the number format and styles, the XP orb tiers (`09` §15.1, §15.2) | — |
| `render/effects` (extended) | L4 | the skill effect sets of `22-skill-vfx.md`, their shape union and pool | skill effect sets (inside the existing effect registry, `09` §6.2) |

Existing modules gain registry entries only: `sim/abilities/behaviors` (`ground_line`,
`self_buff`), the projectile motion family (`returning`), `sim/player` (the dash-style factories).
`services/save` gains `currency.goldBalance`, the D9 and D10 domains and two migration steps
(`12` §16). No new import
direction is needed: `sim/build` and `sim/loot` import `content` and `core` only; `app/run` hands
saved data to `sim/build` as plain values; `ui` reaches the save through the existing hub meta port
(`08` §4.6).

