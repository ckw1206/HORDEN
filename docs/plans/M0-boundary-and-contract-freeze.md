# M0 — Boundary and contract freeze — implementation plan

**Derives from:** `15-roadmap.md` §5 M0 (Goal/Read/Deliverables/Exit gate/Non-goals/Blocks), §3.1, §4, §4.1, §6, §8, §9.
**Status:** not started. **Owner doc(s):** `AGENTS.md` §3, `DESIGN-CHARTER.md` §2, `10-modules.md` §2/§3/§5/§6, `14-testing.md` §3/§10/§12/§15.

> **What this document is, and what it is not.** `15` §5 M0 says *what* M0 is and *when* it is
> done — goal, read list, deliverables, gate, non-goals, blocks. **This plan says how**: the work
> breakdown, the order, the interfaces frozen, the tests, and the traps. Where this plan would
> repeat `15`, it cites the section instead of restating it (`AGENTS.md` §1: numbers and shared
> artifacts have exactly one owner). **Every citation is by section or rule ID, never by line
> number** (`07-ARCHITECTURE-REVIEW.md` §3a).

## 1. What this milestone is

M0 makes the repo able to *hold* code and mechanically forbids the imports that would break
separability (`15` §5 M0, Goal). It lands the seven layer directories from `10` §3, the
`core/` contract declarations, the minimal `content/registry` interface `createSim(deps)`
requires, the lint + architecture test that enforce `10` §5's import rules, an empty-but-real
test harness, and **a bootable browser shell** — the first artifact with anything to open
(`15` §3.1, `15` §5 M0 Deliverables).

M0 is not a gameplay milestone. Its whole product is a **frozen boundary**: after M0, a change
in one layer provably cannot reach another (`15` §2.1).

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes — a blank canvas** (`15` §3.1) | **No** (`15` §3.1) | **The host for it, and nothing in it.** M0 ships the page that the dev overlay and dev-gated routes will mount into; it ships **no dev surface of its own** (`15` §3.2 assigns the dev mode to M1) |

**What a visitor actually sees** (`15` §3.1, M0 row): a page that boots and paints an empty
`<canvas>`, proving the shell and the build work. **No game, no HUD, no input.** `15` §5 M0's
Deliverables state what must *not* be observed: any HUD, any menu, any entity, any input
handling — if a visitor sees more than an empty canvas, M0 built ahead of its milestone and the
excess is removed whole (`AGENTS.md` §5).

**Development mode — where it is designed, and what M0 owes it.** The dev mode is designed at
`15` §3.2 (assigned to **M1**), with the perf overlay of `13` §11.3 and the dev-guarded
`window.__horden` test surface of `14` §8/§13 as its two other named pieces. `15` §3.2's
hard constraint — the overlay reads the L5 view-model and never the sim, and never feeds state
back — is an **M0 boundary obligation, not an M1 one**: M0's lint is what makes that constraint
enforceable at all (`15` §2.1: "M0 must land the boundary lint before any gameplay work.
Without it, every parallel milestone is an unenforced promise"). M0 therefore adds **no dev
affordance** and **one dev-mode precondition**: `src/app/main.tsx` and `src/render/scene/**` are
the permanent hosts M1's `src/app/dev/**` and `src/ui/debug/**` mount into, and M0 must not
structure them in a way that makes a second, dev-gated entry impossible (`15` §6's `src/app`
partition table).

> **Gap flagged — the dev-mode gating mechanism is a documented default, not a decision.**
> Checked `15` §3.2, `15` Deferred item 8, `13` §11.3, `14` §8/§13 item 2, and
> `OPEN-QUESTIONS.md`. `15` §3.2's Gating mechanism row is marked
> **`[DEFAULT — OPEN-QUESTIONS]`** and Deferred item 8 states that **(b)** whether a production
> build ships any dev surface and **(c)** whether there is a separate `dev` entry point are
> still open, to be decided "at M0's pinning step at the earliest". **M0 is therefore the
> milestone that must close Deferred item 8(b) and 8(c)** — they are build-config questions and
> M0 owns the build config (`15` §5 M0 write scope: `package.json`, `tsconfig*.json`, the Vite
> setup). **This plan does not decide them** (`AGENTS.md` §8: a worker who finds the design
> silent returns the question). It records them as **M0 exit-gate-adjacent work item T7**, whose
> acceptance check is that the answer is *recorded in the design set*, not that a particular
> mechanism is chosen. M1's deliverable shape is unaffected either way (`15` §3.2's FIX 8).

## 3. Exit gate — exactly how it is checked

The gate is `15` §5 M0's, in three parts, and all three must pass.

**Part 1 — the toolchain gate** (`15` §5 M0):

```
<pm> install && <pm> run lint && <pm> run typecheck && <pm> run test
```

**Part 2 — the negative boundary test** (`15` §5 M0): a deliberately added `sim → render`
import must **fail the build**. Paste the failing output. `15` §5 M0 states the principle:
"A boundary rule whose violation does not fail is not enforcing." `14` §10's *Forbidden-source
negative test* row is the same discipline applied to the determinism lint, and M0's negative
test is its architectural twin.

**Part 3 — the browser step** (`15` §5 M0, `15` §3.1):

```
<pm> run dev          # paste the URL the server prints
```

Then open that URL and capture the empty canvas per `15` §5 M0's Deliverables. The URL is
**pasted from the run, never assumed** (`15` §5 M0).

**Does Playwright apply at M0? — Yes, and this is `14` §15.5's M0 row.** `14` §15.5 gives M0 a
full machine-asserted row: command `pnpm dev` then `pnpm test:browser -- --grep "@M0"`; the
observation is that a `<canvas>` element exists, `canvas.getContext('webgl2') !== null`, its
`width`/`height` are both `> 0`, `document.querySelector('canvas')` is not null, **zero
`error`-level console messages and zero `pageerror`**, and the page does **not** contain a HUD,
a menu, or any interactive control. Artifacts: `artifacts/browser/M0-canvas.png` and
`artifacts/browser/M0-console.log`. **PASS** iff every assertion holds *and* the PNG exists and
is non-empty; **FAIL** if the context is null, the canvas has zero area, any console error
appears, or any game UI is present.

**The vacuity control M0 must satisfy** — `14` §15.4's **Blank-page control** (run the M0 spec
against a server serving an empty document: every spec must fail) and its **Boot control** (run
the M0 spec with `window.__horden` deleted: the spec must fail on the missing surface rather
than passing vacuously). Both are required, and `14` §15.6 confirms the blank-page control runs
in `14` §12 stage 6 alongside the browser smoke suite. **A row that passes on a blank page is
not a gate.**

**The honest fallback, verbatim.** `AGENTS.md` §6 and `14` §15.1: if the browser step cannot be
produced in a headless session, M0 is reported **"complete-sim / unverified-render"** in those
words and left to the owner — never called done, and `15` §3.1's row is *not* claimed as
evidenced.

**Command availability — the `AGENTS.md` §10 problem, stated plainly.** None of
`<pm> install`, `<pm> run lint`, `<pm> run typecheck`, `<pm> run test`, `<pm> run dev` or
`pnpm test:browser` exists today. `AGENTS.md` §10 is a **declared TODO** and says *"Do not guess
a command to fill a row."* Measured state: `package.json`'s only script is the npm-init stub
`"test": "echo \"Error: no test specified\" && exit 1"`, which deliberately fails. **Every
command above arrives with M0** — this is exactly the milestone `AGENTS.md` §10 names as the
one that fills the table ("The commands arrive with M0 ... whose exit gate is 'the canvas shell
boots in a browser — `<pm> run dev` + captured empty canvas'"). **No command is invented in
this plan**; task T1 below is the task that lands them, and its acceptance check is that
`AGENTS.md` §10's table is filled from the measured scripts.

## 4. Work breakdown — ordered tasks

Every task is independently dispatchable: a fresh worker receives the task row, `15` §5 M0's
Read list, the write scope, and `15` §7's prohibition set. **Write scopes are real path prefixes
derived from `10` §3.1** — `15` §4.1 records that six invented prefixes across four milestones
survived an earlier review because the path was never checked against `10`. No task below names
a path that does not appear in `10` §3.1.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | Scaffold + toolchain + the `AGENTS.md` §10 command table | `package.json`, `tsconfig*.json`, `.eslintrc*`, `dependency-cruiser.config.*`, `vite.config.*` | M⁻¹ closed | `<pm> install`, `<pm> run lint`, `<pm> run typecheck`, `<pm> run test` all exist and run; `AGENTS.md` §10's table is filled **from measured scripts**, not from memory; the version-pinning table of `15` §9 is recorded with the release date per dependency | L |
| **T2** | The seven layer directories + the module map skeleton | `src/core/**`, `src/app/**`, `src/render/**` (canvas host only), `index.html` | T1 | The tree matches `10` §3.1 exactly (lower-kebab-case, `10` §3's naming convention); each module has an `index.ts` barrel | M |
| **T3** | `core/` contract declarations (L0) | `src/core/**` | T2 | `EntityHandle` (packed `{index, generation}`, `charter` §2.2), `Rng`, `Clock`, `EventSink`/`EventSource`, `InputFrame`, and the snapshot/projection **type declarations** exist at L0; typecheck passes; **no implementation of gameplay** | M |
| **T4** | Boundary lint + architecture test, from `10` §5/§6 | `dependency-cruiser.config.*`, `.eslintrc*`, `tests/architecture/**` | T2, T3 | `10` §5's IR-1…IR-12 are all encoded, **including the `sim-bridge` correction** (`REVIEW-FINDINGS` §2.5, `15` §5 M0 Deliverables); the vitest architecture test parses the import graph; **the negative test (Part 2 of the gate) actually fails the build** | L |
| **T5** | `content/registry` (L1) — the minimal `ContentRegistry` interface | `src/content/registry/**` | T3 | The interface and its lookup exist, per `15` §5 M0's scope note: "the **interface and its lookup**, not the content"; `createSim(deps)`'s `ContentRegistry` dependency (`charter` §2.6) is satisfiable by type; **no content records** | S |
| **T6** | Empty-but-real test harness + the browser spec | `tests/**`, `tests/browser/**`, `tests/architecture/**` | T1, T4 | `14` §3's fixture layout exists; the "[M0]" spec asserts `14` §15.5's M0 row; **`14` §15.4's blank-page control and boot control both fail as required** | M |
| **T7** | Close `15` Deferred item 8(b)/(c), record the decision | `docs/design/OPEN-QUESTIONS.md`, `docs/design/DECISIONS-REGISTER.md` — **by the coordinator, not this milestone's source scope** | T1 | The two build-config questions are **recorded as answered or explicitly deferred with a named owner**; no source change is required by the answer | S |
| **T8** | Browser shell: mount + paint an empty canvas | `src/app/**` (entry only), `src/render/scene/**`, `index.html` | T2, T4 | `14` §15.5's M0 row passes in full; the degraded fallback is `AGENTS.md` §6's "complete-sim / unverified-render" | M |

**Scope discipline, restated because it is the task-level form of the whole milestone.** T2's
`src/app/**` is the **entry only** and `src/render/**` is the **canvas host only** — `15` §5 M0
states both are "minimal and singular-purpose — a page that mounts and paints — and neither is a
placeholder for later work": `src/app/main.tsx` is the permanent entry point and
`render/scene` the permanent canvas owner, so **M6 fills `render/scene`; it does not create it.**
T2 must not write `src/app/App.tsx`, `src/app/routes/**` or `src/app/run/**` — those are M7's
per `15` §6's `src/app` partition table. T2 must not write `src/ui/**` at all (`15` §5 M0's
write scope does not include it; M0's layer list is L0, L1, **L4, L6**, tooling, per §3.1).

## 5. Order and dependencies

**T1 → T2 → {T3 → T4, T5} → {T6, T8}**, with T7 parallel to T2 onward.

The order is forced by three facts from `15`:

1. **T1 before everything.** Nothing in this repo can be run until T1 lands — `AGENTS.md` §10
   states it directly: "Until M0 lands this table, NOTHING IN THIS REPO CAN BE RUN — including
   the tests §9 requires." T1 is the unblocking task.
2. **T4 before T8, and this is the milestone's own sequencing argument.** `15` §2.1: M0 must
   land the boundary lint **before any gameplay work**, because without it every parallel
   milestone is an unenforced promise. T8 mounts a page; T4 makes the mount's imports legal.
   Building T8 first would mean writing `app` and `render` code with no rule preventing them
   from reaching into `sim`.
3. **T3 before T4.** The architecture test and the `dependency-cruiser` rules need the L0
   contracts to exist to have something to check the direction of — and `AGENTS.md` §3's type
   ownership rule ("types shared across a layer boundary are declared at or below the lowest
   layer that produces them") is only testable once the types are placed.

**What M0 blocks.** Everything: `15` §5 M0's Blocks field reads "M1–M8". `15` §6 states the
M0 → M1 edge explicitly and calls it "the most important one in the map": both milestones claim
`src/core/**` and `src/content/registry/**`, so on the declared scopes alone they look like an
overlap to be arbitrated, when they are in fact strictly ordered — **M0 must pass its gate
before M1 writes a line.**

**Parallelism inside M0.** T3/T5 are disjoint from T1/T2's later half; T4 and T6 are sequential
(T6's negative test needs T4's rules). `AGENTS.md` §2 caps delegated workers at **4 in flight**,
counting every delegation mechanism; `15` §8 rule 6 states the binding constraint: "disjointness
is a property of file paths, not layer names." T3 and T5 are disjoint prefixes and may run
concurrently; T4 and T8 are not concurrent with each other in practice because T8's acceptance
check is T4's output holding.

## 6. Interfaces this milestone freezes or consumes

M0 is the milestone that **freezes** the cross-layer contract. What it freezes:

| Interface | Owner doc | What M0 fixes | Consumed by |
|---|---|---|---|
| `EntityHandle` — `{index: uint32, generation: uint16}`, packed | `charter` §2.2 | The type at L0; stale-handle detection semantics | M1 (implementation), all of `sim` |
| `Rng` — the five named streams, per-stream state | `01` `R-16.1` (**cite the ID; do not restate the stream names here — ask `01`**) | The **type** only. The stream *set* is the rulebook's | M1 (the streams), M6 (`STREAM_COSMETIC` exclusion) |
| `Clock` / `SimClock` | `charter` §2.1, `charter` §2.6 | The type; `TICKS_PER_SECOND` and `secondsToTicks` live in `core/time` per `10` §2.3 | M1 (`services/clock`), M6, M7 |
| `EventSink` / `EventSource` | `02` §8.5 (the single `EventKind` declaration site) | The type declarations only. **The event catalogue is owned by `02` §8.2 and is frozen there** (`AGENTS.md` §1) | M1 onward |
| `InputFrame` | `02` §3.5, `08` §10.2 (button bits) | The type at `core/input` per `10` §2.3 | M1 (fixture input), M7 (`services/input`) |
| Snapshot / projection **type declarations** | `02` §9.1 (`RenderSnapshot`), `02` §9.2 (`UiProjection`) | The declarations at L0 per `AGENTS.md` §3's lowest-producer rule | M1 (produces them), M2 (harness reads `RenderSnapshot`), M6, M7 |
| `ContentRegistry` | `10` §3.1/§3.2 (`content/registry`), `charter` §2.6 | The interface + its lookup — **not** the content | M1 (`createSim(deps)`), M3 (the loader) |
| `SystemRegistry` ordering keys | `charter` §2.4, `10` §12 | The registry **shape**; `15` §5 M1 delivers the 100-spaced ordering keys | M1 |
| Import rules `IR-1`…`IR-12` | `10` §5 | Encoded as real rules, with the `sim-bridge` correction | M1–M8 |

**`R-*` IDs consumed by this milestone.** `15` §5 M0's Read list names no `R-*` ID directly; M0
consumes the rulebook only through `charter` §2, which cites `R-16.1` (RNG streams), `R-16.5`
(the hash contract M1 implements), and `R-14.2` (`MAX_SUB_STEPS`, M1's). **M0 asserts no
gameplay rule and must not restate any number** — this plan names IDs only so the coordinator
can check they resolve; **look them up in `01`, never copy the value.**

## 7. Tests this milestone adds

Mapped to `14` §2's taxonomy kinds. M0 adds infrastructure, not behaviour coverage — and
`14` §13's test-data discipline governs what a fixture may contain.

| Test | `14` taxonomy kind | What it asserts |
|---|---|---|
| Import-graph architecture test | Architecture (`14` §10) | No module imports from a layer at or above it (`charter` §2.3) |
| Deep-import test | Architecture (`14` §10) | Every cross-module import resolves to a public `index.ts` (`10` §4.2) |
| **Negative import test** | Architecture (`14` §10) | A planted `sim → render` import **fails** — the vacuity control for the whole rule set, and gate Part 2 |
| Banned-construct negative test | Architecture (`14` §10) | The determinism lint reports planted `Math.random`/`Date.now`/`performance.now`/`Array.sort`; `14` §10's *Forbidden-source negative test* row owns this |
| The `[M0]` browser spec | Browser (`14` §8, §15.5) | `14` §15.5's M0 row: canvas exists, `webgl2` context non-null, non-zero area, **zero console errors**, **no game UI present** |
| Blank-page control | Browser (`14` §15.4) | Every M0 spec **fails** on an empty document |
| Boot control | Browser (`14` §15.4) | The M0 spec fails when the expected surface is deleted |
| Empty-but-real harness smoke | Infrastructure (`14` §3) | The fixture layout and the seven shared pieces exist; a suite that discovers zero tests is a failure, not a pass |

**What M0 deliberately does not test.** `14` §11 excludes pixel output, subjective feel, and
audio output; M0 has none of those surfaces and asserts none of them. M0 adds **no determinism
test** — `14` §12 stage 3's determinism suite belongs to M1, which is where the replay hash first
exists (`15` §11.2's M1 row).

## 8. The feel criterion

**Not applicable at M0, and this is the design's own answer rather than a gap.** `15` §11.6
states which milestones provide none of the three fun guarantees *after* §11.3:
"`M⁻¹`, `M0` and `M1`: `M⁻¹` and `M0` **correctly**, because no gameplay exists to feel."
`15` §11.5's playtest table has no M0 row. What a human is supposed to feel at M0 is stated by
`15` §3.1 and is not a feel criterion at all: **"a page that boots and paints an empty
`<canvas>`."** The check is mechanical (`14` §15.5's M0 row) and the only human-judged part is
the owner's acceptance of the canvas capture.

## 9. Scalability property that must not break

**The scaling property M0 lands is the one that makes every later milestone's scaling
additive rather than a rewrite: downward-only imports, enforced by lint.** `AGENTS.md` §3 is
the source; `15` §2.1 states its consequence — "Two workers can edit `sim/combat` and
`services/save` simultaneously without coordination because neither can import the other."

Concretely, the properties M0 must not break:

- **Behaviour is data-driven and registry-keyed.** M0 lands the `content/registry` *interface*
  and the `SystemRegistry` *shape*; adding an ability, enemy or system must remain "a new file
  plus a registry entry" (`charter` §2.4, `AGENTS.md` §3), which is only true if the registry is
  keyed and the no-`switch`-outside-the-registry rule is testable from day one. `14` §10's
  *No `switch` on a content `kind` outside its registry* row is the check, and it needs the
  `content/keys` unions to exist — M0's T5 lands the interface, the *key unions* arrive with the
  milestones that first need them (`15` §5 M0's scope note).
- **Caps are not raised to make a feature work** (`AGENTS.md` §4). M0 lands no cap and must
  not create a convenience path that later bypasses one.
- **Pooling's preconditions.** `15` §1.1 freezes `13` §3/§5–§6 at M1, not M0, but M0's data
  layout decisions constrain it — `15` §1.1 says the caps and pooling contract "constrain the
  engine's data layout from the first commit". **M0 must not place a type at a layer that would
  prevent `sim` from owning a pool** (`AGENTS.md` §3's lowest-producer rule is the mechanism).

**No scaling property may be satisfied by disabling a check.** A milestone that later finds a
rule inconvenient amends the rule through its owner; it does not delete the lint rule.

## 10. Traps and known risks

Every item below is from the design's own record — `15`'s Deferred sections, `REVIEW-FINDINGS`,
or an escalation `15` already raised. None is invented here.

1. **`REVIEW-FINDINGS` §2.5 — the `sim-bridge` correction.** `15` §5 M0's Deliverables require
   the boundary rules to include it: "as written, `10` §3.2 contradicts its own config." A
   worker who generates the rules from `10` §3.2 without the correction will encode the
   contradiction. `10` §2.3 records the resolution (`services/sim-bridge` **does not exist**;
   the projection push is at L5 `ui/sim-bridge`).
2. **Invented path prefixes — the defect `15` §4.1 exists to catch.** Six prefixes across four
   milestones named directories absent from `10`. **A worker on M0 must derive every prefix from
   `10` §3.1 and check it**, because "an invented path is worse than a missing one: it makes a
   real overlap invisible" (`15` §6).
3. **M0's browser claim rested on nothing once already.** `15` §3.1's revision note records that
   the first version asserted "Yes — a blank canvas" with no browser step in the gate and no
   path in scope that could serve a page. The claim and the gate were changed **together**. Any
   later edit to T8 that removes the browser step while leaving the §3.1 row intact reproduces
   the defect.
4. **`15` §9 — the brief pins no versions at all.** `REVIEW-FINDINGS` B4: zero semver tokens in
   the brief's §14; the only numeric version anywhere is React 18, in the charter. So T1 is
   **selecting and recording** versions against the brief's policy ("Pin compatible stable
   versions. Do not adopt alpha or experimental framework versions"), not transcribing a list.
   **The Playwright specifier is the one exact pin the design already fixes**: `14` §15.2
   requires an **exact** version in `devDependencies` — no `^`, no `~` — and `14` §15.2's
   Enforcement row makes a range specifier a **build failure**. Measured today,
   `package.json` has `"@playwright/test": "^1.64.1"` — a **range**, which by `14` §15.2 fails
   the check M0 is required to land. T1 must tighten it. `14` §15.2 also records the measured
   reference observation **as a snapshot, not the contract** — do not cite the build number as a
   requirement.
5. **`15` §10.1 E1/E2 are `10`'s questions and neither blocks M0.** E1 is `content/elites/` vs
   `content/enemies/elites/` (bites M4); E2 is the save-schema subtree (bites M8). `15` §10.1
   says plainly: "Neither is a blocker for M0–M3." A worker must not resolve them here.
6. **`AGENTS.md` §10 cannot be filled by guessing.** The table's own comment says the row values
   are a declared TODO. T1's acceptance check is *measured scripts*, and `AGENTS.md` §10 states
   the alternative: "If a task needs one of these before M0 has landed, report it as blocked
   rather than substituting an approximation, and say which row is missing."
7. **The dev-mode mechanism is still an open default.** `15` §3.2's Gating mechanism row is
   `[DEFAULT — OPEN-QUESTIONS]` and `15` Deferred item 8 keeps (b) and (c) open. T7 records the
   answer; **T8 must not hard-code a mechanism that presumes one** — `15` §3.2's FIX 8 states
   M1's scope and gate are the same under all three mechanisms, so M0's shell only has to not
   preclude any of them.
8. **`19-client-security.md` §8 item 1 and `docs/deploy.md` §1.2 both cite `AGENTS.md` §10 by
   name and report it unfilled.** They are waiting on T1. Filling the table without amending
   those two citations leaves two documents pointing at a state that no longer exists — and per
   `AGENTS.md` §5, the doc amendment belongs to the change that caused it.
9. **`14` §15.2's pin is a *mechanism*, and the row's own text says so.** A worker who records
   `chromium_headless_shell 1248` as the contract will have pinned an observation. `14` §15.2:
   "when the pin is bumped, the recorded values are updated in the same change, and nothing
   downstream cites them as a requirement."

> **No other known defect gates M0.** `15` §5 M0 carries no "Known defect to close here" block —
> unlike M1, M2, M3, M4 and M8. The reason is structural: M0's blockers were all absorbed into
> **M⁻¹** (`15` §3's post-verification revision note: M0's entry condition was unsatisfiable
> inside M0, so a separate fix round was created ahead of it). **M0 starting at all requires
> M⁻¹'s gate to have passed** (`15` §3: "no milestone starts until its predecessor's exit gate
> has been run and evidenced").

## 11. Out of scope for this milestone

Drawn from `15` §5 M0's Non-goals and the surrounding design, not invented:

- **No game logic.** No combat, no enemies, no content records, no simulation of anything.
- **No `three` scene beyond the blank canvas** that proves the shell boots (`15` §5 M0).
- **No content records.** T5 lands the `content/registry` *interface*; `15` §5 M0's scope note
  calls it "the single declared exception" to the no-scaffolding rule, and it is an interface,
  not a placeholder implementation.
- **Do not scaffold modules for later milestones** (`AGENTS.md` §5). No `src/ui/**`, no
  `src/sim/**` internals, no `src/services/**` — none is in M0's write scope.
- **No HUD, no menu, no input handling, no entity** (`15` §5 M0).
- **No dev overlay** — it is M1's (`15` §3.2).
- **No determinism test** — M1 owns `tests/determinism/**` (`15` §5 M1, `AGENTS.md` §10).
- **No cap values, no pooling implementation, no ECS** — M1's (`15` §5 M1).
- **No scope above the brief's MVP ceiling** (`AGENTS.md` §5).