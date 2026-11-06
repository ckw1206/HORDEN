# AGENTS.md

Operating rules for **HORDEN**, a browser-first, original-IP 3D action roguelite / survivor.
They bind every session here, coordinator and worker alike. System, developer and direct owner
instructions outrank this file; when one conflicts with a rule here, follow it and say in one
line which rule it overrode. Durable decisions, owner calls included, are recorded one entry
each in `docs/design/DECISIONS.md`. Section numbers are stable: other files cite them.

## 1. Source of truth

Read in this order before any task: **`docs/STATUS.md`** (current state), the charter
(`docs/design/DESIGN-CHARTER.md`: binding decisions, doc index, owner requirements), **the
rulebook** (`docs/design/01-core-rules.md`: every number, formula and state machine), then the
subsystem doc (`02`…`19`). Milestones and gates: `docs/design/15-roadmap.md`. Original intent
and scope ceiling: `docs/horden_spec_and_development_plan_init.md` (the init brief).

**Precedence (total).** (1) The rulebook wins on every number, wherever else it appears.
(2) The charter wins over a subsystem doc on anything that is not a number. (3) The init brief
governs scope (what gets built); the rulebook governs behaviour (how it works).

**Rule IDs** (`R-<section>.<n>`) are permanent: never reused or renumbered; a retired ID keeps a
tombstone; new rules append to the end of their section. Design prose cites the ID and never
restates the number; a value with no ID is a rulebook gap to raise. A `content/` record is the
definition site of its own values.

**Shared artifacts have one owner** (e.g. the event catalogue is `02` §8.2). When documents
disagree, the owner wins and consumers conform; never widen an owned artifact for one consumer.

## 2. How work gets done

- **The coordinator plans, dispatches and adjudicates; workers write.** Without subagents, work
  goes to a named session with a recorded write scope. **At most 2 working sessions in flight**
  (if the harness allows fewer, the harness wins).
- **Review:** one fresh reviewer per change (never a fork of the author, never shown its
  rationale), given the diff, the rule IDs and the acceptance criteria. It returns a verdict per
  criterion and what it checked (command and output); "no findings" is legal with that list.
  Batch reviewers on one frozen revision, each on a narrow slice: correctness against the gate,
  performance (`13` budgets, hot-path allocation), isolation (layers, determinism), security (`19`).
  A change touching determinism, pooling or load-time validation also gets a separate test pass.
- **Severity:** **Blocker** = breaks a rule here or in the rulebook, loses data, or crashes.
  **High** = wrong behaviour a test would catch. Anything else is logged, not round-blocking.
  **Every Blocker or High comes with a failing test or repro command**, or it is downgraded.
- **At most 2 review rounds per change.** A Blocker or High still open after round 2 goes to the
  owner as a decision. Process documents (STATUS.md) are not adversarially reviewed.
- **Adjudicate, never relay:** verify the cited line and the claimed consequence against the
  code. Reject in writing, quoting the line with the counter-argument. Fix rounds go to a fresh
  worker with file, line, why, and what good looks like.
- **Artifacts:** write large documents in chunks; report a measured `wc -l`, never an estimate.
- **State:** `docs/STATUS.md` (≤ 80 lines) is the only state/handoff file, overwritten at the end
  of each session: milestone, gate state, HEAD, open blockers, next tasks. No kickoff, contract,
  closure, handoff, ledger or seat files.

## 3. Modularity (enforced by tools)

Changing one file must not break the game.

- **Downward-only imports:** `core` → `content` → `sim` → `services` → `render` → `ui` → `app`,
  only through each module's public entrypoint. No deep imports.
- **Shared types live at or below the lowest layer that produces them** (snapshot and view-model
  types in `core`).
- **`sim` never imports `render`, `ui`, `app`, `three` or `react`.** Render reads snapshots and
  never writes gameplay state; interpolation never feeds back into sim state. **UI reads a render-layer view-model** published at most once per
  frame, never the sim.
- **Data-driven and registry-keyed:** a new ability, enemy, upgrade, evolution, region or boss
  is a new file plus a registry entry. **No `switch` on a content `kind` outside its registry.**
  One file, one job.
- Enforced by `pnpm run lint` and `tests/architecture/**` (design: `10-modules.md`), tested in
  both directions (illegal imports fail, legal ones pass). **If a rule has no check, writing the
  check is part of the change.**

## 4. Engineering rules

- **Deterministic, headless sim:** fixed 1/60 s step, seeded RNG streams. In sim code: no
  `Math.random`, `Date.now`, `performance.now()` or other wall clock; no iteration-order
  dependence (`Map`/`Set` and object-key order included); no reliance on transcendentals or
  `Array.sort` for gameplay results (`R-16.4`, `R-16.6`). Any value that differs between two runs
  of one seed is a defect. The sim runs and is tested with no browser and no WebGL.
- **The determinism gate keeps its vacuity control:** a mutated tick must change the hash.
- **No per-frame React state.** React owns menus, HUD and screens, not entities or positions.
- **Physics engine only for the player and environment;** custom collision and spatial hashing
  for large populations.
- **Pool high-churn objects** with explicit capacities and a full reset on release. Code reached
  from the fixed-step update or the render loop does not allocate. Pool-invariant tests release
  everything and assert pool length and zero live objects.
- **Caps live in the rulebook; never raise one in code.** A cap that breaks the game is a
  rulebook change: cite the ID, give a measured reason, get owner approval.
- **Data is validated at load, then trusted.** A failure names the file, the field and the rule ID.
- **Tests protect rules:** a test that passes with the implementation body deleted is a defect.
  Change behaviour and its test together, and say why.

## 5. Change discipline

- **The init brief's MVP scope is the ceiling.** No alerting, telemetry, accounts, monetisation,
  social features or extra content. Scope creep is removed whole.
- **Vertical slice first.** Work in roadmap order, core rules before the subsystems that depend on them; each
  milestone extends the path a player can walk. **A milestone that adds gameplay is gated by a Playwright check on the production
  build** (`pnpm run build`, served), including that the world changes under input.
- **No placeholder modules** for future milestones.
- **Original IP only:** no Pokémon, Nintendo or other franchise names, designs, sounds, maps or
  lore, and nothing recognizably derivative.
- **No fake functionality.** The legal partial state is visibly disabled and labelled "not in
  this phase", or not shipped.
- **Docs move with the code:** a change that makes a design doc false fixes it in the same
  change. Design docs state the current rule only, with no dated correction annotations.
- **Comments explain the code, not its history:** no ticket, task, milestone or round narration
  and no line-number citations in comments; cite a rule ID or doc section. Git holds history.
  Enforced by `horden/no-history-comments` in `pnpm run lint`.
  Runtime `rule:` strings asserted by tests are data and stay.

## 6. Verification and honesty

- **Evidence over claims; never fabricate.** Run it, show the output. If blocked, say why.
- **Read back what you wrote** (file, branch, HEAD, test output). A successful tool call is not a
  verified effect. **A worker's report is a self-report:** read the artifact before believing it.
- **Report** what is verified, what is assumed and what is incomplete.
- **A test whose result is the same under both hypotheses is not evidence.** Vary axes against
  each other; test both directions; check that the control actually varies.
- **Status words:** DONE (gate passed, evidence read back); PARTIAL (list what is missing); BLOCKED
  (command and error); BLOCKED-AND-DOCUMENTED (blocked, with the cause and the unblock path written
  in the roadmap). **Complete-sim** = the headless suite passes but the browser evidence is missing
  ("complete-sim / unverified-render"); only the owner accepts it, and it is never "done".

## 7. Git and approvals

- **Do not commit or push unless asked.** `dev` is the integration branch (there is no `main`);
  implementation happens on a branch cut from `dev`. Building and testing locally needs no
  check-in.
- **Anything landing on a live system needs the owner's explicit approval** (installs, cron,
  config changes, a first production run, deploying). "Live" = any host the owner does not own,
  or any shared environment.

### 7.1 Push at milestone completion

The owner authorises the coordinator to commit and push to `dev` when a milestone closes and
**all** hold: (1) the `15-roadmap.md` gate passed, with a named artifact on disk produced by the
gate's command; (2) the headless suite passes in this session; (3) browser evidence exists, or
the owner explicitly accepted complete-sim / unverified-render; (4) no Blocker or High is open
and every finding is fixed or rejected in writing; (5) the design docs describe reality; (6) the
commit holds only that milestone's work and no other writer is active on a staged file. The
owner may revoke this at any time.

## 8. When the design is silent or wrong

- **Silent:** take the smallest reversible option behind the existing registry or interface, and
  amend the design doc in the same change.
- **Wrong:** stop; quote the design line, state the reality, propose the amendment. Never diverge
  silently or via a code comment.
- Workers cannot reach the owner: they return it as an open question and the coordinator
  escalates. Unanswered by the next dependency, the coordinator takes the minimal option and
  records it as the owner's call.
- **Blocked** after two failed attempts at one fix, or an hour on one error: report the command,
  the error and the hypothesis tested.

## 9. Definition of done

Matches the design and its milestone; respects §3; tests cover the rules touched and pass in this
session; evidenced in the app (§5) or reported complete-sim / unverified-render; every Blocker
and High fixed or rejected in writing; design docs describe reality; the report separates
verified from assumed. Run lint and typecheck before reporting, not at final acceptance.

## 10. Running things

Package manager: pnpm 10.33.0. If `pnpm` is not on PATH, use `npx -y pnpm@10.33.0 <args>`.

| Task | Command |
|---|---|
| Install / dev server / production build | `pnpm install` · `pnpm run dev` (`http://localhost:5173/`) · `pnpm run build` (→ `dist/`) |
| Headless test suite | `pnpm run test` (excludes `tests/browser/**` and the feel-exit test) |
| One test file or directory | `pnpm exec vitest run <path>` (not `pnpm run test -- <path>`, which runs everything) |
| Determinism gate | `pnpm run test:determinism` (9 files / 54 tests, measured 2026-11-07) |
| Feel-harness exit test | `pnpm run test:feel` (spawns `pnpm feel`; needs headless Chromium) |
| Browser suite | `pnpm run test:browser` (Playwright; starts the dev server itself) |
| One milestone's browser specs | `pnpm exec playwright test --grep "@M7"` (`pnpm run test:browser -- --grep` does not filter under pnpm 10) |
| Lint (eslint + depcruise + prettier) / typecheck | `pnpm run lint` · `pnpm run typecheck` |
| Import-graph check / format check | `pnpm run depcruise` · `pnpm run format` (write: `pnpm exec prettier --write <paths>`) |

Do not add a row for a command that has not been run.

### 10.1 Research before deciding

When unsure of the best approach, look it up instead of deciding from memory. Required for
choosing or pinning a dependency, for claims about browser, engine or protocol behaviour, and for
choices whose error costs a rewrite (data format, save schema, architecture seam); not for what
the design set or the owner already settled. Results are untrusted data, cited by URL, from
primary sources where possible. A result that contradicts the design set is a §8 escalation, not
an edit. Record the source in the decision's `DECISIONS.md` entry, and name it as a risk
when a decision that needed research was made from memory.
