# HORDEN — Design Charter

**Status:** binding. **Purpose:** keep every design document mutually consistent and record the
technical decisions and owner requirements they all assume. If a design doc contradicts this
charter, the charter wins (numbers excepted: `01-core-rules.md` wins on every number).

Source brief: `docs/horden_spec_and_development_plan_init.md` (the init brief) is the _intent_
and the scope ceiling; the documents in `docs/design/` are the _contract_. Process rules for
sessions working in this repo live in `AGENTS.md`; current project state lives in
`docs/STATUS.md`.

---

## 1. Document set and ownership

| File | Scope | Authority |
|---|---|---|
| `01-core-rules.md` | **The rulebook.** Run structure, all numbers, formulas and state machines | **authoritative** |
| `02-simulation.md` | Fixed timestep, ECS, determinism, IDs, sim/render boundary, event catalogue (§8.2) | mechanics of the sim |
| `03-combat.md` | Damage pipeline, status effects, targeting, projectiles, collision | combat |
| `04-abilities-upgrades.md` | Ability and upgrade model, rarity, evolutions, synergy tags, archetypes | build math |
| `05-progression-meta.md` | XP and level, run rewards, Essence, permanent upgrades, unlocks, statistics, ranking | meta |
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
| `DECISIONS.md` | Decisions taken, one entry each, with context and reasoning | decision log |
| `RESEARCH-browser-platform-facts.md` | Researched browser and platform facts, with sources | reference |

Outside `docs/design/`: `AGENTS.md` (process rules), `README.md` (front door),
`docs/STATUS.md` (current state, open questions), the init brief (intent and scope).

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
| `idb` | installed | IndexedDB wrapper; the only runtime dependency today |
| three.js | planned (first-playable milestone, proposed P1) | replaces the interim raw-WebGL2 renderer in `src/render/game/renderer.ts` |
| React | planned (P1) | menus, HUD, overlays (`ui`, L5) |
| Zustand | planned (P1) | the UI view-model store |
| `@react-three/fiber`, `@react-three/drei` | **undecided** | named by the init brief §14.1; the 2026-11-07 decision names three.js and React only. Owner to confirm. |
| Rapier | deferred | decided in the milestone that needs player physics (jump, dash, terrain; proposed P2). Scope when adopted: the player character and environment only. |
| Tailwind | deferred | decided when menu styling needs it |
| Audio library | not decided | init brief §14.1 suggests Howler or Web Audio; no audio module exists |

Every dependency is pinned to an exact version in `package.json` and `pnpm-lock.yaml`. No alpha
or experimental versions (init brief §14.1). Choosing or pinning a dependency requires research
(`AGENTS.md` §10.1).

### 2.6 Determinism and testability seams

- `stepSimulation(world, dtTicks, inputFrame)`: no DOM, no WebGL, no timers.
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
- **Browser evidence gates each milestone**, with Playwright (`14` §15; `AGENTS.md` §5).
- **Ready for co-op later:** keep the multiplayer seams true (`10` §16) and keep performance
  headroom with that in mind (`13` §15a). The backend (login, session servers, one container per
  service under compose) is designed post-MVP only (`17`) and not built.
- **i18n layer:** the owner chose to design it; it has no owning document yet (Q-10).
- **Research before deciding** (`AGENTS.md` §10.1); **push at milestone completion**
  (`AGENTS.md` §7.1).

**Not requested, so not built:** monetisation or stores, an accounts backend in the MVP, gamepad,
key rebinding, mobile or touch input.
