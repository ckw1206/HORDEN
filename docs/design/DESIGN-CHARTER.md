# HORDEN — Design Charter (orchestration contract)

**Status:** working contract for the design authoring pass.
**Purpose:** keep every design document in `docs/design/` mutually consistent.
Everything below is **binding**: if a doc contradicts this charter, the charter wins
and the doc is wrong.

Source brief: `docs/horden_spec_and_development_plan_init.md` (v1.1). That file is
the *intent*; the docs in `docs/design/` are the *contract*. Where the init brief is
silent, this charter or a numbered rule decides, and the decision is recorded.

---

## 1. Document set and ownership

**This table is derived from disk, not from intent.** Every numbered file below was verified to
exist with `ls -1 docs/design/*.md` at the time of writing (20 numbered documents, 26 `.md` files
in total). If you add or rename a document, re-derive this table rather than editing it from
memory — a table that names a nonexistent file is the exact defect this revision corrected.

| File | Scope | Authority |
|---|---|---|
| `01-core-rules.md` | **The rulebook.** Run structure, all numbers, all formulas, all state machines. | **authoritative** |
| `02-simulation.md` | Sim architecture: fixed timestep, ECS, determinism, IDs, sim/render boundary, events | authoritative for mechanics-of-sim |
| `03-combat.md` | Damage pipeline, status effects, targeting, projectiles, collision | authoritative for combat |
| `04-abilities-upgrades.md` | Ability model, upgrade model, rarity, evolutions, synergy tags, build archetypes | authoritative for build math |
| `05-progression-meta.md` | XP/level, run rewards, Essence, permanent upgrades, unlocks, statistics | authoritative for meta |
| `06-enemies-bosses.md` | Enemy archetypes, AI behavior modules, spawn budgets, elites, bosses, phases | authoritative for enemies |
| `07-world-stages.md` | Regions, arena composition, hazards, portals, stage state machine | authoritative for world |
| `07-ARCHITECTURE-REVIEW.md` | The standing **review role** and its method — three lenses (performance, isolation, security), run per *document* | owner: the coordinator |
| `08-ui-ux.md` | Screens, HUD, level-up UI, pause, results, settings, input map, a11y | authoritative for UI |
| `09-presentation.md` | Rendering strategy, instancing, VFX, camera feel, audio, art direction, asset pipeline | authoritative for presentation |
| `10-modules.md` | **Module map, layer rules, public-API/barrel policy, extension points, boundary enforcement** | **authoritative for separability** |
| `11-content-schemas.md` | JSON/TS schema for every content type + validation + versioning | authoritative for data |
| `12-save.md` | Save schema, migrations, write policy, defaults | authoritative for persistence |
| `13-performance.md` | Budgets (frame, entity, draw calls), pooling, spatial hash, degradation tiers, profiling | authoritative for perf |
| `14-testing.md` | Test seams, unit/integration/browser/perf test lists, determinism tests, CI gates | authoritative for testing |
| `15-roadmap.md` | Phases, per-phase tasks + acceptance criteria, exit gates | authoritative for sequencing |
| `16-object-specs.md` | Per-object asset specs (models, placeholders, intake gates) | authoritative for the per-object asset spec |
| `17-backend-and-services.md` | POST-MVP backend topology. **NOT BUILT, not scheduled, not authorised** | post-MVP design; owns no layer |
| `18-milestone-review.md` | The standing **review team** and its method — run per *milestone* | owner: the coordinator |
| `19-client-security.md` | Client security posture: threat model, browser policy, dependency pinning | owns the client's security posture |

**Non-design documents in the same directory**, listed so the reading order is not guesswork:

| File | What it is | Authority |
|---|---|---|
| `REVIEW-FINDINGS.md` | The adjudicated defect register from the first independent adversarial review (64 findings) | authoritative defect register; supersedes defect counts in `FOLLOW-UP-TASKS.md` |
| `OWNER-REQUIREMENTS.md` | Traceability: every direct owner request, verbatim, with where it landed | authoritative for *what the owner asked for* |
| `FOLLOW-UP-TASKS.md` | The outstanding **task** queue for the design pass | task queue, not a defect queue |
| `HANDOFF-16-to-11.md` | A cross-document reference-repair note: `16` → the owner of `11` | hand-off note; not a design |
| `staleness-01-core.md` | A staleness audit of the core documents, method `07` §3a Lens T | audit output; read-only record |

**Planned but not yet written.** Of the following, **two now exist on disk** — `OPEN-QUESTIONS.md`
and `DECISIONS-REGISTER.md`, both written 2026-10-30 (neither is a row in a table above; both are
this charter's own destinations under §3). The remainder are named as intended documents and
**none exists on disk**: an overview (`00-overview.md`), a risk register (`RISKS.md`), a directory
index (`README.md`), and `adr/NNNN-*.md` decision records. They are **kept here, explicitly marked as
not-yet-written**, and are not fabricated.

*Disposition and reasoning.* `AGENTS.md` §5 — *"Do not create placeholder modules for the future.
Build files when a phase needs them"* — and §6 — *"never describe unfinished work as finished"* —
settle this. **This charter is not a code artifact, so §5's placeholder-module rule applies to it
by analogy, not literally:** the rule forbids shipping an empty *file* that pretends to be a
surface, and it does not forbid *naming* a document that a later wave will write. The two legal
options were therefore (a) delete the four names, or (b) keep them labelled. **(b) was chosen**,
in the same spirit as §5's *"an unfinished surface ships visibly disabled and labelled 'not in
this phase'"*: these four are load-bearing targets — §3 below instructs authors to write
undecided items to `OPEN-QUESTIONS.md` and to record scope calls in `DECISIONS-REGISTER.md`, and
§4 Wave C assigns `00-overview.md` and `RISKS.md` to their authors. **Deleting the names would
have deleted those live rules' destinations and left charter §3 and §4 pointing nowhere.** Keeping them
unlabelled is the §6 violation, because a reader would `ls` for a file that does not exist;
keeping them **labelled "not yet written"** is the §5-compliant partial state. The label is the
fix, and it is why this block is prose rather than table rows: a row in the table above would
read as an existing document.

`README.md` indexes all of the above with a reading order and a status column. **It does not
exist yet** — see the planned block above.

**Cross-reference rule:** `01-core-rules.md` numbers its rules `R-<section>.<n>`
(e.g. `R-4.3.2`). Every other doc that depends on a rule cites the ID, e.g.
"(see R-4.3.2)" — never restates the number. Numbers live in exactly one place.

---

## 2. Binding technical decisions (all docs must assume these)

### 2.1 Units, coordinates, time
- Right-handed, **Y-up**, **1 world unit = 1 metre**. Ground plane is XZ; +Y is up.
- Arena bounds are axis-aligned rectangles + explicit obstacle volumes. Sizes in metres.
- Simulation timestep is **exactly 1/60 s**, `TICKS_PER_SECOND = 60`, integer `tick` counter.
- All authoring data uses **seconds** and **metres**; the sim converts to ticks at load via
  `secondsToTicks()`. Never store ticks in content data.
- Angles in radians in code, degrees only in UI/settings text.
- Simulation is **deterministic**: seeded PRNG, no `Math.random`, no `Date.now` in sim,
  no float-order-dependent iteration (iterate entity stores in ascending ID order).
- After a long frame delta the accumulator is **clamped to a max of 5 sub-steps**
  (83.3 ms); excess time is discarded, never carried.

### 2.2 Entity identity
- Entity handle is `{ index: uint32, generation: uint16 }`, packed. Stale handles are
  detectable (generation mismatch) and never resurrect a recycled slot.
- ID allocation is per-world, monotonic, recycled through a free-list — so a run's
  entity ID sequence is reproducible.

### 2.3 Layer model (the separability spine)
Strict downward-only dependencies. A module may import **only** from layers below it,
and only through that module's public entrypoint.

```
L6  app          composition root (Vite entry, providers, routing)     → all
L5  ui           React: menus, HUD, overlays, settings screens          → L4,L3,L1,L0
L4  render       three.js / R3F adapters, VFX, camera, audio playback   → L3,L2(read-only),L1,L0
L3  services     save, asset loading, input capture, audio bus, clock   → L1,L0
L2  sim          engine: ecs, systems, rules, spawn, combat, progression→ L1,L0
L1  content      data definitions + schemas + validation, balance tables→ L0
L0  core         contracts, math, rng, ids, events, time, errors        → nothing
```

Hard rules:
- **`sim` never imports `three`, `react`, or `render`.** Rendering may import sim only
  to *read* snapshots. This is what makes the sim unit-testable without a WebGL context.
- **`render` never writes simulation state.**
- **`ui` never reads per-frame sim state directly** — it subscribes to a throttled
  UI-state projection (see `02-simulation.md`).
- Cross-module imports go through a module's `index.ts` public surface only; deep
  imports (`@sim/ecs/World`) are a lint error.
- No module may import another module's `internal/` directory.

Enforcement: `dependency-cruiser` rules + `eslint-plugin-boundaries` + a vitest
"architecture test" that parses the import graph. Any of the three failing fails CI.
`10-modules.md` specifies the exact rule set.

### 2.4 Extensibility contract (how "changing one file" stays safe)
- **Systems are data-registered**, not hardcoded in a loop: a `SystemRegistry` table with
  explicit ordering keys. Adding a system = one new file + one registry line.
- **Abilities/effects/upgrades/enemies are content**, not code: a new enemy is a data
  record + a behavior-module reference, not a new class hierarchy branch.
- **Behaviors are registry-keyed factories**: `kind → factory(ctx)`. A new projectile
  behavior is a new file plus one registry entry. No `switch` on content kind anywhere
  outside the registry itself.
- **Events are the only cross-module signalling.** Event names + payload types are
  declared in `core/events`, versioned. No ad-hoc global bus.
- Every module's public API is a documented `index.ts`; anything not exported there is
  private and may be refactored freely.

### 2.5 Stack (pinned majors, from init brief §14)
Vite + TypeScript (strict) + React 18 + three.js + @react-three/fiber + @react-three/drei
+ Zustand + Tailwind; Rapier **only** for the player character + environment, everything
else custom collision. Vitest for unit, Playwright for browser. `idb` for IndexedDB.
No alpha/experimental framework versions. Exact versions are pinned in
`15-roadmap.md` Phase 0 and are not decided in this design pass.

### 2.6 Determinism / testability seams (must exist in the design)
- `stepSimulation(world, dtTicks, inputFrame)` — pure-ish, no DOM, no WebGL, no timers.
- `createSim(deps)` with injected `Rng`, `Clock`, `ContentRegistry` — so tests can pin RNG
  and advance time manually.
- Headless "replay test": feed a recorded input tape, assert a state hash. This is the
  regression net for the whole sim.

---

## 3. House style for every doc

- Markdown, ATX headings, sentence-case headings, no emoji.
- Every doc opens with: `**Status:**`, `**Owner layer(s):**`, `**Depends on:**`,
  `**Referenced by:**`, `**Rule IDs owned:**` (if any).
- Numbers always carry units and are stated once, in `01-core-rules.md`, then cited.
- Anything not yet decided: write it in `OPEN-QUESTIONS.md` and use the minimal option
  inline, marked `[DEFAULT — see OPEN-QUESTIONS Q-n]`. **`OPEN-QUESTIONS.md` now exists (§1);** the
  inline `[DEFAULT — …]` marker carries the placeholder until the question is answered, and the
  answer is recorded as a `D-n` in `DECISIONS-REGISTER.md`.
- No invented features. If the init brief doesn't ask for it, it does not get designed in.
  Scope creep is a defect, and the register in `DECISIONS-REGISTER.md` is the audit trail.
  **`DECISIONS-REGISTER.md` now exists (§1);** it is the audit trail for decisions taken without
  the owner present, and it supersedes `OWNER-REQUIREMENTS.md` and `REVIEW-FINDINGS.md` for that
  purpose.
- No copyrighted or derivative-franchise names, silhouettes, or terms (init brief §1.2).
  All creature/enemy/region names are original.
- Concrete over vague: give formulas, tables, and state machines, not adjectives.

---

## 4. Authoring waves (orchestration)

- **Wave A** — `01-core-rules.md` alone (single author). It is the spine; nothing else can
  be written consistently until its rule IDs exist.
- **Wave B** — parallel authors for `02`,`03`,`04`,`05`,`06`,`07` (each reads the charter +
  `01-core-rules.md`).
- **Wave B2** — parallel authors for `08`,`09`,`10`,`11`,`12`,`13`,`14`.
- **Wave C** — `15-roadmap.md` (synthesised from all of the above). The Wave C targets
  `00-overview.md`, `RISKS.md`, `README.md` and the ADRs are **planned and not yet written**
  (see §1); until they exist, do not cite them as present.
- **Review gates** — after each wave, an independent reviewer subagent checks each doc
  against the charter, the init brief, and the wave's siblings; findings are adjudicated,
  not relayed.