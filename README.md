# HORDEN

An original-IP, browser-first 3D action roguelite / survivor. The player controls a
distinctive fantasy creature in a 3D arena, attacks nearby threats automatically with
equipped abilities, moves to avoid incoming attacks, collects experience, and chooses
upgrades to build a run. A run moves through increasingly difficult encounters, elites,
regional guardians, portals and a final boss; between runs a persistent currency unlocks
creatures and permanent upgrades.

The genre line above is the init brief's own (`docs/horden_spec_and_development_plan_init.md`,
header and §1.1) and its design pillars are §1.3 of the same file. The seven pillars —
fun immediately, readable combat, meaningful choices, distinct characters, replayability,
persistent progress, performance under hundreds of active enemies — govern scope; the
charter is the assembly contract that keeps the design documents mutually consistent
(`docs/design/DESIGN-CHARTER.md`). This README states no tagline of its own: none is
defined in the design set.

**Stack** (charter §2.5, pinned; exact versions are pinned at M0 in `15-roadmap.md` §9):
Vite + TypeScript (strict) + React 18 + three.js + `@react-three/fiber` + `@react-three/drei`
+ Zustand + Tailwind. **Rapier** is used *only* for the player character and environment —
every other entity uses the custom collision system. Vitest for unit tests, Playwright for
browser tests, `idb` for IndexedDB. No alpha or experimental framework versions.

---

## Current status — read this first

**This is a design-phase repository. The design set is complete; implementation has not
started.**

- **`src/` does not exist.** Neither does `dist/` or `build/`. There is **no code, no build,
  and no runnable game** in this repository.
- **There is no entry point, no test suite and no run command yet.** `package.json` is still
  the `npm init` default: `"scripts": { "test": "echo \"Error: no test specified\" && exit 1" }`,
  with `description` empty and Playwright as the only dependency. `AGENTS.md` §10's command
  table is itself an unfilled `<package manager>`/`<command>` TODO.
- **What does exist:** `docs/design/` — the design documents — and `AGENTS.md`, the operating
  rules that bind every session here.

**Measured on 2026-10-30 (`ls docs/design/*.md | wc -l`, `wc -l docs/design/[0-9]*.md`):**

| Measure | Value |
|---|---|
| Design documents in `docs/design/` | **25** `.md` files |
| Numbered design docs `01`–`19` | **20** |
| Lines in the numbered docs `01`–`19` | **21,515** |
| Lines across all of `docs/design/*.md` | **23,090** |

These are a photograph of a set that is still being edited concurrently, not a constant —
`15-roadmap.md` §1 records the same total moving four times inside a single session and
instructs readers to re-take the measurement rather than trust it. Re-run the commands above.

A README that hid this section would be the exact defect `AGENTS.md` §5 names: *"No fake
functionality. Never add a button, screen or flag that appears to work but does not, and never
describe unfinished work as finished."* Nothing below describes a capability the repository
has; every milestone row is a plan, not a status.

---

## The milestone ladder

**Source: `docs/design/15-roadmap.md` §3.1** — the table below reproduces its shape and cites
it; `15` §3 owns the ladder. Nine milestones plus `M⁻¹`; each is a mergeable, testable state of
the repo, not a time box, and no milestone starts until its predecessor's exit gate has been
run and evidenced (`15` §3, `AGENTS.md` §6/§9).

The ordering is **sim first, browser last** — deliberate, because `AGENTS.md` §4 requires the
simulation to run with no WebGL context and no browser. "The design is progressing" and "there
is something to open" are different claims, which is why the visibility column exists.

| M | Name | Layers | Exit gate (source: `15` §3) | Opens in a browser? | Playable? | What a visitor sees |
|---|---|---|---|---|---|---|
| **M⁻¹** | Defect fix round | n/a (docs) | All 6 blockers closed; each fix reviewed by a session that authored neither it nor the register | No | No | Nothing. Docs only — no source tree exists. |
| **M0** | Boundary and contract freeze | L0, L1, L4, L6, tooling | Lint + arch test enforce the layer model; `core` and `content` compile; negative import test fails the build; the canvas shell boots in a browser (`<pm> run dev` + captured empty canvas) | **Yes — a blank canvas** | No | A page that boots and paints an empty `<canvas>`. **No game, no HUD, no input.** |
| **M1** | Headless deterministic engine | L0, L1, L2, L3, L5, L6 | A seeded headless run replays to an identical state hash, twice, in CI; dev overlay works and is absent from the production build | No (M0's shell still shows the empty canvas) | No | Nothing new. The engine runs headlessly; the browser build does not mount it. |
| **M2** | Combat core | L2, L4 | Damage/status/targeting rules pass headless unit tests; pools round-trip; plus the feel-check harness and its playtest rows | **Yes — the feel-check harness** | No — a lab, not a game | The damage lab: this milestone's behaviour through placeholder art, with damage numbers and hit flashes. Dev-gated; **no menu, HUD, results screen or win condition.** |
| **M3** | Build system | L1, L2 | An upgrade offer is generated, applied, persisted in-run, and replayed to the same hash | **Yes — the harness** | No — a lab | The harness, now with a real level-up offer. |
| **M4** | Enemies and spawning | L1, L2 | The director holds the caps under the stress scene; boss FSM steps deterministically | **Yes — the harness** | No — a lab | The harness, now with real archetypes and the spawn director. |
| **M5** | World, stages and Survival | L1, L2 | A Classic run advances region 1→2→3 and a Survival run reaches its first boss, headlessly | **Yes — the harness** | No — a lab | The harness, now with the run. |
| **M6** | Render and presentation | L4, L2, L3, L5 | The M1 replay renders; budgets measured on the stress scene at all three tiers | **Yes — moving 3D** | Almost | The M5 replay *renders*: rooms, enemies, VFX, damage numbers, camera. A **replay, not a game** — input is not wired to a controllable character. |
| **M7** | UI and the playable loop | L5, L6, L3 | A human plays a full Classic run **and** a Survival run in the browser; flow evidenced per `AGENTS.md` §6 | **Yes — the game** | **Yes — first playable** | The real thing: menus, character select, HUD, level-up overlay, pause, results. |
| **M8** | Persistence and meta | L3, L1 | Essence survives reload; a v1 fixture migrates forward to the current version | Yes | Yes + persistence | Adds Essence, permanent upgrades, unlocks and statistics that survive a reload. |

> **The harness is temporary, by contract.** `src/render/harness/**` is scoped to M2, extended
> by M3–M5 as their own evidence, and **deleted at M6** — M6's exit gate gains a file-existence
> assertion in the architecture suite that fails if the harness outlives its phase
> (`15` §11.3.5). It is dev-gated, labelled prototype art, and reachable only from a dev route.

**The gap this ladder had, and the fix — `15` §11.** The owner's instruction was *"not just
playable, this can have to be fun."* §1–§10 above sequence **correctness**; §11 (appended
2026-10-30, nothing above it renumbered) adds the conditions under which fun can be discovered
and cheaply changed. Its measured finding: the ladder had a **seven-milestone blind period**
before a human could feel the game, so the numbers a run lives or dies by were decided and
ratified by correctness gates that **cannot detect an unfun number, because an unfun number is
a correct number** (`15` §11.1). The remedy is the **feel-check harness at M2**, extended
through M5 and deleted at M6, which shortens the wait from M7 to M2 for a *developer or
designer* — while a *stakeholder* opening the site still sees an empty canvas from M0 to M6
(`15` §11.3, §3.1). Two audiences, two dates. The arithmetic is `15` §11's and is not restated
here.

---

## How to read this repository

The doc set is large; this is the map. **Read in this order.**

| File | What it is |
|---|---|
| [`AGENTS.md`](AGENTS.md) | **The operating rules.** Read first — it binds every session, coordinator and worker alike. |
| [`docs/design/DESIGN-CHARTER.md`](docs/design/DESIGN-CHARTER.md) | Why the rules are these rules: the binding technical decisions (§2), house style (§3), authoring waves (§4). |
| [`docs/design/01-core-rules.md`](docs/design/01-core-rules.md) | **The rulebook — every number, formula and state machine.** Every rule carries a stable ID `R-<section>.<n>`; design prose cites IDs and never restates a number. |
| [`docs/design/02-simulation.md`](docs/design/02-simulation.md) … [`14-testing.md`](docs/design/14-testing.md) | Subsystem designs: simulation, combat, abilities/upgrades, progression/meta, enemies/bosses, world/stages, UI/UX, presentation, modules, content schemas, save, performance, testing. |
| [`docs/design/15-roadmap.md`](docs/design/15-roadmap.md) | The milestone ladder (§3), per-milestone exit gates (§5), and fun-permitting conditions (§11). |
| [`docs/design/16-object-specs.md`](docs/design/16-object-specs.md) | Per-object model specs: dimensions, budgets, clips, collision volume, placeholder, `glbPath`. |
| [`docs/design/17-backend-and-services.md`](docs/design/17-backend-and-services.md) | **Post-MVP backend** — netcode, Docker, Redis. This is design only; **none of it is built**, and it is outside the MVP ceiling. |
| [`docs/design/18-milestone-review.md`](docs/design/18-milestone-review.md) | The milestone review team: who reviews a milestone and against what. |
| [`docs/design/19-client-security.md`](docs/design/19-client-security.md) | Client security policy. |
| [`docs/horden_spec_and_development_plan_init.md`](docs/horden_spec_and_development_plan_init.md) | **The original intent.** Governs scope — what gets built. |

| [`docs/deploy.md`](docs/deploy.md) | **The deployment runbook.** Milestone-gated: the M0 static-client deploy is real, the server deploy is post-MVP. **No command in it has been run** — nothing is deployable yet. |

Also present: [`docs/design/REVIEW-FINDINGS.md`](docs/design/REVIEW-FINDINGS.md) — the defect
register that gates M0, and the input to `M⁻¹`;
[`docs/design/FOLLOW-UP-TASKS.md`](docs/design/FOLLOW-UP-TASKS.md);
[`docs/design/OWNER-REQUIREMENTS.md`](docs/design/OWNER-REQUIREMENTS.md) — every owner request with
its disposition;
[`docs/handoff.md`](docs/handoff.md).

*Every path above was verified to exist on disk before being listed.* *(Corrected: this note
previously said `docs/deploy.md` did not exist and warned readers not to follow a reference to it.
It was written while that file was still being authored; it landed at 173 lines, so the caveat was
removed and the map gained its row. This is the staleness class `07-ARCHITECTURE-REVIEW.md` §3a Lens
T-a exists to catch — a statement that was true when written and stopped being true.)*

---

## Precedence — the rules that surprise newcomers

From `AGENTS.md` §1. The relation is total; there are no ties to adjudicate.

1. **The rulebook wins on every number**, wherever else that number appears — including the
   charter, a subsystem doc and the init brief.
2. **The charter wins over a subsystem doc** on anything that is not a number.
3. **The init brief governs scope** — what gets built. The rulebook governs behaviour — how it
   works. A numeric scope limit in the brief is a scope rule, not a behaviour rule.

**IDs are permanent.** A rule ID is never reused and never renumbered; a retired ID keeps a
tombstone pointing at its replacement. **New rules append to the end of their section** —
inserting one mid-section renumbers everything after it and silently breaks every citation to
them. The same append-only discipline applies to section numbers of cited documents
(`15-roadmap.md` §11 is appended for exactly this reason).

**Shared artifacts have exactly one owner** — the event catalogue, registry shapes, schemas,
type declarations. When two documents disagree about one, the owner wins and the consumers
conform; fix the consumer, never edit both.

---

## Architecture in one paragraph

Seven layers, **downward-only imports**, in this order:
`core → content → sim → services → render → ui → app` (L0 … L6). A module may import only from
layers strictly below it, and only through that module's public entrypoint — **deep imports are
forbidden**, and behaviour is data-driven and registry-keyed, so adding an ability, enemy or
upgrade is a new file plus a registry entry, never an edit to an existing system. Types shared
across a boundary are declared at or below the lowest layer that produces them. **`sim` never
imports `render`, `ui`, `app`, `three` or `react`** — it must run headless with no DOM, no
WebGL and no timers, which is what makes gameplay unit-testable and replayable. **`ui` reads a
render-layer view-model published at most once per frame, never the sim directly**; rendering
*reads* snapshots and never writes gameplay state. The simulation is deterministic: a fixed
**1/60 s** timestep, seeded RNG streams, and **no `Math.random`, no `Date.now`, no
`performance.now`, no unordered iteration** — any value that differs between two runs of the
same seed is a defect. Sources: `AGENTS.md` §3/§4 and
[`docs/design/10-modules.md`](docs/design/10-modules.md) §2 (the layer table and the
enforceable import rules IR-1…IR-10); the numbers belong to `01-core-rules.md` (`R-1.1`,
`R-14.1`, `R-16.1`, `R-16.3`, `R-16.5`).

---

## Contributing

From `AGENTS.md` §2 and §7.

- **Reading order before any task: the charter, then `01-core-rules.md`, then the document for
  your subsystem** (`AGENTS.md` §1).
- **The main session is a coordinator, not a keyboard.** It plans, dispatches and adjudicates;
  work is done by delegated workers, never in the coordinator's session.
- **One change is authored once and reviewed once by a session that did not author it.** A
  reviewer is a fresh session — never a fork of the author's — and receives exactly three
  inputs: the diff or document, the rule IDs it must hold the change to, and the acceptance
  criteria. Every finding is adjudicated against the actual code or text, never relayed; a
  finding rejected is rejected in writing, with the quoted line and the counter-argument.
- **Concurrency cap: at most 4 delegated workers in flight.**
- **The owner runs git operations.** Do not commit or push unless asked; never start
  implementation work directly on `main`. Building and testing inside the repo or a worktree
  needs no check-in; anything landing on a live system needs the owner's explicit approval.
- **Evidence over claims.** Run it and show the output; never fabricate output. Tests protect
  rules, not lines — a test that still passes when the implementation body is deleted is a
  defect (`AGENTS.md` §6, §4).

---

## Running the game

**There is nothing to run.** No run command exists in this repository, and this README does not
invent one: `AGENTS.md` §10's command table is `<package manager>`/`<command>` placeholders and
is marked there as a TODO, and `15-roadmap.md` §9's pinning table is what resolves it.

The commands arrive with **M0**. When M0 lands, the documented entry point will be
**`<pm> run dev`** — quoted from M0's exit gate and deliverable in `15-roadmap.md` §3.1 and §5
(*"the canvas shell boots in a browser — `<pm> run dev` + captured empty canvas"*): a Vite dev
server, whose exact script name is recorded at M0 in §9's pinning table. Until then, treat
every command in the design docs as **planned, not runnable**.

---

## License and IP

`package.json` declares **ISC**.

Beyond the licence, **original intellectual property only** is a hard constraint on every
contribution: no Pokémon, Nintendo, or any other franchise's names, designs, sounds, maps or
lore — and nothing recognizably derivative. All creatures, abilities, environments, UI art,
music and lore must be original or properly licensed (`AGENTS.md` §5;
`docs/horden_spec_and_development_plan_init.md` §1.2;
`docs/design/DESIGN-CHARTER.md` §3). This binds content as much as code, and it is why every
creature and region name in the design set is original.