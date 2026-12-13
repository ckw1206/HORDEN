# HORDEN — Design Charter

**Status:** binding. **Purpose:** keep every design document mutually consistent and record the
technical decisions and owner requirements they all assume. If a design doc contradicts this
charter, the charter wins (numbers excepted: `01-core-rules.md` wins on every number).

Source brief: `docs/horden_spec_and_development_plan_init.md` (the init brief) is the _intent_
and the scope ceiling; the documents in `docs/design/` are the _contract_. General operating rules
for agent sessions live in `AGENTS.md` (maintained per `docs/MAINTAINING-AGENTS.md`); the
project-specific engineering rules they apply are §6 below; current project state lives in
`docs/STATUS.md`.

---

## 1. Document set and ownership

| File | Scope | Authority |
|---|---|---|
| `01-core-rules.md` | **The rulebook.** Run structure, all numbers, formulas and state machines | **authoritative** |
| `02-simulation.md` | Fixed timestep, ECS, determinism, IDs, sim/render boundary, event catalogue (§8.2) | mechanics of the sim |
| `03-combat.md` | Damage pipeline, status effects, targeting, projectiles, collision | combat |
| `04-abilities-upgrades.md` | Ability and upgrade model, rarity, evolutions, synergy tags, archetypes | build math |
| `05-progression-meta.md` | XP and level, run rewards, Essence, unlocks, statistics, ranking | meta |
| `06-enemies-bosses.md` | Enemy archetypes, AI modules, spawn budgets, elites, bosses, phases | enemies |
| `07-world-stages.md` | Regions, arena composition, hazards, portals, stage state machine | world |
| `08-ui-ux.md` | Screens, HUD, level-up UI, pause, results, settings, input map, accessibility | UI |
| `09-presentation.md` | Rendering strategy, instancing, VFX, camera, audio, art direction, assets | presentation |
| `10-modules.md` | **Module map, layer rules, public-API policy, extension points, enforcement** | **separability** |
| `11-content-schemas.md` | Schema for every content type, validation, versioning | data |
| `12-save.md` | Save schema, migrations, write policy, defaults | persistence |
| `13-performance.md` | Budgets, pooling, spatial hash, degradation tiers, profiling | performance |
| `14-testing.md` | Test seams, test lists, determinism tests, per-milestone browser evidence | testing |
| `15-roadmap.md` | Milestones, their status, acceptance criteria and gate commands | sequencing |
| `16-object-specs.md` | Per-object asset specs: dimensions, placeholders, intake | asset specs |
| `17-backend-and-services.md` | Post-MVP backend topology. **Not built, not scheduled** | post-MVP design only |
| `19-client-security.md` | Client threat model, browser policy, dependency pinning | client security |
| `20-equipment.md` | Gear slots, base items, affixes, materials, upgrades, loot flow (P4) | equipment |
| `21-skill-tree.md` | The per-class skill tree: graph, branches, cost, respec, run-start fold (P4) | skill tree |
| `22-skill-vfx.md` | Per-skill visual effects: effect sets, colour language use, tests (P4) | skill effects |
| `23-model-standard.md` | The character model standard: frame, joints, poses, budgets, validator, glTF tier | model standard |
| `DECISIONS.md` | Decisions taken, one entry each, with context and reasoning | decision log |
| `RESEARCH-browser-platform-facts.md` | Researched browser and platform facts, with sources | reference |
| `localization-zh-hant.md` | zh-Hant-TW glossary, banned-word list and the no-Simplified-Chinese guarantee | localization (UI layer) |
| `ui-v2/spec-v2.md` | UI v2: components, screens and features of the interface layer (`ui-v2/README.md` indexes the folder) | UI visual and layout layer |

Outside `docs/design/`: `AGENTS.md` (general agent operating rules, roles and workflow),
`docs/MAINTAINING-AGENTS.md` (how to change `AGENTS.md` and related instructions), `README.md`
(front door and commands), `docs/STATUS.md` (current state, open questions), the init brief
(intent and scope). This charter's §6 holds the project-specific engineering rules.

There is no `18`: the milestone-review document was folded into `AGENTS.md` §2 and deleted.

**Cross-reference rule.** `01-core-rules.md` numbers its rules `R-<section>.<n>`. Every other
document cites the ID and never restates the number. Numbers live in exactly one place.

---

## 2. Binding technical decisions (all docs must assume these)

### 2.1 Units, coordinates, time

- Right-handed, **Y-up**, **1 world unit = 1 metre**. Ground plane is XZ.
- Arena bounds are axis-aligned rectangles plus explicit obstacle volumes, sized in metres.
- The simulation timestep is **exactly 1/60 s** (`TICKS_PER_SECOND`), with an integer `tick`.
- Authoring data uses **seconds** and **metres**; the sim converts to ticks at load via
  `secondsToTicks()`. Content data never stores ticks.
- Angles are radians in code, degrees only in UI and settings text.
- The simulation is **deterministic**: seeded PRNG, no `Math.random`, no `Date.now` in sim, no
  float-order-dependent iteration (entity stores iterate in ascending ID order).
- After a long frame the accumulator is clamped to a maximum number of sub-steps and the excess
  time is discarded, never carried (`R-1.1`, `R-14.1`, `R-14.2`).

### 2.2 Entity identity

- An entity handle is `{ index: uint32, generation: uint16 }`, packed. Stale handles are
  detectable by generation mismatch and never resurrect a recycled slot (`R-16.7`).
- ID allocation is per-world, monotonic, recycled through a free-list, so a run's entity ID
  sequence is reproducible.

### 2.3 Layer model (the separability spine)

Strict downward-only dependencies. A module imports **only** from layers below it, and only
through that module's public entrypoint.

```
L6  app          composition root (Vite entry, routing, dev surfaces)   → all
L5  ui           React: menus, HUD, overlays, settings screens          → L4,L3,L1,L0
L4  render       three.js scene adapters, VFX, camera, audio playback   → L3,L2(read-only),L1,L0
L3  services     save, asset loading, input capture, audio bus, clock   → L1,L0
L2  sim          engine: ecs, systems, rules, spawn, combat, progression→ L1,L0
L1  content      data definitions + schemas + validation, balance tables→ L0
L0  core         contracts, math, rng, ids, events, time, errors        → nothing
```

Hard rules:

- **`sim` never imports `three`, `react`, or `render`.** Rendering may import sim only to
  _read_ snapshots. This keeps the sim testable without a WebGL context.
- **`render` never writes simulation state.**
- **`ui` never reads per-frame sim state directly**; it reads a view-model published at most once
  per frame (`02-simulation.md`).
- Cross-module imports go through a module's `index.ts`; deep imports are a lint error. No module
  imports another module's `internal/` directory.

Enforcement: `dependency-cruiser` and `eslint-plugin-boundaries` (both run by `pnpm run lint`)
plus the architecture tests in `tests/architecture/**` (run by `pnpm run test`). `10-modules.md`
specifies the rule set.

### 2.4 Extensibility contract (how "changing one file" stays safe)

- **Systems are data-registered** in a `SystemRegistry` with explicit ordering keys. Adding a
  system is one new file plus one registry line.
- **Abilities, effects, upgrades and enemies are content**, not code: a new enemy is a data
  record plus a behaviour-module reference.
- **Behaviours are registry-keyed factories** (`kind → factory(ctx)`). No `switch` on a content
  kind outside the registry itself.
- **Events are the only cross-module signalling.** Event names and payload types are declared in
  `core/events`, versioned. No ad-hoc global bus.
- Every module's public API is its `index.ts`; anything not exported there is private.

### 2.5 Stack

Decided by the owner on 2026-11-07. **Installed** means present in `package.json` today;
**planned** means adopted and installed by the milestone named; **deferred** means the decision
itself waits for the milestone that needs it.

| Item | State | Notes |
|---|---|---|
| Vite | installed | dev server and production build |
| TypeScript, `strict: true` | installed | |
| Vitest | installed | headless unit, integration and determinism tests |
| Playwright | installed | browser tests and milestone gates |
| `idb` | installed | IndexedDB wrapper |
| three.js | installed (P1) | the run renderer, `src/render/scene/`; the interim raw-WebGL2 renderer is deleted |
| React | installed (P1) | menus, HUD, overlays (`ui`, L5) |
| Zustand | installed (P1) | the UI view-model store |
| `@react-three/fiber`, `@react-three/drei` | **undecided** | named by the init brief §14.1; the 2026-11-07 decision names three.js and React only. Owner to confirm. |
| Rapier | **adopted, migrating in phases** (`DECISIONS.md` D-527, reverses D-90; `docs/design/research/physics-engine-spike.md` §7) | `@dimforge/rapier3d-deterministic-compat` 0.21.0, pinned exact (`R-16.5`'s physics artifact constraint). Phase 1 pins it and proves cross-platform determinism; the engine is not in the tick yet, and the custom kinematic controller of D-90 stays the authority until a later phase moves an entity. |
| Tailwind | deferred | decided when menu styling needs it |
| Audio library | raw Web Audio (`DECISIONS.md` D-540; `09` §9.1) | `services/audio`, CC0 Kenney files, no dependency added |

Utilities under `three/examples/jsm/**` ship inside the pinned `three` package and are not a separate dependency (`DECISIONS.md` D-31).

Every dependency is pinned to an exact version in `package.json` and `pnpm-lock.yaml`. No alpha
or experimental versions (init brief §14.1). Choosing or pinning a dependency requires research
(`AGENTS.md` §10).

### 2.6 Determinism and testability seams

- `stepSimulation(sim, dtTicks, input)`: no DOM, no WebGL, no timers.
- `createSim(deps)` with injected `Rng`, `Clock` and content registry, so tests can pin the RNG
  and advance time manually.
- A headless replay test feeds a recorded input tape and asserts a state hash (`R-16.5`). This is
  the regression net for the whole sim.

---

## 3. House style for every doc

- Markdown, ATX headings, sentence-case headings, no emoji.
- Every doc opens with `**Status:**`, `**Owner layer(s):**`, `**Depends on:**` and
  `**Rule IDs owned:**` (if any).
- Numbers carry units and are stated once, in `01-core-rules.md`, then cited by ID.
- **State the current rule only.** No dated correction annotations or revision narrative; git
  and `DECISIONS.md` hold history. Cite sections, not line numbers.
- **Anything not yet decided:** use the minimal option inline, marked
  `[DEFAULT — Q-n, see docs/STATUS.md]`, and list `Q-n` in `docs/STATUS.md`'s open questions.
  `Q-n` IDs are permanent. When answered, the answer is recorded in `DECISIONS.md` and the
  marker is removed.
- **No invented features.** If the init brief or the owner did not ask for it, it is not designed
  in. Scope creep is a defect.
- **Original IP only.** No copyrighted or derivative-franchise names, silhouettes or terms (init
  brief §1.2). All creature, enemy and region names are original.
- Concrete over vague: formulas, tables and state machines, not adjectives.

---

## 4. Authoring waves (retired)

The design set was authored in waves (rulebook first, then subsystems, then the roadmap). That
pass is finished. How sessions plan, review and verify work is now `AGENTS.md` §2.

---

## 5. Owner requirements

Standing requests from the owner, each with the place it is designed. They are scope (what gets
built), not numbers.

- **Original IP only** (init brief §1.2).
- **"Not just playable, it has to be fun":** playtest gates and the feel-check harness (`15` §11).
- **Lightweight 3D**, rotatable third-person camera, move in four directions and jump (`R-3.1`–`R-3.7`,
  `R-4.1`, `R-4.2`).
- **Three playable creatures at launch**, each with its own ability style (`04` §11A–§11E). Each
  creature is self-contained in its own content files, and every module is built to scale by
  adding files, not editing systems (§2.4).
- **A solid spec for every object**: workable placeholder models now, common 3D formats importable
  later (`16`).
- **Start screen:** guest play is live; sign-in and create-account ship visibly disabled, "not in
  this phase" (`08` §1.3, N-1). Guest progress is kept only when converted to the local profile at
  session end; the guest's rank is kept (`08` §2.5.2, §2.5.5; `12` §8.1.2).
- **Two progression kinds:** in-run only, and durable per character and account (`05` §15).
  **Local ranking** now, a server leaderboard post-MVP (`05` §17).
- **Skins**, cosmetic, with models importable later (`11` §5.20). Persistence and stat-bearing
  questions are open (`docs/STATUS.md`, Q-4, Q-5).
- **Browser hotkeys** (Esc, Enter and others) as part of the UI design (`08` §10).
- **A development mode** for troubleshooting and testing (`15` §3.2).
- **Browser evidence gates each milestone**, with Playwright (`14` §15; §6.5).
- **Ready for co-op later:** keep the multiplayer seams true (`17` §2) and keep performance
  headroom with that in mind (`13` §15a). The backend (login, session servers, one container per
  service under compose) is designed post-MVP only (`17`) and not built.
- **i18n layer:** `08` C17, `ui-v2/spec-v2.md` F9 and `localization-zh-hant.md`.
- **Look and the round loop** (P1.5): real models in an original bright anime-inspired fantasy-MMO style, demons that grow in number and strength each round, a random event with a reward or buff each round, and a pick-one reward after each round (`09` §10.7–§11.11, `16` §12, `01` §19, `15` §12; `DECISIONS.md` D-30–D-33). The owner left the design calls to the coordinator, overriding the init brief's scope ceiling for these items only.
- **Classes, gear and a skill tree** (P4; built: the class roster, stat block, base kits, dash styles and evasion (B2), the class kits (B3), gear, loot, gold and the Armory (B4), damage numbers (B1), the skill effects (B6) and the per-class skill tree with its Tree tab (B5)): the three creatures re-roled as Archer, Mage and Warrior with fixed stat orderings and class kits; a per-class meta skill tree bought with Essence; persistent gear and upgrade materials dropped in runs; gold, a second currency spent on gear; damage numbers with distinct crits; readable ground drops; an original name (with zh-Hant) for every class skill, tree node, rarity and affix; its own visual effect for every class skill (`01` §20–§25, `20`, `21`, `22`, `15` §13; `DECISIONS.md` D-460, D-472–D-474). The owner expanded the init brief's scope ceiling for these items only.
- **Gamepad support:** automatic detection of the input method, play with a standard-mapping pad, and HUD prompts that switch between keys and button glyphs; menu navigation, settings and remapping, and haptics follow in phases P2 to P4. The owner lifted "gamepad" from the not-built list for this feature only (`docs/design/research/gamepad-design.md`, `DECISIONS.md` D-555, `01` §33).
- **No Lab:** the upgrade laboratory and its permanent upgrades are removed, with no Essence refund; Essence is spent on the skill tree (`01` R-15.15, `12` §16.2; `DECISIONS.md` D-576). The owner overrode the init brief §20.1 MVP items "Five permanent upgrades" and "Upgrade laboratory" for this item only.
- **Research before deciding** (`AGENTS.md` §10); **push at milestone completion** (§6.6).

**Not requested, so not built:** monetisation or stores, an accounts backend in the MVP, key
rebinding (lifted only when gamepad phase P3 lands), mobile or touch input.

---

## 6. Engineering rules for this project

`AGENTS.md` holds the general operating rules for agent sessions. This section holds the rules
that bind them to this project. On a project matter, this section overrides `AGENTS.md`.

### 6.1 Numbers, rule IDs and shared artifacts

- The rulebook is `01-core-rules.md`. It wins on every number, wherever else that number appears,
  including this charter, a subsystem doc and the init brief.
- Every rule has an ID `R-<section>.<n>`. Design prose cites the ID and never restates the value.
  A record in `src/content/**` is the definition site of that content's values; a value that
  appears only there is not a restatement.
- IDs are permanent: never reused or renumbered. A retired ID keeps a tombstone pointing at its
  replacement. New rules append to the end of their section.
- A value prose needs that has no ID is a rulebook gap: raise it, do not inline the number.
- Shared artifacts (the event catalogue, registry shapes, schemas, type declarations) have one
  owning document or module, declared where they live. The event catalogue is owned and frozen
  by `02-simulation.md` §8.2. When two documents disagree about a shared artifact, the owner
  wins and the consumers conform, corrected in one pass through the owner.

### 6.2 Layers and modularity

- Layers, lowest first: `core` (L0) → `content` (L1) → `sim` (L2) → `services` (L3) →
  `render` (L4) → `ui` (L5) → `app` (L6) (§2.3). Imports go downward only, through the target
  module's `index.ts`; deep imports are forbidden. Exceptions (`services` reads `sim` type-only
  through its barrel; `ui` reaches `sim` only through `ui/sim-bridge`) are `10-modules.md` §6.1.
- `sim` never imports `render`, `ui`, `app`, `three` or `react`.
- Types shared across a layer boundary are declared at or below the lowest layer that produces
  them. Snapshot and view-model types live in `core`; higher layers import them downward.
- `ui` reads a render-layer view-model published at most once per frame, never the sim directly.
  "Per-frame simulation state" means live sim objects and per-tick mutable arrays.
- Abilities, enemies, upgrades, evolutions, regions and bosses are data records, registry-keyed.
  A registry is the single file that owns a content `kind`'s union type and its lookup. No
  `switch` on a content `kind` outside its registry (`tests/architecture/no-switch.test.ts`).
- Enforcement: eslint-plugin-boundaries and `pnpm run depcruise` (both in `pnpm run lint`), and
  `tests/architecture/**` (in `pnpm run test`).

### 6.3 Determinism

- The deterministic core is `src/sim/**`. Fixed 1/60 s timestep; seeded RNG streams (`R-16.1`)
  from `@/core/rng`, drawn with `rng.nextFloat()`; time is the tick counter.
- Banned in sim code: `Math.random`, `Date.now`, wall-clock, `performance.now()` and rAF
  timestamps (`R-16.3`); iteration-order dependence of any kind, including `Map`/`Set` iteration
  and plain-object key order (`R-16.4`); reliance on transcendentals or `Array.sort` for
  gameplay-affecting results. How this ban reads against `R-16.6`'s float allowlist, and the
  `Array.sort` ban's lack of an `R-*` ID, are open (Q-13, Q-14 in `docs/STATUS.md`).
- The sim runs and is tested with no WebGL context and no browser. The renderer may interpolate,
  never in a way that feeds back into sim state.
- `pnpm run test:determinism` replays the recorded tapes (`tests/fixtures/replays/golden.bin`
  and `rich.bin`) twice each and compares the `R-16.5` hash, with a vacuity control: a mutated tick must change it.

### 6.4 Rendering, physics, pools, caps and validation

- React owns menus, HUD and screens. It never owns entities or positions; no per-frame React
  state.
- Physics engine (§2.5): adopted, migrating in phases (`DECISIONS.md` D-527). Until a phase moves
  an entity onto it, the player uses the custom kinematic controller (`DECISIONS.md` D-90) and
  enemies, projectiles and pickups use custom collision and spatial-hash queries. The engine never
  enters a hot path before the phase-3 reusable-vector wrapper exists (`AGENTS.md` §4).
- Pooled, with explicit capacities and a full reset on release: enemies, projectiles, orbs, damage
  numbers, particles. A hot path is any code reached from the fixed-timestep update or the render
  loop; it does not allocate. Each pool has an invariant test.
- Enemy, projectile, effect and pool caps are rulebook values (e.g. `R-11.14`). They are changed
  only by a rulebook amendment with the owner's approval and a measured reason.
- Content is schema-checked at load, before a run starts. A validation failure names the content
  file, the field and the rule ID.

### 6.5 Sequencing, evidence and status words

- Build in roadmap order (`15-roadmap.md`), one milestone at a time. **Vertical slice first:** from
  P1 on, every milestone extends the playable path end to end, and each is gated by a Playwright
  check that runs against the served production build and asserts the world changes under input
  (`14` §15).
- Status words for a milestone or change, as `15-roadmap.md` §3 uses them:
  - **DONE**: the gate passed, with its named artifact read back from disk.
  - **PARTIAL**: some of the gate passed; the rest is listed.
  - **Complete-sim / unverified-render**: the headless gate passed and the browser half was not
    evidenced. Only the owner accepts it. It is never called done.
  - **BLOCKED**: cannot proceed; the command and the error are given, the cause is not yet
    documented.
  - **BLOCKED-AND-DOCUMENTED**: cannot proceed; the blocker and its evidence are recorded.
- The integration branch is `main`, the only long-lived branch (D-684).
- The CI platform is the self-hosted x64 Linux runner (labels `self-hosted`, `Linux`, `X64`,
  `docker`, `horden`; `runs-on` in the workflow files), with every job in the container image
  `node:26.13.0-slim`, the image the goldens are recorded in (D-558). CI is self-hosted only: jobs
  queue while the runner is offline (D-558). A run's step
  summary names the host. `AGENTS.md` §6 checks platform and engine claims there.
- `docs/STATUS.md` stays at or under 80 lines.
- Comment policy: `horden/no-history-comments` (`tools/eslint-plugin-horden`, tested by
  `tests/architecture/no-history-comments.test.ts`) enforces `AGENTS.md` §5.

### 6.6 Milestone push authorisation

The owner authorised the coordinator to commit and push to `main` at milestone completion (D-684). Outside this
trigger the default stands: ask first. A milestone may be pushed only when all of these hold:

1. The milestone's gate has passed per its row in `15-roadmap.md` §3, and the evidence is a named
   artifact, produced by the exact command in the milestone table and read back from disk.
2. The headless suite passes in this session.
3. The browser evidence of `14-testing.md` §15 exists. A milestone with no browser surface is
   reported complete-sim / unverified-render, is not push-eligible on a headless pass alone, and
   needs the owner's explicit acceptance.
4. The review round has closed (`AGENTS.md` §2.3): no Blocker or High outstanding, every finding
   fixed or rejected in writing.
5. The design docs describe reality, and any doc amendment landed in the same change.
6. The working tree holds nothing unrelated, and no other writer is active on a staged file.

Not push-eligible: a green branch whose review has not closed; evidence that is only a summary; a
"mostly done" milestone; a design-phase commit described as a milestone (completing the design
set is not completing a milestone). Never force-push `main`, and never merge the release pull request: only the owner does. The owner
may revoke this at any time.
