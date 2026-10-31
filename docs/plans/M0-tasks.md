# M0 — Boundary and contract freeze — dispatchable task plan

**Derives from:** `docs/plans/M0-boundary-and-contract-freeze.md` (the design plan) and `15-roadmap.md` §5 M0.
**Status:** ready to execute. **Branch:** `dev`.

> **What this file is.** The design plan (`M0-boundary-and-contract-freeze.md`) says *what* M0 is and *how it is ordered*. This file restates its T1–T8 work breakdown in the format the dispatch machinery consumes: one `## Task N:` section per task, each self-contained, plus a `## Global Constraints` block copied into every brief. It adds no new requirement and settles no question the design plan left open.

**Read before starting any task:** `AGENTS.md` (§3 layers, §4 engineering rules, §5 change discipline, §6 evidence, §8 when the design is silent, §10 running things), then `docs/design/DESIGN-CHARTER.md` §2, then `docs/design/10-modules.md` §2/§3/§5/§6.

**Every path named below is derived from `10` §3.1.** A worker must verify each one against `10` §3.1 before creating it. An invented path prefix is a defect: it makes a real overlap invisible (`15` §6).

---

## Global Constraints

These bind **every** task. They are copied verbatim into each task's brief.

**Package manager: `pnpm`** (installed: 10.33.0). Where the design says `<pm>`, use `pnpm`.

**Commands — these are the only ones a task may run, and every one is defined by Task 1.** Until Task 1 lands, none of them exists; do not invent an approximation (`AGENTS.md` §10).

```
pnpm install
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run test:browser -- --grep "@M0"
pnpm run dev
```

**Run these before reporting, every task, once they exist:** `pnpm run lint`, `pnpm run typecheck`, `pnpm run test`. A task that leaves any of them red is not done.

**Layer discipline (`AGENTS.md` §3).** Downward-only imports: `core` → `content` → `sim` → `services` → `render` → `ui` → `app`. A module imports only from layers below it, and only through that module's public `index.ts` entrypoint. Deep imports are forbidden. `sim` never imports `render`, `ui`, `app`, `three` or `react`.

**Type ownership (`AGENTS.md` §3).** Types shared across a layer boundary are declared at or below the lowest layer that produces them. Snapshot and view-model types live in `core`.

**One owner per shared artifact (`AGENTS.md` §1).** The event catalogue is owned by `02-simulation.md` §8.2 and frozen there. When a consumer disagrees with an owner, **fix the consumer, never the owner**, and never widen the owned artifact to satisfy one consumer.

**Never restate a number.** The rulebook `01-core-rules.md` wins on every number. Cite the rule ID; look the value up; do not copy it into code or prose.

**No fake functionality (`AGENTS.md` §5).** Never add a control, screen or flag that appears to work but does not. An unfinished surface ships visibly disabled and labelled "not in this phase", or it does not ship.

**No scope above M0 (`AGENTS.md` §5).** Do not scaffold a module for a later milestone. The `content/registry` interface (Task 5) is the single declared exception, and it is an interface, not a placeholder implementation.

**No invented versions (`15` §9).** `REVIEW-FINDINGS` B4: the brief pins no versions. Task 1 **selects and records** stable versions; it does not transcribe a list. Do not adopt alpha or experimental versions.

**The Playwright pin is exact (`14` §15.2).** `@playwright/test` must appear in `devDependencies` with an **exact** version — no `^`, no `~`. A range specifier is a build failure per `14` §15.2's Enforcement row. Measured today it reads `"^1.64.1"`, which is a range and must be tightened.

**Tests protect rules, not lines (`AGENTS.md` §4).** A test that asserts nothing is a defect — operationally, one that still passes when the implementation body is deleted. When behaviour changes, the test changes in the same change.

**TDD is the default for every task that produces executable behaviour.** Write the failing test first, then the code that makes it pass. Tasks 1, 2 and 7 are config, structural or documentation work with command-level acceptance checks, and are exempt.

**Evidence, not claims (`AGENTS.md` §6).** Report a measured line count read back from disk, never an estimate. Paste real command output. A worker's report is a self-report; never describe unverified work as verified.

**Nothing in this repo is runnable until Task 1 lands.** `AGENTS.md` §10 is a declared TODO whose only current script is the npm-init stub that deliberately fails. If a task needs a command before Task 1 exists, report it as blocked and name the missing row.

---

## Task 1: Scaffold, toolchain, and the `AGENTS.md` §10 command table

**Depends on:** none
**Files:** `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `.eslintrc.cjs`, `dependency-cruiser.config.cjs`, `.prettierrc`, `.gitignore`, `AGENTS.md` (§10 table only)
**Shares:** none

**Goal.** Make the repo able to hold code: a working toolchain, and the command table `AGENTS.md` §10 declares as a TODO, filled from **measured** scripts.

**Requirements.**

1. Convert the project to TypeScript + Vite with `"type": "module"`. Preserve nothing from the npm-init defaults except the repository metadata already present.
2. Add these scripts, each of which must actually run:
   - `dev` — Vite dev server
   - `build` — production build
   - `lint` — ESLint over `src/`, `tests/`, and the root config files
   - `typecheck` — `tsc --noEmit`
   - `test` — vitest run, excluding the browser suite
   - `test:browser` — Playwright, reading `tests/browser/**`
   - `format` — Prettier check
3. `typescript` strict mode on, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The seven layer directories do not exist yet; `tsconfig.json` must not fail on that (Task 2 creates them), so scope `include` to what exists.
4. Install and pin, recording each version and its release date: `vite`, `typescript`, `vitest`, `@playwright/test`, `eslint`, `prettier`, `dependency-cruiser`, `eslint-plugin-boundaries`. **`@playwright/test` gets an exact version, no range.**
5. Add `playwright.config.ts` with a `webServer` block that starts `pnpm run dev` and waits for the URL, and `testDir: 'tests/browser'`. The dev server's own printed origin is the URL; do not hard-code a port that the config would then assume.
6. Fill `AGENTS.md` §10's table from the scripts actually in `package.json`. Replace each `TODO (M0)` placeholder with the real command. **Leave the comment block above the table intact except for the sentence that says the table cannot be filled yet** — that sentence is now false, and `AGENTS.md` §5 requires the doc to describe reality in the same change. Do not delete the comment block; it records why the gap existed.
7. `AGENTS.md` §10 names two documents waiting on this table: `19-client-security.md` §8 item 1 (*"This document therefore cannot cite a single real command"*) and `docs/deploy.md` §1.2. **Do not edit those two files** — they are outside this task's scope; report them as a hand-off instead.

**Tests (TDD).** Config task: the acceptance check is running the commands. Write **no** unit tests here. `pnpm run test` must exit 0 with vitest reporting that it found no test files **as a pass**, not an error — if vitest's default no-tests-found behaviour exits non-zero, configure it to pass and record that choice in your report.

**Acceptance check.**
- `pnpm install && pnpm run lint && pnpm run typecheck && pnpm run test` — paste the full output of each; all four must exit 0.
- `pnpm run dev` starts and prints a URL. Paste the URL. Kill the server. (Task 8 is where the page is opened; here only the server's existence is proven.)
- `git diff AGENTS.md` shows §10's rows filled with commands that exist in `package.json`, verified by reading both back.
- The Playwright specifier is exact: `grep '"@playwright/test"' package.json` shows no `^` or `~`.
- Report the version table with release dates, and say which source you read each from.

**Report `guards` entries:** for each of the four gate commands, the behaviour that would fail without it. A script that exists but exits 0 unconditionally is a defect, so state the command you ran to confirm each one actually checks something.

---

## Task 2: The seven layer directories and the module map skeleton

**Depends on:** Task 1
**Files:** `src/core/**`, `src/content/registry/**` (directory + barrel only), `src/render/scene/**` (directory + barrel only), `src/app/main.tsx`, `src/app/index.ts`, `index.html`
**Shares:** none

> **PLAN DEFECT, found at review (2026-10-31).** This task's **title** says seven layer
> directories; its **`Files:` line** scopes it to four (`core`, `content/registry`,
> `render/scene`, `app`). The implementer followed the `Files:` line, which is the binding
> one, so the delivered tree has **no `src/sim/`, `src/services/` or `src/ui/`**.
>
> **This is a defect in the plan, not in the implementation.** The `Files:` line was written
> to keep M0 inside `AGENTS.md` §5 ("do not create placeholder modules for the future"), on
> the reading that a layer nothing yet imports is a placeholder. That reading is too strict:
> `10` §4.1 makes a layer directory with a barrel a **module entrypoint**, and the layer
> model itself is what M0 exists to freeze.
>
> **Consequence if left:** `tests/architecture/**` (Task 4) scans `src/` for illegal pairs;
> with three of seven layers absent, roughly half the layer-pair matrix is untested, and
> `15` §5 M0's gate — "lint + arch test enforce the layer model" — is enforced over a
> partial model. **Task 4's negative test is not blocked**: it plants its own fixture, so it
> proves the mechanism works without the directories existing.
>
> **Resolution:** the three missing layer roots (`src/sim/index.ts`, `src/services/index.ts`,
> `src/ui/index.ts`, barrels only) are **added to Task 4's scope**, since Task 4 owns the arch
> test that must cover all seven layers. Do not reopen Task 2; its delivered tree is correct
> for the scope it was given.

**Goal.** Create the layer tree from `10` §3.1 exactly, with a barrel per module, and a page entry that the browser can load.

**Requirements.**

1. Create the directories for the seven layers, using `10` §3.1's tree verbatim. **Read `10` §3.1 and derive every path from it.** M0 needs these present: `core/*` (contracts, ecs, math, rng, time, events, input, ids, errors), `content/registry`, `render/scene`, `app`. The remaining layers (`sim`, `services`, `ui`) are created by the milestones that first need them — check `15` §5 M0's write scope and `15` §6's partition table before creating any directory, and create **only** what M0's scope lists.
2. Every module directory gets an `index.ts` barrel that exists and exports nothing yet (or exports only what Task 3 places there). Naming is lower-kebab-case per `10` §3's convention.
3. `index.html` at the repo root: a valid document with a root element, loading `src/app/main.tsx` as a module. No framework, no CSS beyond what the shell needs.
4. `src/app/main.tsx` is the **permanent entry point**. It creates the canvas host from `src/render/scene` and mounts it. It must **not** be structured in a way that makes a second, dev-gated entry impossible (`15` §6's `src/app` partition table) — a pure `mount(root)` function that a later dev entry can also call satisfies this; a side-effecting top-level script does not.
5. **Scope discipline.** Do not create `src/app/App.tsx`, `src/app/routes/**` or `src/app/run/**` — those are M7's. Do not create `src/ui/**`, `src/sim/**` internals or `src/services/**` at all.

**Tests (TDD).** Structural task: the check is that the tree matches `10` §3.1 and typecheck passes. Do not write a unit test asserting directory existence — that tests the filesystem, not a rule. Task 4's architecture test is what checks the tree's *properties*.

**Acceptance check.**
- `pnpm run typecheck` exits 0; paste the output.
- `pnpm run dev` serves a page that loads without a module-resolution error. Fetch the printed URL with `curl` and show the returned HTML contains the root element. **This is not the browser gate** — Task 8 owns that.
- Every module directory you created has an `index.ts`. Paste `find src -name index.ts | sort`.
- **Prove the paths came from `10` §3.1:** paste the command you used to extract the tree from `10`, and show that every directory you created appears in that output. A directory you created that `10` §3.1 does not list is a defect.

---

## Task 3: `core/` contract declarations (L0)

**Depends on:** Task 2
**Files:** `src/core/**`
**Shares:** none

**Goal.** Declare, at L0, the cross-layer contract types M0 freezes. **Declarations only — no gameplay implementation.**

**Requirements.** Per `15` §5 M0's Deliverables and the design plan §6's interface table:

1. **`EntityHandle`** — packed `{index, generation}`, per `charter` §2.2. **Read `charter` §2.2 and derive the widths from it; do not copy a width from this brief.** Include the brand and `NULL_HANDLE`.
2. **`Rng`** — the *type* only. The stream *set* is the rulebook's: cite `01` `R-16.1` by ID and look it up. **Do not restate the stream names here.**
3. **`Clock`** / **`SimClock`** — the type. `TICKS_PER_SECOND` and `secondsToTicks` live in `core/time` per `10` §2.3; derive the tick rate from `01` `R-1.1` by ID.
4. **`EventSink`** / **`EventSource`** — type declarations only, per `02` §8.5. **The event catalogue is owned by `02` §8.2 and is frozen there** — do not declare a second catalogue, and do not add an event kind.
5. **`InputFrame`** — per `02` §3.5 and `08` §10.2. Include the button bit constants named by `10` §2.3.
6. **Snapshot and projection type declarations** — `RenderSnapshot` (`02` §9.1) and `UiProjection` (`02` §9.2), declared at L0 per `AGENTS.md` §3's lowest-producer rule.
7. Each of `core/math`, `core/rng`, `core/time`, `core/events`, `core/input`, `core/ids`, `core/errors` exports what `10` §3.2's public-exports column lists for it. **Read that column and derive the export list from it** rather than from this brief.
8. **No implementation of gameplay.** A type may have a pure, trivial helper that `10` §3.2's export list names (a clamp, a pack/unpack), and `core/time`'s conversion functions are in that list. Anything else is M1's.

**Tests (TDD).** Write tests for the pure helpers you do implement — `10` §3.2 names `allocHandle`/`freeHandle`, `idx`/`gen`, `moveTowards`, `clamp`, `normalize`, `secondsToTicks`. For each: write the failing test first, then the helper. **Each test must fail if the helper body is deleted** — state in your report how you confirmed that for at least one of them.

**Acceptance check.**
- `pnpm run typecheck` exits 0; paste it.
- `pnpm run test` exits 0; paste the output showing your tests ran and how many.
- For every type you declared, paste the `§` or rule ID you derived it from, and the command you used to read that section.
- **Prove no gameplay leaked in:** paste `wc -l` for every file you wrote, and state for each whether it is a declaration or a pure helper. A file implementing combat, spawning, damage or a system update is out of scope — report it rather than committing it.
- **Prove you did not restate a number:** list every numeric literal you wrote and the rule ID or `charter` section it came from. A numeric literal with no owner is a defect.

---

## Task 4: Boundary lint and the import-graph architecture test

**Depends on:** Task 2, Task 3
**Files:** `dependency-cruiser.config.cjs`, `.eslintrc.cjs`, `tests/architecture/**`
**Shares:** none

**Goal.** Encode `10` §5's import rules `IR-1`…`IR-12` as real, failing rules, **including the `sim-bridge` correction**, and land the negative test that proves a violation fails.

**Additional scope (added at review, 2026-10-31 — see Task 2's plan-defect note).**
Task 2 was scoped to four layers, so **`src/sim/`, `src/services/` and `src/ui/` do not
exist**. This task owns the architecture test that must cover all seven layers, so it also
creates those three layer roots — **`index.ts` barrel only, nothing else**. Keep them empty:
this is the layer model M0 freezes, not scaffolding for later work (`AGENTS.md` §5).
Without them, roughly half the layer-pair matrix in `10` §3.2 goes untested.

**Requirements.**

1. **Read `10` §5 and `10` §2.3 before writing anything.** Encode all of `IR-1`…`IR-12`. Derive the rule set from `10` §5; this brief does not restate it.
2. **The `sim-bridge` correction is mandatory.** `REVIEW-FINDINGS` §2.5 records that as written, `10` §3.2 contradicts its own config. `10` §2.3 records the resolution: `services/sim-bridge` **does not exist**; the projection push is at L5 `ui/sim-bridge`. A config generated from `10` §3.2 without the correction encodes the contradiction. Read both sections and make the config match `10` §2.3.
3. `eslint-plugin-boundaries` configured for the layer elements, plus the deep-import rule (`10` §4.2: every cross-module import resolves to a public `index.ts`).
4. **The vitest architecture test** parses the import graph from source and asserts the layer direction, the deep-import rule, and the no-`switch`-on-a-content-`kind`-outside-its-registry rule. `14` §10 owns these rows.
5. **The negative test is the point of this task and gate Part 2.** A planted `sim → render` import must **fail the build**. Implement it so the test itself plants the violation (a fixture file, or a temporary file it writes and removes) and asserts the tooling rejects it. `15` §5 M0: *"A boundary rule whose violation does not fail is not enforcing."*
6. **The determinism-lint negative test** — `14` §10's *Forbidden-source negative test* row — must report planted `Math.random`, `Date.now`, `performance.now` and `Array.sort`. **Note: the determinism lint itself is M1's.** M0 owes the *negative control* only if M0 ships the lint; if `14` §10 assigns the lint to M1, implement the negative test as an assertion the rule set is loadable and defer the lint — **state which you found and what you did.**

**Tests (TDD).** This task is almost entirely test. Write the architecture test first against a known-violating fixture, watch it fail, then land the config that makes it pass. The negative test must be shown failing **before** the rule exists and passing **after**.

**Acceptance check — all four required.**
- `pnpm run lint` and `pnpm run test` exit 0; paste both.
- **The negative test, evidenced twice.** Paste the output showing the planted `sim → render` import **failing** the build, and the output with it removed **passing**. A negative test whose failure you did not observe is not evidence.
- **Prove the rules are not vacuous:** delete one rule from the config, run the suite, show the architecture test failing, restore the rule. Paste all three outputs. This is the `AGENTS.md` §4 discipline applied to the rule set itself.
- Paste the `IR-1`…`IR-12` list with, for each, the config location that encodes it. **A rule that `10` §5 lists and your config does not encode is a defect — report it rather than silently skipping it.**
- State explicitly how the `sim-bridge` correction is reflected, quoting the line from `10` §2.3 you matched.

---

## Task 5: `content/registry` (L1) — the minimal `ContentRegistry` interface

**Depends on:** Task 3
**Files:** `src/content/registry/**`
**Shares:** none

**Goal.** Land the interface and its lookup, so that `createSim(deps)`'s `ContentRegistry` dependency is satisfiable by type. **The interface, not the content.**

**Requirements.**

1. Read `10` §3.1/§3.2 (`content/registry`) and `charter` §2.6. Derive the interface from them.
2. The interface and its **lookup** exist. The lookup is keyed and returns a typed record or a typed miss — not `any`, and not a thrown string.
3. `createSim(deps)`'s `ContentRegistry` dependency (`charter` §2.6) is satisfiable by **type**. Prove it: a type-level assertion or a compile-checked stub that satisfies the interface, not an implementation that fabricates content.
4. **No content records.** No ability, enemy, upgrade, region or creature data. `15` §5 M0's scope note calls this "the single declared exception" to the no-scaffolding rule and describes it as "the **interface and its lookup**, not the content".
5. **The key unions arrive later.** `14` §10's *No `switch` on a content `kind` outside its registry* row needs `content/keys` unions; those arrive with the milestones that first need them. Do not create them here.

**Tests (TDD).** Write the failing test first: a lookup that resolves a valid key and one that reports a miss with a typed error. Do not fabricate content to test with — a test fixture key is not a content record, and state that distinction in your report.

**Acceptance check.**
- `pnpm run typecheck` and `pnpm run test` exit 0; paste both.
- The type-satisfaction proof from requirement 3, pasted.
- `grep -rn 'ABILITY_DEFS\|ENEMY_DEFS\|UPGRADE_DEFS\|REGION_DEFS\|CREATURE_DEFS' src/` returns nothing. Paste it.
- Report every type you declared and the `§` you derived it from.

---

## Task 6: Empty-but-real test harness

**Depends on:** Task 1, Task 4
**Files:** `tests/**` (excluding `tests/browser/**` and `tests/architecture/**`, which Tasks 4 and 8 own)
**Shares:** none

**Goal.** Land `14` §3's fixture layout and its seven shared pieces, so every later milestone's tests have a harness to build on.

**Requirements.**

1. Read `14` §3. Build the fixtures layout (`tests/harness/`, `tests/fixtures/`, `tests/unit|integration|determinism|perf|browser|architecture/`) and the **seven shared pieces** that section names. Derive them from `14` §3; this brief does not restate the list. Create the pieces as declarations and stubs that compile — the sim they wrap (`createSim`) does not exist until M1, so `make-sim.ts` is a typed shell at M0.
2. `14` §3's **two binding rules** for all fixtures: a test never depends on wall-clock time, and never on unseeded randomness. Land the fixtures so those rules are structurally true (the fixed clock, the pinned-seed RNG).
3. `14` §13's test-data discipline governs what a fixture may contain.
4. **Task 1 set `passWithNoTests: true` in `vitest.config.ts`** because M0 had no `src/` tree when it landed. **Do not remove that setting yet** — M0 still ships no behaviour tests, and M1 is where the first real suite arrives. Instead, note in `vitest.config.ts` that the setting is M0-scoped and must be reconsidered when M1 lands its first suite. If you find a reason the setting actively harms M1, **report it rather than changing it.**
5. Wire `pnpm run test` to this layout. Do not add behaviour coverage — M0 adds infrastructure.
6. **No determinism test.** `14` §12 stage 3's determinism suite belongs to M1. Do not create `tests/determinism/**` with tests in it; the directory may exist per `14` §3's layout.
7. **Do not add a "zero tests found" guard.** `AGENTS.md` §4's rule is that *a test which asserts nothing* is a defect — one that still passes when the implementation body is deleted. It is not a rule that an empty suite must fail, and `14` §3 requires no such guard. Adding one would contradict Task 1's setting for no design reason.

**Tests (TDD).** M0 adds infrastructure rather than behaviour, so there is little to test-drive here. For any pure helper you write in `tests/harness/**` (a tick conversion, a pinned-state round-trip), write the failing test first. **Do not invent a test whose only purpose is to make the suite non-empty** — that is a test that asserts nothing, which is the defect `AGENTS.md` §4 actually names.

**Acceptance check.**
- `pnpm run test` exits 0; paste it.
- Paste the fixture layout you created, with each of `14` §3's seven shared pieces checked off against that section and the file that implements it.
- **Prove the two binding rules hold structurally:** show the fixed clock has no wall-clock source, and the RNG fixture pins state. Paste the commands.
- State the measured count of test files and tests, read from the runner's own output — a low number is expected and correct at M0.
- If any of `14` §3's seven pieces cannot be landed because its subject does not exist until M1, **say which and why**, rather than fabricating a stub that pretends to work.

---

## Task 7: Close `15` Deferred item 8(b)/(c)

**Depends on:** Task 1
**Files:** `docs/design/OPEN-QUESTIONS.md`, `docs/design/DECISIONS-REGISTER.md`, `docs/design/15-roadmap.md` (§3.2's gating row only)
**Shares:** none

**Goal.** Record the two build-config questions as answered or explicitly deferred with a named owner. **No source change is required by the answer.**

**Requirements.**

1. `15` §3.2's Gating mechanism row is marked `[DEFAULT — OPEN-QUESTIONS]`. `15` Deferred item 8 keeps **(b)** whether a production build ships any dev surface and **(c)** whether there is a separate `dev` entry point open, "to be decided at M0's pinning step at the earliest".
2. These are **build-config** questions and M0 owns the build config. Record the decision or the deferral in the three files above.
3. `15` §3.2's FIX 8 states M1's scope and gate are identical under all three mechanisms. **Therefore this task must not commit M1 to a mechanism** — it records the answer to (b) and (c) for M0's config and nothing more.
4. Use `DECISIONS-REGISTER.md`'s existing entry format and the next free `D-n`. Do not renumber existing entries.
5. **This is a documentation task.** If the design is genuinely silent and the answer is a judgement call, record it as a default with a named owner rather than inventing a decision — `AGENTS.md` §8.

**Tests.** None. This task produces documentation.

**Acceptance check.**
- The three files updated; paste `git diff --stat`.
- The decision entry with its `D-n`, its context and its reasoning.
- `15` §3.2's gating row no longer reads `[DEFAULT — OPEN-QUESTIONS]`, or states explicitly who decided and when.
- **State plainly which of (b) and (c) you answered and which you deferred, and why.** Do not describe a deferral as a decision.
- Confirm no source file changed: `git status --porcelain` shows only the three docs.

---

## Task 8: Browser shell — mount and paint an empty canvas

**Depends on:** Task 2, Task 4
**Files:** `src/app/**` (entry only), `src/render/scene/**`, `tests/browser/**`
**Shares:** none

**Goal.** The first artifact with anything to open: a page that mounts, paints an empty `<canvas>`, and nothing else.

**Requirements.**

1. `src/render/scene/**` mounts a WebGL2 canvas into a host element and paints a single flat background colour. It is the **permanent canvas owner** — M6 **fills** it, it does not create it. Structure it accordingly.
2. `src/app/main.tsx` calls `mount(root)`. It must not preclude a second, dev-gated entry (`15` §6's partition table).
3. **Nothing else.** `15` §5 M0 lists what must **not** be observed: any HUD, any menu, any entity, any input handling. If a visitor sees more than an empty canvas, the excess is removed whole (`AGENTS.md` §5).
4. **No dev overlay.** It is M1's (`15` §3.2). Task 7 may leave the question of a dev entry open; this task must not hard-code a mechanism presuming one answer.
5. Land the `[M0]` browser spec asserting `14` §15.5's M0 row: a `<canvas>` exists, `canvas.getContext('webgl2') !== null`, `width` and `height` both `> 0`, **zero `error`-level console messages and zero `pageerror`**, and the page contains no HUD, no menu, no interactive control. Artifacts: `artifacts/browser/M0-canvas.png` and `artifacts/browser/M0-console.log`, both **non-empty**.
6. **The vacuity controls are required** (`14` §15.4): the **blank-page control** — run the M0 spec against a server serving an empty document; every spec must **fail** — and the **boot control** — run the M0 spec with the expected surface deleted; the spec must fail rather than passing vacuously.

**Tests (TDD).** Write the `[M0]` spec first, run it against the not-yet-existing canvas, watch it fail. Then build the canvas. Then the controls.

**Acceptance check.**
- `pnpm run dev`; **paste the URL the server prints** — pasted from the run, never assumed (`15` §5 M0).
- `pnpm run test:browser -- --grep "@M0"` exits 0; paste it.
- `artifacts/browser/M0-canvas.png` exists and is non-empty: paste `ls -l`.
- **Prove both controls:** paste the blank-page control failing, and the boot control failing.
- **Prove the "no more than an empty canvas" requirement:** paste the assertion that finds no HUD, menu or interactive control, and state how it detects them.
- **The honest fallback, verbatim.** If the browser step cannot be produced in your session, report M0 as **"complete-sim / unverified-render"** in those words and say what you could not observe. Do not call it done, and do not claim `15` §3.1's row as evidenced (`AGENTS.md` §6, `14` §15.1).

---

## Order and waves

The design plan §5 fixes the order: **T1 → T2 → {T3 → T4, T5} → {T6, T8}**, with T7 parallel to T2 onward.

| Wave | Tasks | Why together |
|---|---|---|
| 1 | Task 1 | Nothing can run until it lands; everything depends on it. |
| 2 | Task 2 | Task 3 needs the tree; Task 1 must be merged first. |
| 3 | Task 3, Task 7 | Task 7 touches only docs — disjoint from `src/core/**`. |
| 4 | Task 4, Task 5 | Task 5 depends on Task 3 only; Task 4 needs Task 3 merged. Disjoint prefixes. |
| 5 | Task 6, Task 8 | Both need Task 4's rules. Task 8's acceptance is Task 4's output holding. |

**The `AGENTS.md` §2 cap is 4 workers in flight.** No wave above exceeds two, because the dependency chain is real rather than artificial — this is a milestone whose whole product is a frozen boundary, and the boundary rules must exist before the code that obeys them is written. That ordering is the design plan's own argument (`15` §2.1), not a scheduling convenience.

**After the last merge of each wave:** run `pnpm run lint && pnpm run typecheck && pnpm run test` on `dev`. Tasks that each passed alone can fail together.